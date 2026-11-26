// =========================================================================
let guiaActiva = true;

function parseHora12AMinutos(txt, defH) {
  const m = String(txt || "").trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return defH * 60;
  let h = Number(m[1]);
  const mins = Number(m[2]);
  const p = (m[3] || "").toUpperCase();
  if (p === "PM" && h < 12) h += 12;
  if (p === "AM" && h === 12) h = 0;
  return h * 60 + mins;
}

function obtenerRangoHorarioNegocio() {
  const cfg = store.configuracion || {};
  const iniMin = parseHora12AMinutos(cfg.horaAbre || "08:00 AM", 8);
  const finMin = Math.max(iniMin + 60, parseHora12AMinutos(cfg.horaCierra || "08:00 PM", 20));
  const horaIni = Math.floor(iniMin / 60);
  const horaFin = Math.min(24, Math.ceil(finMin / 60));
  return { iniMin, finMin, horaIni, horaFin };
}

function nombreDiaSemanaCortoYLargo(iso) {
  const [y, m, d] = (iso || hoyISO()).split("-").map(Number);
  const idx = new Date(y, m - 1, d).getDay(); // 0=Dom .. 6=Sab
  const cortos = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  const largos = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  return { corto: cortos[idx], largo: largos[idx] };
}

function turnoAMinutos(t) {
  if (!t) return 0;
  let h24 = Number(t.h) % 12;
  if (t.p === "PM") h24 += 12;
  return h24 * 60 + Number(t.m || 0);
}

function coincideReglaHorarioAgenda(item, iso, diaLargo) {
  if (!item) return false;
  if (Array.isArray(item.diasSemana) && item.diasSemana.includes(diaLargo)) return true;
  const fechas = item.fechas || [];
  if (fechas.includes(iso)) return true;
  const rep = item.repetir || "";
  if (!rep) return false;
  const [y2, m2, d2] = String(iso || "").split("-").map(Number);
  const dow2 = new Date(y2, m2 - 1, d2).getDay();
  return fechas.some(f => {
    const [y1, m1, d1] = String(f).split("-").map(Number);
    if (rep === "anual") return m1 === m2 && d1 === d2;
    if (rep === "mensual") return d1 === d2;
    if (rep === "semanal") return new Date(y1, m1 - 1, d1).getDay() === dow2;
    return false;
  });
}

function obtenerEstadoDisponibilidad(espNombre, fechaIso, horaIni, horaFin) {
  const { corto, largo } = nombreDiaSemanaCortoYLargo(fechaIso);
  const cfg = store.configuracion || {};
  const esNoLab = (cfg.diasNoLaborables || []).some(nl => coincideReglaHorarioAgenda(nl, fechaIso, largo));
  if (esNoLab) {
    return { ok: false, tipo: "negocio", motivo: "Este día está marcado como no laborable." };
  }
  const excDia = (cfg.excepcionesHorario || []).find(ex => coincideReglaHorarioAgenda(ex, fechaIso, largo));
  const diasNeg = cfg.diasAtencion;
  if (!excDia && Array.isArray(diasNeg) && diasNeg.length && !diasNeg.includes(largo)) {
    return { ok: false, tipo: "negocio", motivo: `El negocio tiene descanso los días ${largo}.` };
  }

  const ini = aMinutos(horaIni);
  const fin = aMinutos(horaFin || sumarMinutos(horaIni, 30));
  const trNeg = excDia?.turnos || cfg.turnos;
  if (trNeg) {
    const enMNeg = trNeg.mananaActiva && ini >= turnoAMinutos(trNeg.mananaIni) && fin <= turnoAMinutos(trNeg.mananaFin);
    const enTNeg = trNeg.tardeActiva && ini >= turnoAMinutos(trNeg.tardeIni) && fin <= turnoAMinutos(trNeg.tardeFin);
    if (!enMNeg && !enTNeg) {
      return { ok: false, tipo: "negocio", motivo: excDia ? "Fuera del horario especial configurado para este día." : "El negocio está en horario de descanso o fuera de turno." };
    }
  } else {
    const { iniMin, finMin } = obtenerRangoHorarioNegocio();
    if (ini < iniMin || fin > finMin) {
      return { ok: false, tipo: "negocio", motivo: "Ese horario está fuera de la jornada de atención del negocio." };
    }
  }

  const esp = (store.especialistas || []).find(e => e.nombre === espNombre);
  if (esp) {
    if (Array.isArray(esp.diasLaborales) && esp.diasLaborales.length && !esp.diasLaborales.includes(corto)) {
      return { ok: false, tipo: "trabajador", motivo: `${esp.nombre} tiene descanso los días ${largo}.` };
    }
    if (esp.turnos) {
      const tr = esp.turnos;
      const enManana = tr.mananaActiva && ini >= turnoAMinutos(tr.mananaIni) && fin <= turnoAMinutos(tr.mananaFin);
      const enTarde = tr.tardeActiva && ini >= turnoAMinutos(tr.tardeIni) && fin <= turnoAMinutos(tr.tardeFin);
      if (!enManana && !enTarde) {
        return { ok: false, tipo: "trabajador", motivo: `${esp.nombre} está en horario de descanso o fuera de turno.` };
      }
    }
  }

  return { ok: true };
}

function especialistaOcupadoEnHorario(espNombre, fechaIso, horaIni, horaFin, excluirCitaId = null) {
  const ini = aMinutos(horaIni);
  const fin = aMinutos(horaFin || sumarMinutos(horaIni, 30));
  return (store.citas || []).find(c => {
    if (excluirCitaId && c.id === excluirCitaId) return false;
    if (c.estado === "cancelada" || c.fecha !== fechaIso || c.especialista !== espNombre) return false;
    const cIni = aMinutos(c.hora);
    const cFin = c.horaFin ? aMinutos(c.horaFin) : cIni + 45;
    return ini < cFin && fin > cIni;
  });
}

function buscarEspecialistasDisponibles(fechaIso, horaIni, horaFin, excluirNombre = "") {
  return (store.especialistas || [])
    .filter(e => e.activo !== false && e.nombre && e.nombre !== excluirNombre)
    .filter(e => {
      const disp = obtenerEstadoDisponibilidad(e.nombre, fechaIso, horaIni, horaFin);
      const ocup = especialistaOcupadoEnHorario(e.nombre, fechaIso, horaIni, horaFin);
      return disp.ok && !ocup;
    })
    .map(e => e.nombre);
}

