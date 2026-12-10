"""목소리 특징 + 문장 주제 → 구슬 색. 규칙은 settings.toml [bead], [colors], [meaning] 에 있고 [임시] 값이다.

1) 목소리 특징을 0~1 로 바꿔 '움직임'(음높이 변화·말 속도·강세 차이·짧은 음절)과 '밝기'(스펙트럼 중심) 점수를 만든다.
2) 실물 구슬 색마다 정해 둔 (warmth, lightness) 와 (움직임, 밝기) 의 거리가 가까울수록 높은 점수.
3) 문장에서 찾은 주제가 고른 색에는 meaning_weight 만큼 더한다.
4) 모든 색이 같은 비율로 나오도록 '색 주머니'(ColorBag)를 쓴다: 한 바퀴(색 수만큼의 사람) 동안 모든 색이 한 번씩 나오고,
   각 사람은 이번 바퀴에 아직 나오지 않은 색 가운데 가장 점수가 높은 색을 받는다 ([bead] balance_colors).
감정을 판별하지 않는다.
"""
from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

from som.analysis import VoiceFeatures
from som.meaning import Meaning

# (키, 화면 이름, 낮음/보통/높음 낱말)
FEATURES = [
    ("pitch", "음높이 변화", ("잔잔함", "보통", "큼")),
    ("rate", "말 속도", ("느림", "보통", "빠름")),
    ("syllable", "음절 길이", ("짧음", "보통", "김")),
    ("stress", "강세 차이", ("고름", "보통", "뚜렷함")),
    ("brightness", "음색 밝기", ("어두움", "보통", "밝음")),
]


@dataclass
class BeadChoice:
    name: str
    hex: str
    movement: float
    brightness: float
    levels: dict = field(default_factory=dict)   # 키 → 0~1 (음높이를 못 찾으면 None)
    rows: list = field(default_factory=list)     # 화면 표시용
    themes: list = field(default_factory=list)   # 문장에서 찾은 주제 이름
    ranking: list = field(default_factory=list)  # 상위 후보 [(이름, 점수)] — 로그용

    def to_dict(self) -> dict:
        return {"name": self.name, "hex": self.hex, "movement": round(self.movement, 3),
                "brightness": round(self.brightness, 3), "levels": self.levels, "rows": self.rows,
                "themes": self.themes}


def _norm(value: Optional[float], lo_hi) -> Optional[float]:
    if value is None:
        return None
    lo, hi = float(lo_hi[0]), float(lo_hi[1])
    return min(1.0, max(0.0, (value - lo) / (hi - lo)))


def _word(level: Optional[float], words) -> str:
    if level is None:
        return "찾지 못함"
    return words[0] if level < 1 / 3 else words[1] if level < 2 / 3 else words[2]


def feature_levels(f: VoiceFeatures, bead_cfg: dict) -> dict:
    return {
        "pitch": _norm(f.f0_range_st, bead_cfg["pitch_range_st"]),
        "rate": _norm(f.speech_rate, bead_cfg["speech_rate"]),
        "syllable": _norm(f.syllable_mean_s, bead_cfg["syllable_s"]),
        "stress": _norm(f.stress_range_db, bead_cfg["stress_range_db"]),
        "brightness": _norm(f.centroid_hz, bead_cfg["centroid_hz"]),
    }


class ColorBag:
    """색 주머니: 한 바퀴 동안 모든 색을 한 번씩. 바퀴가 끝나면 다시 채운다 (다시 켜도 이어지도록 파일에 둔다).
    새 바퀴의 첫 색은 바로 앞 사람의 색이 되지 않게 한다 (같은 색이 연달아 나오지 않게)."""

    def __init__(self, names: list, path: Optional[Path] = None):
        self.names = list(names)
        self.path = Path(path) if path else None
        self.used: list = []
        self.last: Optional[str] = None
        self._load()

    def _load(self) -> None:
        """파일에서 이번 바퀴 상태를 다시 읽는다 (서버 두 개가 같은 파일을 써도 색이 겹치지 않게, 2026-12-09)."""
        if self.path and self.path.exists():
            try:
                data = json.loads(self.path.read_text(encoding="utf-8"))
                self.used = [n for n in data.get("used", []) if n in self.names]
                self.last = data.get("last")
            except (ValueError, OSError):
                pass

    def available(self) -> list:
        self._load()
        left = [n for n in self.names if n not in self.used]
        if not left:   # 새 바퀴
            left = [n for n in self.names if n != self.last] or list(self.names)
        return left

    def take(self, name: str) -> None:
        self._load()
        if len(self.used) >= len(self.names) or name in self.used:
            self.used = []
        self.used.append(name)
        self.last = name
        if self.path:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            self.path.write_text(json.dumps({"used": self.used, "last": self.last}, ensure_ascii=False),
                                 encoding="utf-8")


def choose_bead(f: VoiceFeatures, bead_cfg: dict, color_groups: list,
                meaning: Optional[Meaning] = None, allowed: Optional[list] = None) -> BeadChoice:
    """allowed: 고를 수 있는 색 이름 (색 주머니에 남은 색). 없으면 모든 색."""
    levels = feature_levels(f, bead_cfg)
    parts = [levels["pitch"], levels["rate"], levels["stress"], 1.0 - levels["syllable"]]
    parts = [p for p in parts if p is not None]  # 음높이를 못 찾았으면 나머지로만
    movement = sum(parts) / len(parts)
    brightness = levels["brightness"]

    votes = meaning.color_votes() if meaning else {}
    weight = float(bead_cfg.get("meaning_weight", 0.0))
    scored = []
    for g in color_groups:
        dist = math.hypot(float(g["warmth"]) - movement, float(g["lightness"]) - brightness)
        scored.append((-dist + weight * votes.get(g["name"], 0), g))
    scored.sort(key=lambda sg: -sg[0])  # 같은 점수면 목록 순서 유지
    pool = [sg for sg in scored if allowed is None or sg[1]["name"] in allowed] or scored
    best = pool[0][1]

    values = {
        "pitch": f"{f.f0_range_st:.1f} 반음" if f.f0_range_st is not None else "—",
        "rate": f"{f.speech_rate:.1f} 음절/초",
        "syllable": f"{f.syllable_mean_s:.2f}초",
        "stress": f"{f.stress_range_db:.1f} dB",
        "brightness": f"{f.centroid_hz:.0f} Hz",
    }
    rows = [{"key": k, "label": label, "level": None if levels[k] is None else round(levels[k], 3),
             "word": _word(levels[k], words), "value": values[k]} for k, label, words in FEATURES]
    return BeadChoice(name=best["name"], hex=best["hex"], movement=movement, brightness=brightness,
                      levels=levels, rows=rows, themes=meaning.labels if meaning else [],
                      ranking=[(g["name"], round(s, 3)) for s, g in scored[:3]])
