"""문장의 정서 + 목소리 특징 → 새로 지은 6~9초 노래 (가사 없음). 말한 음높이·리듬을 따라 부르지 않는다.

15명이 한 루프에 쌓이도록, 모든 노래는 같은 박자 격자와 코드 진행(music.py, settings.toml [harmony]) 위에서 짓는다.
곡의 분위기(발라드·시티팝 …)는 [harmony] style 이 고른 [styles.<이름>] 이 정한다: 조성·빠르기·코드 진행과 함께
쓸 악기(instruments), 음의 촘촘함(density), 엇박 비중(syncopation), 음을 이어 끄는 정도(legato).

무엇이 무엇을 정하는가 [임시, settings.toml [synth] [emotion]]
  - 길이: 문장 음절 수 (짧은 말 → 6초대, 긴 말 → 9초 가까이). 8분음표 칸 수로 센다.
  - 악기: 목소리 높이·들뜸·밝음·음색 밝기·말의 힘이 가장 잘 맞는 악기 (instruments.py, [[instruments]]).
          판 위에 같은 악기가 많으면 덜 고른다. 악기가 성부(낮은/가운데/높은/드럼)와 음역을 정한다.
  - 음 높이: 그 악기 음역 안에서 목소리 높이 + 들뜸 + 밝음 쪽으로.
             낮은 성부는 음이 적고 길게(받침, 베이스는 강박에 근음), 높은 성부는 촘촘하고 조금 작게(반짝임).
             드럼은 같은 리듬 칸에 킥·스네어·하이햇을 놓는다 (음높이·화성 없음).
  - 음 개수·리듬: 들뜰수록 촘촘하고 엇박이 많다. 차분할수록 정박 위주로 길게.
  - 받침: 선율 아래(낮은 성부는 위)에 같은 악기로 코드의 3음·7음을 여리게 깐다 (듣는 자기 노래에만, 루프에는 선율만).
  - 선율 윤곽: 밝음 → 올라갔다 내려오는 아치, 아련함 → 내려앉는 선율, 담담함 → 잔물결.
             윤곽의 폭은 목소리의 음높이 변화 폭, 뛰는 폭은 들뜸.
  - 화성: 강박 음은 그 순간 코드의 음, 약박은 음계 음. 아련할수록 강박에도 걸림음을 남긴다.
  - 끝맺음: 말끝이 올라갔으면 열린 끝(코드의 5음·9음), 내려갔으면 닫힌 끝(근음).
  - 세기: 말의 세기 → 노래 전체 음량, 강세 차이 → 강박·약박의 셈여림 차. 밝으면 가운데가 부풀고 아련하면 점점 여리게.
compose() 는 선율을 '음계 칸(step) + 코드에 맞추는 방식(fit)'으로 짓고, realize() 가 루프 위 시작 시각의 코드에 맞춰
실제 음으로 바꾼다. 미리 듣기·이메일 노래는 루프 0초 기준, 트레이 위 노래는 놓인 자리 기준(harmony.fit)으로 바꾼다.
"""
from __future__ import annotations

import math
import zlib
from dataclasses import asdict, dataclass, field
from typing import Optional

import numpy as np

from som.analysis import VoiceFeatures
from som import instruments
from som.emotion import Emotion, loudness_level
from som.music import Grid, nearest_with_pc

TIMBRES = ("soft", "bell", "pluck")
ROLES = ("low", "mid", "high")
SUSTAINED = {"violin", "cello", "flute"}   # 소리가 줄지 않고 이어지는 악기 — 받침을 길게 한 번만
OLD_RELEASE_S = {"soft": 0.9, "bell": 1.4, "pluck": 0.6}   # 예전 음색 (version 1 노래)


@dataclass
class Note:
    start_s: float
    dur_s: float
    midi: int
    gain_db: float
    step: int = 0           # 노래 기준음(base_midi)에서 음계 몇 칸 — 선율의 윤곽
    fit: str = "scale"      # 코드에 맞추는 방식: root(근음) / open(5음·9음) / chord(코드 음) / scale(음계 음 그대로)
    len_s: Optional[float] = None   # 지은 그대로의 음 길이 (realize 가 코드 바뀌는 자리에서 dur_s 를 줄여도 남겨 둠)
    voice: int = 0          # 0 = 선율, 1 = 받침 (realize 가 지운다 — 루프에는 선율만 올라간다)


