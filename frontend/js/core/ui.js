// ===== Toast (Mensajes en la esquina superior derecha) y Alertas de Confirmación =====
function detectarMetaToast(msg, tipoForzado, tituloCustom) {
  const m = String(msg || "").toLowerCase();

  if (tipoForzado === "danger" || /(eliminad|cancelad|revertid|quitad)/.test(m)) {
    const tit = /revertid/.test(m)
      ? "Acción revertida"
      : /cancelad/.test(m)
        ? "Cita cancelada"
        : "Registro eliminado";
    return { tipo: "danger", titulo: tituloCustom || tit };
  }

  if (tipoForzado === "warn" || /(escribe|ingresa|selecciona|completa|faltan|debe |no coinciden|no se pudo|vencid|terminó|terminado|inválid|ya existe|ya está|ya fue|límite|máximo|al menos)/.test(m)) {
    const tit = /(vencid|terminó|terminado)/.test(m)
      ? "Suscripción vencida"
      : /(no se pudo)/.test(m)
        ? "Aviso del sistema"
        : "Atención · Revisa los datos";
    return { tipo: "warn", titulo: tituloCustom || tit };
  }

  if (/copiad/.test(m)) {
    return { tipo: "ok", titulo: tituloCustom || "Copiado al portapapeles" };
  }
  if (/soporte/.test(m)) {
    return { tipo: "ok", titulo: tituloCustom || "Soporte Turnix" };
  }
  if (/(recordatorio|15 días|whatsapp)/.test(m)) {
    return { tipo: "ok", titulo: tituloCustom || "Recordatorio de WhatsApp" };
  }
  if (/(notificaci|tienes .* cita|no tienes notificaciones)/.test(m)) {
    return { tipo: "ok", titulo: tituloCustom || "Notificaciones" };
  }
  if (/vista de calendario/.test(m)) {
    return { tipo: "ok", titulo: tituloCustom || "Calendario actualizado" };
  }
  if (/(marcada como|cambiada a|estado)/.test(m)) {
    return { tipo: "ok", titulo: tituloCustom || "Estado actualizado" };
  }
  if (/(activad)/.test(m)) {
    return { tipo: "ok", titulo: tituloCustom || "Plan activado" };
  }
  if (/(guardad|registrad|cread|actualizad|agregad|aplicad|cerrad)/.test(m)) {
    return { tipo: "ok", titulo: tituloCustom || "Guardado correctamente" };
  }

  return { tipo: "ok", titulo: tituloCustom || "Aviso del sistema" };
}

function registrarNotificacionSistema(titulo, msg, tipo = "ok", vista = "") {
  if (!store || typeof store !== "object") return;
  store.notificacionesSistema ||= [];
  const ahora = new Date();
  const hora = `${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;
  const ultimo = store.notificacionesSistema[0];
  if (ultimo && ultimo.titulo === titulo && ultimo.msg === msg && ultimo.fecha === hoyISO()) return;

  store.notificacionesSistema.unshift({
    id: `nt-${Date.now()}`,
    titulo,
    msg,
    tipo,
    vista,
    fecha: hoyISO(),
    hora: fmtHora12(hora),
    leida: false,
  });
  if (store.notificacionesSistema.length > 25) {
    store.notificacionesSistema.length = 25;
  }
  guardarStore();
  if (typeof renderPanelNotificaciones === "function") renderPanelNotificaciones();
}

function toast(msg, tipoForzado, tituloCustom) {
  const el = $("toast");
  if (!el) return;
  const { tipo, titulo } = detectarMetaToast(msg, tipoForzado, tituloCustom);
  const icoExclamacion = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><line x1="12" y1="8" x2="12" y2="12.5"/><circle cx="12" cy="16" r="0.6" fill="currentColor"/></svg>`;
  const icoCheck = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><polyline points="8.5 12.5 11 15 15.5 9.5"/></svg>`;

  el.className = `toast tx-${tipo}`;
  el.innerHTML = `
    <div class="tx-toast-ico">${tipo === "ok" ? icoCheck : icoExclamacion}</div>
    <div class="tx-toast-body">
      <strong>${escapeHtml(titulo)}</strong>
      <span>${escapeHtml(msg)}</span>
    </div>
    <button type="button" class="tx-toast-close" aria-label="Cerrar">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>
  `;
  el.querySelector(".tx-toast-close")?.addEventListener("click", () => el.classList.add("hidden"));
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 3500);

  // Guardar eventos relevantes de todo el sistema en el Centro de Notificaciones
  const ignorar = /(Copiado al portapapeles|Notificaciones|Calendario actualizado|Soporte Turnix|Recordatorio de 15 días|Recordatorio de WhatsApp)/.test(titulo);
  if ((tipo === "ok" || tipo === "danger") && !ignorar) {
    const vistaActiva = document.querySelector(".view.active")?.id?.replace("view-", "") || "";
    registrarNotificacionSistema(titulo, msg, tipo, vistaActiva);
  }
}

function confirmarTurnix({ titulo = "¿Confirmar acción?", mensaje = "Esta acción no se puede deshacer.", textoOk = "Sí, eliminar", icono = "trash" } = {}) {
  return new Promise(resolve => {
    let modal = $("turnix-confirm-modal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "turnix-confirm-modal";
      modal.className = "tx-confirm-bg hidden";
      document.body.appendChild(modal);
    }
    const iconos = {
      trash: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>`,
      logout: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
      lock: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
    };
    modal.innerHTML = `
      <div class="tx-confirm-box" role="alertdialog" aria-modal="true">
        <div class="tx-confirm-ico">
          ${iconos[icono] || iconos.trash}
        </div>
        <h3>${escapeHtml(titulo)}</h3>
        <p>${escapeHtml(mensaje)}</p>
        <div class="tx-confirm-actions">
          <button type="button" class="tx-confirm-cancel" id="tx-cf-cancel">Cancelar</button>
          <button type="button" class="tx-confirm-ok" id="tx-cf-ok">${escapeHtml(textoOk)}</button>
        </div>
      </div>
    `;
    modal.classList.remove("hidden");
    const cerrar = res => {
      modal.classList.add("hidden");
      resolve(res);
    };
    modal.querySelector("#tx-cf-cancel").addEventListener("click", () => cerrar(false));
    modal.querySelector("#tx-cf-ok").addEventListener("click", () => cerrar(true));
    modal.addEventListener("click", e => {
      if (e.target === modal) cerrar(false);
    }, { once: true });
  });
}

