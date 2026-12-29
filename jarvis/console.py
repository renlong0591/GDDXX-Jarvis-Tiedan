"""「控制台」: the complete settings + capability console (the hexagon button, menu > 控制台).

One WebSocket protocol, same socket as everything else:
  -> {"type": "syscfg_status"}                                  <- {"type": "syscfg", "kind": "status", ...}
  -> {"type": "syscfg_save", "values", "plugins", "cfg", "weather"} <- {"type": "syscfg", "kind": "saved", ...}
  -> {"type": "syscfg_action", "action": "..."}                 <- {"type": "syscfg", "kind": "action", ...}
                                                                   (actions run in service.py)

Security: only a whitelist of non-secret keys is exposed. API keys (llm / amap) are never sent
back to the page; the page only learns whether a key is set, plus a masked hint.

Restart rules: wake_word, voice_lang, workspace, plugin switches and plugin config are read once
at startup, so they take effect after the next 铁蛋系统 start (the panel says so).
"""
import importlib
import json
import threading
import time

from . import agents, config, memory, paths, skills, tools, weather
from .paths import CONFIG, DATA
from .settings import _zh_voice_ready

TEXT = ("name", "wake_word", "workspace")
CHOICE = {"voice_lang": ("en", "zh"), "reply_lang": ("en", "zh"),
          "voice_style": ("moss", "jarvis", "original"),
          "idle_timeout": ("0", "15", "30", "60", "120", "180", "600", "1800")}
CHOICE_DEFAULT = {"voice_lang": "en", "reply_lang": "en", "voice_style": "moss", "idle_timeout": "120"}
BOOL = ("debug_clips", "allow_barge", "idle_keep_open")
RESTART = ("wake_word", "voice_lang", "workspace", "plugins", "amap", "weather", "mihome", "harness")

# What each optional plugin does, and which config rows belong to it.
PLUGIN_INFO = {
    "amap": {
        "title": "高德出行 · 天气 / 路线 / 地点",
        "desc": "填写高德 Web 服务 Key 后可用：真实天气、路线规划与通勤全息图、保存家/公司地址。"
                "不填 Key 时天气自动使用 Open-Meteo 免密钥源。",
        "where": "天气与位置",
        "note": "详细配置（Key、家/公司地址）在「天气与位置」页",
        "config": [],
    },
    "creator": {
        "title": "创作汇报 · 桌面截图识别",
        "desc": "读取桌面上的抖音创作者后台截图，识别播放、涨粉、点赞等数据，并在 HUD 上展示创作汇报卡片。",
        "config": [],
    },
    "demos": {
        "title": "3D 演示 · Starship / Roadster / Optimus",
        "desc": "触发表演的 3D 全息：Starship 发射回收、Roadster 冷气推进悬停、Optimus 行走。"
                "控制台「功能卡片」页可直接点击，不必只用语音或快捷键。",
        "config": [],
    },
    "earth": {
        "title": "地球此刻 · 实时地球与航班",
        "desc": "实时地球与 6 张卡片：航班、头顶卫星、地震、台风、全球新闻热点、火箭发射。"
                "“你在这里”的位置（影响距离与可见过境计算）在「天气与位置」页设置。",
        "where": "天气与位置",
        "config": [],
    },
    "earth_migration": {
        "title": "流浪地球计划 · 大型演示",
        "desc": "约 36 MB 演示包的下载与播放（首次使用需下载一次）。",
        "config": [],
    },
    "harness": {
        "title": "DeepSeek Harness · 后台长任务",
        "desc": "调用外部 dsh 命令（DeepSeek Harness）执行长任务，产出保存到工作目录。"
                "BRAIN 面板已改用本地模型，不依赖此项。",
        "config": [
            {"key": "harness.path", "label": "dsh 可执行文件路径", "type": "text",
             "placeholder": "留空则使用 PATH 中的 dsh", "hint": "只有需要 DeepSeek Harness 后台任务时才需要填写"},
        ],
    },
    "mihome": {
        "title": "米家智能家居",
        "desc": "通过小米账号扫码提取设备密钥（本机运行 python -m jarvis.plugins.mihome.connect），"
                "密钥保存在 ~/.jarvis/mihome.json，之后在局域网内直接控制设备。",
        "config": [
            {"key": "mihome.server", "label": "小米账号服务器区域", "type": "select",
             "options": ["cn", "de", "us", "sg", "ru", "tw", "i2"], "hint": "国内账号选 cn"},
        ],
    },
}

