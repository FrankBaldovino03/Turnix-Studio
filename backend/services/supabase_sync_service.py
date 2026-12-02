"""Sincronización y persistencia completa de Turnix con Supabase (21 tablas) optimizada en paralelo."""
from __future__ import annotations

import hashlib
import json
import re
import threading
import time
import unicodedata
import uuid
from datetime import datetime, timedelta, timezone
from werkzeug.security import check_password_hash, generate_password_hash

from config.db import DB_POOL, get_db
from config.security import limpiar_filtro_ilike

_SYNC_LOCK = threading.Lock()
_CACHE_LOCK = threading.Lock()
_STORE_CACHE: dict[str, tuple[float, dict]] = {}
_WORKER_CACHE: dict[str, tuple[float, dict]] = {}
_SECTION_HASHES: dict[str, dict[str, str]] = {}
_ID_MAPS: dict[str, dict[str, dict]] = {}
_CACHE_TTL_SEC = 2.5


def _hash_obj(obj) -> str:
    try:
        raw = json.dumps(obj, sort_keys=True, ensure_ascii=False, default=str)
    except Exception:
        raw = str(obj)
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()


def invalidar_cache_negocio(est_id: str = "") -> None:
    with _CACHE_LOCK:
        if est_id:
            _STORE_CACHE.pop(str(est_id), None)
            _WORKER_CACHE.clear()
        else:
            _STORE_CACHE.clear()
            _WORKER_CACHE.clear()


def _norm(txt: str) -> str:
    s = unicodedata.normalize("NFD", str(txt or "").lower())
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", " ", s).strip()


def _slugify(nombre: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", _norm(nombre)).strip("-")
    return s or "mi-negocio"


def _tel_co(raw: str) -> str:
    d = re.sub(r"\D", "", str(raw or ""))
    if not d:
        return ""
    if d.startswith("57") and len(d) >= 12:
        return f"+{d[:12]}"
    return f"+57{d[-10:]}"


def _safe_date(val: str | None, default_iso: str | None = None) -> str | None:
    s = str(val or "").strip()[:10]
    if re.match(r"^\d{4}-\d{2}-\d{2}$", s):
        return s
    return default_iso


def _es_uuid_valido(val: str | None) -> bool:
    try:
        uuid.UUID(str(val or "").strip())
        return True
    except Exception:
        return False


def _id_cita_uuid(est_id: str, ct: dict) -> str:
    raw_id = str(ct.get("id") or "").strip()
    if _es_uuid_valido(raw_id):
        return raw_id
    semilla = raw_id or (
        f"{_safe_date(ct.get('fecha'), '')}|{_safe_time(ct.get('hora'), '09:00:00')}|"
        f"{_norm(ct.get('cliente') or '')}|{_norm(ct.get('servicio') or '')}|{_norm(ct.get('especialista') or '')}"
    )
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"turnix-cita::{est_id}::{semilla}"))


def _build_cita_row(
    est_id: str,
    ct: dict,
    hoy_iso: str,
    cli_map: dict | None = None,
    esp_map: dict | None = None,
    srv_map: dict | None = None,
) -> dict:
    estados_validos = {"agendada", "progreso", "completada", "pagada", "cancelada"}
    est_c = str(ct.get("estado") or "agendada").strip().lower()
    if est_c not in estados_validos:
        est_c = "agendada"
    precio = float(ct.get("precio") or 0)
    com_pct = float(ct.get("comisionPct") if ct.get("comisionPct") is not None else 40)
    com_val = round(precio * (com_pct / 100.0))
    t10 = re.sub(r"\D", "", str(ct.get("telefono") or ""))[-10:]
    cod_raw = str(ct.get("codigoReserva") or "").strip()
    if not cod_raw:
        cid_raw = str(ct.get("id") or "").strip()
        cod_raw = f"TX-{cid_raw[-5:]}" if cid_raw else "TX-0000"
    metodo_raw = str(ct.get("metodoPago") or "").strip()[:30] or None
    return {
        "id_cita": _id_cita_uuid(est_id, ct),
        "id_establecimiento": est_id,
        "id_cliente": (cli_map or {}).get(t10),
        "id_especialista": (esp_map or {}).get(_norm(ct.get("especialista") or "")),
        "id_servicio": (srv_map or {}).get(_norm(ct.get("servicio") or "")),
        "cliente_nombre": str(ct.get("cliente") or "Cliente").strip()[:160] or "Cliente",
        "cliente_telefono": str(ct.get("telefono") or "").strip()[:30],
        "cliente_correo": str(ct.get("correo") or "").strip()[:180],
        "wa_jid": str(ct.get("waJid") or "").strip()[:120],
        "especialista_nombre": str(ct.get("especialista") or "").strip()[:140],
        "servicio_nombre": str(ct.get("servicio") or "Servicio").strip()[:150] or "Servicio",
        "codigo_reserva": cod_raw[:30],
        "fecha": _safe_date(ct.get("fecha"), hoy_iso),
        "hora_inicio": _safe_time(ct.get("hora"), "09:00:00"),
        "hora_fin": _safe_time(ct.get("horaFin") or ct.get("hora"), "09:45:00"),
        "valor_total": precio,
        "comision_pct": com_pct,
        "comision_valor": com_val,
        "metodo_pago": metodo_raw,
        "estado": est_c,
        "origen": str(ct.get("origen") or "panel").strip()[:20] or "panel",
        "nomina_cerrada": bool(ct.get("nominaCerrada")),
        "notas": str(ct.get("notas") or ""),
    }


def guardar_cita_directa_supabase(
    est_id: str,
    cita: dict,
    cliente: dict | None = None,
    email_negocio: str = "",
) -> bool:
    """Persiste inmediatamente una cita (enlace público o WhatsApp) en Supabase usando upsert sin borrar ninguna cita."""
    if not isinstance(cita, dict):
        return False
    try:
        db = get_db()
        eid = str(est_id or "").strip()
        if not eid and email_negocio:
            res_e = (
                db.table("establecimientos")
                .select("id_establecimiento")
                .ilike("correo", str(email_negocio).strip())
                .limit(1)
                .execute()
            )
            if res_e.data:
                eid = str(res_e.data[0]["id_establecimiento"])
        if not eid:
            return False

        hoy_iso = datetime.now(timezone(timedelta(hours=-5))).date().isoformat()
        id_maps = _ID_MAPS.get(eid) or {}
        row = _build_cita_row(
            eid,
            cita,
            hoy_iso,
            cli_map=id_maps.get("cli"),
            esp_map=id_maps.get("esp"),
            srv_map=id_maps.get("srv"),
        )
        db.table("citas").upsert(row, on_conflict="id_cita").execute()

        # Si viene cliente nuevo, asegurarlo también en tabla clientes si no existe por teléfono
        if isinstance(cliente, dict) and cliente.get("nombre"):
            tel_c = str(cliente.get("telefono") or "").strip()[:30]
            try:
                existe_cli = False
                if tel_c:
                    q_cli = (
                        db.table("clientes")
                        .select("id_cliente")
                        .eq("id_establecimiento", eid)
                        .eq("telefono_whatsapp", tel_c)
                        .limit(1)
                        .execute()
                    )
                    existe_cli = bool(q_cli.data)
                if not existe_cli:
                    db.table("clientes").insert({
                        "id_establecimiento": eid,
                        "nombre": str(cliente.get("nombre") or "Cliente")[:160],
                        "correo": str(cliente.get("correo") or "-")[:180],
                        "telefono_whatsapp": tel_c,
                        "wa_jid": str(cliente.get("waJid") or "")[:120],
                        "fecha_ultimo_servicio": _safe_date(cliente.get("ultima"), hoy_iso),
                    }).execute()
            except Exception:
                pass

        with _SYNC_LOCK:
            (_SECTION_HASHES.get(eid) or {}).pop("citas", None)
        invalidar_cache_negocio(eid)
        return True
    except Exception as e:
        print(f"[Supabase] Error guardando cita directa: {e}")
        return False


def _safe_time(val: str | None, default_t: str = "09:00:00") -> str:
    s = str(val or "").strip()
    m = re.match(r"^(\d{1,2}):(\d{2})(?::(\d{2}))?$", s)
    if not m:
        return default_t
    h = min(23, max(0, int(m.group(1))))
    mi = min(59, max(0, int(m.group(2))))
    se = min(59, max(0, int(m.group(3) or 0)))
    return f"{h:02d}:{mi:02d}:{se:02d}"


def _time_hhmm(val: str | None) -> str:
    s = str(val or "").strip()
    return s[:5] if len(s) >= 5 else s


