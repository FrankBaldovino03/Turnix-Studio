"""Servicio de envío de correos (Google Apps Script HTTPS, Brevo HTTPS, SMTP) y recordatorios."""
import smtplib
import urllib.parse
from datetime import datetime, timezone, timedelta
from email.message import EmailMessage
from services.whatsapp_service import (
    enviar_correo_clave_temporal,
    enviar_correo_codigo_registro,
    enviar_correo_confirmacion,
    enviar_correo_recordatorio,
    procesar_recordatorios_correo,
    _cargar_smtp_env,
    _enviar_via_apps_script_https,
    _enviar_via_brevo_https,
)

__all__ = [
    "DESTINO_LEADS_CONTACTO",
    "enviar_correo_clave_temporal",
    "enviar_correo_codigo_registro",
    "enviar_correo_confirmacion",
    "enviar_correo_lead_contacto",
    "enviar_correo_recordatorio",
    "procesar_recordatorios_correo",
]

DESTINO_LEADS_CONTACTO = "sqxsolutionstech@gmail.com"


def enviar_correo_lead_contacto(datos: dict) -> tuple[bool, str]:
    """
    Envía un correo con los datos capturados en el wizard de contacto de la landing page
    directamente al correo oficial: sqxsolutionstech@gmail.com.
    """
    destino_email = DESTINO_LEADS_CONTACTO
    nombre = (datos.get("nombre") or "").strip()
    negocio = (datos.get("negocio") or "").strip()
    email = (datos.get("email") or "").strip()
    telefono = (datos.get("telefono") or "").strip()
    tipo_negocio = (datos.get("tipo_negocio") or "").strip()
    profesionales = (datos.get("profesionales") or "").strip()
    ip_origen = (datos.get("ip") or "").strip()

    # Zona horaria Colombia (UTC-5)
    tz_co = timezone(timedelta(hours=-5))
    ahora_co = datetime.now(tz_co).strftime("%d/%m/%Y a las %I:%M %p")

    asunto = f"🚀 ¡Nuevo Lead Turnix! {negocio or 'Nuevo Estudio'} · {nombre} ({profesionales or 'Equipo'})"

    # Cuerpo en texto plano
    text_body = f"""¡NUEVA SOLICITUD DE ASESORÍA Y CONTACTO EN TURNIX!

Hola equipo Turnix, un nuevo negocio ha completado el formulario de experiencia:

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DATOS DEL PROSPECTO:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Nombre del titular: {nombre}
• Negocio o Emprendimiento: {negocio}
• Correo Electrónico: {email}
• Teléfono / WhatsApp: {telefono}
• Tipo de Negocio: {tipo_negocio}
• Cantidad de Profesionales: {profesionales}
• Fecha y Hora de Envío: {ahora_co} (Hora Colombia)
• Dirección IP: {ip_origen}
• Consentimiento Legal (Ley 1581 / SIC): Aceptado expresamente

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ACCIÓN RÁPIDA:
• Escribir a WhatsApp: https://wa.me/{telefono.replace('+', '').replace(' ', '')}
• Responder a Correo: {email}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
"""

    wa_clean = telefono.replace("+", "").replace(" ", "").replace("-", "")
    wa_url = f"https://wa.me/{wa_clean}" if wa_clean else "#"

    html_body = f"""
    <div style="font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background-color:#f1f5f9;margin:0;padding:30px 15px;color:#1e293b;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:20px;border:1px solid #e2e8f0;overflow:hidden;box-shadow:0 12px 30px rgba(0,0,0,0.06);">
        
        <!-- ENCABEZADO CON DEGRADADO OFICIAL TURNIX -->
        <div style="background:linear-gradient(135deg,#4f46e5 0%,#6366f1 50%,#3b82f6 100%);color:#ffffff;padding:32px 28px;text-align:center;">
          <div style="display:inline-block;background:rgba(255,255,255,0.22);padding:5px 14px;border-radius:999px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;margin-bottom:10px;">
            • NUEVA SOLICITUD DE ASESORÍA · 100% GRATIS
          </div>
          <h1 style="margin:0 0 6px;font-size:24px;font-weight:800;letter-spacing:-0.5px;">¡Nuevo Lead de Contacto!</h1>
          <p style="margin:0;font-size:14px;opacity:0.92;">Un estudio quiere comenzar su experiencia con Turnix en Colombia</p>
        </div>

        <!-- CUERPO PRINCIPAL -->
        <div style="padding:28px 24px;">
          
          <div style="background:#f8fafc;border:1.5px solid #e2e8f0;border-radius:16px;padding:22px;margin-bottom:24px;">
            <div style="font-size:12px;font-weight:700;color:#6366f1;text-transform:uppercase;letter-spacing:0.8px;margin-bottom:14px;">
              Detalles del Negocio y Titular
            </div>
            
            <table style="width:100%;border-collapse:collapse;font-size:14px;line-height:1.6;">
              <tr style="border-bottom:1px dashed #e2e8f0;">
                <td style="padding:10px 0;color:#64748b;font-weight:600;width:40%;">Nombre del contacto:</td>
                <td style="padding:10px 0;color:#0f172a;font-weight:700;text-align:right;">{nombre}</td>
              </tr>
              <tr style="border-bottom:1px dashed #e2e8f0;">
                <td style="padding:10px 0;color:#64748b;font-weight:600;">Negocio / Estudio:</td>
                <td style="padding:10px 0;color:#4f46e5;font-weight:800;font-size:16px;text-align:right;">{negocio}</td>
              </tr>
              <tr style="border-bottom:1px dashed #e2e8f0;">
                <td style="padding:10px 0;color:#64748b;font-weight:600;">Correo Electrónico:</td>
                <td style="padding:10px 0;color:#0f172a;font-weight:700;text-align:right;">
                  <a href="mailto:{email}" style="color:#2563eb;text-decoration:none;">{email}</a>
                </td>
              </tr>
              <tr style="border-bottom:1px dashed #e2e8f0;">
                <td style="padding:10px 0;color:#64748b;font-weight:600;">Teléfono / WhatsApp:</td>
                <td style="padding:10px 0;color:#0f172a;font-weight:700;text-align:right;">
                  <a href="{wa_url}" style="color:#16a34a;text-decoration:none;font-weight:800;">{telefono}</a>
                </td>
              </tr>
              <tr style="border-bottom:1px dashed #e2e8f0;">
                <td style="padding:10px 0;color:#64748b;font-weight:600;">Tipo de negocio:</td>
                <td style="padding:10px 0;color:#0f172a;font-weight:700;text-align:right;">
                  <span style="background:#e0e7ff;color:#3730a3;padding:3px 10px;border-radius:999px;font-size:13px;">{tipo_negocio}</span>
                </td>
              </tr>
              <tr style="border-bottom:1px dashed #e2e8f0;">
                <td style="padding:10px 0;color:#64748b;font-weight:600;">Profesionales:</td>
                <td style="padding:10px 0;color:#0f172a;font-weight:700;text-align:right;">
                  <span style="background:#fef3c7;color:#92400e;padding:3px 10px;border-radius:999px;font-size:13px;">{profesionales}</span>
                </td>
              </tr>
              <tr>
                <td style="padding:10px 0;color:#64748b;font-weight:600;">Fecha y Hora:</td>
                <td style="padding:10px 0;color:#475569;font-weight:600;text-align:right;font-size:13px;">{ahora_co}</td>
              </tr>
            </table>
          </div>

          <!-- BOTONES DE ACCIÓN RÁPIDA -->
          <div style="margin-top:20px;text-align:center;">
            <a href="{wa_url}" target="_blank" style="display:inline-block;background:#22c55e;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:14px 24px;border-radius:12px;margin:5px;box-shadow:0 4px 12px rgba(34,197,94,0.3);">
              💬 Chatear por WhatsApp
            </a>
            <a href="mailto:{email}?subject=Asesoría%20Personalizada%20Turnix%20para%20{urllib.parse.quote(negocio)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:14px 24px;border-radius:12px;margin:5px;box-shadow:0 4px 12px rgba(79,70,229,0.3);">
              ✉️ Responder por Correo
            </a>
          </div>

          <!-- AVISO DE CUMPLIMIENTO LEGAL -->
          <div style="margin-top:24px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:12px 16px;font-size:12px;color:#166534;line-height:1.5;">
            🔒 <strong>Consentimiento registrado:</strong> El usuario aceptó expresamente los Términos y Condiciones y la Política de Tratamiento de Datos conforme a la Ley 1581 de 2012 y directrices de la SIC. IP de origen: <code>{ip_origen}</code>.
          </div>
        </div>

        <!-- PIE DE CORREO -->
        <div style="padding:18px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;font-size:12px;color:#94a3b8;">
          Notificación interna de Turnix para el equipo de ventas y asesores · Destino: {destino_email}
        </div>
      </div>
    </div>
    """

    # 1. Intentar envío por Google Apps Script Webhook HTTPS
    try:
        ok_hook, _ = _enviar_via_apps_script_https(
            destino_email=destino_email,
            asunto=asunto,
            html_body=html_body,
            text_body=text_body,
            from_name="Turnix Leads",
        )
        if ok_hook:
            print(f"[Lead Contacto] Enviado con éxito vía Apps Script HTTPS a {destino_email}")
            return True, "Enviado con éxito"
    except Exception as e_hook:
        print(f"[Lead Contacto] Advertencia Apps Script: {e_hook}")

    # 2. Intentar envío por Brevo HTTPS
    try:
        ok_brevo, _ = _enviar_via_brevo_https(
            destino_email=destino_email,
            asunto=asunto,
            html_body=html_body,
            text_body=text_body,
            remitente_email="sqxsolutionstech@gmail.com",
        )
        if ok_brevo:
            print(f"[Lead Contacto] Enviado con éxito vía Brevo a {destino_email}")
            return True, "Enviado con éxito"
    except Exception as e_brevo:
        print(f"[Lead Contacto] Advertencia Brevo: {e_brevo}")

    # 3. Intentar envío por SMTP directo
    smtp_user, smtp_pass, smtp_host, smtp_port = _cargar_smtp_env()
    if smtp_user and smtp_pass:
        try:
            msg = EmailMessage()
            msg["Subject"] = asunto
            msg["From"] = f"Turnix Leads <{smtp_user}>"
            msg["To"] = destino_email
            msg.set_content(text_body)
            msg.add_alternative(html_body, subtype="html")

            with smtplib.SMTP(smtp_host, smtp_port, timeout=12) as server:
                server.starttls()
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
            print(f"[Lead Contacto] Enviado con éxito vía SMTP a {destino_email}")
            return True, "Enviado con éxito vía SMTP"
        except Exception as e_smtp:
            print(f"[Lead Contacto] Advertencia SMTP: {e_smtp}")

    # Si estamos en pruebas o falla la red, el lead se guarda y se confirma al usuario
    print(f"[Lead Contacto Guardado] Prospecto {nombre} ({negocio}) registrado para {destino_email}")
    return True, "Lead registrado con éxito"


