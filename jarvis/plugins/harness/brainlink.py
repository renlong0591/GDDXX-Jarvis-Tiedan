"""铁蛋系统's deep brain, backed by the user's local OpenAI-compatible LLM (LM Studio by default).

The BRAIN window uses the same model, base URL and API key as 铁蛋系统's voice layer
(~/.jarvis/config.json), so no external DeepSeek Harness (`dsh`) is required. Conversations,
streaming replies and tool calls all run locally. The HUD protocol is unchanged:
{"type": "brain", "kind": "status|say|think|tool|effort|usage|usage_stats|model|error|open", ...}.
"""
import json
import os
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime

from ... import config, tools
from ...paths import DATA

UI = None                         # set by the service: UI(message) broadcasts to the HUD
EFFORT_FILE = DATA / "brain-effort.json"
CHECK = DATA / "brain-check.json"
EFFORT_LEVELS = ("low", "high", "max")
DEFAULT_EFFORT = "high"
BUDGET = {"low": 1024, "high": 2048, "max": 4096}
TEMPERATURE = {"low": 0.4, "high": 0.5, "max": 0.6}
KEEP = 24                         # max messages kept per conversation tab
VISION_HINTS = ("vl", "vision", "llava", "qwen2.5-vl", "gemma-4", "internvl")


LEARNING_GUIDE = (
    "\n\n【技能学习任务（本机 skills-trial）】\n"
    "把任务里「要学会的」做成一个可被语音调用、可测试的技能，全部用工具完成：\n"
    "1. 调 learning_update(id=\"<学习清单 id>\", skill=\"<英文小写-短横线目录名>\")，例如 skill=\"reverse-text\"。\n"
    "2. 用 skill_write_file 在 \"<skill>/\" 目录写三个文件（路径相对 skills-trial）：\n"
    "   - SKILL.md：第一行 ---，然后 name: <中文名>，description: <一句话>，再一行 ---，之后写用法说明。\n"
    "   - tool.py：必须定义\n"
    "       TOOLS = [{\"type\": \"function\", \"function\": {\"name\": \"<工具名>\", \"description\": \"...\", \"parameters\": {\"type\": \"object\", \"properties\": {...}, \"required\": [...]}}}]\n"
    "       def run(name, args):\n"
    "           if name == \"<工具名>\":\n"
    "               ...处理 args...\n"
    "               return {\"ok\": True, ...结果...}\n"
    "           return {\"ok\": False, \"error\": \"unknown tool\"}\n"
    "     工具名不要用 铁蛋系统 内置名（set_screen、control_home_device、get_system_status、manage_schedule、voiceprint、manage_abilities 等）；只用 Python 标准库，不访问网络、不写 skills-trial 以外的文件。\n"
    "   - test.json：JSON 数组，元素是用例。必须是严格 JSON（键和字符串都用双引号，不能有注释、单引号或尾逗号）。示例：[{\"tool\": \"<工具名>\", \"args\": {\"text\": \"abc\"}, \"expect\": {\"ok\": true, \"result\": \"cba\"}}]。至少 1 个用例；expect 的每个键值都会与 run() 返回值精确比较，所以先自己把结果算清楚。\n"
    "3. 调 skill_test(name=\"<skill>\")，必须 \"ok\": true 且 passed == total；不通过就用 skill_read_file 读回文件修改后重试。\n"
    "4. 成功后用两三句中文总结：做了什么、怎么用、还有什么不确定。"
)


