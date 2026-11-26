// ===== Portal del Especialista · Menú + Perfil + Personalizar Color =====
(function () {
  const $ = id => document.getElementById(id);
  const logueado = sessionStorage.getItem("turnix_trabajador_logged") === "1";
  let wpData = JSON.parse(localStorage.getItem("turnix_trabajador_data") || "null");

  if (!logueado || !wpData?.trabajador) {
    location.replace("/");
    return;
  }

  const PALETAS_WP = {
    purple: {
      nombre: "Purple",
      card: "#1e1b4b", card2: "#312e81", accent: "#6366f1", light: "#a5b4fc", soft: "rgba(99,102,241,0.18)",
      bgLight: "#f4f3ff", softLight: "#e8e6fc", surfLight: "#ffffff",
      bgDark: "#0d0f1d", softDark: "#14172b", surfDark: "#171a30",
    },
    navy_gold: {
      nombre: "Marino & Dorado",
      card: "#0d1e38", card2: "#142c52", accent: "#d4a534", light: "#e7c261", soft: "rgba(212,165,52,0.18)",
      bgLight: "#f8f4ec", softLight: "#f0e9db", surfLight: "#ffffff",
      bgDark: "#091426", softDark: "#10203a", surfDark: "#112340",
    },
    noir_gold: {
      nombre: "Grafito & Oro",
      card: "#1e2028", card2: "#2a2d38", accent: "#d6b36a", light: "#edd194", soft: "rgba(214,179,106,0.18)",
      bgLight: "#f6f4f0", softLight: "#ece8e0", surfLight: "#ffffff",
      bgDark: "#15171e", softDark: "#1e212b", surfDark: "#222530",
    },
    emerald: {
      nombre: "Esmeralda",
      card: "#0c332d", card2: "#134a42", accent: "#34d399", light: "#6ee7b7", soft: "rgba(52,211,153,0.18)",
      bgLight: "#f1f9f6", softLight: "#e3f2ec", surfLight: "#ffffff",
      bgDark: "#07201c", softDark: "#0d2e29", surfDark: "#103731",
    },
    royal: {
      nombre: "Azul Real",
      card: "#122954", card2: "#1c3d7a", accent: "#38bdf8", light: "#7dd3fc", soft: "rgba(56,189,248,0.18)",
      bgLight: "#f1f6fc", softLight: "#e3edf9", surfLight: "#ffffff",
      bgDark: "#0a1936", softDark: "#10244a", surfDark: "#142c59",
    },
    violet: {
      nombre: "Violeta",
      card: "#28194a", card2: "#3b256b", accent: "#a78bfa", light: "#c4b5fd", soft: "rgba(167,139,250,0.18)",
      bgLight: "#f6f3fc", softLight: "#ebe4f9", surfLight: "#ffffff",
      bgDark: "#170e2e", softDark: "#211440", surfDark: "#27184a",
    },
    rose: {
      nombre: "Vino & Rosa",
      card: "#3d182d", card2: "#592241", accent: "#fb7185", light: "#fda4af", soft: "rgba(251,113,133,0.18)",
      bgLight: "#fcf2f5", softLight: "#f7e3ea", surfLight: "#ffffff",
      bgDark: "#240d1a", softDark: "#331325", surfDark: "#3d172c",
    },
  };

  const prefKey = `turnix_wp_theme_${wpData.trabajador.id_especialista || wpData.trabajador.numDoc || "default"}`;
  let wpTheme = JSON.parse(localStorage.getItem(prefKey) || "null") || { paleta: "purple", modo: "claro" };
  if (!localStorage.getItem(`${prefKey}_def_purple`)) {
    wpTheme.paleta = "purple";
    localStorage.setItem(`${prefKey}_def_purple`, "1");
  }

  let _toastTimer = null;
  function showToast(msg, isErr = false) {
    const t = $("wp-toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.toggle("err", isErr);
    t.classList.remove("hidden");
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(() => t.classList.add("hidden"), 3200);
  }

  function aplicarTemaTrabajador() {
    const pal = PALETAS_WP[wpTheme.paleta] || PALETAS_WP.purple;
    const esOscuro = wpTheme.modo === "oscuro";
    const root = document.documentElement;
    root.classList.toggle("wp-dark", esOscuro);
    root.style.setProperty("--bg-page", esOscuro ? pal.bgDark : pal.bgLight);
    root.style.setProperty("--bg-soft", esOscuro ? pal.softDark : pal.softLight);
    root.style.setProperty("--surface-white", esOscuro ? pal.surfDark : pal.surfLight);
    root.style.setProperty("--card-bg", pal.card);
    root.style.setProperty("--card-bg-2", pal.card2);
    root.style.setProperty("--accent", pal.accent);
    root.style.setProperty("--accent-light", pal.light);
    root.style.setProperty("--accent-soft", pal.soft);
    localStorage.setItem(prefKey, JSON.stringify(wpTheme));

    document.querySelectorAll("#wp-mode-btns [data-wp-mode]").forEach(b => {
      b.classList.toggle("active", b.dataset.wpMode === wpTheme.modo);
    });
    document.querySelectorAll("#wp-palettes-grid [data-wp-pal]").forEach(b => {
      b.classList.toggle("active", b.dataset.wpPal === wpTheme.paleta);
    });
  }

  function renderPaletas() {
    const grid = $("wp-palettes-grid");
    if (!grid) return;
    grid.innerHTML = Object.entries(PALETAS_WP).map(([id, p]) => `
      <button type="button" class="wp-pal-card ${wpTheme.paleta === id ? "active" : ""}" data-wp-pal="${id}">
        <div class="wp-pal-swatches">
          <span style="background:${p.card}"></span>
          <span style="background:${p.accent}"></span>
        </div>
        <strong>${p.nombre}</strong>
      </button>
    `).join("");
  }

  function hoyISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  let diaSeleccionado = hoyISO();
  let filtroCitas = "dia"; // "dia" | "todas" | "completadas"
  let vistaGanancias = "resumen"; // "resumen" | "detalle"

  const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

  function cop(n) { return `$ ${Math.round(Number(n || 0)).toLocaleString("es-CO")}`; }
  function esc(s) { return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function saludoActual() {
    const h = new Date().getHours();
    return h < 12 ? "¡Buenos días!" : (h < 19 ? "¡Buenas tardes!" : "¡Buenas noches!");
  }
  function fmtHora12(hhmm) {
    const [hS, mS] = String(hhmm || "00:00").split(":");
    let h = Number(hS || 0);
    const p = h >= 12 ? "p. m." : "a. m.";
    h = h % 12 || 12;
    return `${h}:${String(mS || "00").padStart(2, "0")} ${p}`;
  }
  function fmtFechaBonita(iso) {
    const [y, m, d] = String(iso || hoyISO()).split("-").map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    return `${DIAS_CORTOS[dt.getDay()]}, ${d} ${MESES_CORTOS[(m || 1) - 1]}`;
  }
  function fmtTurnoObj(t) { return t ? `${t.h}:${String(t.m ?? 0).padStart(2, "0")} ${t.p || "AM"}` : "—"; }
  function iniciales(nombre) {
    const parts = String(nombre || "C").trim().split(/\s+/);
    return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "C";
  }
  function labelEstado(est) {
    return ({ agendada: "Agendada", progreso: "En proceso", completada: "Completada", pagada: "Pagada", cancelada: "Cancelada" })[est] || est;
  }

  function cerrarSesionTrabajador() {
    try { fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }); } catch {}
    sessionStorage.removeItem("turnix_auth_token");
    sessionStorage.removeItem("turnix_trabajador_logged");
    localStorage.removeItem("turnix_trabajador_data");
    location.replace("/");
  }

  function irATab(tab) {
    document.querySelectorAll(".wp-side-nav [data-wp-tab]").forEach(b => {
      b.classList.toggle("active", b.dataset.wpTab === tab);
    });
    ["citas", "horario", "ganancias", "perfil"].forEach(t => {
      $(`wp-tab-${t}`)?.classList.toggle("hidden", t !== tab);
    });
    $("wp-layout")?.classList.remove("menu-open");
  }

  // Notificaciones exclusivas del especialista (clic = leída y borrada; marcar todas leídas)
  const notifReadKey = `turnix_wp_notif_read_${wpData.trabajador.id_especialista || wpData.trabajador.numDoc || "default"}`;
  let notifLeidas = JSON.parse(localStorage.getItem(notifReadKey) || "[]");
  if (!Array.isArray(notifLeidas)) notifLeidas = [];

  function guardarNotifsLeidas() {
    if (notifLeidas.length > 150) notifLeidas = notifLeidas.slice(-100);
    localStorage.setItem(notifReadKey, JSON.stringify(notifLeidas));
  }

  function renderNotificacionesTrabajador() {
    const listEl = $("wp-notif-list");
    const badge = $("wp-bell-badge");
    const clearBtn = $("btn-wp-notif-clear");
    if (!listEl) return;

    const hoy = hoyISO();
    const citas = wpData.citas || [];
    const leidasSet = new Set(notifLeidas);
    const items = [];

    // Solo notificaciones del día de hoy y no leídas asignadas al especialista
    [...citas]
      .filter(c => c.fecha === hoy && (c.estado === "agendada" || c.estado === "progreso"))
      .sort((a, b) => `${a.hora}`.localeCompare(`${b.hora}`))
      .forEach(c => {
        const key = `wp-res:${c.id}`;
        if (!leidasSet.has(key)) {
          items.push({
            key,
            fecha: c.fecha,
            estado: labelEstado(c.estado),
            title: `Reserva: ${c.cliente}`,
            sub: `${c.servicio} · Hoy · ${fmtHora12(c.hora)}`,
          });
        }
      });

    if (badge) {
      badge.textContent = String(items.length);
      badge.classList.toggle("hidden", items.length === 0);
    }
    if (clearBtn) {
      clearBtn.classList.toggle("hidden", items.length === 0);
    }
    listEl.dataset.keys = JSON.stringify(items.map(i => i.key));
    listEl.innerHTML = items.length
      ? items.map(i => `
          <div class="wp-notif-item" data-wp-nkey="${esc(i.key)}" data-wp-nfecha="${esc(i.fecha)}">
            <div class="wp-notif-item-left">
              <span class="wp-notif-ico" aria-hidden="true"><i class="fa-regular fa-calendar-check"></i></span>
              <div class="wp-notif-item-info">
                <strong>${esc(i.title)}</strong>
                <small>${esc(i.sub)}</small>
              </div>
            </div>
            <span class="wp-notif-pill">${esc(i.estado)}</span>
          </div>
        `).join("")
      : `<div class="wp-notif-empty"><i class="fa-regular fa-circle-check" aria-hidden="true"></i> Estás al día. No tienes notificaciones nuevas para hoy.</div>`;
  }

  function marcarNotificacionesVisiblesLeidas() {
    let keys = [];
    try { keys = JSON.parse($("wp-notif-list")?.dataset?.keys || "[]"); } catch {}
    let huboCambio = false;
    keys.forEach(k => {
      if (k && !notifLeidas.includes(k)) {
        notifLeidas.push(k);
        huboCambio = true;
      }
    });
    if (huboCambio) {
      guardarNotifsLeidas();
      renderNotificacionesTrabajador();
    }
  }

  function abrirNotificaciones(abrir) {
    const panel = $("wp-notif-panel");
    const btn = $("btn-wp-notif");
    if (!panel) return;
    if (!abrir && !panel.classList.contains("hidden")) {
      // Al cerrar después de verlas, las ya vistas quedan marcadas como leídas
      marcarNotificacionesVisiblesLeidas();
    }
    panel.classList.toggle("hidden", !abrir);
    btn?.setAttribute("aria-expanded", abrir ? "true" : "false");
    document.body.style.overflow = abrir ? "hidden" : "";
  }

  function abrirConfirmarSalida(abrir) {
    const modal = $("wp-logout-modal");
    if (!modal) return;
    modal.classList.toggle("hidden", !abrir);
    document.body.style.overflow = abrir ? "hidden" : "";
    if (abrir) {
      $("wp-layout")?.classList.remove("menu-open");
      setTimeout(() => $("btn-wp-logout-cancel")?.focus(), 20);
    }
  }

  function renderTiraSemanal() {
    const strip = $("wp-day-strip");
    if (!strip) return;
    const citas = wpData.citas || [];
    const hoy = hoyISO();
    const base = new Date();
    const botones = [];

    for (let i = 0; i < 7; i++) {
      const dt = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      const lbl = i === 0 ? "Hoy" : DIAS_CORTOS[dt.getDay()];
      const tieneCitas = citas.some(c => c.fecha === iso && c.estado !== "cancelada");
      const activo = filtroCitas !== "todas" && diaSeleccionado === iso;
      botones.push(`
        <button type="button" class="wp-day-pill-btn ${activo ? "active" : ""}" data-wp-day="${iso}">
          <span class="d-lbl">${lbl}</span>
          <span class="d-num">${dt.getDate()}</span>
          ${tieneCitas && !activo ? `<span class="d-dot" aria-hidden="true"></span>` : ""}
        </button>
      `);
    }
    strip.innerHTML = botones.join("");

    // Contadores del día correspondiente (sin incluir días pasados)
    const citasDia = citas.filter(c => c.fecha === diaSeleccionado && c.estado !== "cancelada");
    const completadasDia = citasDia.filter(c => c.estado === "completada" || c.estado === "pagada");
    if ($("wp-kpi-hoy")) $("wp-kpi-hoy").textContent = String(citasDia.length);
    if ($("wp-kpi-servs")) $("wp-kpi-servs").textContent = String(completadasDia.length);

    $("btn-wp-ver-todas")?.classList.toggle("active", filtroCitas === "todas");
    $("btn-wp-kpi-hoy")?.classList.toggle("active", filtroCitas === "dia");
    $("btn-wp-kpi-completadas")?.classList.toggle("active", filtroCitas === "completadas");
    if ($("wp-citas-heading")) {
      const sufDia = diaSeleccionado === hoy ? "Hoy" : fmtFechaBonita(diaSeleccionado);
      $("wp-citas-heading").textContent = filtroCitas === "todas"
        ? "Todas mis próximas citas"
        : (filtroCitas === "completadas"
          ? `Completadas · ${sufDia}`
          : `Próximas citas · ${sufDia}`);
    }
  }

  function renderTarjetaCita(c) {
    return `
      <article class="wp-appt-card">
        <div class="wp-appt-top">
          <div class="wp-cli-avatar">${esc(iniciales(c.cliente))}</div>
          <div class="wp-appt-titles">
            <strong>${esc(c.cliente)}</strong>
            <span>${esc(c.servicio)}</span>
          </div>
          <span class="wp-st-pill ${esc(c.estado)}">${esc(labelEstado(c.estado))}</span>
        </div>
        <div class="wp-appt-meta">
          <div class="wp-meta-group">
            <div class="wp-meta-item">
              <div class="wp-meta-ico" aria-hidden="true">
                <i class="fa-regular fa-calendar"></i>
              </div>
              <div>
                <small>Fecha</small>
                <b>${esc(fmtFechaBonita(c.fecha))}</b>
              </div>
            </div>
            <div class="wp-meta-item">
              <div class="wp-meta-ico" aria-hidden="true">
                <i class="fa-regular fa-clock"></i>
              </div>
              <div>
                <small>Hora</small>
                <b>${esc(fmtHora12(c.hora))}</b>
              </div>
            </div>
          </div>
          ${c.comisionValor > 0 ? `<span class="wp-com-pill">+ ${cop(c.comisionValor)} (${c.comisionPct}%)</span>` : ""}
        </div>
      </article>
    `;
  }

  function renderCitas() {
    renderTiraSemanal();
    const citas = wpData.citas || [];
    const hoy = hoyISO();
    let list = [];
    if (filtroCitas === "todas") {
      // Solo citas desde hoy en adelante (no mostrar días pasados)
      list = citas
        .filter(c => c.fecha >= hoy && c.estado !== "cancelada")
        .sort((a, b) => `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`));
    } else if (filtroCitas === "completadas") {
      // Solo completadas del día correspondiente seleccionado
      list = citas
        .filter(c => c.fecha === diaSeleccionado && (c.estado === "completada" || c.estado === "pagada"))
        .sort((a, b) => a.hora.localeCompare(b.hora));
    } else {
      // Todas las citas del día correspondiente seleccionado
      list = citas
        .filter(c => c.fecha === diaSeleccionado && c.estado !== "cancelada")
        .sort((a, b) => a.hora.localeCompare(b.hora));
    }

    const cont = $("wp-citas-list");
    const emptyMsg = filtroCitas === "completadas"
      ? `No tienes citas completadas para ${diaSeleccionado === hoy ? "hoy" : fmtFechaBonita(diaSeleccionado)}.`
      : (filtroCitas === "todas"
        ? "No tienes próximas citas programadas."
        : `No tienes citas programadas para ${diaSeleccionado === hoy ? "hoy" : fmtFechaBonita(diaSeleccionado)}.`);
    cont.innerHTML = list.length
      ? list.map(renderTarjetaCita).join("")
      : `<div class="wp-empty">${emptyMsg}</div>`;
  }

  function renderHorario() {
    const tr = wpData.trabajador || {};
    const neg = wpData.negocio || {};
    const todosDias = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
    const activos = tr.diasLaborales || [];
    $("wp-days-row").innerHTML = todosDias.map(d => `<span class="wp-day-badge ${activos.includes(d) ? "on" : ""}">${d}</span>`).join("");

    const t = tr.turnos;
    const lines = [];
    if (t) {
      if (t.mananaActiva) lines.push(`<div class="wp-turno-line"><span>Turno mañana</span><strong>${fmtTurnoObj(t.mananaIni)} – ${fmtTurnoObj(t.mananaFin)}</strong></div>`);
      if (t.tardeActiva) lines.push(`<div class="wp-turno-line"><span>Turno tarde</span><strong>${fmtTurnoObj(t.tardeIni)} – ${fmtTurnoObj(t.tardeFin)}</strong></div>`);
    }
    if (!lines.length) {
      lines.push(`<div class="wp-turno-line"><span>Horario general del local</span><strong>${esc(neg.horaAbre || "08:00 AM")} – ${esc(neg.horaCierra || "08:00 PM")}</strong></div>`);
    }
    $("wp-turnos-box").innerHTML = lines.join("");

    const excs = neg.excepcionesHorario || [];
    const nolabs = neg.diasNoLaborables || [];
    $("wp-excepciones-list").innerHTML = (!excs.length && !nolabs.length)
      ? `<div class="wp-turno-line"><span>Sin excepciones programadas</span><strong>Horario normal</strong></div>`
      : [
          ...excs.map(e => {
            const trExc = e.turnos || {};
            const horasTxt = [
              trExc.mananaActiva ? `${fmtTurnoObj(trExc.mananaIni)} – ${fmtTurnoObj(trExc.mananaFin)}` : "",
              trExc.tardeActiva ? `${fmtTurnoObj(trExc.tardeIni)} – ${fmtTurnoObj(trExc.tardeFin)}` : "",
            ].filter(Boolean).join(" / ");
            const diasSem = (e.diasSemana || []).length ? `Todos los ${e.diasSemana.join(", ")}` : "";
            const fechas = (e.fechas || []).join(", ");
            const titulo = [diasSem, fechas].filter(Boolean).join(" · ") || "Fecha especial";
            const detalle = e.motivo ? ` · ${e.motivo}` : "";
            return `<div class="wp-turno-line"><span><i class="fa-regular fa-calendar-days wp-inline-ico" aria-hidden="true"></i> ${esc(titulo)}${esc(detalle)}</span><strong>${esc(horasTxt || "Horario especial")}</strong></div>`;
          }),
          ...nolabs.map(n => `<div class="wp-turno-line"><span><i class="fa-solid fa-ban wp-inline-ico" aria-hidden="true"></i> ${esc((n.fechas || []).join(", "))}</span><strong>${esc(n.motivo || "Cerrado todo el día")}</strong></div>`),
        ].join("");
  }

  function renderGanancias() {
    const per = wpData.periodo || {};
    const citas = wpData.citas || [];
    $("wp-gan-rango").textContent = `${per.frecuencia || "Quincenal"} · ${per.inicio || ""} al ${per.fin || ""}`;
    $("wp-g-com").textContent = cop(per.comisiones);
    $("wp-g-bonos").textContent = `+ ${cop(per.bonos)}`;
    $("wp-g-ded").textContent = `- ${cop(per.deducciones)}`;
    $("wp-g-neto").textContent = cop(per.neto);

    const conc = per.conceptos || [];
    $("wp-gan-conceptos").innerHTML = conc.length
      ? conc.map(x => `
          <div class="wp-navy-panel" style="padding:0.75rem 1rem;margin-bottom:0.55rem;">
            <div class="wp-gan-row">
              <span>${x.tipo === "deduccion" ? "Deducción" : "Bono"}: ${esc(x.desc || "Ajuste")} (${esc(x.fecha)})</span>
              <strong class="${x.tipo === "deduccion" ? "bad" : "ok"}">${x.tipo === "deduccion" ? "-" : "+"} ${cop(x.valor)}</strong>
            </div>
          </div>
        `).join("")
      : "";

    const servsPer = citas
      .filter(
        c => c.fecha >= (per.inicio || "") && c.fecha <= (per.fin || "9999-12-31") && (c.estado === "completada" || c.estado === "pagada") && !c.nominaCerrada
      )
      .sort((a, b) => `${b.fecha} ${b.hora}`.localeCompare(`${a.fecha} ${a.hora}`));

    if ($("wp-gan-count")) $("wp-gan-count").textContent = String(servsPer.length);
    document.querySelectorAll("#wp-gan-view-tabs [data-gan-view]").forEach(b => {
      b.classList.toggle("active", b.dataset.ganView === vistaGanancias);
    });

    if (!servsPer.length) {
      $("wp-gan-servicios").innerHTML = `<div class="wp-ledger-empty">Aún no tienes servicios completados en este período.</div>`;
      return;
    }

    if (vistaGanancias === "resumen") {
      const grupos = new Map();
      servsPer.forEach(c => {
        const key = c.servicio || "Servicio";
        const g = grupos.get(key) || { nombre: key, cantidad: 0, totalCom: 0, pct: c.comisionPct || 0 };
        g.cantidad += 1;
        g.totalCom += Number(c.comisionValor || 0);
        grupos.set(key, g);
      });
      $("wp-gan-servicios").innerHTML = [...grupos.values()]
        .sort((a, b) => b.totalCom - a.totalCom)
        .map(g => `
          <div class="wp-ledger-row">
            <div class="wp-ledger-left">
              <strong>${esc(g.nombre)}</strong>
              <small>${g.cantidad} ${g.cantidad === 1 ? "servicio realizado" : "servicios realizados"}</small>
            </div>
            <div class="wp-ledger-right">
              <strong>+ ${cop(g.totalCom)}</strong>
              <small>${g.pct ? `${g.pct}% comisión` : "Total período"}</small>
            </div>
          </div>
        `).join("");
    } else {
      $("wp-gan-servicios").innerHTML = servsPer.map(c => `
        <div class="wp-ledger-row">
          <div class="wp-ledger-left">
            <strong>${esc(c.cliente)} · ${esc(c.servicio)}</strong>
            <small>${esc(fmtFechaBonita(c.fecha))} · ${esc(fmtHora12(c.hora))}</small>
          </div>
          <div class="wp-ledger-right">
            <strong>+ ${cop(c.comisionValor || 0)}</strong>
            <small>${c.comisionPct ? `${c.comisionPct}%` : labelEstado(c.estado)}</small>
          </div>
        </div>
      `).join("");
    }
  }

  function renderPerfil() {
    const tr = wpData.trabajador || {};
    const neg = wpData.negocio || {};

    const avHtml = tr.foto ? `<img src="${esc(tr.foto)}" alt="${esc(tr.nombre)}">` : esc(iniciales(tr.nombre));
    $("wp-prof-avatar").innerHTML = avHtml;
    $("btn-wp-quitar-foto")?.classList.toggle("hidden", !tr.foto);
    $("wp-prof-name").textContent = tr.nombre || "Especialista";
    $("wp-prof-cargo").textContent = tr.especialidad || "Especialista";
    $("wp-prof-usuario").textContent = tr.usuario || "Sin asignar";
    $("wp-prof-doc").textContent = `${tr.tipoDoc || "CC"} ${tr.numDoc || "—"}`;
    $("wp-prof-biz").textContent = `${neg.nombre || "Turnix"}${neg.ciudad ? ` · ${neg.ciudad}` : ""}`;
    $("wp-prof-calif").innerHTML = `<i class="fa-solid fa-star" style="color:var(--accent-light);margin-right:0.25rem;" aria-hidden="true"></i>${Number(tr.calificacion || 0).toFixed(1)}`;

    const elActivo = document.activeElement;
    const telInp = $("wp-edit-tel");
    const corInp = $("wp-edit-correo");
    if (telInp && elActivo !== telInp) {
      telInp.value = String(tr.telefono || "").replace(/^\+57\s*/, "").replace(/\D/g, "").slice(0, 10);
    }
    if (corInp && elActivo !== corInp) {
      corInp.value = tr.correo || "";
    }
  }

  function renderPortal() {
    const tr = wpData.trabajador || {};
    const neg = wpData.negocio || {};
    const per = wpData.periodo || {};
    const citas = wpData.citas || [];
    const hoy = hoyISO();

    const avHtml = tr.foto ? `<img src="${esc(tr.foto)}" alt="${esc(tr.nombre)}">` : esc(iniciales(tr.nombre));
    $("wp-saludo").textContent = saludoActual();
    $("wp-worker-name").textContent = tr.nombre || "Especialista";
    $("wp-biz-name").textContent = neg.nombre || "Turnix";
    $("wp-worker-doc").textContent = `${tr.tipoDoc || "CC"} ${tr.numDoc || "—"}`;
    $("wp-esp-cargo").textContent = tr.especialidad || "Especialista";
    $("wp-worker-avatar").innerHTML = avHtml;

    $("wp-side-biz").textContent = neg.nombre || "Turnix";
    $("wp-side-name").textContent = tr.nombre || "Especialista";
    $("wp-side-cargo").textContent = tr.especialidad || "Especialista";
    $("wp-side-avatar").innerHTML = avHtml;

    $("wp-kpi-neto").textContent = cop(per.neto);
    $("wp-kpi-periodo").textContent = `${per.frecuencia || "Quincenal"} · ${per.inicio || ""} al ${per.fin || ""}`;
    $("wp-kpi-calif").textContent = Number(tr.calificacion || 0).toFixed(1);
    $("wp-kpi-resenas").textContent = `(${tr.totalResenas || 0})`;

    renderCitas();
    renderHorario();
    renderGanancias();
    renderPerfil();
    renderNotificacionesTrabajador();
  }

  async function refrescarEnVivo() {
    try {
      const tr = wpData?.trabajador || {};
      const { ok, status, data } = await TurnixApi.auth.panelTrabajador({
        id_establecimiento: tr.id_establecimiento || "",
        id_especialista: tr.id_especialista || "",
        nombre: tr.nombre || "",
        numDoc: tr.numDoc || "",
      });
      if (status === 404 || data?.deleted) {
        cerrarSesionTrabajador();
        return;
      }
      if (ok && data?.ok && data.trabajador) {
        wpData = data;
        localStorage.setItem("turnix_trabajador_data", JSON.stringify(wpData));
        renderPortal();
      }
    } catch {}
  }

  // Eventos de navegación y menú móvil
  document.querySelectorAll("[data-wp-tab]").forEach(btn => {
    btn.addEventListener("click", () => irATab(btn.dataset.wpTab));
  });
  $("btn-wp-menu")?.addEventListener("click", () => $("wp-layout")?.classList.toggle("menu-open"));
  $("wp-backdrop")?.addEventListener("click", () => $("wp-layout")?.classList.remove("menu-open"));

  // Eventos de citas y botones KPI del banner
  $("wp-day-strip")?.addEventListener("click", e => {
    const btn = e.target.closest("[data-wp-day]");
    if (!btn) return;
    filtroCitas = "dia";
    diaSeleccionado = btn.dataset.wpDay;
    renderCitas();
  });
  $("btn-wp-ver-todas")?.addEventListener("click", () => {
    filtroCitas = filtroCitas === "todas" ? "dia" : "todas";
    renderCitas();
  });
  $("btn-wp-kpi-hoy")?.addEventListener("click", () => {
    irATab("citas");
    filtroCitas = "dia";
    renderCitas();
    $("wp-tab-citas")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("btn-wp-kpi-completadas")?.addEventListener("click", () => {
    irATab("citas");
    filtroCitas = "completadas";
    renderCitas();
    $("wp-tab-citas")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  $("wp-gan-view-tabs")?.addEventListener("click", e => {
    const btn = e.target.closest("[data-gan-view]");
    if (!btn) return;
    vistaGanancias = btn.dataset.ganView;
    renderGanancias();
  });

  // Eventos de personalización de color
  $("wp-mode-btns")?.addEventListener("click", e => {
    const btn = e.target.closest("[data-wp-mode]");
    if (!btn) return;
    wpTheme.modo = btn.dataset.wpMode;
    aplicarTemaTrabajador();
  });
  $("wp-palettes-grid")?.addEventListener("click", e => {
    const card = e.target.closest("[data-wp-pal]");
    if (!card) return;
    wpTheme.paleta = card.dataset.wpPal;
    aplicarTemaTrabajador();
  });

  // Cambiar o quitar foto de perfil del especialista (comprime a 320x320 y guarda en Supabase)
  function comprimirFotoPerfil(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Archivo de imagen inválido."));
        img.onload = () => {
          const size = 320;
          const canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext("2d");
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function guardarFotoTrabajador(nuevaFoto) {
    const tr = wpData?.trabajador || {};
    if (!tr.id_especialista) return;
    try {
      const { ok, data } = await TurnixApi.auth.actualizarPerfilTrabajador({
        id_especialista: tr.id_especialista,
        foto: nuevaFoto,
      });
      if (ok && data?.ok) {
        wpData.trabajador.foto = nuevaFoto;
        localStorage.setItem("turnix_trabajador_data", JSON.stringify(wpData));
        renderPortal();
        showToast(nuevaFoto ? "✓ Foto de perfil actualizada" : "✓ Foto de perfil eliminada");
      } else {
        showToast(data?.error || "No se pudo actualizar la foto.", true);
      }
    } catch {
      showToast("Error de conexión al guardar la foto.", true);
    }
  }

  function abrirSelectorFoto() {
    $("wp-foto-input")?.click();
  }
  $("btn-wp-cambiar-foto")?.addEventListener("click", abrirSelectorFoto);
  $("btn-wp-cambiar-foto-txt")?.addEventListener("click", abrirSelectorFoto);
  $("wp-prof-avatar")?.addEventListener("click", abrirSelectorFoto);
  $("wp-foto-input")?.addEventListener("change", async e => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Selecciona un archivo de imagen válido (JPG, PNG o WebP).", true);
      return;
    }
    try {
      showToast("Actualizando foto de perfil...");
      const dataUrl = await comprimirFotoPerfil(file);
      await guardarFotoTrabajador(dataUrl);
    } catch (err) {
      showToast(err?.message || "No se pudo procesar la imagen.", true);
    }
  });
  $("btn-wp-quitar-foto")?.addEventListener("click", () => guardarFotoTrabajador(""));

  // Editar teléfono y correo del especialista (guarda directo en Supabase)
  $("wp-edit-tel")?.addEventListener("input", e => {
    e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
  });
  $("wp-form-perfil")?.addEventListener("submit", async e => {
    e.preventDefault();
    const tr = wpData?.trabajador || {};
    const tel = ($("wp-edit-tel")?.value || "").replace(/\D/g, "").slice(0, 10);
    const correo = ($("wp-edit-correo")?.value || "").trim().toLowerCase();
    if (tel && tel.length !== 10) {
      showToast("Ingresa un número celular válido de 10 dígitos.", true);
      $("wp-edit-tel")?.focus();
      return;
    }
    if ($("wp-chk-terminos") && !$("wp-chk-terminos").checked) {
      showToast("Debes aceptar los Términos y Condiciones de Uso.", true);
      return;
    }
    if ($("wp-chk-privacidad") && !$("wp-chk-privacidad").checked) {
      showToast("Debes autorizar el tratamiento de datos según la Política de Privacidad (Ley 1581 de 2012).", true);
      return;
    }
    const btn = $("btn-wp-save-perfil");
    if (btn) { btn.disabled = true; btn.textContent = "Guardando..."; }
    try {
      const { ok, data } = await TurnixApi.auth.actualizarPerfilTrabajador({
        id_especialista: tr.id_especialista,
        telefono: tel,
        correo,
        nombre: tr.nombre || "Especialista",
        negocio: wpData?.negocio?.nombre || "Turnix",
        aceptoTerminos: true,
        aceptoPrivacidad: true,
      });
      if (ok && data?.ok) {
        wpData.trabajador.telefono = tel ? `+57 ${tel}` : "";
        wpData.trabajador.correo = correo;
        localStorage.setItem("turnix_trabajador_data", JSON.stringify(wpData));
        showToast("✓ Teléfono y correo actualizados correctamente");
      } else {
        showToast(data?.error || "No se pudo guardar.", true);
      }
    } catch {
      showToast("Error de conexión al guardar.", true);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "Guardar cambios"; }
    }
  });

  // Campanita de notificaciones a pantalla completa (solo reservas de hoy no leídas)
  $("btn-wp-notif")?.addEventListener("click", () => abrirNotificaciones(true));
  $("btn-wp-notif-close")?.addEventListener("click", () => abrirNotificaciones(false));
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      if (!$("wp-logout-modal")?.classList.contains("hidden")) {
        abrirConfirmarSalida(false);
      } else if (!$("wp-notif-panel")?.classList.contains("hidden")) {
        abrirNotificaciones(false);
      }
    }
  });
  $("wp-notif-list")?.addEventListener("click", e => {
    const item = e.target.closest("[data-wp-nkey]");
    if (!item) return;
    const key = item.dataset.wpNkey;
    const fecha = item.dataset.wpNfecha;
    if (key && !notifLeidas.includes(key)) {
      notifLeidas.push(key);
      guardarNotifsLeidas();
    }
    renderNotificacionesTrabajador();
    abrirNotificaciones(false);
    irATab("citas");
    if (fecha) {
      filtroCitas = "dia";
      diaSeleccionado = fecha;
      renderCitas();
    }
  });
  $("btn-wp-notif-clear")?.addEventListener("click", () => {
    marcarNotificacionesVisiblesLeidas();
  });

  // Alerta de confirmación antes de cerrar sesión
  $("btn-wp-logout")?.addEventListener("click", () => abrirConfirmarSalida(true));
  $("btn-wp-logout-cancel")?.addEventListener("click", () => abrirConfirmarSalida(false));
  $("btn-wp-logout-confirm")?.addEventListener("click", cerrarSesionTrabajador);
  $("wp-logout-modal")?.addEventListener("click", e => {
    if (e.target.id === "wp-logout-modal") abrirConfirmarSalida(false);
  });

  // Activar fondo sutil solo cuando la barra de citas queda pegada arriba al hacer scroll
  function actualizarStickyCitas() {
    const sticky = $("wp-citas-sticky");
    if (!sticky) return;
    sticky.classList.toggle("is-stuck", sticky.getBoundingClientRect().top <= 1 && window.scrollY > 40);
  }
  window.addEventListener("scroll", actualizarStickyCitas, { passive: true });

  renderPaletas();
  aplicarTemaTrabajador();
  renderPortal();
  actualizarStickyCitas();
  setInterval(refrescarEnVivo, 10000);
})();
