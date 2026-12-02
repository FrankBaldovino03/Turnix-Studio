"""Rutas del Bot de WhatsApp (outbox, sesiones multi-negocio, consultas y webhook)."""
import os
from flask import Blueprint, jsonify, request
from config.security import cliente_ip, obtener_sesion_request
from services.ai_assistant_service import (
    responder_asistente_turnix,
    responder_bot_cliente_local,
)
from services.booking_service import procesar_respuesta_encuesta
from services.state_service import (
    actualizar_sesion_bot_local,
    consumir_whatsapp_outbox,
    enviar_mensaje_whatsapp,
    normalizar_telefono_co,
    obtener_estado_por_telefono,
    obtener_sesiones_bot,
    solicitar_conexion_bot_local,
)

whatsapp_bp = Blueprint("whatsapp", __name__)


def _es_bot_local() -> bool:
    """Solo permite acceso directo por loopback real del mismo contenedor/host (nunca vía proxy o X-Forwarded-For)."""
    if request.headers.get("X-Forwarded-For") or request.headers.get("Forwarded"):
        return False
    return (request.remote_addr or "").strip() in ("127.0.0.1", "::1")


@whatsapp_bp.get("/api/whatsapp/outbox")
def whatsapp_outbox_pop():
    """Entrega los mensajes de confirmación pendientes solo al proceso local del Bot de WhatsApp."""
    if not _es_bot_local():
        return jsonify(ok=False, error="No autorizado."), 403
    return jsonify(ok=True, items=consumir_whatsapp_outbox())


@whatsapp_bp.get("/api/whatsapp/status")
def whatsapp_status():
    sesion = obtener_sesion_request()
    if not sesion or sesion.get("rol") != "admin":
        return jsonify(ok=False, error="Sesión administrativa requerida."), 401
    tel = request.args.get("telefono", "")
    tel_norm = normalizar_telefono_co(tel)
    estado = obtener_estado_por_telefono(tel_norm)
    sessions = obtener_sesiones_bot()
    sess = sessions.get(tel_norm) or {}
    cloud_listo = bool(os.getenv("WHATSAPP_TOKEN", "").strip() and os.getenv("WHATSAPP_PHONE_NUMBER_ID", "").strip())
    return jsonify(
        ok=True,
        sincronizado=bool(estado),
        telefono=estado.get("telefono") if estado else tel_norm,
        updated_at=estado.get("updated_at") if estado else None,
        cloud_api_configurada=cloud_listo,
        bot_session=sess,
    )


@whatsapp_bp.post("/api/whatsapp/connect")
def whatsapp_connect_business():
    """Solicita conectar, reiniciar o desconectar el Bot de WhatsApp propio del número del negocio."""
    sesion = obtener_sesion_request()
    if not sesion or sesion.get("rol") != "admin":
        return jsonify(ok=False, error="Sesión administrativa requerida."), 401
    data = request.get_json(silent=True) or {}
    tel = data.get("telefono", "")
    accion = data.get("accion", "conectar")
    res = solicitar_conexion_bot_local(tel, accion)
    if not res.get("ok"):
        return jsonify(**res), 400
    return jsonify(**res)


@whatsapp_bp.get("/api/whatsapp/sessions")
def whatsapp_list_sessions():
    """Entrega la lista de números de WhatsApp de negocios solo al proceso local del Bot."""
    if not _es_bot_local():
        return jsonify(ok=False, error="No autorizado."), 403
    return jsonify(ok=True, sessions=obtener_sesiones_bot())


@whatsapp_bp.post("/api/whatsapp/session-report")
def whatsapp_report_session():
    """Permite que el proceso local de Node.js reporte el estado y el código QR de cada número."""
    if not _es_bot_local():
        return jsonify(ok=False, error="No autorizado."), 403
    data = request.get_json(silent=True) or {}
    sess = actualizar_sesion_bot_local(
        data.get("telefono", ""),
        data.get("estado", "idle"),
        data.get("qr", ""),
        data.get("numeroVinculado", ""),
    )
    return jsonify(ok=True, session=sess)


