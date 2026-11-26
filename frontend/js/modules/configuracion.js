// ===== Configuración del Negocio + Asistente por Voz (RF-11 / RF-13) =====
store.configuracion ||= {};
store.configuracion.instagram ||= "";
store.configuracion.tiktok ||= "";
store.configuracion.facebook ||= "";
store.configuracion.diasAtencion ||= ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
store.configuracion.horaAbre ||= "08:00 AM";
store.configuracion.horaCierra ||= "08:00 PM";
store.configuracion.portafolio ||= [];
store.configuracion.mostrarPrecioEnlace ??= true;
store.configuracion.modoConfirmacionEnlace ||= "libre";
store.configuracion.anticipacionEnlace ||= "30 min";
store.configuracion.apariencia ||= "auto";
store.configuracion.colorTema ||= "purple";
if (!localStorage.getItem("turnix_default_purple_v1")) {
  store.configuracion.colorTema = "purple";
  localStorage.setItem("turnix_default_purple_v1", "1");
}

let cfgTabActual = "perfil";

const PALETAS_TEMA_TURNIX = {
  clyps: {
    gold: "#c9a45c", bright: "#dfc07f", dark: "#855d14", lightTextAccent: "#78500d", soft: "rgba(201, 164, 92, 0.14)",
    border: "rgba(201, 164, 92, 0.16)", borderGold: "rgba(201, 164, 92, 0.36)",
    bgObsidian: "#0d0e11", bgCharcoal: "#14161a", bgCard: "#1a1511", bgElevated: "#261c14",
    espresso: "#1c1510", espressoMid: "#261c14", surface1: "#16181d", surface2: "#1e2128",
  },
  purple: {
    gold: "#6366f1", bright: "#a5b4fc", dark: "#4338ca", lightTextAccent: "#3730a3", soft: "rgba(99, 102, 241, 0.15)",
    border: "rgba(129, 140, 248, 0.2)", borderGold: "rgba(99, 102, 241, 0.45)",
    bgObsidian: "#0d0f1d", bgCharcoal: "#131629", bgCard: "#171a30", bgElevated: "#1f2442",
    espresso: "#15182e", espressoMid: "#1e2240", surface1: "#16192b", surface2: "#1f233b",
  },
  beige: {
    gold: "#b88252", bright: "#ddb086", dark: "#7c4d25", lightTextAccent: "#6b3f1b", soft: "rgba(184, 130, 82, 0.15)",
    border: "rgba(198, 146, 100, 0.2)", borderGold: "rgba(184, 130, 82, 0.45)",
    bgObsidian: "#14100d", bgCharcoal: "#1c1612", bgCard: "#221a15", bgElevated: "#2c211a",
    espresso: "#211913", espressoMid: "#2b2019", surface1: "#1d1713", surface2: "#271f1a",
  },
  pink: {
    gold: "#d65383", bright: "#f093b5", dark: "#9d174d", lightTextAccent: "#831843", soft: "rgba(214, 83, 131, 0.15)",
    border: "rgba(224, 108, 150, 0.2)", borderGold: "rgba(214, 83, 131, 0.45)",
    bgObsidian: "#160d13", bgCharcoal: "#1f131b", bgCard: "#261621", bgElevated: "#321c2b",
    espresso: "#24141e", espressoMid: "#301a28", surface1: "#20141c", surface2: "#2b1b26",
  },
  mint: {
    gold: "#259c82", bright: "#6dd5bc", dark: "#0f766e", lightTextAccent: "#115e59", soft: "rgba(37, 156, 130, 0.15)",
    border: "rgba(66, 184, 156, 0.2)", borderGold: "rgba(37, 156, 130, 0.45)",
    bgObsidian: "#0b1514", bgCharcoal: "#101f1d", bgCard: "#132623", bgElevated: "#19322e",
    espresso: "#112320", espressoMid: "#17302c", surface1: "#132220", surface2: "#1a2e2b",
  },
  babyblue: {
    gold: "#3b82f6", bright: "#82bcf5", dark: "#1d4ed8", lightTextAccent: "#1e40af", soft: "rgba(59, 130, 246, 0.15)",
    border: "rgba(90, 160, 230, 0.2)", borderGold: "rgba(59, 130, 246, 0.45)",
    bgObsidian: "#0b131c", bgCharcoal: "#101b27", bgCard: "#142231", bgElevated: "#1b2d40",
    espresso: "#121f2e", espressoMid: "#182a3d", surface1: "#14202e", surface2: "#1c2b3d",
  },
};

function aplicarTemaConfig() {
  const clave = store.configuracion?.colorTema || "purple";
  const pal = PALETAS_TEMA_TURNIX[clave] || PALETAS_TEMA_TURNIX.purple;
  const apar = store.configuracion?.apariencia || "auto";
  const esClaro = apar === "claro";
  const root = document.documentElement;
  root.classList.toggle("tema-claro", esClaro);

  root.style.setProperty("--gold", pal.gold);
  root.style.setProperty("--gold-dark", pal.dark);
  root.style.setProperty("--gold-soft", pal.soft);
  root.style.setProperty("--border-gold", pal.borderGold);

  if (esClaro) {
    root.style.setProperty("--gold-bright", pal.lightTextAccent);
    root.style.setProperty("--border", "rgba(15, 23, 42, 0.15)");
    root.style.setProperty("--bg-obsidian", "#f3f4f6");
    root.style.setProperty("--bg-charcoal", "#e5e7eb");
    root.style.setProperty("--bg-panel", "#ffffff");
    root.style.setProperty("--bg-card", "#ffffff");
    root.style.setProperty("--bg-elevated", "#f8fafc");
    root.style.setProperty("--espresso", "#ffffff");
    root.style.setProperty("--espresso-mid", "#eef2f6");
    root.style.setProperty("--surface-1", "#ffffff");
    root.style.setProperty("--surface-2", "#f1f5f9");
    root.style.setProperty("--cream", "#0f172a");
    root.style.setProperty("--text-soft", "#1e293b");
    root.style.setProperty("--text-muted", "#475569");
  } else {
    root.style.setProperty("--gold-bright", pal.bright);
    root.style.setProperty("--border", pal.border);
    root.style.setProperty("--bg-obsidian", pal.bgObsidian);
    root.style.setProperty("--bg-charcoal", pal.bgCharcoal);
    root.style.setProperty("--bg-panel", pal.bgCharcoal);
    root.style.setProperty("--bg-card", pal.bgCard);
    root.style.setProperty("--bg-elevated", pal.bgElevated);
    root.style.setProperty("--espresso", pal.espresso);
    root.style.setProperty("--espresso-mid", pal.espressoMid);
    root.style.setProperty("--surface-1", pal.surface1);
    root.style.setProperty("--surface-2", pal.surface2);
    root.style.setProperty("--cream", "#f5efe6");
    root.style.setProperty("--text-soft", "#d2c7b8");
    root.style.setProperty("--text-muted", "#9f9588");
  }

  const textosApar = {
    auto: "Modo oscuro (automático)",
    claro: "Modo claro activado",
    oscuro: "Modo oscuro activado",
  };
  if ($("cfg-apariencia-sub")) {
    $("cfg-apariencia-sub").textContent = textosApar[apar] || textosApar.auto;
  }
  document.querySelectorAll("#cfg-apariencia-btns [data-apariencia]").forEach(b => {
    b.classList.toggle("active", b.dataset.apariencia === apar);
  });
  document.querySelectorAll("#cfg-colores-list [data-color-tema]").forEach(b => {
    b.classList.toggle("active", b.dataset.colorTema === clave);
  });
}

