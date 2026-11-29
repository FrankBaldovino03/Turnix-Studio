"""Rutas de autenticación blindadas: registro, login con tokens HMAC-SHA256, rate-limiting y verificación OTP."""
import hmac
import re
import secrets
import threading
import time
from flask import Blueprint, jsonify, request
from config.db import DB_POOL
from config.security import (
    adjuntar_cookie_sesion,
    cliente_ip,
    crear_token_sesion,
    limpiar_fallos_login,
    obtener_sesion_request,
    registrar_fallo_login,
    sanitizar_texto,
    verificar_bloqueo_login,
    verificar_rate_limit,
)
from services.auth_service import (
    actualizar_password_db,
    actualizar_perfil_trabajador_db,
    autenticar_establecimiento_db,
    autenticar_trabajador_db,
    cargar_panel_trabajador_db,
    guardar_codigo_verificacion_db,
    registrar_establecimiento_db,
    usuario_disponible_db,
)
from services.legal_service import registrar_consentimiento_legal
from services.mail_service import (
    enviar_correo_clave_temporal,
    enviar_correo_codigo_registro,
)

auth_bp = Blueprint("auth", __name__)

_REG_CODES = {}
_REG_CODES_LOCK = threading.Lock()
_RESET_CODES = {}
_RESET_CODES_LOCK = threading.Lock()


@auth_bp.post("/api/auth/registro")
def auth_registro_supabase():
    if not verificar_rate_limit("auth_registro", max_reqs=10, ventana_sec=300.0):
        return jsonify(ok=False, error="Demasiadas solicitudes de registro. Intenta de nuevo en unos minutos."), 429
    payload = request.get_json(silent=True) or {}
    if not payload.get("aceptoTerminos") or not payload.get("aceptoPrivacidad"):
        return jsonify(
            ok=False,
            error="Para registrarte es obligatorio aceptar los Términos y Condiciones y la Política de Tratamiento de Datos Personales (Ley 1581 de 2012).",
        ), 400
    ok, res = registrar_establecimiento_db(payload)
    if not ok or not isinstance(res, dict):
        return jsonify(ok=False, error=str(res)), 400

    est_id_new = str(res.get("id_establecimiento") or "")
    try:
        registrar_consentimiento_legal(
            titular_nombre=str(res.get("nombre") or payload.get("nombre") or ""),
            titular_identificador=str(res.get("email") or payload.get("email") or ""),
            rol_titular="propietario_negocio",
            formulario_origen="registro_negocio",
            acepto_terminos=True,
            acepto_privacidad=True,
            acepto_cookies=True,
            id_establecimiento=est_id_new,
            negocio_nombre=str(res.get("nombre") or ""),
            ip_origen=cliente_ip(),
            user_agent=request.headers.get("User-Agent", ""),
            url_origen=request.headers.get("Referer", "/registro"),
            metodo_aceptacion="Doble casilla independiente de verificación expresa (Opt-in) + Código OTP por correo",
            datos_recolectados=["nombre_empresa", "correo", "ciudad", "telefono_whatsapp", "categoria"],
        )
    except Exception:
        pass

    token = crear_token_sesion("admin", id_est=est_id_new)
    body = {"ok": True, "user": res}
    if request.headers.get("X-Turnix-Client", "").strip().lower() == "mobile":
        body["token"] = token
    resp = jsonify(body)
    return adjuntar_cookie_sesion(resp, token)


