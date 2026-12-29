"""在线皮肤库（皮肤工坊）：从开源项目下载配色皮肤，安装到 ~/.jarvis/skins/*.json。

数据源（全部免 Key、实时联网获取）：
  - DaisyUI 主题库（npm daisyui，MIT）：14 套深色主题，经 jsDelivr CDN 下载 CSS 主题文件解析配色；
  - Agent 战术大屏（GitHub CYBERDADDYLEO/agent-display）：同款视觉语言里尚未内置的主题（park / hq）；
  - Catppuccin 调色板（GitHub catppuccin/palette，MIT）：Mocha / Macchiato / Frappé 三套深色风味；
  - 自定义注册表（可选，config.json 的 skins.registry = "https://…/catalog.json"）与任意皮肤包直链。

皮肤包格式（JSON）：
  {"id": "daisyui-dracula", "name": "德古拉", "en": "DRACULA", "author": "DaisyUI", "license": "MIT",
   "source": "daisyui", "desc": "…", "coreKind": "nebula|neural|forge|ion|works|factory|spider|ops|null",
   "bg": "ring|forge|ion|null",
   "roles": {"pri": "255,121,198", "acc": "…", "bg": "…", "pnl": "…", "ink0": "…", …共 15 项…},
   "core": {"warm": [r,g,b], "cool": [r,g,b], "neb": [1,1,1]}}
"""
import concurrent.futures
import json
import math
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

from . import config
from . import paths

SKIN_DIR = paths.DATA / "skins"
CACHE_DIR = paths.DATA / "cache" / "skins"

BUILTIN_IDS = {"jarvis", "ring", "forge", "ion", "blueprint", "warroom", "workshop", "nebula", "weave"}
CORES = ("nebula", "neural", "ops", "factory", "works", "spider", "ion", "forge", "park", "hq", "aurora", "prism", "map", "brain", "dragon")
BG_KINDS = ("ring", "forge", "ion")
ROLE_KEYS = ("pri", "line", "soft", "hi", "deep", "ink", "acc", "accl", "acch", "accp",
             "bg", "pnl", "wbg", "ink0", "ink2", "ink3")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Jarvis/2.0 skin-store"
MAX_PACK = 128 * 1024
MAX_HTML = 4 * 1024 * 1024

SOURCES = {
    "daisyui": {"name": "DaisyUI 主题库", "author": "daisyUI", "license": "MIT",
                "url": "https://github.com/saadeghi/daisyui",
                "note": "开源组件库的深色配色主题，经 jsDelivr 下载"},
    "agentdisplay": {"name": "Agent 战术大屏", "author": "赛博老爸", "license": "PolyForm Noncommercial 1.0.0",
                     "url": "https://github.com/CYBERDADDYLEO/agent-display",
                     "note": "同款视觉语言的开源项目里尚未内置的主题"},
    "catppuccin": {"name": "Catppuccin", "author": "Catppuccin", "license": "MIT",
                   "url": "https://github.com/catppuccin/palette",
                   "note": "广受欢迎的开源配色方案（深色三风味）"},
    "registry": {"name": "自定义注册表", "author": "", "license": "",
                 "url": "", "note": "来自 config.json 中 skins.registry 指定的目录"},
    "url": {"name": "链接安装", "author": "", "license": "",
            "url": "", "note": "从任意皮肤包直链下载"},
}

# ---------------------------------------------------------------- HTTP helpers
def _http(url, timeout=15, limit=MAX_PACK):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = r.read(limit + 1)
    if len(data) > limit:
        raise ValueError(f"内容超过大小上限（{limit // 1024} KB）")
    return data


def _fetch(urls, timeout=15, limit=MAX_PACK):
    """Try mirrors in order; returns (bytes, final_url)."""
    errs = []
    for u in urls:
        try:
            return _http(u, timeout=timeout, limit=limit), u
        except Exception as e:
            errs.append(f"{urllib.parse.urlparse(u).netloc}: {type(e).__name__} {str(e)[:60]}")
    raise RuntimeError("全部下载源都失败（" + "；".join(errs[:3]) + "）")


