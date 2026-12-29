"""Weather for the HUD: AMap when a key is saved, Open-Meteo (free, no key) otherwise.

The city is set in the console (config.json: {"weather": {"city": "杭州"}}). The machine's public IP
is never used to guess a city: it can be a proxy or VPN exit in another country.
"""
import json
import re
import time
import urllib.parse
import urllib.request

from . import config

# WMO weather codes used by Open-Meteo -> Chinese words the HUD already knows how to draw
WMO = {
    0: "晴", 1: "晴间多云", 2: "多云", 3: "阴",
    45: "雾", 48: "雾凇",
    51: "小雨", 53: "小雨", 55: "中雨", 56: "冻雨", 57: "冻雨",
    61: "小雨", 63: "中雨", 65: "大雨", 66: "冻雨", 67: "冻雨",
    71: "小雪", 73: "中雪", 75: "大雪", 77: "雪粒",
    80: "阵雨", 81: "阵雨", 82: "强阵雨", 85: "阵雪", 86: "阵雪",
    95: "雷阵雨", 96: "雷阵雨伴冰雹", 99: "雷阵雨伴冰雹",
}

_cache = {}          # key -> (timestamp, value)
LAST = None          # last successful payload
LAST_ERROR = ""


def city():
    """The city the user set for weather, or ''."""
    w = config.get("weather")
    return (w.get("city") if isinstance(w, dict) else "") or ""


def set_city(name):
    """Save (or clear, with '') the weather city in config.json."""
    name = (name or "").strip()
    w = config.get("weather")
    w = dict(w) if isinstance(w, dict) else {}
    if name:
        w["city"] = name
        lst = [str(x).strip() for x in (w.get("cities") or []) if str(x).strip()]
        if name not in lst:
            w["cities"] = [name] + lst[:7]
    else:
        w.pop("city", None)
    config.update(weather=w or None)
    clear_cache()
    return name


def cities():
    """Cities in the HUD weather carousel: the default city first, then the saved list (max 8)."""
    raw = config.get("weather")
    w = raw if isinstance(raw, dict) else {}
    out, seen = [], set()
    main = str(w.get("city") or "").strip()
    lst = w.get("cities") if isinstance(w.get("cities"), list) else []
    for n in [main] + [str(x).strip() for x in lst]:
        if n and n not in seen:
            out.append(n); seen.add(n)
    return out[:8]


def set_cities(names, default=None):
    """Save the carousel list. `default` (or the current / first city) becomes weather.city."""
    w = config.get("weather")
    w = dict(w) if isinstance(w, dict) else {}
    out, seen = [], set()
    for n in names or []:
        n = str(n or "").strip()
        if n and n not in seen:
            out.append(n); seen.add(n)
    out = out[:8]
    main = default if default is not None else str(w.get("city") or "")
    d = str(main or "").strip()
    if d and d not in out:
        out.insert(0, d)
        out = out[:8]
    if out:
        w["cities"] = out
        w["city"] = d or out[0]
    else:
        w.pop("cities", None); w.pop("city", None)
    config.update(weather=w or None)
    clear_cache()
    return cities()


def add_city(name, make_default=True):
    n = (name or "").strip()
    if not n:
        return cities()
    lst = cities()
    if n not in lst:
        lst.append(n)
    return set_cities(lst, default=n if make_default else None)


def remove_city(name):
    n = (name or "").strip()
    lst = [c for c in cities() if c != n]
    if city() == n:
        return set_cities(lst, default=(lst[0] if lst else ""))
    return set_cities(lst, default=city())


