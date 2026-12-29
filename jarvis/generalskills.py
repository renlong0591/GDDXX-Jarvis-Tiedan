"""通用技能库: ready-to-use everyday skills shipped with 铁蛋系统 — no learning step needed.

Each skill is a plain Python function exposed as a tool for the voice layer (and therefore for the 控制台 →
技能库 page): date & time, a safe calculator, unit conversion, random picker / coin / dice, timers and
opening a website in the system browser. State (timers) lives in ~/.jarvis/timers.json.
"""
import ast
import json
import math
import operator
import random as _random
import re
import threading
import time
import webbrowser
from pathlib import Path

from .paths import DATA

TIMERS = DATA / "timers.json"
_lock = threading.Lock()


# ------------------------------------------------------------------ 日期与时间
_WEEK = ("星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日")


def get_datetime(**_):
    """现在几点、今天几号、星期几。"""
    now = time.localtime()
    return {"ok": True, "date": time.strftime("%Y-%m-%d", now), "time": time.strftime("%H:%M:%S", now),
            "weekday": _WEEK[now.tm_wday], "timestamp": int(time.time()),
            "text": f"现在是 {time.strftime('%Y年%m月%d日 %H:%M', now)}，{_WEEK[now.tm_wday]}"}


# ------------------------------------------------------------------ 计算器（安全 AST，不使用 eval）
_BIN = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
        ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv, ast.Mod: operator.mod,
        ast.Pow: operator.pow}
_FN = {"sqrt": math.sqrt, "abs": abs, "round": round, "sin": math.sin, "cos": math.cos, "tan": math.tan,
       "log": math.log, "log10": math.log10, "exp": math.exp, "floor": math.floor, "ceil": math.ceil}
_CONST = {"pi": math.pi, "e": math.e}