@auth_bp.post("/api/auth/login")
def auth_login_supabase():
    """Valida en paralelo si el acceso corresponde a Administrador (local) o a un Trabajador del equipo."""
    payload = request.get_json(silent=True) or {}
    ident = sanitizar_texto(payload.get("identificador") or payload.get("email"), max_len=160)
    pw = str(payload.get("password") or "").strip()[:160]
    if not ident or not pw:
        return jsonify(ok=False, error="Ingresa tu nombre de usuario o correo y tu contraseña."), 400

    bloqueado, seg_rest = verificar_bloqueo_login(ident)
    if bloqueado:
        return jsonify(
            ok=False,
            error=f"Demasiados intentos fallidos. Por seguridad, espera {max(1, seg_rest // 60)} min ({seg_rest}s) antes de volver a intentar.",
        ), 429

    # Ejecutar validación de Administrador y Trabajador en paralelo para respuesta instantánea
    f_admin = DB_POOL.submit(autenticar_establecimiento_db, ident, pw)
    f_trab = DB_POOL.submit(autenticar_trabajador_db, ident, pw)

    es_mobile = request.headers.get("X-Turnix-Client", "").strip().lower() == "mobile"

    ok_admin, res_admin = f_admin.result()
    if ok_admin and isinstance(res_admin, dict):
        limpiar_fallos_login(ident)
        est_id = str((res_admin.get("user") or {}).get("id_establecimiento") or "")
        token = crear_token_sesion("admin", id_est=est_id)
        body_admin = {"ok": True, "rol": "admin", "user": res_admin.get("user"), "store": res_admin.get("store")}
        if es_mobile:
            body_admin["token"] = token
        resp = jsonify(body_admin)
        return adjuntar_cookie_sesion(resp, token)

    ok_trab, res_trab = f_trab.result()
    if ok_trab and isinstance(res_trab, dict):
        limpiar_fallos_login(ident)
        tr = res_trab.get("trabajador") or {}
        token = crear_token_sesion(
            "trabajador",
            id_est=str(tr.get("id_establecimiento") or ""),
            id_esp=str(tr.get("id_especialista") or ""),
        )
        body_trab = {"ok": True, "rol": "trabajador", **res_trab}
        if es_mobile:
            body_trab["token"] = token
        resp = jsonify(body_trab)
        return adjuntar_cookie_sesion(resp, token)

    registrar_fallo_login(ident)

    # Si coincidió el correo/nombre del admin pero contraseña incorrecta, devolver ese error específico
    if "contraseña incorrecta" in str(res_admin).lower():
        return jsonify(ok=False, error=str(res_admin)), 401
    if "inactiva" in str(res_trab).lower():
        return jsonify(ok=False, error=str(res_trab)), 401
    return jsonify(ok=False, error="Usuario/correo o contraseña incorrectos."), 401


@auth_bp.post("/api/auth/login-trabajador")
def auth_login_trabajador():
    payload = request.get_json(silent=True) or {}
    nombre = sanitizar_texto(payload.get("nombre"), max_len=140)
    num_doc = str(payload.get("numDoc") or payload.get("cc") or "").strip()[:40]
    if not nombre or not num_doc:
        return jsonify(ok=False, error="Ingresa tu nombre completo y tu número de CC."), 400
    bloqueado, seg_rest = verificar_bloqueo_login(nombre)
    if bloqueado:
        return jsonify(ok=False, error=f"Demasiados intentos fallidos. Espera {seg_rest}s."), 429
    ok, res = autenticar_trabajador_db(nombre, num_doc)
    if not ok or not isinstance(res, dict):
        registrar_fallo_login(nombre)
        return jsonify(ok=False, error=str(res)), 401
    limpiar_fallos_login(nombre)
    tr = res.get("trabajador") or {}
    token = crear_token_sesion(
        "trabajador",
        id_est=str(tr.get("id_establecimiento") or ""),
        id_esp=str(tr.get("id_especialista") or ""),
    )
    body_t = {"ok": True, **res}
    if request.headers.get("X-Turnix-Client", "").strip().lower() == "mobile":
        body_t["token"] = token
    resp = jsonify(body_t)
    return adjuntar_cookie_sesion(resp, token)


@auth_bp.post("/api/auth/logout")
def auth_logout():
    resp = jsonify(ok=True)
    resp.delete_cookie("turnix_session", path="/")
    return resp


@auth_bp.get("/api/trabajador/panel")
def trabajador_panel_load():
    sesion = obtener_sesion_request()
    if not sesion or sesion.get("rol") not in ("trabajador", "admin"):
        return jsonify(ok=False, error="Sesión requerida."), 401
    id_est = str(sesion.get("est") or "").strip()
    id_esp = str(sesion.get("esp") or "").strip()
    nombre = request.args.get("nombre", "").strip()
    num_doc = request.args.get("numDoc", "").strip()
    if sesion.get("rol") == "admin" and not id_esp:
        id_esp = request.args.get("id_especialista", "").strip()
    if not id_est:
        return jsonify(ok=False, deleted=True, error="Sesión inválida."), 404
    data = cargar_panel_trabajador_db(id_est=id_est, id_esp=id_esp, nombre=nombre, num_doc=num_doc)
    if not data:
        return jsonify(ok=False, deleted=True, error="Trabajador no encontrado o inactivo."), 404
    return jsonify({"ok": True, **data})