// Interceptar acciones destructivas (eliminar / revertir / cancelar) con alerta de confirmación
document.addEventListener("click", e => {
  const btn = e.target.closest(
    "[data-eq-del], [data-cl-del], [data-enl-del], [data-svc-del], [data-prd-del], [data-cat-prod-del], [data-fin-del], [data-fin-rev-cierre], [data-cfg-port-del], #btn-revertir-nomina"
  );
  if (!btn || btn.dataset.txConfirmed === "1") return;
  e.preventDefault();
  e.stopPropagation();

  let titulo = "¿Eliminar este registro?";
  let mensaje = "Esta acción quitará el registro seleccionado de tu panel.";
  let textoOk = "Sí, eliminar";

  if (btn.hasAttribute("data-eq-del")) {
    titulo = "¿Eliminar miembro del equipo?";
    mensaje = "Se quitará este trabajador de tu equipo de trabajo.";
  } else if (btn.hasAttribute("data-cl-del")) {
    titulo = "¿Eliminar cliente?";
    mensaje = "Se eliminará este cliente del directorio.";
  } else if (btn.hasAttribute("data-enl-del")) {
    titulo = "¿Eliminar esta reserva?";
    mensaje = "Se quitará esta reserva por enlace del listado.";
  } else if (btn.hasAttribute("data-svc-del")) {
    titulo = "¿Eliminar servicio?";
    mensaje = "Este servicio dejará de aparecer en tu catálogo.";
  } else if (btn.hasAttribute("data-prd-del")) {
    titulo = "¿Eliminar producto?";
    mensaje = "Se eliminará este producto de tu inventario.";
  } else if (btn.hasAttribute("data-cat-prod-del")) {
    titulo = "¿Eliminar categoría?";
    mensaje = `Se eliminará la categoría "${btn.dataset.catProdDel}" de tu lista.`;
  } else if (btn.hasAttribute("data-fin-del")) {
    titulo = "¿Eliminar movimiento?";
    mensaje = "Se quitará este movimiento financiero del registro.";
  } else if (btn.hasAttribute("data-fin-rev-cierre")) {
    titulo = "¿Revertir cierre de caja?";
    mensaje = "La caja de esta fecha volverá a quedar abierta para ajustes.";
    textoOk = "Sí, revertir";
  } else if (btn.id === "btn-revertir-nomina") {
    titulo = "¿Revertir último cierre de nómina?";
    mensaje = "Se reabrirá el último período cerrado en el historial.";
    textoOk = "Sí, revertir";
  }

  confirmarTurnix({ titulo, mensaje, textoOk }).then(ok => {
    if (!ok) return;
    btn.dataset.txConfirmed = "1";
    btn.click();
    delete btn.dataset.txConfirmed;
  });
}, true);

// ===== Formateo moneda (COP) / fecha / hora =====
const money = n => "$ " + Math.round(Number(n || 0)).toLocaleString("es-CO");

function fmtFechaLegible(iso) {
  if (!iso) return "Hoy";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
}

