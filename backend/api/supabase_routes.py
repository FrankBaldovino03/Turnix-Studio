"""Rutas de salud y carga directa del negocio desde Supabase (con validación de sesión)."""
from flask import Blueprint, jsonify, request
from config.db import get_db
from config.security import obtener_sesion_request
from services.supabase_sync_service import cargar_negocio_por_identificador

supabase_bp = Blueprint("supabase", __name__)


@supabase_bp.get("/api/health")
def health():
    """Comprueba que el cliente Supabase esté configurado."""
    try:
        get_db()
        return jsonify(ok=True, message="Cliente Supabase configurado")
    except Exception:
        return jsonify(ok=False, error="Error de conexión con base de datos"), 500


@supabase_bp.get("/api/supabase/load")
def supabase_load():
    """Carga el negocio completo (user + store) directamente desde Supabase (requiere sesión admin HttpOnly)."""
    sesion = obtener_sesion_request()
    if not sesion:
        return jsonify(ok=False, error="Sesión requerida. Inicia sesión para acceder."), 401
    if sesion.get("rol") != "admin" or not sesion.get("est"):
        return jsonify(ok=False, error="No autorizado para consultar datos administrativos."), 403
    id_est = str(sesion["est"]).strip()
    cargado = cargar_negocio_por_identificador(id_est=id_est)
    if not cargado:
        return jsonify(ok=False, deleted=True, error="Negocio no encontrado en Supabase"), 404
    return jsonify(ok=True, user=cargado["user"], store=cargado["store"])

