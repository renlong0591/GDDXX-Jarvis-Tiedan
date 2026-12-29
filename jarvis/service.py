"""铁蛋系统 voice service (macOS and Windows): started by the 铁蛋系统 window, stops when the window closes.

  mic -> WebRTC echo cancel -> wake word + VAD + local ASR -> command -> brain -> TTS -> speaker
                     ^------------- speaker reference --------------------------------|

Events go out on ws://127.0.0.1:8765 so the HUD can show listening/thinking/speaking
and subtitles. Typed text can be sent in on the same socket ({"type":"text","text":...}).
"""
import asyncio, json, os, queue, re, shutil, threading, time, wave
from pathlib import Path
import numpy as np
try:
    import sounddevice as sd
except Exception as _e:              # PortAudio could not start (no sound server yet): retried when audio starts
    sd = None
    print(f"sounddevice not ready: {type(_e).__name__}: {_e}", flush=True)
from scipy.signal import resample_poly
from . import models
from .aec import EchoCanceller
from .engine import VoiceEngine
from .tts import make_speaker, SR_OUT
from .brain import answer_pair
from . import config, paths, sysmon, schedule, brain, memory, tools, weather

SR_IN = models.SR


def _sd():
    """sounddevice, imported now if PortAudio could not start when 铁蛋系统 did."""
    global sd
    if sd is None:
        import sounddevice
        sd = sounddevice
    return sd
DEV_SR, HOP = 48000, 480          # one duplex stream: 10 ms blocks, mic and speaker on the same clock


# With "debug_clips": true in config.json, recent wake attempts are kept as short WAV clips in ~/.jarvis/clips
# so they can be replayed through the same pipeline. Off by default: it records the room.
CLIPS = paths.CLIPS
CLIPS_KEEP = 40
SAVE_CLIPS = bool(config.get("debug_clips")) or os.environ.get("JARVIS_DEBUG_CLIPS") == "1"


def N():
    return config.user_name()


def ack_line():
    return f"Yes, {N()}?" if models.LANG == "en" else "我在。"


def log(msg):
    print(time.strftime("%H:%M:%S"), msg, flush=True)


class Decimator:
    """48 kHz -> 16 kHz with a stateful anti-alias filter, safe on 10 ms blocks."""
    def __init__(self):
        from scipy.signal import firwin
        self.h = firwin(63, 7200, fs=DEV_SR)
        self.zi = np.zeros(len(self.h) - 1)
        self.pos = 0

    def __call__(self, x):
        from scipy.signal import lfilter
        y, self.zi = lfilter(self.h, [1.0], x, zi=self.zi)
        out = y[(-self.pos) % 3::3]
        self.pos += len(x)
        return out.astype(np.float32)


class Player:
    """Speaker queue that can be emptied instantly (barge-in)."""
    def __init__(self):
        self.q, self.cur, self.lock = queue.Queue(), np.zeros(0, np.float32), threading.Lock()

    def take(self, n):
        with self.lock:
            while len(self.cur) < n and not self.q.empty():
                self.cur = np.concatenate([self.cur, self.q.get_nowait()])
            out = np.zeros(n, np.float32); k = min(n, len(self.cur))
            out[:k] = self.cur[:k]; self.cur = self.cur[k:]
        return out

    def push(self, x):
        """x at 24 kHz (TTS rate); stored at the device rate."""
        self.q.put(resample_poly(x, 2, 1).astype(np.float32))

    def busy(self):
        with self.lock:
            return len(self.cur) > 0 or not self.q.empty()

    def stop(self):
        with self.lock:
            self.cur = np.zeros(0, np.float32)
            while not self.q.empty():
                self.q.get_nowait()


