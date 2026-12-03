import json
import os
import re
import smtplib
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from config.settings import DATA_PATH, reload_env

BOT_WHATSAPP_NUMBER = "573015454159"
_STATE_LOCK = threading.RLock()
_TZ_COLOMBIA = timezone(timedelta(hours=-5))


def _ahora_colombia() -> datetime:
    """Devuelve la fecha/hora actual en Colombia (UTC-5) como datetime naive para comparar con horarios locales."""
    return datetime.now(_TZ_COLOMBIA).replace(tzinfo=None)


def normalizar_telefono_co(raw: str) -> str:
    dig = re.sub(r"\D", "", str(raw or ""))
    if not dig:
        return ""
    if dig.startswith("57") and len(dig) >= 12:
        return dig[:12]
    return f"57{dig[-10:]}"


def cargar_estados() -> dict:
    with _STATE_LOCK:
        if not DATA_PATH.exists():
            return {"by_phone": {}, "latest": None}
        try:
            return json.loads(DATA_PATH.read_text(encoding="utf-8"))
        except Exception:
            return {"by_phone": {}, "latest": None}


def guardar_estado_negocio(telefono: str, user_data: dict, store_data: dict) -> str:
    with _STATE_LOCK:
        return _guardar_estado_negocio_unlocked(telefono, user_data, store_data)


def consumir_public_queue(telefono: str, est_id: str = "", email: str = "") -> list:
    """Entrega y vacía inmediatamente publicQueue para que ninguna reserva llegue repetida ni reviva al cancelar."""
    with _STATE_LOCK:
        db = cargar_estados()
        tel = normalizar_telefono_co(telefono)
        entry = (db.get("by_phone") or {}).get(tel) if tel else db.get("latest")
        if not entry or not isinstance(entry.get("store"), dict):
            return []
        u = entry.get("user") or {}
        if est_id and u.get("id_establecimiento") and str(u.get("id_establecimiento")) != est_id:
            return []
        if email and u.get("email") and str(u.get("email")).strip().lower() != email.strip().lower():
            return []
        queue = list(entry["store"].get("publicQueue") or [])
        if not queue:
            return []
        entry["store"]["publicQueue"] = []
        if isinstance(db.get("latest"), dict) and isinstance(db["latest"].get("store"), dict):
            lu = db["latest"].get("user") or {}
            if (est_id and str(lu.get("id_establecimiento") or "") == est_id) or (
                tel and db["latest"].get("telefono") == tel
            ):
                db["latest"]["store"]["publicQueue"] = []
        DATA_PATH.write_text(json.dumps(db, ensure_ascii=False, indent=2), encoding="utf-8")
        return queue


def _buscar_telefono_especialista_asignado(
    esp_nombre: str,
    especialistas_store: list,
    id_establecimiento: str = "",
) -> tuple[str, str]:
    """
    Busca ESTRICTAMENTE al especialista asignado a la cita por su nombre y devuelve
    (nombre_especialista, telefono_10_digitos). Si no coincide o no tiene teléfono válido,
    devuelve ("", ""). NUNCA devuelve el teléfono de otro especialista.
    """
    esp_norm = _norm(esp_nombre)
    if not esp_norm or esp_norm in ("equipo", "cualquiera", "__cualquiera__"):
        return "", ""

    esp_obj = next(
        (
            e
            for e in (especialistas_store or [])
            if isinstance(e, dict)
            and e.get("activo", True) is not False
            and _norm(e.get("nombre")) == esp_norm
        ),
        None,
    )
    tel_dig = re.sub(r"\D", "", str((esp_obj or {}).get("telefono") or ""))[-10:]
    nom_real = str((esp_obj or {}).get("nombre") or esp_nombre).strip()

    # Si en el store en memoria aún no figura el teléfono (ej. el trabajador lo actualizó en /trabajador),
    # consultar directamente la fila de ESE especialista en Supabase.
    if len(tel_dig) != 10 and id_establecimiento:
        try:
            from config.db import get_db
            rows = (
                get_db()
                .table("especialistas")
                .select("nombre,telefono,activo")
                .eq("id_establecimiento", str(id_establecimiento))
                .execute()
                .data
                or []
            )
            for r in rows:
                if r.get("activo") is not False and _norm(r.get("nombre")) == esp_norm:
                    t_db = re.sub(r"\D", "", str(r.get("telefono") or ""))[-10:]
                    if len(t_db) == 10:
                        tel_dig = t_db
                        nom_real = str(r.get("nombre") or nom_real).strip()
                    break
        except Exception:
            pass

    if len(tel_dig) != 10:
        return "", ""
    return nom_real, tel_dig


def _encolar_notificacion_especialista_cita(
    db: dict,
    tel_negocio: str,
    neg_nombre: str,
    id_establecimiento: str,
    especialistas_store: list,
    cita: dict,
    codigo_reserva: str = "",
) -> bool:
    """
    Envía un mensaje de WhatsApp ÚNICAMENTE al número del especialista asignado a `cita`.
    Garantiza aislamiento total (solo recibe sus propias reservas) y deduplicación por cita.
    """
    if not isinstance(cita, dict) or cita.get("estado") == "cancelada":
        return False

    esp_asignado = str(cita.get("especialista") or "").strip()
    nom_esp, tel_esp_10 = _buscar_telefono_especialista_asignado(
        esp_asignado,
        especialistas_store,
        id_establecimiento=id_establecimiento,
    )
    if not nom_esp or len(tel_esp_10) != 10:
        return False

    cid = str(cita.get("id") or "").strip()
    fecha_c = str(cita.get("fecha") or "").strip()
    hora_c = str(cita.get("hora") or "").strip()[:5]
    cliente_nom = str(cita.get("cliente") or "Cliente").strip()
    serv_nom = str(cita.get("servicio") or "Servicio").strip()
    esp_norm = _norm(nom_esp)

    fp_esp = f"esp:{esp_norm}|{fecha_c}|{hora_c}|{_norm(cliente_nom)}|{_norm(serv_nom)}"
    sent_list = db.setdefault("whatsapp_esp_notif_sent", [])
    sent_set = set(sent_list)
    key_id = f"esp-id:{esp_norm}:{cid}" if cid else ""
    if (key_id and key_id in sent_set) or fp_esp in sent_set:
        return False

    hora_ini_12_upper = _fmt_hora12_upper(hora_c)
    fecha_bonita = _fmt_dia_fecha_es(fecha_c)
    local_nom = str(neg_nombre or "Nuestro Estudio").strip()

    mensaje_esp = (
        f"📅 *Nueva cita agendada contigo en {local_nom}*\n\n"
        f"Hola *{nom_esp}*, tienes una nueva cita asignada:\n"
        f"• *Cliente:* {cliente_nom}\n"
        f"• *Servicio:* {serv_nom}\n"
        f"• *Fecha:* {fecha_bonita}\n"
        f"• *Hora:* {hora_ini_12_upper}"
    )

    num_wa_esp = f"57{tel_esp_10}"
    db.setdefault("whatsapp_outbox", []).append({
        "id": f"esp-notif-{cid or int(datetime.now().timestamp() * 1000)}",
        "negocioTel": normalizar_telefono_co(tel_negocio),
        "to": num_wa_esp,
        "especialista": nom_esp,
        "mensaje": mensaje_esp,
    })
    enviar_mensaje_whatsapp(num_wa_esp, mensaje_esp)

    if key_id:
        sent_set.add(key_id)
    sent_set.add(fp_esp)
    db["whatsapp_esp_notif_sent"] = list(sent_set)[-2500:]
    return True


def _guardar_estado_negocio_unlocked(telefono: str, user_data: dict, store_data: dict) -> str:
    DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    db = cargar_estados()
    tel = normalizar_telefono_co(telefono)
    store_data = dict(store_data or {})

    # Preservar publicQueue, citas de WhatsApp/enlace y reseñas nuevas SOLO si es el mismo negocio
    prev_entry = (db.get("by_phone") or {}).get(tel) if tel else db.get("latest")
    mismo_negocio = False
    if prev_entry and isinstance(prev_entry.get("user"), dict):
        pu = prev_entry["user"]
        nu = user_data or {}
        if pu.get("id_establecimiento") and nu.get("id_establecimiento"):
            mismo_negocio = str(pu.get("id_establecimiento")) == str(nu.get("id_establecimiento"))
        elif pu.get("email") and nu.get("email"):
            mismo_negocio = str(pu.get("email")).strip().lower() == str(nu.get("email")).strip().lower()
        elif pu.get("nombre") and nu.get("nombre"):
            mismo_negocio = str(pu.get("nombre")).strip().lower() == str(nu.get("nombre")).strip().lower()
    if mismo_negocio and prev_entry and isinstance(prev_entry.get("store"), dict):
        prev_st = prev_entry["store"]
        prev_queue = prev_st.get("publicQueue") or []
        if prev_queue:
            store_data["publicQueue"] = list(prev_queue)
        prev_citas_list = prev_st.get("citas") or []

        # Fusionar citas previas para que NUNCA se borre ninguna cita (ni de días siguientes ni de WhatsApp/enlace)
        incoming_citas = list(store_data.get("citas") or [])
        inc_ids = {str(c.get("id") or "").strip() for c in incoming_citas if isinstance(c, dict) and c.get("id")}
        inc_fps = {
            f"{str(c.get('fecha') or '').strip()}|{str(c.get('hora') or '').strip()[:5]}|{_norm(c.get('cliente'))}|{_norm(c.get('servicio'))}"
            for c in incoming_citas
            if isinstance(c, dict)
        }
        for pc in prev_citas_list:
            if not isinstance(pc, dict):
                continue
            pc_id = str(pc.get("id") or "").strip()
            pc_fp = f"{str(pc.get('fecha') or '').strip()}|{str(pc.get('hora') or '').strip()[:5]}|{_norm(pc.get('cliente'))}|{_norm(pc.get('servicio'))}"
            if (pc_id and pc_id in inc_ids) or pc_fp in inc_fps:
                continue
            incoming_citas.append(pc)
            if pc_id:
                inc_ids.add(pc_id)
            inc_fps.add(pc_fp)
        store_data["citas"] = incoming_citas
    else:
        prev_citas_list = []

    prev_citas_ids = {str(c.get("id") or "").strip() for c in prev_citas_list if isinstance(c, dict) and c.get("id")}
    prev_citas_fps = {
        f"esp:{_norm(c.get('especialista'))}|{str(c.get('fecha') or '').strip()}|{str(c.get('hora') or '').strip()[:5]}|{_norm(c.get('cliente'))}|{_norm(c.get('servicio'))}"
        for c in prev_citas_list
        if isinstance(c, dict)
    }

    user_copy = dict(user_data or {})
    if mismo_negocio and prev_entry and isinstance(prev_entry.get("user"), dict):
        prev_nombre = str(prev_entry["user"].get("nombre") or "").strip()
        if prev_nombre:
            user_copy["nombre"] = prev_nombre

    payload = {
        "telefono": tel,
        "updated_at": datetime.now().isoformat(timespec="seconds"),
        "user": user_copy,
        "store": store_data,
    }
    if tel:
        db.setdefault("by_phone", {})[tel] = payload
    db["latest"] = payload

    # Programar recordatorios automáticos (20 min antes) para citas futuras con teléfono válido
    try:
        neg_nombre = (user_data or {}).get("nombre") or "Nuestro Estudio"
        id_est_actual = str((user_data or {}).get("id_establecimiento") or "")
        esps_actuales = (store_data or {}).get("especialistas") or []

        # Si el negocio ya existía en el estado local y se agregaron NUEVAS citas desde el panel (Agenda)
        # o sincronizadas recientemente, enviar notificación por WhatsApp SOLO al especialista de cada nueva reserva.
        # Si es la primera sincronización histórica del negocio, registrar las citas previas como ya vistas para no reenviar historial viejo.
        hoy_str = datetime.now().date().isoformat()
        if not mismo_negocio:
            sent_init = set(db.setdefault("whatsapp_esp_notif_sent", []))
            for c_old in (store_data or {}).get("citas") or []:
                if not isinstance(c_old, dict):
                    continue
                cid_old = str(c_old.get("id") or "").strip()
                esp_old = _norm(c_old.get("especialista"))
                if cid_old and esp_old:
                    sent_init.add(f"esp-id:{esp_old}:{cid_old}")
                sent_init.add(
                    f"esp:{esp_old}|{str(c_old.get('fecha') or '').strip()}|{str(c_old.get('hora') or '').strip()[:5]}|{_norm(c_old.get('cliente'))}|{_norm(c_old.get('servicio'))}"
                )
            db["whatsapp_esp_notif_sent"] = list(sent_init)[-2500:]
        else:
            for c_new in (store_data or {}).get("citas") or []:
                if not isinstance(c_new, dict) or c_new.get("estado") in ("cancelada", "completada", "pagada"):
                    continue
                fecha_cn = str(c_new.get("fecha") or "").strip()
                if fecha_cn and fecha_cn < hoy_str:
                    continue
                cid_n = str(c_new.get("id") or "").strip()
                fp_n = f"esp:{_norm(c_new.get('especialista'))}|{fecha_cn}|{str(c_new.get('hora') or '').strip()[:5]}|{_norm(c_new.get('cliente'))}|{_norm(c_new.get('servicio'))}"
                if (cid_n and cid_n in prev_citas_ids) or fp_n in prev_citas_fps:
                    continue
                _encolar_notificacion_especialista_cita(
                    db=db,
                    tel_negocio=tel,
                    neg_nombre=neg_nombre,
                    id_establecimiento=id_est_actual,
                    especialistas_store=esps_actuales,
                    cita=c_new,
                )

        ubicacion = ", ".join(x for x in [(user_data or {}).get("direccion"), (user_data or {}).get("ciudad")] if x) or "En nuestro local"
        reminders = db.setdefault("whatsapp_reminders", [])
        existing_ids = {r.get("citaId") for r in reminders}
        clientes_list = (store_data or {}).get("clientes") or []
        ahora = datetime.now()
        for c in (store_data or {}).get("citas") or []:
            cid = c.get("id")
            if not cid or cid in existing_ids or c.get("estado") == "cancelada":
                continue
            tel_cli = re.sub(r"\D", "", str(c.get("telefono") or ""))[-10:]
            fecha_c = str(c.get("fecha") or "").strip()
            hora_c = str(c.get("hora") or "").strip()
            if len(tel_cli) != 10 or not fecha_c or not hora_c:
                continue
            dt_cita = datetime.strptime(f"{fecha_c} {hora_c}", "%Y-%m-%d %H:%M")
            dt_rec = dt_cita - timedelta(minutes=20)
            # Solo programar recordatorio de 20 minutos si aún faltan al menos 19 minutos para la cita.
            # Si la cita se agendó cuando ya faltaban menos de 20 minutos, NO enviarlo tarde.
            ya_paso_ventana = ahora > dt_rec + timedelta(seconds=90)
            cli_match = next(
                (cl for cl in clientes_list if re.sub(r"\D", "", str(cl.get("telefono") or "")).endswith(tel_cli)),
                None,
            )
            correo_cli = str((cli_match or {}).get("correo") or "").strip()
            hora_12 = _fmt_hora12(hora_c)
            msg_rec = (
                f"🔔 *Recordatorio de tu cita en {neg_nombre}*\n\n"
                f"Hola *{c.get('cliente') or 'Cliente'}*, te recordamos que tu cita de *{c.get('servicio') or 'servicio'}* "
                f"con *{c.get('especialista') or 'nuestro equipo'}* comienza en *20 minutos* (*{hora_12}*).\n"
                f"📍 *Dirección:* {ubicacion}\n\n"
                "⏰ Recuerda estar *15 minutos antes* en el local para atenderte a tiempo. ¡Te esperamos!"
            )
            reminders.append({
                "id": f"rem-{cid}",
                "citaId": cid,
                "negocioTel": tel,
                "to": f"57{tel_cli}",
                "correo": correo_cli if "@" in correo_cli else "",
                "cliente": c.get("cliente") or "Cliente",
                "negocio": neg_nombre,
                "ubicacion": ubicacion,
                "cita": c,
                "send_at": dt_rec.isoformat(timespec="seconds"),
                "cita_at": dt_cita.isoformat(timespec="seconds"),
                "mensaje": msg_rec,
                "enviado": ya_paso_ventana,
            })
            existing_ids.add(cid)

        # Enviar encuesta de calificación por estrellas UNA SOLA VEZ cuando una cita pasa a "completada" o "pagada"
        survey_sent = set(db.setdefault("whatsapp_survey_sent", []))
        surveys = db.setdefault("whatsapp_surveys", {})
        resenas_list = (store_data or {}).get("resenas") or []
        for c in (store_data or {}).get("citas") or []:
            cid = str(c.get("id") or "").strip()
            if not cid or c.get("estado") not in ("completada", "pagada"):
                continue
            tel_cli = re.sub(r"\D", "", str(c.get("telefono") or ""))[-10:]
            wa_jid = str(c.get("waJid") or "").strip()
            if len(tel_cli) != 10 and not wa_jid:
                continue
            fecha_c = str(c.get("fecha") or "").strip()
            hora_c = str(c.get("hora") or "").strip()[:5]
            serv_norm = _norm(c.get("servicio"))
            fp = f"fp:{tel_cli or wa_jid}|{fecha_c}|{hora_c}|{serv_norm}"
            if cid in survey_sent or fp in survey_sent:
                survey_sent.add(cid)
                survey_sent.add(fp)
                continue
            # Si ya existe una reseña registrada para esta cita o mismo servicio/fecha, no volver a enviar encuesta
            ya_calificada = any(
                str(r.get("id") or "") in (f"res-srv-{cid}", f"res-trb-{cid}")
                or (
                    str(r.get("fecha") or "") == fecha_c
                    and _norm(r.get("objetivo")) == serv_norm
                    and r.get("tipo") == "servicio"
                )
                for r in resenas_list
            )
            if ya_calificada:
                survey_sent.add(cid)
                survey_sent.add(fp)
                continue
            num_wa = f"57{tel_cli}" if len(tel_cli) == 10 else ""
            survey_key = wa_jid or num_wa
            if surveys.get(survey_key, {}).get("fp") == fp:
                survey_sent.add(cid)
                survey_sent.add(fp)
                continue
            cliente_nom = c.get("cliente") or "Cliente"
            serv_nom = c.get("servicio") or "Servicio"
            esp_nom = c.get("especialista") or "Especialista"

            msg_encuesta = (
                f"⭐ *¡Gracias por tu visita a {neg_nombre}!*\n\n"
                f"Hola *{cliente_nom}*, tu servicio de *{serv_nom}* con *{esp_nom}* ha finalizado.\n\n"
                f"1️⃣ *Primero:* ¿Cómo calificas el servicio de *{neg_nombre}*?\n"
                "Responde con el número de estrellas (del *1 al 5*):\n"
                "*5* ⭐⭐⭐⭐⭐ Excelente\n"
                "*4* ⭐⭐⭐⭐☆ Muy bueno\n"
                "*3* ⭐⭐⭐☆☆ Bueno\n"
                "*2* ⭐⭐☆☆☆ Regular\n"
                "*1* ⭐☆☆☆☆ Por mejorar"
            )
            db.setdefault("whatsapp_outbox", []).append({
                "id": f"surv-1-{cid}",
                "negocioTel": tel,
                "to": num_wa,
                "toJid": wa_jid,
                "mensaje": msg_encuesta,
            })
            if num_wa:
                enviar_mensaje_whatsapp(num_wa, msg_encuesta)
            surveys[survey_key] = {
                "citaId": cid,
                "fp": fp,
                "negocioTel": tel,
                "negocio": neg_nombre,
                "cliente": cliente_nom,
                "servicio": serv_nom,
                "especialista": esp_nom,
                "fecha": fecha_c or datetime.now().date().isoformat(),
                "step": "local",
                "estrellasLocal": 5,
            }
            survey_sent.add(cid)
            survey_sent.add(fp)
        db["whatsapp_survey_sent"] = list(survey_sent)

        # Enviar recordatorio automático de 15 días por el Bot del local cuando un cliente cumple >= 15 días desde su última visita
        hoy_iso = ahora.date().isoformat()
        rem15_sent = db.setdefault("whatsapp_15d_sent", {})
        slug_neg = _slugify(neg_nombre)
        link_res = f"http://127.0.0.1:5000/reservar/{slug_neg}"
        for cl in clientes_list:
            tel_cli = re.sub(r"\D", "", str(cl.get("telefono") or ""))[-10:]
            if len(tel_cli) != 10:
                continue
            num_wa = f"57{tel_cli}"
            ultima_vis = str(cl.get("ultima") or "").strip()
            dias_vis = _dias_entre(ultima_vis, hoy_iso) if ultima_vis else 0
            if dias_vis < 15:
                continue
            key_15 = f"{tel}:{num_wa}"
            ult_envio = rem15_sent.get(key_15) or cl.get("ultimoRecordatorio") or ""
            if ult_envio and _dias_entre(ult_envio, hoy_iso) < 15:
                continue
            ultima_cita = next(
                (
                    c for c in reversed((store_data or {}).get("citas") or [])
                    if re.sub(r"\D", "", str(c.get("telefono") or ""))[-10:] == tel_cli
                    and c.get("estado") in ("completada", "pagada")
                ),
                None,
            )
            serv_ult = (ultima_cita or {}).get("servicio") or "servicio"
            msg_15d = (
                f"👋 ¡Hola *{cl.get('nombre') or 'Cliente'}*! Han pasado *15 días* desde tu último *{serv_ult}* en *{neg_nombre}*.\n\n"
                "¿Deseas agendar tu próxima cita?\n"
                "Responde *1* y te muestro los horarios disponibles aquí mismo por WhatsApp.\n\n"
                f"_(También puedes reservar en línea: {link_res})_"
            )
            db.setdefault("whatsapp_outbox", []).append({
                "id": f"rem15-{num_wa}-{hoy_iso}",
                "negocioTel": tel,
                "to": num_wa,
                "mensaje": msg_15d,
            })
            enviar_mensaje_whatsapp(num_wa, msg_15d)
            rem15_sent[key_15] = hoy_iso
            cl["ultimoRecordatorio"] = hoy_iso
    except Exception:
        pass

    DATA_PATH.write_text(json.dumps(db, ensure_ascii=False, indent=2), encoding="utf-8")
    return tel


