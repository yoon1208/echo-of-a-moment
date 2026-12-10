"""녹음 한 개에서 측정할 수 있는 소리 특징만 뽑는다. 감정은 판별하지 않는다.

뽑는 값
  - 음높이(F0) 변화: 화자 자신의 중앙값 대비 반음 단위 폭 (p90 − p10). 목소리가 높은지 낮은지가 아니라 '얼마나 오르내리는지'.
  - 말 속도: 음절 수 ÷ 말한 구간 길이 (음절/초)
  - 음절 길이: 음절 구간 길이의 평균 (초)
  - 상대 강세: 음절별 최대 음량 − 문장 중앙값 (dB). 요약값은 그 폭 (p90 − p10)
  - 음색 밝기: 말소리 구간의 스펙트럼 중심 (Hz)

음절 분리는 음량 곡선의 봉우리(모음)를 세는 방식이다 (docs/00_design.md 5절).
한국어 연음·빠른 발화에서는 개수가 틀릴 수 있다. 문장 입력으로 보정하는 기능은 아직 없다.
음높이 추적은 Praat(parselmouth)를 쓴다.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Optional

import numpy as np

HOP_S = 0.01            # 분석 간격 10ms
WIN_S = 0.03            # 음량 창 30ms
SMOOTH_FRAMES = 5       # 음량 곡선을 50ms 로 부드럽게
MIN_DIP_DB = 2.0        # 두 봉우리 사이가 이만큼 꺼져야 다른 음절로 본다
PEAK_BELOW_MAX_DB = 25.0  # 가장 큰 소리보다 이만큼 이상 작은 봉우리는 음절로 세지 않는다
PITCH_FLOOR_HZ = 75.0
PITCH_CEILING_HZ = 600.0
CENTROID_MAX_HZ = 8000.0
_EPS = 1e-10


class AnalysisError(Exception):
    pass


@dataclass
class Syllable:
    start_s: float
    end_s: float
    peak_db: float                  # 이 음절의 최대 음량 (dBFS)
    stress_db: float                # 문장 중앙값 대비 (dB)
    pitch_st: Optional[float]       # 화자 중앙 음높이 대비 반음 (음높이를 못 찾으면 None)

    @property
    def duration_s(self) -> float:
        return self.end_s - self.start_s


@dataclass
class VoiceFeatures:
    duration_s: float
    speech_span_s: float            # 첫 음절 시작 ~ 마지막 음절 끝
    syllable_count: int
    speech_rate: float              # 음절/초
    syllable_mean_s: float
    stress_range_db: float
    centroid_hz: float
    f0_median_hz: Optional[float]   # 화자 평균 음높이 (나중에 음역대 결정에 씀)
    f0_range_st: Optional[float]    # 음높이 변화 폭 (반음)
    voiced_ratio: float             # 말소리 구간 중 음높이를 찾은 비율
    syllables: list = field(default_factory=list)

    def to_dict(self) -> dict:
        d = asdict(self)
        d["syllables"] = [{**asdict(s), "duration_s": s.duration_s} for s in self.syllables]
        return d


def _frame_levels(audio: np.ndarray, sr: int) -> np.ndarray:
    hop, win = int(sr * HOP_S), int(sr * WIN_S)
    n = max(0, 1 + (len(audio) - win) // hop)
    if n == 0:
        return np.zeros(0)
    idx = np.arange(win)[None, :] + hop * np.arange(n)[:, None]
    frames = audio[idx].astype(np.float64)
    rms = np.sqrt(np.mean(frames ** 2, axis=1))
    return 20 * np.log10(np.maximum(rms, _EPS))


def _smooth(x: np.ndarray, k: int) -> np.ndarray:
    if len(x) < k:
        return x.copy()
    pad = k // 2
    xp = np.pad(x, pad, mode="edge")
    return np.convolve(xp, np.ones(k) / k, mode="valid")


def _pitch_track_numpy(audio: np.ndarray, sr: int, n_frames: int) -> np.ndarray:
    """Praat 이 없는 곳(브라우저판, Pyodide)용 F0 — Praat to_pitch_ac 와 같은 방식(창 보정 자기상관)을 numpy 로.
    16 kHz 로 낮춰 프레임마다 정규화 자기상관의 가장 높은 봉우리를 찾는다. 유성음이 아니면 0."""
    target = 16000
    if sr != target:   # 주파수 영역에서 잘라 내려 표본화 (8 kHz 위는 버림 → 겹침 없음)
        n_out = int(round(len(audio) * target / sr))
        spec = np.fft.rfft(audio)
        audio = np.fft.irfft(spec[: n_out // 2 + 1], n_out) * (n_out / len(audio))
        sr = target
    audio = audio.astype(np.float64)
    win = int(round(3.0 / PITCH_FLOOR_HZ * sr))          # 가장 낮은 음 주기의 3배 (Praat 과 같음)
    hop = int(round(HOP_S * sr))
    centers = (np.arange(n_frames) * HOP_S + WIN_S / 2) * sr
    starts = np.clip((centers - win / 2).astype(int), 0, max(0, len(audio) - win))
    if len(audio) < win:
        return np.zeros(n_frames)
    frames = audio[starts[:, None] + np.arange(win)[None, :]]
    frames = frames - frames.mean(axis=1, keepdims=True)
    w = np.hanning(win)
    n_fft = 1 << int(np.ceil(np.log2(2 * win)))
    ac = np.fft.irfft(np.abs(np.fft.rfft(frames * w, n_fft)) ** 2, n_fft)[:, :win]
    wac = np.fft.irfft(np.abs(np.fft.rfft(w, n_fft)) ** 2, n_fft)[:win]
    r0 = ac[:, :1]
    with np.errstate(divide="ignore", invalid="ignore"):
        r = np.where(r0 > 0, ac / r0, 0.0) / np.maximum(wac / wac[0], 1e-6)
    lo, hi = int(sr / PITCH_CEILING_HZ), min(win - 2, int(sr / PITCH_FLOOR_HZ))
    seg = r[:, lo:hi]
    k = np.argmax(seg, axis=1) + lo
    peak = r[np.arange(len(r)), k]
    # 봉우리 위치를 포물선으로 다듬기
    a, b, c = r[np.arange(len(r)), k - 1], peak, r[np.arange(len(r)), np.minimum(k + 1, win - 1)]
    denom = a - 2 * b + c
    shift = np.where(np.abs(denom) > 1e-12, 0.5 * (a - c) / denom, 0.0)
    f0 = sr / (k + np.clip(shift, -0.5, 0.5))
    loud = np.sqrt(r0[:, 0] / win)
    voiced = (peak >= 0.45) & (loud >= 0.03 * (np.max(np.abs(audio)) or 1.0))   # Praat: 유성 0.45, 무음 0.03
    f0 = np.where(voiced, f0, 0.0)
    # 한 프레임만 튀는 옥타브 실수 정리: 앞뒤가 유성이고 그 평균의 2배/절반 근처면 맞춘다
    for i in range(1, len(f0) - 1):
        if f0[i] > 0 and f0[i - 1] > 0 and f0[i + 1] > 0:
            ref = (f0[i - 1] + f0[i + 1]) / 2
            for m in (2.0, 0.5):
                if abs(f0[i] / ref - m) < 0.15:
                    f0[i] = f0[i] / m
    return f0


def _pitch_track(audio: np.ndarray, sr: int, n_frames: int) -> np.ndarray:
    """프레임별 F0 (Hz). 음높이가 없는 프레임은 0."""
    try:
        import parselmouth
    except ImportError:   # 브라우저판 (Pyodide) — 전시 서버는 Praat 그대로
        return _pitch_track_numpy(audio, sr, n_frames)

    snd = parselmouth.Sound(audio.astype(np.float64), sampling_frequency=sr)
    pitch = snd.to_pitch_ac(time_step=HOP_S, pitch_floor=PITCH_FLOOR_HZ, pitch_ceiling=PITCH_CEILING_HZ)
    f0 = pitch.selected_array["frequency"]
    times = pitch.xs()
    # 우리 프레임 중심 시각에 가장 가까운 Praat 값
    centers = np.arange(n_frames) * HOP_S + WIN_S / 2
    if len(times) == 0:
        return np.zeros(n_frames)
    j = np.clip(np.searchsorted(times, centers), 0, len(times) - 1)
    j_prev = np.clip(j - 1, 0, len(times) - 1)
    closer_prev = np.abs(times[j_prev] - centers) < np.abs(times[j] - centers)
    j = np.where(closer_prev, j_prev, j)
    return np.asarray(f0)[j]


def _centroid_hz(audio: np.ndarray, sr: int, frame_mask: np.ndarray) -> float:
    """말소리 구간의 스펙트럼 중심 (진폭 가중).

    말하지 않는 구간에서 잰 배경 잡음 스펙트럼을 빼고 계산한다.
    그래야 넓게 퍼진 잡음(환풍기, 마이크 잡음)이 밝기를 끌어올리지 않는다.
    """
    hop, n_fft = int(sr * HOP_S), 2048
    window = np.hanning(n_fft)
    freqs = np.fft.rfftfreq(n_fft, 1 / sr)
    band = freqs <= CENTROID_MAX_HZ

    def spectrum(i):
        seg = audio[i * hop:i * hop + n_fft]
        if len(seg) < n_fft:
            seg = np.pad(seg, (0, n_fft - len(seg)))
        return np.abs(np.fft.rfft(seg * window))[band]

    quiet = np.flatnonzero(~frame_mask)
    noise = np.mean([spectrum(i) for i in quiet[:: max(1, len(quiet) // 50)]], axis=0) if len(quiet) else 0.0

    vals, weights = [], []
    for i in np.flatnonzero(frame_mask):
        mag = np.maximum(spectrum(i) - noise, 0.0)
        total = mag.sum()
        if total > _EPS:
            vals.append(float((freqs[band] * mag).sum() / total))
            weights.append(float(total))
    if not vals:
        return 0.0
    return float(np.average(vals, weights=weights))


def _dip(db: np.ndarray, a: int, b: int) -> float:
    return float(min(db[a], db[b]) - db[a:b + 1].min())


def _find_nuclei(db: np.ndarray, threshold: float, target: Optional[int] = None) -> list:
    """음량 곡선에서 음절 핵(봉우리) 프레임 번호.

    target(문장에서 센 음절 수)이 있으면 골이 얕은 봉우리부터 합쳐 target 개 이하로 맞춘다.
    """
    if len(db) < 3:
        return []
    is_peak = (db[1:-1] >= db[:-2]) & (db[1:-1] > db[2:])
    cand = [i + 1 for i in np.flatnonzero(is_peak)
            if db[i + 1] >= threshold and db[i + 1] >= db.max() - PEAK_BELOW_MAX_DB]
    if target:
        kept = list(cand)
        while len(kept) > target:
            dips = [_dip(db, a, b) for a, b in zip(kept[:-1], kept[1:])]
            j = int(np.argmin(dips))
            # 골이 가장 얕은 두 봉우리 중 낮은 쪽을 버린다
            kept.pop(j if db[kept[j]] < db[kept[j + 1]] else j + 1)
        return kept
    kept: list = []
    for p in cand:
        if kept:
            k = kept[-1]
            dip = min(db[k], db[p]) - db[k:p + 1].min()
            if dip < MIN_DIP_DB:
                if db[p] > db[k]:
                    kept[-1] = p
                continue
        kept.append(p)
    return kept


def _split_longest(segs: list, db: np.ndarray, target: int) -> list:
    """음절 구간이 target 보다 적으면 가장 긴 구간을 반으로 나눈다 (이어 말해서 골이 안 보이는 경우)."""
    segs = list(segs)
    while len(segs) < target:
        j = max(range(len(segs)), key=lambda k: segs[k][1] - segs[k][0])
        s, e, _ = segs[j]
        if e - s < 6:  # 60ms 보다 짧으면 더 나누지 않음
            break
        m = (s + e) // 2
        left = (s, m, s + int(np.argmax(db[s:m + 1])))
        right = (m + 1, e, m + 1 + int(np.argmax(db[m + 1:e + 1])))
        segs[j:j + 1] = [left, right]
    return segs


def analyze(audio: np.ndarray, sr: int, threshold_dbfs: Optional[float] = None,
            expected_syllables: Optional[int] = None) -> VoiceFeatures:
    """모노 float 신호 → VoiceFeatures.

    threshold_dbfs: 녹음기가 정한 말 판정 임계값 (없으면 직접 추정)
    expected_syllables: 인식된 문장의 한글 글자 수. 있으면 음절 개수를 여기에 맞춘다.
    """
    audio = np.asarray(audio, dtype=np.float64)
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    raw_db = _frame_levels(audio, sr)
    if len(raw_db) == 0:
        raise AnalysisError("녹음이 너무 짧아 분석할 수 없습니다.")
    db = _smooth(raw_db, SMOOTH_FRAMES)
    if threshold_dbfs is None or not np.isfinite(threshold_dbfs):
        threshold_dbfs = max(float(np.percentile(raw_db, 10)) + 10.0, -50.0)

    speech = db >= threshold_dbfs
    target = expected_syllables if expected_syllables and expected_syllables > 0 else None
    nuclei = _find_nuclei(db, threshold_dbfs, target)
    if not nuclei:
        raise AnalysisError("말소리 구간(음절)을 찾지 못했습니다.")

    f0 = _pitch_track(audio, sr, len(db))
    voiced = (f0 > 0) & speech
    f0_median = float(np.median(f0[voiced])) if voiced.any() else None

    # 음절 경계: 이웃 봉우리 사이 가장 낮은 곳, 단 임계값 아래(쉼)는 음절에 넣지 않는다
    bounds = [int(np.argmin(db[a:b + 1])) + a for a, b in zip(nuclei[:-1], nuclei[1:])]
    segs = []
    for n, p in enumerate(nuclei):
        lo = bounds[n - 1] + 1 if n > 0 else 0
        hi = bounds[n] if n < len(bounds) else len(db) - 1
        s = p
        while s > lo and speech[s - 1]:
            s -= 1
        e = p
        while e < hi and speech[e + 1]:
            e += 1
        segs.append((s, e, p))
    if target:
        segs = _split_longest(segs, db, target)

    syllables = []
    for s, e, p in segs:
        seg_voiced = voiced[s:e + 1]
        pitch_st = None
        if f0_median and seg_voiced.any():
            pitch_st = float(12 * np.log2(np.median(f0[s:e + 1][seg_voiced]) / f0_median))
        syllables.append(Syllable(start_s=float(s * HOP_S), end_s=float((e + 1) * HOP_S),
                                  peak_db=float(db[p]), stress_db=0.0, pitch_st=pitch_st))

    peaks = np.array([s.peak_db for s in syllables])
    med = float(np.median(peaks))
    for s in syllables:
        s.stress_db = s.peak_db - med
    stress_range = float(np.percentile(peaks, 90) - np.percentile(peaks, 10)) if len(peaks) > 1 else 0.0

    f0_range = None
    if f0_median and voiced.sum() >= 5:
        st = 12 * np.log2(f0[voiced] / f0_median)
        f0_range = float(np.percentile(st, 90) - np.percentile(st, 10))

    span = syllables[-1].end_s - syllables[0].start_s
    return VoiceFeatures(
        duration_s=len(audio) / sr,
        speech_span_s=span,
        syllable_count=len(syllables),
        speech_rate=len(syllables) / span if span > 0 else 0.0,
        syllable_mean_s=float(np.mean([s.duration_s for s in syllables])),
        stress_range_db=stress_range,
        centroid_hz=_centroid_hz(audio, sr, speech),
        f0_median_hz=f0_median,
        f0_range_st=f0_range,
        voiced_ratio=float(voiced.sum() / max(1, speech.sum())),
        syllables=syllables,
    )


def analyze_file(path, threshold_dbfs: Optional[float] = None) -> VoiceFeatures:
    import soundfile as sf

    audio, sr = sf.read(str(path), dtype="float32")
    return analyze(audio, sr, threshold_dbfs)
