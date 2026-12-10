"""배경음: 참여자가 자기 노래를 듣거나 악보판의 루프가 흐르기 전까지 은은하게 깔리는, 추억이 떠오르는 잔잔한 소리.

  - 따뜻한 패드: 천천히 차오르고 사라지는 화음 (살짝 어긋난 두 음이 겹쳐 몽글몽글하게 번짐)
  - 낮은 근음 + 드문드문 울리는 일렉트릭 피아노(메아리 한 번) + 아주 옅은 LP 잡음(지직거림) + 긴 울림
  - 코드: [ambient] progression (기본 Imaj7–vi7–IVmaj7–iv6), 한 코드에 chord_s 초. 조성은 지금 곡 분위기의 조성.
  - 끝의 울림을 처음에 감아 넣어, 브라우저가 끊김 없이 되풀이해 틀 수 있게 만든다.
  - 같은 설정이면 언제나 같은 소리 (씨앗 고정). 서버를 켤 때 한 번 만들어 메모리에 둔다.
브라우저(app.js)가 화면에 따라 켜고 끈다: 자기 노래 듣기·악보판 루프가 흐를 때·마이크로 녹음할 때는 조용히.
"""
from __future__ import annotations

import io
import math

import numpy as np

from som import instruments
from som.music import KEYS, parse_chord

DEFAULTS = {"progression": ["Imaj7", "vi7", "IVmaj7", "iv6"], "chord_s": 8.0, "cycles": 2, "sample_rate": 44100}


def _voicing(chord, lo: int = 55, hi: int = 74, center: int = 64) -> list:
    """코드의 색 음(근음 빼고 3·5·7·9음)을 가운데 음역에 펼친다. 서로 반음(단2도·단9도)으로 붙는 자리는 피한다."""
    picked = []
    for pc in list(chord.tones[1:]) + list(chord.tensions):
        options = sorted((m for m in range(lo, hi + 1) if m % 12 == pc), key=lambda m: abs(m - center))
        for m in options:
            if all(abs(m - p) not in (1, 13) for p in picked) and m not in picked:
                picked.append(m)
                break
    return sorted(picked)


def _hz(midi: float) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12)


def _pad(midi: int, n: int, sr: int, attack: float, hold: float, release: float, rng) -> np.ndarray:
    t = np.arange(n) / sr
    x = np.zeros(n)
    for cents in (-6.0, 6.0):                      # 살짝 어긋난 두 음 → 천천히 일렁임
        f = _hz(midi + cents / 100)
        ph = rng.uniform(0, 2 * np.pi)
        x += (np.sin(2 * np.pi * f * t + ph) + 0.22 * np.sin(4 * np.pi * f * t + ph)
              + 0.06 * np.sin(6 * np.pi * f * t + ph))
    env = np.clip(t / attack, 0, 1) ** 2
    env *= np.where(t < hold, 1.0, np.clip(1 - (t - hold) / release, 0, 1) ** 2)
    env *= 1 + 0.15 * np.sin(2 * np.pi * rng.uniform(0.07, 0.15) * t + rng.uniform(0, 6.28))   # 숨 쉬듯 커졌다 작아짐
    return x * env


def _crackle(n: int, sr: int, rng) -> np.ndarray:
    """오래된 LP 의 지직거림: 드문드문 작은 튐 + 아주 옅은 쉬 소리."""
    x = np.zeros(n)
    pops = rng.integers(0, n, size=int(n / sr * 5))
    x[pops] = rng.uniform(-1, 1, len(pops)) * rng.uniform(0.2, 1.0, len(pops)) ** 3
    x = np.convolve(x, np.hanning(9), mode="same")
    hiss = np.convolve(rng.standard_normal(n), np.ones(24) / 24, mode="same")
    return x + 0.08 * hiss


