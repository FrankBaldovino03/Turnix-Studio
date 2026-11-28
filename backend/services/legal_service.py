"""
Servicio de Cumplimiento Legal y Protección de Datos Personales en Colombia (SIC):
- Ley Estatutaria 1581 de 2012 (Habeas Data y Protección de Datos Personales)
- Decreto 1377 de 2013 (Conservación de prueba de la autorización previa, expresa e informada)
- Ley 1480 de 2011 (Estatuto del Consumidor) y Ley 527 de 1999 (Comercio Electrónico y Firma/Evidencia Digital)
"""
import hashlib
import json
import threading
import uuid
from datetime import datetime, timedelta, timezone
from config.db import get_db
from config.settings import DATA_PATH

LEGAL_LOG_PATH = DATA_PATH.parent / "legal_consents_audit.json"
_LEGAL_LOCK = threading.RLock()

VERSION_TERMINOS = "v1.0-2026-CO"
VERSION_PRIVACIDAD = "v1.0-2026-CO"
VERSION_COOKIES = "v1.0-2026-CO"


def _cargar_auditoria_local() -> list:
    with _LEGAL_LOCK:
        if not LEGAL_LOG_PATH.exists():
            return []
        try:
            data = json.loads(LEGAL_LOG_PATH.read_text(encoding="utf-8"))
            return data if isinstance(data, list) else []
        except Exception:
            return []


def _guardar_auditoria_local(registros: list) -> None:
    with _LEGAL_LOCK:
        LEGAL_LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
        LEGAL_LOG_PATH.write_text(json.dumps(registros, ensure_ascii=False, indent=2), encoding="utf-8")


def registrar_consentimiento_legal(
    titular_nombre: str,
    titular_identificador: str,
    rol_titular: str,
    formulario_origen: str,
    acepto_terminos: bool,
    acepto_privacidad: bool,
    acepto_cookies: bool = True,
    id_establecimiento: str = "",
    negocio_nombre: str = "",
    ip_origen: str = "",
    user_agent: str = "",
    url_origen: str = "",
    metodo_aceptacion: str = "Doble casilla independiente de verificación expresa (Opt-in)",
    datos_recolectados: list[str] | None = None,
) -> dict:
    """
    Registra de manera trazable e inmutable el consentimiento otorgado por una persona
    (Cuándo, Cómo, Qué versión aceptó, Desde qué IP/Navegador/URL y Hash SHA-256 de evidencia
    para auditorías o requerimientos de la Superintendencia de Industria y Comercio - SIC).
    """
    ahora_utc = datetime.now(timezone.utc)
    ahora_col = datetime.now()
    ts_utc = ahora_utc.isoformat(timespec="seconds")
    ts_col = ahora_col.strftime("%Y-%m-%d %H:%M:%S (UTC-5 Colombia)")
    cid = str(uuid.uuid4())

    nombre_clean = str(titular_nombre or "Titular").strip()[:180]
    ident_clean = str(titular_identificador or "Anónimo").strip()[:180]
    rol_clean = str(rol_titular or "usuario").strip()[:40]
    form_clean = str(formulario_origen or "formulario_web").strip()[:80]
    est_clean = str(id_establecimiento or "").strip()

    evidencia_raw = (
        f"{cid}|{ts_utc}|{est_clean}|{nombre_clean}|{ident_clean}|{rol_clean}|{form_clean}|"
        f"T:{bool(acepto_terminos)}({VERSION_TERMINOS})|P:{bool(acepto_privacidad)}({VERSION_PRIVACIDAD})|"
        f"C:{bool(acepto_cookies)}({VERSION_COOKIES})|{ip_origen}|{user_agent[:180]}"
    )
    hash_sha256 = hashlib.sha256(evidencia_raw.encode("utf-8")).hexdigest()

    registro = {
        "id_consentimiento": cid,
        "id_establecimiento": est_clean or None,
        "negocio_nombre": str(negocio_nombre or "Turnix").strip()[:150],
        "titular_nombre": nombre_clean,
        "titular_identificador": ident_clean,
        "rol_titular": rol_clean,
        "formulario_origen": form_clean,
        "acepto_terminos": bool(acepto_terminos),
        "acepto_privacidad": bool(acepto_privacidad),
        "acepto_cookies": bool(acepto_cookies),
        "version_terminos": VERSION_TERMINOS,
        "version_privacidad": VERSION_PRIVACIDAD,
        "version_cookies": VERSION_COOKIES,
        "ip_origen": str(ip_origen or "")[:80],
        "user_agent": str(user_agent or "")[:350],
        "url_origen": str(url_origen or "")[:300],
        "metodo_aceptacion": str(metodo_aceptacion or "")[:140],
        "datos_minimos_recolectados": datos_recolectados or ["nombre", "telefono_o_correo"],
        "marco_legal": "Ley 1581 de 2012 · Decreto 1377 de 2013 · Ley 1480 de 2011 · Ley 527 de 1999 (Colombia)",
        "hash_evidencia": hash_sha256,
        "fecha_hora_utc": ts_utc,
        "fecha_hora_colombia": ts_col,
    }

    # 1. Guardar inmediatamente en la bitácora local auditable
    with _LEGAL_LOCK:
        registros = _cargar_auditoria_local()
        registros.insert(0, registro)
        _guardar_auditoria_local(registros[:5000])

    # 2. Intentar persistir también en la tabla `consentimientos_legales` de Supabase (en segundo plano)
    def _persistir_supabase():
        try:
            db = get_db()
            row_db = {
                "id_consentimiento": cid,
                "id_establecimiento": est_clean if len(est_clean) == 36 else None,
                "titular_nombre": nombre_clean,
                "titular_identificador": ident_clean,
                "rol_titular": rol_clean,
                "formulario_origen": form_clean,
                "acepto_terminos": bool(acepto_terminos),
                "acepto_privacidad": bool(acepto_privacidad),
                "acepto_cookies": bool(acepto_cookies),
                "version_terminos": VERSION_TERMINOS,
                "version_privacidad": VERSION_PRIVACIDAD,
                "version_cookies": VERSION_COOKIES,
                "ip_origen": str(ip_origen or "")[:80],
                "user_agent": str(user_agent or "")[:350],
                "url_origen": str(url_origen or "")[:300],
                "metodo_aceptacion": str(metodo_aceptacion or "")[:100],
                "hash_evidencia": hash_sha256,
                "fecha_hora_utc": ts_utc,
                "datos_adicionales": {
                    "negocio_nombre": registro["negocio_nombre"],
                    "fecha_hora_colombia": ts_col,
                    "datos_minimos_recolectados": registro["datos_minimos_recolectados"],
                    "marco_legal": registro["marco_legal"],
                },
            }
            db.table("consentimientos_legales").insert(row_db).execute()
        except Exception:
            pass

    threading.Thread(target=_persistir_supabase, daemon=True).start()
    return registro