function cfgTurnosDefault() {
  return {
    mananaActiva: true,
    mananaIni: { h: 9, m: 0, p: "AM" },
    mananaFin: { h: 12, m: 0, p: "PM" },
    tardeActiva: true,
    tardeIni: { h: 12, m: 0, p: "PM" },
    tardeFin: { h: 6, m: 0, p: "PM" },
  };
}

function parseHora12AObj(txt, fallback) {
  const m = String(txt || "").trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return { ...fallback };
  return { h: Number(m[1]), m: Number(m[2]), p: m[3].toUpperCase() };
}

function fmtObjAHora12(t) {
  return `${String(t.h).padStart(2, "0")}:${String(t.m).padStart(2, "0")} ${t.p}`;
}

let cfgTurnosState = cfgTurnosDefault();

function renderTurnosConfigUI() {
  if (!$("cfg-turno-manana")) return;
  $("cfg-turno-manana").checked = cfgTurnosState.mananaActiva;
  $("cfg-turno-tarde").checked = cfgTurnosState.tardeActiva;
  $("cfg-manana-times")?.classList.toggle("disabled", !cfgTurnosState.mananaActiva);
  $("cfg-tarde-times")?.classList.toggle("disabled", !cfgTurnosState.tardeActiva);

  const fmtMin = m => String(m).padStart(2, "0");
  $("cfg-tm-ini-h").textContent = cfgTurnosState.mananaIni.h;
  $("cfg-tm-ini-m").textContent = fmtMin(cfgTurnosState.mananaIni.m);
  $("cfg-tm-ini-p").textContent = cfgTurnosState.mananaIni.p;
  $("cfg-tm-fin-h").textContent = cfgTurnosState.mananaFin.h;
  $("cfg-tm-fin-m").textContent = fmtMin(cfgTurnosState.mananaFin.m);
  $("cfg-tm-fin-p").textContent = cfgTurnosState.mananaFin.p;

  $("cfg-tt-ini-h").textContent = cfgTurnosState.tardeIni.h;
  $("cfg-tt-ini-m").textContent = fmtMin(cfgTurnosState.tardeIni.m);
  $("cfg-tt-ini-p").textContent = cfgTurnosState.tardeIni.p;
  $("cfg-tt-fin-h").textContent = cfgTurnosState.tardeFin.h;
  $("cfg-tt-fin-m").textContent = fmtMin(cfgTurnosState.tardeFin.m);
  $("cfg-tt-fin-p").textContent = cfgTurnosState.tardeFin.p;
  if (typeof habilitarEscrituraTurnos === "function") {
    habilitarEscrituraTurnos("cfg-", () => cfgTurnosState, renderTurnosConfigUI);
  }
}

function renderPortafolioConfig() {
  const grid = $("cfg-port-grid");
  if (!grid) return;
  const fotos = store.configuracion.portafolio || [];
  if ($("cfg-port-sub")) {
    $("cfg-port-sub").textContent = `Muestra fotos de tu trabajo y tu local. Estas imágenes serán visibles para tus clientes. (${fotos.length}/8)`;
  }

  const itemsHtml = fotos.map((src, idx) => `
    <div class="cfg-port-item">
      <img src="${escapeHtml(src)}" alt="Foto portafolio ${idx + 1}" />
      <button type="button" class="cfg-port-del" data-cfg-port-del="${idx}" title="Eliminar foto">✕</button>
    </div>
  `);

  if (fotos.length < 8) {
    itemsHtml.push(`
      <button type="button" class="cfg-port-add-box" data-cfg-port-add="1">
        <span class="cfg-port-add-plus">+</span>
        <span>Agregar foto</span>
      </button>
    `);
  }

  grid.innerHTML = itemsHtml.join("");
}

function renderConfiguracion() {
  if (!$("cfg-nombre")) return;
  store.configuracion ||= {};

  const nombre = user.nombre || "Mi Estudio";
  const email = user.email || "admin@turnix.co";
  const ini = (nombre.trim()[0] || "T").toUpperCase();

  $("cfg-side-name").textContent = nombre;
  $("cfg-side-email").textContent = email;

  if (user.logo) {
    $("cfg-side-avatar").innerHTML = `<img src="${escapeHtml(user.logo)}" alt="${escapeHtml(nombre)}" />`;
    $("cfg-avatar-preview").innerHTML = `<img src="${escapeHtml(user.logo)}" alt="${escapeHtml(nombre)}" />`;
  } else {
    $("cfg-side-avatar").textContent = ini;
    $("cfg-avatar-preview").innerHTML = `<svg width="54" height="54" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6.5 8-6.5s8 2.5 8 6.5"/></svg>`;
  }

  $("cfg-nombre").value = user.nombre || "";
  $("cfg-email").value = user.email || "";
  $("cfg-ciudad").value = user.ciudad || "";
  if ($("cfg-direccion")) $("cfg-direccion").value = user.direccion || "";
  const telDig = String(user.telefono || "").replace(/^\+57\s*/, "").replace(/\D/g, "").slice(0, 10);
  $("cfg-tel").value = telDig;

  if ($("cfg-wa-status-txt")) {
    $("cfg-wa-status-txt").textContent = telDig.length === 10
      ? `WhatsApp del local (+57 ${telDig}). Conéctalo aquí para que el Bot responda y envíe las confirmaciones desde tu propio número.`
      : "Ingresa los 10 dígitos del WhatsApp de tu local para conectar su propio Bot de reservas.";
  }

  $("cfg-ig").value = store.configuracion.instagram || "";
  $("cfg-tiktok").value = store.configuracion.tiktok || "";
  $("cfg-fb").value = store.configuracion.facebook || "";

  const diasSel = store.configuracion.diasAtencion || ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  document.querySelectorAll("#cfg-dias-grid input[type='checkbox']").forEach(chk => {
    chk.checked = diasSel.includes(chk.value);
  });
  const defT = cfgTurnosDefault();
  if (store.configuracion.turnos) {
    cfgTurnosState = {
      mananaActiva: Boolean(store.configuracion.turnos.mananaActiva),
      mananaIni: { ...(store.configuracion.turnos.mananaIni || defT.mananaIni) },
      mananaFin: { ...(store.configuracion.turnos.mananaFin || defT.mananaFin) },
      tardeActiva: Boolean(store.configuracion.turnos.tardeActiva),
      tardeIni: { ...(store.configuracion.turnos.tardeIni || defT.tardeIni) },
      tardeFin: { ...(store.configuracion.turnos.tardeFin || defT.tardeFin) },
    };
  } else {
    cfgTurnosState = {
      ...defT,
      mananaIni: parseHora12AObj(store.configuracion.horaAbre || "09:00 AM", defT.mananaIni),
      tardeFin: parseHora12AObj(store.configuracion.horaCierra || "06:00 PM", defT.tardeFin),
    };
  }
  renderTurnosConfigUI();

  const slug = nombre.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "mi-estudio";
  $("cfg-enlace-url").value = `${location.origin}/reservar/${slug}`;
  $("cfg-enl-mostrar-precio").checked = store.configuracion.mostrarPrecioEnlace !== false;

  const modoConf = store.configuracion.modoConfirmacionEnlace || "libre";
  document.querySelectorAll("#cfg-enl-confirm-mode [data-conf-mode]").forEach(b => {
    b.classList.toggle("active", b.dataset.confMode === modoConf);
  });

  renderPortafolioConfig();
  aplicarTemaConfig();
}