function poblarOpcionesHora(selectEl, defVal) {
  const { iniMin, finMin } = obtenerRangoHorarioNegocio();
  const fechaSel = $("c-fecha")?.value || hoyISO();
  const espSel = $("c-especialista")?.value || "";
  const servNombre = $("c-servicio")?.value || "";
  const serv = obtenerCatalogoActivo().find(s => s.nombre === servNombre);
  const dur = serv?.duracion ? Number(serv.duracion) : 30;
  const esHoy = fechaSel === hoyISO();
  const ahora = new Date();
  const minAhora = ahora.getHours() * 60 + ahora.getMinutes();

  const disponibles = [];
  for (let mTot = iniMin; mTot + dur <= finMin; mTot += 30) {
    if (esHoy && mTot <= minAhora) continue;
    const hh = String(Math.floor(mTot / 60)).padStart(2, "0");
    const mm = String(mTot % 60).padStart(2, "0");
    const val = `${hh}:${mm}`;
    const finVal = sumarMinutos(val, dur);
    if (espSel) {
      const disp = obtenerEstadoDisponibilidad(espSel, fechaSel, val, finVal);
      if (!disp.ok) continue;
      if (especialistaOcupadoEnHorario(espSel, fechaSel, val, finVal)) continue;
    }
    disponibles.push(val);
  }

  // Si se abrió desde un clic en el calendario y esa hora exacta está libre, incluirla
  if (defVal && !disponibles.includes(defVal)) {
    const defM = aMinutos(defVal);
    if (defM >= iniMin && defM + dur <= finMin && (!esHoy || defM > minAhora)) {
      const finDef = sumarMinutos(defVal, dur);
      const libreDef = !espSel || (obtenerEstadoDisponibilidad(espSel, fechaSel, defVal, finDef).ok && !especialistaOcupadoEnHorario(espSel, fechaSel, defVal, finDef));
      if (libreDef) {
        disponibles.push(defVal);
        disponibles.sort();
      }
    }
  }

  if (!disponibles.length) {
    selectEl.innerHTML = `<option value="">Sin horarios disponibles</option>`;
    return;
  }

  const elegida = disponibles.includes(defVal) ? defVal : disponibles[0];
  selectEl.innerHTML = disponibles
    .map(val => `<option value="${val}" ${val === elegida ? "selected" : ""}>${fmtHora12(val)}</option>`)
    .join("");
}

function obtenerCatalogoActivo() {
  return (store.servicios || []).filter(s => s && s.nombre && s.activo !== false);
}

// Paleta de colores distintivos por Categoría en Agenda (inspirada en captura de referencia)
const PALETA_CATEGORIAS_AGENDA = [
  { bg: "#b8f171", text: "#1c3306", sub: "#2d4d0e", border: "#95d648", pill: "#1fb879" }, // Lima
  { bg: "#7dd3fc", text: "#0b2e47", sub: "#164b70", border: "#38bdf8", pill: "#1fb879" }, // Azul Cielo
  { bg: "#f7b8ff", text: "#42104a", sub: "#661c70", border: "#e879f9", pill: "#1fb879" }, // Rosa / Lila
  { bg: "#edc05b", text: "#3f2904", sub: "#614009", border: "#d9a436", pill: "#1fb879" }, // Mostaza / Ámbar
  { bg: "#6ee7b7", text: "#063825", sub: "#0f593d", border: "#34d399", pill: "#0d9488" }, // Menta
  { bg: "#fda4af", text: "#470f18", sub: "#6e1927", border: "#fb7185", pill: "#1fb879" }, // Coral
  { bg: "#c4b5fd", text: "#241159", sub: "#3b1e8c", border: "#a78bfa", pill: "#1fb879" }, // Lavanda
  { bg: "#fdba74", text: "#451d05", sub: "#6b2f0b", border: "#fb923c", pill: "#1fb879" }, // Durazno
];

function obtenerMapaColoresAgenda() {
  const srvs = store.servicios || [];
  const catsUnicas = [];
  srvs.forEach(s => {
    const cat = String(s?.categoria || "SERVICIOS").trim().toUpperCase();
    if (cat && !catsUnicas.includes(cat)) catsUnicas.push(cat);
  });
  // Si el negocio tiene varias categorías, asignar un color fijo a cada categoría;
  // si solo tiene 1 categoría genérica, asignar un color diferente a cada servicio y categoría
  const usarPorServicio = catsUnicas.length <= 1 && srvs.length > 1;
  const mapa = new Map();
  if (usarPorServicio) {
    srvs.forEach((s, idx) => {
      const key = String(s?.nombre || "").trim().toUpperCase();
      if (key && !mapa.has(key)) {
        mapa.set(key, {
          label: s.categoria && String(s.categoria).toUpperCase() !== "SERVICIOS" ? `${s.categoria} · ${s.nombre}` : s.nombre,
          pal: PALETA_CATEGORIAS_AGENDA[idx % PALETA_CATEGORIAS_AGENDA.length],
        });
      }
    });
  } else {
    catsUnicas.forEach((cat, idx) => {
      mapa.set(cat, {
        label: cat,
        pal: PALETA_CATEGORIAS_AGENDA[idx % PALETA_CATEGORIAS_AGENDA.length],
      });
    });
  }
  return { mapa, usarPorServicio };
}

function obtenerColorCategoriaCita(cita) {
  const { mapa, usarPorServicio } = obtenerMapaColoresAgenda();
  const srvNom = String(cita?.servicio || "").trim();
  const srvObj = (store.servicios || []).find(s => String(s?.nombre || "").trim().toLowerCase() === srvNom.toLowerCase());
  const catNom = String(srvObj?.categoria || cita?.categoria || "SERVICIOS").trim().toUpperCase();
  const key = usarPorServicio ? srvNom.toUpperCase() : catNom;
  if (mapa.has(key)) {
    return { categoria: catNom, ...mapa.get(key).pal };
  }
  // Hash determinístico si es un servicio/categoría no listado en el catálogo actual
  const seed = (key || "SERVICIOS").split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return {
    categoria: catNom,
    ...PALETA_CATEGORIAS_AGENDA[seed % PALETA_CATEGORIAS_AGENDA.length],
  };
}

function renderLeyendaCategoriasAgenda() {
  const el = $("cal-categorias-legend");
  if (!el) return;
  const { mapa } = obtenerMapaColoresAgenda();
  if (!mapa.size) {
    el.innerHTML = `<div class="cal-cat-legend-item"><span class="cal-cat-dot" style="background:#b8f171"></span><span>Servicios</span></div>`;
    return;
  }
  el.innerHTML = [...mapa.values()]
    .map(item => `
      <div class="cal-cat-legend-item">
        <span class="cal-cat-dot" style="background:${item.pal.bg};border-color:${item.pal.border}"></span>
        <span>${escapeHtml(item.label)}</span>
      </div>
    `)
    .join("");
}

