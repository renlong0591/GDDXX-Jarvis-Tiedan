"""Real news for voice chat: live headlines, keyword search and full-article reading.

Design rules:
- Only real content from live Chinese news sources (no model-generated news text).
- Aggregate feeds, de-duplicate by URL, sort by publish time.
- Remember what was already briefed (~/.jarvis/news_seen.json) so repeated asks rotate.
- Remember the latest briefed / searched list (~/.jarvis/news_last.json) so follow-ups like
  「第二条详细说说」 can open the matching article; `read()` fetches and cleans the article body.
- Keyword search uses the China News Service site search (sou.chinanews.com.cn) plus the live
  feed pool; everything reports its real source and time.
"""
import html as _html
import json
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime
from email.utils import parsedate_to_datetime
from pathlib import Path

CACHE_TTL = 60            # 1 minute: fresh enough for breaking news, cheap enough for RSS
CACHE = {}
ART_CACHE = {}            # url -> (timestamp, article dict)
ART_TTL = 1800
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
FEEDS = {
    "domestic": (
        ("中国新闻网", "https://www.chinanews.com.cn/rss/scroll-news.xml"),
        ("中国新闻网-国内", "https://www.chinanews.com.cn/rss/china.xml"),
        ("中国新闻网-要闻", "https://www.chinanews.com.cn/rss/importnews.xml"),
        ("中国新闻网-财经", "https://www.chinanews.com.cn/rss/finance.xml"),
        ("中国新闻网-社会", "https://www.chinanews.com.cn/rss/society.xml"),
        ("中国新闻网-体育", "https://www.chinanews.com.cn/rss/sports.xml"),
    ),
    "world": (
        ("中国新闻网-国际", "https://www.chinanews.com.cn/rss/world.xml"),
    ),
}
ASK = re.compile(r"新闻|头条|快讯|最新消息|热点|时报|报导|报道|播报|news|headline", re.I)
UI_ONLY = re.compile(r"打开|显示|展示|卡片|地球此刻|地球|切到|翻到|第[一二三四五六1-6]张|card|globe|wall|show|open", re.I)
SEEN_FILE = "news_seen.json"
LAST_FILE = "news_last.json"
SEEN_MAX = 200

LAST_ITEMS = []           # most recent briefed / searched headlines (for 「第 N 条」 follow-ups)
LAST_AT = 0.0
LAST_READ = None          # last opened article dict
_RECENT_SECS = 1200       # 20 min follow-up window for implicit "详细说说"


def _get(url, timeout=10):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def _ts(pub):
    if not pub:
        return 0
    try:
        dt = parsedate_to_datetime(pub)
        return dt.timestamp() if dt.tzinfo else dt.replace(tzinfo=datetime.now().astimezone().tzinfo).timestamp()
    except Exception:
        try:
            return datetime.strptime(str(pub)[:19], "%Y-%m-%d %H:%M:%S").timestamp()
        except Exception:
            return 0


def _strip(s):
    """Remove HTML tags (including <em> highlights), decode entities, collapse spaces."""
    s = re.sub(r"<!--|-->", "", str(s or ""))
    s = re.sub(r"<[^>]+>", "", s)
    s = _html.unescape(s).replace("\u00a0", " ").replace("\u3000", " ")
    return re.sub(r"\s+", " ", s).strip()


def _rss(url, src):
    out = []
    try:
        root = ET.fromstring(_get(url))
    except Exception:
        return out
    for it in root.findall(".//item")[:35]:
        title = (it.findtext("title") or "").strip()
        if not title:
            continue
        pub = (it.findtext("pubDate") or "").strip()
        out.append({"title": title, "source": src.replace("中国新闻网-", "中国新闻网 "),
                    "url": (it.findtext("link") or "").strip(), "time": pub, "_ts": _ts(pub)})
    return out


