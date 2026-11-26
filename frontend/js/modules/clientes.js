// ===== Clientes (Directorio + WhatsApp Directo + Recordatorio cada 15 días) =====
const CICLO_RECORDATORIO_DIAS = 15;

const ICO_WA_ORIGINAL = `<svg class="cli-wa-svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.82 14.01c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.83-.11-.42-.13-.97-.31-1.66-.61-2.92-1.26-4.83-4.21-4.98-4.4-.15-.2-1.19-1.58-1.19-3.02 0-1.44.75-2.14 1.02-2.44.27-.29.59-.37.79-.37.2 0 .4.01.57.01.18 0 .43-.07.67.51.24.59.83 2.03.9 2.18.07.15.12.32.02.52-.1.2-.15.32-.29.49-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.76 1.25 1.63 2.02 1.12.99 2.06 1.3 2.35 1.45.29.15.46.12.63-.07.17-.2.73-.85.93-1.15.2-.29.39-.24.66-.15.27.1 1.71.81 2 .95.29.15.49.22.56.34.07.12.07.71-.17 1.39z"/></svg>`;

function inicialesCliente(nombre) {
  const parts = String(nombre || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "CL";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function diasEntreFechasISO(desdeIso, hastaIso = hoyISO()) {
  if (!desdeIso || !/^\d{4}-\d{2}-\d{2}$/.test(desdeIso)) return 0;
  const [y1, m1, d1] = desdeIso.split("-").map(Number);
  const [y2, m2, d2] = hastaIso.split("-").map(Number);
  const ms = new Date(y2, m2 - 1, d2) - new Date(y1, m1 - 1, d1);
  return Math.max(0, Math.round(ms / 86400000));
}

function estadoRecordatorioCliente(c) {
  const baseFecha = c.ultima || hoyISO();
  const diasDesdeVisita = diasEntreFechasISO(baseFecha);
  const diasDesdeRecordatorio = c.ultimoRecordatorio ? diasEntreFechasISO(c.ultimoRecordatorio) : 999;
  
  // Toca recordatorio cuando se cumplen los 15 días desde la última visita (o desde el último recordatorio de 15 días)
  const tocaRecordatorio = diasDesdeVisita >= CICLO_RECORDATORIO_DIAS && diasDesdeRecordatorio >= CICLO_RECORDATORIO_DIAS;
  
  // Solo se considera enviado hoy si el cliente ya había cumplido sus 15 días
  const enviadoHoy = c.ultimoRecordatorio === hoyISO() && diasDesdeVisita >= CICLO_RECORDATORIO_DIAS;
  
  // Días que faltan para cumplir el ciclo de 15 días
  const faltanDias = diasDesdeVisita >= CICLO_RECORDATORIO_DIAS
    ? Math.max(1, CICLO_RECORDATORIO_DIAS - (diasDesdeRecordatorio % CICLO_RECORDATORIO_DIAS))
    : Math.max(1, CICLO_RECORDATORIO_DIAS - diasDesdeVisita);

  return {
    diasDesdeVisita,
    enviadoHoy,
    tocaRecordatorio,
    faltanDias,
  };
}

function limpiarNumeroWaColombia(rawTel) {
  const dig = String(rawTel || "").replace(/\D/g, "");
  if (!dig) return "";
  if (dig.startsWith("57") && dig.length >= 12) return dig.slice(0, 12);
  return `57${dig.slice(-10)}`;
}

function construirUrlWaCliente(c) {
  const numWa = limpiarNumeroWaColombia(c.telefono);
  if (!numWa) return "";
  const negocio = user?.nombre || "nuestro estudio";
  const slug = negocio.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "mi-estudio";
  const urlReserva = `${location.origin}/reservar/${slug}`;

  const tel10 = String(c.telefono || "").replace(/\D/g, "").slice(-10);
  const ultimaCita = [...(store.citas || [])].reverse().find(x =>
    String(x.telefono || "").replace(/\D/g, "").slice(-10) === tel10 &&
    (x.estado === "completada" || x.estado === "pagada")
  );
  const servUlt = ultimaCita?.servicio || "servicio";

  const texto =
    `👋 ¡Hola *${c.nombre || ""}*! Han pasado *15 días* desde tu último *${servUlt}* en *${negocio}*.\n\n` +
    `¿Deseas agendar tu próxima cita?\n` +
    `Responde *1* y te muestro los horarios disponibles aquí mismo por WhatsApp.\n\n` +
    `_(También puedes reservar en línea: ${urlReserva})_`;

  return `https://wa.me/${numWa}?text=${encodeURIComponent(texto)}`;
}

function enviarWhatsAppCliente(idx) {
  const c = store.clientes[idx];
  if (!c) return;
  const url = construirUrlWaCliente(c);
  if (!url) {
    return toast("Este cliente no tiene un número de WhatsApp válido");
  }
  const est = estadoRecordatorioCliente(c);
  // Solo registrar fecha de recordatorio si correspondía al ciclo de 15 días
  if (est.tocaRecordatorio || est.diasDesdeVisita >= CICLO_RECORDATORIO_DIAS) {
    c.ultimoRecordatorio = hoyISO();
    guardarStore();
  }
  renderClientes();
  window.open(url, "_blank", "noopener");
  toast(`Abriendo WhatsApp de ${c.nombre} (recordatorio de cada 15 días)`);
}

function marcarNotificacionLeida(key) {
  if (!key) return;
  store.notificacionesLeidas ||= [];
  if (key.startsWith("sys:")) {
    const sysId = key.slice(4);
    store.notificacionesSistema = (store.notificacionesSistema || []).filter(n => String(n.id) !== sysId);
  } else if (!store.notificacionesLeidas.includes(key)) {
    store.notificacionesLeidas.push(key);
    if (store.notificacionesLeidas.length > 200) {
      store.notificacionesLeidas = store.notificacionesLeidas.slice(-150);
    }
  }
  guardarStore();
  renderPanelNotificaciones();
}

function renderPanelNotificaciones() {
  const listEl = $("notif-list");
  const notifDot = $("notif-dot");
  const clearBtn = $("btn-limpiar-notifs");
  const countPill = $("notif-count-pill");
  if (!listEl) return;

  store.notificacionesLeidas ||= [];
  const leidasSet = new Set(store.notificacionesLeidas);
  const hoy = hoyISO();
  const items = [];
  const keysVisibles = [];

  const pushCard = ({ key, cls = "", ico = "🔔", badge = "", badgeCls = "", time = "", title = "", desc = "", extraAttrs = "", extraHtml = "", prepend = false }) => {
    if (leidasSet.has(key)) return;
    keysVisibles.push(key);
    const html = `
      <div class="notif-item ${cls}" data-notif-key="${escapeHtml(key)}" ${extraAttrs}>
        <div class="notif-ico" aria-hidden="true">${ico}</div>
        <div class="notif-body">
          <div class="notif-item-top">
            <span class="notif-item-badge ${badgeCls}">${escapeHtml(badge)}</span>
            ${time ? `<small>${escapeHtml(time)}</small>` : ""}
          </div>
          ${title ? `<strong>${escapeHtml(title)}</strong>` : ""}
          ${desc ? `<p>${escapeHtml(desc)}</p>` : ""}
          ${extraHtml}
        </div>
        <span class="notif-unread-dot" title="Sin leer"></span>
      </div>
    `;
    if (prepend) items.unshift(html);
    else items.push(html);
  };

  // 1. Clientes que cumplieron 15 días para recordatorio por WhatsApp
  const pendientes15d = (store.clientes || [])
    .map((c, idx) => ({ c, idx, est: estadoRecordatorioCliente(c) }))
    .filter(x => x.est.tocaRecordatorio);

  pendientes15d.forEach(({ c, idx, est }) => {
    pushCard({
      key: `15d:${c.telefono || c.nombre}:${c.ultima || ""}`,
      cls: "notif-item-wa",
      ico: "💬",
      badge: `Clientes · ${est.diasDesdeVisita} días`,
      badgeCls: "wa",
      time: c.ultima || "",
      title: c.nombre,
      desc: `Ya pasaron ${est.diasDesdeVisita} días desde su última visita. Envíale su recordatorio de 15 días.`,
      extraHtml: `
        <button type="button" class="cli-wa-banner-btn notif-wa-btn" data-notif-wa="${idx}">
          ${ICO_WA_ORIGINAL}
          <span>Enviar WhatsApp a ${escapeHtml(c.nombre)}</span>
        </button>
      `,
    });
  });

  // 2. Suscripción (vencida o por vencer)
  if (typeof diasRestantesSuscripcion === "function") {
    const diasSus = diasRestantesSuscripcion();
    const vencida = typeof pruebaGratuitaVencida === "function" && pruebaGratuitaVencida();
    const enPrueba = store.suscripcion?.estado === "prueba";
    if (vencida || (enPrueba && diasSus <= 3) || (!enPrueba && diasSus <= 5)) {
      pushCard({
        key: `sus:${store.suscripcion?.fechaFin || hoy}:${vencida ? "v" : diasSus}`,
        cls: vencida ? "notif-item-warn" : "",
        ico: "👑",
        badge: "Suscripción",
        badgeCls: vencida ? "danger" : "gold",
        time: vencida ? "Vencida" : `${diasSus} ${diasSus === 1 ? "día" : "días"}`,
        title: vencida ? "Tu suscripción ha vencido" : "Tu plan está por vencer",
        desc: vencida
          ? "Paga tu Plan Premium por Nequi para reactivar todo el sistema."
          : `Te quedan ${diasSus} ${diasSus === 1 ? "día" : "días"} disponibles.`,
        extraAttrs: `data-notif-view="suscripcion"`,
      });
    }
  }

  // 3. Agenda: solo citas DEL DÍA DE HOY (agendadas, en atención o pendientes de cobro)
  const citasHoy = (store.citas || []).filter(c => c.fecha === hoy && c.estado === "agendada");
  const citasProgreso = (store.citas || []).filter(c => c.fecha === hoy && c.estado === "progreso");
  const citasPorCobrar = (store.citas || []).filter(c => c.fecha === hoy && c.estado === "completada");

  citasProgreso.forEach(ct => {
    pushCard({
      key: `prog:${ct.id}`,
      ico: "✂️",
      badge: "En atención",
      badgeCls: "gold",
      time: fmtHora12(ct.hora),
      title: ct.cliente,
      desc: `${ct.servicio} con ${ct.especialista}`,
      extraAttrs: `data-notif-view="agenda"`,
    });
  });

  citasPorCobrar.forEach(ct => {
    pushCard({
      key: `cob:${ct.id}`,
      ico: "💵",
      badge: "Pendiente de cobro",
      time: money(ct.precio),
      title: ct.cliente,
      desc: `${ct.servicio} completado · Falta registrar el cobro.`,
      extraAttrs: `data-notif-view="agenda"`,
    });
  });

  citasHoy.forEach(ct => {
    pushCard({
      key: `hoy:${ct.id}`,
      ico: "📅",
      badge: "Agenda hoy",
      badgeCls: "gold",
      time: fmtHora12(ct.hora),
      title: ct.cliente,
      desc: `${ct.servicio} con ${ct.especialista}`,
      extraAttrs: `data-notif-view="agenda"`,
    });
  });

  // 4. Productos con stock bajo o agotados
  (store.productos || []).forEach((p, idx) => {
    const stock = Number(p.stock ?? 0);
    if (stock > 3) return;
    const agotado = stock <= 0;
    pushCard({
      key: `stk:${p.id || p.nombre}:${stock}`,
      cls: "notif-item-warn",
      ico: "📦",
      badge: agotado ? "Producto agotado" : "Stock bajo",
      badgeCls: "danger",
      time: `Stock: ${stock}`,
      title: p.nombre,
      desc: `${agotado ? "Sin unidades disponibles." : `Solo quedan ${stock} unidad(es).`} Haz clic para actualizar este producto.`,
      extraAttrs: `data-notif-prod-idx="${idx}"`,
    });
  });

  // 5. Finanzas: aviso 10 minutos antes del cierre + caja abierta
  const movsHoy = (store.movimientos || []).filter(m => m.fecha === hoy);
  const cierreHoy = (store.cierres || []).some(c => c.fecha === hoy && !c.revertido);
  const infoCierre = typeof obtenerHoraCierreNegocioHoy === "function" ? obtenerHoraCierreNegocioHoy() : { laborable: false };
  const ahoraMinNotif = new Date().getHours() * 60 + new Date().getMinutes();
  const enVentanaCierre = !cierreHoy && infoCierre.laborable && ahoraMinNotif >= infoCierre.avisoMin;

  if (enVentanaCierre) {
    const faltanMin = Math.max(0, infoCierre.finMin - ahoraMinNotif);
    pushCard({
      key: `cierre-urg:${hoy}`,
      cls: "notif-item-warn",
      ico: "🔔",
      badge: faltanMin > 0 ? `Cierre · Faltan ${faltanMin} min` : "Hora de cierre",
      badgeCls: "danger",
      time: infoCierre.horaCierreTxt,
      title: "¡Realiza el cierre de caja diario!",
      desc: `El negocio cierra a las ${infoCierre.horaCierreTxt}. Debes cerrar la caja antes de cerrar sesión.`,
      extraAttrs: `data-notif-fin-cierre="1"`,
      prepend: true,
    });
  } else if (movsHoy.length > 0 && !cierreHoy) {
    pushCard({
      key: `cierre-pend:${hoy}:${movsHoy.length}`,
      ico: "💰",
      badge: "Finanzas · Caja abierta",
      badgeCls: "gold",
      time: `${movsHoy.length} mov.`,
      title: "Cierre de caja pendiente hoy",
      desc: `Tienes ${movsHoy.length} movimiento(s) registrados hoy sin cierre de caja.`,
      extraAttrs: `data-notif-fin-cierre="1"`,
    });
  }

  // 6. Actividad reciente del sistema: solo notificaciones DEL DÍA DE HOY y NO LEÍDAS
  const historialHoy = (store.notificacionesSistema || []).filter(n => n && n.fecha === hoy && !n.leida);
  if (Array.isArray(store.notificacionesSistema) && historialHoy.length !== store.notificacionesSistema.length) {
    store.notificacionesSistema = historialHoy;
  }
  historialHoy.slice(0, 12).forEach(n => {
    pushCard({
      key: `sys:${n.id}`,
      cls: n.tipo === "danger" ? "notif-item-warn" : "notif-item-sys",
      ico: n.tipo === "danger" ? "🗑️" : "✓",
      badge: n.titulo || "Sistema",
      badgeCls: n.tipo === "danger" ? "danger" : "sys",
      time: n.hora || "",
      desc: n.msg || "",
      extraAttrs: n.vista ? `data-notif-view="${escapeHtml(n.vista)}"` : "",
    });
  });

  const totalVisibles = items.length;
  if (notifDot) {
    notifDot.hidden = totalVisibles === 0;
  }
  if (countPill) {
    countPill.textContent = String(totalVisibles);
    countPill.classList.toggle("hidden", totalVisibles === 0);
  }
  if (clearBtn) {
    clearBtn.classList.toggle("hidden", totalVisibles === 0);
  }

  listEl.dataset.visibleKeys = JSON.stringify(keysVisibles);

  if (!totalVisibles) {
    listEl.innerHTML = `
      <div class="notif-empty">
        <div class="notif-empty-ico" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="20 6 9 17 4 12"/></svg>
        </div>
        <p>Estás al día</p>
        <small>No tienes notificaciones pendientes. Aquí verás alertas de citas, cobros, stock, caja y recordatorios.</small>
      </div>
    `;
  } else {
    listEl.innerHTML = items.join("");
  }
}

let ultimoAviso15dFecha = "";
function verificarYNotificarClientes15Dias() {
  renderPanelNotificaciones();
  const hoy = hoyISO();
  if (ultimoAviso15dFecha === hoy) return;

  const pendientes15d = (store.clientes || [])
    .map((c, idx) => ({ c, idx, est: estadoRecordatorioCliente(c) }))
    .filter(x => x.est.tocaRecordatorio);

  if (pendientes15d.length > 0) {
    ultimoAviso15dFecha = hoy;
    const nombres = pendientes15d.slice(0, 2).map(x => x.c.nombre).join(", ");
    const extra = pendientes15d.length > 2 ? ` y ${pendientes15d.length - 2} más` : "";
    toast(
      `${nombres}${extra} cumplió 15 días desde su última visita. Haz clic en la campana o en Clientes para enviarle su recordatorio por WhatsApp.`,
      "ok",
      "🔔 Recordatorio de 15 días"
    );
  }
}

function renderClientes() {
  const q = ($("cl-buscar")?.value || "").trim().toLowerCase();

  // Detectar clientes que cumplieron el ciclo de 15 días para recordatorio
  const pendientes15d = store.clientes
    .map((c, idx) => ({ c, idx, est: estadoRecordatorioCliente(c) }))
    .filter(x => x.est.tocaRecordatorio);

  const barRem = $("cl-recordatorios-bar");
  if (barRem) {
    if (pendientes15d.length > 0) {
      const primero = pendientes15d[0];
      barRem.classList.remove("hidden");
      barRem.innerHTML = `
        <div class="cli-rem-banner-left">
          <span class="cli-rem-ico">${ICO_WA_ORIGINAL}</span>
          <div>
            <strong>Recordatorio automático cada 15 días (${pendientes15d.length} ${pendientes15d.length === 1 ? "cliente pendiente" : "clientes pendientes"})</strong>
            <span>${escapeHtml(primero.c.nombre)} cumplió ${primero.est.diasDesdeVisita} días desde su última visita (${escapeHtml(primero.c.ultima || "—")}).</span>
          </div>
        </div>
        <button type="button" class="cli-wa-banner-btn" data-cl-wa="${primero.idx}">
          ${ICO_WA_ORIGINAL}
          <span>Enviar recordatorio a ${escapeHtml(primero.c.nombre)}</span>
        </button>
      `;
    } else {
      barRem.classList.add("hidden");
      barRem.innerHTML = "";
    }
  }

  renderPanelNotificaciones();

  const filtrados = store.clientes
    .map((c, idx) => ({ c, idx }))
    .filter(({ c }) => {
      if (!q) return true;
      return (c.nombre || "").toLowerCase().includes(q)
        || (c.telefono || "").toLowerCase().includes(q)
        || (c.correo || "").toLowerCase().includes(q);
    });

  $("tabla-clientes").innerHTML = filtrados.length
    ? filtrados.map(({ c, idx }) => {
        const est = estadoRecordatorioCliente(c);
        const badgeRem = est.tocaRecordatorio
          ? `<span class="cli-rem-tag due" title="Ya pasaron 15 o más días desde su última visita">🔔 Toca recordatorio (cada 15 días)</span>`
          : est.enviadoHoy
            ? `<span class="cli-rem-tag sent">✓ Recordatorio de 15 días enviado hoy</span>`
            : `<span class="cli-rem-tag next">Recordatorio en ${est.faltanDias} ${est.faltanDias === 1 ? "día" : "días"} (cada 15 días)</span>`;

        return `
        <tr>
          <td>
            <div class="eq-member-cell">
              <div class="eq-member-avatar">${escapeHtml(inicialesCliente(c.nombre))}</div>
              <span class="eq-member-name">${escapeHtml(c.nombre)}</span>
            </div>
          </td>
          <td>
            ${c.telefono && c.telefono !== "-"
              ? `<button type="button" class="cli-wa-pill" data-cl-wa="${idx}" title="Haz clic para abrir el WhatsApp de ${escapeHtml(c.nombre)} y enviar recordatorio">
                  ${ICO_WA_ORIGINAL}
                  <span>${escapeHtml(c.telefono)}</span>
                </button>`
              : `<span class="muted">-</span>`
            }
          </td>
          <td>${escapeHtml(c.correo || "-")}</td>
          <td class="center">
            <div class="cli-ultima-col">
              <strong>${escapeHtml(c.ultima || "-")}</strong>
              ${badgeRem}
            </div>
          </td>
          <td class="center">
            <div class="eq-actions">
              <button type="button" class="eq-act-btn wa" data-cl-wa="${idx}" title="Enviar recordatorio por WhatsApp a ${escapeHtml(c.nombre)}" aria-label="WhatsApp">
                ${ICO_WA_ORIGINAL}
              </button>
              <button type="button" class="eq-act-btn edit" data-cl-edit="${idx}" title="Editar cliente" aria-label="Editar">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
              </button>
              <button type="button" class="eq-act-btn del" data-cl-del="${idx}" title="Eliminar cliente" aria-label="Eliminar">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
              </button>
            </div>
          </td>
        </tr>`;
      }).join("")
    : `<tr><td colspan="5" class="muted" style="text-align:center;padding:2rem">No se encontraron clientes con ese criterio.</td></tr>`;
}

function abrirModalCliente(idx = null) {
  if (idx === null || !store.clientes[idx]) {
    $("cl-edit-idx").value = "";
    $("cl-modal-title").textContent = "Registrar cliente";
    $("btn-guardar-cli").textContent = "Guardar";
    $("cl-nombre").value = "";
    $("cl-tel").value = "";
    $("cl-correo").value = "";
    if ($("cl-chk-terminos")) $("cl-chk-terminos").checked = false;
    if ($("cl-chk-privacidad")) $("cl-chk-privacidad").checked = false;
  } else {
    const c = store.clientes[idx];
    $("cl-edit-idx").value = String(idx);
    $("cl-modal-title").textContent = "Editar cliente";
    $("btn-guardar-cli").textContent = "Guardar";
    $("cl-nombre").value = c.nombre || "";
    $("cl-tel").value = String(c.telefono || "").replace(/^\+57\s*/, "").replace(/\D/g, "").slice(0, 10);
    $("cl-correo").value = c.correo && c.correo !== "-" ? c.correo : "";
    if ($("cl-chk-terminos")) $("cl-chk-terminos").checked = true;
    if ($("cl-chk-privacidad")) $("cl-chk-privacidad").checked = true;
  }
  $("modal-cliente").classList.remove("hidden");
  setTimeout(() => $("cl-nombre").focus(), 40);
}


TurnixInits.push(() => {
$("cl-buscar").addEventListener("input", renderClientes);
$("cl-tel").addEventListener("input", e => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
});

$("cl-recordatorios-bar")?.addEventListener("click", e => {
  const waBtn = e.target.closest("[data-cl-wa]");
  if (waBtn) enviarWhatsAppCliente(Number(waBtn.dataset.clWa));
});

$("notif-list")?.addEventListener("click", e => {
  const card = e.target.closest("[data-notif-key]");
  const notifKey = card?.dataset?.notifKey || "";

  const waBtn = e.target.closest("[data-notif-wa]");
  if (waBtn) {
    if (notifKey) marcarNotificacionLeida(notifKey);
    $("notif-panel")?.classList.add("hidden");
    enviarWhatsAppCliente(Number(waBtn.dataset.notifWa));
    return;
  }
  const prodCard = e.target.closest("[data-notif-prod-idx]");
  if (prodCard) {
    const idx = Number(prodCard.dataset.notifProdIdx);
    if (notifKey) marcarNotificacionLeida(notifKey);
    $("notif-panel")?.classList.add("hidden");
    irAVista("productos");
    if (typeof abrirFormProducto === "function" && store.productos[idx]) {
      abrirFormProducto(idx);
      setTimeout(() => {
        $("pr-stock")?.focus();
        $("pr-stock")?.select?.();
      }, 60);
    }
    return;
  }
  const cierreCard = e.target.closest("[data-notif-fin-cierre]");
  if (cierreCard) {
    if (notifKey) marcarNotificacionLeida(notifKey);
    $("notif-panel")?.classList.add("hidden");
    irAVista("finanzas");
    if (typeof abrirSubFinanzas === "function") abrirSubFinanzas("cierre");
    return;
  }
  const viewCard = e.target.closest("[data-notif-view]");
  if (viewCard) {
    if (notifKey) marcarNotificacionLeida(notifKey);
    $("notif-panel")?.classList.add("hidden");
    const vista = viewCard.dataset.notifView;
    if (vista) irAVista(vista);
    return;
  }
  if (notifKey) {
    marcarNotificacionLeida(notifKey);
  }
});

$("btn-limpiar-notifs")?.addEventListener("click", () => {
  const listEl = $("notif-list");
  let keys = [];
  try { keys = JSON.parse(listEl?.dataset?.visibleKeys || "[]"); } catch {}
  store.notificacionesLeidas ||= [];
  keys.forEach(k => {
    if (k && !k.startsWith("sys:") && !store.notificacionesLeidas.includes(k)) {
      store.notificacionesLeidas.push(k);
    }
  });
  if (store.notificacionesLeidas.length > 200) {
    store.notificacionesLeidas = store.notificacionesLeidas.slice(-150);
  }
  store.notificacionesSistema = [];
  guardarStore();
  renderPanelNotificaciones();
});

$("close-notif-panel")?.addEventListener("click", () => {
  $("notif-panel")?.classList.add("hidden");
});

document.addEventListener("click", e => {
  const wrap = $("notif-wrap");
  const panel = $("notif-panel");
  if (wrap && panel && !panel.classList.contains("hidden") && !wrap.contains(e.target)) {
    panel.classList.add("hidden");
  }
});

// Verificar automáticamente al iniciar y cada minuto si algún cliente cumplió los 15 días
setTimeout(verificarYNotificarClientes15Dias, 600);
setInterval(verificarYNotificarClientes15Dias, 60000);
window.addEventListener("focus", verificarYNotificarClientes15Dias);

$("tabla-clientes").addEventListener("click", e => {
  const waBtn = e.target.closest("[data-cl-wa]");
  if (waBtn) {
    enviarWhatsAppCliente(Number(waBtn.dataset.clWa));
    return;
  }
  const editBtn = e.target.closest("[data-cl-edit]");
  if (editBtn) {
    abrirModalCliente(Number(editBtn.dataset.clEdit));
    return;
  }
  const delBtn = e.target.closest("[data-cl-del]");
  if (delBtn) {
    const idx = Number(delBtn.dataset.clDel);
    if (!store.clientes[idx]) return;
    store.clientes.splice(idx, 1);
    guardarStore();
    renderTodo();
    toast("Cliente eliminado");
  }
});

$("btn-nuevo-cli").addEventListener("click", () => abrirModalCliente(null));
$("form-cliente").addEventListener("submit", e => {
  e.preventDefault();
  const nombre = $("cl-nombre").value.trim();
  const telDigits = $("cl-tel").value.trim();
  const correo = $("cl-correo").value.trim();

  if (!nombre) {
    $("cl-nombre").focus();
    return toast("Ingresa el nombre completo del cliente");
  }
  if (!telDigits) {
    $("cl-tel").focus();
    return toast("Ingresa el número de WhatsApp (+57)");
  }
  if ($("cl-chk-terminos") && !$("cl-chk-terminos").checked) {
    return toast("Marca la casilla de aceptación de Términos y Condiciones", "warn");
  }
  if ($("cl-chk-privacidad") && !$("cl-chk-privacidad").checked) {
    return toast("Marca la autorización de Política de Privacidad (Ley 1581 de 2012)", "warn");
  }

  const ahoraIso = new Date().toISOString();
  const datosCliente = {
    nombre,
    telefono: `+57 ${telDigits}`,
    correo: correo || "-",
    consentimientoLegal: {
      aceptoTerminos: true,
      aceptoPrivacidad: true,
      fechaHora: ahoraIso,
      version: "v1.0-2026-CO",
    },
  };

  if (window.TurnixLegal?.registrarConsentimiento) {
    window.TurnixLegal.registrarConsentimiento({
      titular_nombre: nombre,
      titular_identificador: `+57 ${telDigits}`,
      rol_titular: "cliente",
      formulario_origen: "registro_cliente",
      acepto_terminos: true,
      acepto_privacidad: true,
      id_establecimiento: user?.id_establecimiento || "",
      negocio_nombre: user?.nombre || "Turnix",
      metodo_aceptacion: "Doble casilla independiente de verificación expresa (Opt-in) en Directorio de Clientes",
      datos_recolectados: ["nombre", "telefono_whatsapp", "correo_opcional"],
    });
  }

  const editIdxRaw = $("cl-edit-idx").value;
  if (editIdxRaw !== "" && store.clientes[Number(editIdxRaw)]) {
    const idx = Number(editIdxRaw);
    store.clientes[idx] = { ...store.clientes[idx], ...datosCliente };
    toast("Cliente actualizado");
  } else {
    store.clientes.push({ ...datosCliente, ultima: hoyISO() });
    toast("Cliente registrado");
  }

  e.target.reset();
  $("modal-cliente").classList.add("hidden");
  guardarStore();
  renderTodo();
});
});