@dataclass
class Song:
    notes: list
    length_s: float
    timbre: str
    attack_s: float
    base_midi: int
    sample_rate: int = 44100
    adjustments: list = field(default_factory=list)  # 화성 보정 기록
    version: int = 1                    # 2 = 정서로 지은 노래 (step/fit 으로 다시 맞출 수 있음)
    peak_dbfs: Optional[float] = None   # 말의 세기로 정한 노래 음량 (없으면 render 의 기본값)
    role: str = "mid"
    mood: dict = field(default_factory=dict)
    instrument: str = ""                # 악기 이름 (예전 노래는 비어 있고 timbre 로 소리 냄)
    register: Optional[list] = None     # 악기 음역 [낮은 음, 높은 음]

    def to_dict(self) -> dict:
        return {**{k: v for k, v in asdict(self).items() if k != "notes"},
                "notes": [asdict(n) for n in self.notes]}

    @classmethod
    def from_dict(cls, d: dict) -> "Song":
        d = dict(d)
        d["notes"] = [Note(**n) for n in d["notes"]]
        return cls(**d)


def _clip01(x: float) -> float:
    return float(min(1.0, max(0.0, x)))


def _ends_rising(f: VoiceFeatures, threshold_st: float) -> bool:
    """말끝(마지막 두 음절)이 문장 평균보다 threshold_st 반음 넘게 높으면 '올라가는 끝'."""
    pts = [s.pitch_st for s in f.syllables if s.pitch_st is not None]
    if len(pts) < 3:
        return False
    return float(np.mean(pts[-2:]) - np.mean(pts)) > threshold_st


