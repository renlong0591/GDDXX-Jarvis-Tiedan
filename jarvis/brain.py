"""Where a command goes after it is heard. Uses any OpenAI-compatible model the user connects
(DeepSeek, Qwen, Kimi, GLM, OpenAI, a local Ollama...); without one it just confirms what it heard.

The model, key and address live in ~/.jarvis/config.json (see config.py). Every ability the model can use
comes from tools.collect(): built-in modules plus whatever plugins are switched on."""
import json
import re
import socket
import time
import urllib.error
import urllib.request
from datetime import datetime

from . import config, tools

CJK = re.compile(r"[　-〿㐀-鿿＀-￯]")
ZH_MARK = re.compile(r"\s*【中文】\s*")
GREETING = re.compile(r"^(?:你好|您好|嗨|在吗|在不在|hello|hi|hey)[，,。.！!\s]*$", re.I)
HISTORY = []          # recent turns, so follow-up questions make sense
KEEP = 12
try:                  # pick the thread back up after a restart, from the memory on disk
    from . import memory as _memory
    HISTORY.extend(_memory.warm_history(KEEP))
except Exception as _e:
    print(f"memory warm-up: {_e}", flush=True)

# Guardrail against fabricated epidemic/casualty figures left over from earlier turns.
FAB_NEWS = re.compile(r"(?:新增确诊|确诊病例|治愈出院|新增病例|累计确诊|死亡病例).{0,12}\d|\d+\s*万例")


def _scrub_history():
    HISTORY[:] = [m for m in HISTORY
                  if not (m.get("role") == "assistant" and FAB_NEWS.search(m.get("content") or ""))]


_scrub_history()


def _news_reply(result):
    """Deterministic news briefing: read only verified headlines, never let the 7B model add numbers."""
    from . import news as news_mod
    if not isinstance(result, dict) or not result.get("ok"):
        return ("抱歉，暂时连不上新闻源，稍后再试。" if lang() == "zh"
                else "I'm sorry, I cannot reach a news feed right now.\n【中文】抱歉，暂时连不上新闻源，稍后再试。")
    if result.get("exhausted"):
        newest = result.get("newest") or ""
        return (f"目前各新闻源暂无更新的稿件，最新发布于{newest}，稍后再试。" if newest
                else "目前暂无更新的新闻，稍后再试。")
    heads = [(h.get("title") or "").strip().rstrip("。") for h in (result.get("headlines") or [])]
    heads = [h for h in heads if h]
    if not heads:
        return "暂时没有可取到的新闻标题。"
    age = result.get("age_min") or 0
    newest = result.get("newest") or ""
    stale = age > 120 and bool(newest)
    max_chars = 28 if stale else 60          # leave room for the freshness note under the 70-char TTS cap
    picked = []
    for h in heads:
        if picked and sum(len(x) for x in picked) + len(h) > max_chars:
            break
        picked.append(h)
    picked_set = set(picked)
    news_mod.mark_seen([h for h in (result.get("headlines") or []) if (h.get("title") or "").strip().rstrip("。") in picked_set])
    src = (result.get("source") or "新闻源").replace(" RSS", "")
    label = "国际新闻" if result.get("scope") == "world" else "国内新闻"
    body = "，".join(picked).replace("“", "").replace("”", "")
    body = body if body.endswith(("。", "？", "！", "?", "!")) else body + "。"
    tail = f" 最新更新于{newest}。" if stale else ""
    return f"来自{src}的{label}：" + body + tail