class Service:
    def __init__(self):
        self.aec = EchoCanceller()
        self.player = Player()
        self.dec_mic, self.dec_ref = Decimator(), Decimator()
        self.speaker = make_speaker()
        self.clients = set()
        self.mic_msg = None                    # set while no audio device can be opened
        self.muted = False                     # the HUD's 暂停聆听 switch: the microphone is ignored until it is turned back on
        self.mute_reset = False                # the audio thread drops any half-heard sentence on the next block
        from . import gesture                  # hand tracking for holograms
        gesture.UI = self.broadcast
        self.loop = None
        self.engine = VoiceEngine(self.on_event)
        self.engine.set_barge_mode(bool(config.get("allow_barge", True)))
        from . import voiceprint
        if voiceprint.VP.available():
            self.engine.voice = voiceprint.VP          # answer only the user's voice
        voiceprint.ENROLL = lambda: threading.Thread(target=self.start_enroll, daemon=True).start()
        self.gen = 0                    # bumps on every interrupt so stale replies are dropped
        self.greeted, self.reminded, self.trip_shown = False, set(), None
        tools.bind(ui=self.broadcast, say_alone=self.speak_alone, narrate=self.narrate, gen=lambda: self.gen)
        tools.collect()                          # load every tool source once, so each gets the hooks above
        harness = tools.plugin("harness")
        if harness:
            harness.NOTIFY = lambda task, ok, answer: threading.Thread(target=self.harness_done, args=(task, ok, answer), daemon=True).start()
            if harness.available():
                threading.Timer(25.0, harness.brainlink.check_once).start()   # once per version: is the brain reachable?
        self.mic_q = queue.Queue()
        self.stats = {"raw": 0.0, "clean": 0.0, "wake": 0.0, "status": ""}
        self.recent = np.zeros(10 * SR_IN, np.float32)   # last 10 s the engine heard
        self.clip_at, self.clip_peak = None, 0.0
        self.level_at, self.level_peak = 0.0, 0.0
        self.seen = time.time() + 20      # last time a window was connected (grace period at start)
        self._wx_err = ""                 # last weather error, shown in the console

    # -- debug clips -----------------------------------------------------
    def mark_attempt(self, score=0.0):
        """Something wake-like happened: save the surrounding audio a moment from now."""
        if not SAVE_CLIPS:
            return
        self.clip_peak = max(self.clip_peak, score)
        if self.clip_at is None:
            self.clip_at = time.time() + 2.5

    def save_clip(self):
        try:
            d = CLIPS; d.mkdir(parents=True, exist_ok=True)
            name = d / f"{time.strftime('%H%M%S')}_w{self.clip_peak:.2f}_{self.engine.state}.wav"
            pcm = (np.clip(self.recent[-8 * SR_IN:], -1, 1) * 32767).astype(np.int16)
            with wave.open(str(name), "wb") as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR_IN); w.writeframes(pcm.tobytes())
            for old in sorted(d.glob("*.wav"))[:-CLIPS_KEEP]:
                old.unlink()
            log(f"saved clip {name.name}")
        except Exception as e:
            log(f"clip save failed: {e}")
        self.clip_at, self.clip_peak = None, 0.0

    # -- events --------------------------------------------------------
    def broadcast(self, msg):
        if self.loop:
            asyncio.run_coroutine_threadsafe(self._send(json.dumps(msg, ensure_ascii=False)), self.loop)

    async def _send(self, s):
        for c in list(self.clients):
            try: await asyncio.wait_for(c.send(s), timeout=2.0)
            except Exception: self.clients.discard(c)

    def on_event(self, name, data):
        log(f"event {name} {data if name not in ('ack',) else ''}")
        self.broadcast({"type": name, **data})
        if name in ("wake", "heard", "rejected"):
            self.mark_attempt()
        if name == "wake":
            self.broadcast({"type": "state", "state": "listening"})
        elif name == "ack":
            self.say(ack_line(), interruptible=True, zh="在呢？" if models.LANG == "en" else "")
        elif name in ("barge_in", "stop"):
            self.gen += 1; self.player.stop(); self.engine.set_speaking(False)
            self.engine.cool_down(4.0)       # the speaker tail is still arriving at the mic
            self.broadcast({"type": "state", "state": "listening" if name == "barge_in" else "idle"})
        elif name == "command":
            self.gen += 1; self.player.stop()      # cut a "Yes?" that is still playing
            self.handle(data["text"])
        elif name in ("timeout", "rejected"):
            self.broadcast({"type": "state", "state": "idle"})

    # -- day plan ------------------------------------------------------
    def schedule_msg(self):
        return {"type": "schedule", "day": schedule._day(), "items": schedule.load()["items"], "note": schedule.note()}

    def push_schedule(self):
        try:
            self.broadcast(self.schedule_msg())
        except Exception as e:
            log(f"schedule: {e}")

    # -- weather and routes (AMap when configured, else Open-Meteo) -------------
    def push_world(self):
        """Push weather for every carousel city to the HUD: AMap when a key exists, else Open-Meteo."""
        try:
            if not weather.cities():
                raise RuntimeError("还没有设置天气城市：打开控制台 → 天气与位置，填写城市并保存")
            items = weather.multi()
            ok = [x for x in items if not x.get("error")]
            if ok:
                primary = next((x for x in ok if x.get("is_default")), ok[0])
                payload = {k: v for k, v in primary.items() if k != "cities"}
                self.broadcast({"type": "weather", **payload, "cities": items})
                self._wx_err = ""
            else:
                err = str(items[0].get("error") if items else "")[:200]
                self._wx_err = err
                self.broadcast({"type": "weather", "empty": True, "error": err, "cities": items})
        except Exception as e:
            self._wx_err = f"{type(e).__name__}: {e}"[:200]
            log(f"weather: {e}")
            self.broadcast({"type": "weather", "empty": True, "error": str(e)[:200]})
        amap = tools.plugin("amap")
        if not amap or not amap.key():
            return
        try:                                    # weekday mornings: the commute to work
            ps, now = amap.places(), time.localtime()
            if "home" in ps and "work" in ps and now.tm_wday < 5 and 6 <= now.tm_hour < 10 and not self.trip_shown:
                amap.LAST_ROUTE = amap.route("work")
                self.push_trip()
        except Exception as e:
            log(f"commute: {e}")

    def push_news(self):
        """Push the current-affairs hot stream for the HUD 新闻简报 ticker."""
        try:
            from . import news
            items = news.hot_feed(12)
            if items:
                self.broadcast({"type": "news_feed", "items": items, "at": time.strftime("%H:%M")})
        except Exception as e:
            log(f"news feed: {e}")

    def news_open(self, msg):
        """A headline clicked on the HUD 新闻简报 panel: open that article, then let the brain discuss it."""
        from . import news
        now = time.time()
        if now - getattr(self, "_news_open_at", 0) < 5.0:      # ignore double clicks / rapid repeats
            return
        self._news_open_at = now
        url = str(msg.get("url") or "").strip()
        try:
            if url:
                news.read(url=url)                 # warm the article cache & remember it as LAST_READ
        except Exception as e:
            log(f"news open: {e}")
        self.handle("详细说说这条新闻", spoken=False)

    def push_trip(self):
        amap = tools.plugin("amap")
        r = amap and amap.LAST_ROUTE
        if not r or r is self.trip_shown:
            return
        self.trip_shown = r
        qr = ""
        try:
            import segno
            qr = segno.make(r["nav_url"], error="m").svg_inline(scale=2, dark="#0a1720", light="#DCEFF7", border=2, omitsize=True)
        except Exception as e:
            log(f"qr: {e}")
        if r.get("holo") and "map" not in r["holo"]:
            try:
                r["holo"]["map"] = amap.static_map(r["holo"])
            except Exception as e:
                log(f"static map: {e}")
        self.broadcast({"type": "trip", **{k: v for k, v in r.items() if k != "nav_url"}, "qr": qr})

    def harness_done(self, task, ok, answer):
        """A DeepSeek Harness job ended: let the model sum it up, then say it once nobody is mid-conversation."""
        note = (f"[Background job report, not the user speaking] DeepSeek Harness {'finished' if ok else 'could not finish'} "
                f"this task: {task[:300]}\nIts report: {answer[:2500]}\nTell the user in one or two sentences what was made "
                f"and that it is in the '{paths.workspace().name}' folder, or why it failed. Do not call ask_harness again.")
        try:
            en, zh = answer_pair(note)
        except Exception as e:
            log(f"harness report: {e}")
            en, zh = (f"DeepSeek Harness has finished, {N()}.", "DeepSeek Harness 已经做完了。") if ok \
                else (f"I'm sorry, {N()}, DeepSeek Harness couldn't finish that.", "抱歉，DeepSeek Harness 没能完成。")
        for _ in range(450):                       # wait up to 15 min for a quiet moment
            if self.speak_alone(en, zh):
                return
            time.sleep(2)
        log(f"harness report not spoken: {en}")

    def speak_alone(self, en, zh):
        """铁蛋系统 starts talking on its own: only when nobody is mid-conversation."""
        if self.engine.state != "standby":
            return False
        brain.remember_said(en)
        log(f"says: {en}")
        self.say(en, zh=zh)
        return True

    def morning_question(self, tries=12):
        """Once a day, if nothing is planned yet, ask for the plan (the answer needs no wake word)."""
        try:
            flag = paths.DATA / "asked-plan.txt"
            today = schedule._day()
            h = time.localtime().tm_hour
            if schedule.load()["items"] or not 5 <= h < 18 or (flag.exists() and flag.read_text().strip() == today):
                return
            greet = "Good morning" if h < 12 else "Good afternoon" if h < 18 else "Good evening"
            zh_greet = "早上好" if h < 12 else "下午好" if h < 18 else "晚上好"
            if self.speak_alone(f"{greet}, {N()}. What's on your plate today?", f"{zh_greet}，今天有什么安排？"):
                flag.parent.mkdir(parents=True, exist_ok=True)
                flag.write_text(today)
            elif tries > 1:                      # mid-conversation: ask a little later
                threading.Timer(5.0, self.morning_question, kwargs={"tries": tries - 1}).start()
        except Exception as e:
            log(f"morning question: {e}")

    def remind(self):
        try:
            for it in schedule.due(5):
                key = (schedule._day(), it["id"], it["start"])
                if key in self.reminded:
                    continue
                if self.speak_alone(f"{N().capitalize()}, {it.get('title_en') or 'your next item'} starts at {it['start']}.",
                                    f"{it.get('title') or '下一项安排'} {it['start']} 开始。"):
                    self.reminded.add(key)
        except Exception as e:
            log(f"remind: {e}")

    @staticmethod
    def _trim_spoken(text):
        """Keep one spoken turn short so a local model cannot ramble on indefinitely."""
        t = re.split(r"【中文】", text, maxsplit=1)[0].strip()
        t = re.sub(r"\n?确认添加了一项日程。.*", "", t, flags=re.S).strip()
        if len(t) <= 70:
            return t
        out = ""
        for part in [p for p in re.split(r"(?<=[。！？!?；;\n])", t) if p.strip()][:2]:
            if re.match(r"^\s*\d+[.、)]", part) or "朗读以下" in part:
                continue
            if out and len(out) + len(part) > 70:
                break
            out += part
        return out.strip() or t[:70]

    def handle(self, text, spoken=True):
        # Last-resort guard: a near-identical voice command within 4 s is residual echo, not a new turn.
        now = time.time()
        if spoken and text:
            prev = getattr(self, "_last_cmd", None)
            if prev and now - prev[1] < 4.0:
                a = set(re.findall(r"[\u4e00-\u9fff\w]", text.lower()))
                b = set(re.findall(r"[\u4e00-\u9fff\w]", prev[0].lower()))
                if text == prev[0] or (a and b and len(a & b) >= 0.65 * max(len(a), len(b))):
                    log(f"ignored (repeat command): {text}")
                    return
        self._last_cmd = (text, now)
        gen = self.gen
        self.broadcast({"type": "state", "state": "thinking"}); self.broadcast({"type": "you", "text": text})
        memory.log_turn("you", text, via="voice" if spoken else "typed")
        def work():
            reply, zh = answer_pair(text, spoken=spoken)
            reply, zh = self._trim_spoken(reply), self._trim_spoken(zh)
            log(f"reply: {reply[:120]}" + (f" | {zh[:60]}" if zh else ""))
            self.push_schedule()
            self.push_trip()
            if gen == self.gen:
                self.say(reply, gen=gen, zh=zh)
        threading.Thread(target=work, daemon=True).start()

    def brain_msg(self, msg):
        from .plugins.harness import brainlink
        B, kind = brainlink.BRAIN, msg["type"]
        tab = msg.get("tab") or "default"
        try:
            if kind == "brain_prompt" and msg.get("text", "").strip():
                text = msg["text"].strip()
                memory.log_turn("you", text, via="brain")
                images = [(i["data"], i.get("mime", "image/png")) for i in msg.get("images", []) if i.get("data")]
                def done(stop, answer):
                    if answer:
                        memory.log_turn("jarvis", answer, via="brain")
                B.prompt(text, images=images, done=done, tab=tab)
            elif kind == "brain_answer":
                B.answer(msg.get("ask"), msg.get("allow"))
            elif kind == "brain_cancel":
                B.cancel(tab)
            elif kind == "brain_effort":
                B.set_effort(tab, msg.get("level"))
            elif kind == "brain_new":
                B.new_conversation(tab)
                self.broadcast({"type": "brain", "kind": "status", "state": "idle", "fresh": True,
                                "effort": B.effort_for(tab), "tab": tab})
                B.request_usage(tab, force=True)
            elif kind == "brain_usage":
                B.request_usage(tab, force=True)
            elif kind == "brain_close":
                B.close_session(tab)
                self.broadcast({"type": "brain", "kind": "status", "state": "idle", "closed": tab, "tab": tab})
            elif kind == "brain_abilities":
                from . import skills
                from . import review
                self.broadcast({"type": "brain", "kind": "abilities", **skills.listing(), "learning": skills.learning(), "ideas": review.all_open()})
            elif kind == "brain_manage":
                from . import skills
                r = skills.manage(msg.get("action", "list"), msg.get("name", ""))
                if not r.get("ok"):
                    self.broadcast({"type": "brain", "kind": "error", "text": r.get("error", "")})
                from . import review
                self.broadcast({"type": "brain", "kind": "abilities", **skills.listing(), "learning": skills.learning(), "ideas": review.all_open()})
            elif kind == "brain_install":
                from . import skills
                r = skills.promote(msg.get("name", ""))
                self.broadcast({"type": "brain", "kind": "installed", "name": msg.get("name"), **{k: v for k, v in r.items() if k != "test"}})
                if r.get("ok"):
                    self.say(f"Installed, {N()}. I can now use {msg.get('name')}.", zh=f"装好了。我已经学会了 {msg.get('name')}。")
        except Exception as e:
            log(f"brain: {type(e).__name__}: {e}")
            self.broadcast({"type": "brain", "kind": "error", "text": f"{type(e).__name__}: {e}"[:400]})

    def llm_msg(self, msg):
        from . import onboard
        try:
            r = onboard.handle(msg)
        except Exception as e:
            r = {"type": "llm", "kind": "error", "error": f"{type(e).__name__}: {e}"[:300]}
        if msg.get("id"):
            r["id"] = msg["id"]
        self.broadcast(r)
        if r.get("kind") == "saved":
            log(f"language model set: {r.get('provider')} {r.get('model')}")

    def syscfg_msg(self, msg):
        """「控制台」: system parameters, weather city, plugin switches and detailed config."""
        from . import console
        if msg.get("type") == "syscfg_action":
            self.console_action(msg)
            return
        try:
            r = console.handle(msg)
        except Exception as e:
            r = {"type": "syscfg", "kind": "error", "error": f"{type(e).__name__}: {e}"[:300]}
        if msg.get("id"):
            r["id"] = msg["id"]
        self.broadcast(r)
        if r.get("kind") == "saved":
            log("console settings saved (some changes need a 铁蛋系统 restart)")
            self.engine.set_barge_mode(bool(config.get("allow_barge", True)))
            threading.Thread(target=self.push_world, daemon=True).start()   # new city/key takes effect now

    def skin_msg(self, msg):
        """皮肤工坊：列出已安装皮肤、拉取在线目录、下载安装/链接安装/导入/删除。"""
        from . import skins
        t = msg.get("type")

        def send(payload):
            payload.setdefault("type", "skins")
            self.broadcast(payload)

        try:
            if t == "skin_list":
                send({"kind": "installed", "items": skins.installed()})
            elif t == "skin_catalog":
                try:
                    items, errors = skins.catalog(refresh=bool(msg.get("refresh")))
                    send({"kind": "catalog", "items": items, "sources": skins.sources_meta(), "errors": errors})
                except Exception as e:
                    send({"kind": "catalog", "error": f"{type(e).__name__}: {e}"[:200]})
            elif t == "skin_install":
                key = str(msg.get("key") or "")
                url = str(msg.get("url") or "")

                def prog(stage, pct, k=key or url):
                    send({"kind": "progress", "key": k, "stage": stage, "pct": pct})
                try:
                    pack = skins.install(key=key or None, url=url or None, progress=prog)
                except Exception:
                    send({"kind": "progress", "key": key or url, "stage": "error", "pct": 0})
                    raise
                send({"kind": "installed", "items": skins.installed(), "added": pack})
                send({"kind": "done", "key": key or url, "ok": True, "pack": pack})
                log(f"skin installed: {pack['id']} 「{pack['name']}」 source={pack.get('source')}")
            elif t == "skin_import":
                pack = skins.import_text(str(msg.get("text") or ""))
                send({"kind": "installed", "items": skins.installed(), "added": pack})
                send({"kind": "done", "key": pack["id"], "ok": True, "pack": pack})
                log(f"skin imported: {pack['id']} 「{pack['name']}」")
            elif t == "skin_save":
                pack = skins.save_pack(msg.get("pack") or {})
                send({"kind": "installed", "items": skins.installed(), "added": pack})
                send({"kind": "done", "key": pack["id"], "ok": True, "pack": pack})
                log(f"skin saved: {pack['id']} 「{pack['name']}」")
            elif t == "skin_remove":
                rid = skins.remove_pack(msg.get("id"))
                send({"kind": "installed", "items": skins.installed(), "removed": rid})
                send({"kind": "done", "key": rid, "ok": True, "removed": True})
                log(f"skin removed: {rid}")
        except Exception as e:
            err = str(e)[:220] if isinstance(e, (ValueError, RuntimeError)) else f"{type(e).__name__}: {e}"[:220]
            send({"kind": "done", "key": str(msg.get("key") or msg.get("url") or msg.get("id") or ""), "ok": False, "error": err})
            log(f"skin error ({t}): {e}")

    def console_action(self, msg):
        """Buttons in the console that need the running service (refresh weather, creator stats, review)."""
        act = msg.get("action")

        def send(**kw):
            self.broadcast({"type": "syscfg", "kind": "action", "action": act, **kw})

        try:
            if act == "refresh_world":
                self.push_world()
                send(ok=not self._wx_err, error=self._wx_err)
            elif act == "refresh_schedule":
                self.push_schedule()
                send(ok=True)
            elif act == "schedule_done":
                r = schedule.manage("update", id=int(msg.get("id")), changes={"done": bool(msg.get("done"))})
                self.push_schedule()
                send(ok=bool(r.get("ok")), error=r.get("error", ""))
            elif act == "schedule_remove":
                r = schedule.manage("remove", id=int(msg.get("id")))
                self.push_schedule()
                send(ok=bool(r.get("ok")), error=r.get("error", ""))
            elif act == "skill":
                op = str(msg.get("op") or "list")
                nm = str(msg.get("name") or "")
                if op == "discard_trial":
                    from .paths import SKILLS_TRIAL, SKILLS_ARCHIVE
                    src = SKILLS_TRIAL / nm
                    if nm and src.exists() and (src / "SKILL.md").exists():
                        SKILLS_ARCHIVE.mkdir(parents=True, exist_ok=True)
                        shutil.move(str(src), str(SKILLS_ARCHIVE / f"{nm}@{time.strftime('%Y%m%d-%H%M%S')}-trial-discarded"))
                        r = {"ok": True, "note": "试用技能已归档"}
                    else:
                        r = {"ok": False, "error": f"没有试用技能 {nm}"}
                else:
                    from . import skills
                    r = skills.manage(op, nm)
                send(ok=bool(r.get("ok")), error=r.get("error", ""),
                     result={k: r[k] for k in ("installed", "removed", "restored", "note") if k in r})
            elif act == "voiceprint":
                from . import voiceprint
                op = str(msg.get("op") or "status")
                r = voiceprint.run(op, loose=bool(msg.get("loose")))
                if r.get("ok"):
                    if op == "forget" or op == "off":
                        self.engine.voice = None
                    elif op == "on" or (op == "status" and voiceprint.VP.ready() and voiceprint.VP.on):
                        self.engine.voice = voiceprint.VP if voiceprint.VP.available() and voiceprint.VP.profile else None
                send(ok=bool(r.get("ok")), error=r.get("error", ""),
                     result={k: r[k] for k in ("state", "enrolled", "threshold", "note") if k in r})
            elif act == "test_amap":
                am = tools.plugin("amap")
                if not (am and am.key()):
                    send(ok=False, error="还没有保存高德 Key")
                else:
                    am.get("/v3/geocode/geo", address=str(msg.get("q") or "北京"))
                    send(ok=True, result={"place": str(msg.get("q") or "北京")})
            elif act == "screen":
                from . import screen
                r = screen.set_screen(str(msg.get("mode") or "standby"))
                send(ok=bool(r.get("ok")), error=r.get("error", ""))
            elif act == "sysmon_report":
                r = sysmon.report(top=10)
                if r.get("ok"):
                    idle = ("system idle process", "idle", "系统空闲进程")
                    r["busiest"] = [x for x in (r.get("busiest") or []) if str(x.get("app", "")).lower() not in idle][:5]
                send(ok=bool(r.get("ok")), error=r.get("error", ""), result=r if r.get("ok") else None)
            elif act == "memory_add":
                r = memory.remember(fact=str(msg.get("text") or ""))
                send(ok=bool(r.get("ok")), error=r.get("error", ""),
                     result={k: r[k] for k in ("kept", "note") if k in r})
            elif act == "memory_forget":
                r = memory.forget(fact=str(msg.get("text") or ""))
                send(ok=bool(r.get("ok")), error=r.get("error", ""),
                     result={k: r[k] for k in ("forgot", "kept_notes") if k in r})
            elif act == "memory_search":
                r = memory.search(query=str(msg.get("q") or ""), limit=8)
                send(ok=bool(r.get("ok")), error=r.get("error", ""),
                     result={"found": r.get("found", []), "note": r.get("note", ""),
                             "total_matches": r.get("total_matches", 0)})
            elif act == "creator_stats":
                c = tools.plugin("creator")
                if not c:
                    send(ok=False, error="创作汇报插件已关闭，先在「插件」页打开")
                    return
                r = c.run(48)
                send(ok=bool(isinstance(r, dict) and r.get("ok")),
                     error=(r.get("error") or "") if isinstance(r, dict) else "",
                     result=r if isinstance(r, dict) else None)
            elif act == "night_review":
                from . import review
                r = review.run(force=True)
                send(ok=not (isinstance(r, dict) and r.get("error")),
                     error=(r.get("error") or "") if isinstance(r, dict) else "",
                     result=r if isinstance(r, dict) else None)
            elif act == "schedule_add":
                its = msg.get("items") if isinstance(msg.get("items"), list) else []
                clean = [{k: it.get(k) for k in ("start", "end", "title", "title_en", "note") if it.get(k) is not None}
                         for it in its if isinstance(it, dict)]
                clean = [c for c in clean if str(c.get("title") or "").strip() or str(c.get("start") or "").strip()]
                if not clean:
                    send(ok=False, error="请填写日程内容")
                else:
                    r = schedule.manage("add", items=clean)
                    self.push_schedule()
                    send(ok=bool(r.get("ok")), error=r.get("error", ""), result={"items": r.get("items", [])})
            elif act == "schedule_update":
                ch = msg.get("changes") if isinstance(msg.get("changes"), dict) else {}
                ch = {k: ch[k] for k in ("start", "end", "title", "title_en", "note", "done") if k in ch}
                r = schedule.manage("update", id=int(msg.get("id")), changes=ch)
                self.push_schedule()
                send(ok=bool(r.get("ok")), error=r.get("error", ""))
            elif act == "schedule_note":
                txt = schedule.set_note(str(msg.get("text") or ""))
                self.push_schedule()
                send(ok=True, note=txt)
            elif act == "wx_search":
                q = str(msg.get("q") or "").strip()
                send(ok=True, q=q, results=(weather.search(q) if q else []))
            elif act == "wx_add_city":
                name = str(msg.get("name") or "").strip()
                if not name:
                    send(ok=False, error="城市名为空")
                else:
                    weather.add_city(name, make_default=bool(msg.get("default", True)))
                    self.push_world()
                    send(ok=True, city=name, cities=weather.cities())
            elif act == "wx_remove_city":
                name = str(msg.get("name") or "").strip()
                weather.remove_city(name)
                self.push_world()
                send(ok=True, cities=weather.cities())
            elif act == "wx_set_default":
                name = str(msg.get("name") or "").strip()
                if not name:
                    send(ok=False, error="城市名为空")
                else:
                    weather.add_city(name, make_default=True)
                    self.push_world()
                    send(ok=True, city=name, cities=weather.cities())
            elif act == "refresh_news":
                self.push_news()
                send(ok=True)
            elif act == "refresh_agents":
                from . import agents
                self.broadcast(agents.snapshot())
                send(ok=True)
            elif act == "run_tool":
                # 技能库「立即执行」: run one tool directly, no model in the loop
                from . import console as _console
                name = str(msg.get("name") or "")
                args = msg.get("args") if isinstance(msg.get("args"), dict) else {}
                r = _console.run_tool(name, args)
                log(f"console run_tool {name} {args} -> ok={r.get('ok')}")
                send(ok=bool(r.get("ok")), error=r.get("error", ""), name=name, result=r.get("result"))
            elif act == "dispatch":
                # 技能库调度台: hand a natural-language task to the full brain (tools + speech)
                text = str(msg.get("text") or "").strip()
                if not text:
                    send(ok=False, error="调度内容为空")
                else:
                    log(f"console dispatch: {text[:120]}")
                    self.handle(text, spoken=False)
                    send(ok=True, text=text)
            else:
                send(ok=False, error=f"unknown action {act}")
        except Exception as e:
            send(ok=False, error=f"{type(e).__name__}: {e}"[:300])

    def night(self):
        """1-6 am: review the day that just ended, then let the brain learn one approved thing.
        From 6 am: if there is news from the night (or yesterday was never reviewed), tell the user once."""
        from . import review
        harness = tools.plugin("harness")
        brainlink = harness.brainlink if harness and harness.available() else None
        if getattr(self, "_night_busy", False):
            return
        self._night_busy = True
        try:
            now = time.localtime()
            today = time.strftime("%Y-%m-%d")
            flag = paths.MEMORY / "night-flags.json"
            try:
                flags = json.loads(flag.read_text())
            except Exception:
                flags = {}
            yesterday = review._day(1)
            if 1 <= now.tm_hour < 6:
                if not review.load(yesterday):
                    r = review.run(yesterday)
                    log(f"night review {yesterday}: {len(r.get('proposals', []))} proposals {r.get('error', '')}")
                if flags.get("learned") != today and brainlink and review.night_task() and not brainlink.BRAIN.busy:
                    flags["learned"] = today
                    flag.write_text(json.dumps(flags))
                    log(f"night learning: {review.start_learning().get('learning')}")
                return
            if now.tm_hour >= 6 and flags.get("reported") != today and self.engine.state == "standby" and not self.player.busy():
                if not review.load(yesterday) and not getattr(self, "_reviewed_late", False):
                    self._reviewed_late = True                     # 铁蛋系统 was closed overnight: review now, quietly
                    review.run(yesterday)
                reviews, learned = review.pending(), review.night_results()
                if not reviews and not learned:
                    return
                ideas = sum(len([p for p in r.get("proposals", []) if p["state"] == "new"]) for r in reviews)
                ok = [e["item"] for e in learned if any((e.get("passed") or {}).values())]
                en = " ".join(x for x in [reviews[0].get("summary_en", "") if reviews else "",
                                          f"I have {ideas} suggestion{'s' if ideas != 1 else ''} from my review." if ideas else "",
                                          f"And overnight I learned something new: it's waiting in the trial area for your approval." if ok else ""] if x)
                zh = " ".join(x for x in [reviews[0].get("summary_zh", "") if reviews else "",
                                          f"复盘后我有 {ideas} 条建议。" if ideas else "",
                                          f"另外我昨晚学会了：{'、'.join(ok)}，在试用区等你批准。" if ok else ""] if x)
                if en and self.speak_alone(en, zh):
                    for r in reviews:
                        review.mark_reported(r["day"])
                    review.mark_night_reported()
                    flags["reported"] = today
                    flag.write_text(json.dumps(flags))
                    self.broadcast({"type": "brain", "kind": "report", "ideas": ideas, "learned": ok})
        except Exception as e:
            log(f"night: {type(e).__name__}: {e}")
        finally:
            self._night_busy = False

    def start_enroll(self):
        """Voiceprint enrolment: once 铁蛋系统 has finished asking, show the lines and record each one read."""
        from . import voiceprint
        time.sleep(0.5)
        for _ in range(200):
            if not self.player.busy() and self.engine.state != "thinking":
                break
            time.sleep(0.1)
        time.sleep(0.4)
        r = voiceprint.VP.start_enroll()
        self.engine.voice = voiceprint.VP
        self.broadcast({"type": "enroll", "start": True, **r, "got": 0, "need": len(voiceprint.LINES)})
        log("voiceprint enrolment started")
        t0, got = time.time(), 0
        while voiceprint.VP.enrolling:              # give up after a minute and a half of nothing new
            time.sleep(0.5)
            if len(voiceprint.VP.enrolled) != got:
                got, t0 = len(voiceprint.VP.enrolled), time.time()
            if time.time() - t0 > 90:
                voiceprint.VP.cancel()
                self.broadcast({"type": "enroll", "ok": False, "error": "timeout"})
                self.say(f"I didn't catch enough, {N()}. We can try again whenever you like.", zh="我没听清几句，随时可以再录一次。")
                return
        if voiceprint.VP.profile and voiceprint.VP.profile.get("created", "") >= time.strftime("%Y-%m-%d"):
            self.say(f"Thank you, {N()}. I know your voice now, and I'll ignore anyone else.", zh="谢谢。我记住你的声音了，别的声音我都会忽略。")

    def narrate(self, en, zh=""):
        """A line the hologram demo speaks at its own moment: after whatever 铁蛋系统 is saying now."""
        for _ in range(80):
            if not self.player.busy():
                break
            time.sleep(0.1)
        log(f"narrates: {en}")
        self.say(en, zh=zh)

    def say(self, text, gen=None, interruptible=True, zh=""):
        gen = self.gen if gen is None else gen
        def work():
            if gen != self.gen: return
            if interruptible: self.engine.set_speaking(True)
            self.broadcast({"type": "state", "state": "speaking"}); self.broadcast({"type": "jarvis", "text": text, "zh": zh})
            if text != ack_line():
                memory.log_turn("jarvis", text, zh)
            for chunk in self.speaker.synth(text):
                if gen != self.gen: return
                self.player.push(chunk)
            while self.player.busy() and gen == self.gen:
                time.sleep(0.05)
            if gen == self.gen:
                # finished on its own: keep listening for the reply, no wake word needed
                self.engine.set_speaking(False, said=text)
                self.broadcast({"type": "state", "state": "listening" if self.engine.state == "awake" and not self.muted else "idle"})
        threading.Thread(target=work, daemon=True).start()

    # -- audio loop ----------------------------------------------------
    def duplex_cb(self, indata, outdata, frames, t, status):
        """Speaker out and mic in share one callback, so the echo canceller always sees
        the reference and the microphone at a fixed offset."""
        out = self.player.take(frames)
        outdata[:, 0] = out
        ref = self.dec_ref(out)
        self.aec.playback(ref)
        mic = indata[:, 0].astype(np.float32)
        clean = self.aec.capture(self.dec_mic(mic))
        # Feed the live playback level and echo correlation to the voice engine so its
        # barge-in gate does not mistake 铁蛋系统's own voice for the user cutting in.
        self.engine.set_playback_level(float(np.sqrt(np.mean(ref ** 2))), self.aec.echo_corr)
        st = self.stats
        st["raw"] = max(st["raw"], float(np.abs(mic).max()))
        st["clean"] = max(st["clean"], float(np.abs(clean).max()) if len(clean) else 0.0)
        if status: st["status"] = str(status)
        self.mic_q.put(clean)

    def audio_loop(self):
        try:
            i, o = _sd().default.device
            log(f"input: {sd.query_devices(i)['name']} | output: {sd.query_devices(o)['name']}")
        except Exception as e:
            log(f"device query failed: {e}")
        warned = False
        while True:                                   # no microphone yet, or it was unplugged: keep trying
            try:
                self.audio_run()
            except Exception as e:
                if not warned:
                    log(f"audio device unavailable: {type(e).__name__}: {e}")
                    self.mic_msg = {"type": "mic", "ok": False,
                                    "text": "没有找到可用的麦克风或扬声器。接上设备后会自动重试；也可以先用文字输入。"}
                    self.broadcast(self.mic_msg)
                    warned = True
                time.sleep(5)
                try:
                    if sd is not None:
                        sd._terminate(); sd._initialize()    # re-scan devices (a newly plugged-in microphone)
                except Exception:
                    pass

    def audio_run(self):
        last = time.time()
        with _sd().Stream(samplerate=DEV_SR, blocksize=HOP, channels=(1, 1), dtype="float32", callback=self.duplex_cb):
            if self.mic_msg:
                log("audio device ready")
                self.mic_msg = None
                self.broadcast({"type": "mic", "ok": True})
            while True:
                x = self.mic_q.get()
                if self.mute_reset:                   # paused or resumed: forget what was half heard
                    self.mute_reset = False
                    self.engine._reset()
                    self.clip_at = None
                if self.muted:                        # paused: the microphone stays open (echo canceller keeps its timing) but nothing is heard
                    if time.time() - self.level_at >= 0.5:
                        self.broadcast({"type": "level", "mic": 0, "wake": 0})
                        self.level_at = time.time()
                    continue
                self.recent = np.concatenate([self.recent[len(x):], x])
                self.engine.feed(x)
                w = getattr(self.engine.wake, "score", 0.0)
                self.stats["wake"] = max(self.stats["wake"], w)
                if w >= 0.1:
                    self.mark_attempt(w)
                if self.clip_at and time.time() >= self.clip_at:
                    self.save_clip()
                # live meter for the HUD, ~8 times a second
                self.level_peak = max(self.level_peak, float(np.abs(x).max()) if len(x) else 0.0)
                if time.time() - self.level_at >= 0.12:
                    self.broadcast({"type": "level", "mic": round(self.level_peak, 3), "wake": round(w, 2)})
                    self.level_at, self.level_peak = time.time(), 0.0
                if time.time() - last >= 10:
                    # one line every 10 s: peak mic level before/after echo cancel and best wake score
                    st = self.stats
                    log(f"mic peak {st['raw']:.3f} -> {st['clean']:.3f} | wake best {st['wake']:.2f} | "
                        f"echo corr {self.aec.echo_corr:.2f} delay {self.aec.delay_ms}ms | {st['status'] or 'ok'}")
                    if st["raw"] < 1e-4:
                        log("microphone is silent: check the microphone permission for 铁蛋系统 "
                            + ("(System Settings > Privacy & Security > Microphone)" if paths.IS_MAC else "(Settings > Privacy > Microphone)")
                            + " and the input device")
                    self.stats = {"raw": 0.0, "clean": 0.0, "wake": 0.0, "status": ""}
                    last = time.time()

    def earth_msg(self, msg):
        from . import tools
        earth = tools.plugin("earth")
        if not earth:
            return
        t = msg.get("type")
        if t == "earth_fetch":
            earth.fetch_async(msg.get("cards"))
        elif t == "earth_track":
            earth.fetch_track(msg.get("icao24"))
        elif t == "earth_flight":
            earth.fetch_flight(str(msg.get("q", ""))[:12])
        elif t == "earth_state":
            earth.ON["at"] = time.time() if msg.get("on") else 0

    def set_listening(self, on: bool):
        """The HUD's 暂停聆听 button (or the M key): stop or resume hearing anything, wake word included.
        Typed input keeps working while paused."""
        if self.muted == (not on):
            return self.broadcast({"type": "listen", "on": on})
        self.muted = not on
        self.mute_reset = True
        log("listening resumed" if on else "listening paused")
        self.broadcast({"type": "listen", "on": on})
        if not on and self.engine.state == "awake":
            self.broadcast({"type": "state", "state": "idle"})

    async def ws_main(self, host="127.0.0.1", port=int(os.environ.get("JARVIS_VOICE_PORT", 8765))):
        import websockets
        self.loop = asyncio.get_running_loop()
        async def handler(ws):
            self.clients.add(ws)
            self.seen = time.time()
            try:
                await ws.send(json.dumps(self.schedule_msg(), ensure_ascii=False))
                await ws.send(json.dumps({"type": "history", "items": memory.recent_turns(80)}, ensure_ascii=False))
                from . import onboard
                await ws.send(json.dumps(onboard.status(), ensure_ascii=False))   # no model yet: the window opens 「接入大脑」
                from . import agents
                await ws.send(json.dumps(agents.snapshot(), ensure_ascii=False))
                from . import skins as _skins
                try:
                    await ws.send(json.dumps({"type": "skins", "kind": "installed", "items": _skins.installed()}, ensure_ascii=False))
                except Exception:
                    pass
                if self.mic_msg:
                    await ws.send(json.dumps(self.mic_msg, ensure_ascii=False))
                await ws.send(json.dumps({"type": "listen", "on": not self.muted}))
            except Exception:
                pass
            threading.Thread(target=self.push_world, daemon=True).start()
            threading.Thread(target=self.push_news, daemon=True).start()
            if not self.greeted:
                self.greeted = True
                threading.Timer(4.0, self.morning_question).start()
            try:
                async for m in ws:
                    msg = json.loads(m)
                    if msg.get("type") == "text":          # typed input from the HUD
                        self.gen += 1; self.player.stop(); self.handle(msg["text"], spoken=False)
                    elif msg.get("type", "").startswith("llm_"):    # 「接入大脑」: connect a language model
                        threading.Thread(target=self.llm_msg, args=(msg,), daemon=True).start()
                    elif msg.get("type", "").startswith("syscfg_"):  # 「系统参数」: 铁蛋系统's own settings
                        threading.Thread(target=self.syscfg_msg, args=(msg,), daemon=True).start()
                    elif msg.get("type", "").startswith("brain_"):  # the brain window
                        threading.Thread(target=self.brain_msg, args=(msg,), daemon=True).start()
                    elif msg.get("type") == "camera":        # the HUD wants the camera (a demo is on screen)
                        from . import gesture
                        gesture.TRACKER.set(bool(msg.get("on")))
                    elif msg.get("type", "").startswith("earth_"):   # the 地球此刻 wall: fetch feeds, track a flight, opened/closed
                        threading.Thread(target=self.earth_msg, args=(msg,), daemon=True).start()
                    elif msg.get("type", "").startswith("em_"):      # 流浪地球计划: optional download, status, opened/closed
                        from . import tools
                        em = tools.plugin("earth_migration")
                        if em:
                            threading.Thread(target=em.msg, args=(msg,), daemon=True).start()
                    elif msg.get("type") == "news_read":    # clicked a headline on the HUD 新闻简报 panel
                        threading.Thread(target=self.news_open, args=(msg,), daemon=True).start()
                    elif msg.get("type", "").startswith("skin_"):   # 皮肤工坊: online catalog, download, import, remove
                        threading.Thread(target=self.skin_msg, args=(msg,), daemon=True).start()
                    elif msg.get("type") == "open_url":     # 3D 拆解库的「在线获取渠道」: open a docs/source page in the system browser
                        u = str(msg.get("url") or "").strip()
                        if u.startswith(("http://", "https://")):
                            import webbrowser
                            log(f"open_url: {u[:160]}")
                            threading.Thread(target=lambda x=u: webbrowser.open(x), daemon=True).start()
                    elif msg.get("type") == "listen":        # 暂停聆听 / 恢复聆听
                        self.set_listening(bool(msg.get("on")))
                    elif msg.get("type") == "holo_list":     # the 3D 拆解 library asks what is stored
                        from . import hologram
                        items = await asyncio.get_running_loop().run_in_executor(None, hologram.catalog)
                        await ws.send(json.dumps({"type": "holo_list", "items": items}, ensure_ascii=False))
                    elif msg.get("type") == "holo_show":     # a library card was clicked
                        from . import hologram
                        if hologram.UI is None:
                            hologram.UI = self.broadcast
                        threading.Thread(target=hologram.show_file, args=(str(msg.get("file", "")),), daemon=True).start()
                    elif msg.get("type") == "interrupt":
                        self.on_event("stop", {})
            finally:
                self.clients.discard(ws)
                if not self.clients:                   # no window, no camera
                    from . import gesture
                    gesture.TRACKER.set(False)
        tick = 0
        async with websockets.serve(handler, host, port):
            while True:
                await asyncio.sleep(2)
                if self.clients:
                    self.seen = time.time()
                    tick += 1
                    try:                                # the Agent panel: send only when something changed
                        from . import agents
                        snap = agents.snapshot()
                        if snap != getattr(self, "_agents", None):
                            self._agents = snap
                            self.broadcast(snap)
                    except Exception as e:
                        log(f"agents: {e}")
                    if tick % 15 == 0:                  # every ~30 s
                        self.remind()
                    try:                                # 通用技能库: countdown timers
                        from . import generalskills
                        for tm in generalskills.due_timers():
                            lab = str(tm.get("label") or "时间到了")
                            self.broadcast({"type": "timer", "label": lab, "due": tm.get("due")})
                            self.speak_alone(f"Reminder: {lab}", f"提醒：{lab}")
                    except Exception as e:
                        log(f"timers: {e}")
                    if tick % 90 == 3:                  # every ~3 min: refresh the HUD 新闻简报 ticker
                        threading.Thread(target=self.push_news, daemon=True).start()
                    if tick % 30 == 5:                  # every ~60 s: nightly review, night learning, morning report
                        threading.Thread(target=self.night, daemon=True).start()
                    if tick % 600 == 0:                 # every ~20 min
                        threading.Thread(target=self.push_world, daemon=True).start()
                    try:
                        st = sysmon.sample()
                        if st:
                            self.broadcast({"type": "sys", **st})
                    except Exception as e:
                        log(f"sysmon: {e}")
                elif os.environ.get("JARVIS_STAY_ON") != "1" and time.time() - self.seen > 20:
                    # the 铁蛋系统 window is gone (closed or crashed): stop listening until it opens again
                    log("no 铁蛋系统 window connected, stopping")
                    os._exit(0)


def main():
    s = Service()
    threading.Thread(target=s.audio_loop, daemon=True).start()
    print(f"铁蛋系统 voice: standing by. Say 「{models.WAKE_WORD}」.", flush=True)
    asyncio.run(s.ws_main())


if __name__ == "__main__":
    main()