def compose(f: VoiceFeatures, levels: dict, brightness: float, emo: Emotion, cfg: dict,
            n_syllables: int = 0, seed_text: str = "", ensemble: Optional[dict] = None) -> Song:
    """levels: 목소리 특징 0~1 (bead.feature_levels). cfg: 설정 전체 ([synth] [harmony] [loop] [scale] [[instruments]]).
    ensemble: 판 위에 이미 있는 악기 이름 → 개수 (같은 악기가 몰리지 않게)."""
    sc = cfg["synth"]
    hc = cfg.get("harmony", {})
    grid = Grid.from_cfg(cfg)
    v = max(-1.0, min(1.0, float(emo.valence)))
    a = _clip01(emo.arousal)
    # 같은 문장·같은 목소리면 같은 노래 (다시 들어도 똑같이)
    seed = zlib.crc32(f"{seed_text}|{f.syllable_count}|{f.f0_median_hz}|{v:.2f}|{a:.2f}".encode("utf-8"))
    rng = np.random.default_rng(seed)

    # 1) 길이: 문장 음절 수 → 8분음표 칸 수 (꼬리 포함 min_s~max_s 안)
    tail, e = float(sc["tail_s"]), grid.eighth_s
    lo_slots = max(2, math.ceil((float(sc["min_s"]) - tail) / e - 1e-9))
    hi_slots = max(lo_slots, math.floor((float(sc["max_s"]) - tail) / e + 1e-9))
    n = n_syllables or f.syllable_count
    slots = int(round(lo_slots + (hi_slots - lo_slots) * _clip01((n - 4) / 16)))

    # 2) 악기: 목소리를 듣고 가장 어울리는 것 → 성부와 음역
    vlo, vhi = (float(x) for x in sc.get("voice_f0_midi", [45, 62]))
    voice_pos = 0.5 if not f.f0_median_hz else _clip01((69 + 12 * math.log2(f.f0_median_hz / 440) - vlo) / (vhi - vlo))
    punch = np.mean([x for x in (levels.get("stress"), levels.get("rate")) if x is not None] or [0.5])
    inst_list = cfg.get("instruments") or [{"name": "piano", "label": "피아노", "role": "mid",
                                            "register": sc.get("register_midi", [48, 84]), "voice": 0.5,
                                            "arousal": 0.5, "valence": 0.0, "brightness": 0.5, "punch": 0.5}]
    allowed = hc.get("instruments")   # 곡 분위기에 어울리는 악기만 (없으면 전부)
    if allowed:
        inst_list = [i for i in inst_list if i["name"] in allowed] or inst_list
    inst, inst_rank = instruments.choose(inst_list, voice_pos, a, v, brightness, float(punch), ensemble,
                                         float(sc.get("instrument_diversity", 0.08)))
    role = inst.get("role", "mid")
    lo, hi = (int(x) for x in inst.get("register", sc.get("register_midi", [48, 84])))
    pos = _clip01(0.55 * voice_pos + 0.35 * a + 0.1 * (v + 1) / 2)   # 그 악기 음역 안에서의 높이
    anchor = grid.snap_to_key(int(round(lo + 6 + pos * max(0, hi - lo - 12))))

    # 3) 리듬: 들뜰수록 촘촘하고 엇박이 많다. 첫 음은 첫 칸, 마지막 음은 끝 가까운 강박에 내려앉는다
    last = slots - 1 if (slots - 1) % 2 == 0 else slots - 2
    density = (0.4 + 0.3 * a) * {"low": 0.6, "mid": 1.0, "high": 1.15, "drums": 1.4}[role]
    density *= float(hc.get("density", 1.0))
    count = int(np.clip(round(slots * density), 4, last + 1))
    rest = np.arange(1, last)
    w = np.where(rest % 2 == 0, 2.2 - 1.2 * a, 1.0 + 2.0 * float(hc.get("syncopation", 0.0)))
    inner = rng.choice(rest, size=count - 2, replace=False, p=w / w.sum()) if count > 2 else []
    onsets = [0] + sorted(int(k) for k in inner) + [last]

    # 4) 선율 윤곽 (음계 칸)
    pitch_level = levels.get("pitch")
    width = 3 + round(3 * (0.4 if pitch_level is None else pitch_level))
    if role == "low":
        width -= 1
    max_leap = 1 + round(2 * a)   # 차분하면 이웃 음으로, 들뜰수록 조금 더 뛴다
    shape = "rise" if v > 0.2 else "fall" if v < -0.2 else "wave"
    steps, prev = [], 0
    for i, k in enumerate(onsets):
        p = k / slots
        c = (width * math.sin(math.pi * p * 0.85) if shape == "rise"
             else width * (0.6 - p) if shape == "fall"
             else width / 2 * math.sin(2 * math.pi * p))
        s = int(round(c + rng.normal(0, 0.5)))
        if i:
            s = int(np.clip(s, prev - max_leap, prev + max_leap))
            if s == prev:  # 같은 음을 되풀이하지 않고 윤곽 쪽으로 한 칸
                s += 1 if c > prev else -1
        steps.append(s)
        prev = s

    # 선율 전체가 음역 안에 들도록 기준음을 음계 칸 단위로 옮긴다 (옥타브로 접혀 튀지 않게)
    while grid.step(anchor, max(steps)) > hi - 2 and grid.step(anchor, min(steps)) > lo + 2:
        anchor = grid.step(anchor, -1)
    while grid.step(anchor, min(steps)) < lo + 2 and grid.step(anchor, max(steps)) < hi - 2:
        anchor = grid.step(anchor, 1)

    # 5) 화성에 맞추는 방식 + 끝맺음
    rising = _ends_rising(f, float(sc.get("rising_end_st", 1.5)))
    tension = 0.35 * max(0.0, -v)
    fits = []
    for i, k in enumerate(onsets):
        if role == "drums":  # 박의 첫 칸 킥, 둘째 박 스네어, 엇박 하이햇
            fits.append("kick" if k % 4 == 0 else "snare" if k % 4 == 2 else "hat")
        elif inst["name"] == "bass" and k % 2 == 0:
            fits.append("root")  # 베이스는 강박마다 코드의 근음으로 받친다
        elif i == len(onsets) - 1:
            fits.append("open" if rising else "root")
        elif k % 2 == 0:
            fits.append("scale" if i and rng.random() < tension else "chord")
        else:
            fits.append("scale")

    # 6) 세기: 강박/약박 차 + 전체 흐름
    stress = levels.get("stress")
    accent = 2.0 + 6.0 * (0.5 if stress is None else stress)
    role_db = {"low": 1.0, "mid": 0.0, "high": -2.0, "drums": 0.0}[role]
    legato = 1.0 if role == "low" else min(1.0, float(hc.get("legato", 0.95)) - float(hc.get("legato_arousal", 0.4)) * a)
    ends = onsets[1:] + [slots]
    span = slots * e
    length = span + tail
    notes = []
    for i, (k, end, s, fit) in enumerate(zip(onsets, ends, steps, fits)):
        p = k / slots
        flow = 3.0 * math.sin(math.pi * p) if v >= 0 else -4.0 * p
        gain = (accent / 2 if k % 2 == 0 else -accent / 2) + flow + role_db
        start = k * e
        dur = (length - start) if i == len(onsets) - 1 else max(0.12, (end - k) * e * legato)
        notes.append(Note(start_s=round(start, 4), dur_s=round(dur, 4), midi=anchor,
                          gain_db=round(gain, 2), step=s, fit=fit, len_s=round(dur, 4)))

    # 7) 어택·음량 (악기마다 크게 들리는 정도가 달라 level_db 로 맞춤)
    attack = 0.045 - 0.04 * a                       # 45ms(차분) ~ 5ms(들뜸)
    plo, phi = (float(x) for x in sc.get("song_peak_dbfs", [-12.0, -6.0]))
    loud = loudness_level([s.peak_db for s in f.syllables], sc)
    peak = min(-1.0, plo + (phi - plo) * loud + float(inst.get("level_db", 0.0)))
    label = inst.get("label", inst["name"])
    song = Song(notes=notes, length_s=round(length, 4), timbre=inst["name"], attack_s=round(attack, 4),
                base_midi=anchor, sample_rate=int(sc.get("sample_rate", 44100)), version=2,
                peak_dbfs=round(peak, 2), role=role, instrument=inst["name"], register=[lo, hi],
                mood={**emo.to_dict(), "shape": shape, "ending": "open" if rising else "closed",
                      "instrument": inst["name"], "instrument_label": label,
                      "instrument_phrase": instruments.particle(label), "instrument_rank": inst_rank})
    realize(song, grid, 0.0, (lo, hi), cfg.get("harmony"))
    _add_accompaniment(song, grid, hc)
    return song


