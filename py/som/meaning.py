"""문장 의미 → 주제. settings.toml [meaning] themes 의 낱말 목록으로 찾는다 [임시 규칙].

'무엇에 대한 이야기인지'(바다, 가족, 여름 …)만 보고, 말한 사람의 감정은 판별하지 않는다.
낱말 일부 일치이므로 '바닷가에서'는 '바닷'으로 찾는다.
"""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class Meaning:
    themes: list = field(default_factory=list)    # [{"label", "words": [찾은 낱말], "colors"}]

    @property
    def labels(self) -> list:
        return [t["label"] for t in self.themes]

    def color_votes(self) -> dict:
        """색 이름 → 그 색을 고른 주제 수."""
        votes: dict = {}
        for t in self.themes:
            for c in t["colors"]:
                votes[c] = votes.get(c, 0) + 1
        return votes


def interpret(text: str, meaning_cfg: dict) -> Meaning:
    text = (text or "").strip()
    found = []
    if text:
        for theme in meaning_cfg.get("themes", []):
            hits = [w for w in theme["words"] if w in text]
            if hits:
                found.append({"label": theme["label"], "words": hits, "colors": list(theme["colors"])})
    return Meaning(themes=found)
