"""Rutas de reservas públicas y sincronización de estado del panel (con blindaje anti-abuso y validación de sesión)."""
import threading
from datetime import datetime
from flask import Blueprint, jsonify, request
from config.security import cliente_ip, obtener_sesion_request, sanitizar_texto, verificar_rate_limit
from services.auth_service import establecimiento_existe_db
from services.booking_service import registrar_reserva_publica
from services.legal_service import registrar_consentimiento_legal
from services.state_service import (
    consumir_public_queue,
    guardar_estado_negocio,
    obtener_estado_por_slug,
)
from services.supabase_sync_service import sincronizar_store_a_supabase

booking_bp = Blueprint("booking", __name__)


@booking_bp.get("/api/public/booking/<slug>")
def public_booking_info(slug):
    estado = obtener_estado_por_slug(slug)
    if not estado or not estado.get("store"):
        return jsonify(ok=False, error="Negocio no encontrado"), 404

    st = estado["store"]
    usr = estado.get("user") or {}
    cfg = st.get("configuracion") or {}
    sus = st.get("suscripcion") or {}
    hoy_iso = datetime.now().date().isoformat()
    fin_sus = sus.get("fechaFin") or hoy_iso
    bloqueado = sus.get("estado") == "vencida" or fin_sus < hoy_iso
    mostrar_precio = cfg.get("mostrarPrecioEnlace", True) is not False

    raw_servs = st.get("servicios") or []
    servicios = [
        {
            "id": s.get("id"),
            "nombre": s.get("nombre"),
            "descripcion": s.get("descripcion") or "",
            "categoria": s.get("categoria") or "Servicios",
            "duracion": s.get("duracion") or 45,
            "precio": s.get("precio") if mostrar_precio else None,
            "foto": s.get("foto") or "",
        }
        for s in raw_servs
        if s.get("activo", True) is not False
    ]
    resenas = st.get("resenas") or []
    total_resenas = len(resenas)
    estrellas = round(sum(float(r.get("estrellas") or 5) for r in resenas) / total_resenas, 1) if total_resenas else 5.0
    total_agendamientos = len([c for c in (st.get("citas") or []) if c.get("estado") != "cancelada"])
    especialistas = [
        {
            "nombre": e.get("nombre"),
            "foto": e.get("foto", ""),
            "diasLaborales": e.get("diasLaborales") or [],
            "turnos": e.get("turnos") or None,
        }
        for e in (st.get("especialistas") or [])
        if e.get("activo", True) is not False and e.get("nombre")
    ]
    ocupadas = [
        {
            "fecha": c.get("fecha"),
            "hora": c.get("hora"),
            "horaFin": c.get("horaFin"),
            "especialista": c.get("especialista"),
        }
        for c in (st.get("citas") or [])
        if c.get("estado") != "cancelada"
    ]

    return jsonify(
        ok=True,
        bloqueado=bloqueado,
        negocio={
            "nombre": usr.get("nombre") or "Mi Negocio",
            "vertical": usr.get("vertical") or "",
            "ciudad": usr.get("ciudad") or "",
            "direccion": usr.get("direccion") or "",
            "logo": usr.get("logo") or "",
            "telefono": usr.get("telefono") or "",
            "estrellas": estrellas,
            "totalResenas": total_resenas,
            "totalAgendamientos": total_agendamientos,
            "diasAtencion": cfg.get("diasAtencion") or ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"],
            "horaAbre": cfg.get("horaAbre") or "08:00 AM",
            "horaCierra": cfg.get("horaCierra") or "08:00 PM",
            "turnos": cfg.get("turnos") or None,
            "excepcionesHorario": cfg.get("excepcionesHorario") or [],
            "diasNoLaborables": cfg.get("diasNoLaborables") or [],
            "portafolio": cfg.get("portafolio") or [],
            "instagram": cfg.get("instagram") or "",
            "tiktok": cfg.get("tiktok") or "",
            "facebook": cfg.get("facebook") or "",
            "mostrarPrecio": mostrar_precio,
            "colorTema": cfg.get("colorTema") or "purple",
            "apariencia": cfg.get("apariencia") or "auto",
        },
        servicios=servicios,
        especialistas=especialistas,
        ocupadas=ocupadas,
    )