def _reverb(x: np.ndarray, sr: int, tail_s: float, wet: float, rng) -> np.ndarray:
    m = int(tail_s * sr)
    t = np.arange(m) / sr
    ir = rng.standard_normal(m) * np.exp(-t * 6.9 / tail_s)
    ir = np.convolve(ir, np.ones(10) / 10, mode="same")   # 높은 소리부터 사라지는 부드러운 방
    ir /= np.sqrt(np.sum(ir ** 2))
    size = 1 << int(np.ceil(np.log2(len(x) + m)))
    y = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[:len(x)]
    y *= np.max(np.abs(x)) / (np.max(np.abs(y)) or 1.0)
    return (1 - wet) * x + wet * y


def render_ambient(cfg: dict) -> np.ndarray:
    """한 바퀴 (len(progression) × chord_s × cycles 초), 끝이 처음으로 이어지는 소리 (float32, -1~1)."""
    a = {**DEFAULTS, **cfg.get("ambient", {})}
    sr = int(a["sample_rate"])
    key_pc = KEYS.get(cfg.get("scale", {}).get("key", "C"), 0)
    chords = [parse_chord(name, key_pc) for name in a["progression"]]
    chord_s = float(a["chord_s"])
    span = len(chords) * chord_s * int(a["cycles"])
    tail = 7.0
    n = int((span + tail) * sr)
    rng = np.random.default_rng(20261019)
    out = np.zeros(n)

    melody = 72
    for k in range(int(a["cycles"]) * len(chords)):
        chord = chords[k % len(chords)]
        t0 = k * chord_s
        s0 = int(t0 * sr)
        # 패드: 앞 코드가 사라지는 동안 다음 코드가 차오른다
        ring = int((chord_s + 3.0) * sr)
        voices = _voicing(chord)
        for m in voices:
            seg = _pad(m, ring, sr, attack=2.2, hold=chord_s - 0.6, release=3.0, rng=rng)
            out[s0:s0 + ring] += 0.32 / math.sqrt(len(voices)) * seg[:max(0, n - s0)]
        root = 36 + (chord.tones[0] - 36) % 12      # C2~B2
        bass = _pad(root + (12 if root < 40 else 0), ring, sr, attack=1.5, hold=chord_s - 0.6, release=3.0, rng=rng)
        out[s0:s0 + ring] += 0.22 * bass[:max(0, n - s0)]

        # 일렉트릭 피아노: 코드마다 두세 음, 느린 박(1.33초) 위에 드문드문. 바로 앞 음에서 가까운 색 음으로
        color = sorted(chord.color)
        beats = sorted(rng.choice(np.arange(6), size=int(rng.integers(2, 4)), replace=False))
        for b in beats:
            options = [m for m in range(67, 84) if m % 12 in color and m != melody]
            melody = min(options, key=lambda m: (abs(m - melody) + rng.uniform(0, 3)))
            at = t0 + 0.4 + b * 1.33 + rng.uniform(-0.05, 0.05)
            dur = rng.uniform(1.2, 2.2)
            ln = int((dur + 1.5) * sr)
            note = instruments.note_audio("epiano", melody, "", dur, 0.01, ln, sr, rng)
            for delay, g in ((0.0, 0.16), (0.75, 0.05)):   # 메아리 한 번
                i = int((at + delay) * sr)
                if i < n:
                    out[i:i + ln] += g * rng.uniform(0.7, 1.0) * note[:n - i]

    out = _reverb(out, sr, tail_s=4.0, wet=0.45, rng=rng)
    out += 0.004 * _crackle(n, sr, rng)

    # 끝에서 넘치는 울림을 처음에 감아 넣어 이음매를 없앤다
    loop_n = int(span * sr)
    out[:n - loop_n] += out[loop_n:]
    out = out[:loop_n]
    out *= 10 ** (-9 / 20) / (np.max(np.abs(out)) or 1.0)   # 최대 -9 dBFS (브라우저에서 [ambient] volume 으로 더 줄임)
    return out.astype(np.float32)


def wav_bytes(cfg: dict) -> bytes:
    import soundfile as sf

    buf = io.BytesIO()
    sf.write(buf, render_ambient(cfg), int({**DEFAULTS, **cfg.get("ambient", {})}["sample_rate"]),
             format="WAV", subtype="PCM_16")
    return buf.getvalue()