def _learning_tools():
    """Tools for a learning job: the local model has no file tools of its own."""
    from ... import skills as _skills
    from ...paths import LAB
    trial = (LAB / "skills-trial").resolve()

    def _safe(path):
        rel = str(path or "").replace("\\", "/").strip().lstrip("/")
        if not rel or ".." in rel.split("/"):
            return None
        p = (trial / rel).resolve()
        return p if (p == trial or trial in p.parents) else None

    def write_file(path="", content=""):
        p = _safe(path)
        if p is None:
            return {"ok": False, "error": "path must be inside skills-trial (relative, no ..)"}
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(str(content), encoding="utf-8")
        return {"ok": True, "path": str(p.relative_to(trial))}

    def read_file(path=""):
        p = _safe(path)
        if p is None or not p.exists() or not p.is_file():
            return {"ok": False, "error": "no such file in skills-trial"}
        return {"ok": True, "content": p.read_text(encoding="utf-8", errors="replace")[:8000]}

    def learning_update(id="", skill=""):
        items = _skills._learn_load()
        for it in items:
            if it.get("id") == id:
                it["state"], it["skill"] = "building", skill
                _skills._learn_save(items)
                return {"ok": True, "item": it}
        return {"ok": False, "error": "no such learning item id"}

    def skill_test(name=""):
        return _skills.test(str(name), "trial")

    def list_skills():
        return {"ok": True, **_skills.listing()}

    specs = [
        ("skill_write_file", "写文件到 ~/.jarvis/lab/skills-trial（相对路径，如 my-skill/SKILL.md）",
         {"path": {"type": "string"}, "content": {"type": "string"}}, ["path", "content"], write_file),
        ("skill_read_file", "读取 skills-trial 里的文件",
         {"path": {"type": "string"}}, ["path"], read_file),
        ("learning_update", "把学习清单某项标记为 building 并记录技能目录名",
         {"id": {"type": "string"}, "skill": {"type": "string"}}, ["id", "skill"], learning_update),
        ("skill_test", "运行试用技能的 test.json，返回每个用例结果",
         {"name": {"type": "string"}}, ["name"], skill_test),
        ("skills_list", "列出已安装与试用中的技能", {}, [], list_skills),
    ]
    schemas, run = [], {}
    for name, desc, props, req, fn in specs:
        schemas.append({"type": "function", "function": {
            "name": name, "description": desc,
            "parameters": {"type": "object", "properties": props, "required": req}}})
        run[name] = fn
    return schemas, run


def _emit(msg):
    if UI:
        try:
            UI(msg)
        except Exception:
            pass