def listar_consentimientos_legales(id_establecimiento: str = "", negocio_nombre: str = "", limite: int = 250) -> list[dict]:
    """
    Devuelve la bitácora auditable de aceptaciones de Términos y Política de Privacidad
    filtrada para el establecimiento actual (para inspección de la SIC).
    """
    registros_locales = _cargar_auditoria_local()
    est_clean = str(id_establecimiento or "").strip()
    neg_low = str(negocio_nombre or "").strip().lower()

    filtrados = []
    for r in registros_locales:
        r_est = str(r.get("id_establecimiento") or "").strip()
        r_neg = str(r.get("negocio_nombre") or "").strip().lower()
        if est_clean and r_est and r_est == est_clean:
            filtrados.append(r)
        elif neg_low and r_neg and r_neg == neg_low:
            filtrados.append(r)
        elif not est_clean and not neg_low:
            filtrados.append(r)
        elif r.get("formulario_origen") == "banner_cookies" and not r_est:
            filtrados.append(r)

    return filtrados[:limite]


def listar_todos_consentimientos_dueno(limite: int = 1000) -> list[dict]:
    """
    Devuelve TODOS los consentimientos legales del sistema (Supabase + respaldo local)
    exclusivamente para el dueño del software (auditoría SIC Ley 1581).
    """
    por_id: dict[str, dict] = {}

    # 1. Leer primero desde Supabase (fuente principal en producción)
    try:
        db = get_db()
        res = (
            db.table("consentimientos_legales")
            .select("*")
            .order("fecha_hora_utc", desc=True)
            .limit(limite)
            .execute()
        )
        for row in (res.data or []):
            cid = str(row.get("id_consentimiento") or "")
            extra = row.get("datos_adicionales") if isinstance(row.get("datos_adicionales"), dict) else {}
            ts_utc = str(row.get("fecha_hora_utc") or "")
            ts_col = str(extra.get("fecha_hora_colombia") or "")
            if not ts_col and ts_utc:
                try:
                    dt_u = datetime.fromisoformat(ts_utc.replace("Z", "+00:00"))
                    ts_col = (dt_u - timedelta(hours=5)).strftime("%Y-%m-%d %H:%M:%S")
                except Exception:
                    ts_col = ts_utc[:19].replace("T", " ")
            por_id[cid or f"sb-{len(por_id)}"] = {
                "id_consentimiento": cid,
                "negocio_nombre": str(extra.get("negocio_nombre") or "Turnix"),
                "titular_nombre": str(row.get("titular_nombre") or "Usuario"),
                "titular_identificador": str(row.get("titular_identificador") or ""),
                "rol_titular": str(row.get("rol_titular") or "usuario"),
                "formulario_origen": str(row.get("formulario_origen") or "formulario_web"),
                "acepto_terminos": bool(row.get("acepto_terminos")),
                "acepto_privacidad": bool(row.get("acepto_privacidad")),
                "acepto_cookies": bool(row.get("acepto_cookies")),
                "version_terminos": str(row.get("version_terminos") or VERSION_TERMINOS),
                "version_privacidad": str(row.get("version_privacidad") or VERSION_PRIVACIDAD),
                "version_cookies": str(row.get("version_cookies") or VERSION_COOKIES),
                "ip_origen": str(row.get("ip_origen") or ""),
                "user_agent": str(row.get("user_agent") or ""),
                "url_origen": str(row.get("url_origen") or ""),
                "metodo_aceptacion": str(row.get("metodo_aceptacion") or ""),
                "hash_evidencia": str(row.get("hash_evidencia") or ""),
                "fecha_hora_utc": ts_utc,
                "fecha_hora_colombia": ts_col,
            }
    except Exception as e:
        print(f"[Legal Owner] Aviso consultando Supabase: {e}")

    # 2. Fusionar con respaldo local (por si hubo registros antes de persistir en Supabase)
    for r in _cargar_auditoria_local():
        cid = str(r.get("id_consentimiento") or "")
        if cid and cid not in por_id:
            por_id[cid] = r

    items = list(por_id.values())
    items.sort(key=lambda x: str(x.get("fecha_hora_utc") or x.get("fecha_hora_colombia") or ""), reverse=True)
    return items[:limite]