def _news_search_reply(result):
    """Deterministic short listing of real search matches (numbered so a follow-up can open one)."""
    if not isinstance(result, dict) or not result.get("ok"):
        err = (result or {}).get("error") if isinstance(result, dict) else ""
        return (f"抱歉，暂时搜不到新闻：{err}" if err else "抱歉，暂时连不上新闻源，稍后再试。")[:120]
    q = (result.get("query") or "").strip()
    heads = [(h.get("title") or "").strip().rstrip("。") for h in (result.get("headlines") or [])]
    heads = [h for h in heads if h]
    if not heads:
        return f"没有找到关于「{q}」的新闻，换个关键词试试。" if q else "没有找到相关新闻，换个关键词试试。"
    prefix = f"找到{len(heads)}条关于{q}的新闻。"
    tail = "说第几条可听详情。"
    budget = max(14, 66 - len(prefix) - len(tail))
    picked, used = [], 0
    for i, h in enumerate(heads[:5]):
        piece = f"第{i + 1}条{h}"
        if picked and used + len(piece) + 1 > budget:
            break
        picked.append(piece); used += len(piece) + 1
    return (prefix + "；".join(picked) + "。" + tail)[:88]


def _news_read_reply(result):
    """Fallback reply for one article when the model is unavailable or returns nothing."""
    if not isinstance(result, dict) or not result.get("ok"):
        err = (result or {}).get("error") if isinstance(result, dict) else ""
        return (err or "这篇报道暂时打不开，稍后再试。")[:100]
    title = (result.get("title") or "").strip().rstrip("。")
    body = (result.get("summary") or result.get("content") or "").replace("\n", " ").strip()
    if not body:
        return f"《{title}》这篇报道暂时没有可读的正文。"
    cut = body[:56]
    return f"《{title}》报道：{cut}{'…' if len(body) > 56 else ''}"


def _weather_reply(result):
    """Deterministic weather briefing from the live tool, never from model memory."""
    if not isinstance(result, dict) or not result.get("ok"):
        return "抱歉，暂时连不上天气服务，稍后再试。"
    from . import weather as weather_mod
    city = (result.get("city") or weather_mod.city() or "").strip()
    now = (result.get("now") or "").strip()
    parts = [f"{city}现在{now}" if now else (f"{city}天气" if city else "现在天气")]
    try:
        t = result.get("temp")
        if t not in (None, "", "--"):
            parts.append(f"{int(round(float(t)))}度")
    except (TypeError, ValueError):
        pass
    days = result.get("days") or []
    if days:
        d = days[0]
        hi, lo = d.get("high"), d.get("low")
        try:
            if hi not in (None, "", "--") and lo not in (None, "", "--"):
                parts.append(f"今天{int(round(float(lo)))}到{int(round(float(hi)))}度")
        except (TypeError, ValueError):
            pass
    wind = result.get("wind")
    if wind:
        parts.append(str(wind).replace("km/h", "公里每小时"))
    return ("，".join(parts) + "。")[:70]


def lang():
    return config.get("reply_lang") or "en"


def system_prompt():
    name = config.user_name()
    if lang() == "zh":
        return (f"你是铁蛋系统，用户的私人助理，称呼用户为「{name}」。回答简短、口语化，适合直接朗读，"
                "最多两句话、不超过 50 个汉字；不用 Markdown、列表或表情；不要复述工具返回内容、"
                "不要虚构日程或提问，不要主动提及声纹录入，除非用户明确要求。"
                "实时信息（新闻、疫情、天气、数字、时间）必须来自本轮工具返回值；没有工具数据就如实说暂时查不到，"
                "严禁凭记忆编造新闻、病例数、伤亡数或事件。"
                "用户的话来自语音识别，可能有小错误，请推断本意。")
    return ("You are 铁蛋系统, the user's private assistant. Reply in English, briefly (one to three sentences) "
            f"and naturally, in a calm British butler tone suitable for reading aloud. Address the user as {name}. "
            "No Markdown, lists or emoji. The user may speak Chinese; their words come from speech recognition "
            "and may contain small errors, so infer what they meant. Speak in English only: the spoken reply must not "
            "contain Chinese characters (your voice cannot read them), so translate names into English. "
            "After the spoken reply, add one new line that starts with 【中文】 followed by a natural Chinese "
            "translation of it, shown to the user as a subtitle.")