def realize(song: Song, grid: Grid, start_s: float, register, harmony_cfg: Optional[dict] = None) -> Song:
    """step/fit → 실제 음. start_s: 루프 위에서 노래가 시작하는 시각 (그때의 코드에 맞춘다). song 을 고쳐서 돌려준다.

    1차: 윤곽(step)을 음계 음으로, 강박은 코드 음으로. 7화음·조성 밖 코드에서는 약박 음도 그 코드 음계에서
         코드 음과 반음으로 부딪히지 않는 음으로 (예: E7 위에서 솔 → 솔#).
    2차 (화음 다듬기, 적당히):
      - 코드 밖 음은 '짧고(8분음표 이하) 앞뒤로 한두 반음씩 이어지는 지나가는 음'일 때만 남기고, 나머지는 가장 가까운 코드 음으로.
      - 낮은 음역(low_root_fifth_below 아래)은 근음·5음만 (낮은 3음·걸림음은 탁하게 뭉친다).
      - 코드가 바뀌는 마디 줄을 넘어 울리는 음은, 다음 코드에도 있는 음이 아니면 마디 줄에서 놓는다
        (마지막 음은 두 코드에 모두 있는 가까운 음으로 옮길 수 있으면 옮긴다).
    """
    if song.version < 2 or song.instrument == "drums":
        return song  # 예전 방식 노래는 음이 이미 정해져 있고, 드럼은 음높이가 없음
    song.notes = [n for n in song.notes if n.voice == 0]   # 받침은 듣는 노래에만 (15명이 쌓이는 루프는 선율만)
    lo, hi = (int(x) for x in (song.register or register))
    prev_midi, prev_step = None, None
    for n in song.notes:
        m = grid.step(song.base_midi, n.step)
        cobj = grid.chord_obj_at(start_s + n.start_s)
        chord = list(cobj.tones)
        pcs = None
        if n.fit == "root":
            pcs = {chord[0]}
        elif n.fit == "open":          # 열린 끝: 5음 또는 9음
            pcs = {chord[2], *cobj.tensions}
        elif n.fit == "chord":
            pcs = set(chord)
        elif cobj.extended and m % 12 not in cobj.available:
            pcs = cobj.available
        # 윤곽이 움직였는데 앞 음과 같은 음이 되면, 움직인 쪽의 다음 음으로
        direction = 0 if prev_step is None or n.step == prev_step else (1 if n.step > prev_step else -1)
        if n.fit == "root" and prev_midi is not None:
            m = nearest_with_pc(prev_midi, pcs)  # 닫힌 끝: 앞 음에서 가장 가까운 근음으로 내려앉음
        elif pcs is not None:
            m = nearest_with_pc(m, pcs, avoid=prev_midi if direction else None, direction=direction)
        elif direction and m == prev_midi:
            m = grid.step(m, direction)
        while m < lo:
            m += 12
        while m > hi:
            m -= 12
        n.midi = int(m)
        prev_midi, prev_step = n.midi, n.step
    _smooth_harmony(song, grid, start_s, lo, hi, harmony_cfg or {})
    return song