def _eval(node):
    if isinstance(node, ast.Expression):
        return _eval(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return node.value
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        v = _eval(node.operand)
        return v if isinstance(node.op, ast.UAdd) else -v
    if isinstance(node, ast.BinOp) and type(node.op) in _BIN:
        a, b = _eval(node.left), _eval(node.right)
        if isinstance(node.op, ast.Pow) and abs(b) > 1000:
            raise ValueError("指数过大")
        return _BIN[type(node.op)](a, b)
    if isinstance(node, ast.Name) and node.id in _CONST:
        return _CONST[node.id]
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in _FN and not node.keywords:
        return _FN[node.func.id](*[_eval(a) for a in node.args])
    if isinstance(node, ast.Tuple):
        return tuple(_eval(e) for e in node.elts)
    raise ValueError("不支持的表达式")


def _norm_expr(s):
    for a, b in (("×", "*"), ("÷", "/"), ("（", "("), ("）", ")"), ("，", ","), ("−", "-"), ("^", "**")):
        s = s.replace(a, b)
    s = s.replace("百分之", "")
    s = re.sub(r"(\d+(?:\.\d+)?)\s*%", lambda m: f"({m.group(1)}/100)", s)
    return s.strip()


def calculate(expression="", **_):
    """四则运算、百分比、幂、开方、三角函数等。"""
    expr = _norm_expr(str(expression or ""))
    if not expr:
        return {"ok": False, "error": "表达式为空"}
    try:
        tree = ast.parse(expr, mode="eval")
        val = _eval(tree)
    except Exception as e:
        return {"ok": False, "error": f"算不了：{type(e).__name__}: {e}"[:160]}
    if isinstance(val, float):
        r = round(val, 10)
        out = int(r) if r == int(r) else r
    else:
        out = val
    return {"ok": True, "expression": expr, "result": out, "text": f"{expr} = {out}"}


# ------------------------------------------------------------------ 单位换算
_UNITS = {
    "length": {"m": 1, "km": 1000, "cm": 0.01, "mm": 0.001, "mi": 1609.344, "mile": 1609.344, "ft": 0.3048,
               "in": 0.0254, "yd": 0.9144, "nmi": 1852,
               "米": 1, "公里": 1000, "千米": 1000, "厘米": 0.01, "毫米": 0.001, "英里": 1609.344,
               "英尺": 0.3048, "英寸": 0.0254, "码": 0.9144, "海里": 1852},
    "mass": {"kg": 1, "g": 0.001, "mg": 1e-6, "t": 1000, "lb": 0.45359237, "oz": 0.028349523,
             "公斤": 1, "千克": 1, "克": 0.001, "吨": 1000, "斤": 0.5, "两": 0.05, "磅": 0.45359237, "盎司": 0.028349523},
    "speed": {"m/s": 1, "km/h": 1 / 3.6, "kph": 1 / 3.6, "mph": 0.44704, "kn": 0.514444,
              "米每秒": 1, "公里每小时": 1 / 3.6, "公里/小时": 1 / 3.6, "英里每小时": 0.44704, "节": 0.514444},
    "data": {"b": 1, "kb": 1024, "mb": 1024 ** 2, "gb": 1024 ** 3, "tb": 1024 ** 4,
             "字节": 1, "k": 1024, "m": 1024 ** 2, "g": 1024 ** 3},
    "time": {"s": 1, "sec": 1, "min": 60, "h": 3600, "hr": 3600, "d": 86400, "day": 86400, "week": 604800,
             "秒": 1, "分钟": 60, "小时": 3600, "天": 86400, "周": 604800, "星期": 604800},
    "area": {"m2": 1, "km2": 1e6, "ha": 1e4, "mu": 666.6667, "ft2": 0.092903, "acre": 4046.856,
             "平方米": 1, "平方公里": 1e6, "公顷": 1e4, "亩": 666.6667, "平方英尺": 0.092903, "英亩": 4046.856},
    "volume": {"l": 1, "ml": 0.001, "m3": 1000, "gal": 3.785412, "cup": 0.2365882,
               "升": 1, "毫升": 0.001, "立方米": 1000, "加仑": 3.785412, "杯": 0.2365882},
}
_TEMP = {"c": "c", "°c": "c", "摄氏度": "c", "摄氏": "c", "celsius": "c",
         "f": "f", "°f": "f", "华氏度": "f", "华氏": "f", "fahrenheit": "f", "k": "k", "开尔文": "k", "k开": "k"}


def _temp_convert(v, a, b):
    if a == b:
        return v
    c = v if a == "c" else (v - 32) * 5 / 9 if a == "f" else v - 273.15
    return c if b == "c" else c * 9 / 5 + 32 if b == "f" else c + 273.15


def convert_units(value=None, from_unit="", to_unit="", **_):
    """长度 / 重量 / 温度 / 速度 / 数据 / 时间 / 面积 / 体积换算。"""
    try:
        v = float(value)
    except Exception:
        return {"ok": False, "error": "数值无效，请给出数字"}
    a, b = str(from_unit or "").strip().lower(), str(to_unit or "").strip().lower()
    a, b = a.replace(" ", ""), b.replace(" ", "")
    if a in _TEMP and b in _TEMP:
        out = _temp_convert(v, _TEMP[a], _TEMP[b])
        r = round(out, 2)
        return {"ok": True, "value": v, "from": from_unit, "to": to_unit, "result": r,
                "text": f"{v:g} {from_unit} = {r:g} {to_unit}"}
    for cat, table in _UNITS.items():
        if a in table and b in table:
            r = round(v * table[a] / table[b], 6)
            return {"ok": True, "value": v, "from": from_unit, "to": to_unit, "result": r, "category": cat,
                    "text": f"{v:g} {from_unit} = {r:g} {to_unit}"}
    return {"ok": False, "error": f"不支持的单位换算：{from_unit} → {to_unit}",
            "hint": "支持 长度/重量/温度/速度/数据/时间/面积/体积，如 km→米、kg→斤、C→F、GB→MB、小时→分钟"}


# ------------------------------------------------------------------ 随机选择
def random_pick(mode="pick", choices=None, count=1, minimum=1, maximum=100, **_):
    """帮我选一个 / 抛硬币 / 掷骰子 / 随机数。"""
    m = str(mode or "pick").lower()
    if m in ("coin", "硬币", "抛硬币"):
        r = _random.choice(["正面", "反面"])
        return {"ok": True, "result": r, "text": f"硬币是：{r}"}
    if m in ("dice", "骰子", "掷骰子"):
        n = max(1, min(6, int(count or 1)))
        rolls = [_random.randint(1, 6) for _ in range(n)]
        return {"ok": True, "result": rolls, "text": "骰子：" + "、".join(map(str, rolls))}
    if m in ("number", "数字", "随机数"):
        lo, hi = int(minimum), int(maximum)
        if lo > hi:
            lo, hi = hi, lo
        r = _random.randint(lo, hi)
        return {"ok": True, "result": r, "text": f"{lo} 到 {hi} 之间：{r}"}
    items = [str(x).strip() for x in (choices or []) if str(x).strip()]
    if not items:
        return {"ok": False, "error": "请给出要选择的候选项，例如 choices=['火锅','烧烤','面馆']"}
    n = max(1, min(len(items), int(count or 1)))
    picked = _random.sample(items, n)
    return {"ok": True, "result": picked, "text": "我选：" + "、".join(picked)}


# ------------------------------------------------------------------ 定时提醒
def _load_timers():
    try:
        data = json.loads(TIMERS.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _save_timers(items):
    TIMERS.parent.mkdir(parents=True, exist_ok=True)
    tmp = TIMERS.with_suffix(".tmp")
    tmp.write_text(json.dumps(items, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(TIMERS)


def add_timer(seconds, label):
    with _lock:
        items = _load_timers()
        now = time.time()
        rec = {"id": len(items) + 1, "created": now, "due": now + seconds, "label": label}
        items.append(rec)
        _save_timers(items)
    return rec


def set_timer(minutes=None, seconds=None, label="", **_):
    """N 分钟 / 秒后提醒我。"""
    try:
        secs = float(seconds or 0) + float(minutes or 0) * 60
    except Exception:
        secs = 0
    if secs <= 0:
        return {"ok": False, "error": "请给出大于 0 的分钟数或秒数"}
    if secs > 7 * 86400:
        return {"ok": False, "error": "提醒时间最长 7 天"}
    text = str(label or "时间到了").strip()[:60]
    rec = add_timer(secs, text)
    due = time.strftime("%H:%M:%S", time.localtime(rec["due"]))
    if secs >= 60:
        wait = f"{secs / 60:g} 分钟"
    else:
        wait = f"{secs:g} 秒"
    return {"ok": True, "due": due, "seconds": secs, "label": text,
            "text": f"好的，{wait}后（{due}）提醒你：{text}"}


def due_timers():
    """Pop the timers that are due; the service speaks them and shows a notice."""
    fired = []
    with _lock:
        items = _load_timers()
        if not items:
            return fired
        now = time.time()
        keep = []
        for it in items:
            (fired if it.get("due", 0) <= now else keep).append(it)
        if fired:
            _save_timers(keep)
    return fired


def upcoming():
    """Pending timers for the console."""
    return [{"id": it.get("id"), "label": it.get("label") or "提醒",
             "due": time.strftime("%H:%M:%S", time.localtime(it.get("due", 0))),
             "in_s": max(0, int(it.get("due", 0) - time.time()))} for it in _load_timers()]


# ------------------------------------------------------------------ 打开网页
def open_website(url="", **_):
    """在系统默认浏览器中打开一个网址。"""
    u = str(url or "").strip().strip('"\'<>')
    if not u:
        return {"ok": False, "error": "请给出网址"}
    if not re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", u):
        u = "https://" + u
    if not u.lower().startswith(("http://", "https://")):
        return {"ok": False, "error": "只支持 http / https 网址"}
    try:
        webbrowser.open(u)
    except Exception as e:
        return {"ok": False, "error": f"{type(e).__name__}: {e}"[:160]}
    return {"ok": True, "url": u, "text": f"已在浏览器打开 {u}"}


# ------------------------------------------------------------------ 工具注册
def _schema(name, desc, props=None, required=None):
    return {"type": "function", "function": {
        "name": name, "description": desc,
        "parameters": {"type": "object", "properties": props or {}, "required": required or []}}}


def provide():
    pairs = [
        (_schema("get_datetime", "Current local date, weekday and time. Use for 现在几点 / 今天几号 / 星期几 questions."),
         get_datetime),
        (_schema("calculate", "Safe arithmetic: + - * / % **, parentheses, percentages, sqrt/sin/cos/log/round. "
                             "Always use this instead of doing arithmetic in your head.",
                 {"expression": {"type": "string", "description": "e.g. (1200*0.85)+56 or sqrt(2)"}}, ["expression"]),
         calculate),
        (_schema("convert_units", "Convert between units: length, mass, temperature, speed, data, time, area, volume. "
                                  "Accepts Chinese or English unit names (km, 米, kg, 斤, C, F, GB, MB, 小时, 分钟 ...).",
                 {"value": {"type": "number", "description": "number to convert"},
                  "from_unit": {"type": "string", "description": "source unit, e.g. km / 公里 / C / kg / GB"},
                  "to_unit": {"type": "string", "description": "target unit"}}, ["value", "from_unit", "to_unit"]),
         convert_units),
        (_schema("random_pick", "Pick randomly: mode='pick' with choices; 'coin' for 抛硬币; 'dice' for 掷骰子; "
                                "'number' for a random integer between minimum and maximum.",
                 {"mode": {"type": "string", "enum": ["pick", "coin", "dice", "number"]},
                  "choices": {"type": "array", "items": {"type": "string"}, "description": "candidates for 'pick'"},
                  "count": {"type": "integer", "description": "how many to pick / how many dice"},
                  "minimum": {"type": "integer"}, "maximum": {"type": "integer"}}),
         random_pick),
        (_schema("set_timer", "Set a countdown reminder; the assistant speaks it when time is up. Use minutes or seconds.",
                 {"minutes": {"type": "number", "description": "e.g. 10 for 10 minutes"},
                  "seconds": {"type": "number"},
                  "label": {"type": "string", "description": "what to remind the user, e.g. 关火"}}),
         set_timer),
        (_schema("open_website", "Open a website in the computer's default browser.",
                 {"url": {"type": "string", "description": "e.g. baidu.com or https://..."}}, ["url"]),
         open_website),
    ]
    hint = (" General everyday skills are always available — do not say you need to learn them: get_datetime (now), "
            "calculate (arithmetic), convert_units (unit conversion), random_pick (choose/coin/dice/number), "
            "set_timer (remind after N minutes), open_website (open a URL in the browser). Use them instead of "
            "guessing numbers, dates or conversions.")
    return pairs, hint
