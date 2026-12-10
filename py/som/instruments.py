"""악기: 목소리를 듣고 어울리는 악기를 고르고(choose), 음 하나를 그 악기 소리로 만든다(note_audio).

고르기 [임시, settings.toml [[instruments]]]
  악기마다 어울리는 목소리 모습(목소리 높이·들뜸·밝음(정서)·음색 밝기·말의 힘)을 0~1 로 적어 두고,
  참여자의 값과 가장 가까운 악기를 고른다. 판 위에 같은 악기가 이미 많으면 조금 덜 고른다 (15명 합주의 다양성).
소리
  샘플 파일 없이 numpy 로 합성한다 (인터넷·추가 설치 불필요).
  - 통기타·베이스·하프: 뜯는 현 (Karplus–Strong)
  - 바이올린·첼로: 활로 켜는 현 (톱니파 배음 + 비브라토 + 천천히 차오르는 어택)
  - 피아노: 펠트 피아노 — 두 현이 조금 어긋나 일렁이고, 높은 배음은 금방 사그라들며, 페달처럼 길게 남음
  - 일렉트릭 피아노(로즈): FM 합성 — 치는 순간 밝은 '띵', 곧 둥글고 따뜻한 소리 + 느린 트레몰로
  - 플루트: 사인파 위주 + 숨소리 + 비브라토 / 마림바: 나무 막대 배음(1 : 3.9 : 9.2), 짧게 울림
  - 드럼: 킥(내려가는 사인), 스네어(잡음 + 몸통 음), 하이햇(고음 잡음)
"""
from __future__ import annotations

import math
from typing import Optional

import numpy as np

# 합성 방식별 놓는 소리(release) 길이
RELEASE_S = {"piano": 0.9, "epiano": 0.45, "guitar": 0.25, "bass": 0.2, "harp": 0.6, "violin": 0.25, "cello": 0.3,
             "flute": 0.18, "marimba": 0.3, "drums": 0.0}
LOW_PITCHED = {"bass", "cello"}


def particle(label: str) -> str:
    """'바이올린' → '바이올린으로', '피아노' → '피아노로' (받침 없거나 ㄹ 받침이면 '로')."""
    last = label[-1]
    if "가" <= last <= "힣":
        jong = (ord(last) - 0xAC00) % 28
        return label + ("로" if jong in (0, 8) else "으로")
    return label + "로"


def choose(cfg_list: list, voice_pos: float, arousal: float, valence: float, brightness: float,
           punch: float, ensemble: Optional[dict] = None, diversity: float = 0.08):
    """가장 어울리는 악기 설정(dict)과 상위 후보 [(이름, 거리)]."""
    me = np.array([voice_pos, arousal, (valence + 1) / 2, brightness, punch])
    scored = []
    for inst in cfg_list:
        target = np.array([inst["voice"], inst["arousal"], (inst["valence"] + 1) / 2,
                           inst["brightness"], inst["punch"]], dtype=float)
        d = float(np.linalg.norm(target - me)) + diversity * (ensemble or {}).get(inst["name"], 0)
        scored.append((d, inst))
    scored.sort(key=lambda s: s[0])
    return scored[0][1], [(i["name"], round(d, 3)) for d, i in scored[:3]]


# ---------------------------------------------------------------- 합성

def _pluck(freq: float, n: int, sr: int, decay_s: float, bright: float, rng) -> np.ndarray:
    """Karplus–Strong: 잡음 한 주기를 되먹임하며 걸러 현이 뜯기는 소리. decay_s 는 60dB 줄어드는 시간.
    주기를 정수 샘플로 자르면 높은 음이 최대 20센트 넘게 높아지므로, 주기가 딱 정수가 되는 빠르기로 만든 뒤
    sr 로 다시 맞춘다 (15명의 화음이 어긋나지 않게)."""
    N = max(2, int(sr / freq - 0.5))
    vsr = (N + 0.5) * freq                       # 평균 필터가 반 샘플 늦추므로 실제 주기는 N + 0.5
    m = int(n * vsr / sr) + 2
    burst = rng.uniform(-1, 1, N)
    k = max(1, int(round((1 - bright) * 6)))     # 어두운 소리 = 처음 잡음을 미리 부드럽게
    if k > 1:
        burst = np.convolve(burst, np.ones(k) / k, mode="same")
    burst -= burst.mean()
    g = 10 ** (-3 * N / (decay_s * vsr))         # 한 주기마다 줄어드는 비율
    y = np.zeros(m + N + 1)
    y[1:N + 1] = burst
    for i in range(N + 1, m + 1, N):
        j = min(i + N, m + 1)
        y[i:j] = g * 0.5 * (y[i - N:j - N] + y[i - N - 1:j - N - 1])
    y = y[1:m + 1]
    return np.interp(np.arange(n) * (vsr / sr), np.arange(m), y)


