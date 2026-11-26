"""Servicio de Asistente Turnix (Soporte + IA Gemini) y Bot de clientes locales."""
from services.whatsapp_service import (
    responder_asistente_turnix,
    responder_bot_cliente_local,
)

__all__ = [
    "responder_asistente_turnix",
    "responder_bot_cliente_local",
]