def _chat(base, key, body, timeout=300):
    req = urllib.request.Request(
        base.rstrip("/") + "/chat/completions",
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json", **({"Authorization": "Bearer " + key} if key else {})},
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def _stream(base, key, body, on_delta, canceled=None, timeout=300):
    """Read an OpenAI-compatible SSE stream; call on_delta(delta) for every chunk."""
    body = dict(body, stream=True)
    req = urllib.request.Request(
        base.rstrip("/") + "/chat/completions",
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json", **({"Authorization": "Bearer " + key} if key else {})},
    )
    usage = None
    with urllib.request.urlopen(req, timeout=timeout) as r:
        for raw in r:
            if canceled is not None and canceled.is_set():
                break
            line = raw.decode("utf-8", "replace").strip()
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                break
            try:
                d = json.loads(data)
            except Exception:
                continue
            if d.get("usage"):
                usage = d["usage"]
            choices = d.get("choices") or []
            if not choices:
                continue
            delta = choices[0].get("delta") or {}
            on_delta(delta)
            if choices[0].get("finish_reason"):
                break
    return usage


def load_effort():
    """Per-conversation tier, remembered across restarts: {tab: low|high|max}."""
    try:
        data = json.loads(EFFORT_FILE.read_text(encoding="utf-8"))
        tabs = data.get("tabs") if isinstance(data, dict) else None
        return {str(k): v for k, v in (tabs or {}).items() if v in EFFORT_LEVELS}
    except Exception:
        return {}


def _vision(model):
    m = (model or "").lower()
    return any(h in m for h in VISION_HINTS)


class Brain:
    """One local LLM conversation per HUD tab, with 铁蛋系统's own tools available."""

    def __init__(self):
        self.hist = {}                  # tab -> [message]
        self.effort = load_effort()     # tab -> low|high|max
        self.busy = False
        self.busy_tabs = set()
        self.asked = {}                 # tab -> last prompt (shown on the Agent panel)
        self.perm_tab = {}              # kept for agents.py compatibility
        self.cancel_flags = {}          # tab -> threading.Event
        self.stats = {}                 # tab -> cumulative token counters
        self.error = ""
        self.caps = {"promptCapabilities": {"image": True}}
        self.model = (config.llm()[2] or "本地模型")

    # -- lifecycle -------------------------------------------------------------------------------------------
    def start(self):
        base, _key, model = config.llm()
        if not base:
            self.error = "本地大模型未接入：请在右上角菜单「大脑 模型」中配置"
            return False
        self.model = model or "本地模型"
        _emit({"type": "brain", "kind": "model", "model": self.model, "base_url": base})
        return True

    def available(self):
        return bool(config.llm()[0])

    def open_session(self, fresh=False, tab="default"):
        tab = tab or "default"
        if not self.start():
            raise RuntimeError(self.error)
        if fresh:
            self.hist.pop(tab, None)
            self.stats.pop(tab, None)
        return tab

    def new_conversation(self, tab="default"):
        tab = tab or "default"
        self.cancel(tab)
        self.hist.pop(tab, None)
        self.stats.pop(tab, None)
        return tab

    def close_session(self, tab="default"):
        return self.new_conversation(tab)

    # -- effort / usage --------------------------------------------------------------------------------------
    def effort_for(self, tab="default"):
        return self.effort.get(tab or "default", DEFAULT_EFFORT)

    def _save_effort(self):
        try:
            EFFORT_FILE.write_text(json.dumps({"tabs": self.effort}, ensure_ascii=False, indent=1), encoding="utf-8")
        except Exception:
            pass

    def set_effort(self, tab="default", level=None):
        tab = tab or "default"
        level = level if level in EFFORT_LEVELS else DEFAULT_EFFORT
        self.effort[tab] = level
        self._save_effort()
        _emit({"type": "brain", "kind": "effort", "level": level, "ok": True, "tab": tab})
        return {"ok": True, "level": level}

    def usage_stats(self, tab="default"):
        tab = tab or "default"
        base, _key, model = config.llm()
        s = self.stats.get(tab, {"input": 0, "output": 0, "calls": 0})
        return {"kind": "usage_stats", "tab": tab, "tokens": s["input"] + s["output"],
                "input": s["input"], "output": s["output"], "cacheRead": 0, "cacheWrite": 0,
                "cost": 0.0, "currency": "CNY", "peak": False, "calls": s["calls"],
                "session": tab in self.hist, "at": time.time(), "balance": None,
                "model": model or self.model, "local": True}

    def request_usage(self, tab="default", force=False):
        _emit({"type": "brain", **self.usage_stats(tab)})

    # -- prompt ----------------------------------------------------------------------------------------------
    def prompt(self, text, images=(), done=None, tab="default", learning=False):
        tab = tab or "default"
        ev = threading.Event()
        self.cancel_flags[tab] = ev
        self.busy_tabs.add(tab)
        self.busy = True
        self.asked[tab] = text

        def work():
            stop = "end_turn"
            answer_parts = []
            try:
                self._emit_status(tab, "working")
                base, key, model = config.llm()
                if not base:
                    raise RuntimeError("本地大模型未接入：请在右上角菜单「大脑 模型」中配置")
                self.model = model or "本地模型"
                _emit({"type": "brain", "kind": "model", "model": self.model, "base_url": base, "tab": tab})
                level = self.effort_for(tab)
                schemas, run, hints, force_tool = tools.collect(text)
                if learning:
                    ls, lr = _learning_tools()
                    schemas = list(schemas) + ls
                    run = dict(run); run.update(lr)
                now = datetime.now().strftime("%A %Y-%m-%d %H:%M")
                system = (
                    f"你是 铁蛋系统.（铁蛋系统），{config.user_name()} 的私人助理，运行在用户本机的深度工作窗口里。"
                    f"用中文回答，清晰、直接、有条理；写代码、文档或做多步分析时认真完成，不要敷衍。"
                    f"当前时间：{now}。你的模型是 {model}。" + hints + (LEARNING_GUIDE if learning else "")
                )
                msgs = self.hist.setdefault(tab, [{"role": "system", "content": system}])
                msgs[0]["content"] = system
                content = text
                if images and _vision(model):
                    content = [{"type": "text", "text": text}] + [
                        {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}}
                        for b64, mime in images if b64
                    ]
                msgs.append({"role": "user", "content": content})
                self._trim(msgs)

                body = {"model": model, "temperature": TEMPERATURE[level], "max_tokens": BUDGET[level]}
                if schemas:
                    body["tools"] = schemas
                    if force_tool:
                        body["tool_choice"] = {"type": "function", "function": {"name": force_tool}}

                for turn in range(5):
                    if ev.is_set():
                        stop = "cancelled"
                        break
                    req_body = dict(body, messages=msgs)
                    tid = f"m{int(time.time() * 1000)}-{turn}"
                    calls = {}

                    def on_delta(d, _tid=tid, _calls=calls):
                        if d.get("content"):
                            part = d["content"]
                            answer_parts.append(part)
                            _emit({"type": "brain", "kind": "say", "text": part, "id": _tid, "tab": tab})
                        if d.get("reasoning_content"):
                            _emit({"type": "brain", "kind": "think", "text": d["reasoning_content"], "id": _tid, "tab": tab})
                        for tc in d.get("tool_calls") or []:
                            i = tc.get("index", 0)
                            c = _calls.setdefault(i, {"id": "", "type": "function", "function": {"name": "", "arguments": ""}})
                            if tc.get("id"):
                                c["id"] = tc["id"]
                            fn = tc.get("function") or {}
                            if fn.get("name"):
                                c["function"]["name"] += fn["name"]
                            if fn.get("arguments"):
                                c["function"]["arguments"] += fn["arguments"]

                    try:
                        usage = _stream(base, key, req_body, on_delta, canceled=ev)
                    except urllib.error.HTTPError as e:
                        detail = e.read().decode("utf-8", "replace")[:300]
                        if e.code == 400 and len(msgs) > 4 and force_tool is None:
                            # Context overflow: drop older turns and retry once with the same user message.
                            self._trim(msgs, keep=4)
                            answer_parts.clear()
                            continue
                        raise RuntimeError(f"本地模型 HTTP {e.code}: {detail or e.reason}")
                    if usage:
                        s = self.stats.setdefault(tab, {"input": 0, "output": 0, "calls": 0})
                        s["input"] += usage.get("prompt_tokens") or 0
                        s["output"] += usage.get("completion_tokens") or 0
                        s["calls"] += 1
                        _emit({"type": "brain", "kind": "usage", "used": s["input"] + s["output"],
                                    "size": 32768, "tab": tab})
                    ordered = [calls[i] for i in sorted(calls) if calls[i]["function"]["name"]]
                    if not ordered:
                        break
                    msgs.append({"role": "assistant", "content": "", "tool_calls": ordered})
                    for c in ordered:
                        name = c["function"]["name"]
                        cid = c.get("id") or f"call{int(time.time()*1000)}"
                        try:
                            args = json.loads(c["function"].get("arguments") or "{}")
                        except Exception as e:
                            args, result = {}, {"ok": False, "error": f"参数解析失败: {e}"}
                        else:
                            fn = run.get(name)
                            result = fn(**args) if fn else {"ok": False, "error": f"未知工具: {name}"}
                        _emit({"type": "brain", "kind": "tool", "id": cid, "title": name,
                                    "status": "completed" if result.get("ok") else "failed",
                                    "input": json.dumps(args, ensure_ascii=False)[:600],
                                    "output": json.dumps(result, ensure_ascii=False)[:800], "tab": tab})
                        msgs.append({"role": "tool", "tool_call_id": cid,
                                     "content": json.dumps(result, ensure_ascii=False)})
                    self._trim(msgs)
                else:
                    stop = "max_tools"
                if ev.is_set():
                    stop = "cancelled"
                if not answer_parts and stop == "end_turn":
                    _emit({"type": "brain", "kind": "say", "text": "（模型没有返回内容）", "id": "empty", "tab": tab})
                msgs.append({"role": "assistant", "content": "".join(answer_parts) or ""})
                self._trim(msgs)
            except Exception as e:
                stop = "error"
                self.error = str(e)
                _emit({"type": "brain", "kind": "error", "text": self.error[:500], "tab": tab})
            finally:
                self.busy_tabs.discard(tab)
                self.busy = bool(self.busy_tabs)
                self.cancel_flags.pop(tab, None)
                self._emit_status(tab, "idle", stop)
                self.request_usage(tab, force=True)
                try:
                    from ... import memory
                    memory.log_work("brain", {"prompt": text[:500]}, {"stop": stop, "answer": "".join(answer_parts)[:1500]})
                except Exception:
                    pass
                if done:
                    done(stop, "".join(answer_parts))
        threading.Thread(target=work, daemon=True).start()

    def _emit_status(self, tab, state, stop=None):
        m = {"type": "brain", "kind": "status", "state": state, "effort": self.effort_for(tab), "tab": tab}
        if stop:
            m["stop"] = stop
        _emit(m)

    @staticmethod
    def _trim(msgs, keep=KEEP):
        if len(msgs) > keep + 1:
            del msgs[1:len(msgs) - keep]

    def cancel(self, tab=None):
        ev = self.cancel_flags.get(tab or "default")
        if ev:
            ev.set()

    def answer(self, ask, allow):
        """Kept for service.py compatibility; local tools run with user approval via 铁蛋系统's own tool layer."""
        return {"ok": True}

    def restart(self):
        self.cancel_flags.clear()
        self.busy_tabs.clear()
        self.busy = False