# =============================================================================
# 1. CÓDIGOS DE VERIFICACIÓN (Registro y Recuperar Contraseña)
# =============================================================================
def guardar_codigo_verificacion_db(correo: str, proposito: str, codigo: str, minutos: int = 10) -> bool:
    try:
        db = get_db()
        email = correo.strip().lower()
        expira = (datetime.now(timezone.utc) + timedelta(minutes=minutos)).isoformat()
        db.table("codigos_verificacion").delete().eq("correo", email).eq("proposito", proposito).execute()
        db.table("codigos_verificacion").insert({
            "correo": email,
            "proposito": proposito,
            "codigo": codigo,
            "verificado": False,
            "expira_en": expira,
        }).execute()
        return True
    except Exception as e:
        print(f"[Supabase] Error guardando codigo_verificacion: {e}")
        return False


def verificar_codigo_db(correo: str, proposito: str, codigo: str, marcar_verificado: bool = False, consumir: bool = False) -> tuple[bool, str]:
    try:
        db = get_db()
        email = correo.strip().lower()
        res = (
            db.table("codigos_verificacion")
            .select("*")
            .eq("correo", email)
            .eq("proposito", proposito)
            .order("creado_en", desc=True)
            .limit(1)
            .execute()
        )
        rows = res.data or []
        if not rows:
            return False, "No hay un código activo para este correo. Solicita uno nuevo."
        row = rows[0]
        exp_dt = datetime.fromisoformat(str(row["expira_en"]).replace("Z", "+00:00"))
        if datetime.now(timezone.utc) > exp_dt:
            db.table("codigos_verificacion").delete().eq("id_codigo", row["id_codigo"]).execute()
            return False, "El código ha expirado. Solicita uno nuevo."
        if str(row["codigo"]).strip() != str(codigo).strip():
            return False, "Código incorrecto. Revisa tu correo e inténtalo nuevamente."
        if consumir:
            db.table("codigos_verificacion").delete().eq("id_codigo", row["id_codigo"]).execute()
        elif marcar_verificado:
            db.table("codigos_verificacion").update({"verificado": True}).eq("id_codigo", row["id_codigo"]).execute()
        return True, "OK"
    except Exception as e:
        print(f"[Supabase] Error verificando codigo_verificacion: {e}")
        return False, "Error verificando el código en la base de datos."


# =============================================================================
# 2. AUTENTICACIÓN: REGISTRO, LOGIN Y CAMBIO DE CONTRASEÑA EN SUPABASE
# =============================================================================
def _buscar_establecimiento(identificador: str = "", id_est: str = "", telefono: str = "") -> dict | None:
    db = get_db()
    if id_est:
        r = db.table("establecimientos").select("*").eq("id_establecimiento", id_est).limit(1).execute()
        return r.data[0] if r.data else None
    ident = limpiar_filtro_ilike(identificador)
    if ident:
        # Si tiene @ buscar primero por correo; si no, primero por nombre (ahorra 1 RTT)
        if "@" in ident:
            r = db.table("establecimientos").select("*").ilike("correo", ident).limit(1).execute()
            if r.data:
                return r.data[0]
            r2 = db.table("establecimientos").select("*").ilike("nombre", ident).limit(1).execute()
            return r2.data[0] if r2.data else None
        else:
            r = db.table("establecimientos").select("*").ilike("nombre", ident).limit(1).execute()
            if r.data:
                return r.data[0]
            r2 = db.table("establecimientos").select("*").ilike("correo", ident).limit(1).execute()
            return r2.data[0] if r2.data else None
    tel = _tel_co(telefono)
    if tel:
        r3 = db.table("establecimientos").select("*").eq("telefono_whatsapp_business", tel).limit(1).execute()
        if r3.data:
            return r3.data[0]
    return None


_EST_EXISTS_CACHE: dict[str, tuple[float, bool]] = {}


def establecimiento_existe_db(id_est: str = "", email: str = "") -> bool:
    """Verifica ultra-rápido si el establecimiento sigue existiendo en Supabase (solo columna id_establecimiento + caché 3s)."""
    try:
        id_clean = str(id_est or "").strip()
        email_clean = str(email or "").strip()
        if not id_clean and not email_clean:
            return False
        ck = id_clean or email_clean.lower()
        now_ts = time.time()
        with _CACHE_LOCK:
            c = _EST_EXISTS_CACHE.get(ck)
            if c and (now_ts - c[0]) < 3.0:
                return c[1]
        db = get_db()
        if id_clean:
            r = db.table("establecimientos").select("id_establecimiento").eq("id_establecimiento", id_clean).limit(1).execute()
            existe = bool(r.data)
        else:
            r = db.table("establecimientos").select("id_establecimiento").ilike("correo", email_clean).limit(1).execute()
            existe = bool(r.data)
        with _CACHE_LOCK:
            _EST_EXISTS_CACHE[ck] = (now_ts, existe)
            if not existe and id_clean:
                _STORE_CACHE.pop(id_clean, None)
        return existe
    except Exception as e:
        print(f"[Supabase] Error verificando existencia: {e}")
        return True


def registrar_establecimiento_db(datos: dict) -> tuple[bool, dict | str]:
    try:
        db = get_db()
        nombre = str(datos.get("nombre") or "").strip()
        correo = str(datos.get("email") or datos.get("correo") or "").strip().lower()
        password = str(datos.get("password") or "")
        ciudad = str(datos.get("ciudad") or "").strip()
        telefono = _tel_co(datos.get("telefono") or "")
        vertical = str(datos.get("vertical") or "Barbería").strip()
        logo = str(datos.get("logo") or "")

        if not nombre or not correo:
            return False, "Nombre de empresa y correo son obligatorios."

        # Verificar duplicado por correo
        prev = db.table("establecimientos").select("id_establecimiento").ilike("correo", correo).limit(1).execute()
        if prev.data:
            return False, "Ya existe una cuenta registrada con este correo electrónico."

        # Generar slug único
        base_slug = _slugify(nombre)
        slug = base_slug
        suf = 1
        while db.table("establecimientos").select("id_establecimiento").eq("slug", slug).limit(1).execute().data:
            suf += 1
            slug = f"{base_slug}-{suf}"

        pw_hash = generate_password_hash(password) if password else generate_password_hash(f"turnix-{correo}")
        row_insert = {
            "nombre": nombre,
            "slug": slug,
            "correo": correo,
            "password_hash": pw_hash,
            "tipo_negocio": vertical,
            "ciudad": ciudad,
            "telefono_whatsapp_business": telefono or "+570000000000",
            "logo_url": logo,
            "tema_config": {"colorTema": "purple", "apariencia": "auto", "modoConfirmacionEnlace": "libre"},
        }
        ins = db.table("establecimientos").insert(row_insert).execute()
        if not ins.data:
            return False, "No se pudo crear el establecimiento en Supabase."
        est = ins.data[0]
        est_id = est["id_establecimiento"]

        hoy = datetime.now().date()
        db.table("suscripciones").upsert({
            "id_establecimiento": est_id,
            "plan_actual": "Prueba gratuita",
            "estado": "prueba",
            "fecha_inicio": hoy.isoformat(),
            "fecha_fin": (hoy + timedelta(days=14)).isoformat(),
        }).execute()
        db.table("nomina_config").upsert({
            "id_establecimiento": est_id,
            "frecuencia": "Quincenal",
            "fecha_inicio_periodo": hoy.isoformat(),
            "configurada": False,
        }).execute()

        return True, {
            "id_establecimiento": est_id,
            "nombre": est["nombre"],
            "usuario": est["nombre"],
            "slug": est["slug"],
            "email": est["correo"],
            "ciudad": est["ciudad"],
            "telefono": est["telefono_whatsapp_business"],
            "vertical": est["tipo_negocio"],
            "logo": est.get("logo_url") or "",
            "fechaRegistro": hoy.isoformat(),
        }
    except Exception as e:
        print(f"[Supabase] Error en registrar_establecimiento_db: {e}")
        return False, str(e)


def autenticar_establecimiento_db(identificador: str, password: str) -> tuple[bool, dict | str]:
    try:
        est = _buscar_establecimiento(identificador=identificador)
        if not est:
            return False, "No encontramos una cuenta registrada con ese nombre de empresa o correo."
        if not check_password_hash(est.get("password_hash") or "", password):
            return False, "Contraseña incorrecta."
        cargado = cargar_store_desde_supabase(est)
        return True, cargado
    except Exception as e:
        print(f"[Supabase] Error en autenticar_establecimiento_db: {e}")
        return False, str(e)