def _smooth_harmony(song: Song, grid: Grid, start_s: float, lo: int, hi: int, hcfg: dict) -> None:
    e = grid.eighth_s
    bar_s = grid.beat_s * grid.beats_per_bar
    low_limit = int(hcfg.get("low_root_fifth_below", 52))
    notes = song.notes
    first = [n.midi for n in notes]   # 1차 결과 (다음 음과 이어지는지 볼 때 씀)
    for i, n in enumerate(notes):
        t0 = start_s + n.start_s
        chord = grid.chord_at(t0)
        color = grid.color_at(t0)      # 7화음이면 7음·9음도 화음의 일부
        length = n.len_s if n.len_s is not None else n.dur_s
        m = n.midi
        if m % 12 not in color:
            prev = notes[i - 1].midi if i else None
            nxt = first[i + 1] if i + 1 < len(notes) else None
            passing = (length <= e * 1.05 and nxt is not None and abs(nxt - m) <= 2
                       and (prev is None or abs(m - prev) <= 2))
            if not passing:
                m = nearest_with_pc(m, set(chord))
        if m < low_limit:
            m = nearest_with_pc(m, {chord[0], chord[2]})
        while m < lo:
            m += 12
        while m > hi:
            m -= 12
        # 마디 줄(코드 바뀜)을 넘어 울리는 음
        dur = length
        boundary = (math.floor(t0 / bar_s + 1e-3) + 1) * bar_s
        if t0 + dur > boundary + 1e-6:
            nxt_color = grid.color_at(boundary)
            if m % 12 not in nxt_color:
                common = color & nxt_color
                moved = nearest_with_pc(m, common) if (i == len(notes) - 1 and common) else None
                if moved is not None and abs(moved - m) <= 4 and lo <= moved <= hi:
                    m = moved
                else:
                    dur = max(e * 0.9, boundary - t0)
        n.midi = int(m)
        n.dur_s = round(dur, 4)


def _rubs(a: int, b: int, color: set) -> bool:
    """같은 순간 울리면 거친 두 음인가. 둘 다 화음의 음이면 위 음이 반음 위에서 붙을 때만 (harmony.adjust 와 같은 기준)."""
    upper, lower = max(a, b), min(a, b)
    if a % 12 in color and b % 12 in color:
        return (upper - lower) % 12 == 1
    return (upper - lower) % 12 in (1, 6, 11)


