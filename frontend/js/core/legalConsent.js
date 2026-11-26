// ===== Módulo de Cumplimiento Legal y Trazabilidad SIC (Ley 1581 de 2012 · Colombia) =====
(function () {
  const COOKIE_KEY = "turnix_cookie_consent_v1";

  async function registrarConsentimientoTrazable(payload) {
    try {
      await fetch("/api/legal/consentimiento", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url_origen: location.pathname + location.search,
          ...payload,
        }),
      });
    } catch (_) {}
  }

  window.TurnixLegal = {
    registrarConsentimiento: registrarConsentimientoTrazable,
  };

  function inyectarEstilosBannerCookies() {
    if (document.getElementById("turnix-cookie-style")) return;
    const st = document.createElement("style");
    st.id = "turnix-cookie-style";
    st.textContent = `
      .tx-cookie-banner {
        position: fixed;
        bottom: 18px;
        left: 18px;
        right: 18px;
        max-width: 780px;
        margin: 0 auto;
        z-index: 9999;
        background: #0d0f1d;
        color: #f5efe6;
        border: 1.5px solid rgba(99, 102, 241, 0.45);
        border-radius: 20px;
        padding: 16px 20px;
        box-shadow: 0 24px 52px rgba(13, 15, 29, 0.45);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 18px;
        font-family: "Plus Jakarta Sans", system-ui, -apple-system, sans-serif;
      }
      .tx-cookie-copy {
        font-size: 13px;
        line-height: 1.5;
        color: #e2e8f0;
      }
      .tx-cookie-copy strong {
        color: #ffffff;
        display: block;
        font-size: 13.8px;
        margin-bottom: 3px;
      }
      .tx-cookie-copy a {
        color: #a5b4fc;
        font-weight: 700;
        text-decoration: underline;
      }
      .tx-cookie-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex: none;
      }
      .tx-cookie-btn {
        cursor: pointer;
        border-radius: 999px;
        padding: 9px 16px;
        font-size: 12.5px;
        font-weight: 700;
        border: 1px solid rgba(165, 180, 252, 0.35);
        background: rgba(255, 255, 255, 0.08);
        color: #ffffff;
        transition: all 0.18s ease;
        white-space: nowrap;
      }
      .tx-cookie-btn:hover {
        background: rgba(255, 255, 255, 0.16);
      }
      .tx-cookie-btn.primary {
        background: #6366f1;
        border-color: #6366f1;
        box-shadow: 0 8px 20px rgba(99, 102, 241, 0.35);
      }
      .tx-cookie-btn.primary:hover {
        background: #4338ca;
      }
      @media (max-width: 680px) {
        .tx-cookie-banner {
          flex-direction: column;
          align-items: stretch;
          bottom: 12px;
          left: 12px;
          right: 12px;
        }
        .tx-cookie-actions {
          justify-content: flex-end;
        }
      }
    `;
    document.head.appendChild(st);
  }

  function mostrarBannerCookiesSiFalta() {
    try {
      if (localStorage.getItem(COOKIE_KEY)) return;
    } catch (_) {
      return;
    }
    inyectarEstilosBannerCookies();
    const banner = document.createElement("aside");
    banner.className = "tx-cookie-banner";
    banner.setAttribute("role", "region");
    banner.setAttribute("aria-label", "Aviso legal de cookies y privacidad");
    banner.innerHTML = `
      <div class="tx-cookie-copy">
        <strong>🍪 Privacidad y Uso de Cookies (Ley 1581 de 2012 · SIC Colombia)</strong>
        Utilizamos cookies técnicas esenciales para mantener tu sesión segura y recordar tu tema visual. Consulta nuestros
        <a href="/legal#terminos" target="_blank" rel="noopener">Términos y Condiciones</a>,
        <a href="/legal#privacidad" target="_blank" rel="noopener">Política de Privacidad</a> y
        <a href="/legal#cookies" target="_blank" rel="noopener">Política de Cookies</a>.
      </div>
      <div class="tx-cookie-actions">
        <button type="button" class="tx-cookie-btn" id="tx-cookie-essential">Solo esenciales</button>
        <button type="button" class="tx-cookie-btn primary" id="tx-cookie-accept">Aceptar todas</button>
      </div>
    `;
    document.body.appendChild(banner);

    const guardarDecision = (modo) => {
      const stamp = {
        modo,
        version: "v1.0-2026-CO",
        fecha: new Date().toISOString(),
      };
      try {
        localStorage.setItem(COOKIE_KEY, JSON.stringify(stamp));
      } catch (_) {}
      banner.remove();
      registrarConsentimientoTrazable({
        titular_nombre: "Visitante Web",
        titular_identificador: modo,
        rol_titular: "visitante",
        formulario_origen: "banner_cookies",
        acepto_terminos: true,
        acepto_privacidad: true,
        acepto_cookies: true,
        metodo_aceptacion: `Banner de Cookies (${modo === "todas" ? "Aceptar todas" : "Solo esenciales"})`,
        datos_recolectados: ["preferencia_cookies_esenciales"],
      });
    };

    document.getElementById("tx-cookie-accept")?.addEventListener("click", () => guardarDecision("todas"));
    document.getElementById("tx-cookie-essential")?.addEventListener("click", () => guardarDecision("solo_esenciales"));
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mostrarBannerCookiesSiFalta);
  } else {
    mostrarBannerCookiesSiFalta();
  }
})();

