"""모두가 함께 쓰는 박자와 코드 진행. 15명의 노래가 한 루프 위에 쌓여도 화음을 이루게 하는 바탕.

  - 루프를 박으로 나눈다. bpm 은 루프 길이에 마디가 딱 떨어지도록 살짝 고쳐 쓴다 (25초, 72 → 76.8 = 8마디 32박).
  - 마디마다 코드가 바뀌고 루프 동안 반복된다 (settings.toml [harmony] progression, 예: C–Am–F–G).
    루프의 마디 수는 코드 진행 길이의 배수로 맞춘다 (진행이 루프 중간에 끊기지 않게).
  - 코드는 3화음(I, vi …) 또는 7화음(Imaj7, iii7, V7sus4, iv6, bVIImaj7 …, parse_chord).
    7화음은 7음·9음까지 '코드의 음'으로 본다. 15명이 모두 같은 순간 같은 코드의 음을 내므로 여럿이 겹치면
    그 코드 하나가 풍성하게 울린다 (몽글몽글한 발라드·시티팝의 소리).
  - 노래는 8분음표 격자 위에서 시작하고(snap_start), 강박 음은 그 순간의 코드 음으로 맞춘다(harmony.fit).
  - 선율의 윤곽은 [harmony] melody_scale(기본 5음 음계: 도레미솔라) 위에서 움직인다. 반음 관계(미–파, 시–도)가 없어
    여러 사람의 선율이 겹쳐도 부드럽다. 코드 음에 맞출 때만 파·시도 쓸 수 있다.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Optional

SCALES = {
    "major": [0, 2, 4, 5, 7, 9, 11],
    "minor": [0, 2, 3, 5, 7, 8, 10],
    "pentatonic_major": [0, 2, 4, 7, 9],
    "pentatonic_minor": [0, 3, 5, 7, 10],
}
KEYS = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5, "F#": 6, "Gb": 6,
        "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}
# 장음계 몇 번째 음 위의 3화음인지
ROMAN = {"I": 0, "ii": 1, "iii": 2, "IV": 3, "V": 4, "vi": 5, "vii": 6}
MAJOR = SCALES["major"]
DEGREE = {"i": 0, "ii": 1, "iii": 2, "iv": 3, "v": 4, "vi": 5, "vii": 6}
# 코드 모양: [(음계 몇 칸 위, 근음에서 반음 수)] — 근음·3음(sus4 는 4음)·5음·7음(6음) 순서
QUALITIES = {
    "maj7": [(0, 0), (2, 4), (4, 7), (6, 11)],
    "7": [(0, 0), (2, 4), (4, 7), (6, 10)],
    "m7": [(0, 0), (2, 3), (4, 7), (6, 10)],
    "m7b5": [(0, 0), (2, 3), (4, 6), (6, 10)],
    "6": [(0, 0), (2, 4), (4, 7), (5, 9)],
    "m6": [(0, 0), (2, 3), (4, 7), (5, 9)],
    "7sus4": [(0, 0), (3, 5), (4, 7), (6, 10)],
    "": [(0, 0), (2, 4), (4, 7)],
    "m": [(0, 0), (2, 3), (4, 7)],
}


@dataclass(frozen=True)
class Chord:
    name: str
    tones: tuple        # 음 이름(pc) [근음, 3음, 5음(, 7음)]
    tensions: tuple     # 얹어도 되는 9음 (코드 음계 안에 있고 코드 음과 반음으로 붙지 않을 때)
    scale: tuple        # 코드 음계 (조성의 장음계에서 코드 음으로 바뀐 자리만 바꿈, 7음)
    extended: bool      # 7화음이거나 조성 밖의 음이 있으면 True

    @property
    def color(self) -> set:
        """화음의 일부로 듣는 음: 3화음은 코드 음, 7화음은 코드 음 + 9음."""
        return set(self.tones) | (set(self.tensions) if self.extended else set())

    @property
    def available(self) -> set:
        """약박 선율이 머물러도 되는 음: 코드의 음 + 코드 음과 반음으로 부딪히지 않는 코드 음계의 음."""
        return self.color | {p for p in self.scale
                             if all(min((p - t) % 12, (t - p) % 12) >= 2 for t in self.tones)}


def parse_chord(name: str, key_pc: int) -> Chord:
    """'I', 'vi' (조성 안의 3화음, 예전 방식) 또는 'Imaj7', 'iii7', 'V7sus4', 'iv6', 'bVIImaj7', 'VI7' 같은 이름.
    소문자 로마 숫자 + 7/6 은 단7·단6 화음 (iii7 = Em7). 'm7b5', 'maj7' 처럼 모양을 직접 적어도 된다."""
    m = re.fullmatch(r"([b#]?)([ivIV]+)(.*)", name.strip())
    if not m or m.group(2).lower() not in DEGREE:
        raise ValueError(f"코드 이름을 읽을 수 없습니다: {name!r}")
    acc, roman, q = m.groups()
    d = DEGREE[roman.lower()]
    root = (key_pc + MAJOR[d] + {"b": -1, "#": 1}.get(acc, 0)) % 12
    if roman.islower() and q in ("", "7", "6"):
        q = "m" + q
    scale = [(key_pc + MAJOR[i]) % 12 for i in range(7)]
    if not acc and name.strip() in ROMAN:          # 예전 방식: 조성 안의 3화음 그대로 (vii = 감3화음)
        shape = [(k, (MAJOR[(d + k) % 7] - MAJOR[d]) % 12) for k in (0, 2, 4)]
    elif q in QUALITIES:
        shape = QUALITIES[q]
    else:
        raise ValueError(f"코드 모양을 모릅니다: {name!r} (쓸 수 있는 것: {', '.join(k for k in QUALITIES if k)})")
    tones = []
    for steps, semis in shape:
        pc = (root + semis) % 12
        scale[(d + steps) % 7] = pc                # 코드 음이 조성 밖이면 그 자리의 음계 음을 바꾼다
        tones.append(pc)
    ninth = (root + 2) % 12
    tensions = (ninth,) if (ninth == scale[(d + 1) % 7]
                            and all((ninth - t) % 12 != 1 for t in tones)) else ()
    in_key = all((t - key_pc) % 12 in MAJOR for t in tones)
    return Chord(name=name, tones=tuple(tones), tensions=tensions, scale=tuple(scale),
                 extended=len(tones) > 3 or not in_key)


@dataclass
class Grid:
    key_pc: int
    beat_s: float
    beats_per_bar: int
    beats_per_loop: int
    progression: list       # 마디별 코드 이름 (parse_chord)
    loop_s: float
    melody: tuple = tuple(MAJOR)   # 선율이 움직이는 음계 (조성 기준 반음 수)

    def __post_init__(self):
        self.chords = [parse_chord(name, self.key_pc) for name in self.progression]

    @classmethod
    def from_cfg(cls, cfg: dict) -> "Grid":
        h = cfg.get("harmony", {})
        loop_s = float(cfg.get("loop", {}).get("length_s", 40.0))
        bpm = float(h.get("bpm", 72))
        per_bar = int(h.get("beats_per_bar", 4))
        progression = list(h.get("progression", ["I", "vi", "IV", "V"]))
        # 루프 = 온전한 마디 몇 개, 코드 진행이 루프 안에서 온전히 되풀이되도록 진행 길이의 배수
        cycle = len(progression)
        bars = max(cycle, cycle * round(loop_s * bpm / 60.0 / per_bar / cycle))
        beats = bars * per_bar
        return cls(key_pc=KEYS.get(cfg.get("scale", {}).get("key", "C"), 0), beat_s=loop_s / beats,
                   beats_per_bar=per_bar, beats_per_loop=beats, progression=progression, loop_s=loop_s,
                   melody=tuple(SCALES.get(h.get("melody_scale", "major"), MAJOR)))

    @property
    def eighth_s(self) -> float:
        return self.beat_s / 2

    def snap_start(self, t_s: float) -> float:
        """루프 안 시작 시각 → 그 앞의 8분음표 자리 (커서가 구슬에 닿기 직전 박에서 시작)."""
        k = math.floor(t_s / self.eighth_s + 1e-9)
        return (k * self.eighth_s) % self.loop_s

    # -------- 음계·코드
    def in_key(self, midi: int) -> bool:
        return (midi - self.key_pc) % 12 in MAJOR

    def snap_to_key(self, midi: int) -> int:
        """가장 가까운 선율 음계의 음 (같으면 아래쪽)."""
        for d in (0, -1, 1, -2, 2):
            if (midi + d - self.key_pc) % 12 in self.melody:
                return midi + d
        return midi

    def step(self, anchor: int, steps: int) -> int:
        """anchor 에서 선율 음계로 steps 칸 위/아래 (anchor 가 음계 밖이면 가까운 음계 음에서 센다)."""
        sc = self.melody
        anchor = self.snap_to_key(anchor)
        degree = sc.index((anchor - self.key_pc) % 12)
        octave, d = divmod(degree + steps, len(sc))
        base = anchor - sc[degree]
        return base + 12 * octave + sc[d]

    def chord_obj_at(self, t_s: float) -> Chord:
        # 음 시각은 0.1ms 단위로 반올림해 저장하므로, 마디 줄 바로 앞(1/1000박 안)은 다음 마디로 본다
        bar = int((t_s % self.loop_s) / self.beat_s + 1e-3) // self.beats_per_bar
        return self.chords[bar % len(self.chords)]

    def chord_at(self, t_s: float) -> list:
        """그 순간 코드의 음 이름(pc) [근음, 3음, 5음(, 7음)]."""
        return list(self.chord_obj_at(t_s).tones)

    def color_at(self, t_s: float) -> set:
        """그 순간 화음의 일부로 듣는 음 (7화음은 9음까지)."""
        return self.chord_obj_at(t_s).color

    def chord_name(self, t_s: float) -> str:
        return self.chord_obj_at(t_s).name


def nearest_with_pc(midi: int, pcs, avoid: Optional[int] = None, direction: int = 0) -> int:
    """midi 에서 가장 가까운, 음 이름이 pcs 중 하나인 음 (같은 거리면 아래쪽).
    avoid 와 같은 음이 나오면 direction(+1 위 / -1 아래) 쪽으로 avoid 를 넘어선 가장 가까운 음을 고른다."""
    found = [midi + d for d in sorted(range(-12, 13), key=lambda d: (abs(d), d > 0)) if (midi + d) % 12 in pcs]
    if not found:
        return midi
    if avoid is not None and found[0] == avoid and direction:
        beyond = [m for m in found if (m - avoid) * direction > 0]
        if beyond:
            return beyond[0]
    return found[0]
