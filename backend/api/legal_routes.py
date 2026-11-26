"""Rutas de Cumplimiento Legal y Registro Probatorio de Consentimientos (SIC Colombia)."""
from flask import Blueprint, jsonify, request
from config.security import cliente_ip, obtener_sesion_request, sanitizar_texto, verificar_rate_limit
from services.legal_service import (
    VERSION_COOKIES,
    VERSION_PRIVACIDAD,
    VERSION_TERMINOS,
    listar_consentimientos_legales,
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
