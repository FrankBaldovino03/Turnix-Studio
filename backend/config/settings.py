"""Carga centralizada de variables de entorno (.env) y rutas del proyecto."""
from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
FRONTEND_DIR = PROJECT_ROOT / "frontend"
IS_VERCEL = bool(os.getenv("VERCEL"))
_CUSTOM_DATA_DIR = os.getenv("TURNIX_DATA_DIR", "").strip()
DATA_DIR = Path(_CUSTOM_DATA_DIR) if _CUSTOM_DATA_DIR else (Path("/tmp/turnix_data") if IS_VERCEL else (BACKEND_DIR / "data"))
DATA_PATH = DATA_DIR / "assistant_state.json"
ENV_PATH = BACKEND_DIR / ".env"


def reload_env() -> None:
    """Recarga backend/.env en memoria si existe (en Vercel usa Environment Variables)."""
    if ENV_PATH.exists():
        load_dotenv(ENV_PATH, override=True)


reload_env()


def get_env(key: str, default: str = "") -> str:
    return os.getenv(key, default).strip()