def _bowed(freq: float, n: int, sr: int, dur: float, attack: float, partials: int, vib_hz: float,
           rng) -> np.ndarray:
    t = np.arange(n) / sr
    vib = 1 + 0.004 * np.sin(2 * np.pi * vib_hz * t) * np.clip((t - 0.18) / 0.3, 0, 1)  # 비브라토는 조금 늦게
    phase = 2 * np.pi * np.cumsum(freq * vib) / sr
    x = np.zeros(n)
    for k in range(1, partials + 1):
        if freq * k > sr / 2.2:
            break
        body = 1.0 + 0.5 * math.exp(-((freq * k - 2400) / 900) ** 2)   # 몸통 공명 (2026-12-10 덜 쨍하게)
        x += body / k ** 1.35 * np.sin(k * phase)
    x += 0.02 * rng.standard_normal(n)           # 활 마찰
    env = np.clip(t / max(attack, 0.01), 0, 1) ** 1.5
    off = t > dur
    env[off] *= np.exp(-(t[off] - dur) / (RELEASE_S["violin"] / 3))
    return x * env


def _piano(freq: float, n: int, sr: int, dur: float, rng) -> np.ndarray:
    """펠트 피아노 (2026-12-10): 해머에 천을 덧댄 듯 둥글고 가까운 소리.
    한 음에 현 두 가닥이 아주 조금 어긋나 천천히 일렁이고(사람이 조율한 피아노처럼), 높은 배음은 금방 사그라든다.
    해머 대신 '톡' 하는 부드러운 펠트 소리와 건반이 눌리는 작은 나무 소리, 페달을 밟은 듯 길게 남는 울림."""
    t = np.arange(n) / sr
    tau0 = 2.4 * (220.0 / freq) ** 0.5           # 낮은 음일수록 오래 울림
    soft = min(1.0, (330.0 / freq) ** 0.35)      # 높은 음은 더 여리고 둥글게
    x = np.zeros(n)
    beat = rng.uniform(0.6, 1.6)                 # 두 현의 어긋남 (센트) — 음마다 조금씩 다르게
    for k in range(1, 8):
        fk = k * freq * math.sqrt(1 + 0.0003 * k * k)
        if fk > sr / 2.4:
            break
        amp = (1 / k ** 1.9) * (1.0 if k == 1 else soft)
        env = np.exp(-t / (tau0 / k ** 0.9))
        ph = rng.uniform(0, 6.28)
        d = 2 ** (beat / 1200)
        x += amp * env * 0.5 * (np.sin(2 * np.pi * fk * t + ph) + np.sin(2 * np.pi * fk * d * t + ph + 0.4))
    m = min(n, int(0.03 * sr))                   # 펠트가 닿는 '톡' (낮게 걸러진 잡음)
    felt = np.convolve(rng.standard_normal(m), np.ones(24) / 24, mode="same") * 0.5
    x[:m] += felt * np.exp(-np.arange(m) / (0.006 * sr))
    k_n = min(n, int(0.012 * sr))                # 건반 바닥에 닿는 작은 나무 소리
    x[:k_n] += 0.03 * np.sin(2 * np.pi * 180 * t[:k_n]) * np.exp(-t[:k_n] / 0.004)
    a = max(1, int(0.006 * sr))
    x[:a] *= np.linspace(0, 1, a)
    off = t > dur
    x[off] *= np.exp(-(t[off] - dur) / (RELEASE_S["piano"] / 3))   # 페달을 반쯤 밟은 듯 천천히 놓음
    return x


def _epiano(freq: float, n: int, sr: int, dur: float, rng) -> np.ndarray:
    t = np.arange(n) / sr
    tau = 1.8 * (220.0 / freq) ** 0.4
    index = 0.2 + 0.9 * np.exp(-t / 0.15) * min(1.0, (440.0 / freq) ** 0.5)   # 높은 음은 덜 쨍하게 (2026-12-10 더 둥글게)
    ph = rng.uniform(0, 6.28)
    x = np.sin(2 * np.pi * freq * t + ph + index * np.sin(2 * np.pi * freq * t))
    x += 0.07 * np.exp(-t / 0.04) * np.sin(2 * np.pi * 7.0 * freq * t) if freq * 7 < sr / 2.2 else 0.0  # 금속 막대(tine)
    x *= np.exp(-t / tau) * (1 + 0.12 * np.sin(2 * np.pi * 4.5 * t))
    a = max(1, int(0.003 * sr))
    x[:a] *= np.linspace(0, 1, a)
    off = t > dur
    x[off] *= np.exp(-(t[off] - dur) / (RELEASE_S["epiano"] / 3))
    return x


