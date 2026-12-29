"""Echo cancellation with WebRTC's APM, adaptive loop-delay alignment and residual removal.

On Windows the delay between the player queue and the microphone is often 80-250 ms.
A fixed 40 ms stream_delay_ms leaves the AEC reference misaligned, so 铁蛋系统 hears its own
TTS as a user barge-in and keeps answering its own words in a loop. We estimate the loop
delay by cross-correlating the speaker reference with the microphone, feed the estimate to
the APM, and subtract the aligned linear echo before the APM's nonlinear residual stage.
"""
import numpy as np
from livekit import rtc

SR, HOP = 16000, 160  # WebRTC APM works on 10 ms frames
REF_WIN = int(0.78 * SR)   # 780 ms of reference (covers Bluetooth/Wi-Fi speakers up to ~650 ms)
MIC_WIN = int(0.12 * SR)   # 120 ms of microphone
MAX_DELAY = int(0.65 * SR)


class EchoCanceller:
    def __init__(self, delay_ms=40, noise_suppression=True):
        self.apm = rtc.AudioProcessingModule(echo_cancellation=True, noise_suppression=noise_suppression,
                                             high_pass_filter=True, auto_gain_control=False)
        self.apm.set_stream_delay_ms(delay_ms)
        self.delay_ms = delay_ms
        self.mic = np.zeros(0, np.float32)
        self.ref = np.zeros(0, np.float32)
        self.ref_win = np.zeros(0, np.float32)
        self.mic_win = np.zeros(0, np.float32)
        self.echo_delay = 0            # samples, aligned with the newest mic block
        self.echo_corr = 0.0
        self._check = 0

    @staticmethod
    def _frame(x):
        pcm = (np.clip(x, -1, 1) * 32767).astype(np.int16)
        return rtc.AudioFrame(pcm.tobytes(), SR, 1, HOP)

    def playback(self, samples):
        """Call with exactly what the speaker is about to play (16 kHz mono float)."""
        x = np.asarray(samples, np.float32)
        self.ref_win = np.concatenate([self.ref_win, x])[-REF_WIN:]
        self.ref = np.concatenate([self.ref, x])
        while len(self.ref) >= HOP:
            f, self.ref = self.ref[:HOP], self.ref[HOP:]
            self.apm.process_reverse_stream(self._frame(f))

    def _estimate(self):
        """Estimate (echo_delay_samples, correlation) from the aligned reference/mic windows.

        Both windows end at the same instant. If the mic lags the reference by d samples,
        then ref[-d-MIC_WIN:-d] aligns with mic[-MIC_WIN:]. Correlation runs at 8 kHz
        (half rate) so the 100 ms check stays cheap on a 7B-model workstation.
        """
        ref = self.ref_win[::2]
        mic = self.mic_win[::2]
        w = MIC_WIN // 2
        if len(ref) < REF_WIN // 2 - HOP or len(mic) < w:
            return
        rms_m = float(np.sqrt(np.mean(mic ** 2)))
        rms_r = float(np.sqrt(np.mean(ref ** 2)))
        if rms_m < 0.008 or rms_r < 0.008:
            self.echo_corr = 0.0
            return
        c = np.correlate(ref, mic, mode="valid")
        e = np.sqrt(np.convolve(ref ** 2, np.ones(w, np.float32), mode="valid"))
        norm = c / (e * rms_m * np.sqrt(w) + 1e-9)
        k0 = len(ref) - w - MAX_DELAY // 2
        k1 = len(ref) - w
        lo = max(0, k0)
        seg = norm[lo:k1 + 1]
        if len(seg) == 0:
            return
        k = int(np.argmax(seg)) + lo
        corr = float(norm[k])
        self.echo_corr = corr if corr >= 0.35 else 0.0
        if self.echo_corr:
            self.echo_delay = (len(ref) - w - k) * 2
            delay_ms = int(round(self.echo_delay / SR * 1000.0))
            if abs(delay_ms - self.delay_ms) >= 15:
                self.delay_ms = delay_ms
                try:
                    self.apm.set_stream_delay_ms(delay_ms)
                except Exception:
                    pass

    def capture(self, samples):
        """Microphone in, echo-free microphone out (may lag by up to 10 ms)."""
        x = np.asarray(samples, np.float32)
        self.mic_win = np.concatenate([self.mic_win, x])[-MIC_WIN:]
        self._check += 1
        if self._check >= 20:                 # 200 ms: keep the 10 ms audio callback light
            self._check = 0
            try:
                self._estimate()
            except Exception:
                self.echo_corr = 0.0
        # Linear echo subtraction using the aligned reference, before the APM's residual stage.
        if self.echo_corr >= 0.5 and self.echo_delay <= len(self.ref_win) - len(x):
            a = len(self.ref_win) - self.echo_delay - len(x)
            if a >= 0:
                ref_aligned = self.ref_win[a:a + len(x)]
                if len(ref_aligned) == len(x):
                    denom = float(np.dot(ref_aligned, ref_aligned))
                    if denom > 1e-6:
                        alpha = float(np.clip(np.dot(x, ref_aligned) / denom, 0.0, 1.2))
                        x = x - alpha * ref_aligned
        self.mic = np.concatenate([self.mic, x])
        out = []
        while len(self.mic) >= HOP:
            f, self.mic = self.mic[:HOP], self.mic[HOP:]
            fr = self._frame(f)
            self.apm.process_stream(fr)
            out.append(np.frombuffer(bytes(fr.data), np.int16).astype(np.float32) / 32767)
        return np.concatenate(out) if out else np.zeros(0, np.float32)