@whatsapp_bp.post("/api/whatsapp/sync-cita")
def whatsapp_sync_cita():
    """Persiste inmediatamente en Supabase una cita creada o modificada por el bot local de WhatsApp."""
    if not _es_bot_local():
        return jsonify(ok=False, error="No autorizado."), 403
    from services.supabase_sync_service import guardar_cita_directa_supabase

    data = request.get_json(silent=True) or {}
    cita = data.get("cita")
    if not isinstance(cita, dict):
        return jsonify(ok=False, error="Cita inválida."), 400
    ok = guardar_cita_directa_supabase(
        est_id=str(data.get("id_establecimiento") or ""),
        cita=cita,
        cliente=data.get("cliente") if isinstance(data.get("cliente"), dict) else None,
        email_negocio=str(data.get("email") or ""),
    )
    return jsonify(ok=ok)


@whatsapp_bp.post("/api/whatsapp/ask")
def whatsapp_ask():
    """Responde una pregunta para el número de WhatsApp del local."""
    data = request.get_json(silent=True) or {}
    tel = data.get("telefono", "") or data.get("from", "")
    chat_id = str(data.get("chatId") or "").strip()
    negocio_tel = data.get("negocioTel", "")
    modo_cliente = bool(data.get("modoCliente"))
    ya_saludado = bool(data.get("yaSaludado"))
    mensaje = data.get("mensaje", "")
    resp_encuesta = procesar_respuesta_encuesta(tel, mensaje)
    if resp_encuesta:
        return jsonify(ok=True, authorized=True, survey=True, telefono=normalizar_telefono_co(tel), reply=resp_encuesta)
    estado = obtener_estado_por_telefono(negocio_tel or tel, estricto=not modo_cliente)
    if modo_cliente:
        respuesta = responder_bot_cliente_local(mensaje, estado)
    else:
        respuesta = responder_asistente_turnix(
            mensaje,
            estado,
            ya_saludado=ya_saludado,
            remitente_id=chat_id or normalizar_telefono_co(tel) or str(tel or "").strip(),
        )
    return jsonify(ok=True, authorized=True, telefono=normalizar_telefono_co(tel), reply=respuesta)


@whatsapp_bp.get("/api/whatsapp/webhook")
def whatsapp_webhook_verify():
    """Verificación del Webhook oficial de Meta WhatsApp Cloud API."""
    mode = request.args.get("hub.mode")
    token = request.args.get("hub.verify_token")
    challenge = request.args.get("hub.challenge", "")
    verify_token = os.getenv("WHATSAPP_VERIFY_TOKEN", "turnix_wa_verify")
    if mode == "subscribe" and token == verify_token:
        return challenge, 200
    return "Token inválido", 403


@whatsapp_bp.post("/api/whatsapp/webhook")
def whatsapp_webhook_receive():
    """Recibe mensajes de WhatsApp (Meta Cloud API, Twilio o JSON directo) y responde con el Asistente Turnix."""
    payload = request.get_json(silent=True) or {}
    remitente = ""
    texto = ""

    entries = payload.get("entry") or []
    if entries:
        changes = (entries[0].get("changes") or [{}])[0]
        val = changes.get("value") or {}
        msgs = val.get("messages") or []
        if msgs:
            remitente = msgs[0].get("from", "")
            texto = (msgs[0].get("text") or {}).get("body", "")
    else:
        remitente = payload.get("from") or payload.get("telefono") or request.form.get("From", "")
        texto = payload.get("mensaje") or payload.get("text") or payload.get("Body") or request.form.get("Body", "")

    if not texto:
        return jsonify(ok=True, ignored=True)

    tel_remitente = normalizar_telefono_co(remitente)
    resp_encuesta = procesar_respuesta_encuesta(tel_remitente, texto)
    if resp_encuesta:
        enviado, detalle = enviar_mensaje_whatsapp(remitente, resp_encuesta)
        return jsonify(ok=True, to=tel_remitente, authorized=True, survey=True, reply=resp_encuesta, sent=enviado, detail=detalle)

    estado = obtener_estado_por_telefono(tel_remitente, estricto=True)
    if not estado:
        respuesta = (
            "Tu número de WhatsApp aún no está vinculado a ningún negocio en Turnix. "
            "Guárdalo en Configuración → Editar perfil → Teléfono / WhatsApp (+57) para consultar tu negocio por aquí."
        )
    else:
        respuesta = responder_asistente_turnix(texto, estado)

    enviado, detalle = enviar_mensaje_whatsapp(remitente, respuesta)
    return jsonify(ok=True, to=tel_remitente, authorized=bool(estado), reply=respuesta, sent=enviado, detail=detalle)