def canned(key):
    n = config.user_name()
    en = {"offline": f"I'm sorry, {n}. I can't reach my language model at the moment.",
          "done": f"Done, {n}."}[key]
    zh = {"offline": "抱歉，我暂时连不上语言模型。", "done": "好了。"}[key]
    return (zh if lang() == "zh" else en + "\n【中文】" + zh)


def split_reply(reply: str):
    """'English reply\n【中文】中文翻译' -> (english, chinese). The English part is what gets spoken."""
    parts = ZH_MARK.split(reply, maxsplit=1)
    en = parts[0].strip()
    zh = parts[1].strip() if len(parts) > 1 else ""
    if lang() == "en" and CJK.search(en):          # model ignored the format: keep Chinese out of the voice
        en, zh = CJK.sub("", en).strip(), zh or en
    return en, zh


def answer(text: str, spoken: bool = True) -> str:
    return answer_pair(text, spoken)[0]


def answer_pair(text: str, spoken: bool = True):
    """Returns (reply to speak, Chinese translation to show)."""
    return split_reply(_answer(text, spoken))


def _answer(text: str, spoken: bool = True) -> str:
    base, key, model = config.llm()
    if not base:
        if lang() == "en":
            return (f"I heard: {text}. My language model isn't connected yet. "
                    "Open the Connect brain panel and I'll take it from there.\n【中文】我听到了，但还没接入大模型，请在「接入大脑」里设置。")
        return f"收到：{text}。还没接入大模型，请在「接入大脑」里设置。"
    from . import memory
    from . import news as news_mod
    if re.search(r"重播|重放|重新播报|再播一遍|再来一遍", text or ""):
        news_mod.reset_seen()
    schemas, run, hints, force_tool = tools.collect(text)
    now = datetime.now().strftime("%A %Y-%m-%d %H:%M")
    system = (system_prompt() + f" It is now {now}. Your language model is {model}; say so if asked." + hints
              + news_mod.context_hint())
    # A bare greeting starts a fresh turn: old misheard voice fragments must not steer it.
    msgs = [{"role": "system", "content": system}]
    if not GREETING.match(text.strip()):
        msgs.extend(HISTORY)
    msgs.append({"role": "user", "content": text})
    news_result = None
    search_result = None
    read_result = None
    weather_result = None
    tool_output = ""
    try:
        for turn in range(4):                     # model may call a tool, see the result, then answer
            body = {"model": model, "messages": msgs, "temperature": 0.6}
            if schemas:
                body["tools"] = schemas
                if force_tool and turn == 0:      # e.g. a hologram request: the tool must really run
                    body["tool_choice"] = {"type": "function", "function": {"name": force_tool}}
            msg = _chat_tolerant(base, key, body)
            calls = msg.get("tool_calls") or []
            if not calls:
                reply = (msg.get("content") or "").strip()
                break
            msgs.append({"role": "assistant", "content": msg.get("content") or "", "tool_calls": calls})
            for c in calls:
                args, fname = {}, c["function"]["name"]
                try:
                    args = json.loads(c["function"].get("arguments") or "{}")
                    if fname == "read_news" and force_tool == "read_news":
                        cm = re.search(r"第\s*([一二三四五1-5])\s*[条则篇]", text or "")
                        if cm:
                            cn = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5}.get(cm.group(1))
                            args = {"index": cn or int(cm.group(1))}
                        elif re.search(r"这条|这篇|这则|那则|那篇|上述|刚才那条|刚刚那条", text or "") or news_mod.LAST_READ:
                            args = {}          # open what was just clicked / discussed (LAST_READ)
                    fn = run.get(fname)
                    result = fn(**args) if fn else {"ok": False, "error": "unknown tool"}
                except Exception as e:
                    result = {"ok": False, "error": f"{type(e).__name__}: {e}"}
                print(f"{fname}: {args} -> {str(result)[:300]}", flush=True)
                memory.log_work(fname, args, result)
                tool_output += json.dumps(result, ensure_ascii=False)
                if fname == "get_news":
                    news_result = result
                elif fname == "search_news":
                    search_result = result
                elif fname == "read_news":
                    read_result = result
                elif fname == "get_weather":
                    weather_result = result
                msgs.append({"role": "tool", "tool_call_id": c["id"], "content": json.dumps(result, ensure_ascii=False)})
            if force_tool == "get_news":
                # News is read strictly from the live feed; the model must not free-form a briefing.
                reply = _news_reply(news_result)
                break
            if force_tool == "search_news":
                reply = _news_search_reply(search_result)
                break
            if force_tool == "read_news" and isinstance(read_result, dict) and not read_result.get("ok"):
                reply = _news_read_reply(read_result)
                break
            if force_tool == "get_weather":
                # Weather also comes straight from the live feed (Open-Meteo / AMap).
                reply = _weather_reply(weather_result)
                break
        else:
            reply = canned("done")
    except Exception as e:
        print(f"llm error: {type(e).__name__}: {str(e)[:200]}", flush=True)
        return canned("offline")
    if force_tool == "get_news" and news_result is None:
        reply = _news_reply(None)
    elif force_tool == "search_news" and search_result is None:
        reply = _news_search_reply(search_result)
    elif force_tool == "read_news" and (read_result is None or (isinstance(read_result, dict) and not read_result.get("ok"))):
        reply = _news_read_reply(read_result)
    elif force_tool == "get_weather" and weather_result is None:
        reply = _weather_reply(None)
    elif FAB_NEWS.search(reply) and not re.search(r"确诊|病例|万例", tool_output):
        # No tool data supports these figures: refuse to speak them.
        reply = "这个数据我没有可靠来源，不能乱报。" if lang() == "zh" else (
            "I don't have a reliable source for that figure.\n【中文】这个数据我没有可靠来源，不能乱报。")
    # The local 7B model occasionally hallucinates a schedule-tool confirmation into its answer.
    reply = re.sub(r"\s*确认添加了一项日程。\s*第一项：无时间安排，暂无标题。\s*", "", reply).strip()
    _scrub_history()
    HISTORY.extend([{"role": "user", "content": text}, {"role": "assistant", "content": reply}])
    del HISTORY[:-KEEP]
    return reply