def procesar_respuesta_encuesta(remitente: str, texto: str) -> str | None:
    """Procesa la calificación por estrellas (1° local/servicio, 2° especialista/barbero) si el cliente tiene una encuesta activa."""
    num = normalizar_telefono_co(remitente)
    if not num:
        return None
    db = cargar_estados()
    surveys = db.get("whatsapp_surveys") or {}
    enc = surveys.get(num)
    if not enc:
        return None

    t = str(texto or "").strip()
    m_num = re.search(r"\b([1-5])\b", t)
    cnt_stars = t.count("⭐") + t.count("★")
    estrellas = int(m_num.group(1)) if m_num else (min(5, cnt_stars) if cnt_stars > 0 else 0)
    if estrellas < 1 or estrellas > 5:
        return None

    barra = "⭐" * estrellas + "☆" * (5 - estrellas)

    if enc.get("step") == "local":
        enc["estrellasLocal"] = estrellas
        enc["step"] = "especialista"
        surveys[num] = enc
        DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
        DATA_PATH.write_text(json.dumps(db, ensure_ascii=False, indent=2), encoding="utf-8")
        return (
            f"¡Gracias! Calificaste a *{enc.get('negocio')}* con *{estrellas}/5* ({barra}).\n\n"
            f"2️⃣ *Ahora:* ¿Cómo calificas la atención de tu especialista *{enc.get('especialista')}*?\n"
            "Responde con el número de estrellas (del *1 al 5*):\n"
            "*5* ⭐⭐⭐⭐⭐ Excelente\n"
            "*4* ⭐⭐⭐⭐☆ Muy bueno\n"
            "*3* ⭐⭐⭐☆☆ Bueno\n"
            "*2* ⭐⭐☆☆☆ Regular\n"
            "*1* ⭐☆☆☆☆ Por mejorar"
        )

    # Paso 2: calificación del especialista
    est_local = int(enc.get("estrellasLocal") or 5)
    est_esp = estrellas
    barra_local = "⭐" * est_local + "☆" * (5 - est_local)
    hoy_iso = datetime.now().date().isoformat()
    cid = enc.get("citaId") or str(int(datetime.now().timestamp() * 1000))

    resena_servicio = {
        "id": f"res-srv-{cid}",
        "tipo": "servicio",
        "cliente": enc.get("cliente") or "Cliente",
        "objetivo": enc.get("servicio") or "Servicio",
        "trabajador": enc.get("especialista") or "",
        "estrellas": est_local,
        "comentario": f"Calificación por WhatsApp para {enc.get('negocio')}",
        "fecha": hoy_iso,
    }
    resena_trabajador = {
        "id": f"res-trb-{cid}",
        "tipo": "trabajador",
        "cliente": enc.get("cliente") or "Cliente",
        "objetivo": enc.get("especialista") or "Especialista",
        "trabajador": enc.get("especialista") or "Especialista",
        "estrellas": est_esp,
        "comentario": f"Atención en {enc.get('servicio')}",
        "fecha": hoy_iso,
    }

    neg_tel = enc.get("negocioTel") or ""
    target = (db.get("by_phone") or {}).get(neg_tel) or db.get("latest")
    if target and target.get("store"):
        st = target["store"]
        st.setdefault("resenas", []).insert(0, resena_trabajador)
        st.setdefault("resenas", []).insert(0, resena_servicio)
        st.setdefault("publicQueue", []).append({
            "resenas": [resena_servicio, resena_trabajador],
        })
        if db.get("latest") and db["latest"].get("telefono") == target.get("telefono"):
            db["latest"]["store"] = st

    del surveys[num]
    DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    DATA_PATH.write_text(json.dumps(db, ensure_ascii=False, indent=2), encoding="utf-8")

    return (
        f"🙌 *¡Muchas gracias por tu calificación, {enc.get('cliente')}!*\n\n"
        f"• *{enc.get('negocio')}:* {barra_local} ({est_local}/5)\n"
        f"• *{enc.get('especialista')}:* {barra} ({est_esp}/5)\n\n"
        "Tu opinión ya quedó registrada. ¡Te esperamos pronto!"
    )


def obtener_estado_por_telefono(telefono: str = "", estricto: bool = False) -> dict | None:
    db = cargar_estados()
    tel = normalizar_telefono_co(telefono)
    if tel and tel in db.get("by_phone", {}):
        return db["by_phone"][tel]
    if estricto:
        return None
    return db.get("latest")


def _slugify(nombre: str) -> str:
    s = _norm(nombre)
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-") or "mi-estudio"


def obtener_estado_por_slug(slug: str = "") -> dict | None:
    objetivo = _slugify(slug)
    if not objetivo:
        return None
    db = cargar_estados()
    coincidencias = []
    for item in (db.get("by_phone") or {}).values():
        nom = (item.get("user") or {}).get("nombre", "")
        if _slugify(nom) == objetivo:
            coincidencias.append(item)
    if coincidencias:
        coincidencias.sort(key=lambda x: str(x.get("updated_at") or ""), reverse=True)
        return coincidencias[0]
    return None


def _sumar_minutos_hhmm(hhmm: str, mins: int) -> str:
    try:
        h, m = map(int, str(hhmm).split(":"))
    except Exception:
        return "09:30"
    tot = min(23 * 60 + 59, h * 60 + m + int(mins or 30))
    return f"{tot // 60:02d}:{tot % 60:02d}"


def registrar_reserva_publica(slug: str, data: dict) -> tuple[bool, dict]:
    db = cargar_estados()
    estado = obtener_estado_por_slug(slug)
    if not estado or not estado.get("store"):
        return False, {"error": "No se encontró el negocio para este enlace."}

    st = estado["store"]
    sus = st.get("suscripcion") or {}
    hoy_iso = datetime.now().date().isoformat()
    fin_sus = sus.get("fechaFin") or hoy_iso
    if sus.get("estado") == "vencida" or fin_sus < hoy_iso:
        return False, {"error": "Este estudio tiene su suscripción vencida temporalmente."}

    nombre = str(data.get("nombre") or "").strip()
    tel_dig = re.sub(r"\D", "", str(data.get("telefono") or ""))[-10:]
    correo = str(data.get("correo") or "").strip() or "-"
    serv_nombre = str(data.get("servicio") or "").strip()
    esp_nombre = str(data.get("especialista") or "").strip()
    fecha = str(data.get("fecha") or "").strip()
    hora = str(data.get("hora") or "").strip()

    if not nombre or len(tel_dig) != 10 or not serv_nombre or not fecha or not hora:
        return False, {"error": "Completa tu nombre, WhatsApp (10 dígitos), servicio, fecha y hora."}

    servicios = st.get("servicios") or []
    serv_obj = next((s for s in servicios if s.get("nombre") == serv_nombre), None)
    precio = float((serv_obj or {}).get("precio") or 0)
    duracion = int((serv_obj or {}).get("duracion") or 45)
    comision = float((serv_obj or {}).get("comision") or 40)

    hora_fin = _sumar_minutos_hhmm(hora, duracion)

    def _hhmm_a_min(hhmm: str) -> int:
        try:
            h, m = map(int, str(hhmm).split(":"))
            return h * 60 + m
        except Exception:
            return 0

    ini_nueva = _hhmm_a_min(hora)
    fin_nueva = max(ini_nueva + 15, _hhmm_a_min(hora_fin))

    def _esp_esta_ocupado(nombre_esp: str) -> bool:
        norm_esp = _norm(nombre_esp)
        for c in (st.get("citas") or []):
            if c.get("estado") == "cancelada" or c.get("fecha") != fecha:
                continue
            if norm_esp and _norm(c.get("especialista")) and _norm(c.get("especialista")) != norm_esp:
                continue
            c_ini = _hhmm_a_min(c.get("hora", ""))
            c_fin = max(c_ini + 15, _hhmm_a_min(c.get("horaFin") or _sumar_minutos_hhmm(c.get("hora", ""), 45)))
            if ini_nueva < c_fin and fin_nueva > c_ini:
                return True
        return False

    especialistas = [e for e in (st.get("especialistas") or []) if e.get("activo", True) is not False]
    if not esp_nombre or esp_nombre == "__cualquiera__":
        esp_libre = next((e.get("nombre") for e in especialistas if e.get("nombre") and not _esp_esta_ocupado(e.get("nombre"))), None)
        if especialistas and not esp_libre:
            return False, {"error": f"El horario de {_fmt_hora12(hora)} ya está ocupado. Por favor elige otra hora disponible."}
        esp_nombre = esp_libre or (especialistas[0].get("nombre") if especialistas else "Equipo")
        if not especialistas and _esp_esta_ocupado(""):
            return False, {"error": f"El horario de {_fmt_hora12(hora)} ya está ocupado. Por favor elige otra hora disponible."}
    else:
        if _esp_esta_ocupado(esp_nombre):
            return False, {"error": f"El horario de {_fmt_hora12(hora)} ya está ocupado con {esp_nombre}. Por favor elige otra hora."}

    nueva_cita = {
        "id": f"enl-{int(datetime.now().timestamp() * 1000)}",
        "cliente": nombre,
        "telefono": f"+57 {tel_dig}",
        "servicio": serv_nombre,
        "precio": precio,
        "comisionPct": comision,
        "cortesia": False,
        "especialista": esp_nombre,
        "fecha": fecha,
        "hora": hora,
        "horaFin": hora_fin,
        "estado": "agendada",
        "origen": "enlace",
    }

    st.setdefault("citas", []).append(nueva_cita)
    clientes = st.setdefault("clientes", [])
    nuevo_cliente = None
    if not any(re.sub(r"\D", "", str(c.get("telefono") or "")).endswith(tel_dig) for c in clientes):
        nuevo_cliente = {
            "nombre": nombre,
            "telefono": f"+57 {tel_dig}",
            "correo": correo,
            "ultima": fecha,
        }
        clientes.append(nuevo_cliente)

    st.setdefault("publicQueue", []).append({
        "cita": nueva_cita,
        "cliente": nuevo_cliente,
    })

    usr = estado.get("user") or {}
    neg_nombre = usr.get("nombre") or "Nuestro Estudio"
    ubicacion = ", ".join(x for x in [usr.get("direccion"), usr.get("ciudad")] if x) or "En nuestro local"
    maps_query = ", ".join(x for x in [usr.get("direccion"), usr.get("ciudad")] if x) or neg_nombre or "Colombia"
    maps_url = f"https://www.google.com/maps/search/?api=1&query={urllib.parse.quote(maps_query, safe='')}"
    hora_ini_12 = _fmt_hora12(hora)
    hora_ini_12_upper = _fmt_hora12_upper(hora)
    fecha_bonita = _fmt_dia_fecha_es(fecha)
    codigo_reserva = f"TX-{str(nueva_cita['id'])[-5:]}"

    mensaje_wa = (
        f"✅ *{nombre}, ¡tu cita está confirmada!*\n\n"
        f"✂️ *Servicio:* {serv_nombre} ({_money(precio)} COP · {duracion} min)\n"
        f"💈 *Especialista:* {esp_nombre}\n"
        f"📅 *Fecha y Hora:* {fecha_bonita} · {hora_ini_12_upper}\n"
        f"📍 *Ubicación:* {maps_url}\n\n"
        "⏰ _Te sugerimos llegar *15 minutos antes*. Recibirás un recordatorio automático 20 minutos antes de tu cita._\n\n"
        "_(Si necesitas modificar o cancelar tu cita, responde *5* o escribe *Menú*)_."
    )

    tel_neg_out = normalizar_telefono_co(estado.get("telefono", "") or usr.get("telefono", ""))

    db.setdefault("whatsapp_outbox", []).append({
        "id": nueva_cita["id"],
        "negocioTel": tel_neg_out,
        "to": f"57{tel_dig}",
        "mensaje": mensaje_wa,
    })

    # Programar recordatorio automático exactamente 20 minutos antes de la cita (hora Colombia UTC-5)
    try:
        dt_cita = datetime.strptime(f"{fecha} {hora}", "%Y-%m-%d %H:%M")
        dt_rec = dt_cita - timedelta(minutes=20)
        ya_paso_ventana = _ahora_colombia() > dt_rec + timedelta(seconds=90)
        msg_recordatorio = (
            f"🔔 *Recordatorio de tu cita en {neg_nombre}*\n\n"
            f"Hola *{nombre}*, te recordamos que tu cita de *{serv_nombre}* con *{esp_nombre}* "
            f"comienza en *20 minutos* (*{hora_ini_12}*).\n"
            f"📍 *Dirección:* {ubicacion}\n\n"
            "⏰ Recuerda estar *15 minutos antes* en el local para atenderte a tiempo. ¡Te esperamos!"
        )
        db.setdefault("whatsapp_reminders", []).append({
            "id": f"rem-{nueva_cita['id']}",
            "citaId": nueva_cita["id"],
            "negocioTel": tel_neg_out,
            "to": f"57{tel_dig}",
            "correo": correo if "@" in correo else "",
            "cliente": nombre,
            "negocio": neg_nombre,
            "ubicacion": ubicacion,
            "cita": nueva_cita,
            "send_at": dt_rec.isoformat(timespec="seconds"),
            "cita_at": dt_cita.isoformat(timespec="seconds"),
            "mensaje": msg_recordatorio,
            "enviado": ya_paso_ventana,
            "correo_enviado_rem": ya_paso_ventana or not (correo and "@" in correo),
        })
    except Exception:
        pass

    # Intentar envío vía Meta Cloud API si está configurado
    enviar_mensaje_whatsapp(f"57{tel_dig}", mensaje_wa)

    # Notificar por WhatsApp ÚNICAMENTE al número del especialista con quien hicieron esta reserva
    try:
        _encolar_notificacion_especialista_cita(
            db=db,
            tel_negocio=tel_neg_out,
            neg_nombre=neg_nombre,
            id_establecimiento=str(usr.get("id_establecimiento") or ""),
            especialistas_store=st.get("especialistas") or [],
            cita=nueva_cita,
            codigo_reserva=codigo_reserva,
        )
    except Exception:
        pass

    # Envío de confirmación por correo electrónico en segundo plano
    correo_enviado = False
    if correo and "@" in correo:
        correo_enviado = True
        threading.Thread(
            target=enviar_correo_confirmacion,
            args=(correo, nombre, neg_nombre, nueva_cita, ubicacion, codigo_reserva),
            daemon=True,
        ).start()

    tel_key = normalizar_telefono_co(estado.get("telefono", ""))
    if tel_key and tel_key in (db.get("by_phone") or {}):
        db["by_phone"][tel_key]["store"] = st
        db["by_phone"][tel_key]["updated_at"] = datetime.now().isoformat(timespec="seconds")
    if db.get("latest") and db["latest"].get("telefono") == estado.get("telefono"):
        db["latest"]["store"] = st
        db["latest"]["updated_at"] = datetime.now().isoformat(timespec="seconds")

    DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    DATA_PATH.write_text(json.dumps(db, ensure_ascii=False, indent=2), encoding="utf-8")

    # Persistir inmediatamente en Supabase para que la cita NUNCA dependa de que el panel esté abierto
    try:
        from services.supabase_sync_service import guardar_cita_directa_supabase

        nueva_cita_db = {**nueva_cita, "codigoReserva": codigo_reserva, "correo": correo if "@" in correo else ""}
        threading.Thread(
            target=guardar_cita_directa_supabase,
            kwargs={
                "est_id": str(usr.get("id_establecimiento") or ""),
                "cita": nueva_cita_db,
                "cliente": nuevo_cliente,
                "email_negocio": str(usr.get("email") or ""),
            },
            daemon=True,
        ).start()
    except Exception as e_sb:
        print(f"[Reserva Pública] Aviso al persistir en Supabase: {e_sb}")

    return True, {
        "cita": nueva_cita,
        "codigo": codigo_reserva,
        "whatsappEnviado": True,
        "correoEnviado": correo_enviado,
        "correo": correo if "@" in correo else "",
        "mensajeWa": mensaje_wa,
    }


