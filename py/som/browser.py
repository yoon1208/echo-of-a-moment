"""브라우저판 (서버 없이, 2026-12-09): Pyodide 안에서 도는 입구.

browser/ 사이트(tools/build_browser.py 로 만듦)가 이 모듈을 불러 쓴다. 서버(som/web.py)와 같은
분석·구슬 색·노래·응원 문구 코드를 그대로 쓰고, 음성 인식(Whisper)만 없다 → 말의 '내용'은 쓰지 않고
화면에서 고른 주제·문장·단어(hint_text)와 소리 특징으로 정한다.

JS 쪽(static-shim.js)과는 JSON 문자열·bytes 로만 주고받는다.
"""
from __future__ import annotations

import io
import json
import os
from typing import Optional

import numpy as np

from som.analysis import AnalysisError, analyze
from som.bead import choose_bead
from som.emotion import loudness_level, read_emotion
from som.meaning import interpret
from som.music import KEYS
from som.reply import Replier, LANGS
from som.synth import Song, compose, render

MODE_SENTENCE, MODE_WORD_SAY, MODE_WORD_PICK = "문장 말하기", "단어 말하기", "단어 고르기"
FRIENDLY = {
    "silent": "목소리가 들리지 않았어요.",
    "too_short": "목소리가 너무 짧게 들렸어요.",
    "analysis": "목소리를 알아듣기 어려웠어요.",
    "read": "녹음 파일을 읽지 못했어요.",
}

_cfg: dict = {}
_replier: Optional[Replier] = None


def setup(settings_toml: str) -> str:
    """설정을 읽고 화면이 /api/config 로 받을 내용을 돌려준다."""
    global _cfg, _replier
    try:
        import tomllib
    except ImportError:   # 파이썬 3.10 이하 (이 노트북 시험용) — 브라우저(Pyodide)는 3.12
        import tomli as tomllib
    from som.config import apply_style

    _cfg = apply_style(tomllib.loads(settings_toml))
    rcfg = dict(_cfg.get("reply", {}))
    rcfg["use_claude"] = False   # 브라우저판은 문장을 밖으로 보내지 않는다
    _replier = Replier(rcfg, log=lambda m: None)
    acfg = _cfg.get("ambient", {})
    part = _cfg.get("participation", {})
    return json.dumps({
        "site": "remote", "browser": True,
        "categories": list(_cfg["web"]["categories"]),
        "record_s": float(_cfg["audio"]["fixed_record_s"]),
        "sentences": list(part.get("sentences") or []), "words": list(part.get("words") or []),
        "colors": [{"name": g["name"], "hex": g["hex"], "warmth": g.get("warmth"), "lightness": g.get("lightness")}
                   for g in _cfg["colors"]["groups"]],
        "dev_button": False, "reply_claude": False,
        "reply_wait_s": float(_cfg.get("reply", {}).get("show_after_s", 4.0)),
        "chime": {"enabled": bool(_cfg["web"].get("click_sound", True)),
                  "volume": float(_cfg["web"].get("click_volume", 0.5)),
                  "key_pc": KEYS.get(_cfg.get("scale", {}).get("key", "C"), 0)},
        "ambient": {"enabled": bool(acfg.get("enabled", True)), "volume": float(acfg.get("volume", 0.5)),
                    "fade_s": float(acfg.get("fade_s", 2.5))},
        "idle_reset_s": float(_cfg.get("app", {}).get("idle_reset_s", 300)),
        "reload_after_h": 0,
        "raw_deleted": True,   # 브라우저판은 녹음을 브라우저 안에서만 쓰고 남기지 않는다
    }, ensure_ascii=False)


def _out(data: bytes, path: Optional[str]):
    """path 가 있으면 (브라우저) 가상 파일에 써 두고 경로를 돌려준다 — JS 가 FS.readFile 로 읽는다."""
    if not path:
        return data
    with open(path, "wb") as f:
        f.write(data)
    return path


def ambient_wav(path: Optional[str] = None):
    from som import ambient
    sr = int({**ambient.DEFAULTS, **_cfg.get("ambient", {})}["sample_rate"])
    return _out(_wav(ambient.render_ambient(_cfg), sr), path)   # soundfile 없이 (브라우저)