def actualizar_password_db(correo: str, nueva_clave: str) -> tuple[bool, str]:
    try:
        db = get_db()
        email = correo.strip().lower()
        est = _buscar_establecimiento(identificador=email)
        if not est:
            return False, "No encontramos una cuenta registrada con ese correo."
        db.table("establecimientos").update({
            "password_hash": generate_password_hash(nueva_clave),
            "actualizado_en": datetime.now(timezone.utc).isoformat(),
        }).eq("id_establecimiento", est["id_establecimiento"]).execute()
        return True, "Contraseña actualizada en Supabase."
    except Exception as e:
        print(f"[Supabase] Error en actualizar_password_db: {e}")
        return False, str(e)


# =============================================================================
# 3. SINCRONIZACIÓN COMPLETA DEL STORE → TABLAS DE SUPABASE
# =============================================================================
def sincronizar_store_a_supabase(user_data: dict, store_data: dict) -> str | None:
    """Persiste el estado completo del negocio en las 21 tablas relacionales de Supabase."""
    if not user_data or not store_data:
        return None
    with _SYNC_LOCK:
        try:
            db = get_db()
            est = _buscar_establecimiento(
                id_est=str(user_data.get("id_establecimiento") or ""),
                identificador=str(user_data.get("email") or user_data.get("nombre") or ""),
            )
            if not est:
                # Si la cuenta fue eliminada de Supabase, NUNCA recrearla desde localStorage
                return None
            cfg = store_data.get("configuracion") or {}
            tel = _tel_co(user_data.get("telefono") or "") or "+570000000000"

            # Guardar mapa de fotos de servicios dentro de tema_config (JSONB) para persistencia inmediata en Supabase
            srv_photos_map = {}
            for s in (store_data.get("servicios") or []):
                if isinstance(s, dict) and s.get("nombre") and s.get("foto"):
                    srv_photos_map[_norm(s.get("nombre"))] = str(s.get("foto"))

            # El nombre del negocio es inmutable una vez creada la cuenta (no se incluye en UPDATE)
            est_payload = {
                "tipo_negocio": str(user_data.get("vertical") or "Barbería"),
                "ciudad": str(user_data.get("ciudad") or ""),
                "direccion": str(user_data.get("direccion") or cfg.get("direccion") or ""),
                "telefono_whatsapp_business": tel,
                "logo_url": str(user_data.get("logo") or ""),
                "dias_atencion": cfg.get("diasAtencion") or ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"],
                "hora_abre": str(cfg.get("horaAbre") or "08:00 AM"),
                "hora_cierra": str(cfg.get("horaCierra") or "08:00 PM"),
                "turnos": cfg.get("turnos"),
                "excepciones_horario": cfg.get("excepcionesHorario") or [],
                "dias_no_laborables": cfg.get("diasNoLaborables") or [],
                "instagram": str(cfg.get("instagram") or ""),
                "tiktok": str(cfg.get("tiktok") or ""),
                "facebook": str(cfg.get("facebook") or ""),
                "portafolio": cfg.get("portafolio") or [],
                "tema_config": {
                    "colorTema": cfg.get("colorTema") or "purple",
                    "apariencia": cfg.get("apariencia") or "auto",
                    "modoConfirmacionEnlace": cfg.get("modoConfirmacionEnlace") or "libre",
                    "servicePhotos": srv_photos_map,
                },
                "mostrar_precio_enlace": cfg.get("mostrarPrecioEnlace", True) is not False,
                "wizard_completado": bool(store_data.get("wizardDismissed")),
                "actualizado_en": datetime.now(timezone.utc).isoformat(),
            }

            est_id = str(est["id_establecimiento"])
            hoy_iso = datetime.now().date().isoformat()
            prev_h = _SECTION_HASHES.setdefault(est_id, {})
            id_maps = _ID_MAPS.setdefault(est_id, {"esp": {}, "srv": {}, "cli": {}})

            est_hash_data = {k: v for k, v in est_payload.items() if k != "actualizado_en"}
            h_est = _hash_obj(est_hash_data)
            if prev_h.get("est") != h_est:
                db.table("establecimientos").update(est_payload).eq("id_establecimiento", est_id).execute()
                prev_h["est"] = h_est

            # --- Especialistas (upsert seguro con UUID uniforme en todas las filas para evitar PGRST102 y pérdida de datos) ---
            raw_esps = store_data.get("especialistas") or []
            h_esps = _hash_obj(raw_esps)
            esp_map = dict(id_maps.get("esp") or {})
            if prev_h.get("esps") != h_esps or (raw_esps and not esp_map):
                esp_rows = []
                ids_vigentes = set()
                for e in raw_esps:
                    if not e.get("nombre"):
                        continue
                    eid_prev = str(e.get("id") or "").strip()
                    eid_val = (
                        eid_prev
                        if re.match(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$", eid_prev)
                        else str(uuid.uuid4())
                    )
                    ids_vigentes.add(eid_val)
                    row_esp = {
                        "id_especialista": eid_val,
                        "id_establecimiento": est_id,
                        "nombre": str(e.get("nombre")),
                        "usuario": str(e.get("usuario") or "").strip(),
                        "correo": str(e.get("correo") or "").strip().lower(),
                        "tipo_documento": str(e.get("tipoDoc") or "CC"),
                        "numero_documento": str(e.get("numDoc") or ""),
                        "telefono": str(e.get("telefono") or ""),
                        "especialidad": str(e.get("especialidad") or e.get("cargo") or "Especialista"),
                        "foto_url": str(e.get("foto") or ""),
                        "dias_laborales": e.get("diasLaborales") or ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"],
                        "horario_laboral": e.get("turnos"),
                        "calificacion_promedio": float(e.get("calificacion") or 0.0),
                        "activo": e.get("activo", True) is not False,
                    }
                    esp_rows.append(row_esp)
                esp_map = {}
                if esp_rows:
                    res_e = db.table("especialistas").upsert(esp_rows, on_conflict="id_especialista").execute()
                    for r in (res_e.data or []):
                        esp_map[_norm(r["nombre"])] = r["id_especialista"]
                # Eliminar solo especialistas que fueron quitados del equipo
                existentes_e = db.table("especialistas").select("id_especialista").eq("id_establecimiento", est_id).execute().data or []
                for ex in existentes_e:
                    ex_id = str(ex.get("id_especialista") or "")
                    if ex_id and ex_id not in ids_vigentes:
                        db.table("especialistas").delete().eq("id_especialista", ex_id).execute()
                id_maps["esp"] = esp_map
                prev_h["esps"] = h_esps

            # --- Servicios + servicio_especialistas ---
            raw_srvs = store_data.get("servicios") or []
            h_srvs = _hash_obj(raw_srvs)
            srv_map = dict(id_maps.get("srv") or {})
            if prev_h.get("srvs") != h_srvs or (raw_srvs and not srv_map):
                db.table("servicios").delete().eq("id_establecimiento", est_id).execute()
                srv_rows = []
                srv_orig = [s for s in raw_srvs if s.get("nombre")]
                for s in srv_orig:
                    srv_rows.append({
                        "id_establecimiento": est_id,
                        "nombre": str(s.get("nombre")),
                        "categoria": str(s.get("categoria") or "Servicios"),
                        "descripcion": str(s.get("descripcion") or ""),
                        "precio": float(s.get("precio") or 0),
                        "comision_pct": float(s.get("comision") if s.get("comision") is not None else 40),
                        "duracion_minutos": int(s.get("duracion") or 45),
                        "dias_recordatorio": 15,
                        "activo": s.get("activo", True) is not False,
                    })
                srv_map = {}
                if srv_rows:
                    res_s = db.table("servicios").insert(srv_rows).execute()
                    rel_rows = []
                    for orig, ins_s in zip(srv_orig, res_s.data or []):
                        srv_map[_norm(ins_s["nombre"])] = ins_s["id_servicio"]
                        for enom in (orig.get("especialistas") or []):
                            eid = esp_map.get(_norm(enom))
                            if eid:
                                rel_rows.append({"id_servicio": ins_s["id_servicio"], "id_especialista": eid})
                    if rel_rows:
                        db.table("servicio_especialistas").insert(rel_rows).execute()
                id_maps["srv"] = srv_map
                prev_h["srvs"] = h_srvs

            # --- Clientes ---
            raw_clis = store_data.get("clientes") or []
            h_clis = _hash_obj(raw_clis)
            cli_map = dict(id_maps.get("cli") or {})
            if prev_h.get("clis") != h_clis or (raw_clis and not cli_map):
                db.table("clientes").delete().eq("id_establecimiento", est_id).execute()
                cli_rows = []
                for cl in raw_clis:
                    if not cl.get("nombre"):
                        continue
                    cli_rows.append({
                        "id_establecimiento": est_id,
                        "nombre": str(cl.get("nombre")),
                        "correo": str(cl.get("correo") or ""),
                        "telefono_whatsapp": str(cl.get("telefono") or ""),
                        "wa_jid": str(cl.get("waJid") or ""),
                        "fecha_ultimo_servicio": _safe_date(cl.get("ultima")),
                        "fecha_ultimo_recordatorio": _safe_date(cl.get("ultimoRecordatorio")),
                    })
                cli_map = {}
                if cli_rows:
                    res_cl = db.table("clientes").insert(cli_rows).execute()
                    for r in (res_cl.data or []):
                        t10 = re.sub(r"\D", "", str(r.get("telefono_whatsapp") or ""))[-10:]
                        if t10:
                            cli_map[t10] = r["id_cliente"]
                id_maps["cli"] = cli_map
                prev_h["clis"] = h_clis

            # --- Citas (UPSERT seguro: NUNCA hace delete masivo para que ninguna cita se borre jamás) ---
            raw_citas = store_data.get("citas") or []
            h_citas = _hash_obj(raw_citas)
            if prev_h.get("citas") != h_citas:
                citas_rows = [
                    _build_cita_row(
                        est_id,
                        ct,
                        hoy_iso,
                        cli_map=cli_map,
                        esp_map=esp_map,
                        srv_map=srv_map,
                    )
                    for ct in raw_citas
                    if isinstance(ct, dict)
                ]
                if citas_rows:
                    try:
                        db.table("citas").upsert(citas_rows, on_conflict="id_cita").execute()
                    except Exception as e_batch:
                        print(f"[Supabase] Batch upsert citas falló, guardando fila por fila: {e_batch}")
                        for row_c in citas_rows:
                            try:
                                db.table("citas").upsert(row_c, on_conflict="id_cita").execute()
                            except Exception as e_row:
                                print(f"[Supabase] Error guardando cita {row_c.get('id_cita')}: {e_row}")
                prev_h["citas"] = h_citas

            # --- Categorías y Productos ---
            raw_cats_prods = {"cats": store_data.get("categoriasProductos") or [], "prods": store_data.get("productos") or []}
            h_prods = _hash_obj(raw_cats_prods)
            if prev_h.get("prods") != h_prods:
                db.table("productos").delete().eq("id_establecimiento", est_id).execute()
                db.table("productos_categorias").delete().eq("id_establecimiento", est_id).execute()
                cat_nombres = []
                for cat in raw_cats_prods["cats"]:
                    cn = cat.get("nombre") if isinstance(cat, dict) else str(cat)
                    cn = str(cn or "").strip()
                    if cn and cn not in cat_nombres:
                        cat_nombres.append(cn)
                cat_map = {}
                if cat_nombres:
                    res_cat = db.table("productos_categorias").insert(
                        [{"id_establecimiento": est_id, "nombre": n} for n in cat_nombres]
                    ).execute()
                    for r in (res_cat.data or []):
                        cat_map[_norm(r["nombre"])] = r["id_categoria"]

                prod_rows = []
                for p in raw_cats_prods["prods"]:
                    if not p.get("nombre"):
                        continue
                    prod_rows.append({
                        "id_establecimiento": est_id,
                        "id_categoria": cat_map.get(_norm(p.get("categoria") or "")),
                        "nombre": str(p.get("nombre")),
                        "precio": float(p.get("precio") or 0),
                        "costo": float(p.get("costo") or 0),
                        "stock": int(p.get("stock") or 0),
                        "foto_url": str(p.get("foto") or ""),
                        "activo": p.get("activo", True) is not False,
                    })
                if prod_rows:
                    db.table("productos").insert(prod_rows).execute()
                prev_h["prods"] = h_prods

            # --- Ventas de productos ---
            raw_vprods = store_data.get("ventasProductos") or []
            h_vprods = _hash_obj(raw_vprods)
            if prev_h.get("vprods") != h_vprods:
                db.table("ventas_productos").delete().eq("id_establecimiento", est_id).execute()
                vp_rows = []
                for v in raw_vprods:
                    vp_rows.append({
                        "id_establecimiento": est_id,
                        "producto_nombre": str(v.get("producto") or v.get("nombre") or "Producto"),
                        "cantidad": int(v.get("cantidad") or 1),
                        "precio_unitario": float(v.get("precio") or 0),
                        "total": float(v.get("total") or 0),
                        "forma_pago": str(v.get("formaPago") or "Efectivo"),
                        "fecha": _safe_date(v.get("fecha"), hoy_iso),
                    })
                if vp_rows:
                    db.table("ventas_productos").insert(vp_rows).execute()
                prev_h["vprods"] = h_vprods

            # --- Movimientos financieros (sin duplicar mov-cita-) ---
            raw_movs = store_data.get("movimientos") or []
            h_movs = _hash_obj(raw_movs)
            if prev_h.get("movs") != h_movs:
                db.table("movimientos_financieros").delete().eq("id_establecimiento", est_id).execute()
                mov_rows = []
                for m in raw_movs:
                    if m.get("citaId") or str(m.get("id") or "").startswith("mov-cita-"):
                        continue
                    tipo_m = "ingreso" if str(m.get("tipo") or "").lower() == "ingreso" else "gasto"
                    mov_rows.append({
                        "id_establecimiento": est_id,
                        "tipo": tipo_m,
                        "categoria": str(m.get("cat") or m.get("origen") or "Otros"),
                        "concepto": str(m.get("desc") or m.get("concepto") or "Movimiento"),
                        "proveedor": str(m.get("proveedor") or ""),
                        "forma_pago": str(m.get("formaPago") or "Efectivo"),
                        "valor": float(m.get("valor") or m.get("monto") or 0),
                        "fecha": _safe_date(m.get("fecha"), hoy_iso),
                        "recurrente": bool(m.get("recurrente")),
                    })
                if mov_rows:
                    db.table("movimientos_financieros").insert(mov_rows).execute()
                prev_h["movs"] = h_movs

            # --- Aperturas y Cierres de caja ---
            raw_aps = store_data.get("aperturas") or []
            h_aps = _hash_obj(raw_aps)
            if prev_h.get("aps") != h_aps:
                db.table("aperturas_caja").delete().eq("id_establecimiento", est_id).execute()
                ap_rows = []
                ap_seen = set()
                for a in raw_aps:
                    fa = _safe_date(a.get("fecha"))
                    if not fa or fa in ap_seen:
                        continue
                    ap_seen.add(fa)
                    ap_rows.append({
                        "id_establecimiento": est_id,
                        "fecha": fa,
                        "saldo_inicial": float(a.get("saldoInicial") or 0),
                        "hora_apertura": str(a.get("hora") or "08:00"),
                    })
                if ap_rows:
                    db.table("aperturas_caja").insert(ap_rows).execute()
                prev_h["aps"] = h_aps

            raw_cis = store_data.get("cierres") or []
            h_cis = _hash_obj(raw_cis)
            if prev_h.get("cis") != h_cis:
                db.table("cierres_caja").delete().eq("id_establecimiento", est_id).execute()
                ci_rows = []
                ci_seen = set()
                for ci in raw_cis:
                    if ci.get("revertido"):
                        continue
                    fc = _safe_date(ci.get("fecha"))
                    if not fc or fc in ci_seen:
                        continue
                    ci_seen.add(fc)
                    ci_rows.append({
                        "id_establecimiento": est_id,
                        "fecha": fc,
                        "saldo_apertura": float(ci.get("fondo") or 0),
                        "ingresos_totales": float(ci.get("ingresos") or 0),
                        "gastos_totales": float(ci.get("gastos") or 0),
                        "total_digital_cuentas": float(ci.get("digital") or 0),
                        "esperado_efectivo": float(ci.get("esperado") or 0),
                        "contado_efectivo": float(ci.get("contado") or 0),
                        "diferencia_efectivo": float(ci.get("diferencia") or 0),
                        "notas": str(ci.get("notas") or ""),
                        "hora_cierre": str(ci.get("hora") or "20:00"),
                    })
                if ci_rows:
                    db.table("cierres_caja").insert(ci_rows).execute()
                prev_h["cis"] = h_cis

            # --- Nómina ---
            raw_nom = {
                "cfg": store_data.get("nomina") or {},
                "conc": store_data.get("nominaConceptos") or [],
                "hist": store_data.get("nominaHistorial") or [],
            }
            h_nom = _hash_obj(raw_nom)
            if prev_h.get("nom") != h_nom:
                nom = raw_nom["cfg"]
                db.table("nomina_config").upsert({
                    "id_establecimiento": est_id,
                    "frecuencia": str(nom.get("frecuencia") or "Quincenal"),
                    "fecha_inicio_periodo": _safe_date(nom.get("fechaInicio"), hoy_iso),
                    "configurada": bool(nom.get("configurada")),
                }).execute()

                db.table("nomina_conceptos").delete().eq("id_establecimiento", est_id).execute()
                nc_rows = []
                for nc in raw_nom["conc"]:
                    nc_rows.append({
                        "id_establecimiento": est_id,
                        "id_especialista": esp_map.get(_norm(nc.get("empleado") or "")),
                        "especialista_nombre": str(nc.get("empleado") or ""),
                        "tipo": str(nc.get("tipo") or "devengado"),
                        "descripcion": str(nc.get("desc") or nc.get("concepto") or "Concepto"),
                        "valor": float(nc.get("valor") or 0),
                        "fecha": _safe_date(nc.get("fecha"), hoy_iso),
                    })
                if nc_rows:
                    db.table("nomina_conceptos").insert(nc_rows).execute()

                db.table("nomina_historial").delete().eq("id_establecimiento", est_id).execute()
                nh_rows = []
                for nh in raw_nom["hist"]:
                    nh_rows.append({
                        "id_establecimiento": est_id,
                        "fecha_inicio": _safe_date(nh.get("inicio"), hoy_iso),
                        "fecha_fin": _safe_date(nh.get("fin"), hoy_iso),
                        "frecuencia": str(nh.get("frecuencia") or "Quincenal"),
                        "total_devengado": float(nh.get("devengado") or nh.get("total") or 0),
                        "total_deducciones": float(nh.get("deducciones") or 0),
                        "total_pagado": float(nh.get("neto") or nh.get("total") or 0),
                        "detalle_json": nh.get("empleados") or [],
                    })
                if nh_rows:
                    db.table("nomina_historial").insert(nh_rows).execute()
                prev_h["nom"] = h_nom

            # --- Reseñas ---
            raw_res = store_data.get("resenas") or []
            h_res = _hash_obj(raw_res)
            if prev_h.get("res") != h_res:
                db.table("resenas").delete().eq("id_establecimiento", est_id).execute()
                res_rows = []
                for rs in raw_res:
                    stars = max(1, min(5, int(float(rs.get("estrellas") or 5))))
                    res_rows.append({
                        "id_establecimiento": est_id,
                        "id_especialista": esp_map.get(_norm(rs.get("trabajador") or "")),
                        "tipo": str(rs.get("tipo") or "servicio"),
                        "cliente_nombre": str(rs.get("cliente") or "Cliente"),
                        "objetivo": str(rs.get("objetivo") or est.get("nombre") or "Turnix"),
                        "estrellas": stars,
                        "comentario": str(rs.get("comentario") or ""),
                        "fecha": _safe_date(rs.get("fecha"), hoy_iso),
                    })
                if res_rows:
                    db.table("resenas").insert(res_rows).execute()
                prev_h["res"] = h_res

            # --- Suscripción y pagos ---
            raw_sus = store_data.get("suscripcion") or {}
            h_sus = _hash_obj(raw_sus)
            if prev_h.get("sus") != h_sus:
                sus = raw_sus
                db.table("suscripciones").upsert({
                    "id_establecimiento": est_id,
                    "plan_actual": str(sus.get("planActual") or "Prueba gratuita"),
                    "estado": str(sus.get("estado") or "prueba"),
                    "fecha_inicio": _safe_date(sus.get("fechaInicio"), hoy_iso),
                    "fecha_fin": _safe_date(sus.get("fechaFin"), (datetime.now().date() + timedelta(days=14)).isoformat()),
                }).execute()

                db.table("suscripcion_pagos").delete().eq("id_establecimiento", est_id).execute()
                sp_rows = []
                for pg in (sus.get("pagos") or []):
                    sp_rows.append({
                        "id_establecimiento": est_id,
                        "plan": str(pg.get("plan") or "Plan Premium"),
                        "monto": float(pg.get("monto") or 0),
                        "referencia_nequi": str(pg.get("referencia") or "NEQUI"),
                    })
                if sp_rows:
                    db.table("suscripcion_pagos").insert(sp_rows).execute()
                prev_h["sus"] = h_sus

            invalidar_cache_negocio(est_id)
            return est_id
        except Exception as e:
            print(f"[Supabase] Error sincronizando store: {e}")
            return None


# =============================================================================
# 4. CARGA COMPLETA DESDE SUPABASE → { user, store } PARA EL FRONTEND
# =============================================================================
def cargar_store_desde_supabase(est: dict, usar_cache: bool = True) -> dict:
    est_id = str(est["id_establecimiento"])
    now_ts = time.time()
    if usar_cache:
        with _CACHE_LOCK:
            cached = _STORE_CACHE.get(est_id)
            if cached and (now_ts - cached[0]) < _CACHE_TTL_SEC:
                return cached[1]

    hoy_iso = datetime.now().date().isoformat()

    def _q(tabla: str, limit_one: bool = False):
        q = get_db().table(tabla).select("*").eq("id_establecimiento", est_id)
        if limit_one:
            q = q.limit(1)
        return q.execute().data or []

    # Ejecutar las 16 consultas del negocio en paralelo (1 solo RTT de red en lugar de 17 secuenciales)
    tablas = [
        ("esps", "especialistas", False),
        ("srvs", "servicios", False),
        ("clis", "clientes", False),
        ("citas", "citas", False),
        ("cats", "productos_categorias", False),
        ("prods", "productos", False),
        ("vprods", "ventas_productos", False),
        ("movs", "movimientos_financieros", False),
        ("aps", "aperturas_caja", False),
        ("cierres", "cierres_caja", False),
        ("nom_cfg_list", "nomina_config", True),
        ("nom_conc", "nomina_conceptos", False),
        ("nom_hist", "nomina_historial", False),
        ("resenas", "resenas", False),
        ("sus_list", "suscripciones", True),
        ("sus_pagos", "suscripcion_pagos", False),
    ]
    futures = {k: DB_POOL.submit(_q, tbl, lim) for k, tbl, lim in tablas}
    res_map = {k: fut.result() for k, fut in futures.items()}

    esps = res_map["esps"]
    srvs = res_map["srvs"]
    clis = res_map["clis"]
    citas = res_map["citas"]
    cats = res_map["cats"]
    prods = res_map["prods"]
    vprods = res_map["vprods"]
    movs = res_map["movs"]
    aps = res_map["aps"]
    cierres = res_map["cierres"]
    nom_cfg_list = res_map["nom_cfg_list"]
    nom_conc = res_map["nom_conc"]
    nom_hist = res_map["nom_hist"]
    resenas = res_map["resenas"]
    sus_list = res_map["sus_list"]
    sus_pagos = res_map["sus_pagos"]

    srv_ids = [s["id_servicio"] for s in srvs if s.get("id_servicio")]
    rels = (
        get_db().table("servicio_especialistas").select("*").in_("id_servicio", srv_ids).execute().data or []
        if srv_ids
        else []
    )

    esp_id_to_nom = {e["id_especialista"]: e["nombre"] for e in esps}
    cat_id_to_nom = {c["id_categoria"]: c["nombre"] for c in cats}

    srv_to_esps: dict[str, list[str]] = {}
    for rl in rels:
        enom = esp_id_to_nom.get(rl.get("id_especialista"))
        if enom:
            srv_to_esps.setdefault(rl["id_servicio"], []).append(enom)

    user_out = {
        "id_establecimiento": est_id,
        "nombre": est["nombre"],
        "usuario": est["nombre"],
        "slug": est["slug"],
        "email": est["correo"],
        "ciudad": est.get("ciudad") or "",
        "direccion": est.get("direccion") or "",
        "telefono": est.get("telefono_whatsapp_business") or "",
        "vertical": est.get("tipo_negocio") or "Barbería",
        "logo": est.get("logo_url") or "",
        "fechaRegistro": str(est.get("fecha_creacion") or hoy_iso)[:10],
    }

    nom_cfg = nom_cfg_list[0] if nom_cfg_list else {}
    sus = sus_list[0] if sus_list else {}

    store_out = {
        "moneda": "COP",
        "wizardDismissed": bool(est.get("wizard_completado")),
        "configuracion": {
            "diasAtencion": est.get("dias_atencion") or ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"],
            "horaAbre": est.get("hora_abre") or "08:00 AM",
            "horaCierra": est.get("hora_cierra") or "08:00 PM",
            "turnos": est.get("turnos"),
            "excepcionesHorario": est.get("excepciones_horario") or [],
            "diasNoLaborables": est.get("dias_no_laborables") or [],
            "instagram": est.get("instagram") or "",
            "tiktok": est.get("tiktok") or "",
            "facebook": est.get("facebook") or "",
            "portafolio": est.get("portafolio") or [],
            "colorTema": (est.get("tema_config") or {}).get("colorTema") or "purple",
            "apariencia": (est.get("tema_config") or {}).get("apariencia") or "auto",
            "modoConfirmacionEnlace": (est.get("tema_config") or {}).get("modoConfirmacionEnlace") or "libre",
            "mostrarPrecioEnlace": est.get("mostrar_precio_enlace", True) is not False,
        },
        "especialistas": [
            {
                "id": e["id_especialista"],
                "nombre": e["nombre"],
                "usuario": e.get("usuario") or "",
                "correo": e.get("correo") or "",
                "tipoDoc": e.get("tipo_documento") or "CC",
                "numDoc": e.get("numero_documento") or "",
                "telefono": e.get("telefono") or "",
                "especialidad": e.get("especialidad") or "Especialista",
                "foto": e.get("foto_url") or "",
                "diasLaborales": e.get("dias_laborales") or ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"],
                "turnos": e.get("horario_laboral"),
                "calificacion": float(e.get("calificacion_promedio") or 0.0),
                "activo": e.get("activo", True) is not False,
            }
            for e in esps
        ],
        "servicios": [
            {
                "id": s["id_servicio"],
                "nombre": s["nombre"],
                "categoria": s.get("categoria") or "Servicios",
                "descripcion": s.get("descripcion") or "",
                "foto": (
                    ((est.get("tema_config") or {}).get("servicePhotos") or {}).get(_norm(s["nombre"]), "")
                    if isinstance(est.get("tema_config"), dict)
                    else ""
                ),
                "precio": float(s.get("precio") or 0),
                "comision": float(s.get("comision_pct") if s.get("comision_pct") is not None else 40),
                "duracion": int(s.get("duracion_minutos") or 45),
                "activo": s.get("activo", True) is not False,
                "especialistas": srv_to_esps.get(s["id_servicio"], []),
            }
            for s in srvs
        ],
        "clientes": [
            {
                "nombre": c["nombre"],
                "correo": c.get("correo") or "-",
                "telefono": c.get("telefono_whatsapp") or "",
                "waJid": c.get("wa_jid") or "",
                "ultima": c.get("fecha_ultimo_servicio") or hoy_iso,
                "ultimoRecordatorio": c.get("fecha_ultimo_recordatorio") or "",
            }
            for c in clis
        ],
        "citas": [
            {
                "id": ct["id_cita"],
                "codigoReserva": ct.get("codigo_reserva") or "",
                "cliente": ct["cliente_nombre"],
                "telefono": ct.get("cliente_telefono") or "",
                "correo": ct.get("cliente_correo") or "",
                "waJid": ct.get("wa_jid") or "",
                "especialista": ct.get("especialista_nombre") or "",
                "servicio": ct["servicio_nombre"],
                "fecha": ct["fecha"],
                "hora": _time_hhmm(ct.get("hora_inicio")),
                "horaFin": _time_hhmm(ct.get("hora_fin")),
                "precio": float(ct.get("valor_total") or 0),
                "comisionPct": float(ct.get("comision_pct") if ct.get("comision_pct") is not None else 40),
                "metodoPago": ct.get("metodo_pago") or "",
                "estado": ct.get("estado") or "agendada",
                "origen": ct.get("origen") or "panel",
                "nominaCerrada": bool(ct.get("nomina_cerrada")),
                "notas": ct.get("notas") or "",
            }
            for ct in citas
        ],
        "categoriasProductos": [c["nombre"] for c in cats],
        "productos": [
            {
                "id": p["id_producto"],
                "nombre": p["nombre"],
                "categoria": cat_id_to_nom.get(p.get("id_categoria"), "General"),
                "precio": float(p.get("precio") or 0),
                "costo": float(p.get("costo") or 0),
                "stock": int(p.get("stock") or 0),
                "foto": p.get("foto_url") or "",
                "activo": p.get("activo", True) is not False,
            }
            for p in prods
        ],
        "ventasProductos": [
            {
                "id": v["id_venta"],
                "producto": v["producto_nombre"],
                "cantidad": int(v.get("cantidad") or 1),
                "precio": float(v.get("precio_unitario") or 0),
                "total": float(v.get("total") or 0),
                "formaPago": v.get("forma_pago") or "Efectivo",
                "fecha": v["fecha"],
            }
            for v in vprods
        ],
        "movimientos": [
            {
                "id": m["id_movimiento"],
                "tipo": m["tipo"],
                "cat": m.get("categoria") or "Otros",
                "desc": m["concepto"],
                "proveedor": m.get("proveedor") or "",
                "formaPago": m.get("forma_pago") or "Efectivo",
                "valor": float(m.get("valor") or 0),
                "fecha": m["fecha"],
                "recurrente": bool(m.get("recurrente")),
            }
            for m in movs
        ],
        "aperturas": [
            {
                "fecha": a["fecha"],
                "saldoInicial": float(a.get("saldo_inicial") or 0),
                "hora": a.get("hora_apertura") or "08:00",
            }
            for a in aps
        ],
        "cierres": [
            {
                "fecha": ci["fecha"],
                "fondo": float(ci.get("saldo_apertura") or 0),
                "ingresos": float(ci.get("ingresos_totales") or 0),
                "gastos": float(ci.get("gastos_totales") or 0),
                "digital": float(ci.get("total_digital_cuentas") or 0),
                "esperado": float(ci.get("esperado_efectivo") or 0),
                "contado": float(ci.get("contado_efectivo") or 0),
                "diferencia": float(ci.get("diferencia_efectivo") or 0),
                "notas": ci.get("notas") or "",
                "hora": ci.get("hora_cierre") or "20:00",
                "revertido": False,
            }
            for ci in cierres
        ],
        "nomina": {
            "frecuencia": nom_cfg.get("frecuencia") or "Quincenal",
            "fechaInicio": nom_cfg.get("fecha_inicio_periodo") or hoy_iso,
            "configurada": bool(nom_cfg.get("configurada")),
        },
        "nominaConceptos": [
            {
                "id": nc["id_concepto"],
                "empleado": nc["especialista_nombre"],
                "tipo": nc["tipo"],
                "desc": nc["descripcion"],
                "valor": float(nc.get("valor") or 0),
                "fecha": nc["fecha"],
            }
            for nc in nom_conc
        ],
        "nominaHistorial": [
            {
                "id": nh["id_liquidacion"],
                "inicio": nh["fecha_inicio"],
                "fin": nh["fecha_fin"],
                "frecuencia": nh["frecuencia"],
                "devengado": float(nh.get("total_devengado") or 0),
                "deducciones": float(nh.get("total_deducciones") or 0),
                "neto": float(nh.get("total_pagado") or 0),
                "empleados": nh.get("detalle_json") or [],
            }
            for nh in nom_hist
        ],
        "resenas": [
            {
                "id": rs["id_resena"],
                "tipo": rs.get("tipo") or "servicio",
                "cliente": rs.get("cliente_nombre") or "Cliente",
                "objetivo": rs["objetivo"],
                "trabajador": esp_id_to_nom.get(rs.get("id_especialista"), ""),
                "estrellas": int(rs.get("estrellas") or 5),
                "comentario": rs.get("comentario") or "",
                "fecha": rs["fecha"],
            }
            for rs in resenas
        ],
        "suscripcion": {
            "planActual": sus.get("plan_actual") or "Prueba gratuita",
            "estado": "vencida"
            if (sus.get("estado") == "vencida" or str(sus.get("fecha_fin") or "9999-12-31")[:10] <= hoy_iso)
            else (sus.get("estado") or "prueba"),
            "fechaInicio": sus.get("fecha_inicio") or hoy_iso,
            "fechaFin": sus.get("fecha_fin") or (datetime.now().date() + timedelta(days=14)).isoformat(),
            "pagos": [
                {
                    "plan": pg["plan"],
                    "monto": float(pg.get("monto") or 0),
                    "referencia": pg["referencia_nequi"],
                    "fecha": str(pg.get("fecha_pago") or hoy_iso)[:10],
                }
                for pg in sus_pagos
            ],
        },
    }
    result = {"user": user_out, "store": store_out}
    with _CACHE_LOCK:
        _STORE_CACHE[est_id] = (time.time(), result)
        _ID_MAPS[est_id] = {
            "esp": {_norm(e["nombre"]): e["id_especialista"] for e in esps if e.get("nombre") and e.get("id_especialista")},
            "srv": {_norm(s["nombre"]): s["id_servicio"] for s in srvs if s.get("nombre") and s.get("id_servicio")},
            "cli": {
                re.sub(r"\D", "", str(c.get("telefono_whatsapp") or ""))[-10:]: c["id_cliente"]
                for c in clis
                if re.sub(r"\D", "", str(c.get("telefono_whatsapp") or ""))[-10:] and c.get("id_cliente")
            },
        }
        _SECTION_HASHES[est_id] = {
            "esps": _hash_obj(store_out["especialistas"]),
            "srvs": _hash_obj(store_out["servicios"]),
            "clis": _hash_obj(store_out["clientes"]),
            "citas": _hash_obj(store_out["citas"]),
            "prods": _hash_obj({"cats": store_out["categoriasProductos"], "prods": store_out["productos"]}),
            "vprods": _hash_obj(store_out["ventasProductos"]),
            "movs": _hash_obj(store_out["movimientos"]),
            "aps": _hash_obj(store_out["aperturas"]),
            "cis": _hash_obj(store_out["cierres"]),
            "nom": _hash_obj({"cfg": store_out["nomina"], "conc": store_out["nominaConceptos"], "hist": store_out["nominaHistorial"]}),
            "res": _hash_obj(store_out["resenas"]),
            "sus": _hash_obj(store_out["suscripcion"]),
        }
    return result


def cargar_negocio_por_identificador(id_est: str = "", email: str = "", telefono: str = "") -> dict | None:
    try:
        if id_est:
            with _CACHE_LOCK:
                cached = _STORE_CACHE.get(str(id_est))
                if cached and (time.time() - cached[0]) < _CACHE_TTL_SEC:
                    return cached[1]
        est = _buscar_establecimiento(id_est=id_est, identificador=email, telefono=telefono)
        if not est:
            if id_est:
                invalidar_cache_negocio(id_est)
            return None
        return cargar_store_desde_supabase(est, usar_cache=True)
    except Exception as e:
        print(f"[Supabase] Error en cargar_negocio_por_identificador: {e}")
        return None


def _construir_panel_trabajador(db, esp: dict, est: dict) -> dict:
    """Construye el payload exclusivo de un trabajador en paralelo (1 solo RTT)."""
    est_id = str(est["id_establecimiento"])
    esp_id = str(esp["id_especialista"])
    cache_key = f"{est_id}:{esp_id}"
    with _CACHE_LOCK:
        cached = _WORKER_CACHE.get(cache_key)
        if cached and (time.time() - cached[0]) < _CACHE_TTL_SEC:
            return cached[1]

    esp_nom_norm = _norm(esp.get("nombre") or "")
    hoy = datetime.now().date()
    hoy_iso = hoy.isoformat()

    def _qw(tabla: str, limit_one: bool = False):
        q = get_db().table(tabla).select("*").eq("id_establecimiento", est_id)
        if limit_one:
            q = q.limit(1)
        return q.execute().data or []

    f_citas = DB_POOL.submit(_qw, "citas", False)
    f_srvs = DB_POOL.submit(_qw, "servicios", False)
    f_ncfg = DB_POOL.submit(_qw, "nomina_config", True)
    f_nconc = DB_POOL.submit(_qw, "nomina_conceptos", False)
    f_res = DB_POOL.submit(_qw, "resenas", False)

    citas_all = f_citas.result()
    srvs_all = f_srvs.result()
    nom_cfg_list = f_ncfg.result()
    nom_conc_all = f_nconc.result()
    res_all = f_res.result()

    srv_com_map = {_norm(s.get("nombre") or ""): float(s.get("comision_pct") if s.get("comision_pct") is not None else 40) for s in srvs_all}

    # Filtrar solo citas de este trabajador
    mis_citas = []
    for ct in citas_all:
        if _norm(ct.get("especialista_nombre") or "") != esp_nom_norm and str(ct.get("id_especialista") or "") != str(esp["id_especialista"]):
            continue
        precio = float(ct.get("valor_total") or 0)
        com_pct = float(ct.get("comision_pct")) if ct.get("comision_pct") is not None else srv_com_map.get(_norm(ct.get("servicio_nombre") or ""), 40.0)
        com_valor = round(precio * (com_pct / 100.0)) if ct.get("estado") in ("completada", "pagada") else 0
        mis_citas.append({
            "id": ct["id_cita"],
            "cliente": ct.get("cliente_nombre") or "Cliente",
            "servicio": ct.get("servicio_nombre") or "Servicio",
            "fecha": ct.get("fecha") or hoy_iso,
            "hora": _time_hhmm(ct.get("hora_inicio")),
            "horaFin": _time_hhmm(ct.get("hora_fin")),
            "precio": precio,
            "comisionPct": com_pct,
            "comisionValor": com_valor,
            "estado": ct.get("estado") or "agendada",
            "nominaCerrada": bool(ct.get("nomina_cerrada")),
        })
    mis_citas.sort(key=lambda x: (x["fecha"], x["hora"]), reverse=True)

    # Período actual de nómina
    nom_cfg = nom_cfg_list[0] if nom_cfg_list else {}
    frecuencia = nom_cfg.get("frecuencia") or "Quincenal"
    dias_per = 7 if frecuencia == "Semanal" else (30 if frecuencia == "Mensual" else 15)
    f_ini_str = str(nom_cfg.get("fecha_inicio_periodo") or hoy_iso)[:10]
    try:
        dt_ini = datetime.fromisoformat(f_ini_str).date()
    except Exception:
        dt_ini = hoy
    while (hoy - dt_ini).days >= dias_per:
        dt_ini = dt_ini + timedelta(days=dias_per)
    dt_fin = dt_ini + timedelta(days=dias_per - 1)
    per_ini, per_fin = dt_ini.isoformat(), dt_fin.isoformat()

    # Ganancias en el período actual
    citas_periodo = [
        c for c in mis_citas
        if per_ini <= c["fecha"] <= per_fin and c["estado"] in ("completada", "pagada") and not c["nominaCerrada"]
    ]
    total_comisiones = sum(c["comisionValor"] for c in citas_periodo)

    mis_conceptos = []
    total_bonos = 0.0
    total_deducciones = 0.0
    for nc in nom_conc_all:
        if _norm(nc.get("especialista_nombre") or "") != esp_nom_norm and str(nc.get("id_especialista") or "") != str(esp["id_especialista"]):
            continue
        f_nc = str(nc.get("fecha") or hoy_iso)[:10]
        if not (per_ini <= f_nc <= per_fin):
            continue
        val = float(nc.get("valor") or 0)
        tipo = str(nc.get("tipo") or "bono").lower()
        if tipo == "deduccion":
            total_deducciones += val
        else:
            total_bonos += val
        mis_conceptos.append({
            "tipo": tipo,
            "desc": nc.get("descripcion") or "",
            "valor": val,
            "fecha": f_nc,
        })

    neto_periodo = max(0.0, total_comisiones + total_bonos - total_deducciones)

    # Reseñas reales de este trabajador
    mis_resenas = [
        {
            "estrellas": int(r.get("estrellas") or 5),
            "comentario": r.get("comentario") or "",
            "fecha": r.get("fecha") or hoy_iso,
        }
        for r in res_all
        if r.get("tipo") == "trabajador"
        and (
            str(r.get("id_especialista") or "") == str(esp["id_especialista"])
            or _norm(r.get("objetivo") or "") == esp_nom_norm
        )
    ]
    calif_real = round(sum(r["estrellas"] for r in mis_resenas) / len(mis_resenas), 1) if mis_resenas else 0.0

    tema_cfg = est.get("tema_config") or {}
    panel_out = {
        "trabajador": {
            "id_especialista": esp["id_especialista"],
            "id_establecimiento": est_id,
            "nombre": esp.get("nombre") or "",
            "usuario": esp.get("usuario") or "",
            "correo": esp.get("correo") or "",
            "tipoDoc": esp.get("tipo_documento") or "CC",
            "numDoc": esp.get("numero_documento") or "",
            "telefono": esp.get("telefono") or "",
            "especialidad": esp.get("especialidad") or "Especialista",
            "foto": esp.get("foto_url") or "",
            "diasLaborales": esp.get("dias_laborales") or ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"],
            "turnos": esp.get("horario_laboral"),
            "calificacion": calif_real,
            "totalResenas": len(mis_resenas),
        },
        "negocio": {
            "id_establecimiento": est_id,
            "nombre": est.get("nombre") or "Turnix",
            "logo": est.get("logo_url") or "",
            "ciudad": est.get("ciudad") or "",
            "horaAbre": est.get("hora_abre") or "08:00 AM",
            "horaCierra": est.get("hora_cierra") or "08:00 PM",
            "excepcionesHorario": est.get("excepciones_horario") or [],
            "diasNoLaborables": est.get("dias_no_laborables") or [],
            "colorTema": tema_cfg.get("colorTema") or "purple",
            "apariencia": tema_cfg.get("apariencia") or "auto",
        },
        "periodo": {
            "frecuencia": frecuencia,
            "inicio": per_ini,
            "fin": per_fin,
            "comisiones": total_comisiones,
            "bonos": total_bonos,
            "deducciones": total_deducciones,
            "neto": neto_periodo,
            "serviciosCompletados": len(citas_periodo),
            "conceptos": mis_conceptos,
        },
        "citas": mis_citas,
        "resenas": mis_resenas,
    }
    with _CACHE_LOCK:
        _WORKER_CACHE[cache_key] = (time.time(), panel_out)
    return panel_out


def usuario_disponible_db(usuario: str, excluir_id_esp: str = "", excluir_id_est: str = "") -> bool:
    """Verifica en paralelo si un nombre de usuario (sin espacios) está disponible."""
    try:
        u = str(usuario or "").strip().lower()
        if not u or re.search(r"\s", u):
            return False
        f_esps = DB_POOL.submit(
            lambda: get_db().table("especialistas").select("id_especialista,usuario").ilike("usuario", u).execute().data or []
        )
        f_ests = DB_POOL.submit(
            lambda: get_db().table("establecimientos").select("id_establecimiento,nombre").ilike("nombre", u).execute().data or []
        )
        for r in f_esps.result():
            if excluir_id_esp and str(r.get("id_especialista") or "") == str(excluir_id_esp):
                continue
            if str(r.get("usuario") or "").strip().lower() == u:
                return False
        for r in f_ests.result():
            if excluir_id_est and str(r.get("id_establecimiento") or "") == str(excluir_id_est):
                continue
            if str(r.get("nombre") or "").strip().lower() == u:
                return False
        return True
    except Exception as e:
        print(f"[Supabase] Error verificando usuario_disponible_db: {e}")
        return True


def autenticar_trabajador_db(identificador: str, num_doc: str) -> tuple[bool, dict | str]:
    """Autentica a un trabajador filtrando directamente en Postgres por documento (evita descargar toda la tabla)."""
    try:
        db = get_db()
        ident_raw = str(identificador or "").strip()
        ident_low = ident_raw.lower()
        ident_norm = _norm(ident_raw)
        doc_dig = re.sub(r"\D", "", str(num_doc or ""))
        if not ident_norm or not doc_dig:
            return False, "Ingresa tu usuario o correo electrónico y tu número de CC."

        # Filtrar primero en Postgres por los últimos dígitos del documento (1 fila en lugar de toda la tabla)
        filtro_doc = doc_dig[-6:] if len(doc_dig) >= 6 else doc_dig
        rows = db.table("especialistas").select("*").ilike("numero_documento", f"%{filtro_doc}%").execute().data or []
        esp_match = None
        for r in rows:
            r_doc = re.sub(r"\D", "", str(r.get("numero_documento") or ""))
            if r_doc != doc_dig:
                continue
            r_usr = str(r.get("usuario") or "").strip().lower()
            r_cor = str(r.get("correo") or "").strip().lower()
            r_nom = _norm(r.get("nombre") or "")
            if (r_usr and r_usr == ident_low) or (r_cor and r_cor == ident_low) or (r_nom == ident_norm):
                esp_match = r
                break

        if not esp_match:
            return False, "Usuario/correo o número de CC incorrectos. Verifica con el administrador de tu negocio."
        if esp_match.get("activo") is False:
            return False, "Tu cuenta de trabajador está inactiva. Consulta con el administrador."

        est = _buscar_establecimiento(id_est=str(esp_match["id_establecimiento"]))
        if not est:
            return False, "No se encontró el negocio asociado a tu cuenta."

        # Verificar que el negocio no esté en Plan Básico (App para trabajadores es exclusiva de Plan Premium)
        sus_rows = db.table("suscripciones").select("plan_actual,estado").eq("id_establecimiento", str(est["id_establecimiento"])).limit(1).execute().data or []
        if sus_rows:
            s_row = sus_rows[0]
            if str(s_row.get("estado") or "") == "activo" and "basico" in _norm(s_row.get("plan_actual") or ""):
                return False, "La App para trabajadores está incluida únicamente en el Plan Premium. Solicita al administrador de tu negocio actualizar a Plan Premium."

        return True, _construir_panel_trabajador(db, esp_match, est)
    except Exception as e:
        print(f"[Supabase] Error en autenticar_trabajador_db: {e}")
        return False, "Error consultando tus datos en el servidor."


def cargar_panel_trabajador_db(id_est: str, id_esp: str = "", nombre: str = "", num_doc: str = "") -> dict | None:
    """Recarga en vivo el panel de un trabajador desde Supabase en paralelo."""
    try:
        if id_est and id_esp:
            f_est = DB_POOL.submit(_buscar_establecimiento, "", id_est, "")
            f_esp = DB_POOL.submit(
                lambda: get_db().table("especialistas").select("*").eq("id_especialista", id_esp).limit(1).execute().data or []
            )
            est = f_est.result()
            esp_rows = f_esp.result()
            esp_match = esp_rows[0] if esp_rows else None
        else:
            est = _buscar_establecimiento(id_est=id_est)
            esp_match = None
        if not est:
            return None
        db = get_db()
        if not esp_match and nombre and num_doc:
            nom_norm = _norm(nombre)
            doc_dig = re.sub(r"\D", "", str(num_doc or ""))
            rows = db.table("especialistas").select("*").eq("id_establecimiento", id_est).execute().data or []
            for r in rows:
                if _norm(r.get("nombre") or "") == nom_norm and re.sub(r"\D", "", str(r.get("numero_documento") or "")) == doc_dig:
                    esp_match = r
                    break
        if not esp_match or esp_match.get("activo") is False:
            return None
        return _construir_panel_trabajador(db, esp_match, est)
    except Exception as e:
        print(f"[Supabase] Error en cargar_panel_trabajador_db: {e}")
        return None


def actualizar_perfil_trabajador_db(
    id_esp: str,
    telefono: str | None = None,
    correo: str | None = None,
    foto: str | None = None,
) -> tuple[bool, str]:
    """Permite al especialista actualizar su teléfono, correo electrónico y/o foto de perfil en Supabase."""
    try:
        if not id_esp:
            return False, "Especialista no identificado."
        updates = {}
        if telefono is not None:
            dig = re.sub(r"\D", "", str(telefono or ""))[-10:]
            updates["telefono"] = f"+57 {dig}" if len(dig) == 10 else ""
        if correo is not None:
            cor_fmt = str(correo or "").strip().lower()
            if cor_fmt and not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", cor_fmt):
                return False, "Ingresa un correo electrónico válido."
            updates["correo"] = cor_fmt
        if foto is not None:
            foto_str = str(foto or "").strip()
            if foto_str:
                if not (foto_str.startswith("data:image/") or foto_str.startswith("http://") or foto_str.startswith("https://")):
                    return False, "Formato de imagen no válido."
                if len(foto_str) > 800_000:
                    return False, "La imagen es demasiado pesada. Intenta con otra foto."
            updates["foto_url"] = foto_str
        if not updates:
            return False, "No hay cambios para guardar."
        db = get_db()
        res_u = db.table("especialistas").update(updates).eq("id_especialista", id_esp).execute()
        invalidar_cache_negocio()
        try:
            esp_row = (res_u.data or [None])[0]
            if not esp_row:
                rows_q = db.table("especialistas").select("nombre,id_establecimiento,telefono,correo,foto_url").eq("id_especialista", id_esp).limit(1).execute().data or []
                esp_row = rows_q[0] if rows_q else None
            if esp_row and esp_row.get("nombre"):
                from services.whatsapp_service import _STATE_LOCK, DATA_PATH, _norm as _w_norm, cargar_estados
                with _STATE_LOCK:
                    state_db = cargar_estados()
                    nom_target = _w_norm(esp_row.get("nombre"))
                    est_target = str(esp_row.get("id_establecimiento") or "")
                    changed_state = False
                    entries = list((state_db.get("by_phone") or {}).values())
                    if isinstance(state_db.get("latest"), dict):
                        entries.append(state_db["latest"])
                    for entry in entries:
                        if not isinstance(entry, dict) or not isinstance(entry.get("store"), dict):
                            continue
                        u_ent = entry.get("user") or {}
                        if est_target and u_ent.get("id_establecimiento") and str(u_ent.get("id_establecimiento")) != est_target:
                            continue
                        for e_item in (entry["store"].get("especialistas") or []):
                            if _w_norm(e_item.get("nombre")) == nom_target:
                                if "telefono" in updates:
                                    e_item["telefono"] = updates["telefono"]
                                if "correo" in updates:
                                    e_item["correo"] = updates["correo"]
                                if "foto_url" in updates:
                                    e_item["foto"] = updates["foto_url"]
                                changed_state = True
                    if changed_state:
                        DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
                        DATA_PATH.write_text(json.dumps(state_db, ensure_ascii=False, indent=2), encoding="utf-8")
        except Exception:
            pass
        return True, "Perfil actualizado correctamente."
    except Exception as e:
        print(f"[Supabase] Error en actualizar_perfil_trabajador_db: {e}")
        return False, "No se pudo guardar el perfil en la base de datos."

