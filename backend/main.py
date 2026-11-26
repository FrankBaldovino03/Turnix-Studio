"""Punto de entrada del servidor Flask de Turnix (con blindaje de seguridad)."""
import threading
import time
from flask import Flask
from flask_cors import CORS
from api import register_blueprints
from config.security import aplicar_seguridad_app
from config.settings import FRONTEND_DIR
from services.mail_service import procesar_recordatorios_correo


def create_app() -> Flask:
    app = Flask(__name__, static_folder=str(FRONTEND_DIR), static_url_path="/static")
    app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 300
    CORS(
        app,
        resources={r"/api/*": {"origins": ["http://127.0.0.1:5000", "http://localhost:5000"]}},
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
    app.run(host="127.0.0.1", debug=False, use_reloader=False, threaded=True, port=5000)