BUILTIN_INFO = {
    "screen": ("屏幕模式", "语音说「进入待机 / 唤醒屏幕」控制 HUD 黑屏待机或显示全部面板。"),
    "weather": ("天气查询", "免 Key 的 Open-Meteo 实时天气与未来三天预报，语音问天气时强制调用。"),
    "sysmon": ("系统监控", "顶栏 CPU、内存、网络、电量的实时数据，并回答系统状态问题。"),
    "schedule": ("今日安排", "语音增删改今日日程；左侧「今日安排」面板与到点提醒由它驱动。"),
    "memory": ("长期记忆", "对话与工具记录、事实笔记，保存在 ~/.jarvis/memory，可被搜索与删除。"),
    "voiceprint": ("声纹", "录入后只响应你的声音，忽略电视、音乐与他人的声音。"),
    "hologram": ("3D 拆解", "内置及 ~/.jarvis/holo 中的机械全息模型，可逐层拆开与装回。"),
    "skills": ("技能学习", "铁蛋系统不会的请求会记入学习清单，批准后可生成技能并安装、回滚。"),
}

# tool names that only appear after the plugin is configured
PLUGIN_TOOL_HINTS = {
    "amap": ["get_weather", "plan_route", "save_place"],
    "mihome": ["control_home_device"],
    "harness": ["open_brain", "ask_harness"],
}

# ---- 技能库：每个工具的中文名称、说明与一句示例调度语（控制台「技能库」页） -------------
TOOL_INFO = {
    "set_screen": ("屏幕模式", "切换 HUD：待机（只留星场粒子）或唤醒（显示全部面板）。", "唤醒屏幕"),
    "get_weather": ("天气查询", "查询城市实时天气与未来三天预报；不填城市则用设置里的默认城市。", "查一下今天的天气"),
    "get_system_status": ("系统状态", "读取 CPU、内存、网络、磁盘、电量、运行时长与占用最高的程序。", "看一下电脑现在的状态"),
    "manage_schedule": ("今日安排", "查看、添加、修改、删除今日日程（items / changes 等复杂参数请用语音或调度台）。", "把今天的安排列出来"),
    "search_memory": ("搜索记忆", "搜索过去的对话、工具记录与事实笔记。", "帮我回忆一下之前关于天气的记录"),
    "remember_fact": ("记住事实", "把一条长期有效的事实写入笔记，例如偏好、人物、项目。", "记住：我偏好深色主题"),
    "forget_fact": ("忘记事实", "删除一条已记住的事实。", "忘掉我偏好深色主题这件事"),
    "voiceprint": ("声纹", "录入 / 开启 / 关闭 / 清除声纹，只回应你的声音。", "查一下声纹状态"),
    "show_machine_hologram": ("3D 机械拆解", "投影机械 3D 粒子全息并逐层拆解或装回。", "把航空发动机拆开看看"),
    "read_creator_stats": ("创作数据汇报", "读取桌面上的抖音创作者后台截图并生成数据汇报。", "看一下我最近的创作数据"),
    "show_optimus_walk": ("Optimus 行走演示", "播放人形机器人 Optimus 行走全息演示。", "播放擎天柱行走演示"),
    "show_roadster_hover": ("Roadster 悬停演示", "播放 Roadster 冷气推进悬停全息演示。", "播放跑车悬停演示"),
    "show_launch_sequence": ("Starship 发射回收", "播放 Starship 发射与回收全流程全息演示。", "播放火箭发射演示"),
    "show_earth_now": ("地球此刻", "打开实时地球与六张实时卡片（航班、卫星、地震、台风、新闻、发射）。", "打开地球此刻"),
    "earth_migration": ("流浪地球计划", "打开或关闭流浪地球大型演示（首次需下载）。", "打开流浪地球计划"),
    "ask_harness": ("后台长任务", "把需要长时间执行的任务交给 DeepSeek Harness，产出保存到工作目录。", "交给后台任务写一份周报"),
    "harness_jobs": ("后台任务列表", "查看后台任务正在进行或已完成的结果。", "后台任务进行得怎么样了"),
    "open_brain": ("BRAIN 大脑窗口", "打开右侧 BRAIN 大脑窗口进行深度对话与任务。", "打开 BRAIN"),
    "get_news": ("实时新闻", "从中国新闻网等多个实时源取最新国内 / 国际新闻标题，自动去重轮播。", "播报今天的新闻"),
    "search_news": ("新闻搜索", "按关键词 / 主题搜索实时新闻（中新网站内检索 + 实时新闻源），返回编号标题列表。", "搜一下关于人工智能的新闻"),
    "read_news": ("新闻详情阅读", "打开某条新闻的正文并据此回答详情、背景与追问（支持第N条、链接或关键词）。", "详细说说第二条新闻"),
    "note_cannot_do": ("记录不会做的事", "把目前做不到的请求记入学习清单，后续生成技能。", "记一下你想学会：设置倒计时"),
    "manage_abilities": ("技能与学习管理", "列出、安装、卸载、回滚学习技能，审批学习清单与复盘建议。", "列出你会的新技能"),
    "get_datetime": ("日期时间", "查询当前日期、星期与时间。", "现在几点了"),
    "calculate": ("计算器", "安全四则运算、百分比、括号、幂与开方等。", "计算 1200 乘以 0.85 加 56"),
    "convert_units": ("单位换算", "长度、重量、温度、速度、数据、时间、面积、体积换算。", "10 公里等于多少英里"),
    "random_pick": ("随机选择", "帮我在候选项里选一个，或抛硬币、掷骰子、取随机数。", "帮我选：火锅、烧烤、面馆"),
    "set_timer": ("定时提醒", "设置倒计时提醒，到点语音播报。", "10 分钟后提醒我关火"),
    "open_website": ("打开网页", "在系统默认浏览器中打开网址。", "打开 baidu.com"),
}

