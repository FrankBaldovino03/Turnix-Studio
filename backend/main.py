"""Punto de entrada del servidor Flask de Turnix (con blindaje de seguridad)."""
import os
import sys
import threading
import time
from pathlib import Path

_BACKEND_DIR = str(Path(__file__).resolve().parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from flask import Flask
from flask_cors import CORS
from werkzeug.middleware.proxy_fix import ProxyFix
from api import register_blueprints
from config.security import aplicar_seguridad_app
from config.settings import FRONTEND_DIR
from services.mail_service import procesar_recordatorios_correo


def create_app() -> Flask:
    app = Flask(__name__, static_folder=str(FRONTEND_DIR), static_url_path="/static")
    app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 300
    # Solo confiar en X-Forwarded-For cuando la app corre detrás de un proxy inverso confiable (ej. Railway)
    trusted_proxies = int(os.getenv("TRUSTED_PROXY_COUNT", "1" if os.getenv("PORT") else "0") or 0)
    if trusted_proxies > 0:
        app.wsgi_app = ProxyFix(
            app.wsgi_app,
            x_for=trusted_proxies,
            x_proto=trusted_proxies,
            x_host=trusted_proxies,
        )
    origins = ["http://127.0.0.1:5000", "http://localhost:5000"]
    vercel_url = os.getenv("VERCEL_URL", "").strip()
    if vercel_url:
        origins.append(f"https://{vercel_url}")
    CORS(
        app,
        resources={r"/api/*": {"origins": origins}},
        supports_credentials=True,
    )
    aplicar_seguridad_app(app)
    register_blueprints(app)
    return app


app = create_app()


def _loop_recordatorios_correo():
    while True:
        try:
            procesar_recordatorios_correo()
        except Exception as e:
            print(f"[Planificador Correos] Error: {e}")
        time.sleep(15)


if __name__ == "__main__":
    threading.Thread(target=_loop_recordatorios_correo, daemon=True).start()
    port = int(os.getenv("PORT", "5000"))
    host = os.getenv("HOST", "0.0.0.0" if os.getenv("PORT") else "127.0.0.1")
    app.run(host=host, debug=False, use_reloader=False, threaded=True, port=port)