def _gdel_t(scope):
    """Supplementary real headlines when RSS is thin; rate-limited, so best-effort only."""
    q = "sourcecountry:CH" if scope != "world" else "(China OR Beijing OR Shanghai)"
    url = "https://api.gdeltproject.org/api/v2/doc/doc?" + urllib.parse.urlencode(
        {"query": q, "mode": "artlist", "format": "json", "maxrecords": 15, "sort": "datedesc", "timespan": "12h"})
    try:
        d = json.loads(_get(url))
    except Exception:
        return []
    out = []
    for a in d.get("articles", []):
        t = (a.get("title") or "").strip()
        if not t:
            continue
        try:
            ts = datetime.strptime(str(a.get("seendate")), "%Y%m%d%H%M%S").timestamp()
        except Exception:
            ts = 0
        out.append({"title": t, "source": "GDELT " + (a.get("domain") or ""),
                    "url": a.get("url", ""), "time": a.get("seendate", ""), "_ts": ts})
    return out


def _seen_path():
    return Path.home() / ".jarvis" / SEEN_FILE


def _last_path():
    return Path.home() / ".jarvis" / LAST_FILE


def _load_seen():
    try:
        d = json.loads(_seen_path().read_text(encoding="utf-8"))
        if d.get("day") != time.strftime("%Y-%m-%d"):
            return []          # a new day: let fresh headlines play from the top
        return list(d.get("urls") or [])
    except Exception:
        return []


def reset_seen():
    """Explicit 'replay news' clears the rotation history."""
    try:
        _seen_path().write_text(json.dumps({"day": time.strftime("%Y-%m-%d"), "urls": []}), encoding="utf-8")
    except Exception:
        pass