@auth_bp.post("/api/trabajador/perfil")
def trabajador_actualizar_perfil():
    sesion = obtener_sesion_request()
    if not sesion or sesion.get("rol") not in ("trabajador", "admin"):
        return jsonify(ok=False, error="Sesión requerida."), 401
    payload = request.get_json(silent=True) or {}
    id_esp = str(payload.get("id_especialista") or "").strip()
    if sesion.get("rol") == "trabajador":
        if not sesion.get("esp") or (id_esp and id_esp != sesion["esp"]):
            return jsonify(ok=False, error="No autorizado para modificar otro perfil."), 403
        id_esp = str(sesion["esp"])
    telefono = sanitizar_texto(payload.get("telefono"), max_len=24) if "telefono" in payload else None
    correo = sanitizar_texto(payload.get("correo"), max_len=140) if "correo" in payload else None
    foto = str(payload.get("foto") or "").strip() if "foto" in payload else None
    ok, msg = actualizar_perfil_trabajador_db(id_esp, telefono=telefono, correo=correo, foto=foto)
    if not ok:
        return jsonify(ok=False, error=msg), 400
    if payload.get("aceptoTerminos") and payload.get("aceptoPrivacidad"):
        try:
            registrar_consentimiento_legal(
                titular_nombre=sanitizar_texto(payload.get("nombre") or "Especialista", max_len=140),
                titular_identificador=telefono or correo or id_esp,
                rol_titular="especialista",
                formulario_origen="perfil_especialista",
                acepto_terminos=True,
                acepto_privacidad=True,
                acepto_cookies=True,
                id_establecimiento=str(sesion.get("est") if sesion else ""),
                negocio_nombre=sanitizar_texto(payload.get("negocio") or "Turnix", max_len=140),
                ip_origen=cliente_ip(),
                user_agent=request.headers.get("User-Agent", ""),
                url_origen=request.headers.get("Referer", "/trabajador"),
                metodo_aceptacion="Doble casilla independiente de verificación expresa (Opt-in) en Mi Perfil",
                datos_recolectados=["telefono_whatsapp", "correo_opcional"],
            )
        except Exception:
            pass
    return jsonify(ok=True, mensaje=msg)


@auth_bp.get("/api/auth/check-usuario")
def auth_check_usuario():
    usuario = sanitizar_texto(request.args.get("usuario"), max_len=80)
    excluir_esp = str(request.args.get("excluirEsp") or "").strip()
    if not usuario or re.search(r"\s", usuario):
        return jsonify(ok=True, disponible=False, error="El nombre de usuario no puede contener espacios.")
    disp = usuario_disponible_db(usuario, excluir_id_esp=excluir_esp)
    return jsonify(ok=True, disponible=disp)


@auth_bp.post("/api/auth/enviar-codigo")
def auth_enviar_codigo():
    if not verificar_rate_limit("enviar_codigo", max_reqs=6, ventana_sec=300.0):
        return jsonify(ok=False, error="Has solicitado demasiados códigos. Espera unos minutos."), 429
    payload = request.get_json(silent=True) or {}
    email = str(payload.get("email") or "").strip()
    nombre = sanitizar_texto(payload.get("nombre"), max_len=120)
    if not email or not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        return jsonify(ok=False, error="Ingresa un correo electrónico válido."), 400

    codigo = f"{secrets.randbelow(900000) + 100000}"
    ok, detail = enviar_correo_codigo_registro(email, nombre, codigo)
    if not ok:
        return jsonify(ok=False, error=f"No se pudo enviar el correo de confirmación: {detail}"), 500

    guardar_codigo_verificacion_db(email, "registro", codigo, minutos=10)
    with _REG_CODES_LOCK:
        _REG_CODES[email.lower()] = {"codigo": codigo, "expira": time.time() + 600, "intentos": 0}
    return jsonify(ok=True, mensaje="Código de confirmación enviado a tu correo.")


@auth_bp.post("/api/auth/verificar-codigo")
def auth_verificar_codigo():
    payload = request.get_json(silent=True) or {}
    email = str(payload.get("email") or "").strip().lower()
    codigo = re.sub(r"\D", "", str(payload.get("codigo") or ""))
    if not email or len(codigo) != 6:
        return jsonify(ok=False, error="Ingresa el código de 6 dígitos enviado a tu correo."), 400

    with _REG_CODES_LOCK:
        item = _REG_CODES.get(email)
        if not item:
            return jsonify(ok=False, error="No hay un código activo para este correo. Solicita uno nuevo."), 400
        if time.time() > item["expira"]:
            _REG_CODES.pop(email, None)
            return jsonify(ok=False, error="El código ha expirado. Pulsa «Reenviar código» para recibir uno nuevo."), 400
        if not hmac.compare_digest(str(item["codigo"]), codigo):
            item["intentos"] = int(item.get("intentos") or 0) + 1
            if item["intentos"] >= 5:
                _REG_CODES.pop(email, None)
                return jsonify(ok=False, error="Demasiados intentos incorrectos. Solicita un nuevo código."), 429
            return jsonify(ok=False, error="Código incorrecto. Revisa tu correo e inténtalo nuevamente."), 400
        _REG_CODES.pop(email, None)

    return jsonify(ok=True)