def _flute(freq: float, n: int, sr: int, dur: float, attack: float, rng) -> np.ndarray:
    t = np.arange(n) / sr
    vib = 1 + 0.003 * np.sin(2 * np.pi * 5.0 * t) * np.clip((t - 0.2) / 0.3, 0, 1)
    phase = 2 * np.pi * np.cumsum(freq * vib) / sr
    x = np.sin(phase) + 0.18 * np.sin(2 * phase) + 0.05 * np.sin(3 * phase)
    breath = rng.standard_normal(n)
    breath = np.convolve(breath, np.ones(8) / 8, mode="same") * 0.12
    env = np.clip(t / max(attack, 0.04), 0, 1)
    off = t > dur
    env[off] *= np.exp(-(t[off] - dur) / (RELEASE_S["flute"] / 3))
    return (x + breath) * env


def _marimba(freq: float, n: int, sr: int, rng) -> np.ndarray:
    t = np.arange(n) / sr
    tau = 0.5 * (440.0 / freq) ** 0.4
    x = (np.exp(-t / tau) * np.sin(2 * np.pi * freq * t)
         + 0.25 * np.exp(-t / (tau / 4)) * np.sin(2 * np.pi * 3.9 * freq * t)
         + 0.08 * np.exp(-t / (tau / 10)) * np.sin(2 * np.pi * 9.2 * freq * t))
    a = max(1, int(0.002 * sr))
    x[:a] *= np.linspace(0, 1, a)
    return x


def _drum(piece: str, n: int, sr: int, rng) -> np.ndarray:
    t = np.arange(n) / sr
    if piece == "kick":
        f = 45 + 75 * np.exp(-t / 0.04)
        x = np.sin(2 * np.pi * np.cumsum(f) / sr) * np.exp(-t / 0.22)
        x[:int(0.003 * sr)] += rng.standard_normal(int(0.003 * sr)) * 0.3   # 비터가 닿는 소리
        return x
    noise = rng.standard_normal(n)
    if piece == "snare":
        bright = np.diff(noise, prepend=0.0)
        return 0.7 * bright * np.exp(-t / 0.12) + 0.5 * np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.08)
    hat = np.diff(np.diff(noise, prepend=0.0), prepend=0.0)   # 높은 소리만 남김
    return 0.35 * hat * np.exp(-t / 0.035)


def note_audio(inst: str, midi: int, piece: str, dur: float, attack: float, n: int, sr: int, rng,
               cents: float = 0.0) -> np.ndarray:
    """음 하나. inst 는 악기 이름, piece 는 드럼일 때 kick/snare/hat. cents: 사람 손처럼 아주 조금 어긋난 음높이."""
    freq = 440.0 * 2 ** ((midi - 69 + cents / 100) / 12)
    if inst == "drums":
        return _drum(piece, n, sr, rng)
    if inst == "guitar":
        x = _pluck(freq, n, sr, decay_s=2.4 * (196.0 / freq) ** 0.3, bright=0.75, rng=rng)
    elif inst == "bass":
        x = _pluck(freq, n, sr, decay_s=2.0, bright=0.35, rng=rng)
        t = np.arange(n) / sr
        x = x + 0.5 * np.sin(2 * np.pi * freq * t) * np.exp(-t / 1.2)   # 몸통의 낮은 울림
    elif inst == "harp":
        x = _pluck(freq, n, sr, decay_s=3.2, bright=0.6, rng=rng)
        a = max(1, int(0.008 * sr))
        x[:a] *= np.linspace(0, 1, a)
    elif inst == "violin":
        x = _bowed(freq, n, sr, dur, attack=0.06 + 2 * attack, partials=14, vib_hz=5.6, rng=rng)
    elif inst == "cello":
        x = _bowed(freq, n, sr, dur, attack=0.1 + 2 * attack, partials=12, vib_hz=5.0, rng=rng)
    elif inst == "flute":
        x = _flute(freq, n, sr, dur, attack=0.05 + attack, rng=rng)
    elif inst == "marimba":
        x = _marimba(freq, n, sr, rng)
    elif inst == "epiano":
        x = _epiano(freq, n, sr, dur, rng)
    else:  # piano
        x = _piano(freq, n, sr, dur, rng)
    if inst in ("guitar", "bass", "harp"):     # 뜯은 현도 음 길이가 끝나면 손으로 멈춤
        t = np.arange(n) / sr
        off = t > dur
        x[off] *= np.exp(-(t[off] - dur) / (RELEASE_S[inst] / 3))
    return x