def _add_accompaniment(song: Song, grid: Grid, hc: dict) -> None:
    """마디마다 코드의 3음·7음(없으면 5음·근음)을 선율 곁에 여리게 깐다. 음이 곧 사라지는 악기는 박마다 번갈아 뜯는다.
    선율과 거칠게 부딪히는 음은 고르지 않는다. 드럼은 음높이가 없어 받침도 없다."""
    db = float(hc.get("accompaniment_db", -9.0))
    if song.instrument == "drums" or not song.notes or not hc.get("accompaniment", True):
        return
    melody = song.notes
    bar_s = grid.beat_s * grid.beats_per_bar
    low_limit = int(hc.get("low_root_fifth_below", 52))
    gain = float(np.median([n.gain_db for n in melody])) + db
    above = song.role == "low"
    last_onset = melody[-1].start_s
    added = []
    for bar in range(int(last_onset / bar_s + 1e-3) + 1):
        t0, t1 = bar * bar_s, min((bar + 1) * bar_s, song.length_s)
        cobj = grid.chord_obj_at(t0)
        over = [n for n in melody if n.start_s < t1 and n.start_s + n.dur_s > t0]
        if not over:
            continue
        ref = max(n.midi for n in over) if above else min(n.midi for n in over)
        order = [cobj.tones[1], cobj.tones[-1], cobj.tones[2], cobj.tones[0]]
        picked = []
        for pc in dict.fromkeys(order):
            m = next(ref + d for d in range(3, 15) if (ref + d) % 12 == pc) if above \
                else next(ref - d for d in range(3, 15) if (ref - d) % 12 == pc)
            while m < low_limit and pc not in (cobj.tones[0], cobj.tones[2]):
                m += 12
            if any(_rubs(m, n.midi, cobj.color) for n in over) or any(_rubs(m, o, cobj.color) for o in picked):
                continue
            picked.append(m)
            if len(picked) == 2:
                break
        if not picked:
            continue
        if song.instrument in SUSTAINED:
            starts = [(t0, m) for m in picked]
        else:
            beats = int(round((t1 - t0) / grid.beat_s))
            starts = [(t0 + b * grid.beat_s, picked[b % len(picked)]) for b in range(beats)]
        for t, m in starts:
            if t > last_onset + 1e-6:
                continue
            dur = round(t1 - t, 4)
            added.append(Note(start_s=round(t, 4), dur_s=dur, midi=int(m), gain_db=round(gain, 2),
                              fit="chord", len_s=dur, voice=1))
    song.notes = sorted(melody + added, key=lambda n: (n.start_s, n.voice))


def _voice(timbre: str, freq: float, n: int, sr: int, attack_s: float) -> np.ndarray:
    t = np.arange(n) / sr
    if timbre == "soft":       # 둥근 소리: 기음 위주, 천천히 사라짐
        partials = [(1.0, 1.0, 1.2), (2.0, 0.3, 0.8), (3.0, 0.1, 0.5)]
    elif timbre == "bell":     # 종소리: 비정수배 배음
        partials = [(1.0, 1.0, 1.6), (2.0, 0.45, 1.0), (2.76, 0.3, 0.7), (5.4, 0.12, 0.35)]
    else:                      # 뜯는 소리: 배음이 많고 빨리 사라짐
        partials = [(float(k), 1.0 / k, 0.7 / k ** 0.7) for k in range(1, 9)]
    x = np.zeros(n)
    nyquist = sr / 2
    for ratio, amp, tau in partials:
        if freq * ratio < nyquist:
            x += amp * np.exp(-t / tau) * np.sin(2 * np.pi * freq * ratio * t)
    a = max(1, int(attack_s * sr))
    x[:a] *= np.linspace(0.0, 1.0, a)
    return x


ROOM_TAIL_S = 2.4     # 모두가 함께 쓰는 '방'의 울림 길이 (2026-12-10 1.6 → 2.4: 멀리서 들려오는 풍경처럼)
ROOM_WET = 0.34       # 울림의 비율
BALANCE_RMS_DB = 20.0  # 노래마다 '평균 크기(RMS)'를 최대 음량보다 이만큼 낮게 맞춤 → 악기끼리 크기가 고르다