function actualizarHoraFinAutomatica() {
  const horaInicio = $("c-hora").value || "20:00";
  const servNombre = $("c-servicio").value;
  const serv = obtenerCatalogoActivo().find(s => s.nombre === servNombre);
  const duracion = serv?.duracion ? Number(serv.duracion) : 60;
  const horaFin = sumarMinutos(horaInicio, duracion);

  $("c-hora-fin").innerHTML = `<option value="${horaFin}" selected>${fmtHora12(horaFin)}</option>`;
  $("c-hora-fin").value = horaFin;
  $("c-duracion-badge").textContent = serv ? `${duracion} min` : "Auto";
}

function actualizarGuiaModalCita() {
  const servVal = $("c-servicio").value;
  const espVal = $("c-especialista").value;
  const cliVal = $("c-cliente-select").value;
  const esNuevoCli = cliVal === "__nuevo__";
  const nombreNuevo = $("c-cliente").value.trim();

  $("nc-box-servicio").classList.remove("guide-focus");
  $("nc-box-especialista").classList.remove("guide-focus");
  $("nc-box-cliente").classList.remove("guide-focus");

  const guide = $("nc-guide");
  if (!guiaActiva) {
    guide.classList.add("hidden");
  } else if (!servVal) {
    guide.classList.remove("hidden");
    $("nc-guide-text").textContent = "Elige el servicio de la cita.";
    $("nc-box-servicio").classList.add("guide-focus");
  } else if (!espVal) {
    guide.classList.remove("hidden");
    $("nc-guide-text").textContent = "Ahora selecciona el especialista disponible.";
    $("nc-box-especialista").classList.add("guide-focus");
  } else if (!cliVal || (esNuevoCli && !nombreNuevo)) {
    guide.classList.remove("hidden");
    $("nc-guide-text").textContent = "Por último, elige o registra al cliente.";
    $("nc-box-cliente").classList.add("guide-focus");
  } else {
    guide.classList.add("hidden");
  }

  const listo = Boolean(servVal && espVal && cliVal && (!esNuevoCli || nombreNuevo));
  $("btn-guardar-cita").disabled = !listo;
}

function refrescarEspecialistasSegunServicio() {
  const servNombre = $("c-servicio").value;
  const espSelect = $("c-especialista");
  const espBox = $("nc-box-especialista");

  if (!servNombre) {
    espSelect.innerHTML = `<option value="">Elige un servicio primero</option>`;
    espSelect.disabled = true;
    espBox.classList.add("disabled");
    actualizarGuiaModalCita();
    return;
  }

  const serv = obtenerCatalogoActivo().find(s => s.nombre === servNombre);
  actualizarHoraFinAutomatica();

  const todosEsp = store.especialistas.length
    ? store.especialistas.filter(e => e.activo !== false && e.nombre).map(e => e.nombre)
    : ["Especialista principal"];

  // Mostrar siempre todos los trabajadores activos que tenga el negocio
  const listaFinal = todosEsp.length ? todosEsp : store.especialistas.map(e => e.nombre).filter(Boolean);

  espSelect.disabled = false;
  espBox.classList.remove("disabled");
  espSelect.innerHTML = `<option value="">Seleccionar especialista</option>` +
    listaFinal.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");

  if (listaFinal.length === 1) {
    espSelect.value = listaFinal[0];
  }
  poblarOpcionesHora($("c-hora"), $("c-hora").value);
  actualizarHoraFinAutomatica();
  actualizarGuiaModalCita();
}

function abrirModalCita(conGuia = true) {
  if (typeof pruebaGratuitaVencida === "function" && pruebaGratuitaVencida()) {
    irAVista("suscripcion");
    if (typeof abrirModalActivarPlan === "function") abrirModalActivarPlan();
    toast("Tu prueba gratuita ha terminado. Activa tu plan para poder apartar citas.");
    return;
  }
  guiaActiva = !store.guiaCitaCompletada && store.citas.length === 0 && conGuia !== false;
  const fecha = inputFecha.value || hoyISO();
  $("c-fecha").value = fecha;
  $("c-fecha-texto").textContent = fmtFechaConDia(fecha);

  poblarOpcionesHora($("c-hora"), "20:00");

  const catalogo = obtenerCatalogoActivo();
  $("c-servicio").innerHTML = `<option value="">Seleccionar servicio u oferta</option>` +
    catalogo.map(s => `<option value="${escapeHtml(s.nombre)}">${escapeHtml(s.nombre)} (${money(s.precio)} · ${s.duracion} min)</option>`).join("");

  $("c-cliente-select").innerHTML = `<option value="">Seleccionar cliente</option>` +
    store.clientes.map(c => `<option value="${escapeHtml(c.nombre)}">${escapeHtml(c.nombre)}${c.telefono ? " · " + escapeHtml(c.telefono) : ""}</option>`).join("") +
    `<option value="__nuevo__">+ Registrar nuevo cliente</option>`;

  if ($("c-cortesia")) $("c-cortesia").checked = false;
  $("nc-nuevo-cliente-box").classList.add("hidden");
  $("c-cliente").value = "";
  $("c-tel").value = "";

  refrescarEspecialistasSegunServicio();
  poblarOpcionesHora($("c-hora"), $("c-hora").value);
  actualizarHoraFinAutomatica();
  actualizarGuiaModalCita();
  $("modal-cita").classList.remove("hidden");
}


// ===== Fecha y filtros del Panel de Citas =====
let inputFecha = null;
let inputBuscar = null;

function citasFiltradas() {
  inputFecha = inputFecha || $("filtro-fecha");
  inputBuscar = inputBuscar || $("buscar-cita");
  const fecha = inputFecha?.value || hoyISO();
  const q = (inputBuscar?.value || "").trim().toLowerCase();
  return store.citas
    .filter(c => (!fecha || c.fecha === fecha))
    .filter(c => !q || [c.cliente, c.servicio, c.especialista].some(v => (v || "").toLowerCase().includes(q)))
    .sort((a, b) => a.hora.localeCompare(b.hora));
}