def _wav(audio: np.ndarray, sr: int) -> bytes:
    """16비트 모노 WAV (soundfile 없이)."""
    import wave
    pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes()
    b = io.BytesIO()
    with wave.open(b, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(int(sr))
        w.writeframes(pcm)
    return b.getvalue()


def _read_wav(data: bytes):
    import wave
    with wave.open(io.BytesIO(bytes(data)), "rb") as w:
        sr, ch, width, n = w.getframerate(), w.getnchannels(), w.getsampwidth(), w.getnframes()
        raw = w.readframes(n)
    if width != 2:
        raise ValueError("16비트 WAV 만")
    a = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
    if ch > 1:
        a = a.reshape(-1, ch).mean(axis=1)
    return a, sr


def record(wav: bytes, category: str, prompt: str = "", lang: str = "ko", allowed_colors_json: str = "null") -> str:
    """녹음 하나 → 서버 /api/remote/record 와 같은 모양의 결과 JSON. 실패하면 {"error": 문구}.
    노래 WAV 는 song_wav() 로 따로 받는다 (JSON 에는 song 악보를 담음)."""
    if isinstance(wav, str):   # 브라우저: static-shim.js 가 가상 파일(/tmp/…)에 써 두고 경로만 넘긴다
        with open(wav, "rb") as f:
            data = f.read()
        try:
            os.remove(wav)   # 읽자마자 가상 파일도 지운다 (결과 화면 "녹음된 목소리는 지워졌어요"가 브라우저판에서도 참이 되게)
        except OSError:
            pass
        wav = data
    try:
        audio, sr = _read_wav(wav)
    except Exception:
        return json.dumps({"error": FRIENDLY["read"]}, ensure_ascii=False)
    dur = len(audio) / float(sr or 1)
    if dur < 0.5:
        return json.dumps({"error": FRIENDLY["too_short"]}, ensure_ascii=False)
    audio = audio[: int(30 * sr)]
    if float(np.max(np.abs(audio))) < 10 ** (-48 / 20):
        return json.dumps({"error": FRIENDLY["silent"]}, ensure_ascii=False)
    lang = lang if lang in LANGS else "ko"
    allowed = json.loads(allowed_colors_json or "null")
    try:
        features = analyze(audio, sr, None)
    except AnalysisError:
        return json.dumps({"error": FRIENDLY["analysis"]}, ensure_ascii=False)
    sentence = ""   # 음성 인식 없음
    meaning = interpret(f"{prompt}".strip(), _cfg["meaning"])
    bead = choose_bead(features, _cfg["bead"], _cfg["colors"]["groups"], meaning, allowed=allowed or None)
    loud = loudness_level([s.peak_db for s in features.syllables], _cfg["synth"])
    emotion = read_emotion(sentence, bead.movement, loud, _cfg.get("emotion"))
    song = compose(features, bead.levels, bead.brightness, emotion, _cfg, n_syllables=0, seed_text=prompt or category)
    word = None
    if category == MODE_WORD_PICK:
        word = prompt or None
    reply = None
    if _replier is not None:
        if category in (MODE_SENTENCE, MODE_WORD_PICK):
            reply = _replier.cheer(meaning.labels, _cfg.get("cheer", {}), sentence)
        elif category != MODE_WORD_SAY and lang != "ko":
            reply = _replier.local_translated(lang, category, sentence)
        elif category != MODE_WORD_SAY:
            reply = _replier.local(sentence, category, emotion.labels)
    return json.dumps({
        "type": "phase", "phase": "done", "category": category, "prompt": prompt,
        "record_s": float(_cfg["audio"]["fixed_record_s"]),
        "bead": bead.to_dict(), "sentence": sentence, "song_s": song.length_s, "reply": reply, "reply_final": True,
        "word": word, "recommended": bead.name,
        "mood": {"feel": emotion.feel, "labels": emotion.labels, "instrument": song.mood.get("instrument_label"),
                 "instrument_phrase": song.mood.get("instrument_phrase")},
        "song": song.to_dict(), "themes": meaning.labels,
    }, ensure_ascii=False)


def song_wav(song_json: str, path: Optional[str] = None):
    """악보(JSON) → 노래 WAV. 개인 페이지가 링크에 담긴 악보로 같은 노래를 다시 만든다."""
    song = Song.from_dict(json.loads(song_json))
    audio = render(song, float(_cfg["synth"].get("peak_dbfs", -6.0)))
    return _out(_wav(audio, song.sample_rate), path)


def qr_svg(url: str) -> str:
    import segno
    return segno.make(url, error="l").svg_inline(omitsize=True, border=3, dark="#05070d", light="#ffffff")


def _level_word(v, words) -> str:
    if v is None:
        return ""
    return words[0] if v < 0.35 else words[1] if v < 0.65 else words[2]


def bead_meaning(name: str) -> str:
    """som/archive.py bead_meaning 과 같은 문장 (개인 페이지용)."""
    g = next((g for g in _cfg["colors"]["groups"] if g["name"] == name), None)
    if not g:
        return ""
    warm = _level_word(g.get("warmth"), ["차가운", "따뜻함과 차가움 사이의", "따뜻한"])
    light = _level_word(g.get("lightness"), ["어두운", "중간 밝기의", "밝은"])
    return f"{warm}, {light} 색이에요."   # 부가 설명은 짧게 (2026-12-10)