def search(name, count=8, timeout=10):
    """City lookup for the HUD / console search boxes: [{name, admin, country, label}]."""
    q = (name or "").strip()
    if not q:
        return []
    url = "https://geocoding-api.open-meteo.com/v1/search?" + urllib.parse.urlencode(
        {"name": q, "count": count, "language": "zh", "format": "json"})
    try:
        d = _get(url, timeout)
        res = d.get("results") or []
    except Exception:
        res = []
    out, seen = [], set()
    for r in res:
        parts = [str(x).strip() for x in (r.get("name"), r.get("admin1"), r.get("country")) if x]
        label = " · ".join(parts)
        if not label or label in seen:
            continue
        seen.add(label)
        out.append({"name": r.get("name") or q, "admin": r.get("admin1") or "", "country": r.get("country") or "",
                    "label": label, "lat": r.get("latitude"), "lon": r.get("longitude")})
    if not out:                        # Chinese city names often only resolve through OpenStreetMap
        try:
            for r in _nominatim(q, count, timeout):
                if r["label"] not in seen:
                    seen.add(r["label"])
                    out.append(r)
        except Exception:
            pass
    return out[:count]


def multi():
    """Weather payloads for every carousel city (fetched in parallel); a failing city is reported, never raised."""
    names, main = cities(), city()
    if not names:
        return []
    from concurrent.futures import ThreadPoolExecutor

    def one(name):
        try:
            return name, dict(current(name))
        except Exception as e:
            return name, {"ok": False, "city": name, "error": str(e)[:160]}

    with ThreadPoolExecutor(max_workers=min(4, len(names))) as ex:
        got = list(ex.map(one, names))
    out = []
    for name, w in got:
        w.setdefault("ok", True)
        w["query"] = name
        w["is_default"] = (name == main)
        out.append(w)
    return out


def clear_cache():
    _cache.clear()
    global LAST, LAST_ERROR
    LAST, LAST_ERROR = None, ""


def last():
    """(last good weather payload, last error text) for the console."""
    return LAST, LAST_ERROR


def _num(v):
    try:
        return str(int(round(float(v))))
    except Exception:
        return str(v) if v is not None else "--"