function tarjetaCita(c) {
  const tieneOtrosEsp = (store.especialistas || []).filter(e => e.activo !== false).length > 1;
  const btnReasignar = (c.estado === "agendada" && tieneOtrosEsp)
    ? `<button class="mini-act" data-reasignar="${c.id}" title="Pasar esta cita a otro especialista">Pasar a otro</button>`
    : "";
  const btns = {
    agendada: `<button class="mini-act" data-move="${c.id}:progreso">Iniciar</button>${btnReasignar}<button class="mini-act danger" data-move="${c.id}:cancelada">Cancelar</button>`,
    progreso: `<button class="mini-act" data-move="${c.id}:completada">Completar</button>`,
    completada: `<button class="mini-act" data-move="${c.id}:pagada">Cobrar</button>`,
    pagada: c.metodoPago ? `<span class="mini-act" style="pointer-events:none;opacity:0.9;">Pago: ${escapeHtml(c.metodoPago)}</span>` : ``,
    cancelada: `<button class="mini-act" data-move="${c.id}:agendada">Reabrir</button>`,
  };
  const colCat = obtenerColorCategoriaCita(c);
  return `
    <div class="cita-card" style="border-left: 4px solid ${colCat.bg};">
      <div class="cita-top">
        <span>${fmtHora12(c.hora)}${c.horaFin ? " – " + fmtHora12(c.horaFin) : ""}</span>
        <span class="cita-cat-badge" style="background:${colCat.bg};color:${colCat.text};">${escapeHtml(colCat.categoria)}</span>
      </div>
      <div class="cita-client">${escapeHtml(c.cliente)}</div>
      <div class="cita-meta">${escapeHtml(c.servicio)} · ${escapeHtml(c.especialista)} · <strong>${c.cortesia ? "Cortesía ($0)" : money(c.precio)}</strong></div>
      ${btns[c.estado] ? `<div class="cita-actions">${btns[c.estado]}</div>` : ""}
    </div>`;
}

function aMinutos(hhmm) {
  const [h, m] = (hhmm || "00:00").split(":").map(Number);
  return (h * 60) + m;
}