function fmtFechaConDia(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const txt = new Date(y, m - 1, d).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

function fmtHora12(hhmm) {
  if (!hhmm) return "";
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const suffix = h >= 12 ? "pm" : "am";
  const h12 = h % 12 || 12;
  return `${h12}:${mStr}${suffix}`;
}

function sumarMinutos(hhmm, mins) {
  const [h, m] = hhmm.split(":").map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + m + Number(mins || 30));
  const nh = String(Math.floor(total / 60)).padStart(2, "0");
  const nm = String(total % 60).padStart(2, "0");
  return `${nh}:${nm}`;
}


function safeRender(fn) {
  try {
    if (typeof fn === "function") fn();
  } catch (err) {
    console.error("Error en renderizado:", err);
  }
}

function renderTablas() {
  safeRender(() => typeof renderServicios === "function" && renderServicios());
  safeRender(() => typeof renderProductos === "function" && renderProductos());
  safeRender(() => typeof renderEquipo === "function" && renderEquipo());
  safeRender(() => typeof renderClientes === "function" && renderClientes());
  safeRender(() => typeof renderReservasEnlace === "function" && renderReservasEnlace());
  safeRender(() => typeof renderFinanzas === "function" && renderFinanzas());
  safeRender(() => typeof renderNomina === "function" && renderNomina());
  safeRender(() => typeof renderAnalisis === "function" && renderAnalisis());
  safeRender(() => typeof renderResenas === "function" && renderResenas());
  safeRender(() => typeof renderSuscripcion === "function" && renderSuscripcion());
  safeRender(() => typeof renderConfiguracion === "function" && renderConfiguracion());
  safeRender(() => typeof renderPanelNotificaciones === "function" && renderPanelNotificaciones());
}

function renderTodo() {
  safeRender(() => typeof renderOnboarding === "function" && renderOnboarding());
  safeRender(() => typeof renderKanban === "function" && renderKanban());
  renderTablas();
}


// ===== Navegación del Sidebar =====
function irAVista(view) {
  if (typeof pruebaGratuitaVencida === "function" && pruebaGratuitaVencida() && view !== "suscripcion" && view !== "pagos") {
    view = "suscripcion";
    toast("Tu prueba gratuita ha terminado. Solo puedes acceder a Mi suscripción / Mis pagos para activar tu plan.");
  } else if (typeof esPlanBasicoActivo === "function" && esPlanBasicoActivo() && (view === "nomina" || view === "analisis")) {
    view = "suscripcion";
    toast("Esa función está incluida en el Plan Premium ($ 59.900). Puedes actualizar tu plan desde Mi suscripción.", "warn");
  }
  document.querySelectorAll(".nav-item[data-view]").forEach(el => el.classList.toggle("active", el.dataset.view === view));
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === `view-${view}`));
  if (view === "equipo") volverListaEquipo();
  if (view === "servicios") volverListaServicios();
  if (view === "productos") volverListaProductos();
  if (view === "finanzas" && typeof esPlanBasicoActivo === "function" && esPlanBasicoActivo() && typeof abrirSubFinanzas === "function") {
    abrirSubFinanzas("cierre");
  }
  $("app-shell").classList.remove("mobile-open");
}


// ===== Guardas de escritura: cada campo solo acepta lo que corresponde =====
document.addEventListener("keydown", ev => {
  const t = ev.target;
  if (!(t instanceof HTMLInputElement)) return;
  if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.key.length > 1) return;
  if (t.type === "number" && !/^[0-9]$/.test(ev.key)) ev.preventDefault();
});

