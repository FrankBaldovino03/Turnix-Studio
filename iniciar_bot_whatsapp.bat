@echo off
cd /d "%~dp0"
title Bot WhatsApp Turnix (24/7 Auto-Reinicio)
:loop
echo [%date% %time%] Iniciando Bot de WhatsApp Turnix...
node whatsapp-bot\index.js
echo [%date% %time%] El Bot se detuvo. Reiniciando automaticamente en 5 segundos...
timeout /t 5 /nobreak >nul
goto loop
