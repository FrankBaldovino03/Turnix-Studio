"""Compatibilidad: re-exporta get_db desde config.db."""
from config.db import get_db

__all__ = ["get_db"]