document.addEventListener("paste", ev => {
  const t = ev.target;
  if (!(t instanceof HTMLInputElement)) return;
  if (t.type === "number") {
    ev.preventDefault();
    const dig = (ev.clipboardData?.getData("text") || "").replace(/\D/g, "");
    if (dig) {
      t.value = String(t.value || "") + dig;
      t.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
}, true);

// Permite escribir horas y minutos directamente con el teclado en las cajas de turnos (.eq-step-val)
function habilitarEscrituraTurnos(prefijo, getState, renderFn) {
  const mapas = [
    ["tm-ini", "mananaIni"],
    ["tm-fin", "mananaFin"],
    ["tt-ini", "tardeIni"],
    ["tt-fin", "tardeFin"],
  ];
  mapas.forEach(([slug, key]) => {
    ["h", "m"].forEach(campo => {
      const el = $(`${prefijo}${slug}-${campo}`);
      if (!el || el.dataset.kbReady === "1") return;
      el.dataset.kbReady = "1";
      el.contentEditable = "true";
      el.setAttribute("inputmode", "numeric");
      el.setAttribute("spellcheck", "false");
      el.title = campo === "h" ? "Escribe la hora (1-12) o usa las flechas" : "Escribe los minutos (00-59) o usa las flechas";

      el.addEventListener("focus", () => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      });

      el.addEventListener("keydown", ev => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          el.blur();
          return;
        }
        if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
          ev.preventDefault();
          const st = getState();
          const picker = st?.[key];
          if (!picker) return;
          const d = ev.key === "ArrowUp" ? 1 : -1;
          if (campo === "h") {
            let n = Number(picker.h) + d;
            if (n > 12) n = 1;
            if (n < 1) n = 12;
            picker.h = n;
          } else {
            let n = Number(picker.m) + d;
            if (n > 59) n = 0;
            if (n < 0) n = 59;
            picker.m = n;
          }
          renderFn();
          return;
        }
        if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.key.length > 1) return;
        if (!/^[0-9]$/.test(ev.key)) {
          ev.preventDefault();
          return;
        }
        const selText = window.getSelection()?.toString() || "";
        const actual = (el.textContent || "").replace(/\D/g, "");
        if (actual.length >= 2 && selText.length === 0) {
          ev.preventDefault();
        }
      });

      el.addEventListener("blur", () => {
        const st = getState();
        const picker = st?.[key];
        if (!picker) return;
        const dig = (el.textContent || "").replace(/\D/g, "").slice(0, 2);
        if (dig !== "") {
          const num = Number(dig);
          if (campo === "h") {
            picker.h = Math.min(12, Math.max(1, num || 12));
          } else {
            picker.m = Math.min(59, Math.max(0, num));
          }
        }
        renderFn();
      });
    });

    const pEl = $(`${prefijo}${slug}-p`);
    if (pEl && pEl.dataset.kbReady !== "1") {
      pEl.dataset.kbReady = "1";
      pEl.tabIndex = 0;
      pEl.style.cursor = "pointer";
      pEl.title = "Clic o tecla A / P para cambiar AM / PM";
      pEl.addEventListener("click", () => {
        const st = getState();
        if (!st?.[key]) return;
        st[key].p = st[key].p === "AM" ? "PM" : "AM";
        renderFn();
      });
      pEl.addEventListener("keydown", ev => {
        const st = getState();
        if (!st?.[key]) return;
        const k = ev.key.toLowerCase();
        if (k === "a") { st[key].p = "AM"; renderFn(); ev.preventDefault(); }
        else if (k === "p") { st[key].p = "PM"; renderFn(); ev.preventDefault(); }
        else if (ev.key === "ArrowUp" || ev.key === "ArrowDown" || ev.key === " ") {
          st[key].p = st[key].p === "AM" ? "PM" : "AM";
          renderFn();
          ev.preventDefault();
        }
      });
    }
  });
}

const CAMPOS_SOLO_LETRAS = ["cl-nombre", "es-nombre", "c-cliente"];
const CAMPOS_SOLO_DIGITOS = ["es-num-doc", "cl-num-doc", "es-tel", "cl-tel", "c-tel"];