PARAM_LABELS = {
    "mode": "模式", "action": "动作", "city": "城市", "query": "关键词", "fact": "内容", "date": "日期",
    "what": "缺什么能力", "asked": "原话", "limit": "条数", "scope": "范围", "repeat": "重播",
    "task": "任务内容", "day": "日期", "items": "条目(JSON)", "id": "编号", "changes": "修改(JSON)",
    "hours": "小时数", "machine": "机械名称", "part": "部件", "card": "卡片", "flight": "航班号",
    "stage": "阶段", "loose": "宽松阈值", "name": "名称",
    "expression": "算式（如 (1200*0.85)+56）", "value": "数值", "from_unit": "原单位", "to_unit": "目标单位",
    "mode": "模式", "choices": "候选项（逗号分隔）", "count": "数量", "minimum": "最小值", "maximum": "最大值",
    "minutes": "分钟数", "seconds": "秒数", "label": "提醒内容", "url": "网址", "index": "第几条（从 1 开始）",
}

# module key -> 中文分组名
def _group_title(key, kind):
    if kind == "plugin":
        return (PLUGIN_INFO.get(key) or {}).get("title", key).split("·")[0].strip() or key
    if kind == "extra":
        return "通用技能库" if key == "generalskills" else "实时数据"
    if kind == "learned":
        return "学习技能"
    if kind == "builtin":
        return (BUILTIN_INFO.get(key) or (key,))[0]
    return "其他"


def _params_of(schema):
    f = (schema or {}).get("function") or {}
    spec = f.get("parameters") or {}
    req = set(spec.get("required") or [])
    out = []
    for pn, pv in (spec.get("properties") or {}).items():
        t = pv.get("type") or "string"
        out.append({"name": pn, "label": PARAM_LABELS.get(pn, pn), "type": t,
                    "desc": (pv.get("description") or "")[:120], "enum": pv.get("enum") or [],
                    "required": pn in req, "advanced": t in ("array", "object")})
    return out


def _lib_item(schema, key, kind, *, available=True, off=False):
    f = (schema or {}).get("function") or {}
    name = f.get("name") or ""
    zh, hint, say = TOOL_INFO.get(name, (name, (f.get("description") or "").split(". ")[0][:160], name))
    return {"name": name, "title": zh, "desc": hint, "say": say,
            "en": (f.get("description") or "")[:220],
            "source": key, "kind": kind, "group": _group_title(key, kind),
            "available": bool(available), "off": bool(off), "params": _params_of(schema)}


_lib_cache = {"t": 0.0, "items": []}
_lib_lock = threading.Lock()


