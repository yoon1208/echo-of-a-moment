"""설정 파일(config/settings.toml) 읽기."""
from __future__ import annotations

import sys
from pathlib import Path

if sys.version_info >= (3, 11):
    import tomllib
else:  # Python 3.9~3.10
    import tomli as tomllib

PROJECT_ROOT = Path(__file__).resolve().parent.parent

# 판 (2026-12-09): 공모전 = 스티커 프린터로 QR 라벨, 과제전 = 프린터 없이 화면에 QR (인터넷 주소).
# 화면 파일은 web/ 하나 — 고치면 두 판에 함께 들어간다. 서버를 켤 때 --site 로 판을 고른다.
WEB_DIR = PROJECT_ROOT / "web"
SITES = ("공모전", "과제전")
DEFAULT_SITE = "공모전"


def current_site() -> str:
    """지금 판. 환경 변수 SOM_SITE (= python -m som.web --site …)."""
    import os
    name = os.environ.get("SOM_SITE") or DEFAULT_SITE
    if name not in SITES:
        raise ValueError(f"알 수 없는 판: {name!r} (가능: {', '.join(SITES)})")
    return name


def web_dir() -> Path:
    return WEB_DIR
DEFAULT_CONFIG_PATH = PROJECT_ROOT / "config" / "settings.toml"


def load_config(path: str | Path | None = None, style: str | None = None) -> dict:
    """style: 곡 분위기 이름 (없으면 [harmony] style). "basic" 이면 [harmony] 값 그대로."""
    path = Path(path) if path else DEFAULT_CONFIG_PATH
    with open(path, "rb") as f:
        return apply_style(tomllib.load(f), style)


def apply_style(cfg: dict, style: str | None = None) -> dict:
    """[styles.<이름>] 의 값을 [harmony] 위에 덮어쓴다 (key 는 [scale] key 로). 조성·빠르기·코드 진행·악기·리듬 느낌."""
    name = style if style is not None else cfg.get("harmony", {}).get("style", "basic")
    if not name or name == "basic":
        return cfg
    presets = cfg.get("styles", {})
    if name not in presets:
        raise ValueError(f"[harmony] style = {name!r} 를 찾을 수 없습니다 (쓸 수 있는 것: basic, {', '.join(presets)})")
    preset = dict(presets[name])
    cfg = {**cfg, "harmony": {**cfg.get("harmony", {}), **preset, "style": name}}
    if "key" in preset:
        cfg["scale"] = {**cfg.get("scale", {}), "key": preset["key"]}
    return cfg


def load_env(path: str | Path | None = None) -> dict:
    """프로젝트 폴더의 .env (KEY=VALUE 줄) 를 읽어 환경 변수에 넣는다. 이미 있는 환경 변수는 덮어쓰지 않는다.

    비밀번호·API 키는 settings.toml 이 아니라 .env 에만 둔다 (.env.example 참고).
    """
    import os

    path = Path(path) if path else PROJECT_ROOT / ".env"
    loaded = {}
    if not path.exists():
        return loaded
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key, value = key.strip(), value.strip().strip('"').strip("'")
        loaded[key] = value
        os.environ.setdefault(key, value)
    return loaded