document.addEventListener("input", ev => {
  const t = ev.target;
  if (!(t instanceof HTMLInputElement)) return;
  const esNombre = CAMPOS_SOLO_LETRAS.includes(t.id) || t.dataset.wfield === "nombre";
  const esDigitos = CAMPOS_SOLO_DIGITOS.includes(t.id) || t.dataset.wfield === "numDoc";
  if (esNombre) {
    const limpio = t.value.replace(/[^\p{L}\s.'’-]/gu, "").replace(/\s{2,}/g, " ");
    if (limpio !== t.value) t.value = limpio;
  } else if (esDigitos) {
    const limpio = t.value.replace(/\D/g, "");
    if (limpio !== t.value) t.value = limpio;
  }
}, true);

function formatearMiles(el) {
  const d = String(el.value || "").replace(/\D/g, "").replace(/^0+/, "").slice(0, 10);
  el.value = d ? Number(d).toLocaleString("es-CO") : "";
}
const leerMiles = el => Number(String(el.value || "").replace(/\D/g, "") || 0);

// ===== Selector de fechas (solo clic, sin escribir) =====
const DP = {};
let dpAbierto = null;
const DP_MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DP_ICO = `<svg class="dp-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`;

function isoCorto(iso, largo = false) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${largo ? y : y.slice(2)}`;
}
const capital = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function dpPintar(id) {
  const st = DP[id];
  const el = $(id);
  if (!st || !el) return;
  const hay = Boolean(st.desde);
  el.classList.toggle("empty", !hay);
  const puedeLimpiar = st.cfg.mode === "range" && hay;
  el.innerHTML = `<span class="dp-text">${escapeHtml(hay ? st.cfg.texto(st) : st.cfg.placeholder)}</span>${puedeLimpiar ? `<button type="button" class="dp-x" aria-label="Limpiar">✕</button>` : ""}${DP_ICO}`;
}

function dpInit(id, cfg) {
  const el = $(id);
  if (!el) return;
  const def = cfg.def ? cfg.def() : { desde: "", hasta: "" };
  DP[id] = { desde: def.desde, hasta: def.hasta || def.desde, cfg };
  el.setAttribute("role", "button");
  el.tabIndex = 0;
  dpPintar(id);
  el.addEventListener("click", ev => {
    if (ev.target.closest(".dp-x")) {
      ev.stopPropagation();
      dpLimpiar(id);
      return;
    }
    ev.stopPropagation();
    if (dpAbierto && dpAbierto.id === id) dpCerrar();
    else dpAbrir(id);
  });
  el.addEventListener("keydown", ev => {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      dpAbrir(id);
    }
  });
}

function dpGet(id) {
  const st = DP[id];
  if (!st) return { desde: "", hasta: "" };
  return { desde: st.desde, hasta: st.hasta || st.desde };
}

function dpSet(id, desde, hasta) {
  const st = DP[id];
  if (!st) return;
  st.desde = desde;
  st.hasta = hasta || desde;
  dpPintar(id);
}

function dpLimpiar(id) {
  const st = DP[id];
  if (!st) return;
  const def = st.cfg.def ? st.cfg.def() : { desde: "", hasta: "" };
  st.desde = def.desde;
  st.hasta = def.hasta || def.desde;
  dpPintar(id);
  st.cfg.onChange?.();
}

function dpCerrar() {
  const pop = $("dp-pop");
  if (pop) pop.classList.add("hidden");
  if (dpAbierto && $(dpAbierto.id)) $(dpAbierto.id).classList.remove("open");
  dpAbierto = null;
}

function dpAbrir(id) {
  dpCerrar();
  const st = DP[id];
  if (!st) return;
  const base = st.desde ? st.desde : hoyISO();
  const [y, m] = base.split("-").map(Number);
  dpAbierto = { id, y, m: m - 1, pend: null };
  let pop = $("dp-pop");
  if (!pop) {
    pop = document.createElement("div");
    pop.id = "dp-pop";
    pop.className = "dp-pop hidden";
    document.body.appendChild(pop);
    pop.addEventListener("click", ev => {
      ev.stopPropagation();
      const nav = ev.target.closest("[data-dp-dir]");
      if (nav) {
        const dir = Number(nav.dataset.dpDir);
        const dt = new Date(dpAbierto.y, dpAbierto.m + dir, 1);
        dpAbierto.y = dt.getFullYear();
        dpAbierto.m = dt.getMonth();
        dpRender();
        return;
      }
      const dia = ev.target.closest("[data-dp-iso]");
      if (dia) {
        dpElegir(dia.dataset.dpIso);
        return;
      }
      const chip = ev.target.closest("[data-dp-preset]");
      if (chip) dpPreset(chip.dataset.dpPreset);
    });
  }
  $(id).classList.add("open");
  dpRender();
  pop.classList.remove("hidden");
  const r = $(id).getBoundingClientRect();
  const alto = pop.offsetHeight || 380;
  let left = Math.min(r.left, window.innerWidth - 300);
  let top = r.bottom + 6;
  if (top + alto > window.innerHeight - 8) top = Math.max(8, r.top - alto - 6);
  pop.style.left = `${Math.max(8, left)}px`;
  pop.style.top = `${top}px`;
}

function dpRender() {
  const pop = $("dp-pop");
  const { id, y, m, pend } = dpAbierto;
  const st = DP[id];
  const esRango = st.cfg.mode === "range";
  const primero = new Date(y, m, 1);
  const offset = (primero.getDay() + 6) % 7;
  const hoy = hoyISO();
  const desde = pend || st.desde;
  const hasta = pend ? "" : st.hasta;
  let celdas = "";
  for (let i = 0; i < 42; i++) {
    const dt = new Date(y, m, 1 - offset + i);
    const iso = toLocalISO(dt);
    const cls = ["dp-day"];
    if (dt.getMonth() !== m) cls.push("out");
    if (iso === hoy) cls.push("today");
    if (iso === desde || iso === hasta) cls.push("sel");
    else if (desde && hasta && iso > desde && iso < hasta) cls.push("inrange");
    celdas += `<button type="button" class="${cls.join(" ")}" data-dp-iso="${iso}">${dt.getDate()}</button>`;
  }
  const chips = esRango
    ? `<button type="button" class="dp-chip" data-dp-preset="hoy">Hoy</button>
       <button type="button" class="dp-chip" data-dp-preset="7d">Últimos 7 días</button>
       <button type="button" class="dp-chip" data-dp-preset="mes">Este mes</button>
       <button type="button" class="dp-chip" data-dp-preset="mesprev">Mes anterior</button>
       ${pend ? `<span class="dp-hint">Elige el día final del rango.</span>` : `<span class="dp-hint">Elige el día inicial y luego el final.</span>`}`
    : `<button type="button" class="dp-chip" data-dp-preset="hoy">Hoy</button>`;
  pop.innerHTML = `
    <div class="dp-head">
      <button type="button" class="dp-nav" data-dp-dir="-1" aria-label="Mes anterior">‹</button>
      <strong>${DP_MESES[m]} ${y}</strong>
      <button type="button" class="dp-nav" data-dp-dir="1" aria-label="Mes siguiente">›</button>
    </div>
    <div class="dp-grid">
      ${["L", "M", "M", "J", "V", "S", "D"].map(d => `<span class="dp-wd">${d}</span>`).join("")}
      ${celdas}
    </div>
    <div class="dp-foot">${chips}</div>`;
}

function dpConfirmar(id, desde, hasta) {
  const st = DP[id];
  st.desde = desde;
  st.hasta = hasta || desde;
  dpPintar(id);
  dpCerrar();
  st.cfg.onChange?.();
}

function dpElegir(iso) {
  const { id, pend } = dpAbierto;
  const st = DP[id];
  if (st.cfg.mode === "single") {
    dpConfirmar(id, iso, iso);
    return;
  }
  if (!pend) {
    dpAbierto.pend = iso;
    dpRender();
    return;
  }
  const [a, b] = pend <= iso ? [pend, iso] : [iso, pend];
  dpConfirmar(id, a, b);
}

function dpPreset(nombre) {
  const { id } = dpAbierto;
  const hoy = hoyISO();
  if (nombre === "hoy") return dpConfirmar(id, hoy, hoy);
  if (nombre === "7d") return dpConfirmar(id, moverFecha(hoy, -6), hoy);
  if (nombre === "mes") return dpConfirmar(id, inicioMesISO(hoy), finMesISO(hoy));
  if (nombre === "mesprev") {
    const [y, m] = hoy.split("-").map(Number);
    const ref = toLocalISO(new Date(y, m - 2, 1));
    return dpConfirmar(id, inicioMesISO(ref), finMesISO(ref));
  }
}

document.addEventListener("click", () => {
  if (dpAbierto) dpCerrar();
});
document.addEventListener("keydown", ev => {
  if (ev.key === "Escape" && dpAbierto) dpCerrar();
});

function inicioMesISO(iso) {
  const [y, m] = (iso || hoyISO()).split("-");
  return `${y}-${m}-01`;
}
function finMesISO(iso) {
  const [y, m] = (iso || hoyISO()).split("-").map(Number);
  return toLocalISO(new Date(y, m, 0));
}

// ===== Menú desplegable personalizado (reemplaza al select nativo) =====
function cerrarTodosDd() {
  document.querySelectorAll(".dd").forEach(d => {
    d.classList.remove("open");
    d.querySelector(".dd-menu").classList.add("hidden");
  });
}

function ddInit(sel) {
  if (!sel || sel.dataset.dd) return;
  sel.dataset.dd = "1";
  sel.style.display = "none";
  const wrap = document.createElement("div");
  wrap.className = "dd";
  wrap.innerHTML = `<button type="button" class="dd-btn"><span class="dd-label"></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="6 9 12 15 18 9"/></svg></button><div class="dd-menu hidden"></div>`;
  sel.insertAdjacentElement("afterend", wrap);
  const btn = wrap.querySelector(".dd-btn");
  const menu = wrap.querySelector(".dd-menu");
  const lbl = wrap.querySelector(".dd-label");
  const pintar = () => {
    lbl.textContent = sel.options[sel.selectedIndex]?.text || "";
    menu.innerHTML = Array.from(sel.options).map(o =>
      `<button type="button" class="dd-opt${o.value === sel.value ? " sel" : ""}" data-v="${escapeHtml(o.value)}"><span>${escapeHtml(o.text)}</span><span class="dd-ck">✓</span></button>`
    ).join("");
  };
  sel._ddRefresh = pintar;
  pintar();
  btn.addEventListener("click", ev => {
    ev.stopPropagation();
    const abrir = menu.classList.contains("hidden");
    cerrarTodosDd();
    if (abrir) {
      menu.classList.remove("hidden");
      wrap.classList.add("open");
    }
  });
  menu.addEventListener("click", ev => {
    const o = ev.target.closest(".dd-opt");
    if (!o) return;
    ev.stopPropagation();
    sel.value = o.dataset.v;
    pintar();
    cerrarTodosDd();
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
document.addEventListener("click", cerrarTodosDd);

// ===== Gráficas SVG (línea, barras y dona) =====
const COL = { oro: "#dfc07f", verde: "#8fd47e", azul: "#6c8cf0", rojo: "#e57f8c" };
const PALETA = ["#dfc07f", "#8fd47e", "#6c8cf0", "#e57f8c", "#c9a45c", "#b79cf2"];

function fmtCorto(n) {
  const v = Math.round(Number(n) || 0);
  if (v >= 1e6) return `$ ${(v / 1e6).toFixed(v % 1e6 === 0 ? 0 : 1).replace(".", ",")}M`;
  if (v >= 1e3) return `$ ${Math.round(v / 1e3)}k`;
  return `$ ${v}`;
}

function ticksDe(max, entero) {
  let tope = max > 0 ? max : 4;
  const raw = tope / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  let paso = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  if (entero) paso = Math.max(1, Math.ceil(paso));
  const top = paso * Math.ceil(tope / paso);
  const out = [];
  for (let v = 0; v <= top + 1e-9; v += paso) out.push(v);
  return out;
}

function svgSeries({ labels, series, tipo, fmt, entero }) {
  const W = 740, H = 340, pl = 68, pr = 22, pt = 28, pb = 42;
  const maxVal = Math.max(0, ...series.flatMap(s => s.data));
  const ticks = ticksDe(maxVal, entero);
  const top = ticks[ticks.length - 1] || 1;
  const iw = W - pl - pr;
  const ih = H - pt - pb;
  const y = v => pt + ih - (v / top) * ih;
  const n = labels.length;
  const corta = l => String(l || "");
  const saltar = Math.max(1, Math.ceil(n / 9));
  let g = ticks.map(t =>
    `<line x1="${pl}" y1="${y(t).toFixed(1)}" x2="${W - pr}" y2="${y(t).toFixed(1)}" stroke="rgba(255,255,255,0.1)" stroke-dasharray="3 3" />
     <text x="${pl - 10}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end" fill="#b8b0a4" font-size="12" font-weight="500">${escapeHtml(fmt(t))}</text>`
  ).join("");

  if (tipo === "barras") {
    const band = iw / n;
    const gw = Math.min(band * 0.72, 64 * series.length);
    const bw = gw / series.length;
    series.forEach((s, si) => {
      s.data.forEach((v, i) => {
        const x = pl + band * i + (band - gw) / 2 + bw * si;
        const rawH = (v / top) * ih;
        const h = v > 0 ? Math.max(6, rawH) : 0;
        const yBar = pt + ih - h;
        const wBar = Math.max(8, bw - 4);
        const barColor = series.length === 1 ? PALETA[i % PALETA.length] : s.color;
        g += `<rect x="${x.toFixed(1)}" y="${yBar.toFixed(1)}" width="${wBar.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="${barColor}" opacity="0.95"><title>${escapeHtml(labels[i] || s.name)}: ${escapeHtml(fmt(v))}</title></rect>`;
        if (v > 0 && n <= 12) {
          g += `<text x="${(x + wBar / 2).toFixed(1)}" y="${Math.max(14, yBar - 6).toFixed(1)}" text-anchor="middle" fill="#f5efe6" font-size="11" font-weight="700">${escapeHtml(fmt(v))}</text>`;
        }
      });
    });
    labels.forEach((l, i) => {
      if (i % saltar) return;
      g += `<text x="${(pl + band * i + band / 2).toFixed(1)}" y="${H - 14}" text-anchor="middle" fill="#b8b0a4" font-size="12" font-weight="500">${escapeHtml(corta(l))}</text>`;
    });
  } else {
    const xs = i => (n === 1 ? pl + iw / 2 : pl + (iw * i) / (n - 1));
    series.forEach(s => {
      const pts = s.data.map((v, i) => `${xs(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
      if (n > 1) g += `<polyline fill="none" stroke="${s.color}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round" points="${pts}" />`;
      s.data.forEach((v, i) => {
        g += `<circle cx="${xs(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="6" fill="${s.color}" stroke="#14161a" stroke-width="2"><title>${escapeHtml(s.name)}: ${escapeHtml(fmt(v))}</title></circle>`;
        if (v > 0 && n <= 12 && series.length === 1) {
          g += `<text x="${xs(i).toFixed(1)}" y="${Math.max(14, y(v) - 10).toFixed(1)}" text-anchor="middle" fill="#f5efe6" font-size="11" font-weight="700">${escapeHtml(fmt(v))}</text>`;
        }
      });
    });
    labels.forEach((l, i) => {
      if (i % saltar) return;
      g += `<text x="${xs(i).toFixed(1)}" y="${H - 14}" text-anchor="middle" fill="#b8b0a4" font-size="12" font-weight="500">${escapeHtml(corta(l))}</text>`;
    });
  }

  const leyenda = series.length > 1
    ? `<div class="an-legend">${series.map(s => `<span><i style="background:${s.color}"></i>${escapeHtml(s.name)}</span>`).join("")}</div>`
    : "";
  return `<div class="an-chart-wrap" style="width:100%;"><svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:360px;display:block;" role="img">${g}</svg>${leyenda}</div>`;
}