def _library():
    """Every skill the voice layer can dispatch: built-in tools, plugin tools, learned skills."""
    now = time.time()
    with _lib_lock:
        if _lib_cache["items"] and now - _lib_cache["t"] < 20:
            return _lib_cache["items"]
    items, seen = [], set()
    # 1) currently loaded tools (enabled plugins + core + extras + installed learned skills)
    try:
        schemas, _run, _h, _f = tools.collect("")
    except Exception as e:
        print(f"console: library collect failed: {type(e).__name__}: {e}", flush=True)
        schemas = []
    src = {}
    for key, pairs in _source_pairs().items():
        for s, _fn in pairs:
            nm = ((s or {}).get("function") or {}).get("name")
            if nm:
                src.setdefault(nm, key)
    core = set(tools.CORE) | {tools.LAST}
    for s in schemas:
        nm = (s.get("function") or {}).get("name")
        if not nm or nm in seen:
            continue
        key = src.get(nm, "skills")
        kind = "builtin" if key in core else ("extra" if key in tools.EXTRA else "plugin")
        items.append(_lib_item(s, key, kind))
        seen.add(nm)
    # 2) tools of plugins that are switched off: listed so the library shows what can be enabled
    for key in tools.PLUGINS:
        if config.plugin_on(key):
            continue
        try:
            m = importlib.import_module(f".plugins.{key}", __package__)
            pairs, _ = m.provide()
        except Exception:
            continue
        for s, _fn in pairs:
            nm = ((s or {}).get("function") or {}).get("name")
            if not nm or nm in seen:
                continue
            items.append(_lib_item(s, key, "plugin", available=False, off=True))
            seen.add(nm)
    # 3) learned skills that still live in the trial area (not dispatchable until installed)
    for folder in _trial_skills():
        nm = folder.get("name") or folder.get("folder")
        items.append({"name": "skill:" + str(folder.get("folder")), "title": f"试用技能 · {nm}",
                      "desc": (folder.get("description") or "待批准的试用技能")[:160],
                      "say": f"安装试用技能 {folder.get('folder')}", "en": "",
                      "source": "skills", "kind": "learned", "group": "学习技能 · 待批准",
                      "available": False, "off": True, "params": []})
    with _lib_lock:
        _lib_cache["t"], _lib_cache["items"] = now, items
    return items


def _source_pairs():
    """{module key: [(schema, fn)]} for every enabled tool source, without side effects."""
    out = {}
    for key, is_plugin in [(n, False) for n in tools.CORE] + [(n, True) for n in tools.PLUGINS] + \
                          [(n, False) for n in tools.EXTRA] + [(tools.LAST, False)]:
        if is_plugin and not config.plugin_on(key):
            continue
        try:
            m = importlib.import_module(f".plugins.{key}" if is_plugin else f".{key}", __package__)
            pairs, _ = m.provide()
            out[key] = pairs
        except Exception:
            continue
    return out


def _trial_skills():
    try:
        return skills.listing().get("trial", [])
    except Exception:
        return []


def run_tool(name, args=None):
    """Execute one tool straight from the console (no LLM): used by the 技能库「立即执行」."""
    schemas, run, _hints, _force = tools.collect("")
    fn = run.get(name)
    if fn is None:
        return {"ok": False, "error": f"没有可用的技能 {name}（相关插件可能已关闭或技能未安装）"}
    spec = next(((s.get("function") or {}) for s in schemas
                 if (s.get("function") or {}).get("name") == name), {})
    props = (spec.get("parameters") or {}).get("properties") or {}
    args = args if isinstance(args, dict) else {}
    clean = {}
    for k, v in args.items():
        if k not in props or v is None or v == "":
            continue
        t = props[k].get("type")
        try:
            if t == "integer" and not isinstance(v, bool):
                v = int(float(v))
            elif t == "number" and not isinstance(v, bool):
                v = float(v)
            elif t == "boolean":
                v = v if isinstance(v, bool) else str(v).lower() in ("1", "true", "yes", "on")
            elif t in ("array", "object") and isinstance(v, str):
                v = json.loads(v)
        except Exception:
            return {"ok": False, "error": f"参数「{PARAM_LABELS.get(k, k)}」格式不正确"}
        clean[k] = v
    try:
        res = fn(**clean)
    except Exception as e:
        return {"ok": False, "error": f"{type(e).__name__}: {e}"[:300]}
    ok = not (isinstance(res, dict) and res.get("ok") is False)
    err = "" if ok else str((res or {}).get("error") or (res or {}).get("hint") or "执行未成功")[:300]
    try:
        txt = json.dumps(res, ensure_ascii=False, default=str)
    except Exception:
        txt = str(res)
    if len(txt) > 6000:
        res = txt[:6000] + " …"
    return {"ok": ok, "result": res, "error": err}