def _room_ir(sr: int) -> np.ndarray:
    """모든 노래가 같은 방에서 울리도록 하는 짧은 잔향 (고정 씨앗 → 언제나 같은 방)."""
    rng = np.random.default_rng(20261019)
    n = int(ROOM_TAIL_S * sr)
    t = np.arange(n) / sr
    ir = rng.standard_normal(n) * np.exp(-t * 6.9 / ROOM_TAIL_S)
    ir = np.convolve(ir, np.ones(6) / 6, mode="same")     # 높은 소리는 빨리 사라지게 (부드러운 방)
    for d_s, g in ((0.011, 0.5), (0.019, 0.4), (0.027, 0.3), (0.041, 0.25)):   # 이른 반사
        ir[int(d_s * sr)] += g
    return ir / np.sqrt(np.sum(ir ** 2))


def _add_room(x: np.ndarray, sr: int) -> np.ndarray:
    ir = _room_ir(sr)
    size = 1 << int(np.ceil(np.log2(len(x) + len(ir))))
    wet = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[:len(x)]
    return (1 - ROOM_WET) * x + ROOM_WET * wet * (np.max(np.abs(x)) / (np.max(np.abs(wet)) or 1.0))


# 사람이 연주한 느낌 (2026-12-10): 기계처럼 딱 맞는 박·세기·음높이를 조금씩 흐트러뜨리고, 낡은 테이프처럼 데운다.
# 같은 노래는 언제 다시 그려도 똑같이 흐트러진다 (노래마다 정해진 씨앗).
HUMAN_TIME_S = 0.011  # 박에서 앞뒤로 어긋나는 정도 (표준편차)
HUMAN_GAIN_DB = 1.3   # 셈여림의 흔들림
HUMAN_CENTS = 3.0     # 음높이의 미세한 어긋남
ROLL_S = 0.024        # 같은 순간 누른 화음은 아래 음부터 살짝 굴려서 (손가락이 하나씩 닿듯)
TAPE_WOW = (0.55, 0.0008)      # 테이프가 천천히 늘어지는 흔들림 (Hz, 초) ≈ ±4센트
TAPE_FLUTTER = (6.1, 0.00005)  # 빠르고 아주 작은 떨림
TAPE_TONE_HZ = 4200.0          # 높은 소리를 부드럽게 깎는 자리 (낡은 테이프의 둥근 고음, 참고곡처럼 어둡고 포근하게)
TAPE_DRIVE = 1.25              # 테이프에 살짝 눌린 따뜻한 포화


def _humanize(song: Song, seed: int) -> list:
    """음마다 (시작 어긋남 초, 세기 dB, 센트). 드럼은 박을 지키도록 덜 흔든다."""
    rng = np.random.default_rng(seed ^ 0x5EA5)
    drums = song.instrument == "drums"
    out = []
    groups: dict = {}
    for i, note in enumerate(song.notes):
        groups.setdefault(round(note.start_s, 3), []).append(i)
    roll = [0.0] * len(song.notes)
    if not drums:
        for idxs in groups.values():
            if len(idxs) > 1:
                for k, i in enumerate(sorted(idxs, key=lambda j: song.notes[j].midi)):
                    roll[i] = k * ROLL_S
    for i, note in enumerate(song.notes):
        dt = float(np.clip(rng.normal(0, HUMAN_TIME_S * (0.4 if drums else 1.0)), -0.025, 0.025)) + roll[i]
        if note.start_s + dt < 0:
            dt = -note.start_s
        out.append((dt, float(rng.normal(0, HUMAN_GAIN_DB)), 0.0 if drums else float(rng.normal(0, HUMAN_CENTS))))
    return out


