"""Cliente singleton y clientes thread-local de Supabase con pool de hilos para consultas paralelas."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import threading
from supabase import Client, create_client
from config.settings import get_env, reload_env

_client: Client | None = None
_client_lock = threading.Lock()
_thread_local = threading.local()
_creds: tuple[str, str] | None = None

# Pool compartido para ejecutar consultas a Supabase en paralelo (reduce 17 RTTs a 1 RTT)
DB_POOL = ThreadPoolExecutor(max_workers=20, thread_name_prefix="supabase_io")


def _get_creds() -> tuple[str, str]:
    global _creds
    if _creds is None:
        reload_env()
        url = get_env("SUPABASE_URL")
        key = get_env("SUPABASE_KEY")
        if not url or not key:
            raise RuntimeError("Faltan SUPABASE_URL o SUPABASE_KEY en backend/.env")
        _creds = (url, key)
    return _creds


def get_db() -> Client:
    """Devuelve un cliente Supabase reutilizable por hilo (thread-safe con keep-alive HTTP)."""
    cli = getattr(_thread_local, "client", None)
    if cli is not None:
        return cli
    url, key = _get_creds()
    cli = create_client(url, key)
    _thread_local.client = cli
    global _client
    if _client is None:
        _client = cli
    return cli