def consumir_whatsapp_outbox() -> list:
    with _STATE_LOCK:
        return _consumir_whatsapp_outbox_unlocked()


def _consumir_whatsapp_outbox_unlocked() -> list:
    db = cargar_estados()
    items = list(db.get("whatsapp_outbox") or [])
    changed = bool(items)
    if items:
        db["whatsapp_outbox"] = []

    # Verificar si hay recordatorios exactamente 20 minutos antes de la cita listos para enviar (hora Colombia UTC-5)
    reminders = db.get("whatsapp_reminders") or []
    ahora = _ahora_colombia()
    for rem in reminders:
        if rem.get("enviado"):
            continue
        try:
            dt_send = datetime.fromisoformat(str(rem["send_at"])[:19])
            datetime.fromisoformat(str(rem["cita_at"])[:19])
        except Exception:
            rem["enviado"] = True
            changed = True
            continue

        # Si ya pasó la ventana de 20 minutos antes (por más de 90 segundos), descartar para que NUNCA se envíe tarde
        if ahora > dt_send + timedelta(seconds=90):
            rem["enviado"] = True
            changed = True
            continue

        # Enviar puntualmente cuando llegamos exactamente al minuto 20 antes de la cita (dt_send <= ahora <= dt_send + 90s)
        if ahora >= dt_send:
            rem["enviado"] = True
            changed = True
            items.append({
                "id": rem.get("id"),
                "negocioTel": rem.get("negocioTel") or "",
                "to": rem.get("to"),
                "mensaje": rem.get("mensaje"),
            })
            enviar_mensaje_whatsapp(rem.get("to", ""), rem.get("mensaje", ""))
            correo_rem = rem.get("correo") or ""
            if correo_rem and "@" in correo_rem and not rem.get("correo_enviado_rem"):
                rem["correo_enviado_rem"] = True
                threading.Thread(
                    target=enviar_correo_recordatorio,
                    args=(
                        correo_rem,
                        rem.get("cliente", "Cliente"),
                        rem.get("negocio", "Nuestro Estudio"),
                        rem.get("cita") or {},
                        rem.get("ubicacion", ""),
                    ),
                    daemon=True,
                ).start()

    if changed:
        DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
        DATA_PATH.write_text(json.dumps(db, ensure_ascii=False, indent=2), encoding="utf-8")
    return items


def procesar_recordatorios_correo() -> int:
    """Revisa recordatorios de 20 min antes y envía el correo electrónico de forma independiente a WhatsApp."""
    pendientes = []
    with _STATE_LOCK:
        db = cargar_estados()
        reminders = db.get("whatsapp_reminders") or []
        ahora = _ahora_colombia()
        changed = False
        for rem in reminders:
            if rem.get("correo_enviado_rem"):
                continue
            correo_rem = (rem.get("correo") or "").strip()
            if not correo_rem or "@" not in correo_rem:
                rem["correo_enviado_rem"] = True
                changed = True
                continue
            try:
                dt_send = datetime.fromisoformat(str(rem["send_at"])[:19])
            except Exception:
                rem["correo_enviado_rem"] = True
                changed = True
                continue
            if ahora > dt_send + timedelta(seconds=90):
                rem["correo_enviado_rem"] = True
                changed = True
                continue
            if ahora >= dt_send:
                rem["correo_enviado_rem"] = True
                changed = True
                pendientes.append(dict(rem))
        if changed:
            DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
            DATA_PATH.write_text(json.dumps(db, ensure_ascii=False, indent=2), encoding="utf-8")

    enviados = 0
    for rem in pendientes:
        ok, detail = enviar_correo_recordatorio(
            rem.get("correo", ""),
            rem.get("cliente", "Cliente"),
            rem.get("negocio", "Nuestro Estudio"),
            rem.get("cita") or {},
            rem.get("ubicacion", ""),
        )
        if ok:
            enviados += 1
        else:
            print(f"[Correo Recordatorio] No enviado a {rem.get('correo')}: {detail}")
    return enviados


def solicitar_conexion_bot_local(telefono: str, accion: str = "conectar") -> dict:
    with _STATE_LOCK:
        db = cargar_estados()
        tel = normalizar_telefono_co(telefono)
        if not tel:
            return {"ok": False, "error": "Ingresa un número de WhatsApp válido de 10 dígitos."}
        sess = db.setdefault("whatsapp_bot_sessions", {}).setdefault(tel, {})
        sess["telefono"] = tel
        sess["accion"] = accion
        if accion == "conectar":
            sess["estado"] = sess.get("estado") if sess.get("estado") == "connected" else "starting"
        elif accion == "reiniciar":
            sess["estado"] = "restarting"
            sess["qr"] = ""
        elif accion == "desconectar":
            sess["estado"] = "disconnecting"
            sess["qr"] = ""
        sess["updated_at"] = datetime.now().isoformat(timespec="seconds")
        DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
        DATA_PATH.write_text(json.dumps(db, ensure_ascii=False, indent=2), encoding="utf-8")
        return {"ok": True, "session": sess}


def actualizar_sesion_bot_local(telefono: str, estado: str, qr_data_url: str = "", numero_vinculado: str = "") -> dict:
    with _STATE_LOCK:
        db = cargar_estados()
        tel = normalizar_telefono_co(telefono) or "default"
        sess = db.setdefault("whatsapp_bot_sessions", {}).setdefault(tel, {})
        sess["telefono"] = tel
        sess["estado"] = estado
        if qr_data_url is not None:
            sess["qr"] = qr_data_url
        if numero_vinculado:
            sess["numeroVinculado"] = numero_vinculado
        if estado in ("connected", "qr", "disconnected"):
            sess["accion"] = ""
        sess["updated_at"] = datetime.now().isoformat(timespec="seconds")
        DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
        DATA_PATH.write_text(json.dumps(db, ensure_ascii=False, indent=2), encoding="utf-8")
        return sess


def obtener_sesiones_bot() -> dict:
    with _STATE_LOCK:
        db = cargar_estados()
        sessions = db.setdefault("whatsapp_bot_sessions", {})
        changed = False
        # Auto-conectar cualquier negocio registrado en Turnix para que su QR o sesión esté siempre lista
        for tel_key, item in (db.get("by_phone") or {}).items():
            if tel_key and tel_key not in sessions:
                sessions[tel_key] = {
                    "telefono": tel_key,
                    "negocio": (item.get("user") or {}).get("nombre") or "Mi Negocio",
                    "estado": "starting",
                    "accion": "conectar",
                    "qr": "",
                    "updated_at": datetime.now().isoformat(timespec="seconds"),
                }
                changed = True
        if changed:
            DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
            DATA_PATH.write_text(json.dumps(db, ensure_ascii=False, indent=2), encoding="utf-8")
        return sessions


def _responder_cliente_con_gemini(pregunta: str, contexto_local: dict) -> str | None:
    """Usa Gemini para responder preguntas libres de clientes sobre un negocio específico (servicios, precios, horarios, ubicación)."""
    try:
        reload_env()
    except Exception:
        pass
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None

    modelo = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent?key={api_key}"

    instrucciones = (
        "Eres el asistente virtual de WhatsApp del negocio indicado en el JSON. "
        "Responde en español, amable, natural y breve (formato WhatsApp con *negritas*, sin tablas Markdown). "
        "REGLA ESTRICTA: NO saludes al inicio de tu respuesta (no digas 'Hola', '¡Hola!', 'Buenos días', 'Buenas tardes', 'Buenas noches' ni 'Bienvenido/a'); ve directo a responder. "
        "Usa ÚNICAMENTE los datos reales del negocio en el JSON (servicios, precios en COP $, especialistas, horarios y dirección). No inventes precios ni servicios que no estén en el JSON. "
        "Al final, si aplica, recuérdale brevemente que puede responder *1* para agendar una cita aquí mismo o *Menú* para ver las opciones."
    )

    body = json.dumps({
        "system_instruction": {"parts": [{"text": instrucciones}]},
        "contents": [{
            "role": "user",
            "parts": [{
                "text": f"Datos del negocio (JSON):\n{json.dumps(contexto_local, ensure_ascii=False)}\n\nMensaje del cliente:\n{pregunta}"
            }],
        }],
        "generationConfig": {
            "temperature": 0.35,
            "maxOutputTokens": 700,
            "thinkingConfig": {"thinkingBudget": 0},
        },
    }).encode("utf-8")

    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            cands = data.get("candidates") or []
            if not cands:
                return None
            parts = ((cands[0].get("content") or {}).get("parts")) or []
            texto = "".join(p.get("text", "") for p in parts).strip()
            return _quitar_saludo_inicial(texto) if texto else None
    except Exception as e:
        print(f"[Turnix IA Cliente] Error Gemini: {e}")
        return None


def responder_bot_cliente_local(mensaje: str, estado: dict | None) -> str:
    """Responde automáticamente a los clientes que escriben al WhatsApp del local (horarios, servicios, precios, dirección e IA Gemini)."""
    if not estado or not estado.get("store"):
        return "Gracias por escribirnos. En un momento te atenderemos."
    q = _norm(mensaje)
    st = estado["store"]
    usr = estado.get("user") or {}
    cfg = st.get("configuracion") or {}
    neg = usr.get("nombre") or "Nuestro Estudio"
    slug = _slugify(neg)
    base_url = os.getenv("TURNIX_PUBLIC_URL", "").strip().rstrip("/") or "https://turnix-studio-production.up.railway.app"
    link_reservas = f"{base_url}/reservar/{slug}"
    ubicacion = ", ".join(x for x in [usr.get("direccion"), usr.get("ciudad")] if x) or "Consulta nuestra ubicación"
    servicios = [s for s in (st.get("servicios") or []) if s.get("activo", True) is not False and s.get("nombre")]
    especialistas = [e for e in (st.get("especialistas") or []) if e.get("activo", True) is not False and e.get("nombre")]
    dias = ", ".join(cfg.get("diasAtencion") or ["Lunes a Sábado"])
    horario = f"{cfg.get('horaAbre', '09:00 AM')} a {cfg.get('horaCierra', '06:00 PM')}"

    # Calcular horas libres reales de HOY (hora Colombia UTC-5) considerando citas de web, móvil y WhatsApp
    ahora_col = datetime.utcnow() - timedelta(hours=5)
    hoy_col_iso = ahora_col.date().isoformat()
    ahora_min = ahora_col.hour * 60 + ahora_col.minute
    citas_all = [c for c in ((st.get("citas") or []) + (st.get("publicQueue") or [])) if isinstance(c, dict)]
    citas_hoy_act = [c for c in citas_all if c.get("fecha") == hoy_col_iso and c.get("estado") != "cancelada"]

    def _parse_12_min(txt: str, def_h: int) -> int:
        m = re.match(r"^\s*(\d{1,2}):(\d{2})\s*(AM|PM)?\s*$", str(txt or ""), flags=re.IGNORECASE)
        if not m:
            return def_h * 60
        h, mn = int(m.group(1)), int(m.group(2))
        p = (m.group(3) or "").upper()
        if p == "PM" and h < 12:
            h += 12
        if p == "AM" and h == 12:
            h = 0
        return h * 60 + mn

    ini_m = _parse_12_min(cfg.get("horaAbre", "09:00 AM"), 9)
    fin_m = max(ini_m + 60, _parse_12_min(cfg.get("horaCierra", "06:00 PM"), 18))
    esps_noms = [e.get("nombre") for e in especialistas] or ["Equipo"]
    horas_libres_hoy = []
    for m_slot in range(ini_m, fin_m - 29, 30):
        if m_slot <= ahora_min:
            continue
        hhmm_s = f"{m_slot // 60:02d}:{m_slot % 60:02d}"
        s_ini, s_fin = m_slot, m_slot + 30
        hay_esp_libre = False
        for enom in esps_noms:
            en_norm = _norm(enom)
            choca = False
            for ct in citas_hoy_act:
                ct_esp = _norm(ct.get("especialista") or "")
                if len(esps_noms) > 1 and ct_esp and ct_esp != en_norm:
                    continue
                ct_h = str(ct.get("hora") or "00:00")[:5]
                if ":" not in ct_h:
                    continue
                ch_h, ch_m = map(int, ct_h.split(":"))
                c_ini = ch_h * 60 + ch_m
                ct_hf = str(ct.get("horaFin") or "")[:5]
                if ":" in ct_hf:
                    fh, fm = map(int, ct_hf.split(":"))
                    c_fin = fh * 60 + fm
                else:
                    c_fin = c_ini + 30
                if s_ini < c_fin and c_ini < s_fin:
                    choca = True
                    break
            if not choca:
                hay_esp_libre = True
                break
        if hay_esp_libre:
            horas_libres_hoy.append(_fmt_hora12(hhmm_s))

    contexto_local = {
        "negocio": neg,
        "categoria": usr.get("vertical") or "",
        "ubicacion": ubicacion,
        "diasAtencion": dias,
        "horario": horario,
        "fechaHoyColombia": hoy_col_iso,
        "horaActualColombia": _fmt_hora12(ahora_col.strftime("%H:%M")),
        "horasLibresHoy": horas_libres_hoy[:18],
        "linkReservas": link_reservas,
        "especialistas": [e.get("nombre") for e in especialistas[:12]],
        "servicios": [
            {"nombre": s.get("nombre"), "precioCOP": s.get("precio"), "duracionMin": s.get("duracion") or 45}
            for s in servicios[:20]
        ],
    }
    resp_ia = _responder_cliente_con_gemini(mensaje, contexto_local)
    if resp_ia:
        return resp_ia

    return (
        f"En *{neg}* puedes responder *1* para agendar una cita, *2* para ver servicios y precios, "
        f"*3* para consultar horarios o *Menú* para ver todas las opciones."
    )


