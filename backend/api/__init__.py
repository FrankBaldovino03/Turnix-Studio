"""Registro de Blueprints HTTP de Turnix."""
from api.auth_routes import auth_bp
from api.booking_routes import booking_bp
from api.legal_routes import legal_bp
from api.pages_routes import pages_bp
from api.supabase_routes import supabase_bp
from api.whatsapp_routes import whatsapp_bp


def register_blueprints(app):
    app.register_blueprint(pages_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(booking_bp)
    app.register_blueprint(legal_bp)
    app.register_blueprint(supabase_bp)
    app.register_blueprint(whatsapp_bp)

