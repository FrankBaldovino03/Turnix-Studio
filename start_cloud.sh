#!/usr/bin/env bash
set -e

export PORT="${PORT:-5000}"
export HOST="${HOST:-0.0.0.0}"
export TURNIX_API_URL="http://127.0.0.1:${PORT}"

if [ -n "${TURNIX_DATA_DIR:-}" ]; then
  mkdir -p "${TURNIX_DATA_DIR}/whatsapp/auth_info" "${TURNIX_DATA_DIR}/whatsapp/sessions"
fi

# Iniciar Bot de WhatsApp en segundo plano con reinicio automático si se desconecta
(
  while true; do
    echo "[Turnix Cloud] Iniciando Bot de WhatsApp..."
    node /app/whatsapp-bot/index.js || true
    echo "[Turnix Cloud] Bot reiniciando en 5 segundos..."
    sleep 5
  done
) &

# Iniciar servidor Flask principal en primer plano
echo "[Turnix Cloud] Iniciando servidor Turnix en ${HOST}:${PORT}..."
exec python /app/backend/main.py