function moverFecha(iso, deltaDias) {
  const [y, m, d] = (iso || hoyISO()).split("-").map(Number);
  const dt = new Date(y, m - 1, d + deltaDias);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

function obtenerEstadosActivosAgenda() {
  const checks = Array.from(document.querySelectorAll("#cal-filters-list input[type='checkbox']"));
  if (!checks.length) return new Set(["agendada", "progreso", "completada", "pagada", "cancelada"]);
  return new Set(checks.filter(cb => cb.checked).map(cb => String(cb.value || "").trim().toLowerCase()));
}

function actualizarContadoresFiltrosAgenda(lista) {
  const checks = document.querySelectorAll("#cal-filters-list .cal-filter-item");
  checks.forEach(lbl => {
    const cb = lbl.querySelector("input[type='checkbox']");
    if (!cb) return;
    const est = String(cb.value || "").trim().toLowerCase();
    const cnt = lista.filter(c => String(c.estado || "").trim().toLowerCase() === est).length;
    lbl.classList.toggle("is-off", !cb.checked);
    let badge = lbl.querySelector(".cal-filter-cnt");
    if (!badge) {
      badge = document.createElement("span");
      badge.className = "cal-filter-cnt";
      lbl.appendChild(badge);
    }
    badge.textContent = String(cnt);
  });
}

function renderAgendaGrid(lista) {
  const todosEsps = store.especialistas.length
    ? store.especialistas
    : [{ nombre: "Equipo" }];

  const filtroTrabSel = $("cal-filtro-trabajador");
  const prevTrab = filtroTrabSel.value;
  filtroTrabSel.innerHTML = `<option value="">Trabajadores</option>` +
    todosEsps.map(e => `<option value="${escapeHtml(e.nombre)}">${escapeHtml(e.nombre)}</option>`).join("");
  if (todosEsps.some(e => e.nombre === prevTrab)) filtroTrabSel.value = prevTrab;

  const trabajadoresVisibles = filtroTrabSel.value
    ? todosEsps.filter(e => e.nombre === filtroTrabSel.value)
    : todosEsps;

  const estadosActivos = obtenerEstadosActivosAgenda();
  actualizarContadoresFiltrosAgenda(lista);
  renderLeyendaCategoriasAgenda();
  const citasVisibles = lista.filter(c => estadosActivos.has(String(c.estado || "").trim().toLowerCase()));

  const gridCols = `64px repeat(${trabajadoresVisibles.length}, minmax(220px, 1fr))`;

  $("cal-workers-header").style.gridTemplateColumns = gridCols;
  $("cal-workers-header").innerHTML = `
    <div class="cal-tz-cell">GMT-05</div>
    ${trabajadoresVisibles.map(e => {
      const ini = (e.nombre || "E").trim()[0].toUpperCase();
      return `
        <div class="cal-worker-col-head">
          <div class="cal-worker-avatar">${escapeHtml(ini)}</div>
          <span>${escapeHtml(e.nombre)}</span>
        </div>
      `;
    }).join("")}
  `;

  const { iniMin, finMin, horaIni, horaFin } = obtenerRangoHorarioNegocio();
  const fechaCal = inputFecha.value || hoyISO();

  const horasAxis = [];
  for (let h = horaIni; h < horaFin; h++) {
    const h12 = h % 12 || 12;
    const suf = h >= 12 ? "PM" : "AM";
    horasAxis.push(`
      <div class="cal-hour-tick-group">
        <span class="cal-hour-main">${h12} ${suf}</span>
        <span class="cal-min-sub">${h12}:10</span>
        <span class="cal-min-sub">${h12}:20</span>
        <span class="cal-min-sub">${h12}:30</span>
        <span class="cal-min-sub">${h12}:40</span>
        <span class="cal-min-sub">${h12}:50</span>
      </div>
    `);
  }

  const esHoy = fechaCal === hoyISO();
  const ahora = new Date();
  const ahoraMin = ahora.getHours() * 60 + ahora.getMinutes();
  const mostrarNowLine = esHoy && ahoraMin >= horaIni * 60 && ahoraMin <= horaFin * 60;
  const nowTopPx = (ahoraMin - horaIni * 60) * 1.5;

  const lanesHtml = trabajadoresVisibles.map((esp, colIdx) => {
    const suyas = citasVisibles.filter(c =>
      c.especialista === esp.nombre || (colIdx === 0 && !trabajadoresVisibles.some(w => w.nombre === c.especialista))
    );

    let cells = "";
    for (let h = horaIni; h < horaFin; h++) {
      const hh = String(h).padStart(2, "0");
      let subs = "";
      for (let m = 0; m < 60; m += 10) {
        const mm = String(m).padStart(2, "0");
        const slotIni = `${hh}:${mm}`;
        const slotFin = sumarMinutos(slotIni, 10);
        const disp = obtenerEstadoDisponibilidad(esp.nombre, fechaCal, slotIni, slotFin);
        const fueraNeg = (h * 60 + m) < iniMin || (h * 60 + m) >= finMin;
        const esDescanso = !disp.ok || fueraNeg;
        subs += `<div class="cal-sub-slot${esDescanso ? " is-rest" : ""}" data-slot-hour="${slotIni}" data-slot-worker="${escapeHtml(esp.nombre)}" ${esDescanso ? `title="${escapeHtml(disp.motivo || "Horario de descanso")}"` : ""}></div>`;
      }
      cells += `<div class="cal-hour-cell">${subs}</div>`;
    }

    const eventos = suyas.map(c => {
      const ini = aMinutos(c.hora);
      const fin = c.horaFin ? aMinutos(c.horaFin) : ini + 45;
      const dur = Math.max(30, fin - ini);
      const top = Math.max(0, (ini - horaIni * 60) * 1.5);
      const height = dur * 1.5;
      const colCat = obtenerColorCategoriaCita(c);
      const horaFinStr = c.horaFin || sumarMinutos(c.hora, dur);
      const esOnline = c.origen === "enlace" || c.origen === "whatsapp";
      const icoOrigen = esOnline
        ? `<svg class="cal-ev-origin-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" title="Reserva en línea / WhatsApp"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>`
        : `<svg class="cal-ev-origin-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" title="Creada en el local"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1v-9.5Z"/></svg>`;
      const mostrarBarraPago = c.estado !== "cancelada";
      const actBtn = c.estado === "agendada"
        ? `<button type="button" class="cal-ev-act" data-move="${c.id}:progreso" title="Iniciar atención">Iniciar</button><button type="button" class="cal-ev-act ok" data-move="${c.id}:completada" title="Dar por terminado">Terminar ✓</button>`
        : c.estado === "progreso"
          ? `<button type="button" class="cal-ev-act ok" data-move="${c.id}:completada" title="Dar por terminado">Terminar ✓</button>`
          : c.estado === "completada"
            ? `<button type="button" class="cal-ev-act" data-move="${c.id}:pagada" title="Registrar cobro">Cobrar</button>`
            : "";
      return `
        <div class="cal-event-block st-${c.estado}${mostrarBarraPago ? " has-pay-strip" : ""}"
             style="top:${top}px;height:${height}px;--ev-bg:${colCat.bg};--ev-text:${colCat.text};--ev-sub:${colCat.sub};--ev-border:${colCat.border};"
             title="${escapeHtml(c.cliente)} · ${escapeHtml(c.servicio)} (${escapeHtml(colCat.categoria)}) · ${c.hora} - ${horaFinStr}">
          ${mostrarBarraPago ? `<div class="cal-ev-dollar-bar" title="${c.estado === "pagada" ? "Cita pagada" : money(c.precio)}">$</div>` : ""}
          <div class="cal-ev-content">
            <div class="cal-ev-top">
              <strong>${escapeHtml(c.cliente)}</strong>
              <div class="cal-ev-top-right">
                ${actBtn ? `<div class="cal-ev-actions">${actBtn}</div>` : ""}
                ${icoOrigen}
              </div>
            </div>
            <span class="cal-ev-srv">${escapeHtml(c.servicio)}</span>
            <small class="cal-ev-time">${escapeHtml(c.hora)} - ${escapeHtml(horaFinStr)}</small>
          </div>
        </div>
      `;
    }).join("");

    return `
      <div class="cal-worker-lane">
        ${cells}
        ${mostrarNowLine ? `<div class="cal-now-line" style="top:${nowTopPx}px;"></div>` : ""}
        ${eventos}
      </div>
    `;
  }).join("");

  const gridEl = $("timeline-list");
  gridEl.innerHTML = `<div class="cal-grid-canvas" style="grid-template-columns:${gridCols};"><div class="cal-time-axis">${horasAxis.join("")}</div>${lanesHtml}</div>`;
}

function renderKanban() {
  $("fecha-legible").textContent = fmtFechaLegible(inputFecha.value);
  $("agenda-fecha-label").textContent = fmtFechaLegible(inputFecha.value);
  const lista = citasFiltradas();
  const estadosActivos = obtenerEstadosActivosAgenda();
  const estados = ["agendada", "progreso", "completada", "pagada", "cancelada"];

  estados.forEach(est => {
    const items = estadosActivos.has(est)
      ? lista.filter(c => String(c.estado || "").trim().toLowerCase() === est)
      : [];
    $(`cnt-${est}`).textContent = items.length;
    const body = $(`col-${est}`);

    if (items.length) {
      body.innerHTML = items.map(tarjetaCita).join("");
    } else if (est === "agendada") {
      body.innerHTML = `
        <div class="empty-col">
          <div class="empty-cal">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
          </div>
          <p>No hay citas agendadas para este día.</p>
          <button type="button" id="empty-agendar">Agendar cita</button>
        </div>`;
      $("empty-agendar").onclick = () => abrirModalCita(true);
    } else {
      body.innerHTML = "";
    }
  });

  renderAgendaGrid(lista);
}


// Menú desplegable de vista ("Día", "Semana", "Mes", "Año", "Agenda", "4 días" + Fines de semana)
let vistaCalendarioActual = "dia";
let mostrarFinesSemana = true;

function toggleMenuVista(forzar) {
  const menu = $("cal-view-menu");
  const wrap = $("cal-view-dropdown");
  const abrir = typeof forzar === "boolean" ? forzar : menu.classList.contains("hidden");
  menu.classList.toggle("hidden", !abrir);
  wrap.classList.toggle("open", abrir);
  $("cal-view-btn").setAttribute("aria-expanded", String(abrir));
}

function seleccionarVistaCalendario(vista) {
  vistaCalendarioActual = vista;
  const optEl = document.querySelector(`.cal-view-opt[data-calview="${vista}"]`);
  if (!optEl) return;
  document.querySelectorAll(".cal-view-opt").forEach(el => el.classList.toggle("active", el === optEl));
  $("cal-view-label").textContent = optEl.querySelector("span").textContent;
  toggleMenuVista(false);
  toast(`Vista de calendario: ${$("cal-view-label").textContent}`);
}


function activarModoTablero() {
  $("btn-modo-tablero").classList.add("active");
  $("btn-modo-agenda").classList.remove("active");
  $("kanban-board").classList.remove("hidden");
  $("agenda-timeline").classList.add("hidden");
}

function activarModoAgenda() {
  $("btn-modo-agenda").classList.add("active");
  $("btn-modo-tablero").classList.remove("active");
  $("kanban-board").classList.add("hidden");
  $("agenda-timeline").classList.remove("hidden");
  renderAgendaGrid(citasFiltradas());
}


TurnixInits.push(() => {
inputFecha = $("filtro-fecha");
inputBuscar = $("buscar-cita");
if (inputFecha && !inputFecha.value) inputFecha.value = hoyISO();

$("c-fecha").addEventListener("change", e => {
  $("c-fecha-texto").textContent = fmtFechaConDia(e.target.value);
  poblarOpcionesHora($("c-hora"), $("c-hora").value);
  actualizarHoraFinAutomatica();
  actualizarGuiaModalCita();
});
$("c-hora").addEventListener("change", actualizarHoraFinAutomatica);
$("c-servicio").addEventListener("change", refrescarEspecialistasSegunServicio);
$("c-especialista").addEventListener("change", () => {
  poblarOpcionesHora($("c-hora"), $("c-hora").value);
  actualizarHoraFinAutomatica();
  actualizarGuiaModalCita();
});
$("c-cliente-select").addEventListener("change", () => {
  const esNuevo = $("c-cliente-select").value === "__nuevo__";
  $("nc-nuevo-cliente-box").classList.toggle("hidden", !esNuevo);
  if (esNuevo) $("c-cliente").focus();
  actualizarGuiaModalCita();
});
$("c-cliente").addEventListener("input", actualizarGuiaModalCita);
$("c-tel").addEventListener("input", e => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
});
$("nc-guide-skip").addEventListener("click", () => {
  guiaActiva = false;
  store.guiaCitaCompletada = true;
  guardarStore();
  actualizarGuiaModalCita();
});

function cobrarCitaConMetodo(cita) {
  if (!cita) return;
  const metodos = [
    {
      id: "Efectivo",
      label: "Efectivo",
      icon: `<span style="width:28px;height:28px;border-radius:8px;background:rgba(16,185,129,0.16);border:1px solid rgba(16,185,129,0.4);display:inline-flex;align-items:center;justify-content:center;flex:none;"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></svg></span>`,
    },
    {
      id: "Nequi",
      label: "Nequi",
      icon: `<span style="width:28px;height:28px;border-radius:8px;background:#200020;border:1px solid #da0081;display:inline-flex;align-items:center;justify-content:center;flex:none;"><svg width="17" height="17" viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="4" height="4" rx="1" fill="#da0081"/><path d="M7 19V7.5L16.5 19H20V5H16.5V14.2L8.5 5H7" fill="#ffffff"/></svg></span>`,
    },
    {
      id: "Daviplata",
      label: "Daviplata",
      icon: `<span style="width:28px;height:28px;border-radius:8px;background:#ed1c24;border:1px solid #ff5a60;display:inline-flex;align-items:center;justify-content:center;flex:none;"><svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M5 5h6.5a7 7 0 0 1 0 14H5V5zm3.4 3.2v7.6h3a3.8 3.8 0 0 0 0-7.6h-3z" fill="#ffffff"/></svg></span>`,
    },
    {
      id: "Transferencia",
      label: "Transferencia",
      icon: `<span style="width:28px;height:28px;border-radius:8px;background:rgba(59,130,246,0.16);border:1px solid rgba(59,130,246,0.4);display:inline-flex;align-items:center;justify-content:center;flex:none;"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h18M5 6l7-3 7 3M4 10v8M10 10v8M14 10v8M20 10v8M2 18h20"/></svg></span>`,
    },
    {
      id: "Tarjeta",
      label: "Tarjeta",
      icon: `<span style="width:28px;height:28px;border-radius:8px;background:rgba(245,158,11,0.16);border:1px solid rgba(245,158,11,0.4);display:inline-flex;align-items:center;justify-content:center;flex:none;"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fbbf24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/><line x1="6" y1="15" x2="10" y2="15"/></svg></span>`,
    },
  ];

  let overlay = document.getElementById("modal-cobrar-cita");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "modal-cobrar-cita";
    overlay.className = "modal-backdrop";
    overlay.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.65);display:flex;align-items:center;justify-content:center;padding:1rem;";
    document.body.appendChild(overlay);
  }

  let metodoSel = cita.metodoPago || "Efectivo";
  const valorTxt = cita.cortesia ? "Cortesía ($ 0)" : money(cita.precio || 0);

  const renderModal = () => {
    overlay.classList.remove("hidden");
    overlay.style.display = "flex";
    overlay.innerHTML = `
      <div class="modal" style="width:min(420px,100%);background:linear-gradient(165deg,var(--espresso),var(--bg-obsidian));border:1px solid var(--border-gold);border-radius:16px;padding:1.35rem;color:var(--cream);box-shadow:0 24px 60px rgba(0,0,0,0.6);">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:0.85rem;">
          <h3 style="margin:0;font-size:1.05rem;">Cobrar cita</h3>
          <button type="button" id="cobrar-close-x" style="border:0;background:transparent;color:var(--text-muted);font-size:1.2rem;cursor:pointer;">✕</button>
        </div>
        <div style="background:var(--gold-soft);border:1px solid var(--border-gold);border-radius:12px;padding:0.85rem 1rem;margin-bottom:1rem;font-size:0.86rem;line-height:1.5;">
          <div><strong>${escapeHtml(cita.cliente)}</strong> · ${escapeHtml(cita.servicio)}</div>
          <div style="color:var(--text-soft);">Especialista: ${escapeHtml(cita.especialista)}</div>
          <div style="margin-top:0.35rem;font-size:1.05rem;font-weight:700;color:var(--gold-bright);">Total a cobrar: ${valorTxt}</div>
        </div>
        <div style="font-size:0.82rem;color:var(--text-soft);margin-bottom:0.55rem;font-weight:600;">¿Cómo pagó el cliente?</div>
        <div id="cobrar-metodos-grid" style="display:grid;grid-template-columns:repeat(2,1fr);gap:0.55rem;margin-bottom:1.15rem;">
          ${metodos.map(m => `
            <button type="button" data-metodo="${m.id}" style="display:flex;align-items:center;gap:0.6rem;padding:0.6rem 0.75rem;border-radius:10px;border:1.5px solid ${metodoSel === m.id ? "var(--gold)" : "var(--border)"};background:${metodoSel === m.id ? "var(--gold-soft)" : "var(--surface-1)"};color:var(--cream);font:inherit;font-size:0.86rem;font-weight:${metodoSel === m.id ? "700" : "500"};cursor:pointer;text-align:left;transition:all 0.15s ease;">
              ${m.icon}<span>${m.label}</span>
            </button>
          `).join("")}
        </div>
        <div style="display:flex;gap:0.6rem;justify-content:flex-end;">
          <button type="button" id="cobrar-cancel-btn" style="padding:0.58rem 1rem;border-radius:10px;border:1px solid var(--border);background:transparent;color:var(--text-soft);font:inherit;font-size:0.85rem;cursor:pointer;">Cancelar</button>
          <button type="button" id="cobrar-ok-btn" style="padding:0.58rem 1.15rem;border-radius:10px;border:0;background:linear-gradient(135deg,var(--gold-bright),var(--gold));color:#19130c;font:inherit;font-size:0.86rem;font-weight:700;cursor:pointer;">Confirmar cobro</button>
        </div>
      </div>
    `;

    const cerrar = () => {
      overlay.classList.add("hidden");
      overlay.style.display = "none";
    };

    overlay.querySelector("#cobrar-close-x").onclick = cerrar;
    overlay.querySelector("#cobrar-cancel-btn").onclick = cerrar;
    overlay.onclick = ev => { if (ev.target === overlay) cerrar(); };

    overlay.querySelectorAll("[data-metodo]").forEach(btn => {
      btn.onclick = () => {
        metodoSel = btn.dataset.metodo;
        renderModal();
      };
    });

    overlay.querySelector("#cobrar-ok-btn").onclick = () => {
      cita.estado = "pagada";
      cita.metodoPago = metodoSel;
      if (!cita.cortesia && Number(cita.precio || 0) > 0) {
        store.movimientos ||= [];
        const movId = `mov-cita-${cita.id}`;
        const prevMov = store.movimientos.find(m => m.id === movId);
        if (prevMov) {
          prevMov.formaPago = metodoSel;
          prevMov.valor = Number(cita.precio || 0);
        } else {
          store.movimientos.unshift({
            id: movId,
            fecha: cita.fecha || hoyISO(),
            tipo: "ingreso",
            concepto: `Cita · ${cita.servicio} (${cita.cliente})`,
            categoria: "Servicios",
            formaPago: metodoSel,
            valor: Number(cita.precio || 0),
            citaId: cita.id,
          });
        }
      }
      cerrar();
      guardarStore();
      renderTodo();
      toast(`Cobro registrado (${valorTxt} · ${metodoSel})`, "ok", "Cita pagada");
    };
  };

  renderModal();
}