def _get(url, timeout=10):
    req = urllib.request.Request(url, headers={"User-Agent": "Jarvis/2.0 (local weather)"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8", "replace"))


def _clean_place(v):
    """Nominatim sometimes returns bilingual pairs like '纽约;紐約' — keep the first form."""
    s = str(v or "").split(";")[0].split("/")[0].strip()
    return s


def _nominatim(name, count=6, timeout=10):
    """OpenStreetMap fallback lookup; Open-Meteo's geocoder misses many Chinese city names (厦门, 纽约 ...)."""
    q = urllib.parse.urlencode({"q": name, "format": "json", "limit": count, "addressdetails": 1,
                                "accept-language": "zh-CN"})
    req = urllib.request.Request("https://nominatim.openstreetmap.org/search?" + q,
                                 headers={"User-Agent": "Jarvis/2.0 (local weather)"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = json.loads(r.read().decode("utf-8", "replace"))
    out = []
    for it in data if isinstance(data, list) else []:
        a = it.get("address") or {}
        nm = _clean_place(a.get("city") or a.get("town") or a.get("village") or a.get("municipality")
                          or a.get("county") or a.get("state") or it.get("name"))
        adm = _clean_place(a.get("state") or a.get("province") or a.get("region") or "")
        ctry = _clean_place(a.get("country") or "")
        if not nm or it.get("lat") is None:
            continue
        parts = []
        for x in (nm, adm, ctry):
            if x and x not in parts:
                parts.append(x)
        out.append({"name": nm, "admin": adm, "country": ctry, "label": " · ".join(parts),
                    "lat": float(it["lat"]), "lon": float(it["lon"])})
    return out


def _geocode(name, timeout=10):
    key = "geo:" + name
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < 86400 * 7:
        return hit[1]
    q = urllib.parse.urlencode({"name": name, "count": 1, "language": "zh", "format": "json"})
    d = _get("https://geocoding-api.open-meteo.com/v1/search?" + q, timeout)
    res = d.get("results") or []
    if not res:
        try:
            alt = _nominatim(name, 1, timeout)
        except Exception:
            alt = []
        if not alt:
            raise RuntimeError(f"找不到城市「{name}」，请换一个城市名")
        out = {k: alt[0][k] for k in ("name", "admin", "country", "lat", "lon")}
        _cache[key] = (time.time(), out)
        return out
    r = res[0]
    out = {"name": r.get("name") or name, "admin": r.get("admin1") or "", "country": r.get("country") or "",
           "lat": r["latitude"], "lon": r["longitude"]}
    _cache[key] = (time.time(), out)
    return out


def _open_meteo(name, timeout=10):
    g = _geocode(name, timeout)
    q = urllib.parse.urlencode({
        "latitude": g["lat"], "longitude": g["lon"],
        "current": "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min",
        "timezone": "auto", "forecast_days": 3,
    })
    d = _get("https://api.open-meteo.com/v1/forecast?" + q, timeout)
    cur = d.get("current") or {}
    daily = d.get("daily") or {}
    tmax = daily.get("temperature_2m_max") or []
    tmin = daily.get("temperature_2m_min") or []
    codes = daily.get("weather_code") or []
    days = []
    for i, date in enumerate(daily.get("time") or []):
        t = time.strptime(date, "%Y-%m-%d")
        word = WMO.get(codes[i] if i < len(codes) else None, "多云")
        days.append({"date": date, "week": t.tm_wday + 1, "day": word, "night": word,
                     "high": _num(tmax[i]) if i < len(tmax) else "--",
                     "low": _num(tmin[i]) if i < len(tmin) else "--"})
    return {"ok": True, "city": g["name"], "now": WMO.get(cur.get("weather_code"), "多云"),
            "temp": _num(cur.get("temperature_2m")), "humidity": _num(cur.get("relative_humidity_2m")),
            "wind": f'{_num(cur.get("wind_speed_10m"))} km/h', "days": days, "source": "open-meteo"}


def _amap():
    try:
        from . import tools
        m = tools.plugin("amap")
        return m if (m and getattr(m, "key", None) and m.key()) else None
    except Exception:
        return None


def current(name=None, timeout=10):
    """Weather for the console/HUD. AMap first when a key exists, else Open-Meteo by city."""
    global LAST, LAST_ERROR
    explicit = name is not None
    city_name = (name or city() or "").strip()
    amap = _amap()
    ck = "wx:" + ("amap:" if amap else "om:") + city_name
    hit = _cache.get(ck)
    if hit and (not explicit or city_name) and time.time() - hit[0] < 600:
        return hit[1]
    if amap:
        try:
            w = amap.weather(city_name) if city_name else amap.weather()
            w["source"] = "amap"
            LAST, LAST_ERROR = w, ""
            _cache[ck] = (time.time(), w)
            return w
        except Exception as e:
            LAST_ERROR = f"高德天气失败：{type(e).__name__}: {e}"
            if not city_name:
                raise RuntimeError(LAST_ERROR)
    if not city_name:
        LAST_ERROR = "还没有设置天气城市：打开控制台 → 天气与位置，填写城市并保存"
        raise RuntimeError(LAST_ERROR)
    try:
        w = _open_meteo(city_name, timeout)
    except Exception as e:
        LAST_ERROR = f"{type(e).__name__}: {e}"
        raise
    LAST, LAST_ERROR = w, ""
    _cache[ck] = (time.time(), w)
    return w


# ---- always-available voice tool (Open-Meteo needs no API key) ----------------
TOOL = {"type": "function", "function": {
    "name": "get_weather",
    "description": "Current weather and 3-day forecast for a city. Without a city, use the user's own city. "
                   "Always call this for weather/temperature/rain questions instead of guessing.",
    "parameters": {"type": "object", "properties": {
        "city": {"type": "string", "description": "city name in Chinese, optional"}}}}}


def get_weather_tool(city=""):
    try:
        return current(city or None)
    except Exception as e:
        return {"ok": False, "error": f"{type(e).__name__}: {e}", "hint": LAST_ERROR}


WX_WANT = re.compile(r"天气|气温|温度|下雨|下雪|降水|预报|多少度|几度|冷不冷|热不热|风力|湿度|空气质量|穿衣|穿什么")
WX_SKIP = re.compile(r"卡片|面板|设置|城市列表|换城市")


def wants(text):
    """Force get_weather on a real weather question; never let the model answer from memory."""
    t = (text or "").strip()
    return "get_weather" if WX_WANT.search(t) and not WX_SKIP.search(t) else None


def provide():
    return [(TOOL, get_weather_tool)], ""