let _cachedConsentimientosSIC = [];

async function cargarBitacoraLegalSIC() {
  const tbody = $("cfg-legal-audit-tbody");
  if (!tbody) return;
  try {
    const qs = new URLSearchParams({
      estId: user?.id_establecimiento || "",
      negocio: user?.nombre || "",
    });
    const resp = await fetch(`/api/legal/consentimientos?${qs.toString()}`);
    const data = await resp.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    _cachedConsentimientosSIC = items;
    if (!items.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="muted" style="text-align:center;padding:1.5rem;">Aún no hay autorizaciones registradas. Cada vez que un cliente, especialista o propietario acepte las dos casillas legales, quedará registrado aquí con fecha, hora, IP y hash SHA-256.</td></tr>`;
      return;
    }
    tbody.innerHTML = items.map(it => {
      const fh = escapeHtml(it.fecha_hora_colombia || it.fecha_hora_utc || "—");
      const nom = escapeHtml(it.titular_nombre || "Titular");
      const ident = escapeHtml(it.titular_identificador || "—");
      const rol = escapeHtml(it.rol_titular || "usuario");
      const form = escapeHtml(it.formulario_origen || "web");
      const met = escapeHtml(it.metodo_aceptacion || "Doble casilla Opt-in");
      const ver = escapeHtml(it.version_privacidad || "v1.0-2026-CO");
      const ip = escapeHtml(it.ip_origen || "127.0.0.1");
      const hash = escapeHtml(String(it.hash_evidencia || "").slice(0, 18) + "…");
      return `
        <tr>
          <td><strong>${fh}</strong></td>
          <td><strong>${nom}</strong><br><small class="muted">${ident}</small></td>
          <td><span style="text-transform:capitalize;font-weight:600;">${rol}</span><br><small class="muted">${form}</small></td>
          <td>✓ Términos · ✓ Privacidad (${ver})<br><small class="muted">${met}</small></td>
          <td><code>${ip}</code><br><small class="muted" title="${escapeHtml(it.hash_evidencia || "")}">SHA-256: ${hash}</small></td>
        </tr>
      `;
    }).join("");
  } catch (_) {
    tbody.innerHTML = `<tr><td colspan="5" class="muted" style="text-align:center;padding:1.5rem;">No se pudo cargar la bitácora en este momento.</td></tr>`;
  }
}

function exportarBitacoraSIC_CSV() {
  if (!_cachedConsentimientosSIC.length) {
    return toast("No hay registros en la bitácora para exportar aún", "warn");
  }
  const cols = [
    "ID_Consentimiento",
    "Fecha_Hora_Colombia",
    "Fecha_Hora_UTC",
    "Negocio",
    "Titular_Nombre",
    "Titular_Identificador",
    "Rol_Titular",
    "Formulario_Origen",
    "Acepto_Terminos",
    "Acepto_Privacidad",
    "Version_Terminos",
    "Version_Privacidad",
    "Metodo_Aceptacion",
    "IP_Origen",
    "User_Agent",
    "Hash_Evidencia_SHA256",
  ];
  const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [cols.join(",")];
  _cachedConsentimientosSIC.forEach(r => {
    lines.push([
      esc(r.id_consentimiento),
      esc(r.fecha_hora_colombia),
      esc(r.fecha_hora_utc),
      esc(r.negocio_nombre),
      esc(r.titular_nombre),
      esc(r.titular_identificador),
      esc(r.rol_titular),
      esc(r.formulario_origen),
      esc(r.acepto_terminos ? "SI" : "NO"),
      esc(r.acepto_privacidad ? "SI" : "NO"),
      esc(r.version_terminos),
      esc(r.version_privacidad),
      esc(r.metodo_aceptacion),
      esc(r.ip_origen),
      esc(r.user_agent),
      esc(r.hash_evidencia),
    ].join(","));
  });
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `evidencia_consentimientos_SIC_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast("Reporte probatorio CSV exportado para la SIC");
}

function cambiarTabConfig(tab) {
  cfgTabActual = tab || "perfil";
  const mapa = {
    perfil: "cfg-panel-perfil",
    horario: "cfg-panel-horario",
    portafolio: "cfg-panel-portafolio",
    enlace: "cfg-panel-enlace",
    password: "cfg-panel-password",
    tema: "cfg-panel-tema",
    legal: "cfg-panel-legal",
  };
  Object.entries(mapa).forEach(([k, id]) => $(id)?.classList.toggle("hidden", k !== cfgTabActual));
  document.querySelectorAll("#cfg-nav .cfg-nav-btn[data-cfg-tab]").forEach(b => {
    b.classList.toggle("active", b.dataset.cfgTab === cfgTabActual);
  });
  if (cfgTabActual === "legal") {
    cargarBitacoraLegalSIC();
  }
}

TurnixInits.push(() => {
  renderConfiguracion();

  // Navegación interna de Configuración
  $("cfg-nav").addEventListener("click", e => {
    const btn = e.target.closest("[data-cfg-tab]");
    if (!btn) return;
    cambiarTabConfig(btn.dataset.cfgTab);
  });
  $("btn-cfg-exportar-sic")?.addEventListener("click", exportarBitacoraSIC_CSV);

  // Subir foto en Editar perfil
  $("cfg-foto-btn").addEventListener("click", () => $("cfg-foto-file").click());
  $("cfg-foto-file").addEventListener("change", () => {
    const file = $("cfg-foto-file").files?.[0];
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
        if (typeof sincronizarAsistenteBackend === "function") sincronizarAsistenteBackend();
        aplicarIdentidadNegocio(user);
        renderConfiguracion();
        toast("Foto del perfil actualizada");
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });

  $("cfg-tel").addEventListener("input", e => {
    e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
  });

  // Sincronización inicial con el backend para que el Bot reconozca este número
  if (typeof sincronizarAsistenteBackend === "function") sincronizarAsistenteBackend();

  let waQrPollTimer = null;
  let waEstadoActual = "idle";

  async function actualizarEstadoBotLocal(mostrarCard = false) {
    const dig = ($("cfg-tel")?.value || "").replace(/\D/g, "").slice(0, 10);
    if (dig.length !== 10) return;
    try {
      const { data } = await TurnixApi.whatsapp.status(dig);
      const sess = data?.bot_session || {};
      const est = sess.estado || "idle";
      waEstadoActual = est;
      const card = $("cfg-wa-qr-card");
      const badge = $("cfg-wa-badge");
      const img = $("cfg-wa-qr-img");
      const msg = $("cfg-wa-qr-msg");
      const btnConn = $("btn-cfg-wa-connect");
      const btnDisc = $("btn-cfg-wa-disconnect");

      if (est === "connected") {
        // Una vez vinculado, ocultar completamente el panel de vinculación / QR y mostrar solo "WhatsApp vinculado"
        card?.classList.add("hidden");
        if (btnConn) {
          btnConn.textContent = "✓ WhatsApp vinculado";
          btnConn.classList.add("connected");
        }
        btnDisc?.classList.remove("hidden");
        return;
      }

      btnConn?.classList.remove("connected");

      if (est === "qr" && sess.qr) {
        card?.classList.remove("hidden");
        if (badge) {
          badge.textContent = "Escanea el QR";
          badge.classList.remove("connected");
        }
        if (btnConn) btnConn.textContent = "Escanea el QR para vincular";
        if (img) {
          img.src = sess.qr;
          img.classList.remove("hidden");
        }
        msg?.classList.add("hidden");
        btnDisc?.classList.add("hidden");
      } else if (est === "starting" || est === "restarting") {
        card?.classList.remove("hidden");
        if (badge) {
          badge.textContent = "Generando QR...";
          badge.classList.remove("connected");
        }
        if (btnConn) btnConn.textContent = "Vinculando WhatsApp...";
        img?.classList.add("hidden");
        if (msg) {
          msg.classList.remove("hidden");
          msg.textContent = `Preparando sesión de WhatsApp para +57 ${dig}... Espera unos segundos mientras aparece el código QR.`;
        }
        btnDisc?.classList.add("hidden");
      } else {
        if (mostrarCard) card?.classList.remove("hidden");
        else card?.classList.add("hidden");
        if (badge) {
          badge.textContent = "Sin vincular";
          badge.classList.remove("connected");
        }
        if (btnConn) btnConn.textContent = "Vincular WhatsApp";
        img?.classList.add("hidden");
        if (msg) {
          msg.classList.remove("hidden");
          msg.textContent = `Pulsa "Vincular WhatsApp" o "Generar nuevo QR" para vincular el WhatsApp +57 ${dig}.`;
        }
        btnDisc?.classList.add("hidden");
      }
    } catch (_) {}
  }

  async function solicitarAccionBotLocal(accion = "conectar") {
    if (accion === "conectar" && waEstadoActual === "connected") {
      toast("Tu WhatsApp ya está vinculado", "ok");
      return;
    }
    const dig = ($("cfg-tel")?.value || "").replace(/\D/g, "").slice(0, 10);
    if (dig.length !== 10) {
      $("cfg-tel")?.focus();
      return toast("Ingresa primero los 10 dígitos del WhatsApp de tu local");
    }
    user.telefono = `+57 ${dig}`;
    localStorage.setItem("turnix_user", JSON.stringify(user));
    localStorage.setItem("turnix_negocio", JSON.stringify(user));
    guardarStore();

    if (accion !== "desconectar") {
      $("cfg-wa-qr-card")?.classList.remove("hidden");
    }
    try {
      await TurnixApi.whatsapp.connect(dig, accion);
      await actualizarEstadoBotLocal(accion !== "desconectar");
      clearInterval(waQrPollTimer);
      waQrPollTimer = setInterval(() => actualizarEstadoBotLocal(false), 2500);
      if (accion === "conectar") toast(`Generando QR para el WhatsApp +57 ${dig}...`);
      else if (accion === "reiniciar") toast("Generando un nuevo código QR...");
      else if (accion === "desconectar") toast("WhatsApp del local desvinculado");
    } catch (_) {
      toast("No se pudo comunicar con el servidor del Bot", "warn");
    }
  }

  $("btn-cfg-wa-connect")?.addEventListener("click", () => solicitarAccionBotLocal("conectar"));
  $("btn-cfg-wa-refresh")?.addEventListener("click", () => solicitarAccionBotLocal("reiniciar"));
  $("btn-cfg-wa-disconnect")?.addEventListener("click", () => solicitarAccionBotLocal("desconectar"));

  $("btn-cfg-sys-bot")?.addEventListener("click", () => {
    const botSistemaNum = "573015454159";
    const negocio = user?.nombre || "mi negocio";
    const msg = encodeURIComponent(`Hola Bot Turnix, quiero consultar información de ${negocio}.`);
    window.open(`https://wa.me/${botSistemaNum}?text=${msg}`, "_blank", "noopener");
    toast("Abriendo Bot del sistema Turnix (+57 3015454159)");
  });

  setTimeout(() => {
    actualizarEstadoBotLocal(false);
    clearInterval(waQrPollTimer);
    waQrPollTimer = setInterval(() => actualizarEstadoBotLocal(false), 2500);
  }, 700);

  // Guardar Editar Perfil
  $("cfg-panel-perfil").addEventListener("submit", e => {
    e.preventDefault();
    // El nombre del negocio es inmutable una vez creada la cuenta
    if ($("cfg-nombre")) $("cfg-nombre").value = user.nombre || "";
    const email = $("cfg-email").value.trim();
    const ciudad = $("cfg-ciudad").value.trim();
    const telDig = $("cfg-tel").value.trim();

    if (!email) {
      $("cfg-email").focus();
      return toast("Escribe el correo electrónico");
    }

    const telAnterior = String(user.telefono || "").replace(/\D/g, "").slice(-10);
    user.email = email;
    user.ciudad = ciudad;
    user.direccion = ($("cfg-direccion")?.value || "").trim();
    if (telDig) user.telefono = `+57 ${telDig}`;

    store.configuracion.instagram = $("cfg-ig").value.trim();
    store.configuracion.tiktok = $("cfg-tiktok").value.trim();
    store.configuracion.facebook = $("cfg-fb").value.trim();

    localStorage.setItem("turnix_user", JSON.stringify(user));
    localStorage.setItem("turnix_negocio", JSON.stringify(user));
    guardarStore();
    aplicarIdentidadNegocio(user);
    renderConfiguracion();
    toast("Cambios de perfil guardados correctamente");
    if (telDig.length === 10 && telDig !== telAnterior) {
      solicitarAccionBotLocal("conectar");
    } else if (telDig.length === 10) {
      actualizarEstadoBotLocal(false);
    }
  });

  // Controles de Turno mañana / Turno tarde en Configuración → Horario
  $("cfg-turno-manana")?.addEventListener("change", e => {
    cfgTurnosState.mananaActiva = e.target.checked;
    renderTurnosConfigUI();
  });
  $("cfg-turno-tarde")?.addEventListener("change", e => {
    cfgTurnosState.tardeActiva = e.target.checked;
    renderTurnosConfigUI();
  });
  $("cfg-panel-horario")?.addEventListener("click", e => {
    const btn = e.target.closest("[data-cfg-picker][data-step]");
    if (!btn) return;
    const picker = cfgTurnosState[btn.dataset.cfgPicker];
    if (!picker) return;
    const [campo, deltaStr] = btn.dataset.step.split(":");
    const delta = Number(deltaStr);

    if (campo === "h") {
      let next = picker.h + delta;
      if (next > 12) next = 1;
      if (next < 1) next = 12;
      picker.h = next;
    } else if (campo === "m") {
      const mins = [0, 15, 30, 45];
      const idx = mins.indexOf(picker.m);
      const stepDir = delta > 0 ? 1 : -1;
      picker.m = mins[(idx + stepDir + mins.length) % mins.length];
    } else if (campo === "p") {
      picker.p = picker.p === "AM" ? "PM" : "AM";
    }
    renderTurnosConfigUI();
  });

  // Guardar Horario
  $("btn-cfg-guardar-horario").addEventListener("click", () => {
    const dias = Array.from(document.querySelectorAll("#cfg-dias-grid input[type='checkbox']:checked")).map(c => c.value);
    if (!dias.length) return toast("Selecciona al menos un día de atención");
    if (!cfgTurnosState.mananaActiva && !cfgTurnosState.tardeActiva) {
      return toast("Activa al menos un turno (mañana o tarde)");
    }
    store.configuracion.diasAtencion = dias;
    store.configuracion.turnos = JSON.parse(JSON.stringify(cfgTurnosState));
    const iniObj = cfgTurnosState.mananaActiva ? cfgTurnosState.mananaIni : cfgTurnosState.tardeIni;
    const finObj = cfgTurnosState.tardeActiva ? cfgTurnosState.tardeFin : cfgTurnosState.mananaFin;
    store.configuracion.horaAbre = fmtObjAHora12(iniObj);
    store.configuracion.horaCierra = fmtObjAHora12(finObj);
    guardarStore();
    renderTodo();
    toast("Horario de atención guardado");
  });

  // Portafolio (0/8)
  $("cfg-port-grid").addEventListener("click", e => {
    if (e.target.closest("[data-cfg-port-add]")) {
      if ((store.configuracion.portafolio || []).length >= 8) {
        return toast("Has alcanzado el límite máximo de 8 fotos en el portafolio");
      }
      $("cfg-port-file").value = "";
      $("cfg-port-file").click();
      return;
    }
    const del = e.target.closest("[data-cfg-port-del]");
    if (del) {
      store.configuracion.portafolio.splice(Number(del.dataset.cfgPortDel), 1);
      guardarStore();
      renderPortafolioConfig();
      toast("Foto eliminada del portafolio");
    }
  });

  $("cfg-port-file").addEventListener("change", () => {
    const file = $("cfg-port-file").files?.[0];
    if (!file) return;
    if ((store.configuracion.portafolio || []).length >= 8) {
      return toast("Máximo 8 fotos permitidas en el portafolio");
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 460;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        const min = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - min) / 2, (img.height - min) / 2, min, min, 0, 0, size, size);
        store.configuracion.portafolio ||= [];
        store.configuracion.portafolio.push(canvas.toDataURL("image/jpeg", 0.82));
        guardarStore();
        renderPortafolioConfig();
        toast("Foto agregada al portafolio");
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });

  // Enlace de reservas en Configuración
  $("btn-cfg-copiar-enlace").addEventListener("click", () => {
    navigator.clipboard?.writeText($("cfg-enlace-url").value);
    toast("Enlace de reservas copiado al portapapeles");
  });

  $("btn-cfg-compartir-enlace").addEventListener("click", () => {
    const url = $("cfg-enlace-url").value;
    if (navigator.share) {
      navigator.share({ title: user.nombre || "Turnix", text: "Agenda tu cita aquí:", url }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(url);
      toast("Enlace copiado para compartir");
    }
  });

  $("btn-cfg-wa-enlace").addEventListener("click", () => {
    const url = $("cfg-enlace-url").value;
    const msg = encodeURIComponent(`¡Hola! Agenda tu cita en ${user.nombre || "nuestro estudio"} aquí: ${url}`);
    window.open(`https://wa.me/?text=${msg}`, "_blank", "noopener");
  });

  $("cfg-enl-confirm-mode").addEventListener("click", e => {
    const card = e.target.closest("[data-conf-mode]");
    if (!card) return;
    store.configuracion.modoConfirmacionEnlace = card.dataset.confMode;
    document.querySelectorAll("#cfg-enl-confirm-mode [data-conf-mode]").forEach(b => b.classList.toggle("active", b === card));
  });

  $("btn-cfg-guardar-enlace").addEventListener("click", () => {
    store.configuracion.mostrarPrecioEnlace = $("cfg-enl-mostrar-precio").checked;
    guardarStore();
    toast("Configuración de enlace de reservas guardada");
  });

  // Cambiar contraseña
  $("cfg-panel-password").addEventListener("submit", e => {
    e.preventDefault();
    const act = $("cfg-pass-actual").value;
    const n1 = $("cfg-pass-nueva").value;
    const n2 = $("cfg-pass-confirm").value;
    if (!act) return toast("Ingresa tu contraseña actual");
    if (n1.length < 6) return toast("La nueva contraseña debe tener al menos 6 caracteres");
    if (n1 !== n2) return toast("Las contraseñas nuevas no coinciden");
    $("cfg-pass-actual").value = "";
    $("cfg-pass-nueva").value = "";
    $("cfg-pass-confirm").value = "";
    toast("Contraseña actualizada correctamente");
  });

  // Configurar tema
  $("cfg-apariencia-btns").addEventListener("click", e => {
    const btn = e.target.closest("[data-apariencia]");
    if (!btn) return;
    store.configuracion.apariencia = btn.dataset.apariencia;
    guardarStore();
    aplicarTemaConfig();
    toast("Apariencia actualizada");
  });

  $("cfg-colores-list").addEventListener("click", e => {
    const card = e.target.closest("[data-color-tema]");
    if (!card) return;
    store.configuracion.colorTema = card.dataset.colorTema;
    guardarStore();
    aplicarTemaConfig();
    toast("Color del tema aplicado");
  });

  // Cerrar sesión desde Configuración y desde el menú lateral
  const cerrarSesionTurnix = async () => {
    if (typeof cajaCerradaHoy === "function" && !cajaCerradaHoy()) {
      const irACierre = typeof confirmarTurnix === "function"
        ? await confirmarTurnix({
            titulo: "Cierre de caja pendiente",
            mensaje: "No puedes cerrar sesión sin hacer primero el cierre de caja diario de hoy.",
            textoOk: "Ir a Cierre de caja",
            icono: "lock",
          })
        : true;
      if (irACierre) {
        if (typeof irAVista === "function") irAVista("finanzas");
        if (typeof abrirSubFinanzas === "function") abrirSubFinanzas("cierre");
      }
      return;
    }

    const confirmarSalida = typeof confirmarTurnix === "function"
      ? await confirmarTurnix({
          titulo: "¿Cerrar sesión?",
          mensaje: "La caja de hoy ya está cerrada. ¿Seguro que deseas salir de Turnix?",
          textoOk: "Sí, cerrar sesión",
          icono: "logout",
        })
      : true;
    if (!confirmarSalida) return;

    sessionStorage.removeItem("turnix_logged_in");
    localStorage.removeItem("turnix_user");
    location.href = "/";
  };
  $("cfg-btn-logout").addEventListener("click", cerrarSesionTurnix);
  $("logout").addEventListener("click", cerrarSesionTurnix);

  // Cerrar modales con [data-close]
  document.querySelectorAll("[data-close]").forEach(btn => {
    btn.addEventListener("click", () => $(btn.dataset.close)?.classList.add("hidden"));
  });

  // Chatbot flotante + Voz femenina + Activación "Hey Turnix"
  let recActiva = null;
  let wakeActivo = false;
  let recWake = null;

  const setEstadoBot = txt => {
    if ($("voice-status")) $("voice-status").textContent = txt;
  };

  const iniciarEscuchaVoz = () => {
    $("voice-card")?.classList.remove("hidden");
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      agregarMensajeChat("Tu navegador no soporta dictado por micrófono. Escribe tu pregunta abajo o usa una opción rápida.", "bot");
      $("voice-input")?.focus();
      return;
    }

    if (recActiva) {
      try { recActiva.abort(); } catch (_) {}
      recActiva = null;
    }

    const rec = new SR();
    recActiva = rec;
    rec.lang = "es-CO";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    $("btn-voz")?.classList.add("listening");
    $("voice-mic-btn")?.classList.add("listening");
    setEstadoBot("Escuchando tu pregunta...");

    rec.onresult = ev => {
      const txt = ev.results?.[0]?.[0]?.transcript || "";
      if (txt) responderComandoVoz(txt);
    };
    rec.onerror = ev => {
      setEstadoBot('En línea · Di "Hey Turnix"');
      const err = ev?.error || "";
      if (err === "aborted") return;

      let aviso = "No se pudo capturar el audio del micrófono. Escribe tu pregunta abajo y te respondo al instante.";
      if (err === "not-allowed" || err === "audio-capture") {
        aviso = "Activa el permiso del micrófono en tu navegador o escribe tu pregunta aquí abajo.";
      } else if (err === "network" || err === "service-not-allowed") {
        aviso = "Tu navegador (como Brave) bloquea el dictado por voz en la nube. Escribe tu pregunta abajo y te responderé con voz femenina.";
      } else if (err === "no-speech") {
        aviso = "No te escuché. Presiona 🎙️ para intentar de nuevo o escribe tu pregunta abajo.";
      }
      agregarMensajeChat(aviso, "bot");
      $("voice-input")?.focus();
    };
    rec.onend = () => {
      recActiva = null;
      $("btn-voz")?.classList.remove("listening");
      $("voice-mic-btn")?.classList.remove("listening");
      setEstadoBot(wakeActivo ? 'Escuchando "Hey Turnix"...' : 'En línea · Di "Hey Turnix"');
    };
    try {
      rec.start();
    } catch (_) {
      recActiva = null;
      setEstadoBot('En línea · Di "Hey Turnix"');
      $("voice-input")?.focus();
    }
  };

  const toggleWakeHeyTurnix = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      $("voice-card")?.classList.remove("hidden");
      agregarMensajeChat('Tu navegador no soporta escucha continua. Escribe "Hey Turnix" + tu pregunta abajo.', "bot");
      return;
    }

    wakeActivo = !wakeActivo;
    $("voice-wake-btn")?.classList.toggle("active", wakeActivo);

    if (!wakeActivo) {
      if (recWake) { try { recWake.abort(); } catch (_) {} recWake = null; }
      setEstadoBot('En línea · Di "Hey Turnix"');
      return;
    }

    const iniciarLoopWake = () => {
      if (!wakeActivo) return;
      const rec = new SR();
      recWake = rec;
      rec.lang = "es-CO";
      rec.continuous = true;
      rec.interimResults = false;
      setEstadoBot('Escuchando "Hey Turnix"...');

      rec.onresult = ev => {
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          if (!ev.results[i].isFinal) continue;
          const frase = ev.results[i][0]?.transcript || "";
          const norm = normalizarTextoVoz(frase);
          if (/\b(hey|ei|hay|oye|hola)\s+turnix\b/.test(norm)) {
            $("voice-card")?.classList.remove("hidden");
            responderComandoVoz(frase);
          }
        }
      };
      rec.onerror = ev => {
        const err = ev?.error || "";
        if (err === "network" || err === "service-not-allowed" || err === "not-allowed") {
          wakeActivo = false;
          $("voice-wake-btn")?.classList.remove("active");
          setEstadoBot('En línea · Di "Hey Turnix"');
          agregarMensajeChat('Este navegador bloquea la escucha continua por micrófono. Puedes escribir "Hey Turnix" + tu pregunta aquí abajo.', "bot");
        }
      };
      rec.onend = () => {
        if (wakeActivo) setTimeout(iniciarLoopWake, 250);
      };
      try { rec.start(); } catch (_) {}
    };

    iniciarLoopWake();
  };

  $("close-voice").addEventListener("click", () => {
    $("voice-card").classList.add("hidden");
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  });

  // Al hacer clic en el botón Voz de la barra superior, abre/cierra el chatbot flotante
  $("btn-voz").addEventListener("click", () => {
    const card = $("voice-card");
    const abrir = card?.classList.contains("hidden");
    card?.classList.toggle("hidden", !abrir);
    if (abrir) {
      setTimeout(() => $("voice-input")?.focus(), 40);
    }
  });

  $("voice-mic-btn")?.addEventListener("click", iniciarEscuchaVoz);
  $("voice-wake-btn")?.addEventListener("click", toggleWakeHeyTurnix);

  $("voice-form")?.addEventListener("submit", e => {
    e.preventDefault();
    const q = ($("voice-input")?.value || "").trim();
    if (!q) return $("voice-input")?.focus();
    responderComandoVoz(q);
  });

  $("voice-chips")?.addEventListener("click", e => {
    const chip = e.target.closest("[data-vq]");
    if (chip) responderComandoVoz(chip.dataset.vq);
  });

  $("btn-soporte").addEventListener("click", () => {
    const numSoporte = "573015454159";
    const negocio = user?.nombre || "mi negocio";
    const msg = encodeURIComponent(`Hola Soporte Turnix 👋, necesito ayuda con mi cuenta (${negocio}).`);
    window.open(`https://wa.me/${numSoporte}?text=${msg}`, "_blank", "noopener");
    toast("Abriendo soporte Turnix por WhatsApp (3015454159)");
  });
  $("btn-notif").addEventListener("click", e => {
    e.stopPropagation();
    const panel = $("notif-panel");
    if (typeof renderPanelNotificaciones === "function") renderPanelNotificaciones();
    if (panel) {
      panel.classList.toggle("hidden");
    }
  });

  // ===== Excepciones de horario y Días no laborables =====
  const MESES_CFG = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
  ];
  const hoyIsoCfg = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  function renderListaEspecialesHorario() {
    const wrap = $("cfg-hor-especiales-list");
    if (!wrap) return;
    const excs = store.configuracion?.excepcionesHorario || [];
    const nolabs = store.configuracion?.diasNoLaborables || [];
    if (!excs.length && !nolabs.length) {
      wrap.innerHTML = "";
      return;
    }
    const fmtT = t => `${t?.h ?? 8}:${String(t?.m ?? 0).padStart(2, "0")} ${t?.p || "AM"}`;
    const itemsHtml = [
      ...excs.map((ex, idx) => {
        const turnosTxt = [
          ex.turnos?.mananaActiva ? `${fmtT(ex.turnos.mananaIni)} – ${fmtT(ex.turnos.mananaFin)}` : "",
          ex.turnos?.tardeActiva ? `${fmtT(ex.turnos.tardeIni)} – ${fmtT(ex.turnos.tardeFin)}` : "",
        ].filter(Boolean).join(" / ") || "Sin horario";
        const diasSemTxt = (ex.diasSemana || []).length ? `Todos los ${ex.diasSemana.join(", ")}` : "";
        const fechasTxt = (ex.fechas || []).join(", ");
        const tituloExc = [diasSemTxt, fechasTxt].filter(Boolean).join(" · ");
        const repTxt = ex.repetir && !diasSemTxt ? ` · Repite ${ex.repetir}` : "";
        return `
          <div class="cfg-hor-esp-item">
            <div>
              <strong>📅 Excepción: ${escapeHtml(tituloExc)}${repTxt}</strong>
              <small>${turnosTxt}${ex.motivo ? ` · ${escapeHtml(ex.motivo)}` : ""}</small>
            </div>
            <button type="button" class="cfg-hor-esp-del" data-del-exc="${idx}" title="Eliminar">✕</button>
          </div>`;
      }),
      ...nolabs.map((nl, idx) => {
        const repTxt = nl.repetir ? ` · Repite ${nl.repetir}` : "";
        return `
          <div class="cfg-hor-esp-item">
            <div>
              <strong>⊘ No laborable: ${(nl.fechas || []).join(", ")}${repTxt}</strong>
              <small>${nl.motivo ? escapeHtml(nl.motivo) : "Cerrado todo el día"}</small>
            </div>
            <button type="button" class="cfg-hor-esp-del" data-del-nolab="${idx}" title="Eliminar">✕</button>
          </div>`;
      }),
    ];
    wrap.innerHTML = itemsHtml.join("");
  }

  $("cfg-hor-especiales-list")?.addEventListener("click", e => {
    const bExc = e.target.closest("[data-del-exc]");
    if (bExc) {
      store.configuracion.excepcionesHorario.splice(Number(bExc.dataset.delExc), 1);
      guardarStore();
      renderListaEspecialesHorario();
      return toast("Excepción eliminada");
    }
    const bNl = e.target.closest("[data-del-nolab]");
    if (bNl) {
      store.configuracion.diasNoLaborables.splice(Number(bNl.dataset.delNolab), 1);
      guardarStore();
      renderListaEspecialesHorario();
      return toast("Día no laborable eliminado");
    }
  });

  function crearCalendarioMulti(prefix, onChange) {
    const hoy = new Date();
    let viewY = hoy.getFullYear();
    let viewM = hoy.getMonth();
    const selSet = new Set();

    const render = () => {
      const titleEl = $(`${prefix}-cal-title`);
      const daysEl = $(`${prefix}-cal-days`);
      if (!titleEl || !daysEl) return;
      titleEl.textContent = `${MESES_CFG[viewM]} ${viewY}`;
      const firstDay = new Date(viewY, viewM, 1).getDay();
      const totalDays = new Date(viewY, viewM + 1, 0).getDate();
      const minIso = hoyIsoCfg();
      let html = "";
      for (let i = 0; i < firstDay; i++) html += `<span></span>`;
      for (let d = 1; d <= totalDays; d++) {
        const iso = `${viewY}-${String(viewM + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const pasado = iso < minIso;
        const sel = selSet.has(iso);
        html += `<button type="button" class="cfg-cal-day-btn ${sel ? "selected" : ""}" data-cal-iso="${iso}" ${pasado ? "disabled" : ""}>${d}</button>`;
      }
      daysEl.innerHTML = html;
      if (onChange) onChange(Array.from(selSet).sort());
    };

    $(`${prefix}-cal-prev`)?.addEventListener("click", () => {
      viewM -= 1;
      if (viewM < 0) { viewM = 11; viewY -= 1; }
      render();
    });
    $(`${prefix}-cal-next`)?.addEventListener("click", () => {
      viewM += 1;
      if (viewM > 11) { viewM = 0; viewY += 1; }
      render();
    });
    $(`${prefix}-cal-days`)?.addEventListener("click", e => {
      const btn = e.target.closest("[data-cal-iso]");
      if (!btn || btn.disabled) return;
      const iso = btn.dataset.calIso;
      if (selSet.has(iso)) selSet.delete(iso);
      else selSet.add(iso);
      render();
    });

    return {
      reset() {
        selSet.clear();
        const n = new Date();
        viewY = n.getFullYear();
        viewM = n.getMonth();
        render();
      },
      getFechas() {
        return Array.from(selSet).sort();
      },
    };
  }

  // Modal Excepción
  let excTurnos = {
    mananaActiva: true,
    mananaIni: { h: 8, m: 0, p: "AM" },
    mananaFin: { h: 12, m: 0, p: "PM" },
    tardeActiva: true,
    tardeIni: { h: 2, m: 0, p: "PM" },
    tardeFin: { h: 6, m: 0, p: "PM" },
  };
  const renderExcTurnosUI = () => {
    const map = [
      ["exc-tm-ini", excTurnos.mananaIni],
      ["exc-tm-fin", excTurnos.mananaFin],
      ["exc-tt-ini", excTurnos.tardeIni],
      ["exc-tt-fin", excTurnos.tardeFin],
    ];
    map.forEach(([id, t]) => {
      if ($(`${id}-h`)) $(`${id}-h`).textContent = t.h;
      if ($(`${id}-m`)) $(`${id}-m`).textContent = String(t.m).padStart(2, "0");
      if ($(`${id}-p`)) $(`${id}-p`).textContent = t.p;
    });
    if ($("exc-turno-manana")) $("exc-turno-manana").checked = excTurnos.mananaActiva;
    if ($("exc-turno-tarde")) $("exc-turno-tarde").checked = excTurnos.tardeActiva;
    $("exc-manana-times")?.classList.toggle("disabled", !excTurnos.mananaActiva);
    $("exc-tarde-times")?.classList.toggle("disabled", !excTurnos.tardeActiva);
    if (typeof habilitarEscrituraTurnos === "function") {
      habilitarEscrituraTurnos("exc-", () => excTurnos, renderExcTurnosUI);
    }
  };

  $("modal-cfg-excepcion")?.addEventListener("click", e => {
    const btn = e.target.closest("[data-exc-picker]");
    if (!btn) return;
    const key = btn.dataset.excPicker;
    const [campo, deltaStr] = (btn.dataset.step || "").split(":");
    const delta = Number(deltaStr);
    const t = excTurnos[key];
    if (!t) return;
    if (campo === "h") {
      t.h += delta;
      if (t.h > 12) t.h = 1;
      if (t.h < 1) t.h = 12;
    } else if (campo === "m") {
      t.m = (t.m + delta + 60) % 60;
    } else if (campo === "p") {
      t.p = t.p === "AM" ? "PM" : "AM";
    }
    renderExcTurnosUI();
  });
  $("exc-turno-manana")?.addEventListener("change", e => {
    excTurnos.mananaActiva = e.target.checked;
    renderExcTurnosUI();
  });
  $("exc-turno-tarde")?.addEventListener("change", e => {
    excTurnos.tardeActiva = e.target.checked;
    renderExcTurnosUI();
  });

  // Radio-like behavior for repeat checkboxes
  document.querySelectorAll('input[name="exc-rep"]').forEach(cb => {
    cb.addEventListener("change", () => {
      if (cb.checked) {
        document.querySelectorAll('input[name="exc-rep"]').forEach(o => { if (o !== cb) o.checked = false; });
      }
    });
  });
  document.querySelectorAll('input[name="nolab-rep"]').forEach(cb => {
    cb.addEventListener("change", () => {
      if (cb.checked) {
        document.querySelectorAll('input[name="nolab-rep"]').forEach(o => { if (o !== cb) o.checked = false; });
      }
    });
  });

  const calExc = crearCalendarioMulti("exc");
  const calNoLab = crearCalendarioMulti("nolab", fechas => {
    const el = $("nolab-sel-summary");
    if (!el) return;
    el.textContent = fechas.length
      ? `${fechas.length} ${fechas.length === 1 ? "día seleccionado" : "días seleccionados"}: ${fechas.slice(0, 3).join(", ")}${fechas.length > 3 ? "…" : ""}`
      : "Ningún día seleccionado";
  });

  const excDiasSet = new Set();
  $("exc-days-pills")?.addEventListener("click", e => {
    const btn = e.target.closest("[data-exc-dow]");
    if (!btn) return;
    const dia = btn.dataset.excDow;
    if (excDiasSet.has(dia)) excDiasSet.delete(dia);
    else excDiasSet.add(dia);
    btn.classList.toggle("active", excDiasSet.has(dia));
  });

  $("btn-cfg-add-excepcion")?.addEventListener("click", () => {
    calExc.reset();
    excDiasSet.clear();
    document.querySelectorAll("#exc-days-pills [data-exc-dow]").forEach(b => b.classList.remove("active"));
    excTurnos = {
      mananaActiva: true,
      mananaIni: { h: 8, m: 0, p: "AM" },
      mananaFin: { h: 12, m: 0, p: "PM" },
      tardeActiva: true,
      tardeIni: { h: 2, m: 0, p: "PM" },
      tardeFin: { h: 6, m: 0, p: "PM" },
    };
    renderExcTurnosUI();
    document.querySelectorAll('input[name="exc-rep"]').forEach(o => { o.checked = false; });
    if ($("exc-motivo")) $("exc-motivo").value = "";
    $("modal-cfg-excepcion")?.classList.remove("hidden");
  });

  $("btn-cfg-add-nolab")?.addEventListener("click", () => {
    calNoLab.reset();
    if ($("nolab-chk-marcar")) $("nolab-chk-marcar").checked = true;
    document.querySelectorAll('input[name="nolab-rep"]').forEach(o => { o.checked = false; });
    if ($("nolab-motivo")) $("nolab-motivo").value = "";
    $("modal-cfg-nolab")?.classList.remove("hidden");
  });

  $("btn-exc-guardar")?.addEventListener("click", () => {
    const fechas = calExc.getFechas();
    const diasSemana = Array.from(excDiasSet);
    if (!fechas.length && !diasSemana.length) {
      return toast("Selecciona al menos un día en el calendario o un día de la semana (Lun–Dom)", "warn");
    }
    if (!excTurnos.mananaActiva && !excTurnos.tardeActiva) {
      return toast("Activa al menos un turno (mañana o tarde) o usa 'Añadir no laborable'", "warn");
    }
    const repEl = document.querySelector('input[name="exc-rep"]:checked');
    const repetir = repEl ? repEl.value : (diasSemana.length ? "semanal" : "");
    store.configuracion.excepcionesHorario ||= [];
    store.configuracion.excepcionesHorario.push({
      id: `exc-${Date.now()}`,
      fechas,
      diasSemana,
      turnos: JSON.parse(JSON.stringify(excTurnos)),
      repetir,
      motivo: ($("exc-motivo")?.value || "").trim(),
    });
    guardarStore();
    renderListaEspecialesHorario();
    $("modal-cfg-excepcion")?.classList.add("hidden");
    toast("Excepción de horario guardada");
  });

  $("btn-nolab-guardar")?.addEventListener("click", () => {
    const fechas = calNoLab.getFechas();
    if (!fechas.length) return toast("Selecciona al menos un día no laborable en el calendario", "warn");
    const repEl = document.querySelector('input[name="nolab-rep"]:checked');
    store.configuracion.diasNoLaborables ||= [];
    store.configuracion.diasNoLaborables.push({
      id: `nl-${Date.now()}`,
      fechas,
      repetir: repEl ? repEl.value : "",
      motivo: ($("nolab-motivo")?.value || "").trim(),
    });
    guardarStore();
    renderListaEspecialesHorario();
    $("modal-cfg-nolab")?.classList.add("hidden");
    toast("Días no laborables guardados");
  });

  renderListaEspecialesHorario();
});