@booking_bp.post("/api/public/booking/<slug>")
def public_booking_create(slug):
    if not verificar_rate_limit("public_booking_create", max_reqs=12, ventana_sec=300.0):
        return jsonify(ok=False, error="Has realizado demasiadas solicitudes seguidas. Intenta nuevamente en unos minutos."), 429
    raw = request.get_json(silent=True) or {}
    if not raw.get("aceptoTerminos") or not raw.get("aceptoPrivacidad"):
        return jsonify(
            ok=False,
            error="Debes aceptar los Términos y Condiciones y la Política de Tratamiento de Datos Personales (Ley 1581 de 2012) para confirmar tu reserva.",
        ), 400
    data = {
        **raw,
        "cliente": sanitizar_texto(raw.get("cliente") or raw.get("nombre"), max_len=120),
        "nombre": sanitizar_texto(raw.get("nombre") or raw.get("cliente"), max_len=120),
        "correo": sanitizar_texto(raw.get("correo") or raw.get("email"), max_len=140),
        "servicio": sanitizar_texto(raw.get("servicio"), max_len=140),
        "especialista": sanitizar_texto(raw.get("especialista"), max_len=140),
        "notas": sanitizar_texto(raw.get("notas"), max_len=350),
    }
    ok, res = registrar_reserva_publica(slug, data)
    if not ok:
        return jsonify({"ok": False, **(res if isinstance(res, dict) else {"error": str(res)})}), 400

    try:
        estado_neg = obtener_estado_por_slug(slug) or {}
        usr_neg = estado_neg.get("user") or {}
        registrar_consentimiento_legal(
            titular_nombre=data["nombre"],
            titular_identificador=f"+57 {str(raw.get('telefono') or '').strip()[-10:]}",
            rol_titular="cliente",
            formulario_origen="reserva_publica",
            acepto_terminos=True,
            acepto_privacidad=True,
            acepto_cookies=True,
            id_establecimiento=str(usr_neg.get("id_establecimiento") or ""),
            negocio_nombre=str(usr_neg.get("nombre") or slug),
            ip_origen=cliente_ip(),
            user_agent=request.headers.get("User-Agent", ""),
            url_origen=request.headers.get("Referer", f"/reservar/{slug}"),
            metodo_aceptacion="Doble casilla independiente de verificación expresa (Opt-in) en Enlace de Reservas",
            datos_recolectados=["nombre", "telefono_whatsapp", "correo_opcional"],
        )
    except Exception:
        pass

    return jsonify({"ok": True, **(res if isinstance(res, dict) else {})})


@booking_bp.get("/api/assistant/pull")
def assistant_pull_public():
    """Entrega y consume (una sola vez) las reservas creadas desde el enlace público o WhatsApp."""
    sesion = obtener_sesion_request()
    if not sesion:
        return jsonify(ok=False, error="Sesión requerida."), 401
    if sesion.get("rol") != "admin" or not sesion.get("est"):
        return jsonify(ok=False, error="No autorizado."), 403
    tel = request.args.get("telefono", "")
    est_id = str(sesion["est"]).strip()
    email = (request.args.get("email") or "").strip().lower()
    queue = consumir_public_queue(tel, est_id=est_id, email=email)
    return jsonify(ok=True, items=queue)


@booking_bp.post("/api/assistant/sync")
def sync_assistant():
    """Sincroniza el estado actual del negocio con el asistente y todas las tablas de Supabase."""
    sesion = obtener_sesion_request()
    if not sesion:
        return jsonify(ok=False, error="Sesión requerida."), 401
    if sesion.get("rol") != "admin" or not sesion.get("est"):
        return jsonify(ok=False, error="No autorizado para modificar datos del negocio."), 403
    data = request.get_json(silent=True) or {}
    usr = dict(data.get("user") or {})
    st = data.get("store") or {}
    usr["id_establecimiento"] = str(sesion["est"]).strip()
    if not establecimiento_existe_db(
        id_est=usr["id_establecimiento"],
        email=str(usr.get("email") or ""),
    ):
        return jsonify(ok=False, deleted=True, error="Esta cuenta fue eliminada de la base de datos."), 410
    tel = guardar_estado_negocio(data.get("telefono", ""), usr, st)
    threading.Thread(target=sincronizar_store_a_supabase, args=(usr, st), daemon=True).start()
    return jsonify(ok=True, telefono=tel)