function svgDona(items) {
  const validos = items.filter(i => i.val > 0);
  const total = validos.reduce((a, b) => a + b.val, 0);
  const r = 82, cx = 115, cy = 115, circ = 2 * Math.PI * r;
  let offset = 0;
  const segs = validos.map((it, idx) => {
    const len = (it.val / total) * circ;
    const s = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="${PALETA[idx % PALETA.length]}" stroke-width="32" stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"><title>${escapeHtml(it.label)}: ${escapeHtml(money(it.val))}</title></circle>`;
    offset += len;
    return s;
  }).join("");
  const leyenda = validos.map((it, idx) =>
    `<div class="an-dona-row"><i style="background:${PALETA[idx % PALETA.length]}"></i><span>${escapeHtml(it.label)}</span><strong>${Math.round((it.val / total) * 100)}%</strong></div>`
  ).join("");
  return `<div class="an-dona-wrap" style="gap:1.6rem;">
    <svg viewBox="0 0 230 230" width="230" height="230" style="flex:none;">${segs}<text x="${cx}" y="${cy - 5}" text-anchor="middle" fill="#b8b0a4" font-size="12">Total</text><text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="#f5efe6" font-size="17" font-weight="700">${escapeHtml(fmtCorto(total))}</text></svg>
    <div class="an-dona-leg">${leyenda}</div>
  </div>`;
}