_holo_cache = {"t": 0.0, "items": []}
_holo_lock = threading.Lock()


def _read(path, default=""):
    try:
        return path.read_text(encoding="utf-8").strip()
    except Exception:
        return default


def _version():
    v = _read(paths.APP / "installed")
    return v[:20] if v else ""


def _mask(secret):
    if not secret:
        return ""
    if len(secret) <= 8:
        return "已设置"
    return secret[:4] + "…" + secret[-2:]


def _amap_key():
    return str(config.section("amap").get("key") or "")


def _places():
    try:
        ps = json.loads((DATA / "places.json").read_text(encoding="utf-8"))
    except Exception:
        ps = {}
    out = {}
    for label in ("home", "work"):
        v = ps.get(label)
        out[label] = ({"query": v.get("query") or v.get("name") or "", "name": v.get("name") or "",
                       "city": v.get("city") or "", "address": v.get("address") or ""}
                      if isinstance(v, dict) else None)
    return out


def _tool_list(mod):
    """[(name, description)] a tool source provides right now (empty when it needs config first)."""
    out = []
    if not mod or not hasattr(mod, "provide"):
        return out
    try:
        pairs, _hint = mod.provide()
        for schema, _fn in pairs:
            fn = schema.get("function") or {}
            out.append({"name": fn.get("name", ""), "desc": (fn.get("description") or "")[:200]})
    except Exception as e:
        out.append({"name": "", "desc": f"读取失败：{type(e).__name__}: {e}"[:120]})
    return out


def _plugin_status(name):
    rows = []
    try:
        if name == "amap":
            k = _amap_key()
            rows.append(("高德 Key", _mask(k) if k else "未设置"))
            rows.append(("天气源", "高德" if k else ("Open-Meteo（免 Key）" if weather.city() else "未设置城市")))
            ps = _places()
            for label, word in (("home", "家"), ("work", "公司")):
                rows.append((word + "地址", ps[label]["query"] if ps.get(label) else "未保存"))
        elif name == "mihome":
            f = DATA / "mihome.json"
            n, names = 0, []
            if f.exists():
                try:
                    devs = json.loads(f.read_text(encoding="utf-8"))
                    devs = devs if isinstance(devs, list) else []
                    n = len(devs)
                    names = [str(d.get("name") or "") for d in devs if isinstance(d, dict) and d.get("name")][:6]
                except Exception:
                    n = 0
            rows.append(("设备密钥", f"已保存 {n} 台设备" if n else "未登录（运行 connect 脚本扫码）"))
            if names:
                rows.append(("设备", "、".join(names) + (" 等" if n > len(names) else "")))
            rows.append(("服务器区域", config.section("mihome").get("server") or "cn"))
        elif name == "harness":
            p = str(config.section("harness").get("path") or "")
            rows.append(("dsh 路径", p if p else "未设置（使用 PATH 中的 dsh）"))
            try:
                hm = importlib.import_module(".plugins.harness", __package__)
                found = hm.dsh()
            except Exception:
                found = None
            rows.append(("检测结果", f"已找到：{found}" if found else "未检测到 dsh（后台任务不可用，可选）"))
        elif name == "earth_migration":
            try:
                em = importlib.import_module(".plugins.earth_migration", __package__)
                rows.append(("大型演示包", "已下载" if em.installed() else "未下载（首次点击卡片时下载）"))
            except Exception as e:
                rows.append(("大型演示包", f"检测失败：{type(e).__name__}"))
        else:
            rows.append(("状态", "已就绪" if config.plugin_on(name) else "已关闭"))
    except Exception as e:
        rows.append(("状态", f"检测失败：{type(e).__name__}"))
    return [{"k": k, "v": v} for k, v in rows]


def _cfg_rows(rows):
    out = []
    for r in rows:
        r = dict(r)
        key = r["key"]
        sec, leaf = key.split(".", 1) if "." in key else ("", key)
        val = config.section(sec).get(leaf, "") if sec else config.get(key, "")
        r["value"] = val if isinstance(val, str) else str(val)
        out.append(r)
    return out