@auth_bp.post("/api/auth/olvide-clave")
def auth_olvide_clave():
    if not verificar_rate_limit("olvide_clave", max_reqs=6, ventana_sec=300.0):
        return jsonify(ok=False, error="Has solicitado demasiados códigos. Espera unos minutos."), 429
    payload = request.get_json(silent=True) or {}
    email = str(payload.get("email") or "").strip()
    nombre = sanitizar_texto(payload.get("nombre"), max_len=120)
    if not email or not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        return jsonify(ok=False, error="Ingresa un correo electrónico válido."), 400

    codigo = f"{secrets.randbelow(900000) + 100000}"
    ok, detail = enviar_correo_clave_temporal(email, nombre, codigo)
    if not ok:
        return jsonify(ok=False, error=f"No se pudo enviar el código de recuperación: {detail}"), 500

    guardar_codigo_verificacion_db(email, "recuperar_clave", codigo, minutos=10)
    with _RESET_CODES_LOCK:
        _RESET_CODES[email.lower()] = {"codigo": codigo, "expira": time.time() + 600, "verificado": False, "intentos": 0}
    return jsonify(ok=True, mensaje="Código de 6 dígitos enviado a tu correo.")


@auth_bp.post("/api/auth/verificar-codigo-clave")
def auth_verificar_codigo_clave():
    payload = request.get_json(silent=True) or {}
    email = str(payload.get("email") or "").strip().lower()
    codigo = re.sub(r"\D", "", str(payload.get("codigo") or ""))
    if not email or len(codigo) != 6:
        return jsonify(ok=False, error="Ingresa el código de 6 dígitos enviado a tu correo."), 400

    with _RESET_CODES_LOCK:
        item = _RESET_CODES.get(email)
        if not item:
            return jsonify(ok=False, error="No hay un código activo para este correo. Solicita uno nuevo."), 400
        if time.time() > item["expira"]:
            _RESET_CODES.pop(email, None)
            return jsonify(ok=False, error="El código ha expirado. Solicita uno nuevo."), 400
        if not hmac.compare_digest(str(item["codigo"]), codigo):
            item["intentos"] = int(item.get("intentos") or 0) + 1
            if item["intentos"] >= 5:
                _RESET_CODES.pop(email, None)
                return jsonify(ok=False, error="Demasiados intentos incorrectos. Solicita un nuevo código."), 429
            return jsonify(ok=False, error="Código incorrecto. Revisa tu correo e inténtalo nuevamente."), 400
        item["verificado"] = True

    return jsonify(ok=True, mensaje="Código verificado.")


@auth_bp.post("/api/auth/restablecer-clave")
def auth_restablecer_clave():
    payload = request.get_json(silent=True) or {}
    email = str(payload.get("email") or "").strip().lower()
    codigo = re.sub(r"\D", "", str(payload.get("codigo") or ""))
    nueva_clave = str(payload.get("nuevaClave") or "")
    if not email or len(codigo) != 6:
        return jsonify(ok=False, error="Código de verificación inválido."), 400
    if len(nueva_clave) < 6:
        return jsonify(ok=False, error="La nueva contraseña debe tener al menos 6 caracteres."), 400

    with _RESET_CODES_LOCK:
        item = _RESET_CODES.get(email)
        if not item or not item.get("verificado") or not hmac.compare_digest(str(item["codigo"]), codigo):
            return jsonify(ok=False, error="Debes verificar el código de 6 dígitos primero."), 400
        if time.time() > item["expira"]:
            _RESET_CODES.pop(email, None)
            return jsonify(ok=False, error="La contraseña temporal ha expirado. Solicita una nueva."), 400
        _RESET_CODES.pop(email, None)

    actualizar_password_db(email, nueva_clave)
    return jsonify(ok=True, mensaje="Contraseña actualizada correctamente.")