const msgVacio = txt => `<div class="an-empty-box">${escapeHtml(txt)}</div>`;

// ===== Datos base de Análisis y Finanzas =====
function diasEntre(d, h) {
  const out = [];
  let cur = d;
  let guard = 0;
  while (cur <= h && guard < 400) {
    out.push(cur);
    cur = moverFecha(cur, 1);
    guard++;
  }
  return out;
}

function movimientosRango(d, h) {
  const lista = [];
  store.citas
    .filter(c => c.estado === "pagada" && !c.cortesia)
    .filter(c => {
      const f = c.fecha || hoyISO();
      return (!d || f >= d) && (!h || f <= h);
    })
    .forEach(c => lista.push({
      id: `cita-${c.id}`,
      fecha: c.fecha || hoyISO(),
      concepto: `${c.servicio} · ${c.cliente}`,
      proveedor: "",
      formaPago: c.metodoPago || c.formaPago || "Efectivo",
      origen: "Ventas",
      tipo: "ingreso",
      valor: Number(c.precio || 0),
      etiqueta: c.servicio,
      empleado: c.especialista || "Sin asignar",
      manual: false,
    }));
  store.movimientos
    .filter(m => !m.citaId && !String(m.id || "").startsWith("mov-cita-"))
    .filter(m => (!d || m.fecha >= d) && (!h || m.fecha <= h))
    .forEach(m => lista.push({
      id: m.id,
      fecha: m.fecha,
      concepto: m.desc,
      proveedor: m.proveedor || "",
      formaPago: m.formaPago || "Efectivo",
      recurrente: Boolean(m.recurrente),
      origen: m.cat || "Otros",
      tipo: m.tipo,
      valor: Number(m.valor || 0),
      etiqueta: m.cat || m.desc,
      empleado: "",
      manual: true,
    }));
  return lista.sort((a, b) => b.fecha.localeCompare(a.fecha));
}