def _gh_mirrors(owner, repo, ref, path, raw_host="raw.githubusercontent.com"):
    base = f"{owner}/{repo}/{ref}/{path}"
    return [
        f"https://{raw_host}/{base}",
        f"https://cdn.jsdelivr.net/gh/{owner}/{repo}@{ref}/{path}",
        f"https://fastly.jsdelivr.net/gh/{owner}/{repo}@{ref}/{path}",
    ]


def _raw_url(url):
    """GitHub blob / raw page links -> raw file links."""
    u = (url or "").strip()
    m = re.match(r"^https?://github\.com/([^/]+)/([^/]+)/blob/([^/]+)/(.+)$", u)
    if m:
        return f"https://raw.githubusercontent.com/{m.group(1)}/{m.group(2)}/{m.group(3)}/{m.group(4)}"
    m = re.match(r"^https?://github\.com/([^/]+)/([^/]+)/raw/([^/]+)/(.+)$", u)
    if m:
        return f"https://raw.githubusercontent.com/{m.group(1)}/{m.group(2)}/{m.group(3)}/{m.group(4)}"
    return u


# ---------------------------------------------------------------- cache
def _load_cache(name, ttl, refresh=False):
    if refresh:
        return None
    p = CACHE_DIR / f"{name}.json"
    try:
        if p.exists():
            d = json.loads(p.read_text(encoding="utf-8"))
            if time.time() - float(d.get("at") or 0) < ttl:
                return d.get("data")
    except Exception:
        pass
    return None