def _plugins():
    out = []
    for name in tools.PLUGINS:
        info = PLUGIN_INFO.get(name, {"title": name, "desc": ""})
        mod = None
        try:
            mod = tools.plugin(name) or importlib.import_module(f".plugins.{name}", __package__)
        except Exception as e:
            mod = None
        tl = _tool_list(mod)
        if not tl:
            tl = [{"name": n, "desc": "配置 / 开启后可用"} for n in PLUGIN_TOOL_HINTS.get(name, [])]
        out.append({
            "name": name,
            "title": info.get("title", name),
            "desc": info.get("desc", ""),
            "where": info.get("where", ""),
            "note": info.get("note", ""),
            "on": config.plugin_on(name),
            "restart": True,
            "config": _cfg_rows(info.get("config", [])),
            "tools": tl,
            "status": _plugin_status(name),
        })
    return out


def _builtins():
    out = []
    for name in tools.CORE + [tools.LAST]:
        title, desc = BUILTIN_INFO.get(name, (name, ""))
        try:
            mod = importlib.import_module(f".{name}", __package__)
        except Exception:
            mod = None
        out.append({"name": name, "title": title, "desc": desc, "tools": _tool_list(mod)})
    return out


def _holo_cards():
    now = time.time()
    with _holo_lock:
        if _holo_cache["items"] and now - _holo_cache["t"] < 120:
            return _holo_cache["items"]
    try:
        from . import hologram
        items = [{"file": i.get("file", ""), "title": i.get("title") or i.get("file", ""),
                  "parts": i.get("parts", 0), "src": i.get("src", "")}
                 for i in hologram.catalog() if i.get("file")]
    except Exception as e:
        print(f"console: holo catalog failed: {type(e).__name__}: {e}", flush=True)
        items = []
    with _holo_lock:
        _holo_cache["t"], _holo_cache["items"] = now, items
    return items


def _em_card_desc():
    try:
        em = importlib.import_module(".plugins.earth_migration", __package__)
        return "大型演示 · 已下载，可直接播放" if em.installed() else "大型演示 · 首次需下载"
    except Exception:
        return "大型演示 · 首次需下载"


def _cards():
    cards = [{"id": "hololib", "group": "3D 全息", "title": "3D 拆解库",
              "desc": "浏览全部拆解资产：内置模型 + ~/.jarvis/holo"}]
    for it in _holo_cards()[:12]:
        cards.append({"id": "holo:" + it["file"], "group": "3D 全息", "title": it["title"],
                      "desc": f'{it["parts"]} 个部件 · {it["src"]}'})
    cards += [
        {"id": "starship", "group": "3D 演示", "title": "Starship 发射回收", "desc": "快捷键 Ctrl+Shift+S"},
        {"id": "roadster", "group": "3D 演示", "title": "Roadster 冷气推进悬停", "desc": "快捷键 Ctrl+Shift+R"},
        {"id": "optimus", "group": "3D 演示", "title": "Optimus 行走", "desc": "快捷键 Ctrl+Shift+O"},
        {"id": "earth", "group": "3D 演示", "title": "地球此刻", "desc": "实时地球与航班卡片墙 · Ctrl+Shift+E"},
        {"id": "em", "group": "3D 演示", "title": "流浪地球计划", "desc": _em_card_desc()},
        {"id": "creator", "group": "数据与工具", "title": "创作汇报", "desc": "识别桌面抖音后台截图并显示数据"},
        {"id": "brain", "group": "数据与工具", "title": "BRAIN 大脑窗口", "desc": "本地大模型对话、工具调用、图片"},
        {"id": "abilities", "group": "数据与工具", "title": "技能与能力清单", "desc": "已装技能、试用中技能、学习清单"},
        {"id": "schedule", "group": "面板", "title": "今日安排", "desc": "定位到左侧今日安排面板"},
        {"id": "report", "group": "面板", "title": "工作汇报", "desc": "定位到左侧工作汇报面板"},
        {"id": "hand", "group": "自动化", "title": "手势识别", "desc": "打开 / 关闭摄像头手势控制"},
        {"id": "listen", "group": "自动化", "title": "暂停 / 恢复聆听", "desc": "快捷键 M"},
    ]
    return cards


def _weather_block():
    key = _amap_key()
    enabled = config.plugin_on("amap")
    cty = weather.city()
    last, err = weather.last()
    src = "amap" if (key and enabled) else ("open-meteo" if cty else "none")
    return {
        "city": cty, "cities": weather.cities(),
        "source": src, "has_amap_key": bool(key), "amap_key_hint": _mask(key),
        "plugin_on": enabled, "last": last if isinstance(last, dict) else None, "error": err,
    }