def _tape(x: np.ndarray, sr: int, seed: int) -> np.ndarray:
    """천천히 늘어지는 테이프(wow·flutter) + 둥근 고음 + 살짝 눌린 포화."""
    rng = np.random.default_rng(seed ^ 0x7A9E)
    n = len(x)
    t = np.arange(n) / sr
    d = sum(depth * np.sin(2 * np.pi * hz * t + rng.uniform(0, 6.28)) for hz, depth in (TAPE_WOW, TAPE_FLUTTER))
    y = np.interp(t - d - 0.001, t, x, left=0.0)
    size = 1 << int(np.ceil(np.log2(n)))
    f = np.fft.rfftfreq(size, 1 / sr)
    y = np.fft.irfft(np.fft.rfft(y, size) / np.sqrt(1 + (f / TAPE_TONE_HZ) ** 4), size)[:n]
    p = float(np.max(np.abs(y))) or 1.0
    return np.tanh(TAPE_DRIVE * y / p) / math.tanh(TAPE_DRIVE) * p


def render(song: Song, peak_dbfs: float = -6.0) -> np.ndarray:
    """peak_dbfs: 노래에 자기 음량(song.peak_dbfs)이 없을 때 쓰는 최대 음량.
    악기로 지은 노래(version 2)는 함께 쓰는 방의 울림을 더하고(꼬리 ROOM_TAIL_S 만큼 길어짐),
    최대치가 아니라 평균 크기로 맞춘다 — 바이올린처럼 길게 켜는 소리와 기타처럼 뜯는 소리가 고르게 들리도록."""
    sr = song.sample_rate
    roomy = song.version >= 2
    total = int(song.length_s * sr) + (int(ROOM_TAIL_S * sr) if roomy else 0)
    out = np.zeros(total)
    inst = song.instrument
    release = instruments.RELEASE_S.get(inst, 0.3) if inst else OLD_RELEASE_S[song.timbre]
    seed = zlib.crc32(f"{song.base_midi}|{len(song.notes)}|{song.length_s}".encode())
    rng = np.random.default_rng(seed)
    human = _humanize(song, seed) if roomy else [(0.0, 0.0, 0.0)] * len(song.notes)
    for note, (dt, dg, cents) in zip(song.notes, human):
        start = int((note.start_s + dt) * sr)
        if start >= total:
            continue
        if inst:
            ring = 0.5 if inst == "drums" else note.dur_s + release
            n = min(total - start, int(ring * sr))
            x = instruments.note_audio(inst, note.midi, note.fit, note.dur_s, song.attack_s, n, sr, rng, cents)
            edge = min(n, int(0.01 * sr))  # 잘리는 끝은 10ms 동안 부드럽게
            x[n - edge:] *= np.linspace(1.0, 0.0, edge)
        else:  # 예전 음색 (soft / bell / pluck)
            n = min(total - start, int((note.dur_s + release) * sr))
            x = _voice(song.timbre, 440.0 * 2 ** ((note.midi - 69) / 12), n, sr, song.attack_s)
            if song.version >= 2:  # 음 길이가 끝나면 부드럽게 놓는다
                off = int(note.dur_s * sr)
                if off < n:
                    x[off:] *= np.exp(-np.arange(n - off) / (release / 3 * sr))
        out[start:start + n] += 10 ** ((note.gain_db + dg) / 20) * x
    if roomy:
        out = _add_room(out, sr)
        if inst != "drums":
            out = _tape(out, sr, seed)
    fade = min(total, int(0.05 * sr))  # 끝 50ms 는 부드럽게 0 으로
    out[total - fade:] *= np.linspace(1.0, 0.0, fade)
    peak = float(np.max(np.abs(out))) or 1.0
    target = song.peak_dbfs if song.peak_dbfs is not None else peak_dbfs
    gain = 10 ** (target / 20) / peak
    if roomy:  # 평균 크기로 맞추되, 최대 음량은 넘지 않게
        sounding = np.abs(out) > peak * 0.01
        rms = float(np.sqrt(np.mean(out[sounding] ** 2))) if sounding.any() else peak
        gain = min(gain, 10 ** ((target - BALANCE_RMS_DB) / 20) / rms)
    return (out * gain).astype(np.float32)
