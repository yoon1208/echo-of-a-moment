"""문장에 담긴 정서 + 목소리 → 노래의 분위기 (밝음/어두움, 들뜸/차분함). 규칙은 settings.toml [emotion] [임시].

  - valence(-1 아련함 ~ +1 밝음): 문장에서 찾은 정서 낱말의 평균. 찾지 못하면 0 (담담함).
  - arousal(0 차분 ~ 1 들뜸): 문장 정서의 들뜸과 목소리(움직임 점수 + 말의 세기)를 text_weight 비율로 섞는다.
    정서 낱말이 없으면 목소리만 쓴다.
노트북 안에서 낱말 사전으로만 찾는다. 사람의 마음을 판정하지 않고 '문장의 결'을 노래의 분위기로 옮길 뿐이다.
낱말 일부 일치이므로 '안 좋았어' 같은 부정은 구별하지 못한다.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Optional

VALENCE_WORDS = ("아련하고", "담담하고", "밝고")
AROUSAL_WORDS = ("잔잔한", "부드럽게 흐르는", "반짝이는")


@dataclass
class Emotion:
    valence: float
    arousal: float
    labels: list = field(default_factory=list)     # 찾은 정서 이름
    from_text: bool = False

    @property
    def feel(self) -> str:
        """화면에 보일 노래의 분위기, 예: '아련하고 잔잔한'."""
        v = 0 if self.valence < -0.25 else 2 if self.valence > 0.25 else 1
        a = 0 if self.arousal < 0.38 else 2 if self.arousal > 0.66 else 1
        return f"{VALENCE_WORDS[v]} {AROUSAL_WORDS[a]}"

    def to_dict(self) -> dict:
        return {**asdict(self), "valence": round(self.valence, 3), "arousal": round(self.arousal, 3),
                "feel": self.feel}


def loudness_level(peak_dbs: list, synth_cfg: dict) -> float:
    """음절 최대 음량들의 중앙값 → 0(작게) ~ 1(세게)."""
    if not peak_dbs:
        return 0.5
    lo, hi = synth_cfg.get("loudness_dbfs", [-40.0, -12.0])
    med = sorted(peak_dbs)[len(peak_dbs) // 2]
    return min(1.0, max(0.0, (med - float(lo)) / (float(hi) - float(lo))))


def read_emotion(sentence: str, voice_movement: float, loudness: float, emotion_cfg: Optional[dict]) -> Emotion:
    cfg = emotion_cfg or {}
    text = (sentence or "").strip()
    hits = []
    for mood in cfg.get("moods", []):
        n = sum(1 for w in mood["words"] if w in text) if text else 0
        if n:
            hits.append((n, mood))
    voice = 0.7 * float(voice_movement) + 0.3 * float(loudness)
    if not hits:
        return Emotion(valence=0.0, arousal=voice, labels=[], from_text=False)
    total = sum(n for n, _ in hits)
    valence = sum(n * float(m["valence"]) for n, m in hits) / total
    text_arousal = sum(n * float(m["arousal"]) for n, m in hits) / total
    w = float(cfg.get("text_weight", 0.5))
    hits.sort(key=lambda nm: -nm[0])
    return Emotion(valence=max(-1.0, min(1.0, valence)), arousal=w * text_arousal + (1 - w) * voice,
                   labels=[m["label"] for _, m in hits], from_text=True)