TurnixInits.push(() => {
  aplicarIdentidadNegocio(user);
  setInterval(() => { $("saludo-hora").textContent = obtenerSaludo(); }, 60000);

  $("biz-avatar-btn").addEventListener("click", () => $("biz-logo-file").click());
  $("biz-logo-file").addEventListener("change", () => {
    const file = $("biz-logo-file").files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 240;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        const min = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - min) / 2, (img.height - min) / 2, min, min, 0, 0, size, size);
        user.logo = canvas.toDataURL("image/jpeg", 0.85);
        localStorage.setItem("turnix_user", JSON.stringify(user));
        localStorage.setItem("turnix_negocio", JSON.stringify(user));
        sincronizarAsistenteBackend();
        aplicarIdentidadNegocio(user);
        toast("Foto del negocio actualizada");
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
document.querySelectorAll(".nav-item[data-view], .sub-item[data-view]").forEach(el => {
  el.addEventListener("click", () => {
    irAVista(el.dataset.view);
    if (el.dataset.analisisTab) {
      abrirSubAnalisis(el.dataset.analisisTab);
    }
    if (el.dataset.finTab) {
      abrirSubFinanzas(el.dataset.finTab);
    }
    if (el.dataset.svcTab === "crear") {
      abrirFormServicio(null);
    }
    if (el.dataset.prdTab) {
      abrirSubProductos(el.dataset.prdTab);
    }
  });
});

document.querySelectorAll(".has-sub").forEach(btn => {
  btn.addEventListener("click", () => {
    btn.classList.toggle("open");
    $(btn.dataset.sub).classList.toggle("open");
  });
});

$("btn-toggle-sidebar").addEventListener("click", () => {
  if (window.innerWidth <= 960) {
    $("app-shell").classList.toggle("mobile-open");
  } else {
    $("app-shell").classList.toggle("sidebar-collapsed");
  }
});
$("sidebar-backdrop").addEventListener("click", () => $("app-shell").classList.remove("mobile-open"));

$("btn-enlace-citas").addEventListener("click", () => irAVista("enlaces"));
$("btn-ir-nomina").addEventListener("click", () => irAVista("nomina"));

});
