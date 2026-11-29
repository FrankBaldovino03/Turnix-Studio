"""Rutas de Cumplimiento Legal y Registro Probatorio de Consentimientos (SIC Colombia)."""
import hmac
import os
from flask import Blueprint, jsonify, request
from config.security import (
    adjuntar_cookie_sesion,
    cliente_ip,
    crear_token_sesion,
    obtener_sesion_request,
    sanitizar_texto,
    verificar_rate_limit,
)
from services.state_service import obtener_sesiones_bot
from services.legal_service import (
    VERSION_COOKIES,
    VERSION_PRIVACIDAD,
    VERSION_TERMINOS,
    listar_consentimientos_legales,
    listar_todos_consentimientos_dueno,
    registrar_consentimiento_legal,
)

legal_bp = Blueprint("legal", __name__)


@legal_bp.post("/api/legal/consentimiento")
def api_registrar_consentimiento():
    """Registra una autorización de tratamiento de datos / términos / cookies con trazabilidad completa."""
    if not verificar_rate_limit("legal_consent", max_reqs=30, ventana_sec=300.0):
        return jsonify(ok=False, error="Demasiadas solicitudes."), 429

    raw = request.get_json(silent=True) or {}
    sesion = obtener_sesion_request()
    est_id = str(raw.get("id_establecimiento") or "").strip()
    if sesion and sesion.get("est"):
        est_id = sesion["est"]

    ip_cli = cliente_ip()
    ua_cli = request.headers.get("User-Agent", "")
    url_orig = sanitizar_texto(raw.get("url_origen") or request.headers.get("Referer", ""), max_len=280)

    reg = registrar_consentimiento_legal(
        titular_nombre=sanitizar_texto(raw.get("titular_nombre") or "Usuario", max_len=160),
        titular_identificador=sanitizar_texto(raw.get("titular_identificador") or ip_cli, max_len=160),
        rol_titular=sanitizar_texto(raw.get("rol_titular") or "usuario", max_len=40),
        formulario_origen=sanitizar_texto(raw.get("formulario_origen") or "formulario_web", max_len=80),
        acepto_terminos=bool(raw.get("acepto_terminos", True)),
        acepto_privacidad=bool(raw.get("acepto_privacidad", True)),
        acepto_cookies=bool(raw.get("acepto_cookies", True)),
        id_establecimiento=est_id,
        negocio_nombre=sanitizar_texto(raw.get("negocio_nombre") or "Turnix", max_len=140),
        ip_origen=ip_cli,
        user_agent=ua_cli,
        url_origen=url_orig,
        metodo_aceptacion=sanitizar_texto(
            raw.get("metodo_aceptacion") or "Doble casilla independiente de verificación expresa (Opt-in)",
            max_len=140,
        ),
        datos_recolectados=raw.get("datos_recolectados") if isinstance(raw.get("datos_recolectados"), list) else None,
    )
    return jsonify(ok=True, consentimiento=reg)


@legal_bp.get("/api/legal/consentimientos")
def api_listar_consentimientos():
    """Entrega al administrador autenticado la bitácora auditable de aceptaciones para inspecciones de la SIC."""
    sesion = obtener_sesion_request()
    if not sesion:
        return jsonify(ok=False, error="Sesión requerida."), 401
    if sesion.get("rol") != "admin" or not sesion.get("est"):
        return jsonify(ok=False, error="No autorizado."), 403

    est_id = str(sesion["est"]).strip()
    neg_nombre = sanitizar_texto(request.args.get("negocio", ""), max_len=140)

    items = listar_consentimientos_legales(id_establecimiento=est_id, negocio_nombre=neg_nombre)
    return jsonify(
        ok=True,
        versiones={
            "terminos": VERSION_TERMINOS,
            "privacidad": VERSION_PRIVACIDAD,
            "cookies": VERSION_COOKIES,
        },
        total=len(items),
        items=items,
    )


@legal_bp.post("/api/owner/legal/login")
def api_owner_legal_login():
    """Acceso exclusivo para el dueño del software Turnix Studio (protegido por OWNER_AUDIT_PASSWORD)."""
    if not verificar_rate_limit("owner_legal_login", max_reqs=8, ventana_sec=300.0):
        return jsonify(ok=False, error="Demasiados intentos. Espera 5 minutos."), 429

    clave_env = os.getenv("OWNER_AUDIT_PASSWORD", "").strip()
    if not clave_env:
        return jsonify(
            ok=False,
            error="Falta configurar la variable OWNER_AUDIT_PASSWORD en Railway (o backend/.env).",
        ), 503

    data = request.get_json(silent=True) or {}
    clave_ing = str(data.get("password") or "").strip()
    if not clave_ing or not hmac.compare_digest(clave_ing.encode("utf-8"), clave_env.encode("utf-8")):
        return jsonify(ok=False, error="Clave de propietario incorrecta."), 401

    token = crear_token_sesion(rol="owner", id_est="", id_esp="", ttl_sec=43200)
    resp = jsonify(ok=True)
    return adjuntar_cookie_sesion(resp, token)


@legal_bp.post("/api/owner/legal/logout")
def api_owner_legal_logout():
    resp = jsonify(ok=True)
    resp.delete_cookie("turnix_session", path="/")
    return resp


@legal_bp.get("/api/owner/legal/consentimientos")
def api_owner_listar_consentimientos():
    """Entrega al dueño del software TODOS los registros probatorios de Términos y Privacidad."""
    sesion = obtener_sesion_request()
    if not sesion:
        return jsonify(ok=False, error="Acceso restringido al dueño del software."), 401
    if sesion.get("rol") != "owner":
        return jsonify(ok=False, error="Solo el dueño del software puede acceder a esta auditoría."), 403

    items = listar_todos_consentimientos_dueno(limite=1000)
    return jsonify(
        ok=True,
        versiones={
            "terminos": VERSION_TERMINOS,
            "privacidad": VERSION_PRIVACIDAD,
            "cookies": VERSION_COOKIES,
        },
        total=len(items),
        items=items,
    )


@legal_bp.get("/api/owner/whatsapp/status")
def api_owner_whatsapp_status():
    """Entrega al dueño del software el estado y código QR escaneable del Bot de WhatsApp del sistema en la nube."""
    sesion = obtener_sesion_request()
    if not sesion:
        return jsonify(ok=False, error="Acceso restringido al dueño del software."), 401
    if sesion.get("rol") != "owner":
        return jsonify(ok=False, error="No autorizado."), 403

    sessions = obtener_sesiones_bot()
    bot_default = sessions.get("default") or {}
    return jsonify(ok=True, bot=bot_default)