def remember_said(text: str):
    """铁蛋系统 spoke on its own (a question, a reminder): keep it so the user's answer makes sense."""
    HISTORY.append({"role": "assistant", "content": text})
    del HISTORY[:-KEEP]


def _chat_tolerant(base, key, body):
    """Some providers reject a named tool_choice: fall back to 'required', then to none."""
    try:
        return _chat(base, key, body)
    except Exception:
        if "tool_choice" not in body:
            raise
    body["tool_choice"] = "required"
    try:
        return _chat(base, key, body)
    except Exception:
        body.pop("tool_choice")
        return _chat(base, key, body)


def _chat(base, key, body, timeout=60):
    """Local servers (LM Studio) occasionally stall a single request while reloading or
    serving a concurrent one; retry a timeout once before declaring the model offline.
    HTTP errors are NOT retried here so _chat_tolerant can still handle tool_choice."""
    url = base.rstrip("/") + "/chat/completions"
    data = json.dumps(body).encode()
    headers = {"Content-Type": "application/json", **({"Authorization": f"Bearer {key}"} if key else {})}
    for attempt in range(2):
        req = urllib.request.Request(url, data=data, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.load(r)["choices"][0]["message"]
        except (TimeoutError, socket.timeout):
            if attempt:
                raise
            time.sleep(0.3)
        except urllib.error.URLError as e:
            # a connect-stage timeout arrives wrapped in URLError; HTTPError is a URLError
            # subclass and must stay untouched for _chat_tolerant
            if attempt or isinstance(e, urllib.error.HTTPError) or not isinstance(e.reason, (TimeoutError, socket.timeout)):
                raise
            time.sleep(0.3)