def _paths():
    return {
        "config": str(CONFIG), "data": str(DATA), "workspace": str(paths.workspace()),
        "log": str(DATA / "voice.log"), "holo": str(paths.HOLO), "skills": str(paths.SKILLS),
        "memory": str(paths.MEMORY), "models": str(paths.MODELS),
    }


def status():
    cfg = config.load()
    values = {k: cfg.get(k, "") or "" for k in TEXT}
    values.update({k: (cfg.get(k) or CHOICE_DEFAULT[k]) for k in CHOICE})
    values.update({k: bool(cfg.get(k, k in ("allow_barge", "idle_keep_open"))) for k in BOOL})
    try:
        sk = skills.listing()
        sk_stat = {"installed": len(sk.get("installed", [])), "trial": len(sk.get("trial", [])),
                   "learning": len([i for i in skills.learning() if i.get("state") in ("new", "approved", "building", "trial", "stuck")])}
    except Exception:
        sk_stat = {"installed": 0, "trial": 0, "learning": 0}
    try:
        ag = agents.snapshot().get("items", [])
    except Exception:
        ag = []
    try:
        from . import schedule as sched
        sl = sched.load()
        s_items = [{"id": i.get("id"), "start": i.get("start", ""), "end": i.get("end", ""),
                    "title": i.get("title") or i.get("title_en") or "", "note": i.get("note", ""),
                    "done": bool(i.get("done"))} for i in sl.get("items", [])]
        schedule_block = {"day": sl.get("day") or sched._day(), "items": s_items,
                          "note": sl.get("note") or "",
                          "done": sum(1 for i in s_items if i["done"]), "total": len(s_items)}
    except Exception:
        schedule_block = {"day": "", "items": [], "done": 0, "total": 0}
    base, _key, model = config.llm()
    try:
        from . import sysmon
        sm = sysmon.sample()
    except Exception:
        sm = None
    try:
        from . import voiceprint
        vp = voiceprint.VP.status()
    except Exception as e:
        vp = {"ok": False, "state": f"error: {type(e).__name__}"}
    try:
        sk = skills.listing()
        skills_detail = {
            "installed": [{"name": s.get("name") or s.get("folder"), "folder": s.get("folder"),
                           "description": (s.get("description") or "")[:160]} for s in sk.get("installed", [])],
            "trial": [{"name": s.get("name") or s.get("folder"), "folder": s.get("folder"),
                       "description": (s.get("description") or "")[:160]} for s in sk.get("trial", [])],
            "learning": [{"id": i.get("id"), "what": i.get("what") or "", "state": i.get("state") or "",
                          "changed": i.get("changed") or ""} for i in skills.learning()
                         if i.get("state") in ("new", "approved", "building", "trial", "stuck")],
        }
    except Exception:
        skills_detail = {"installed": [], "trial": [], "learning": []}
    try:
        mem_notes = memory.notes()[-30:]
    except Exception:
        mem_notes = []
    econf = config.section("earth")
    ehome = econf.get("home") if isinstance(econf.get("home"), dict) else None
    earth_block = {"city": econf.get("city") or "", "home": ehome}
    return {
        "type": "syscfg", "kind": "status", "version": _version(),
        "values": values, "weather": _weather_block(), "places": _places(),
        "earth": earth_block,
        "plugins": _plugins(), "builtins": _builtins(), "cards": _cards(),
        "library": _library(),
        "agents": ag, "skills": sk_stat, "skills_detail": skills_detail,
        "voiceprint": vp, "sysmon": sm, "voices": {"zh_tts": _zh_voice_ready()},
        "memory": {"notes": mem_notes}, "paths": _paths(),
        "schedule": schedule_block, "llm": {"model": model or "", "configured": bool(base and model)},
        "restart": list(RESTART),
    }