// Cambio de estado o reasignación de especialista en Kanban
$("kanban-board").addEventListener("click", async e => {
  const reasigBtn = e.target.closest("[data-reasignar]");
  if (reasigBtn) {
    const cita = store.citas.find(c => c.id === reasigBtn.dataset.reasignar);
    if (!cita) return;
    const libres = buscarEspecialistasDisponibles(cita.fecha, cita.hora, cita.horaFin, cita.especialista);
    if (!libres.length) {
      return toast("No hay otro especialista disponible en ese horario (ocupados o en descanso)", "warn");
    }
    const nuevoEsp = libres[0];
    const ok = await confirmarTurnix({
      titulo: "Pasar cita a otro especialista",
      mensaje: `¿Deseas pasar la cita de ${cita.cliente} (${fmtHora12(cita.hora)}) de ${cita.especialista} a ${nuevoEsp}?`,
      textoOk: `Sí, pasar a ${nuevoEsp}`,
    });
    if (!ok) return;
    cita.especialista = nuevoEsp;
    guardarStore();
    renderTodo();
    toast(`Cita reasignada a ${nuevoEsp}`);
    return;
  }

  const btn = e.target.closest("[data-move]");
  if (!btn) return;
  const [id, nuevoEstado] = btn.dataset.move.split(":");
  const cita = store.citas.find(c => c.id === id);
  if (!cita) return;
  if (nuevoEstado === "pagada") {
    cobrarCitaConMetodo(cita);
    return;
  }
  cita.estado = nuevoEstado;
  guardarStore();
  renderTodo();
  if (nuevoEstado === "completada") {
    toast(`Servicio de ${cita.cliente} terminado. Se envió solicitud de calificación por WhatsApp`);
  } else {
    toast(`Cita marcada como ${nuevoEstado}`);
  }
});