def mark_seen(headlines):
    seen = _load_seen()
    for h in headlines or []:
        u = h.get("url") or h.get("title")
        if u and u not in seen:
            seen.append(u)
    seen = seen[-SEEN_MAX:]
    try:
        _seen_path().write_text(json.dumps({"day": time.strftime("%Y-%m-%d"), "urls": seen}, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass


# ---------------------------------------------------------------- last shown / searched list (follow-up context)
def set_last(items):
    """Remember the headlines just briefed or found, so 「第 N 条」 and 「详细说说」 can refer to them."""
    global LAST_ITEMS, LAST_AT
    clean = []
    for it in (items or [])[:8]:
        if not isinstance(it, dict):
            continue
        title = (it.get("title") or "").strip()
        if not title:
            continue
        clean.append({"title": title, "url": (it.get("url") or "").strip(),
                      "source": (it.get("source") or "").strip(), "time": (it.get("time") or "").strip()})
    if not clean:
        return
    LAST_ITEMS, LAST_AT = clean, time.time()
    try:
        _last_path().write_text(json.dumps({"at": LAST_AT, "items": clean}, ensure_ascii=False, indent=1),
                                encoding="utf-8")
    except Exception:
        pass


def last_items():
    global LAST_ITEMS, LAST_AT
    if LAST_ITEMS:
        return list(LAST_ITEMS)
    try:
        d = json.loads(_last_path().read_text(encoding="utf-8"))
        items = [x for x in (d.get("items") or []) if isinstance(x, dict) and x.get("title")]
        LAST_ITEMS = items
        LAST_AT = float(d.get("at") or 0)
    except Exception:
        items = []
    return list(items)


def context_hint():
    """Prompt block so the model knows which numbered headlines the user is referring to."""
    items = last_items()
    if not items:
        return ""
    lines = []
    for i, it in enumerate(items[:5], 1):
        meta = " ".join(x for x in (it.get("source"), it.get("time")) if x)
        lines.append(f"{i}. {it['title']}（{meta}）" if meta else f"{i}. {it['title']}")
    return ("\n[NEWS CONTEXT / 新闻上下文] 最近播报或搜到的新闻条目（用户说「第N条」「这条」「详细说说」时指这些；"
            "回答前先调用 read_news(index=N) 取正文，再严格依据返回的标题、摘要、正文作答；"
            "正文没写的不要编造，明确区分报道内容与你的推断，不要自行添加数字、日期或来源）：\n" + "\n".join(lines) + "\n")


# ---------------------------------------------------------------- live feed
def _collect(scope):
    items, by_url = [], {}
    for src, url in FEEDS.get(scope, FEEDS["domestic"]):
        for it in _rss(url, src):
            key = it["url"] or it["title"]
            if key not in by_url:
                by_url[key] = it
                items.append(it)
    if len(items) < 8:
        for it in _gdel_t(scope):
            key = it["url"] or it["title"]
            if key not in by_url:
                by_url[key] = it
                items.append(it)
    items.sort(key=lambda x: -x["_ts"])
    return items


def _items(scope):
    now = time.time()
    cached = CACHE.get(scope)
    if cached and now - cached["at"] < CACHE_TTL:
        return cached["items"]
    items = _collect(scope)
    CACHE[scope] = {"at": now, "items": items}
    return items


def fetch(limit=3, scope="domestic", repeat=False):
    """Return real headlines, preferring ones not spoken yet today. Used for the briefing."""
    scope = "world" if scope == "world" else "domestic"
    now = time.time()
    items = _items(scope)
    if not items:
        return {"ok": False, "error": "all news feeds unavailable"}
    seen = [] if repeat else _load_seen()
    fresh = [x for x in items if (x["url"] or x["title"]) not in seen]
    if not fresh:
        # Everything in the pool has been spoken; report honestly instead of repeating.
        return {"ok": True, "source": "中国新闻网 RSS", "scope": scope, "time": time.strftime("%Y-%m-%d %H:%M"),
                "newest": time.strftime("%Y-%m-%d %H:%M", time.localtime(items[0]["_ts"])) if items[0]["_ts"] else "",
                "count": 0, "headlines": [], "exhausted": True,
                "rule": "All currently available headlines were already spoken. Say there is no newer news yet; never invent or repeat."}
    n = max(1, min(5, int(limit or 3)))
    picked = [dict(x) for x in fresh[:n]]
    for h in picked:
        h.pop("_ts", None)
    set_last(picked)
    return {"ok": True, "source": "中国新闻网 RSS", "scope": scope, "time": time.strftime("%Y-%m-%d %H:%M"),
            "newest": time.strftime("%Y-%m-%d %H:%M", time.localtime(items[0]["_ts"])) if items[0]["_ts"] else "",
            "age_min": round((now - items[0]["_ts"]) / 60) if items[0]["_ts"] else None,
            "count": len(picked), "headlines": picked, "exhausted": False,
            "rule": "Read only these headlines. Do not add any numbers, dates, places or events that are not in them."}


# ---------------------------------------------------------------- hot stream for the HUD 新闻简报 panel
HOT_FEEDS = (
    ("中国新闻网 要闻", "https://www.chinanews.com.cn/rss/importnews.xml", 3600),
    ("中国新闻网 国内", "https://www.chinanews.com.cn/rss/china.xml", 2400),
    ("中国新闻网 国际", "https://www.chinanews.com.cn/rss/world.xml", 2400),
    ("中国新闻网 滚动", "https://www.chinanews.com.cn/rss/scroll-news.xml", 0),
)
_HOT = {"at": 0.0, "items": []}


def hot_feed(limit=12):
    """Current-affairs hot stream for the HUD ticker: 要闻/国内/国际 first, then the newest rolling headlines."""
    now = time.time()
    if _HOT["items"] and now - _HOT["at"] < 120:
        items = _HOT["items"]
    else:
        items, seen = [], set()
        for src, url, boost in HOT_FEEDS:
            for it in _rss(url, src):
                key = it.get("url") or it.get("title")
                if not key or key in seen:
                    continue
                seen.add(key)
                x = dict(it)
                x["_hot_ts"] = (x.get("_ts") or 0) + boost
                items.append(x)
        items.sort(key=lambda x: -x.get("_hot_ts", 0))
        _HOT["items"], _HOT["at"] = items, now
    out = []
    for it in items:
        if not (it.get("title") or "").strip():
            continue
        ts = it.get("_ts") or 0
        out.append({"title": it.get("title").strip(), "url": it.get("url") or "",
                    "source": (it.get("source") or "").replace("中国新闻网 ", "") or "要闻",
                    "time": time.strftime("%H:%M", time.localtime(ts)) if ts else "", "ts": ts})
        if len(out) >= max(4, min(20, int(limit or 12))):
            break
    return out


# ---------------------------------------------------------------- keyword search
def _site_search(q, limit=10, timeout=12):
    """Full-text search on the China News Service site (sou.chinanews.com.cn); results are embedded as JSON."""
    data = urllib.parse.urlencode({"q": q, "searchField": "", "sortType": "", "dateType": "", "startDate": "",
                                   "endDate": "", "channel": "", "editor": "", "shouQiFlag": "", "pageNum": "1"}).encode()
    req = urllib.request.Request("https://sou.chinanews.com.cn/search/news", data=data,
                                 headers={**UA, "Content-Type": "application/x-www-form-urlencoded",
                                          "Referer": "https://sou.chinanews.com.cn/search.do"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            html = r.read().decode("utf-8", "replace")
    except Exception:
        return []
    m = re.search(r"var\s+docArr\s*=\s*(\[.*?\])\s*;", html, re.S)
    if not m:
        return []
    try:
        arr = json.loads(m.group(1))
    except Exception:
        return []
    out, seen = [], set()
    for a in arr[:max(limit, 10)]:
        raw_title = a.get("title")
        if isinstance(raw_title, (list, tuple)):
            raw_title = " ".join(str(x) for x in raw_title)
        title = _strip(raw_title or "")
        m = re.match(r"^\['(.*)'\]$", title) or re.match(r'^\["(.*)"\]$', title)
        if m:
            title = m.group(1).strip()
        url = (a.get("url") or "").strip()
        if not title or not url or title in seen:
            continue
        seen.add(title)
        ct = str(a.get("createtime") or a.get("pubtime") or "").strip()
        snip = _strip(a.get("content_without_tag") or "")
        out.append({"title": title, "url": url, "source": "中国新闻网", "time": ct, "_ts": _ts(ct),
                    "snippet": snip[:160]})
    return out


def search(query="", limit=5, scope=""):
    """Keyword news search: CNS site search + the live feed pool."""
    q = (query or "").strip()
    if not q:
        return {"ok": False, "error": "缺少搜索关键词"}
    site = _site_search(q, max(limit, 8))
    pool = []
    for sc in ([scope] if scope in ("domestic", "world") else ["domestic", "world"]):
        pool += _items(sc)
    ql = q.lower()
    hits = [x for x in pool if ql in (x.get("title") or "").lower()]
    hits.sort(key=lambda x: -x.get("_ts", 0))
    merged, seen = [], set()
    for x in site + hits:
        key = x.get("url") or x.get("title")
        if key in seen:
            continue
        seen.add(key)
        merged.append(dict(x))
    n = max(1, min(8, int(limit or 5)))
    picked = merged[:n]
    for h in picked:
        h.pop("_ts", None)
    if not picked and not site and not pool:
        return {"ok": False, "error": "新闻源暂时不可用"}
    if picked:
        set_last(picked)
    return {"ok": True, "query": q, "time": time.strftime("%Y-%m-%d %H:%M"), "count": len(picked),
            "headlines": picked, "note": f"real search results matching 「{q}」"}


# ---------------------------------------------------------------- article reader
_PRIVATE = re.compile(r"^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?)", re.I)


def _valid_url(u):
    try:
        p = urllib.parse.urlparse(u or "")
        return p.scheme in ("http", "https") and bool(p.hostname) and not _PRIVATE.match(p.hostname)
    except Exception:
        return False


def _decode(raw):
    enc = None
    m = re.search(rb'charset=["\']?\s*([a-zA-Z0-9_-]+)', raw[:4096], re.I)
    if m:
        enc = m.group(1).decode("ascii", "ignore")
    for cand in ([enc] if enc else []) + ["utf-8", "gb18030"]:
        try:
            return raw.decode(cand)
        except Exception:
            continue
    return raw.decode("utf-8", "replace")


def _clean_title(t):
    t = _strip(t)
    t = re.sub(r"\s*[-_—|]\s*中国新闻网.*$", "", t)
    return t.strip()


def fetch_article(url, meta=None):
    """Download one article and extract title / time / body text (cleaned, trimmed)."""
    if not _valid_url(url):
        raise ValueError("链接无效或不被允许")
    now = time.time()
    hit = ART_CACHE.get(url)
    if hit and now - hit[0] < ART_TTL:
        return dict(hit[1])
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=15) as r:
        raw = r.read()
        final_url = r.geturl() or url
    html = _decode(raw)
    title = ""
    m = re.search(r"<h1[^>]*>(.*?)</h1>", html, re.S | re.I)
    if m:
        title = _clean_title(m.group(1))
    if not title:
        m = re.search(r'<meta[^>]+property=["\']og:title["\'][^>]+content=["\']([^"\']+)', html, re.I) or \
            re.search(r"<title[^>]*>(.*?)</title>", html, re.S | re.I)
        if m:
            title = _clean_title(m.group(1))
    paras = []
    for pm in re.finditer(r"<p[^>]*>(.*?)</p>", html, re.S | re.I):
        txt = _strip(pm.group(1))
        if len(txt) < 16:
            continue
        if re.search(r"责任编辑|版权声明|未经授权|禁止转载|扫一扫|关注我们|【编辑[:：]", txt):
            continue
        paras.append(txt)
    body = "\n".join(paras)
    if len(body) < 80:
        m = re.search(r'<meta[^>]+(?:name|property)=["\'](?:description|og:description)["\'][^>]+content=["\']([^"\']+)', html, re.I)
        if m:
            body = _strip(m.group(1))
    body = body[:1800]
    tm = re.search(r"(20\d{2})年(\d{1,2})月(\d{1,2})日\s*(\d{1,2}[:：]\d{2})?", html)
    pub = f"{tm.group(1)}-{int(tm.group(2)):02d}-{int(tm.group(3)):02d} {tm.group(4) or ''}".strip() if tm else ""
    if not pub:
        um = re.search(r"/(20\d{2})/(\d{1,2})-(\d{1,2})/", final_url)
        if um:
            pub = f"{um.group(1)}-{int(um.group(2)):02d}-{int(um.group(3)):02d}"
    host = urllib.parse.urlparse(final_url).hostname or ""
    src = (meta or {}).get("source") or ("中国新闻网" if "chinanews" in host else host)
    summary = body.replace("\n", " ")[:200]
    art = {"ok": True, "title": title or (meta or {}).get("title") or final_url,
           "url": final_url, "source": src, "time": pub or (meta or {}).get("time") or "",
           "summary": summary, "content": body, "chars": len(body)}
    ART_CACHE[url] = (now, dict(art))
    return art


def read(url="", index=None, query=""):
    """Open one article: by url, by 1-based index in the last briefed/searched list, by keyword, or the last one."""
    global LAST_READ
    items = last_items()
    target, meta = "", {}
    if (url or "").strip():
        target = str(url).strip()
        meta = next((x for x in items if x.get("url") == target), {})
    elif (query or "").strip():
        r = search(query, 1)
        hs = (r or {}).get("headlines") or []
        if hs:
            target, meta = hs[0].get("url") or "", hs[0]
    elif index not in (None, "", 0, "0"):
        try:
            n = int(index)
        except Exception:
            n = 1
        if items and 1 <= n <= len(items):
            target, meta = items[n - 1].get("url") or "", items[n - 1]
        elif items:
            return {"ok": False, "error": f"最近只有 {len(items)} 条新闻，没有第 {n} 条"}
    if not target:
        if isinstance(LAST_READ, dict) and LAST_READ.get("url"):
            target = LAST_READ["url"]
            meta = LAST_READ
        elif items:
            target, meta = items[0].get("url") or "", items[0]
    if not target:
        return {"ok": False, "error": "还没有可读的新闻，请先播报或搜索新闻"}
    try:
        art = fetch_article(target, meta)
    except Exception as e:
        return {"ok": False, "error": f"打开报道失败：{type(e).__name__}: {e}"[:180], "url": target,
                "title": meta.get("title") or ""}
    LAST_READ = {"title": art.get("title") or meta.get("title") or "", "url": art.get("url") or target,
                 "source": art.get("source") or meta.get("source") or "", "time": art.get("time") or meta.get("time") or ""}
    return art


# ---------------------------------------------------------------- tools
def tool():
    return {"type": "function", "function": {
        "name": "get_news",
        "description": "Fetch real, current news headlines for a briefing (what's new / 今天有什么新闻 / 播报新闻). "
                       "Call this whenever the user asks for news headlines or a briefing. Never answer from memory. "
                       "For a specific topic use search_news; to read one article use read_news.",
        "parameters": {"type": "object", "properties": {
            "limit": {"type": "integer", "description": "number of headlines, 1 to 5 (default 3)"},
            "scope": {"type": "string", "enum": ["domestic", "world"], "description": "domestic (China) or world"},
            "repeat": {"type": "boolean", "description": "true only when the user explicitly asks to replay already-heard news"}
        }}}}


def search_tool():
    return {"type": "function", "function": {
        "name": "search_news",
        "description": "Search real news by keyword or topic (e.g. 人工智能, 美联储, 台风, 世界杯). Use when the user asks "
                       "about news on a subject, related coverage, or follow-up developments. Returns numbered real headlines.",
        "parameters": {"type": "object", "properties": {
            "query": {"type": "string", "description": "keywords, in the user's language"},
            "limit": {"type": "integer", "description": "how many results, 1 to 8 (default 5)"},
            "scope": {"type": "string", "enum": ["domestic", "world"], "description": "optional: domestic / world"}
        }, "required": ["query"]}}}


def read_tool():
    return {"type": "function", "function": {
        "name": "read_news",
        "description": "Open and read one news article's real text. Use it for 「详细说说 / 讲了什么 / 为什么 / 后续」 or "
                       "when the user refers to 第N条 / 这条 / 刚才那条 from the latest briefing or search. "
                       "Then answer strictly from the returned title and content.",
        "parameters": {"type": "object", "properties": {
            "index": {"type": "integer", "description": "1-based index in the latest briefed/searched list (1=first)"},
            "url": {"type": "string", "description": "article URL if already known"},
            "query": {"type": "string", "description": "or find an article by keywords"}
        }}}}


# ---------------------------------------------------------------- intent detection
REF = re.compile(r"第\s*([一二三四五1-5])\s*[条则篇]|这条|那条|这则|那则|这篇|那篇|上面那条|刚才那条|刚才的")
DETAIL = re.compile(r"详细|具体|展开|全文|讲了什么|讲了啥|说什么|说啥|说了什么|说了啥|讲的什么|怎么回事|为什么|为何|"
                    r"背景|后续|进展|影响|解读|点评|评价|怎么看|意味着|有什么意义|内容是什么|讲的是")
SEARCH_KW = re.compile(r"关于|有关|相关|关键词|主题|搜一?下|搜索|检索|查一下.*(新闻|报道|资讯)|找一下.*(新闻|报道|资讯)|"
                       r"有没有.*(新闻|报道)|有哪些.*(新闻|报道)|更多.*(新闻|报道)")
BRIEF_KW = re.compile(r"播报|播一下|来点|来几条|来一条|有什么|有哪些|最新|今天|今日|现在|国内|国际|世界|新闻|头条|快讯|简报|汇总|热点|报导|报道")


def _recent():
    if LAST_ITEMS and time.time() - LAST_AT < _RECENT_SECS:
        return True
    if not LAST_ITEMS:
        last_items()
    return bool(LAST_ITEMS) and (time.time() - LAST_AT < _RECENT_SECS)


def wants(text):
    """Force the right news tool: briefing -> get_news, topic search -> search_news, follow-up -> read_news."""
    t = (text or "").strip()
    if not t or UI_ONLY.search(t):
        return None
    has_news = bool(ASK.search(t))
    ref = REF.search(t)
    # 1) explicit topic search
    if has_news and SEARCH_KW.search(t) and not re.search(r"播报|播一下", t):
        # "查一下今天的新闻/最新新闻" is a briefing, not a keyword search
        if not (re.search(r"关于|有关|相关|主题|关键词|搜一?下|搜索|检索|有没有|有哪些|找一下", t)):
            if not re.search(r"今天|今日|最新|现在|国内|国际|世界", t):
                return "search_news"
        else:
            return "search_news"
    # 2) follow-up on the article / numbered item (also without the word 新闻)
    if (ref or DETAIL.search(t)) and (has_news or ref or _recent()):
        if re.search(r"天气|气温|日程|安排|闹钟|提醒|路线|换算|计算|几点", t) and not has_news and not ref:
            return None
        if ref or has_news or _recent():
            return "read_news"
    # 3) plain news briefing / list
    if has_news:
        return "get_news"
    return None


HINT = (" For news: use get_news for a current briefing (what's new today), search_news for a topic/keyword "
        "(e.g. 关于人工智能的新闻 / 相关报道), and read_news(index=N) to open an article the user asks about "
        "(第N条 / 这条 / 详细说说 / 为什么 / 后续). Read ONLY what the tools return; never invent news, numbers, "
        "dates, casualties or sources. If a tool returns ok=false, say so plainly.")


def provide():
    return [(tool(), fetch), (search_tool(), lambda query="", limit=5, scope="", **_: search(query, limit, scope)),
            (read_tool(), lambda url="", index=None, query="", **_: read(url, index, query))], HINT