def save(values=None, plugins=None, cfg=None, wx=None):
    values = values if isinstance(values, dict) else {}
    cfg = cfg if isinstance(cfg, dict) else {}
    changes, warnings = {}, []

    for k in TEXT:
        if k in values:
            changes[k] = str(values[k]).strip()
    for k, opts in CHOICE.items():
        if values.get(k) in opts:
            changes[k] = values[k]
    for k in BOOL:
        if k in values:
            changes[k] = bool(values[k])
    if changes.get("voice_lang") == "zh" and not _zh_voice_ready():
        return {"type": "syscfg", "kind": "error",
                "error": "缺少中文语音模型 kokoro-multi-lang-v1_1，切到 zh 后 铁蛋系统 会无法启动；请先安装模型或保持 en。"}

    # plugin switches (merge so one switch does not erase the others)
    if isinstance(plugins, dict) and plugins:
        merged = dict(config.section("plugins"))
        for n, on in plugins.items():
            if isinstance(n, str) and n and isinstance(on, bool):
                merged[n] = on
        changes["plugins"] = merged

    # weather city / multi-city carousel
    city_changed = False
    if isinstance(wx, dict) and ("cities" in wx or "city" in wx):
        before = (weather.city(), weather.cities())
        if "cities" in wx:
            cities_in = [str(x).strip() for x in (wx.get("cities") or []) if str(x).strip()][:8]
            new_city = str(wx.get("city") or "").strip()
            if new_city and new_city not in cities_in:
                cities_in.insert(0, new_city)
            weather.set_cities(cities_in, default=new_city or None)
        else:
            weather.set_city(str(wx.get("city") or "").strip())
        city_changed = (weather.city(), weather.cities()) != before

    # AMap key: blank = keep the saved key, "amap.clear" = remove it
    if cfg.get("amap.clear"):
        a = dict(config.section("amap"))
        a.pop("key", None)
        changes["amap"] = a or None
    elif isinstance(cfg.get("amap.key"), str) and cfg["amap.key"].strip():
        a = dict(config.section("amap"))
        a["key"] = cfg["amap.key"].strip()
        changes["amap"] = a

    # home / work addresses (need an AMap key to geocode)
    for label, word in (("home", "家"), ("work", "公司")):
        q = cfg.get(f"places.{label}")
        if isinstance(q, str) and q.strip():
            try:
                old = _places().get(label)
                if old and old.get("query") == q.strip():
                    continue
                am = tools.plugin("amap")
                if not (am and am.key()):
                    warnings.append(f"{word}地址未保存：需要先在「天气与位置」填写高德 Key")
                else:
                    am.save_place(label, q.strip())
            except Exception as e:
                warnings.append(f"{word}地址保存失败：{type(e).__name__}: {e}"[:160])

    # other plugin config
    for key in ("harness.path", "mihome.server"):
        if key in cfg:
            sec, leaf = key.split(".", 1)
            cur = dict(config.section(sec))
            v = str(cfg[key] or "").strip()
            if v:
                cur[leaf] = v
            else:
                cur.pop(leaf, None)
            changes[sec] = cur or None

    config.update(**changes)
    weather.clear_cache()
    if city_changed and weather.city():
        try:
            weather.current()                      # validate the new city right away (cached for push_world)
        except Exception as e:
            warnings.append(f"城市「{weather.city()}」暂时查询失败：{type(e).__name__}: {e}"[:160])

    # Earth-now home: an explicit city wins; without one, follow the weather city when no earth home is set yet
    earth_moved = False
    econf = dict(config.section("earth"))
    if cfg.get("earth.clear"):
        econf.pop("home", None); econf.pop("city", None)
        config.update(earth=econf or None); earth_moved = True
    elif isinstance(cfg.get("earth.city"), str) and cfg["earth.city"].strip():
        try:
            g = weather._geocode(cfg["earth.city"].strip())
            econf["home"] = {"lat": g["lat"], "lon": g["lon"], "name": g["name"]}
            econf["city"] = cfg["earth.city"].strip()
            config.update(earth=econf); earth_moved = True
        except Exception as e:
            warnings.append(f"地球位置未保存：{type(e).__name__}: {e}"[:160])
    elif not econf.get("home") and weather.city():
        try:
            g = weather._geocode(weather.city())
            econf["home"] = {"lat": g["lat"], "lon": g["lon"], "name": g["name"]}
            econf["city"] = weather.city()
            config.update(earth=econf); earth_moved = True
        except Exception:
            pass
    if earth_moved:
        try:
            from .plugins import earth as _earth
            _earth._home.clear()
        except Exception:
            pass
    r = status()
    r["kind"] = "saved"
    r["warnings"] = warnings
    return r


def handle(msg):
    t = msg.get("type")
    if t in ("syscfg_status", "console_status"):
        return status()
    if t in ("syscfg_save", "console_save"):
        return save(msg.get("values"), msg.get("plugins"), msg.get("cfg"), msg.get("weather"))
    return {"type": "syscfg", "kind": "error", "error": f"unknown {t}"}