$("timeline-list").addEventListener("click", e => {
  const moveBtn = e.target.closest("[data-move]");
  if (moveBtn) {
    e.stopPropagation();
    const [id, nuevoEstado] = moveBtn.dataset.move.split(":");
    const cita = store.citas.find(c => c.id === id);
    if (!cita) return;
    if (nuevoEstado === "pagada") {
      cobrarCitaConMetodo(cita);
      return;
    }
    cita.estado = nuevoEstado;
    guardarStore();
    renderTodo();
    if (nuevoEstado === "completada") {
      toast(`Servicio de ${cita.cliente} terminado. Se envió solicitud de calificación por WhatsApp`);
    } else {
      toast(`Cita marcada como ${nuevoEstado}`);
    }
    return;
  }

  const slot = e.target.closest("[data-slot-hour]");
  if (!slot) return;
  if (slot.classList.contains("is-rest")) {
    return toast(slot.title || "No se puede agendar en horario de descanso", "warn");
  }
  const slotHora = slot.dataset.slotHour;
  const slotWorker = slot.dataset.slotWorker || "";
  if (slotWorker && typeof especialistaOcupadoEnHorario === "function") {
    const finSlot = typeof sumarMinutos === "function" ? sumarMinutos(slotHora, 30) : slotHora;
    if (especialistaOcupadoEnHorario(slotWorker, inputFecha.value, slotHora, finSlot)) {
      return toast(`La hora ${fmtHora12(slotHora)} ya está ocupada con ${slotWorker}. Elige otro horario.`, "warn");
    }
  }
  abrirModalCita(false);
  $("c-hora").value = slotHora;
  if (slotWorker && !$("c-especialista").disabled) {
    const opt = Array.from($("c-especialista").options).find(o => o.value === slotWorker);
    if (opt) $("c-especialista").value = slotWorker;
  }
  actualizarHoraFinAutomatica();
});

