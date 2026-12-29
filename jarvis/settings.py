"""「系统参数」: the settings window for 铁蛋系统's own system parameters (not the language-model panel).

WebSocket, on the same socket as everything else:
  -> {"type": "syscfg_status"}                                  <- {"type": "syscfg", "kind": "status", ...}
  -> {"type": "syscfg_save", "values": {...}, "plugins": {...}} <- {"type": "syscfg", "kind": "saved", ...}

Only a whitelist of non-secret keys from ~/.jarvis/config.json is exposed or written;
api_key and the rest of the llm section never leave this machine. Changing wake_word,
voice_lang, workspace or plugin switches needs a 铁蛋系统 restart (the models and tool
set are built once at startup).
"""
from . import config, tools
from .paths import CONFIG

TEXT = ("name", "wake_word", "workspace")
CHOICE = {"voice_lang": ("en", "zh"), "reply_lang": ("en", "zh")}
BOOL = ("debug_clips",)
RESTART = ("wake_word", "voice_lang", "workspace", "plugins")


def _plugins():
    """Discovered plugin names and their on/off switch from config.json."""
    cfg = config.section("plugins")
    names = []
    try:
        for m in tools.sources():
            n = m.__name__.rsplit(".", 1)[-1]
            if n and n not in names:
                names.append(n)
    except Exception as e:
        print(f"settings: plugin discovery failed: {type(e).__name__}: {e}", flush=True)
    return [{"name": n, "on": cfg.get(n, True) is not False} for n in sorted(names)]


def _zh_voice_ready():
    """voice_lang=zh loads the Kokoro TTS at startup; with its files missing 铁蛋系统
    crashes on boot. Refuse that switch instead of writing an unusable config."""
    try:
        from . import models
        d = models.TTS_DIR
        return all((d / f).exists() for f in ("model.onnx", "voices.bin", "tokens.txt"))
    except Exception:
        return False


def status():
    cfg = config.load()
    values = {k: cfg.get(k, "") or "" for k in TEXT}
    values.update({k: cfg.get(k) or "en" for k in CHOICE})
    values.update({k: bool(cfg.get(k, False)) for k in BOOL})
    return {"type": "syscfg", "kind": "status", "values": values,
            "plugins": _plugins(), "restart": list(RESTART), "path": str(CONFIG)}


def save(values=None, plugins=None):
    values = values if isinstance(values, dict) else {}
    changes = {}
    for k in TEXT:
        if k in values:
            changes[k] = str(values[k]).strip()
    for k, opts in CHOICE.items():
        if values.get(k) in opts:
            changes[k] = values[k]
    for k in BOOL:
        if k in values:
            changes[k] = bool(values[k])
    # merge so switching one plugin does not erase the others
    merged = dict(config.section("plugins"))
    if isinstance(plugins, dict):
        for n, on in plugins.items():
            if isinstance(n, str) and n and isinstance(on, bool):
                merged[n] = on
    changes["plugins"] = merged
    if changes.get("voice_lang") == "zh" and not _zh_voice_ready():
        return {"type": "syscfg", "kind": "error",
                "error": "缺少中文语音模型 kokoro-multi-lang-v1_1，切到 zh 后 铁蛋系统 会无法启动；请先安装模型或保持 en。"}
    config.update(**changes)
    return {**status(), "kind": "saved"}


def handle(msg):
    t = msg.get("type")
    if t == "syscfg_status":
        return status()
    if t == "syscfg_save":
        return save(msg.get("values"), msg.get("plugins"))
    return {"type": "syscfg", "kind": "error", "error": f"unknown {t}"}