def _cargar_smtp_env():
    try:
        reload_env()
    except Exception:
        pass
    return (
        os.getenv("SMTP_USER", "").strip(),
        os.getenv("SMTP_PASS", "").strip(),
        os.getenv("SMTP_HOST", "smtp.gmail.com").strip(),
        int(os.getenv("SMTP_PORT", "587") or 587),
    )


def enviar_correo_recordatorio(
    destino_email: str,
    cliente_nombre: str,
    negocio_nombre: str,
    cita: dict,
    ubicacion: str,
) -> tuple[bool, str]:
    smtp_user, smtp_pass, smtp_host, smtp_port = _cargar_smtp_env()
    hora_ini = _fmt_hora12_upper(cita.get("hora", ""))
    asunto = f"🔔 Recordatorio: Tu cita en {negocio_nombre} es en 20 minutos"
    text_body = (
        f"Hola {cliente_nombre},\n\n"
        f"Te recordamos que tu cita de {cita.get('servicio')} con {cita.get('especialista')} "
        f"en {negocio_nombre} comienza en 20 minutos ({hora_ini}).\n"
        f"Dirección: {ubicacion}\n\n"
        "⏰ Recuerda estar 15 minutos antes en el local para atenderte a tiempo. ¡Te esperamos!"
    )
    html_body = f"""
    <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:520px;margin:0 auto;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;background:#ffffff;color:#0f172a;">
      <div style="background:linear-gradient(100deg,#16a8c7,#267bc7,#4353b3);color:#ffffff;padding:22px;text-align:center;">
        <div style="font-size:13px;opacity:0.9;margin-bottom:4px;">RECORDATORIO DE CITA</div>
        <h2 style="margin:0;font-size:21px;">{negocio_nombre}</h2>
      </div>
      <div style="padding:24px;">
        <p style="margin:0 0 14px;font-size:15px;">Hola <strong>{cliente_nombre}</strong>, te recordamos que tu cita comienza en <strong>20 minutos</strong>:</p>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;font-size:14px;line-height:1.7;">
          <div><strong>Servicio:</strong> {cita.get('servicio')}</div>
          <div><strong>Especialista:</strong> {cita.get('especialista')}</div>
          <div><strong>Hora:</strong> {hora_ini}</div>
          <div><strong>Dirección:</strong> {ubicacion}</div>
        </div>
        <p style="margin:16px 0 0;font-size:13px;color:#1e40af;background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:12px;">
          ⏰ Recuerda llegar <strong>15 minutos antes</strong> para atenderte a tiempo. ¡Te esperamos!
        </p>
      </div>
    </div>
    """

    # 1. Google Apps Script HTTPS (puerto 443, funciona en Railway)
    if os.getenv("MAIL_WEBHOOK_URL", "").strip():
        ok_w, det_w = _enviar_via_apps_script_https(
            destino_email, asunto, html_body, text_body, from_name=f"{negocio_nombre} · Turnix"
        )
        if ok_w:
            print(f"[Correo Recordatorio] Enviado vía Apps Script a {destino_email}")
            return True, "Recordatorio enviado"
        print(f"[Correo Recordatorio] Apps Script falló: {det_w}")

    # 2. Brevo API HTTPS (puerto 443)
    if os.getenv("BREVO_API_KEY", "").strip():
        ok_b, det_b = _enviar_via_brevo_https(destino_email, asunto, html_body, text_body, smtp_user)
        if ok_b:
            print(f"[Correo Recordatorio] Enviado vía Brevo a {destino_email}")
            return True, "Recordatorio enviado"
        print(f"[Correo Recordatorio] Brevo falló: {det_b}")

    # 3. Respaldo SMTP directo (587 / 465)
    if not smtp_user or not smtp_pass:
        print(f"[Correo Recordatorio] Sin transporte configurado para {destino_email}")
        return False, "SMTP no configurado"

    msg = EmailMessage()
    msg["Subject"] = asunto
    msg["From"] = f"{negocio_nombre} · Turnix <{smtp_user}>"
    msg["To"] = destino_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")
    try:
        with smtplib.SMTP(smtp_host, smtp_port, timeout=10) as server:
            server.starttls()
            server.login(smtp_user, smtp_pass)
            server.send_message(msg)
        return True, "Recordatorio enviado"
    except Exception as e1:
        try:
            with smtplib.SMTP_SSL(smtp_host, 465, timeout=10) as server:
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
            return True, "Recordatorio enviado"
        except Exception as e2:
            print(f"[Correo Recordatorio] Error SMTP ({destino_email}): {e1} / {e2}")
            return False, str(e1)


def enviar_correo_confirmacion(
    destino_email: str,
    cliente_nombre: str,
    negocio_nombre: str,
    cita: dict,
    ubicacion: str,
    codigo: str,
) -> tuple[bool, str]:
    smtp_user, smtp_pass, smtp_host, smtp_port = _cargar_smtp_env()

    hora_ini = _fmt_hora12_upper(cita.get("hora", ""))
    fecha_bonita = _fmt_dia_fecha_es(cita.get("fecha", ""))
    precio_txt = _money(cita.get("precio", 0))
    asunto = f"✅ Tu cita en {negocio_nombre} está confirmada ({codigo})"

    text_body = (
        f"Hola {cliente_nombre}, ¡tu cita en {negocio_nombre} está confirmada!\n\n"
        f"Servicio: {cita.get('servicio')} ({precio_txt} COP)\n"
        f"Especialista: {cita.get('especialista')}\n"
        f"Fecha y Hora: {fecha_bonita} · {hora_ini}\n"
        f"Ubicación: {ubicacion}\n"
        f"Código de reserva: {codigo}\n\n"
        "⏰ Te sugerimos llegar 15 minutos antes. Recibirás un recordatorio automático 20 minutos antes de tu cita.\n\n"
        "¡Te esperamos!"
    )
    html_body = f"""
    <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:520px;margin:0 auto;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;background:#ffffff;color:#0f172a;">
      <div style="background:linear-gradient(100deg,#16a8c7,#267bc7,#4353b3);color:#ffffff;padding:24px;text-align:center;">
        <div style="font-size:13px;opacity:0.9;margin-bottom:4px;">RESERVA CONFIRMADA · {codigo}</div>
        <h2 style="margin:0;font-size:22px;">{negocio_nombre}</h2>
      </div>
      <div style="padding:24px;">
        <p style="margin:0 0 16px;font-size:15px;">✅ <strong>{cliente_nombre}</strong>, ¡tu cita está confirmada!</p>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;font-size:14px;line-height:1.7;">
          <div><strong>Servicio:</strong> {cita.get('servicio')} ({precio_txt} COP)</div>
          <div><strong>Especialista:</strong> {cita.get('especialista')}</div>
          <div><strong>Fecha y Hora:</strong> {fecha_bonita} · {hora_ini}</div>
          <div><strong>Ubicación:</strong> {ubicacion}</div>
        </div>
        <div style="margin-top:14px;padding:12px 14px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;font-size:13px;color:#1e40af;">
          ⏰ <strong>Importante:</strong> Te sugerimos llegar <strong>15 minutos antes</strong>. Recibirás un recordatorio automático 20 minutos antes de tu cita.
        </div>
        <p style="margin:18px 0 0;font-size:13px;color:#64748b;text-align:center;">¡Te esperamos! · Agenda impulsada por Turnix</p>
      </div>
    </div>
    """

    # 1. Google Apps Script HTTPS (puerto 443, funciona en Railway)
    if os.getenv("MAIL_WEBHOOK_URL", "").strip():
        ok_w, det_w = _enviar_via_apps_script_https(
            destino_email, asunto, html_body, text_body, from_name=f"{negocio_nombre} · Turnix"
        )
        if ok_w:
            print(f"[Correo Confirmación] Enviado vía Apps Script a {destino_email}")
            return True, "Correo enviado vía HTTPS"
        print(f"[Correo Confirmación] Apps Script falló ({destino_email}): {det_w}")

    # 2. Brevo API HTTPS (puerto 443)
    if os.getenv("BREVO_API_KEY", "").strip():
        ok_b, det_b = _enviar_via_brevo_https(destino_email, asunto, html_body, text_body, smtp_user)
        if ok_b:
            print(f"[Correo Confirmación] Enviado vía Brevo a {destino_email}")
            return True, "Correo enviado vía Brevo"
        print(f"[Correo Confirmación] Brevo falló ({destino_email}): {det_b}")

    # 3. Respaldo SMTP directo (587 / 465)
    if not smtp_user or not smtp_pass:
        print(f"[Correo Confirmación] Sin transporte configurado (destino: {destino_email})")
        return False, "SMTP_USER / SMTP_PASS no configurados en .env"

    msg = EmailMessage()
    msg["Subject"] = asunto
    msg["From"] = f"{negocio_nombre} · Turnix <{smtp_user}>"
    msg["To"] = destino_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")
    try:
        with smtplib.SMTP(smtp_host, smtp_port, timeout=10) as server:
            server.starttls()
            server.login(smtp_user, smtp_pass)
            server.send_message(msg)
        print(f"[Correo Confirmación] Enviado vía SMTP 587 a {destino_email}")
        return True, "Correo enviado"
    except Exception as e1:
        try:
            with smtplib.SMTP_SSL(smtp_host, 465, timeout=10) as server:
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
            print(f"[Correo Confirmación] Enviado vía SMTP 465 a {destino_email}")
            return True, "Correo enviado"
        except Exception as e2:
            print(f"[Correo Confirmación] Error SMTP ({destino_email}): {e1} / {e2}")
            return False, str(e1)


def _enviar_via_apps_script_https(
    destino_email: str,
    asunto: str,
    html_body: str,
    text_body: str,
    from_name: str = "Turnix",
) -> tuple[bool, str]:
    url = os.getenv("MAIL_WEBHOOK_URL", "").strip()
    token = os.getenv("MAIL_WEBHOOK_TOKEN", "TURNIX_MAIL_2026").strip()
    if not url:
        return False, ""
    payload = json.dumps({
        "token": token,
        "to": destino_email,
        "subject": asunto,
        "html": html_body,
        "text": text_body,
        "fromName": from_name,
    }).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read().decode("utf-8", errors="ignore").strip()
            try:
                data = json.loads(raw)
                if isinstance(data, dict) and data.get("ok") is True:
                    return True, "Código enviado vía HTTPS"
                err_msg = data.get("error") if isinstance(data, dict) else raw[:160]
                return False, f"Apps Script rechazó el envío: {err_msg}"
            except Exception:
                # Google Apps Script devuelve HTML 200 cuando requiere permisos, caducó o excedió cuota: NO es éxito
                snippet = re.sub(r"\s+", " ", raw)[:160]
                return False, f"Apps Script devolvió respuesta no JSON (HTTP {resp.status}): {snippet}"
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="ignore")[:160]
        return False, f"Apps Script HTTP {e.code}: {body}"
    except Exception as e:
        return False, str(e)