$("cal-btn-crear").addEventListener("click", () => abrirModalCita(false));
$("cal-btn-collapse").addEventListener("click", () => {
  $("agenda-timeline").classList.add("sidebar-collapsed");
  $("cal-btn-expand").classList.remove("hidden");
});
$("cal-btn-expand").addEventListener("click", () => {
  $("agenda-timeline").classList.remove("sidebar-collapsed");
  $("cal-btn-expand").classList.add("hidden");
});
$("cal-btn-hoy").addEventListener("click", () => {
  inputFecha.value = hoyISO();
  renderKanban();
});
$("cal-prev-day").addEventListener("click", () => {
  inputFecha.value = moverFecha(inputFecha.value, -1);
  renderKanban();
});
$("cal-next-day").addEventListener("click", () => {
  inputFecha.value = moverFecha(inputFecha.value, 1);
  renderKanban();
});
$("cal-btn-tutorial").addEventListener("click", () => abrirWizard(store.wizardStep || 2));
$("cal-filtro-trabajador").addEventListener("change", () => renderAgendaGrid(citasFiltradas()));

$("cal-view-btn").addEventListener("click", e => {
  e.stopPropagation();
  toggleMenuVista();
});

$("cal-view-menu").addEventListener("click", e => {
  const opt = e.target.closest(".cal-view-opt");
  if (opt) {
    seleccionarVistaCalendario(opt.dataset.calview);
    return;
  }
  const wk = e.target.closest("#cal-toggle-weekends");
  if (wk) {
    mostrarFinesSemana = !mostrarFinesSemana;
    wk.classList.toggle("active", mostrarFinesSemana);
    toast(mostrarFinesSemana ? "Mostrando fines de semana" : "Fines de semana ocultos");
  }
});

document.addEventListener("click", e => {
  if (!$("cal-view-dropdown").contains(e.target)) toggleMenuVista(false);
});

document.addEventListener("keydown", e => {
  if ($("agenda-timeline").classList.contains("hidden")) return;
  if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
  const key = e.key.toUpperCase();
  const match = document.querySelector(`.cal-view-opt[data-key="${key}"]`);
  if (match) seleccionarVistaCalendario(match.dataset.calview);
});

const aplicarFiltroCalendarios = () => {
  renderKanban();
};
$("cal-filters-list")?.addEventListener("change", aplicarFiltroCalendarios);
document.querySelectorAll("#cal-filters-list input[type='checkbox']").forEach(cb => {
  cb.addEventListener("change", aplicarFiltroCalendarios);
});

inputFecha.addEventListener("change", renderKanban);
inputBuscar.addEventListener("input", renderKanban);

$("btn-modo-tablero").addEventListener("click", activarModoTablero);
$("btn-modo-agenda").addEventListener("click", activarModoAgenda);

$("btn-nueva-cita").addEventListener("click", () => abrirModalCita(store.citas.length === 0));
$("form-cita").addEventListener("submit", async e => {
  e.preventDefault();
  const servNombre = $("c-servicio").value;
  let espNombre = $("c-especialista").value;
  const selCliente = $("c-cliente-select").value;
  const cortesia = Boolean($("c-cortesia")?.checked);
  const fechaCita = $("c-fecha").value;
  const horaCita = $("c-hora").value;
  const horaFinCita = $("c-hora-fin").value;

  const disp = obtenerEstadoDisponibilidad(espNombre, fechaCita, horaCita, horaFinCita);
  const choque = especialistaOcupadoEnHorario(espNombre, fechaCita, horaCita, horaFinCita);

  if (!disp.ok || choque) {
    if (disp.tipo === "negocio") {
      return toast(disp.motivo, "warn");
    }
    const libres = buscarEspecialistasDisponibles(fechaCita, horaCita, horaFinCita, espNombre);
    const motivo = choque ? `${espNombre} ya tiene una cita a las ${fmtHora12(horaCita)}` : disp.motivo;
    if (libres.length > 0) {
      const sug = libres[0];
      const aceptar = await confirmarTurnix({
        titulo: "Especialista no disponible",
        mensaje: `${motivo}. ¿Deseas pasar esta cita a ${sug} (disponible)?`,
        textoOk: `Pasar a ${sug}`,
      });
      if (!aceptar) return;
      espNombre = sug;
    } else {
      return toast(`${motivo} y no hay otros especialistas disponibles en ese horario.`, "warn");
    }
  }

  let clienteNombre = selCliente;
  let telefono = "";

  if (selCliente === "__nuevo__") {
    clienteNombre = $("c-cliente").value.trim();
    const telDigits = $("c-tel").value.trim();
    telefono = telDigits ? `+57 ${telDigits}` : "";
    if (!clienteNombre) return toast("Ingresa el nombre del cliente");
    if ($("c-chk-terminos") && !$("c-chk-terminos").checked) {
      return toast("Marca la casilla de aceptación de Términos y Condiciones del nuevo cliente", "warn");
    }
    if ($("c-chk-privacidad") && !$("c-chk-privacidad").checked) {
      return toast("Marca la autorización de Política de Privacidad (Ley 1581 de 2012) del nuevo cliente", "warn");
    }
    store.clientes.push({
      nombre: clienteNombre,
      telefono: telefono || "Sin número",
      correo: "-",
      ultima: $("c-fecha").value,
      consentimientoLegal: {
        aceptoTerminos: true,
        aceptoPrivacidad: true,
        fechaHora: new Date().toISOString(),
        version: "v1.0-2026-CO",
      },
    });
    if (window.TurnixLegal?.registrarConsentimiento) {
      window.TurnixLegal.registrarConsentimiento({
        titular_nombre: clienteNombre,
        titular_identificador: telefono || clienteNombre,
        rol_titular: "cliente",
        formulario_origen: "registro_cliente_agenda",
        acepto_terminos: true,
        acepto_privacidad: true,
        id_establecimiento: user?.id_establecimiento || "",
        negocio_nombre: user?.nombre || "Turnix",
        metodo_aceptacion: "Doble casilla independiente de verificación expresa (Opt-in) al agendar cita",
        datos_recolectados: ["nombre", "telefono_whatsapp"],
      });
    }
  } else {
    const cliObj = store.clientes.find(c => c.nombre === selCliente);
    telefono = cliObj?.telefono || "";
  }

  const serv = store.servicios.find(s => s.nombre === servNombre);
  store.citas.push({
    id: String(Date.now()),
    cliente: clienteNombre,
    telefono,
    servicio: servNombre,
    precio: cortesia ? 0 : (serv ? serv.precio : 0),
    comisionPct: serv ? serv.comision : 40,
    cortesia,
    especialista: espNombre,
    fecha: fechaCita,
    hora: horaCita,
    horaFin: horaFinCita,
    estado: "agendada",
  });

  store.pasos[4] = true;
  store.guiaCitaCompletada = true;
  $("modal-cita").classList.add("hidden");
  guardarStore();
  renderTodo();
  toast("Cita agendada correctamente");
});

});