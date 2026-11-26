@echo off
cd /d "%~dp0"
title Turnix - Servidor y Bot WhatsApp (24/7)
echo ===================================================
echo   Iniciando Turnix (http://127.0.0.1:5000/) y Bots
echo ===================================================
start "Bot WhatsApp Turnix (24/7)" cmd /c "iniciar_bot_whatsapp.bat"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:5000/"
:server_loop
echo [%date% %time%] Iniciando servidor Flask de Turnix...
python backend\main.py
echo [%date% %time%] El servidor se detuvo. Reiniciando en 3 segundos...
timeout /t 3 /nobreak >nul
goto server_loop