def _save_cache(name, data):
    try:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        (CACHE_DIR / f"{name}.json").write_text(
            json.dumps({"at": time.time(), "data": data}, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass


# ---------------------------------------------------------------- colour math
def _trip(s):
    if isinstance(s, (list, tuple)):
        vals = [int(float(x)) for x in s[:3]]
    else:
        vals = [int(float(x.strip())) for x in str(s).split(",")[:3]]
    if len(vals) != 3:
        raise ValueError("颜色必须是 r,g,b 三个数")
    return tuple(max(0, min(255, v)) for v in vals)


def _rgb(t):
    return ",".join(str(max(0, min(255, int(round(v))))) for v in t)


def _mix(a, b, k):
    return tuple(a[i] + (b[i] - a[i]) * k for i in range(3))


def _oklch_to_rgb(L, C, H):
    a = C * math.cos(math.radians(H))
    b = C * math.sin(math.radians(H))
    l_ = L + 0.3963377774 * a + 0.2158037573 * b
    m_ = L - 0.1055613458 * a - 0.0638541728 * b
    s_ = L - 0.0894841775 * a - 1.2914855480 * b
    l, m, s = l_ ** 3, m_ ** 3, s_ ** 3
    r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
    g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
    bb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s

    def gamma(x):
        x = max(0.0, x)
        return 12.92 * x if x <= 0.0031308 else 1.055 * (x ** (1 / 2.4)) - 0.055
    return tuple(max(0, min(255, round(gamma(c) * 255))) for c in (r, g, bb))


def _parse_css_color(v):
    v = (v or "").strip().lower()
    m = re.match(r"oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)", v)
    if m:
        L = float(m.group(1))
        L = L / 100.0 if m.group(2) == "%" else L
        return _oklch_to_rgb(L, float(m.group(3)), float(m.group(4)))
    m = re.match(r"#([0-9a-f]{6})$", v)
    if m:
        h = m.group(1)
        return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
    m = re.match(r"#([0-9a-f]{3})$", v)
    if m:
        return tuple(int(c * 2, 16) for c in m.group(1))
    m = re.match(r"rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)", v)
    if m:
        return tuple(int(m.group(i)) for i in (1, 2, 3))
    return None


def _luminance(t):
    return 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]


def _dist(a, b):
    return sum((a[i] - b[i]) ** 2 for i in range(3)) ** 0.5


def _derive_roles(pri, acc, bg, pnl=None, ink0=None):
    """Build the full 15-role palette the HUD expects from 3–5 anchor colours."""
    W = (255, 255, 255)
    if pnl is None:
        pnl = _mix(bg, pri, 0.06)
    if ink0 is None:
        ink0 = (232, 240, 246)
    # a dark HUD cannot read near-black text: keep ink light when the background is dark
    if _luminance(bg) < 110 and _luminance(ink0) < 120:
        ink0 = (232, 240, 246)
    roles = {
        "pri": _rgb(pri),
        "line": _rgb(_mix(pri, (150, 170, 185), 0.4)),
        "soft": _rgb(_mix(pri, W, 0.3)),
        "hi": _rgb(_mix(pri, W, 0.85)),
        "deep": _rgb(_mix(bg, pri, 0.35)),
        "ink": _rgb(_mix(pri, W, 0.8)),
        "acc": _rgb(acc),
        "accl": _rgb(_mix(acc, W, 0.3)),
        "acch": _rgb(_mix(acc, (255, 60, 20), 0.3)),
        "accp": _rgb(_mix(acc, W, 0.75)),
        "bg": _rgb(bg),
        "pnl": _rgb(pnl),
        "wbg": _rgb(_mix(bg, acc, 0.08)),
        "ink0": _rgb(ink0),
        "ink2": _rgb(_mix(ink0, bg, 0.3)),
        "ink3": _rgb(_mix(ink0, bg, 0.52)),
    }
    return roles


def _core_from(roles):
    pri = _trip(roles["pri"])
    acc = _trip(roles["acc"])
    return {"warm": [round(v / 255, 4) for v in acc],
            "cool": [round(v / 255, 4) for v in pri], "neb": [1, 1, 1]}


# ---------------------------------------------------------------- pack validation
def normalize_pack(raw):
    """Validate an untrusted pack dict and return a clean, complete skin pack."""
    if not isinstance(raw, dict):
        raise ValueError("皮肤包格式错误：不是 JSON 对象")
    pid = str(raw.get("id") or "").strip().lower()
    if not re.match(r"^[a-z][a-z0-9_-]{2,23}$", pid):
        raise ValueError("皮肤标识不合法（需 3–24 位小写字母、数字、- 或 _）")
    if pid in BUILTIN_IDS:
        raise ValueError(f"「{pid}」是内置皮肤标识，不能覆盖")
    name = re.sub(r"\s+", " ", str(raw.get("name") or "")).strip()[:24]
    if not name:
        raise ValueError("缺少皮肤名称")
    en = re.sub(r"\s+", " ", str(raw.get("en") or pid.replace("-", " ").upper())).strip()[:36]
    roles_in = raw.get("roles") if isinstance(raw.get("roles"), dict) else {}
    parsed = {}
    for k in ROLE_KEYS:
        if k in roles_in:
            try:
                parsed[k] = _trip(roles_in[k])
            except Exception:
                raise ValueError(f"颜色字段 {k} 不合法：{roles_in.get(k)!r}")
    for k in ("pri", "acc", "bg"):
        if k not in parsed:
            raise ValueError(f"缺少必要颜色字段 roles.{k}")
    roles = _derive_roles(parsed["pri"], parsed["acc"], parsed["bg"], parsed.get("pnl"), parsed.get("ink0"))
    for k, v in parsed.items():
        roles[k] = _rgb(v)
    core_kind = raw.get("coreKind")
    if core_kind not in CORES:
        core_kind = None
    bg_kind = raw.get("bg")
    if bg_kind not in BG_KINDS:
        bg_kind = None
    core = raw.get("core")
    if not (isinstance(core, dict) and all(isinstance(core.get(k), (list, tuple)) and len(core.get(k)) == 3 for k in ("warm", "cool", "neb"))):
        core = _core_from(roles)
    else:
        try:
            core = {k: [max(0.0, min(1.5, round(float(v), 4))) for v in core[k]] for k in ("warm", "cool", "neb")}
        except Exception:
            core = _core_from(roles)
    pack = {
        "id": pid, "name": name, "en": en,
        "desc": re.sub(r"\s+", " ", str(raw.get("desc") or "")).strip()[:200],
        "author": str(raw.get("author") or "")[:60],
        "license": str(raw.get("license") or "")[:60],
        "source": str(raw.get("source") or "custom")[:24],
        "source_url": str(raw.get("source_url") or "")[:200],
        "version": str(raw.get("version") or "1.0")[:16],
        "roles": {k: roles[k] for k in ROLE_KEYS},
        "core": core,
        "coreKind": core_kind,
        "bg": bg_kind,
        "installed_at": int(raw.get("installed_at") or time.time()),
    }
    return pack


def _preview(pack_or_item):
    """Catalog-facing summary (no full role table needed)."""
    r = pack_or_item.get("roles") or {}
    return {k: r.get(k, "0,0,0") for k in ("bg", "pnl", "pri", "acc", "ink0")}


# ---------------------------------------------------------------- local storage
def installed():
    out = []
    if not SKIN_DIR.exists():
        return out
    for p in sorted(SKIN_DIR.glob("*.json")):
        try:
            raw = json.loads(p.read_text(encoding="utf-8"))
            raw.pop("installed_at", None)
            pack = normalize_pack(raw)
            pack["installed_at"] = int(raw.get("installed_at") or p.stat().st_mtime)
            out.append(pack)
        except Exception:
            continue
    out.sort(key=lambda x: x.get("installed_at", 0))
    return out


def save_pack(raw):
    pack = normalize_pack(raw)
    SKIN_DIR.mkdir(parents=True, exist_ok=True)
    tmp = SKIN_DIR / (pack["id"] + ".tmp")
    tmp.write_text(json.dumps(pack, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(SKIN_DIR / (pack["id"] + ".json"))
    return pack


def remove_pack(pid):
    pid = str(pid or "").strip().lower()
    if pid in BUILTIN_IDS:
        raise ValueError("内置皮肤不能删除")
    if not re.match(r"^[a-z][a-z0-9_-]{2,23}$", pid):
        raise ValueError("皮肤标识不合法")
    p = SKIN_DIR / (pid + ".json")
    if not p.exists():
        raise ValueError("没有找到这个已安装皮肤")
    p.unlink()
    return pid


def import_text(text):
    if len(text or "") > MAX_PACK:
        raise ValueError("皮肤包文件过大")
    try:
        raw = json.loads(text)
    except Exception as e:
        raise ValueError(f"不是有效的 JSON：{e}")
    if isinstance(raw, dict) and isinstance(raw.get("skin"), dict):
        raw = raw["skin"]
    return save_pack(raw)


# ---------------------------------------------------------------- source: DaisyUI
DAISY_CN = {
    "abyss": "深渊", "acid": "酸性", "aqua": "水色", "autumn": "秋日", "black": "纯黑", "bumblebee": "大黄蜂",
    "business": "商务", "caramellatte": "焦糖拿铁", "cmyk": "印刷", "coffee": "咖啡", "corporate": "企业",
    "cupcake": "纸杯蛋糕", "cyberpunk": "赛博朋克", "dark": "暗夜", "dim": "微光", "dracula": "德古拉",
    "emerald": "翡翠", "fantasy": "幻想", "forest": "森林", "garden": "花园", "halloween": "万圣节",
    "lemonade": "柠檬水", "light": "明亮", "lofi": "低保真", "luxury": "奢华", "night": "夜幕",
    "nord": "北欧", "pastel": "粉彩", "retro": "复古", "silk": "丝绸", "sunset": "日落",
    "synthwave": "合成波", "valentine": "情人节", "winter": "冬日", "wireframe": "线框",
}
DAISY_SKIP = {"black"}       # near-monochrome; unreadable as an accent


def _daisy_meta(refresh=False):
    meta = _load_cache("daisyui_meta", 86400, refresh)
    if meta and meta.get("version") and meta.get("themes"):
        return meta
    try:
        info = json.loads(_http("https://data.jsdelivr.com/v1/packages/npm/daisyui", limit=2_000_000).decode("utf-8"))
        ver = str((info.get("tags") or {}).get("latest") or "5")
        files = json.loads(_http(f"https://data.jsdelivr.com/v1/packages/npm/daisyui@{ver}?structure=flat",
                                 limit=2_000_000).decode("utf-8"))
        themes = sorted({f["name"].split("/")[-1][:-4] for f in files.get("files", [])
                         if f.get("name", "").startswith("/theme/") and f["name"].endswith(".css")})
        if not themes:
            raise ValueError("DaisyUI 文件列表里没有主题")
        meta = {"version": ver, "themes": themes}
        _save_cache("daisyui_meta", meta)
        return meta
    except Exception:
        fallback = {"version": "5", "themes": sorted(DAISY_CN.keys())}
        return fallback


def _daisy_css(theme, ver, timeout=15):
    data, url = _fetch([
        f"https://cdn.jsdelivr.net/npm/daisyui@{ver}/theme/{theme}.css",
        f"https://fastly.jsdelivr.net/npm/daisyui@{ver}/theme/{theme}.css",
        f"https://unpkg.com/daisyui@{ver}/theme/{theme}.css",
    ], timeout=timeout)
    return data.decode("utf-8", "replace")


def _daisy_build(theme, css, ver):
    vars_ = dict(re.findall(r"--color-([a-z0-9-]+):\s*([^;]+);", css))
    scheme = "dark" if re.search(r"color-scheme:\s*dark", css) else "light"
    if scheme != "dark":
        return None
    col = {}
    for k in ("base-100", "base-200", "base-300", "base-content", "primary", "secondary", "accent"):
        if k in vars_:
            c = _parse_css_color(vars_[k])
            if c:
                col[k] = c
    if not ("base-100" in col and "primary" in col):
        return None
    bg = col.get("base-300") or col.get("base-200") or col["base-100"]
    pnl = col.get("base-200") or _mix(bg, col["primary"], 0.06)
    if _luminance(pnl) < _luminance(bg):          # panel slightly lighter than the page reads better
        pnl = _mix(bg, col["primary"], 0.06)
    if _luminance(bg) > 120:                       # skip light-ish themes on the dark HUD
        return None
    pri = col["primary"]
    acc = col.get("accent") or col.get("secondary") or col["primary"]
    if _dist(acc, pri) < 45 or (max(acc) - min(acc)) < 18:
        alt = col.get("secondary") or col["primary"]
        if _dist(alt, pri) >= 45:
            acc = alt
    ink0 = col.get("base-content") or (232, 240, 246)
    idx = sum((i + 1) * ord(ch) for i, ch in enumerate(theme))
    core_kind = CORES[idx % len(CORES)]
    name = DAISY_CN.get(theme, theme.title())
    return normalize_pack({
        "id": "daisyui-" + theme, "name": name, "en": theme.upper(),
        "author": "daisyUI", "license": "MIT", "source": "daisyui",
        "source_url": "https://github.com/saadeghi/daisyui",
        "desc": f"DaisyUI {ver} 主题「{theme}」配色，下载自 jsDelivr CDN（开源 MIT）",
        "roles": _derive_roles(pri, acc, bg, pnl, ink0),
        "coreKind": core_kind,
        "version": "1.0",
    })


def _daisy_packs(refresh=False):
    cached = _load_cache("daisyui_packs_v3", 86400, refresh)
    if cached:
        out = []
        for p in cached:
            try:
                out.append(normalize_pack(p))
            except Exception:
                pass
        if out:
            return out
    meta = _daisy_meta(refresh)
    ver, themes = meta["version"], [t for t in meta["themes"] if t not in DAISY_SKIP]

    def one(t):
        try:
            return _daisy_build(t, _daisy_css(t, ver), ver)
        except Exception:
            return None
    packs = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        for p in ex.map(one, themes):
            if p:
                packs.append(p)
    if packs:
        _save_cache("daisyui_packs_v3", packs)
    return packs


def _daisy_install(theme, progress=None):
    if not re.match(r"^[a-z0-9-]{2,24}$", theme or ""):
        raise ValueError("主题标识不合法")
    meta = _daisy_meta(False)
    ver = meta["version"]
    if progress:
        progress("connecting", 0.15)
    css = _daisy_css(theme, ver, timeout=20)
    if progress:
        progress("parsing", 0.65)
    pack = _daisy_build(theme, css, ver)
    if not pack:
        raise ValueError("该主题不是深色配色，不适合当前界面")
    return pack


# ---------------------------------------------------------------- source: Agent 战术大屏
def _agentdisplay_raw(refresh=False):
    cached = _load_cache("agentdisplay_themes_v2", 86400, refresh)
    if cached:
        return cached
    data, _ = _fetch(_gh_mirrors("CYBERDADDYLEO", "agent-display", "main", "index.html"),
                     timeout=40, limit=MAX_HTML)
    html = data.decode("utf-8", "replace")
    out = []
    for m in re.finditer(r'<template id="tpl-([a-z0-9_]+)">(.*?)</template>', html, re.S):
        tid, block = m.group(1), m.group(2)
        host = re.search(r":host\s*\{([^}]*)\}", block)
        if not host:
            continue
        props = dict(re.findall(r"--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})", host.group(1)))
        if not props.get("bg"):
            continue
        title = re.search(r"主题\s*\d+\s*·\s*([A-Za-z0-9]+)\s*([^\n<]*)", block)
        label = (title.group(2) if title else "").strip()
        out.append({"id": tid, "label": label, "props": props})
    if not out:
        raise RuntimeError("未能从开源页面解析出主题定义")
    _save_cache("agentdisplay_themes_v2", out)
    return out


AGENT_BUILTIN = {"ops": ("blueprint", "图纸"), "spider": ("warroom", "作战室"), "neural": ("ring", "星环"),
                 "factory": ("workshop", "工坊"), "nebula": ("nebula", "星云"), "forge": ("forge", "熔炉"),
                 "loom": ("weave", "织造"), "ion": ("ion", "回路")}
AGENT_FALLBACK = {
    "ops": ("226,224,216", "255,255,255", "8,8,9"), "spider": ("236,79,174", "69,230,245", "7,8,13"),
    "neural": ("166,241,255", "255,181,71", "3,5,10"), "factory": ("255,194,26", "69,230,245", "7,9,13"),
    "nebula": ("159,212,255", "255,180,143", "3,5,12"), "forge": ("156,208,255", "255,173,94", "5,7,10"),
    "loom": ("156,208,255", "255,185,138", "4,6,10"), "ion": ("255,96,56", "255,210,63", "7,6,11"),
}
AGENT_NAMES = {
    "park": ("园区", "PARK", "park"),
    "hq": ("总部", "HQ", "hq"),
}


def _agentdisplay_pack(item, ver="10"):
    tid = item["id"]
    pr = item["props"]
    name, en, default_core = AGENT_NAMES.get(tid, (item.get("label") or tid, tid.upper(), "nebula"))
    if tid in AGENT_FALLBACK:
        pri_s, acc_s, bg_s = AGENT_FALLBACK[tid]
        bg, pri, acc = _trip(bg_s), _trip(pri_s), _trip(acc_s)
    else:
        bg = _parse_css_color(pr.get("bg"))
        pri = _parse_css_color(pr.get("hi"))
        acc = None
        for k in ("or", "ai", "hu", "acc", "ok"):
            if pr.get(k):
                acc = _parse_css_color(pr[k])
                if acc:
                    break
        if not (bg and pri):
            raise ValueError("主题配色不完整")
        acc = acc or _mix(pri, (255, 180, 120), 0.5)
    return normalize_pack({
        "id": "ad-" + tid, "name": name, "en": en,
        "author": "赛博老爸", "license": "PolyForm Noncommercial 1.0.0", "source": "agentdisplay",
        "source_url": "https://github.com/CYBERDADDYLEO/agent-display",
        "desc": f"取自开源项目 Agent 战术大屏（{item.get('label') or tid}）的配色；仅供非商业使用",
        "roles": _derive_roles(pri, acc, bg),
        "coreKind": default_core,
        "version": "v" + str(ver),
    })


def _agentdisplay_catalog(refresh=False):
    items = _agentdisplay_raw(refresh)
    out = []
    for it in items:
        tid = it["id"]
        builtin = AGENT_BUILTIN.get(tid)
        try:
            pack = _agentdisplay_pack(it)
        except Exception:
            if not builtin:
                continue
            pri, acc, bg = AGENT_FALLBACK[tid]
            pack = normalize_pack({
                "id": "ad-" + tid, "name": builtin[1], "en": tid.upper(), "author": "赛博老爸",
                "license": "PolyForm Noncommercial 1.0.0", "source": "agentdisplay",
                "source_url": "https://github.com/CYBERDADDYLEO/agent-display",
                "desc": "同款视觉语言的开源项目主题（已内置）",
                "roles": _derive_roles(_trip(pri), _trip(acc), _trip(bg)),
            })
        entry = _item("agentdisplay:" + tid, "agentdisplay", pack)
        if builtin:
            entry["builtin"] = True
            entry["builtin_id"] = builtin[0]
            entry["builtin_name"] = builtin[1]
        out.append(entry)
    return out


def _agentdisplay_install(tid, refresh=False, progress=None):
    if tid not in AGENT_NAMES:
        raise ValueError("该项目里可下载的主题只有 park 与 hq")
    if progress:
        progress("connecting", 0.15)
    items = _agentdisplay_raw(refresh)
    hit = next((x for x in items if x["id"] == tid), None)
    if not hit:
        raise ValueError("开源页面里没有找到该主题")
    if progress:
        progress("parsing", 0.65)
    return _agentdisplay_pack(hit)


# ---------------------------------------------------------------- source: Catppuccin
CAT_NAME = {"mocha": ("摩卡", "MOCHA", "aurora"), "macchiato": ("玛奇朵", "MACCHIATO", "prism"),
            "frappe": ("法普", "FRAPPÉ", "map")}


def _catppuccin_palette(refresh=False):
    cached = _load_cache("catppuccin_palette", 86400, refresh)
    if cached:
        return cached
    data, _ = _fetch(_gh_mirrors("catppuccin", "palette", "main", "palette.json"), timeout=20, limit=1_000_000)
    raw = json.loads(data.decode("utf-8"))
    _save_cache("catppuccin_palette", raw)
    return raw


def _cat_hex(v):
    h = str(v or "").strip().lstrip("#")
    if len(h) == 6:
        return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
    return None


def _catppuccin_pack(raw, flavor):
    fl = raw.get(flavor) or {}
    cols = fl.get("colors") or {}
    if not cols:
        raise ValueError("调色板缺少该风味")
    bg = _cat_hex((cols.get("crust") or {}).get("hex"))
    pnl = _cat_hex((cols.get("base") or {}).get("hex"))
    pri = _cat_hex((cols.get("blue") or cols.get("mauve") or {}).get("hex"))
    acc = _cat_hex((cols.get("peach") or cols.get("pink") or {}).get("hex"))
    ink0 = _cat_hex((cols.get("text") or {}).get("hex"))
    if not all((bg, pri, acc)):
        raise ValueError("调色板字段不完整")
    name, en, core_kind = CAT_NAME.get(flavor, (flavor, flavor.upper(), "nebula"))
    return normalize_pack({
        "id": "catppuccin-" + flavor, "name": name, "en": en,
        "author": "Catppuccin", "license": "MIT", "source": "catppuccin",
        "source_url": "https://github.com/catppuccin/palette",
        "desc": f"开源配色 Catppuccin {fl.get('name', flavor)} 风味的深色版",
        "roles": _derive_roles(pri, acc, bg, pnl, ink0),
        "coreKind": core_kind, "version": str(raw.get("version") or "1.0"),
    })


def _catppuccin_catalog(refresh=False):
    raw = _catppuccin_palette(refresh)
    out = []
    for flavor in ("mocha", "macchiato", "frappe"):
        if flavor not in raw or raw[flavor].get("dark") is False:
            continue
        try:
            pack = _catppuccin_pack(raw, flavor)
        except Exception:
            continue
        out.append(_item("catppuccin:" + flavor, "catppuccin", pack))
    return out


def _catppuccin_install(flavor, refresh=False, progress=None):
    if flavor not in CAT_NAME:
        raise ValueError("Catppuccin 支持 mocha / macchiato / frappe")
    if progress:
        progress("connecting", 0.15)
    raw = _catppuccin_palette(refresh)
    if progress:
        progress("parsing", 0.65)
    return _catppuccin_pack(raw, flavor)


# ---------------------------------------------------------------- source: custom registry
def _registry_url():
    s = config.section("skins")
    u = str(s.get("registry") or "").strip()
    return u if u.startswith(("http://", "https://")) else ""


def _registry_catalog(refresh=False):
    u = _registry_url()
    if not u:
        return []
    cached = _load_cache("registry_catalog", 600, refresh)
    if cached:
        return cached
    data, _ = _fetch([u], timeout=15, limit=512 * 1024)
    raw = json.loads(data.decode("utf-8"))
    if isinstance(raw, list):
        packs = raw
    elif isinstance(raw, dict):
        packs = raw.get("skins") or raw.get("items") or []
    else:
        packs = []
    out = []
    for p in packs:
        if not isinstance(p, dict):
            continue
        if isinstance(p.get("pack"), dict):
            p = p["pack"]
        try:
            pack = normalize_pack(p)
        except Exception:
            continue
        url = str(p.get("url") or p.get("download") or "")
        entry = _item("registry:" + (url or pack["id"]), "registry", pack)
        entry["download"] = url
        out.append(entry)
    _save_cache("registry_catalog", out)
    return out


# ---------------------------------------------------------------- catalog & install
def _item(key, source, pack):
    src = SOURCES.get(source, {})
    return {
        "key": key, "source": source, "source_name": src.get("name", source),
        "id": pack["id"], "name": pack["name"], "en": pack["en"],
        "author": pack.get("author") or src.get("author") or "",
        "license": pack.get("license") or src.get("license") or "",
        "source_url": pack.get("source_url") or src.get("url") or "",
        "desc": pack.get("desc") or src.get("note") or "",
        "coreKind": pack.get("coreKind"), "version": pack.get("version"),
        "roles": _preview(pack),
        "builtin": False,
    }


def sources_meta():
    return [{"id": k, **v} for k, v in SOURCES.items() if k not in ("url", "registry") or (k == "registry" and _registry_url())]


def catalog(refresh=False):
    """Return (items, errors). Network is queried (cached 24 h per source unless refresh)."""
    jobs = {"daisyui": _daisy_catalog, "agentdisplay": _agentdisplay_catalog, "catppuccin": _catppuccin_catalog}
    if _registry_url():
        jobs["registry"] = _registry_catalog
    items, errors = [], {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        futs = {ex.submit(fn, refresh): name for name, fn in jobs.items()}
        for f in concurrent.futures.as_completed(futs):
            name = futs[f]
            try:
                items.extend(f.result() or [])
            except Exception as e:
                errors[name] = f"{type(e).__name__}: {str(e)[:120]}"
    have = {p["id"] for p in installed()}
    for it in items:
        it["installed"] = it["id"] in have
    order = {k: i for i, k in enumerate(("daisyui", "agentdisplay", "catppuccin", "registry"))}
    items.sort(key=lambda x: (order.get(x["source"], 9), 1 if x.get("builtin") else 0, x["name"]))
    return items, errors


def _daisy_catalog(refresh=False):
    packs = _daisy_packs(refresh)
    return [_item("daisyui:" + p["id"].split("-", 1)[1], "daisyui", p) for p in packs]


def install(key=None, url=None, progress=None):
    """Download + validate + persist one skin pack. Returns the installed pack."""
    def emit(stage, pct):
        if progress:
            try:
                progress(stage, pct)
            except Exception:
                pass

    if url:
        emit("connecting", 0.08)
        u = _raw_url(url)
        if not re.match(r"^https?://", u):
            raise ValueError("只支持 http / https 链接")
        data, final = _fetch([u], timeout=20, limit=MAX_PACK)
        emit("download", 0.55)
        try:
            raw = json.loads(data.decode("utf-8"))
        except Exception:
            raise ValueError("下载到的内容不是有效的皮肤包 JSON")
        if isinstance(raw, dict) and isinstance(raw.get("skin"), dict):
            raw = raw["skin"]
        raw = dict(raw) if isinstance(raw, dict) else raw
        if isinstance(raw, dict):
            raw.setdefault("source", "url")
            raw["source_url"] = final
        pack = save_pack(raw)
        emit("saved", 0.95)
        return pack

    key = str(key or "").strip()
    if ":" not in key:
        raise ValueError("缺少皮肤标识")
    source, _, rest = key.partition(":")
    emit("connecting", 0.08)
    if source == "daisyui":
        pack = _daisy_install(rest, progress=emit)
    elif source == "agentdisplay":
        pack = _agentdisplay_install(rest, refresh=False, progress=emit)
    elif source == "catppuccin":
        pack = _catppuccin_install(rest, refresh=False, progress=emit)
    elif source == "registry":
        u = _raw_url(rest)
        if not re.match(r"^https?://", u):
            raise ValueError("注册表条目缺少可下载的链接")
        raw = json.loads(_http(u, timeout=20, limit=MAX_PACK).decode("utf-8"))
        if isinstance(raw, dict) and isinstance(raw.get("skin"), dict):
            raw = raw["skin"]
        if isinstance(raw, dict):
            raw.setdefault("source", "registry")
            raw["source_url"] = u
        pack = save_pack(raw)
    else:
        raise ValueError(f"不支持的皮肤来源：{source}")
    emit("saving", 0.9)
    pack = save_pack(pack)
    emit("done", 1.0)
    return pack