def _enviar_via_brevo_https(destino_email: str, asunto: str, html_body: str, text_body: str, remitente_email: str) -> tuple[bool, str]:
    brevo_key = os.getenv("BREVO_API_KEY", "").strip()
    if not brevo_key:
        return False, ""
    sender_email = (
        os.getenv("BREVO_SENDER_EMAIL", "").strip()
        or remitente_email
        or "sqxsolutionstech@gmail.com"
    )
    payload = json.dumps({
        "sender": {"name": "Turnix", "email": sender_email},
        "to": [{"email": destino_email}],
        "subject": asunto,
        "htmlContent": html_body,
        "textContent": text_body,
    }).encode("utf-8")
    req = urllib.request.Request(
        "https://api.brevo.com/v3/smtp/email",
        data=payload,
        headers={
            "accept": "application/json",
            "api-key": brevo_key,
            "content-type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            if 200 <= resp.status < 300:
                return True, "Código enviado vía Brevo HTTPS"
            return False, f"Brevo HTTP {resp.status}"
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="ignore")[:200]
        print(f"[Correo Brevo] Error HTTP {e.code}: {body}")
        return False, f"Brevo HTTP {e.code}: {body}"
    except Exception as e:
        print(f"[Correo Brevo] Error: {e}")
        return False, str(e)


def enviar_correo_codigo_registro(
    destino_email: str,
    nombre_negocio: str,
    codigo: str,
) -> tuple[bool, str]:
    smtp_user, smtp_pass, smtp_host, smtp_port = _cargar_smtp_env()
    neg = (nombre_negocio or "tu negocio").strip()
    asunto = f"🔐 Tu código de confirmación Turnix: {codigo}"
    text_body = (
        f"Hola,\n\n"
        f"Usa este código de confirmación para crear tu cuenta de {neg} en Turnix:\n\n"
        f"  {codigo}\n\n"
        f"Este código vence en 10 minutos.\n"
        f"Si no solicitaste crear esta cuenta, puedes ignorar este correo.\n\n"
        f"— Equipo Turnix"
    )
    html_body = f"""
        <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;background:#ffffff;">
          <div style="background:#141418;color:#f5efe6;padding:24px;text-align:center;">
            <div style="font-size:20px;font-weight:800;letter-spacing:3px;color:#d6b36a;">TURNIX</div>
            <h2 style="margin:10px 0 0;font-size:20px;color:#ffffff;">Confirma tu correo electrónico</h2>
          </div>
          <div style="padding:26px;color:#1e293b;text-align:center;">
            <p style="margin:0 0 14px;font-size:15px;">Estás a un paso de crear la cuenta de <strong>{neg}</strong>.</p>
            <p style="margin:0 0 18px;font-size:14px;color:#475569;">Ingresa el siguiente código de 6 dígitos en Turnix:</p>
            <div style="display:inline-block;background:#f8fafc;border:2px dashed #d6b36a;border-radius:12px;padding:16px 32px;font-size:32px;font-weight:800;letter-spacing:8px;color:#0f172a;margin-bottom:18px;">
              {codigo}
            </div>
            <p style="margin:0;font-size:13px;color:#64748b;">Este código es válido durante <strong>10 minutos</strong>.</p>
            <p style="margin:14px 0 0;font-size:12px;color:#94a3b8;">Si no solicitaste este registro, puedes ignorar este mensaje.</p>
          </div>
        </div>
        """

    # 1. Si hay MAIL_WEBHOOK_URL (Google Apps Script), enviar por HTTPS 443 (funciona en cualquier internet)
    if os.getenv("MAIL_WEBHOOK_URL", "").strip():
        ok_gs, det_gs = _enviar_via_apps_script_https(destino_email, asunto, html_body, text_body, "Turnix")
        if ok_gs:
            return True, det_gs
        print(f"[Correo Registro AppsScript] Error: {det_gs}")

    # 2. Si hay BREVO_API_KEY, enviar por HTTPS (puerto 443, nunca bloqueado por firewall/ISP)
    if os.getenv("BREVO_API_KEY", "").strip():
        ok_b, det_b = _enviar_via_brevo_https(destino_email, asunto, html_body, text_body, smtp_user)
        if ok_b:
            return True, det_b

    if not smtp_user or not smtp_pass:
        print(f"[Correo Registro] SMTP_USER / SMTP_PASS no configurados en backend/.env (destino: {destino_email}, codigo: {codigo})")
        return False, "El servidor de correo SMTP no está configurado en backend/.env."

    msg = EmailMessage()
    msg["Subject"] = asunto
    msg["From"] = f"Turnix <{smtp_user}>"
    msg["To"] = destino_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    # 2. Intentar SMTP (puerto configurado, ej. 587 STARTTLS, y respaldo 465 SSL)
    try:
        with smtplib.SMTP(smtp_host, smtp_port, timeout=6) as server:
            server.starttls()
            server.login(smtp_user, smtp_pass)
            server.send_message(msg)
        return True, "Código enviado"
    except Exception as e1:
        try:
            with smtplib.SMTP_SSL(smtp_host, 465, timeout=6) as server:
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
            return True, "Código enviado"
        except Exception:
            return False, f"Tu red bloquea los puertos SMTP (587/465) de Gmail ({e1}). Configura BREVO_API_KEY o prueba desde otra red."


def enviar_correo_clave_temporal(
    destino_email: str,
    nombre_negocio: str,
    codigo: str,
) -> tuple[bool, str]:
    smtp_user, smtp_pass, smtp_host, smtp_port = _cargar_smtp_env()
    neg = (nombre_negocio or "tu cuenta").strip()
    asunto = f"🔑 Tu código de recuperación Turnix: {codigo}"
    text_body = (
        f"Hola,\n\n"
        f"Recibimos una solicitud para recuperar la contraseña de {neg} en Turnix.\n\n"
        f"Tu código de 6 dígitos es:\n"
        f"  {codigo}\n\n"
        f"Ingrésalo en Turnix para crear tu nueva contraseña. Vence en 10 minutos.\n"
        f"Si no solicitaste este cambio, puedes ignorar este correo.\n\n"
        f"— Equipo Turnix"
    )
    html_body = f"""
        <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;background:#ffffff;">
          <div style="background:#141418;color:#f5efe6;padding:24px;text-align:center;">
            <div style="font-size:20px;font-weight:800;letter-spacing:3px;color:#d6b36a;">TURNIX</div>
            <h2 style="margin:10px 0 0;font-size:20px;color:#ffffff;">Recuperación de contraseña</h2>
          </div>
          <div style="padding:26px;color:#1e293b;text-align:center;">
            <p style="margin:0 0 14px;font-size:15px;">Ingresa este código de 6 dígitos para crear una nueva contraseña en <strong>{neg}</strong>:</p>
            <div style="display:inline-block;background:#f8fafc;border:2px dashed #d6b36a;border-radius:12px;padding:16px 32px;font-size:32px;font-weight:800;letter-spacing:8px;color:#0f172a;margin-bottom:18px;">
              {codigo}
            </div>
            <p style="margin:0;font-size:13px;color:#64748b;">Este código vence en <strong>10 minutos</strong>.</p>
            <p style="margin:14px 0 0;font-size:12px;color:#94a3b8;">Si no solicitaste este cambio, puedes ignorar este correo.</p>
          </div>
        </div>
        """

    if os.getenv("MAIL_WEBHOOK_URL", "").strip():
        ok_gs, det_gs = _enviar_via_apps_script_https(destino_email, asunto, html_body, text_body, "Turnix")
        if ok_gs:
            return True, det_gs
        print(f"[Correo Clave AppsScript] Error: {det_gs}")

    if os.getenv("BREVO_API_KEY", "").strip():
        ok_b, det_b = _enviar_via_brevo_https(destino_email, asunto, html_body, text_body, smtp_user)
        if ok_b:
            return True, det_b

    if not smtp_user or not smtp_pass:
        return False, "El servidor de correo SMTP no está configurado en backend/.env."

    msg = EmailMessage()
    msg["Subject"] = asunto
    msg["From"] = f"Turnix <{smtp_user}>"
    msg["To"] = destino_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    try:
        with smtplib.SMTP(smtp_host, smtp_port, timeout=6) as server:
            server.starttls()
            server.login(smtp_user, smtp_pass)
            server.send_message(msg)
        return True, "Contraseña temporal enviada"
    except Exception as e1:
        try:
            with smtplib.SMTP_SSL(smtp_host, 465, timeout=6) as server:
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
            return True, "Contraseña temporal enviada"
        except Exception:
            return False, f"Tu red bloquea los puertos SMTP (587/465) de Gmail ({e1}). Configura BREVO_API_KEY o prueba desde otra red."


def _norm(txt: object) -> str:
    s = unicodedata.normalize("NFD", str(txt or "").lower())
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    s = re.sub(r"[¿?¡!.,;:]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def _plural(n: int, sing: str, plur: str) -> str:
    return f"{n} {sing if n == 1 else plur}"


def _money(val) -> str:
    return "$ " + f"{round(float(val or 0)):,}".replace(",", ".")


def _fmt_hora12(hhmm: str) -> str:
    if not hhmm or ":" not in hhmm:
        return hhmm or ""
    h, m = hhmm.split(":", 1)
    hi = int(h)
    suf = "pm" if hi >= 12 else "am"
    h12 = hi % 12 or 12
    return f"{h12}:{m}{suf}"


def _fmt_hora12_upper(hhmm: str) -> str:
    if not hhmm or ":" not in hhmm:
        return hhmm or ""
    h, m = hhmm.split(":", 1)
    hi = int(h)
    suf = "PM" if hi >= 12 else "AM"
    h12 = hi % 12 or 12
    return f"{h12}:{m.zfill(2)} {suf}"


def _fmt_dia_fecha_es(iso_fecha: str) -> str:
    try:
        dt = datetime.strptime(str(iso_fecha).strip()[:10], "%Y-%m-%d")
        dias = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]
        meses = [
            "enero", "febrero", "marzo", "abril", "mayo", "junio",
            "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
        ]
        return f"{dias[dt.weekday()]}, {dt.day} de {meses[dt.month - 1]}"
    except Exception:
        return str(iso_fecha or "")


def _resolver_periodo(q: str):
    hoy_dt = datetime.now().date()
    hoy_iso = hoy_dt.isoformat()
    if re.search(r"\bpasado manana\b", q):
        f = (hoy_dt + timedelta(days=2)).isoformat()
        return {"tipo": "dia", "fecha": f, "etiqueta": f"pasado mañana ({f})"}
    if re.search(r"\bmanana\b", q):
        f = (hoy_dt + timedelta(days=1)).isoformat()
        return {"tipo": "dia", "fecha": f, "etiqueta": f"mañana ({f})"}
    if re.search(r"\bayer\b", q):
        f = (hoy_dt - timedelta(days=1)).isoformat()
        return {"tipo": "dia", "fecha": f, "etiqueta": f"ayer ({f})"}
    if re.search(r"\bhoy\b", q):
        return {"tipo": "dia", "fecha": hoy_iso, "etiqueta": f"hoy ({hoy_iso})"}
    if re.search(r"\b(esta semana|semana)\b", q):
        ini = (hoy_dt - timedelta(days=hoy_dt.weekday())).isoformat()
        fin = (hoy_dt + timedelta(days=6 - hoy_dt.weekday())).isoformat()
        return {"tipo": "rango", "desde": ini, "hasta": fin, "etiqueta": "esta semana"}
    if re.search(r"\b(este mes|mes)\b", q):
        return {"tipo": "mes", "prefijo": hoy_iso[:7], "etiqueta": "este mes"}
    if re.search(r"\b(este ano|ano|anual)\b", q):
        return {"tipo": "mes", "prefijo": hoy_iso[:4], "etiqueta": f"este año ({hoy_iso[:4]})"}

    dias_sem = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"]
    for idx, nombre_dia in enumerate(dias_sem):
        if re.search(rf"\b{nombre_dia}\b", q):
            diff = (idx - hoy_dt.weekday()) % 7
            if diff == 0 and re.search(r"\bproximo\b", q):
                diff = 7
            f = (hoy_dt + timedelta(days=diff)).isoformat()
            return {"tipo": "dia", "fecha": f, "etiqueta": f"el {nombre_dia} ({f})"}

    return None


def _en_periodo(fecha_iso: str, per: dict | None) -> bool:
    if not per:
        return True
    if not fecha_iso:
        return False
    if per["tipo"] == "dia":
        return fecha_iso == per["fecha"]
    if per["tipo"] == "rango":
        return per["desde"] <= fecha_iso <= per["hasta"]
    if per["tipo"] == "mes":
        return fecha_iso.startswith(per["prefijo"])
    return True


def _dias_entre(desde_iso: str, hasta_iso: str) -> int:
    try:
        d1 = datetime.fromisoformat(desde_iso).date()
        d2 = datetime.fromisoformat(hasta_iso).date()
        return (d2 - d1).days
    except Exception:
        return 0


def _calcular_comision_cita(cita: dict, servicios: list) -> float:
    if cita.get("cortesia"):
        return 0.0
    precio = float(cita.get("precio") or 0)
    serv = next((s for s in servicios if _norm(s.get("nombre")) == _norm(cita.get("servicio"))), None)
    pct = float((serv or {}).get("comision") or 40)
    return precio * (pct / 100.0)


def _quitar_saludo_inicial(texto: str) -> str:
    """Elimina saludos repetitivos ('¡Hola!', 'Buenos días', etc.) al inicio de respuestas en curso."""
    if not texto:
        return ""
    limpio = re.sub(
        r"^(?:👋\s*)?(?:¡?\s*hola\b|buenos\s+d[ií]as\b|buenas\s+tardes\b|buenas\s+noches\b|buen\s+d[ií]a\b|saludos\b)[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ\*]*(?:(?:soy\s+\*?turnix\s+asistente\*?[.!\s,-]*))?",
        "",
        texto.strip(),
        flags=re.IGNORECASE,
    ).strip()
    if not limpio:
        return texto.strip()
    if limpio[0].islower():
        limpio = limpio[0].upper() + limpio[1:]
    return limpio


def _responder_con_gemini(pregunta: str, contexto: dict) -> str | None:
    """Respaldo inteligente con Gemini API (HTTPS 443) para responder cualquier pregunta libre con datos reales del negocio."""
    try:
        reload_env()
    except Exception:
        pass
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None

    modelo = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent?key={api_key}"

    instrucciones = (
        "Eres Turnix Asistente, el asistente oficial con IA de *Turnix Studio* (software todo en uno para barberías, salones de belleza, estudios de uñas, estéticas y spas en Colombia). "
        "Tu misión es entender y responder con claridad CUALQUIER pregunta sobre cómo usar el sistema Turnix Studio, sus módulos, planes, configuración o los datos reales del negocio del usuario. "
        "Responde siempre en español, de forma natural, útil, amable y concisa (formato WhatsApp con *negritas* y viñetas simples, sin tablas Markdown). "
        "REGLA ESTRICTA DE CONVERSACIÓN: NO saludes al inicio de tus respuestas (no digas 'Hola', '¡Hola!', 'Buenos días', 'Buenas tardes', 'Buenas noches' ni 'Bienvenido/a'); el saludo es únicamente para la bienvenida inicial, así que ve directo a la respuesta. "
        "Usa pesos colombianos ($ COP). "
        "Si el JSON trae datos reales del negocio, úsalos con exactitud sin inventar cifras. Si el usuario aún no tiene un negocio sincronizado, responde normalmente sobre cómo funciona Turnix Studio y cómo empezar gratis. "
        "Conocimiento completo de Turnix Studio:\n"
        "- *Prueba gratis y Planes*: 15 días gratis sin tarjeta de crédito; Plan Premium con activación por Nequi desde el módulo *Suscripción*.\n"
        "- *Agenda y Tablero Kanban*: gestiona citas en 5 estados (Agendadas, En progreso, Completadas, Pagadas, Canceladas) + vista Calendario por especialista, citas de cortesía y creación rápida.\n"
        "- *Enlace público de reservas* (`/reservar/nombre-del-negocio`): los clientes reservan 24/7 sin crear cuenta eligiendo servicio, especialista, fecha y hora disponible; reciben confirmación por correo y WhatsApp.\n"
        "- *Bot de WhatsApp del local*: se conecta escaneando un QR en *Configuración → Editar perfil → Conectar Bot de reservas*; atiende reservas 24/7, cancelaciones, servicios, horarios, ubicación, recordatorios 20 min antes y re-agendamiento automático cada 15 días.\n"
        "- *Nómina y Comisiones*: calcula automáticamente la comisión por servicio de cada especialista, soporta periodos de pago, bonos/descuentos e historial.\n"
        "- *Equipo y Portal del Especialista* (`/trabajador`): cada especialista tiene su propio acceso para ver sus citas del día, notificaciones de hoy, horario, ganancias acumuladas, perfil y tema visual.\n"
        "- *Finanzas y Cierre de Caja*: registra ingresos, gastos y ventas de productos; el cierre de caja arranca con el saldo acumulado, separa Nequi/Transferencias del efectivo, pide nota si falta efectivo, avisa 10 min antes del cierre, bloquea cerrar sesión sin cerrar caja y no se revierte. En *Finanzas → Ganancias del local* se ve Día/Semana/Mes/Año (Ingresos - Comisiones - Gastos).\n"
        "- *Productos e Inventario*: gestión de categorías, stock, alertas de stock bajo y registro de ventas.\n"
        "- *Clientes y Reseñas*: historial, recordatorios cada 15 días y encuestas automáticas de 1 a 5 estrellas.\n"
        "- *Configuración y Seguridad*: horarios, portafolio, temas y modo claro/oscuro, verificación de cuenta y recuperación de contraseña por código de 6 dígitos al correo, nombre del negocio inmutable tras crear la cuenta y cumplimiento de Ley 1581 de 2012 (SIC Colombia)."
    )

    body = json.dumps({
        "system_instruction": {"parts": [{"text": instrucciones}]},
        "contents": [{
            "role": "user",
            "parts": [{
                "text": f"Datos actuales del negocio (JSON):\n{json.dumps(contexto, ensure_ascii=False)}\n\nPregunta del usuario:\n{pregunta}"
            }],
        }],
        "generationConfig": {
            "temperature": 0.4,
            "maxOutputTokens": 900,
            "thinkingConfig": {"thinkingBudget": 0},
        },
    }).encode("utf-8")

    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            cands = data.get("candidates") or []
            if not cands:
                return None
            parts = ((cands[0].get("content") or {}).get("parts")) or []
            texto = "".join(p.get("text", "") for p in parts).strip()
            return _quitar_saludo_inicial(texto) if texto else None
    except Exception as e:
        print(f"[Turnix IA Fallback] Error Gemini: {e}")
        return None


def _responder_asesor_comercial_gemini(pregunta: str, ya_saludado: bool = False) -> str | None:
    """Asesor comercial inteligente con Gemini para prospectos que llegan desde la Landing Page sin conocer el software."""
    try:
        reload_env()
    except Exception:
        pass
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None

    modelo = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent?key={api_key}"
    base_url = os.getenv("TURNIX_PUBLIC_URL", "").strip().rstrip("/") or "https://turnix-studio-production.up.railway.app"
    link_registro = f"{base_url}/login?modo=registro"

    regla_saludo = (
        "NO saludes al inicio de tu respuesta (no digas 'Hola', '¡Hola!', 'Buenos días', 'Buenas tardes', 'Buenas noches' ni 'Bienvenido/a'); ya saludaste antes en esta conversación, así que responde directo con calidez."
        if ya_saludado
        else "Empieza con un saludo breve, cálido y cercano (solo esta primera vez), transmitiendo confianza y entusiasmo."
    )

    instrucciones = (
        "Eres el asesor comercial estrella de *Turnix Studio* por WhatsApp (software colombiano todo en uno para barberías, salones de belleza, estudios de uñas, estéticas y spas). "
        "Hablas con personas que llegan desde la página web buscando información y que todavía NO conocen el software. "
        f"{regla_saludo} "
        "Tu objetivo es convencer y enamorar al prospecto recomendándole el plan exacto según cuántos *trabajadores* tenga (USA SIEMPRE la palabra 'trabajadores', NUNCA 'especialistas'), resaltando la prueba de 15 días gratis y guiándolo a crear su cuenta ya mismo. "
        "Estilo: español colombiano cercano, profesional, empático y persuasivo (formato WhatsApp con *negritas*, viñetas cortas y máximo 1-2 emojis; sin tablas Markdown; siempre termina tus frases completas). "
        "PLANES REALES DE TURNIX STUDIO (precios en Colombia, mes a mes, sin permanencia, pago fácil por Nequi):\n"
        "- *Prueba gratuita*: *15 días 100% GRATIS* sin tarjeta de crédito para probar TODO el sistema.\n"
        "- *Plan Básico ($ 40.000 COP/mes)*: ideal para independientes o negocios de *1 a 2 trabajadores*.\n"
        "- *Plan Premium ($ 59.900 COP/mes)*: ideal para negocios con *3 o más trabajadores* (trabajadores ilimitados, Bot de WhatsApp 24/7 en el propio número del negocio, nómina y comisiones automáticas, portal propio para cada trabajador, cierre de caja, inventario y recordatorios de 15 días).\n"
        "REGLAS DE VENTA:\n"
        "1. Siempre presenta *ambos planes* adaptados al tipo de establecimiento del cliente (barbería, salón, uñas o spa), indicando claramente cuál le conviene más según cuántos *trabajadores* tenga:\n"
        "   • *Plan Básico ($ 40.000 COP/mes)*: para establecimientos de 1 a 2 trabajadores.\n"
        "   • *Plan Premium ($ 59.900 COP/mes)*: para establecimientos con 3 o más trabajadores (o cualquier negocio que quiera Bot de WhatsApp 24/7 en su propio número, nómina automática y trabajadores ilimitados).\n"
        "2. Destaca siempre que en cualquiera de los dos planes empieza con *15 días 100% GRATIS* sin tarjeta de crédito y sin permanencia.\n"
        f"3. Invítalo a activar sus 15 días gratis en 2 minutos aquí: {link_registro}\n"
        "4. Cierra siempre con una pregunta corta de cierre para mantenerlo enganchado (ej. '¿Cuál de los dos planes se ajusta mejor a tu negocio? Si quieres te ayudo a activar tus 15 días gratis ahora mismo 😊')."
    )

    body = json.dumps({
        "system_instruction": {"parts": [{"text": instrucciones}]},
        "contents": [{
            "role": "user",
            "parts": [{"text": f"Mensaje del prospecto interesado:\n{pregunta}"}],
        }],
        "generationConfig": {
            "temperature": 0.5,
            "maxOutputTokens": 900,
            "thinkingConfig": {"thinkingBudget": 0},
        },
    }).encode("utf-8")

    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            cands = data.get("candidates") or []
            if not cands:
                return None
            parts = ((cands[0].get("content") or {}).get("parts")) or []
            texto = "".join(p.get("text", "") for p in parts).strip()
            if not texto:
                return None
            return _quitar_saludo_inicial(texto) if ya_saludado else texto
    except Exception as e:
        print(f"[Turnix Asesor Comercial] Error Gemini: {e}")
        return None


def _mensaje_bienvenida_comercial(ya_saludado: bool = False) -> str:
    base_url = os.getenv("TURNIX_PUBLIC_URL", "").strip().rstrip("/") or "https://turnix-studio-production.up.railway.app"
    link_registro = f"{base_url}/login?modo=registro"
    encabezado = (
        "En *Turnix Studio* ayudamos a barberías, salones de belleza, estudios de uñas y spas en Colombia a organizar y hacer crecer su negocio en piloto automático:\n\n"
        if ya_saludado
        else "👋 ¡Hola! Qué alegría saludarte, bienvenido/a a *Turnix Studio* ✨\n\n"
        "Ayudamos a barberías, salones de belleza, estudios de uñas y spas en Colombia a llenar su agenda en piloto automático:\n\n"
    )
    return (
        f"{encabezado}"
        "📅 *Reservas online 24/7* sin que tus clientes creen cuenta.\n"
        "🤖 *Bot de WhatsApp en tu propio número* que agenda, recuerda citas y recupera clientes cada 15 días.\n"
        "💸 *Nómina, comisiones y cierre de caja* calculados al instante.\n\n"
        "Tenemos *2 planes* según el tamaño de tu establecimiento *(ambos inician con 15 días 100% GRATIS sin tarjeta)*:\n"
        "⭐ *Plan Básico ($ 40.000 COP/mes)*: ideal para independientes o locales de *1 a 2 trabajadores*.\n"
        "🚀 *Plan Premium ($ 59.900 COP/mes)*: ideal para locales con *3 o más trabajadores* (trabajadores ilimitados, Bot de WhatsApp 24/7, nómina y cierre de caja completo).\n\n"
        f"🎁 Activa tus *15 días gratis* aquí:\n👉 {link_registro}\n\n"
        "Cuéntame, ¿qué tipo de establecimiento tienes y cuántos trabajadores manejas? Así te digo cuál de los dos planes se ajusta mejor a tu negocio 😊"
    )


_MODO_SOPORTE_ACTIVO: dict[str, dict] = {}
_MODO_ASISTENTE_LOCAL: dict[str, dict] = {}

_RESPUESTAS_SOPORTE_RAPIDAS = {
    "1": "Para agendar una cita ve a *Agenda*, pulsa *+ Agendar cita* o haz clic en cualquier espacio del calendario, elige el servicio, trabajador y cliente.",
    "2": (
        "Para cobrar ve a *Agenda* y pulsa *Cobrar* (Efectivo, Nequi, Daviplata, Transferencia o Tarjeta). "
        "En *Finanzas → Cierre de caja*, primero pulsa *Abrir caja* (abre con el saldo acumulado de días anteriores); al final del día el sistema separa Nequi/Transferencias y calcula el efectivo esperado. "
        "Si hay faltante exige nota obligatoria, avisa 10 min antes del cierre, no permite cerrar sesión sin cerrar caja y al cerrar queda en *$ 0* (no se revierte)."
    ),
    "3": "Ve a *Mi suscripción*, envía el valor de tu plan (*Básico $ 40.000/mes* o *Premium $ 59.900/mes*) al Nequi *3145678437* y registra tu referencia de pago.",
    "4": "Ve a *Configuración → Editar perfil*, guarda tu número en *Teléfono / WhatsApp (+57)* y haz clic en *Conectar Bot de reservas* para escanear el código QR desde tu celular.",
    "5": "Cada *15 días* desde la última visita, Turnix avisa en *Clientes* y envía el recordatorio por WhatsApp. El cliente puede responder *1* para agendar ahí mismo por WhatsApp o usar el enlace.",
    "6": "Ve a *Catálogo → Productos*, haz clic en el ícono de lápiz del producto y actualiza la cantidad en el campo *Stock*.",
    "7": "Ve a *Configuración → Configurar tema*, elige *Claro* u *Oscuro* en Apariencia y selecciona la paleta de colores que prefieras.",
}


def _extraer_negocio_de_mensaje_soporte(texto: str, estado: dict | None) -> str:
    m = re.search(r"\(([^()]{2,80})\)", texto or "")
    if m:
        return m.group(1).strip()
    if estado and isinstance(estado.get("user"), dict):
        nom = str(estado["user"].get("nombre") or "").strip()
        if nom:
            return nom
    return ""


def responder_asistente_turnix(
    pregunta: str,
    estado: dict | None,
    ya_saludado: bool = False,
    remitente_id: str = "",
) -> str:
    q = _norm(pregunta)
    q = re.sub(r"^(?:hey|ei|hay|oye|hola)\s+turnix\s*", "", q).strip()
    ahora_ts = time.time()
    rem_key = str(remitente_id or "").strip() or "_anon"
    soporte_prev = _MODO_SOPORTE_ACTIVO.get(rem_key)
    if soporte_prev and float(soporte_prev.get("expira", 0)) < ahora_ts:
        _MODO_SOPORTE_ACTIVO.pop(rem_key, None)
        soporte_prev = None
    asist_prev = _MODO_ASISTENTE_LOCAL.get(rem_key)
    if asist_prev and float(asist_prev.get("expira", 0)) < ahora_ts:
        _MODO_ASISTENTE_LOCAL.pop(rem_key, None)
        asist_prev = None

    if not q:
        if not estado or not estado.get("store"):
            return _mensaje_bienvenida_comercial(ya_saludado=ya_saludado)
        pref = "" if ya_saludado else "¡Hola! "
        return (
            f"{pref}Soy *Turnix Asistente*. Pregúntame lo que necesites sobre tu negocio:\n"
            "• Reservas de hoy, mañana o la semana\n"
            "• Ingresos, gastos, ventas y cierre de caja\n"
            "• Nómina y comisiones del equipo\n"
            "• Productos con stock bajo y categorías\n"
            "• Clientes y recordatorios de 15 días"
        )

    # Confirmación de cierre tras "¿Resolví tu duda?" (aplica tanto para soporte como para prospectos)
    if re.match(r"^(?:si+|claro|sip|yes|resuelto|ya quedo|ya|todo claro|perfecto|listo)(?:\s+(?:muchas\s+)?gracias)?$", q) or q in ("gracias", "muchas gracias"):
        _MODO_SOPORTE_ACTIVO.pop(rem_key, None)
        _MODO_ASISTENTE_LOCAL.pop(rem_key, None)
        return (
            "¡Qué alegría haber resuelto tu duda! 😊 En *Turnix Studio* siempre estamos felices de acompañarte para que tu negocio crezca. "
            "Cuando necesites cualquier otra ayuda, aquí estaremos para ti. ¡Te deseamos un excelente día! ✨"
        )

    if re.match(r"^(?:no+|todavia no|aun no|no entendi|no resuelto)$", q) or re.search(
        r"\b(hablar con (?:un )?asesor|hablar con (?:un )?agente|quiero un asesor|necesito un asesor|asesor humano)\b", q
    ):
        _MODO_SOPORTE_ACTIVO.pop(rem_key, None)
        _MODO_ASISTENTE_LOCAL.pop(rem_key, None)
        return (
            "Entiendo perfectamente, no te preocupes 😊. En breve *un asesor humano de Turnix Studio se pondrá en contacto contigo* por este mismo chat para ayudarte personalmente con todo lo que necesites.\n\n"
            "Gracias por tu paciencia, ¡enseguida te atendemos!"
        )

    # A) Botón "Hablar con Bot del sistema" desde el panel ("Hola Bot Turnix, quiero consultar información de <Negocio>")
    m_bot_local = re.search(r"consultar\s+informacion\s+de\s+(.+)", q)
    if m_bot_local or re.search(r"\bhola\s+bot\s+turnix\b", q):
        neg_raw = ""
        m_raw = re.search(r"consultar\s+informaci[oó]n\s+de\s+([^\.\!\?\n]+)", pregunta or "", flags=re.IGNORECASE)
        if m_raw:
            neg_raw = m_raw.group(1).strip()
        elif estado and isinstance(estado.get("user"), dict):
            neg_raw = str(estado["user"].get("nombre") or "").strip()
        if not estado and neg_raw:
            estado = obtener_estado_por_slug(neg_raw)
        neg_final = neg_raw or (str((estado or {}).get("user", {}).get("nombre") or "").strip()) or "tu negocio"
        _MODO_SOPORTE_ACTIVO.pop(rem_key, None)
        _MODO_ASISTENTE_LOCAL[rem_key] = {"negocio": neg_final, "expira": ahora_ts + 900}
        saludo_asist = f"👋 ¡Hola *{neg_final}*! " if not ya_saludado else ""
        return (
            f"{saludo_asist}Soy tu *Asistente de Turnix Studio* para *{neg_final}* 🤖\n\n"
            "Pregúntame lo que necesites consultar de tu negocio en tiempo real:\n"
            "• *Reservas* de hoy, mañana o la semana\n"
            "• *Ingresos, gastos, ganancias y cierre de caja*\n"
            "• *Nómina y comisiones* de tus trabajadores\n"
            "• *Productos* y alertas de stock bajo\n"
            "• *Clientes* y recordatorios de 15 días\n\n"
            "¿Qué dato de tu local deseas consultar ahora?"
        )

    # Si ya está en sesión activa de Asistente del Local, cargar automáticamente el estado de ese negocio
    if asist_prev and (not estado or not estado.get("store")):
        _MODO_ASISTENTE_LOCAL[rem_key]["expira"] = ahora_ts + 900
        neg_asist = str(asist_prev.get("negocio") or "").strip()
        if neg_asist:
            estado = obtener_estado_por_slug(neg_asist)

    # B) Si escriben desde el botón de SOPORTE del sistema (ya tienen cuenta): saludar al local y resolver dudas (NUNCA ofrecer planes)
    es_solicitud_soporte = bool(
        re.search(r"\b(soporte turnix|necesito ayuda con mi cuenta|soporte|ayuda tecnica|problema con mi cuenta|falla|no funciona)\b", q)
    )
    if es_solicitud_soporte:
        neg_sop = _extraer_negocio_de_mensaje_soporte(pregunta, estado)
        _MODO_ASISTENTE_LOCAL.pop(rem_key, None)
        _MODO_SOPORTE_ACTIVO[rem_key] = {"negocio": neg_sop, "expira": ahora_ts + 900}
        saludo_local = f"👋 ¡Hola *{neg_sop}*! " if (neg_sop and not ya_saludado) else ("👋 ¡Hola! " if not ya_saludado else "")
        titulo_local = f" para *{neg_sop}*" if neg_sop else ""
        return (
            f"{saludo_local}Estás en *Soporte Técnico de Turnix Studio*{titulo_local} 🛠️\n\n"
            "Cuéntame, ¿en qué te podemos ayudar hoy? Puedes escribirme directamente cualquier duda sobre tu cuenta o responder con un *número*:\n\n"
            "*1.* ¿Cómo agendo una cita?\n"
            "*2.* ¿Cómo cobro o cierro caja?\n"
            "*3.* ¿Cómo activo mi Plan Premium por Nequi?\n"
            "*4.* ¿Cómo conecto mi WhatsApp con el Bot?\n"
            "*5.* ¿Cómo funcionan los recordatorios de 15 días?\n"
            "*6.* ¿Cómo actualizo el stock de productos?\n"
            "*7.* ¿Cómo cambio entre Modo Claro y Oscuro?"
        )

    # C) Si el usuario está en una conversación activa de Soporte, responder SIEMPRE en modo soporte (NUNCA ventas)
    if soporte_prev:
        _MODO_SOPORTE_ACTIVO[rem_key]["expira"] = ahora_ts + 900
        if q in ("otra", "otro", "otra duda", "otra pregunta", "otra consulta", "ninguna de esas"):
            return "Claro, cuéntame exactamente cuál es tu duda o inconveniente con el sistema y te ayudo paso a paso a resolverlo."
        m_op_sop = re.match(r"^(?:opcion\s*)?([1-7])$", q)
        if m_op_sop and m_op_sop.group(1) in _RESPUESTAS_SOPORTE_RAPIDAS:
            return _RESPUESTAS_SOPORTE_RAPIDAS[m_op_sop.group(1)]
        neg_sop = str(soporte_prev.get("negocio") or "tu negocio")
        resp_sop_ia = _responder_con_gemini(
            pregunta,
            {
                "modo": "soporte_tecnico_cliente_activo",
                "negocio": neg_sop,
                "instruccionExtra": "Este usuario YA ES CLIENTE de Turnix Studio y está pidiendo soporte técnico. NUNCA le vendas ni le ofrezcas planes; resuelve su duda de forma directa, clara y paso a paso.",
            },
        )
        if resp_sop_ia:
            return resp_sop_ia
        return (
            f"Con gusto te ayudo en *{neg_sop}*. Cuéntame qué necesitas hacer en Turnix Studio "
            "o escribe un número del *1* al *7* para ver las guías rápidas."
        )

    # D) Si viene explícitamente desde el botón de WhatsApp de la Landing Page ("asesoría personalizada sobre el software")
    es_lead_landing = bool(re.search(r"\b(asesoria personalizada|conocer el software|informacion del software|quiero probar turnix|como funciona turnix)\b", q))
    if es_lead_landing:
        _MODO_SOPORTE_ACTIVO.pop(rem_key, None)
        _MODO_ASISTENTE_LOCAL.pop(rem_key, None)
        return _mensaje_bienvenida_comercial(ya_saludado=ya_saludado)

    # E) Si está en modo Asistente del Local pero aún no se sincronizaron datos al servidor
    if asist_prev and (not estado or not estado.get("store")):
        neg_asist = str(asist_prev.get("negocio") or "tu negocio")
        resp_asist_ia = _responder_con_gemini(
            pregunta,
            {
                "modo": "asistente_negocio_sin_sync",
                "negocio": neg_asist,
                "instruccionExtra": "El usuario es dueño de un negocio ya registrado y consulta como asistente del local. NO le vendas planes; respóndele sobre el sistema o indícale que abra el panel de Turnix para sincronizar sus datos en vivo.",
            },
        )
        if resp_asist_ia:
            return resp_asist_ia
        return (
            f"Aún no recibo la sincronización en vivo de *{neg_asist}*. "
            "Abre tu panel de Turnix Studio un momento para sincronizar tus datos y vuelve a consultarme."
        )

    # F) Si el remitente aún NO tiene negocio vinculado y NO está en Soporte/Asistente -> Prospecto comercial
    if not estado or not estado.get("store"):
        if not ya_saludado and re.match(r"^(hola|buenos dias|buenas tardes|buenas noches|hey|saludos|info|informacion)\b", q):
            return _mensaje_bienvenida_comercial(ya_saludado=False)
        resp_comercial = _responder_asesor_comercial_gemini(pregunta, ya_saludado=ya_saludado)
        if resp_comercial:
            return resp_comercial
        return _mensaje_bienvenida_comercial(ya_saludado=ya_saludado)

    st = estado["store"]
    usr = estado.get("user") or {}
    negocio = usr.get("nombre") or "tu negocio"
    ahora = datetime.now()
    hoy_dt = ahora.date()
    hoy_iso = hoy_dt.isoformat()
    per = _resolver_periodo(q)

    citas = st.get("citas") or []
    productos = st.get("productos") or []
    categorias_prod = st.get("categoriasProductos") or []
    servicios = st.get("servicios") or []
    clientes = st.get("clientes") or []
    especialistas = st.get("especialistas") or []
    movimientos = st.get("movimientos") or []
    ventas_prod = st.get("ventasProductos") or []
    cierres = st.get("cierres") or []
    nomina_cfg = st.get("nomina") or {}
    nomina_hist = st.get("nominaHistorial") or []
    nomina_conceptos = st.get("nominaConceptos") or []
    resenas = st.get("resenas") or []
    cfg = st.get("configuracion") or {}
    sus = st.get("suscripcion") or {}

    # 1. Saludos / Soporte con menú numerado en WhatsApp (el saludo solo aplica en la bienvenida)
    es_saludo_inicial = bool(re.match(r"^(hola|buenos dias|buenas tardes|buenas noches|hey)\b", q))
    if re.search(r"\b(soporte|necesito ayuda con mi cuenta|ayuda tecnica|problema|falla|no funciona)\b", q) or re.match(
        r"^(hola|buenos dias|buenas tardes|buenas noches|hey|menu|ayuda|que puedes hacer|opciones)\b", q
    ):
        saludo_txt = "¡Hola! Estás en " if (es_saludo_inicial and not ya_saludado) else "Estás en "
        return (
            f"{saludo_txt}*Soporte Turnix* para *{negocio}*.\n"
            "Responde con el *número* de la pregunta que desees:\n\n"
            "*1.* ¿Cómo agendo una cita?\n"
            "*2.* ¿Cómo cobro o cierro caja?\n"
            "*3.* ¿Cómo activo mi Plan Premium por Nequi?\n"
            "*4.* ¿Cómo conecto mi WhatsApp con el Bot?\n"
            "*5.* ¿Cómo funcionan los recordatorios de 15 días?\n"
            "*6.* ¿Cómo actualizo el stock de productos?\n"
            "*7.* ¿Cómo cambio entre Modo Claro y Oscuro?\n"
            "*8.* Ver resumen actual de mi negocio\n\n"
            "También puedes escribirme directo cualquier consulta (ej. *reservas mañana*, *ingresos hoy*, *stock*)."
        )

    # Confirmación de si se resolvió la duda en Soporte ("Sí" / "No")
    if q in ("si", "sii", "claro", "sip", "yes", "resuelto", "ya quedo", "ya"):
        return (
            "¡Me da mucho gusto haber resuelto tu duda! 😊 En *Turnix* estamos para brindarte la mejor experiencia y atención para tu negocio. "
            "Cuando necesites otra consulta, escríbeme con toda confianza."
        )

    if q in ("no", "noo", "nop", "aun no", "todavia no", "agente", "asesor", "humano", "persona"):
        return (
            "Entiendo, en un momento te contacto con un agente de soporte de *Turnix* para ayudarte personalmente. 🙌\n"
            "Mientras se conecta contigo, cuéntame brevemente qué inconveniente presentas para agilizar la atención."
        )

    # Opciones rápidas 1-8 del menú de Soporte en WhatsApp
    m_op = re.match(r"^(?:opcion\s*)?([1-8])$", q)
    if m_op:
        op = m_op.group(1)
        respuestas_op = {
            "1": "Para agendar una cita ve a *Agenda*, pulsa *+ Agendar cita* o haz clic en cualquier espacio del calendario, elige el servicio, especialista y cliente.",
            "2": (
                "Para cobrar ve a *Agenda* y pulsa *Cobrar* (puedes elegir Efectivo, Nequi, Daviplata, Transferencia o Tarjeta). "
                "En *Finanzas → Cierre de caja*, primero pulsa *Abrir caja* (abre con el saldo acumulado de días anteriores); al final del día el sistema separa Nequi/Transferencias y calcula el efectivo esperado. "
                "Si hay faltante exige nota obligatoria, avisa 10 min antes del cierre, no permite cerrar sesión sin cerrar caja y al cerrar queda en *$ 0* (no se revierte)."
            ),
            "3": "Ve a *Mi suscripción*, envía el valor del Plan Premium ($ 59.900 mensual o $ 599.000 anual) al Nequi *3145678437* y registra tu referencia de pago.",
            "4": "Ve a *Configuración → Editar perfil*, escribe tu número en *Teléfono / WhatsApp (+57)* y guarda los cambios. Desde ese número podrás escribirme aquí al *3015454159*.",
            "5": "Cada *15 días* desde la última visita, Turnix avisa en *Clientes* y envía el recordatorio por WhatsApp. El cliente puede responder *1* para agendar ahí mismo por WhatsApp o usar el enlace.",
            "6": "Ve a *Catálogo → Productos*, haz clic en el ícono de lápiz del producto y actualiza la cantidad en el campo *Stock*. Si está en notificaciones de bajo stock, al tocarlo te lleva directo al producto.",
            "7": "Ve a *Configuración → Configurar tema*, elige *Claro* u *Oscuro* en Apariencia y selecciona la paleta de colores que prefieras.",
        }
        if op in respuestas_op:
            return respuestas_op[op]
        # Opción 8: resumen actual del negocio
        citas_hoy_op = len([c for c in citas if c.get("fecha") == hoy_iso and c.get("estado") != "cancelada"])
        manana_op = (hoy_dt + timedelta(days=1)).isoformat()
        citas_man_op = len([c for c in citas if c.get("fecha") == manana_op and c.get("estado") != "cancelada"])
        bajos_op = len([p for p in productos if int(p.get("stock") or 0) <= 3])
        return (
            f"Resumen actual de *{negocio}*:\n"
            f"• Hoy: *{_plural(citas_hoy_op, 'reserva', 'reservas')}*\n"
            f"• Mañana: *{_plural(citas_man_op, 'reserva', 'reservas')}*\n"
            f"• Clientes: *{_plural(len(clientes), 'registrado', 'registrados')}*\n"
            f"• Stock bajo: *{_plural(bajos_op, 'producto', 'productos')}*"
        )

    if re.search(r"\b(como te llamas|quien eres|que eres|tu nombre)\b", q):
        return f"Soy *Turnix Asistente*, el bot oficial conectado al negocio *{negocio}*."

    if re.search(r"\b(gracias|muchas gracias|excelente|perfecto|listo)\b", q):
        return "¡Con mucho gusto! Escríbeme por aquí cuando necesites consultar cualquier dato."

    if re.search(r"\b(que hora es|hora actual|dime la hora)\b", q):
        return f"Son las *{_fmt_hora12(ahora.strftime('%H:%M'))}*."

    if re.search(r"\b(que dia es|que fecha es|fecha de hoy|fecha de manana)\b", q):
        if re.search(r"\bmanana\b", q):
            return f"Mañana es *{(hoy_dt + timedelta(days=1)).isoformat()}*."
        return f"Hoy es *{hoy_iso}*."

    math_match = re.search(r"(\d+)\s*(\+|mas|-|menos|\*|x|por|\/|entre|dividido)\s*(\d+)", q)
    if math_match:
        a, op, b = int(math_match.group(1)), math_match.group(2), int(math_match.group(3))
        res = a + b if op in ("+", "mas") else a - b if op in ("-", "menos") else a * b if op in ("*", "x", "por") else (a / b if b else 0)
        res_fmt = f"{int(res):,}".replace(",", ".") if float(res).is_integer() else f"{res:.2f}"
        return f"El resultado es *{res_fmt}*."

    # 2. Guías de uso ("cómo hago...")
    if re.search(r"\b(como agendo|como agendar|como creo una cita)\b", q):
        return "Para agendar una cita ve a *Agenda*, pulsa *+ Agendar cita* o haz clic en cualquier espacio del calendario. Elige primero el servicio, luego el especialista, la hora disponible y por último el cliente."
    if re.search(r"\b(como abro caja|abrir caja|apertura de caja|saldo acumulado)\b", q):
        return "Ve a *Finanzas → Cierre de caja*. En el panel *Apertura de caja* verás el saldo acumulado de días anteriores (descontando gastos/pagos) y solo debes pulsar *Abrir caja* para iniciar la jornada."
    if re.search(r"\b(como cobro|como cobrar|como cierro caja|como hacer cierre de caja)\b", q):
        return (
            "Para cobrar ve a *Agenda* y pulsa *Cobrar* (Efectivo, Nequi, Daviplata, Transferencia o Tarjeta). "
            "Para cerrar caja ve a *Finanzas → Cierre de caja*: el sistema separa Nequi/Transferencias y calcula el efectivo esperado; si hay faltante pide nota obligatoria, avisa 10 min antes del cierre y no deja cerrar sesión sin cerrar caja."
        )
    if re.search(r"\b(excepcion|excepciones|no laborable|no laborables|festivo|festivos)\b", q):
        return "Para configurar horarios especiales (ej. sábados de 8:00 AM a 12:00 PM) o días no laborables ve a *Configuración → Horario del negocio* y usa los botones *Añadir excepción* o *Añadir no laborable*."
    if re.search(r"\b(olvide.*contrasena|recuperar.*contrasena|recuperar.*clave|cambiar.*contrasena)\b", q):
        return "En la pantalla de inicio de sesión pulsa *¿Olvidaste tu contraseña?*, ingresa tu correo registrado, escribe el código de 6 dígitos que llega al correo y enseguida podrás crear tu nueva contraseña."
    if re.search(r"\b(como pago|como activo|como renovar)\b", q):
        return "Ve a *Mi suscripción*, envía el valor del Plan Premium ($ 59.900 mensual o $ 599.000 anual) al Nequi *3145678437* y registra tu referencia de pago."
    if re.search(r"\b(como conecto|conectar.*whatsapp|whatsapp.*bot)\b", q):
        return "Ve a *Configuración → Editar perfil*, escribe tu número en *Teléfono / WhatsApp (+57)* y guarda los cambios. Desde ese número podrás escribirme aquí al *3015454159*."
    if re.search(r"\b(como funcionan.*recordatorios|recordatorios de 15 dias)\b", q):
        return "Cada *15 días* desde la última visita, Turnix envía el recordatorio por WhatsApp. El cliente puede responder *1* para agendar ahí mismo o usar el enlace público."
    if re.search(r"\b(como actualizo.*stock|actualizar.*stock)\b", q):
        return "Ve a *Catálogo → Productos*, haz clic en el ícono de lápiz del producto y actualiza la cantidad en el campo *Stock*. Si está en notificaciones de bajo stock, al tocarlo te lleva directo al producto."
    if re.search(r"\b(como cambio.*tema|modo claro|modo oscuro)\b", q):
        return "Ve a *Configuración → Configurar tema*, elige *Claro* u *Oscuro* en Apariencia y selecciona la paleta de colores que prefieras."

    # 3. Configuración, Horarios, Redes, Portafolio, Enlace de reservas
    if re.search(r"\b(horario|a que hora|abren|cierran|dias de atencion)\b", q):
        dias = ", ".join(cfg.get("diasAtencion") or ["Lunes a Sábado"])
        return f"El horario de *{negocio}* es {dias}, de *{cfg.get('horaAbre', '08:00 AM')}* a *{cfg.get('horaCierra', '08:00 PM')}*."

    if re.search(r"\b(ciudad|ubicacion|donde queda|redes|instagram|tiktok|facebook|portafolio)\b", q):
        ciudad = usr.get("ciudad") or "no registrada"
        fotos = len(cfg.get("portafolio") or [])
        redes = []
        if cfg.get("instagram"):
            redes.append(f"IG: {cfg.get('instagram')}")
        if cfg.get("tiktok"):
            redes.append(f"TikTok: {cfg.get('tiktok')}")
        if cfg.get("facebook"):
            redes.append(f"FB: {cfg.get('facebook')}")
        redes_txt = ", ".join(redes) if redes else "sin redes configuradas"
        return f"*{negocio}* está en {ciudad}. Portafolio: {_plural(fotos, 'foto', 'fotos')} de 8. Redes: {redes_txt}."

    if re.search(r"\b(enlace|link|reservar en linea|reservas por enlace)\b", q):
        slug = re.sub(r"[^a-z0-9]+", "-", _norm(negocio)).strip("-") or "mi-estudio"
        por_enlace = [c for c in citas if c.get("origen") == "enlace"]
        return (
            f"Tu enlace de reservas es:\nhttps://turnix.app/reservar/{slug}\n"
            f"Reservas recibidas por enlace: *{_plural(len(por_enlace), 'reserva', 'reservas')}*."
        )

    # 4. Suscripción y Pagos
    if re.search(r"\b(suscripcion|plan|premium|prueba|nequi|vence|vencimiento|mis pagos)\b", q) or (
        re.search(r"\bdias\b", q) and re.search(r"\b(quedan|restan|faltan)\b", q)
    ):
        fin = sus.get("fechaFin") or hoy_iso
        try:
            dias_rest = max(0, (datetime.fromisoformat(fin).date() - hoy_dt).days)
        except Exception:
            dias_rest = 0
        pagos = sus.get("pagos") or []
        if re.search(r"\b(pago|pagos|historial)\b", q):
            if not pagos:
                return "Aún no tienes pagos de suscripción registrados."
            ult = pagos[-1]
            return f"Tienes {_plural(len(pagos), 'pago registrado', 'pagos registrados')}. Último pago: *{ult.get('plan')}* por *{_money(ult.get('monto'))}* (Ref: {ult.get('referencia')})."
        if dias_rest <= 0:
            return "Tu suscripción está vencida (0 días restantes). Renuévala pagando al Nequi *3145678437* en *Mi suscripción*."
        return f"Tu *{sus.get('planActual', 'Plan Premium')}* tiene *{_plural(dias_rest, 'día restante', 'días restantes')}*, vigente hasta el {fin}."

    # 5. Análisis de datos (top servicio / top trabajador)
    if re.search(r"\b(analisis|estadistica|mas pedido|mas solicitado|mas vendido|mejor trabajador|top)\b", q):
        activas_all = [c for c in citas if c.get("estado") != "cancelada"]
        if not activas_all:
            return "Aún no hay suficientes citas registradas para generar estadísticas."
        top_serv = Counter(c.get("servicio") for c in activas_all if c.get("servicio")).most_common(1)
        top_esp = Counter(c.get("especialista") for c in activas_all if c.get("especialista")).most_common(1)
        s_txt = f"Servicio más solicitado: *{top_serv[0][0]}* ({_plural(top_serv[0][1], 'cita', 'citas')})" if top_serv else ""
        e_txt = f"Trabajador con más citas: *{top_esp[0][0]}* ({_plural(top_esp[0][1], 'cita', 'citas')})" if top_esp else ""
        return "\n".join(x for x in (f"Análisis de *{negocio}*:", s_txt, e_txt) if x)

    # 6. Nómina y Comisiones
    if re.search(r"\b(nomina|comision|comisiones|liquidacion)\b", q):
        pag_y_comp = [c for c in citas if c.get("estado") in ("pagada", "completada")]
        total_com = sum(_calcular_comision_cita(c, servicios) for c in pag_y_comp)
        frec = nomina_cfg.get("frecuencia", "Quincenal")
        ult_cierre = nomina_hist[-1] if nomina_hist else None
        extra_cierre = f" Último cierre: {ult_cierre.get('fecha', '—')}." if ult_cierre else ""
        return (
            f"Nómina ({frec}): comisiones acumuladas de *{_money(total_com)}* en {_plural(len(pag_y_comp), 'cita', 'citas')}"
            f" y {_plural(len(nomina_conceptos), 'concepto adicional', 'conceptos adicionales')}.{extra_cierre}"
        )

    # 7. Productos, Categorías y Ventas de productos
    if re.search(r"\b(categoria|categorias)\b", q):
        nombres_cat = []
        for cat in categorias_prod:
            nom = cat.get("nombre") if isinstance(cat, dict) else str(cat)
            if nom:
                nombres_cat.append(nom)
        if not nombres_cat:
            return "Aún no tienes categorías de productos creadas."
        return f"Tienes *{_plural(len(nombres_cat), 'categoría', 'categorías')}* de productos: {', '.join(nombres_cat)}."

    prod = next((p for p in productos if _norm(p.get("nombre")) and _norm(p.get("nombre")) in q), None)
    if prod or re.search(r"\b(product|stock|inventar|agotad|unidades|bajo stock)\b", q):
        if prod:
            stock = int(prod.get("stock") or 0)
            return f"*{prod.get('nombre')}* ({prod.get('categoria') or 'Sin categoría'}): tienes *{_plural(stock, 'unidad', 'unidades')}* en stock y su precio es *{_money(prod.get('precio'))}*."
        bajos = [p for p in productos if int(p.get("stock") or 0) <= 3]
        if re.search(r"\b(bajo|agotad|poco|falt|acab|menos)\b", q):
            if not bajos:
                return f"Todos tus {_plural(len(productos), 'producto', 'productos')} tienen buen stock (más de 3 unidades)."
            lista = "\n".join(f"• {p.get('nombre')}: {int(p.get('stock') or 0)} unid." for p in bajos[:6])
            return f"Tienes *{_plural(len(bajos), 'producto', 'productos')}* con stock bajo o agotado:\n{lista}"
        return f"Tienes *{_plural(len(productos), 'producto registrado', 'productos registrados')}* en inventario y {_plural(len(bajos), 'con stock bajo', 'con stock bajo')}."

    # 8. Servicios
    serv = next((s for s in servicios if _norm(s.get("nombre")) and _norm(s.get("nombre")) in q), None)
    if serv:
        return f"El servicio *{serv.get('nombre')}* cuesta *{_money(serv.get('precio'))}* y dura {serv.get('duracion') or 30} minutos."
    if re.search(r"\b(servicio|servicios|catalogo)\b", q) and not re.search(r"\b(cita|reserva)\b", q):
        if not servicios:
            return "Aún no tienes servicios registrados en tu catálogo."
        top = "\n".join(f"• {s.get('nombre')}: *{_money(s.get('precio'))}* ({s.get('duracion') or 30} min)" for s in servicios[:6])
        return f"Tienes *{_plural(len(servicios), 'servicio activo', 'servicios activos')}*:\n{top}"

    # 9. Citas / Reservas (por fecha, estado, especialista, próxima o pregunta breve como "hoy" / "mañana")
    if re.search(r"\b(cita|citas|cit|reserva|reservas|reserv|reserev|resev|agenda|agendada|agendadas|turno|turnos|proxima|proximo|siguiente|quien viene|por cobrar|en progreso|en atencion)\b", q) or q in ("hoy", "manana", "pasado manana", "ayer", "semana", "esta semana"):
        per_c = per or {"tipo": "dia", "fecha": hoy_iso, "etiqueta": f"hoy ({hoy_iso})"}
        esp_mencionado = next((e for e in especialistas if _norm(e.get("nombre")) and _norm(e.get("nombre")) in q), None)

        filtradas = [c for c in citas if _en_periodo(c.get("fecha", ""), per_c)]
        if esp_mencionado:
            filtradas = [c for c in filtradas if _norm(c.get("especialista")) == _norm(esp_mencionado.get("nombre"))]

        if re.search(r"\bcancelad", q):
            canc = [c for c in filtradas if c.get("estado") == "cancelada"]
            return f"Para {per_c['etiqueta']} tienes {_plural(len(canc), 'cita cancelada', 'citas canceladas')}."

        if re.search(r"\b(por cobrar|completada|completadas)\b", q):
            comp = [c for c in citas if c.get("estado") == "completada"]
            if not comp:
                return "No tienes citas completadas pendientes de cobro."
            tot_pc = sum(float(c.get("precio") or 0) for c in comp)
            return f"Tienes *{_plural(len(comp), 'cita pendiente', 'citas pendientes')}* de cobro por un total de *{_money(tot_pc)}*."

        if re.search(r"\b(en progreso|en atencion)\b", q):
            prog = [c for c in citas if c.get("estado") == "progreso"]
            if not prog:
                return "No hay citas en atención en este momento."
            lista = ", ".join(f"{c.get('cliente')} con {c.get('especialista')}" for c in prog[:4])
            return f"Tienes {_plural(len(prog), 'cita en atención', 'citas en atención')}: {lista}."

        activas = [c for c in filtradas if c.get("estado") != "cancelada"]

        if re.search(r"\b(proxima|proximo|siguiente|quien viene)\b", q):
            pend = sorted(
                [c for c in activas if c.get("estado") in ("agendada", "progreso")],
                key=lambda c: (c.get("fecha", ""), c.get("hora", "")),
            )
            if not pend:
                return f"No tienes próximas reservas pendientes para {per_c['etiqueta']}."
            p0 = pend[0]
            return f"Tu próxima reserva para {per_c['etiqueta']} es *{p0.get('cliente')}* a las *{_fmt_hora12(p0.get('hora', ''))}* ({p0.get('servicio')} con {p0.get('especialista')})."

        if not activas:
            suf_esp = f" con {esp_mencionado.get('nombre')}" if esp_mencionado else ""
            return f"No tienes reservas registradas para {per_c['etiqueta']}{suf_esp}."

        activas.sort(key=lambda c: (c.get("fecha", ""), c.get("hora", "")))
        lineas = "\n".join(
            f"• {_fmt_hora12(c.get('hora', ''))} - *{c.get('cliente')}* ({c.get('servicio')} · {c.get('especialista')})"
            for c in activas[:6]
        )
        mas = f"\n...y {len(activas) - 6} más." if len(activas) > 6 else ""
        suf_esp = f" con {esp_mencionado.get('nombre')}" if esp_mencionado else ""
        return f"Tienes *{_plural(len(activas), 'reserva', 'reservas')}* para {per_c['etiqueta']}{suf_esp}:\n{lineas}{mas}"

    # 10. Finanzas, Caja, Cierres, Ganancias libres del local y Ventas de productos
    if re.search(r"\b(factur|vend|venta|ventas|dinero|plata|ingres|gananc|utilidad|libre|cobrad|gasto|egreso|caja|balance|finanza|cierre)\b", q):
        per_f = per or {"tipo": "dia", "fecha": hoy_iso, "etiqueta": f"hoy ({hoy_iso})"}
        pagadas = [c for c in citas if _en_periodo(c.get("fecha", ""), per_f) and c.get("estado") in ("pagada", "completada") and not c.get("cortesia")]
        ventas = [v for v in ventas_prod if _en_periodo(v.get("fecha", ""), per_f)]
        movs = [
            m for m in movimientos
            if _en_periodo(m.get("fecha", ""), per_f)
            and not m.get("citaId")
            and not str(m.get("id") or "").startswith("mov-cita-")
        ]

        ing_citas = sum(float(c.get("precio") or 0) for c in pagadas)
        comisiones_per = sum(_calcular_comision_cita(c, servicios) for c in pagadas)
        ing_ventas = sum(float(v.get("total") or 0) for v in ventas)
        ing_movs = sum(float(m.get("valor") or m.get("monto") or 0) for m in movs if m.get("tipo") == "ingreso" and not m.get("ventaId"))
        ing_total = ing_citas + ing_ventas + ing_movs
        gastos = sum(float(m.get("valor") or m.get("monto") or 0) for m in movs if m.get("tipo") == "gasto")
        ganancia_libre = ing_total - comisiones_per - gastos
        cierre_hoy = any(c.get("fecha") == hoy_iso and not c.get("revertido") for c in cierres)

        if re.search(r"\b(cierre|cierres)\b", q):
            cierres_act = [c for c in cierres if not c.get("revertido")]
            if not cierres_act:
                return "Aún no tienes cierres de caja registrados."
            ult = cierres_act[-1]
            return (
                f"Tienes {_plural(len(cierres_act), 'cierre de caja', 'cierres de caja')}. "
                f"El último fue el *{ult.get('fecha')}* (efectivo esperado: *{_money(ult.get('esperado', 0))}*, contado: *{_money(ult.get('contado', 0))}*)."
            )

        if re.search(r"\b(gasto|egreso)\b", q):
            return f"Para *{per_f['etiqueta']}* registras *{_money(gastos)}* en gastos."

        nota_cierre = ""
        if per_f["tipo"] == "dia" and per_f["fecha"] == hoy_iso:
            nota_cierre = "\n• Cierre de caja hoy: *Realizado*." if cierre_hoy else "\n• Cierre de caja hoy: *Pendiente*."
        gan_fmt = f"- {_money(abs(ganancia_libre))}" if ganancia_libre < 0 else _money(ganancia_libre)
        return (
            f"Resumen financiero para *{per_f['etiqueta']}*:\n"
            f"• Ingresos totales: *{_money(ing_total)}* ({_plural(len(pagadas), 'servicio cobrado', 'servicios cobrados')})\n"
            f"• Comisiones especialistas: *{_money(comisiones_per)}*\n"
            f"• Gastos del local: *{_money(gastos)}*\n"
            f"• *Ganancia libre del local:* *{gan_fmt}*{nota_cierre}"
        )

    # 11. Clientes y recordatorios de 15 días
    cli = next((c for c in clientes if _norm(c.get("nombre")) and _norm(c.get("nombre")) in q), None)
    if cli:
        return f"Cliente *{cli.get('nombre')}*: WhatsApp {cli.get('telefono') or 'no registrado'}, última visita el {cli.get('ultima') or '—'}."

    if re.search(r"\b(cliente|clientes|recordatorio|15 dias)\b", q):
        pend15 = [c for c in clientes if _dias_entre(c.get("ultima", hoy_iso), hoy_iso) >= 15]
        if re.search(r"\b(recordatorio|15 dias)\b", q):
            if not pend15:
                return "No tienes clientes pendientes de recordatorio de 15 días por ahora."
            lista = "\n".join(f"• {c.get('nombre')} ({c.get('telefono')})" for c in pend15[:5])
            return f"Tienes *{_plural(len(pend15), 'cliente pendiente', 'clientes pendientes')}* de recordatorio de 15 días:\n{lista}"
        return f"Tienes *{_plural(len(clientes), 'cliente registrado', 'clientes registrados')}* y {_plural(len(pend15), 'pendiente', 'pendientes')} de recordatorio de 15 días."

    # 12. Equipo
    esp = next((e for e in especialistas if _norm(e.get("nombre")) and _norm(e.get("nombre")) in q), None)
    if esp:
        suyas_hoy = len([c for c in citas if c.get("fecha") == hoy_iso and _norm(c.get("especialista")) == _norm(esp.get("nombre")) and c.get("estado") != "cancelada"])
        return f"*{esp.get('nombre')}*: calificación {float(esp.get('calificacion') or 5):.1f} estrellas, estado {'Activo' if esp.get('activo', True) is not False else 'Inactivo'}, y tiene {_plural(suyas_hoy, 'cita hoy', 'citas hoy')}."

    if re.search(r"\b(trabajador|trabajadores|especialista|especialistas|equipo|barbero|estilista)\b", q):
        activos = [e for e in especialistas if e.get("activo", True) is not False]
        nombres = ", ".join(e.get("nombre", "") for e in activos[:5] if e.get("nombre")) or "ninguno registrado aún"
        return f"Tienes *{_plural(len(activos), 'trabajador activo', 'trabajadores activos')}* en tu equipo: {nombres}."

    # 13. Reseñas
    if re.search(r"\b(resena|resenas|calificacion|estrellas|opinion)\b", q):
        if not resenas:
            return "Aún no tienes reseñas registradas."
        prom = sum(float(r.get("estrellas") or 5) for r in resenas) / len(resenas)
        return f"Tienes *{_plural(len(resenas), 'reseña', 'reseñas')}* con una calificación promedio de *{prom:.1f}* estrellas."

    # Respaldo inteligente con IA (Gemini) usando datos en tiempo real del negocio
    citas_hoy_list = [c for c in citas if c.get("fecha") == hoy_iso and c.get("estado") != "cancelada"]
    manana_iso = (hoy_dt + timedelta(days=1)).isoformat()
    citas_man_list = [c for c in citas if c.get("fecha") == manana_iso and c.get("estado") != "cancelada"]
    pagadas_hoy = [c for c in citas_hoy_list if c.get("estado") in ("pagada", "completada") and not c.get("cortesia")]
    ing_hoy = sum(float(c.get("precio") or 0) for c in pagadas_hoy)
    com_hoy = sum(_calcular_comision_cita(c, servicios) for c in pagadas_hoy)
    movs_hoy = [
        m for m in movimientos
        if m.get("fecha") == hoy_iso
        and not m.get("citaId")
        and not str(m.get("id") or "").startswith("mov-cita-")
    ]
    gas_hoy = sum(float(m.get("valor") or m.get("monto") or 0) for m in movs_hoy if m.get("tipo") == "gasto")
    ing_extra_hoy = sum(float(m.get("valor") or m.get("monto") or 0) for m in movs_hoy if m.get("tipo") == "ingreso")
    bajos_list = [p for p in productos if int(p.get("stock") or 0) <= 3]

    contexto_ia = {
        "negocio": negocio,
        "ciudad": usr.get("ciudad") or "",
        "categoria": usr.get("vertical") or "",
        "fechaHoy": hoy_iso,
        "horaActual": _fmt_hora12(ahora.strftime("%H:%M")),
        "horario": {
            "dias": cfg.get("diasAtencion") or [],
            "abre": cfg.get("horaAbre", "08:00 AM"),
            "cierra": cfg.get("horaCierra", "08:00 PM"),
            "excepciones": len(cfg.get("excepcionesHorario") or []),
            "noLaborables": len(cfg.get("diasNoLaborables") or []),
        },
        "hoy": {
            "reservas": len(citas_hoy_list),
            "ingresosServicios": ing_hoy,
            "otrosIngresos": ing_extra_hoy,
            "comisiones": com_hoy,
            "gastos": gas_hoy,
            "gananciaLibreLocal": ing_hoy + ing_extra_hoy - com_hoy - gas_hoy,
            "cierreRealizado": any(c.get("fecha") == hoy_iso and not c.get("revertido") for c in cierres),
        },
        "mananaReservas": len(citas_man_list),
        "totalClientes": len(clientes),
        "totalEspecialistas": len([e for e in especialistas if e.get("activo", True) is not False]),
        "servicios": [{"nombre": s.get("nombre"), "precio": s.get("precio"), "comisionPct": s.get("comision")} for s in servicios[:12]],
        "productosBajoStock": [{"nombre": p.get("nombre"), "stock": p.get("stock")} for p in bajos_list[:8]],
    }
    resp_ia = _responder_con_gemini(pregunta, contexto_ia)
    if resp_ia:
        return resp_ia

    # Respaldo sin API key: resumen ejecutivo de todo el negocio
    return (
        f"Resumen rápido de *{negocio}*:\n"
        f"• Hoy: *{_plural(len(citas_hoy_list), 'reserva', 'reservas')}* · Ganancia libre: *{_money(ing_hoy + ing_extra_hoy - com_hoy - gas_hoy)}*\n"
        f"• Mañana: *{_plural(len(citas_man_list), 'reserva', 'reservas')}*\n"
        f"• Clientes: *{_plural(len(clientes), 'registrado', 'registrados')}*\n"
        f"• Stock bajo: *{_plural(len(bajos_list), 'producto', 'productos')}*\n"
        "Escribe *ayuda* para ver todo lo que puedes consultarme."
    )


def enviar_mensaje_whatsapp(destino: str, texto: str) -> tuple[bool, str]:
    token = os.getenv("WHATSAPP_TOKEN", "").strip()
    phone_id = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "").strip()
    num = normalizar_telefono_co(destino)
    if not token or not phone_id:
        return False, "Credenciales Meta WhatsApp Cloud API (WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID) no configuradas."
    if not num:
        return False, "Número destino inválido."

    url = f"https://graph.facebook.com/v19.0/{phone_id}/messages"
    body = json.dumps({
        "messaging_product": "whatsapp",
        "to": num,
        "type": "text",
        "text": {"body": texto},
    }).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status in (200, 201), "Enviado"
    except urllib.error.HTTPError as e:
        return False, f"HTTP {e.code}"
    except Exception as e:
        return False, str(e)
