"""Módulo de seguridad de Turnix: Tokens firmados HMAC-SHA256, Rate Limiting anti-fuerza bruta,
sanitización contra XSS/Inyección y cabeceras HTTP de blindaje."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import threading
import time
from flask import Flask, Response, jsonify, request
from config.settings import get_env

_SEC_LOCK = threading.Lock()
_LOGIN_FAILS: dict[str, list[float]] = {}
_RATE_BUCKETS: dict[str, list[float]] = {}
_SECRET_KEY: bytes | None = None

# Patrones peligrosos de XSS / inyección
_XSS_RE = re.compile(r"(<\s*/?\s*(script|iframe|object|embed|svg|meta|link)\b[^>]*>|javascript\s*:|on\w+\s*=)", re.IGNORECASE)
_ILIKE_UNSAFE_RE = re.compile(r"[,()*%\\]")


def _get_secret() -> bytes:
    global _SECRET_KEY
    if _SECRET_KEY is None:
        raw = get_env("TURNIX_SECRET_KEY") or get_env("SUPABASE_KEY") or os.urandom(32).hex()
        _SECRET_KEY = hashlib.sha256(f"turnix-sec-2026::{raw}".encode("utf-8")).digest()
    return _SECRET_KEY


def sanitizar_texto(val: str | None, max_len: int = 500) -> str:
    """Limpia etiquetas ejecutables (<script>, onerror=, javascript:) y limita longitud."""
    s = str(val or "").strip()
    if not s:
        return ""
    s = _XSS_RE.sub("", s)
    s = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", s)
    return s[:max_len]


def limpiar_filtro_ilike(val: str | None) -> str:
    """Elimina comodines o metacaracteres de filtros PostgREST antes de usar .ilike()."""
    s = sanitizar_texto(val, max_len=160)
    return _ILIKE_UNSAFE_RE.sub("", s).strip()


def crear_token_sesion(rol: str, id_est: str = "", id_esp: str = "", ttl_sec: int = 86400) -> str:
    """Genera un token criptográfico firmado con HMAC-SHA256."""
    payload = {
        "rol": str(rol),
        "est": str(id_est or ""),
        "esp": str(id_esp or ""),
        "iat": int(time.time()),
        "exp": int(time.time()) + ttl_sec,
    }
    raw_json = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    b64_payload = base64.urlsafe_b64encode(raw_json).decode("ascii").rstrip("=")
    sig = hmac.new(_get_secret(), b64_payload.encode("ascii"), hashlib.sha256).digest()
    b64_sig = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
    return f"{b64_payload}.{b64_sig}"


def verificar_token_sesion(token: str | None) -> dict | None:
    """Valida firma HMAC-SHA256 en tiempo constante y expiración del token."""
    if not token or "." not in str(token):
        return None
    try:
        b64_payload, b64_sig = str(token).strip().split(".", 1)
        expected_sig = hmac.new(_get_secret(), b64_payload.encode("ascii"), hashlib.sha256).digest()
        expected_b64 = base64.urlsafe_b64encode(expected_sig).decode("ascii").rstrip("=")
        if not hmac.compare_digest(b64_sig, expected_b64):
            return None
        pad = "=" * (-len(b64_payload) % 4)
        data = json.loads(base64.urlsafe_b64decode(b64_payload + pad).decode("utf-8"))
        if int(data.get("exp") or 0) < int(time.time()):
            return None
        return data
    except Exception:
        return None


def obtener_sesion_request() -> dict | None:
    """Obtiene la sesión firmada desde cabecera X-Turnix-Token, Authorization o cookie HttpOnly."""
    tok = (
        request.headers.get("X-Turnix-Token")
        or request.cookies.get("turnix_session")
        or ""
    ).strip()
    if not tok:
        auth_h = request.headers.get("Authorization", "")
        if auth_h.lower().startswith("bearer "):
            tok = auth_h[7:].strip()
    return verificar_token_sesion(tok)


def adjuntar_cookie_sesion(resp: Response, token: str) -> Response:
    """Adjunta el token de sesión en una cookie HttpOnly protegida contra robo por XSS."""
    resp.set_cookie(
        "turnix_session",
        token,
        max_age=86400,
        httponly=True,
        samesite="Lax",
        secure=request.is_secure,
        path="/",
    )
    return resp


def cliente_ip() -> str:
    """Devuelve la IP real del cliente calculada de forma segura por WSGI/ProxyFix (sin confiar en X-Forwarded-For crudo)."""
    return (request.remote_addr or "127.0.0.1").strip()


def verificar_bloqueo_login(identificador: str) -> tuple[bool, int]:
    """Devuelve (bloqueado, segundos_restantes) si superó 6 intentos fallidos en 5 minutos."""
    key = f"{cliente_ip()}::{str(identificador or '').strip().lower()[:80]}"
    now = time.time()
    ventana = 300.0
    max_intentos = 6
    with _SEC_LOCK:
        hist = [ts for ts in _LOGIN_FAILS.get(key, []) if (now - ts) < ventana]
        _LOGIN_FAILS[key] = hist
        if len(hist) >= max_intentos:
            restante = max(1, int(ventana - (now - hist[0])))
            return True, restante
        return False, 0


def registrar_fallo_login(identificador: str) -> None:
    key = f"{cliente_ip()}::{str(identificador or '').strip().lower()[:80]}"
    now = time.time()
    with _SEC_LOCK:
        hist = [ts for ts in _LOGIN_FAILS.get(key, []) if (now - ts) < 300.0]
        hist.append(now)
        _LOGIN_FAILS[key] = hist


def limpiar_fallos_login(identificador: str) -> None:
    key = f"{cliente_ip()}::{str(identificador or '').strip().lower()[:80]}"
    with _SEC_LOCK:
        _LOGIN_FAILS.pop(key, None)


def verificar_rate_limit(accion: str, max_reqs: int = 15, ventana_sec: float = 60.0) -> bool:
    """Devuelve True si la petición está dentro del límite permitido por IP, False si excedió."""
    key = f"{accion}::{cliente_ip()}"
    now = time.time()
    with _SEC_LOCK:
        if len(_RATE_BUCKETS) > 2000:
            _RATE_BUCKETS.clear()
        hist = [ts for ts in _RATE_BUCKETS.get(key, []) if (now - ts) < ventana_sec]
        if len(hist) >= max_reqs:
            _RATE_BUCKETS[key] = hist
            return False
        hist.append(now)
        _RATE_BUCKETS[key] = hist
        return True


def aplicar_seguridad_app(app: Flask) -> None:
    """Aplica cabeceras HTTP de seguridad, límite de payload y ocultamiento de trazas internas."""
    app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024  # Máx 5 MB por petición

    @app.after_request
    def _blindar_respuesta(resp: Response) -> Response:
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["X-Frame-Options"] = "SAMEORIGIN"
        resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        resp.headers["Permissions-Policy"] = "geolocation=(), payment=(), usb=()"
        resp.headers["Content-Security-Policy"] = (
            "default-src 'self' https: data: blob:; "
            "script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com; "
            "font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com; "
            "img-src 'self' data: blob: https:; "
            "connect-src 'self' http://127.0.0.1:5000 http://localhost:5000; "
            "object-src 'none'; base-uri 'self'; frame-ancestors 'self';"
        )
        if request.path.startswith("/api/"):
            resp.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
            resp.headers["Pragma"] = "no-cache"
        return resp

    @app.errorhandler(413)
    def _payload_demasiado_grande(_e):
        return jsonify(ok=False, error="El archivo o paquete enviado supera el límite permitido (5 MB)."), 413

    @app.errorhandler(500)
    def _error_interno_seguro(_e):
        return jsonify(ok=False, error="Ocurrió un error interno procesando la solicitud."), 500

