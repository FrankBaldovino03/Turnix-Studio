"""Rutas de páginas HTML principales (landing, login, dashboard, portal trabajador, enlace público) y contacto."""
import re
from flask import Blueprint, current_app, jsonify, request, send_from_directory
from config.security import cliente_ip, sanitizar_texto, verificar_rate_limit
from config.settings import FRONTEND_DIR
from services.legal_service import registrar_consentimiento_legal
from services.mail_service import enviar_correo_lead_contacto

pages_bp = Blueprint("pages", __name__)


def _serve_page(filename: str):
    static_dir = current_app.static_folder or str(FRONTEND_DIR)
    resp = send_from_directory(static_dir, filename)
    resp.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    resp.headers["Pragma"] = "no-cache"
    resp.headers["Expires"] = "0"
    return resp


@pages_bp.get("/")
@pages_bp.get("/inicio")
@pages_bp.get("/landing")
def landing():
    return _serve_page("landing.html")


@pages_bp.get("/login")
@pages_bp.get("/registro")
def login_page():
    return _serve_page("index.html")


@pages_bp.get("/dashboard")
def dashboard():
    return _serve_page("dashboard.html")


@pages_bp.get("/trabajador")
def worker_portal():
    return _serve_page("trabajador.html")


@pages_bp.get("/reservar")
@pages_bp.get("/reservar/<slug>")
@pages_bp.get("/reservar/<slug>/")
def public_booking_page(slug: str = "mi-estudio"):
    _ = slug
    return _serve_page("reservar.html")


@pages_bp.get("/legal")
@pages_bp.get("/terminos")
@pages_bp.get("/privacidad")
@pages_bp.get("/cookies")
def legal_page():
    return _serve_page("legal.html")


@pages_bp.get("/auditoria-legal")
def owner_legal_audit_page():
    """Pantalla privada exclusiva para el dueño del software (auditoría de Términos y Privacidad)."""
    return _serve_page("auditoria_legal.html")


@pages_bp.post("/api/public/contacto")
def registrar_lead_contacto():
    """
    Recibe el formulario wizard de 3 pasos 'Comienza tu experiencia'
    y envía la notificación por correo directamente a sqxsolutionstech@gmail.com,
    además de registrar la trazabilidad de consentimiento legal según Ley 1581 / SIC.
    """
    if not verificar_rate_limit("public_contacto", max_reqs=10, ventana_sec=300.0):
        return jsonify({
            "ok": False,
            "error": "Has enviado demasiadas solicitudes seguidas. Intenta nuevamente en unos minutos.",
        }), 429

    data = request.get_json(silent=True) or {}
    nombre = sanitizar_texto(data.get("nombre"), max_len=120)
    negocio = sanitizar_texto(data.get("negocio"), max_len=140)
    email = sanitizar_texto(data.get("email"), max_len=160)
    telefono = sanitizar_texto(data.get("telefono"), max_len=40)
    tipo_negocio = sanitizar_texto(data.get("tipo_negocio"), max_len=80)
    profesionales = sanitizar_texto(data.get("profesionales"), max_len=40)
    acepto_terminos = bool(data.get("acepto_terminos"))
    acepto_privacidad = bool(data.get("acepto_privacidad"))

    if not nombre or len(nombre) < 2:
        return jsonify({"ok": False, "error": "Por favor escribe tu nombre."}), 400

    if not negocio or len(negocio) < 2:
        return jsonify({"ok": False, "error": "Por favor escribe el nombre de tu negocio o emprendimiento."}), 400

    if not email or "@" not in email or not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        return jsonify({"ok": False, "error": "Por favor ingresa un correo electrónico válido."}), 400

    if not telefono or len(re.sub(r"\D", "", telefono)) < 7:
        return jsonify({"ok": False, "error": "Por favor ingresa un número de teléfono válido."}), 400

    if not tipo_negocio:
        return jsonify({"ok": False, "error": "Por favor selecciona el tipo de negocio."}), 400

    if not profesionales:
        return jsonify({"ok": False, "error": "Por favor selecciona cuántos profesionales trabajan."}), 400

    if not acepto_terminos or not acepto_privacidad:
        return jsonify({
            "ok": False,
            "error": "Es necesario aceptar los Términos y la Política de Privacidad conforme a la Ley 1581 para continuar.",
        }), 400

    ip_remota = cliente_ip()

    # 1. Registrar evidencia legal inmutable para auditorías de la SIC
    try:
        registrar_consentimiento_legal(
            titular_nombre=nombre,
            titular_identificador=email,
            rol_titular="Prospecto Negocio (Lead Landing)",
            formulario_origen="Landing Page · Comienza tu experiencia (Wizard 3 pasos)",
            acepto_terminos=acepto_terminos,
            acepto_privacidad=acepto_privacidad,
            acepto_cookies=True,
            negocio_nombre=negocio,
            ip_origen=ip_remota,
            user_agent=request.headers.get("User-Agent", ""),
            url_origen=request.url,
            metodo_aceptacion="Doble casilla de verificación expresa previa al envío de formulario",
            datos_recolectados=["nombre", "negocio", "email", "telefono", "tipo_negocio", "profesionales"],
        )
    except Exception as e_leg:
        print(f"[Aviso Legal Contacto] No se pudo registrar auditoría: {e_leg}")

    # 2. Despachar correo directo a sqxsolutionstech@gmail.com
    ok_correo, msg_correo = enviar_correo_lead_contacto({
        "nombre": nombre,
        "negocio": negocio,
        "email": email,
        "telefono": telefono,
        "tipo_negocio": tipo_negocio,
        "profesionales": profesionales,
        "ip": ip_remota,
    })

    return jsonify({
        "ok": True,
        "correo_enviado": ok_correo,
        "mensaje": "¡Gracias por contactarnos! Tu información fue enviada con éxito. Un asesor de Turnix se comunicará contigo en menos de 24 horas.",
        "detalle": msg_correo,
    }), 200