BRAIN = Brain()


def check_once():
    """One local connectivity check per version, written to ~/.jarvis/brain-check.json."""
    if CHECK.exists():
        try:
            if json.loads(CHECK.read_text(encoding="utf-8")).get("version") == "local-1":
                return
        except Exception:
            pass
    report = {"version": "local-1", "at": time.strftime("%Y-%m-%d %H:%M:%S"), "steps": []}
    base, key, model = config.llm()
    ok, err = False, ""
    try:
        req = urllib.request.Request(base.rstrip("/") + "/models",
                                     headers={"Authorization": "Bearer " + key} if key else {})
        with urllib.request.urlopen(req, timeout=8) as r:
            ok = r.status == 200
    except Exception as e:
        err = f"{type(e).__name__}: {e}"[:300]
    report["steps"].append({"step": "local_llm", "ok": ok, "model": model, "base_url": base, "error": err})
    CHECK.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")


def open_window(task="", **_):
    """Voice layer: open the brain window with the task filled in."""
    _emit({"type": "brain", "kind": "open", "task": (task or "").strip()})
    return {"ok": True, "note": "大脑窗口已打开并填好任务；请让用户点发送。不要说任务已经完成。"}


def voice_tool():
    return {"type": "function", "function": {
        "name": "open_brain",
        "description": "Open your brain window (your deep-thinking workspace on the right of the screen) with a task filled in. "
                       "Use for jobs that need planning, building or several steps: learning a new ability, building or "
                       "fixing something, research. Also when the user says 打开大脑, 大脑窗口, 让大脑来做.",
        "parameters": {"type": "object", "properties": {"task": {"type": "string", "description": "the full task in the user's words (Chinese)"}}}}}


def available():
    return BRAIN.available()
