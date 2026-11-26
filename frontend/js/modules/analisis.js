// ===== 1. Histórico de citas =====
let anSubTab = "historico";
let anHistMode = "lista";

function renderHistAnalisis() {
  const { desde, hasta } = dpGet("an-hist-rango");
  const est = $("an-hist-estado").value;
  const ord = $("an-hist-orden").value;
  const prio = { progreso: 0, agendada: 1, completada: 2, pagada: 3, cancelada: 4 };
  const nombreEstado = { agendada: "Agendada", progreso: "En proceso", completada: "Completada", pagada: "Pagada", cancelada: "Cancelada" };

  const lista = store.citas
    .filter(c => !desde || (c.fecha || "") >= desde)
    .filter(c => !hasta || (c.fecha || "") <= hasta)
    .filter(c => est === "todos" || c.estado === est)
    .sort((a, b) => {
      if (ord === "antiguo") return (a.fecha || "").localeCompare(b.fecha || "") || (a.hora || "").localeCompare(b.hora || "");
      if (ord === "prioridad") return (prio[a.estado] ?? 9) - (prio[b.estado] ?? 9) || (b.fecha || "").localeCompare(a.fecha || "");
      return (b.fecha || "").localeCompare(a.fecha || "") || (b.hora || "").localeCompare(a.hora || "");
    });

  if (!lista.length) {
    $("an-hist-body").innerHTML = `<div class="an-empty-box" style="padding:4rem 1rem">
      <div class="an-empty-ico"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg></div>
      No hay citas en el historial.</div>`;
    return;
  }

  if (anHistMode === "grid") {
    $("an-hist-body").innerHTML = `<div class="an-hist-grid">${lista.map(c => `
      <div class="an-hist-card">
        <div class="an-hist-card-top">
          <strong>${escapeHtml(c.cliente)}</strong>
          <span class="enl-st-badge ${escapeHtml(c.estado)}">${escapeHtml(nombreEstado[c.estado] || c.estado)}</span>
        </div>
        <div class="muted" style="font-size:0.82rem">${escapeHtml(c.servicio)} · ${escapeHtml(c.especialista || "-")}</div>
        <div style="display:flex;justify-content:space-between;font-size:0.82rem;margin-top:0.25rem">
          <span class="muted">${escapeHtml(fmtDiaMesCorto(c.fecha || hoyISO(), true))} · ${escapeHtml(fmtHora12(c.hora))}</span>
          <strong>${c.cortesia ? "Cortesía" : money(c.precio)}</strong>
        </div>
      </div>`).join("")}</div>`;
    return;
  }

  $("an-hist-body").innerHTML = `<div class="eq-table-card"><table class="eq-table">
    <thead><tr><th>Fecha y hora</th><th>Cliente</th><th>Servicio</th><th>Trabajador</th><th>Valor (COP)</th><th class="center">Estado</th></tr></thead>
    <tbody>${lista.map(c => `<tr>
      <td>${escapeHtml(fmtDiaMesCorto(c.fecha || hoyISO(), true))} · ${escapeHtml(fmtHora12(c.hora))}</td>
      <td>${escapeHtml(c.cliente)}</td>
      <td>${escapeHtml(c.servicio)}</td>
      <td>${escapeHtml(c.especialista || "-")}</td>
      <td><strong>${c.cortesia ? "Cortesía" : money(c.precio)}</strong></td>
      <td class="center"><span class="enl-st-badge ${escapeHtml(c.estado)}">${escapeHtml(nombreEstado[c.estado] || c.estado)}</span></td>
    </tr>`).join("")}</tbody>
  </table></div>`;
}

// ===== 2. Resumen de ingresos =====
let anIngTab = "servicio";
let anIngChartType = "linea";

function renderIngresosAnalisis() {
  const { desde, hasta } = dpGet("an-ing-rango");
  const textos = {
    servicio: {
      desc: "Cuánto facturó cada servicio en el rango seleccionado. Es el total del servicio: incluye la parte del negocio y la del trabajador.",
      cant: "Cantidad de Servicios", det: "Detalle por servicio", sub: "Ingreso por servicio en el rango seleccionado",
      vacio: "No hay servicios en este rango de fechas",
    },
    producto: {
      desc: "Cuánto vendió cada producto en el rango seleccionado, según los ingresos por venta de producto que registraste.",
      cant: "Cantidad de Ventas", det: "Detalle por producto", sub: "Ingreso por producto en el rango seleccionado",
      vacio: "No hay productos vendidos en este rango de fechas",
    },
    empleado: {
      desc: "Cuánto facturó cada trabajador de tu equipo en el rango seleccionado, incluyendo la parte del negocio.",
      cant: "Servicios realizados", det: "Detalle por empleado", sub: "Ingreso por empleado en el rango seleccionado",
      vacio: "No hay ingresos por empleado en este rango de fechas",
    },
  }[anIngTab];

  $("an-ing-desc").textContent = textos.desc;
  $("an-ing-cant-lbl").textContent = textos.cant;
  $("an-ing-det-title").textContent = textos.det;
  $("an-ing-chart-sub").textContent = textos.sub;

  const movs = movimientosRango(desde, hasta).filter(m => m.tipo === "ingreso");
  const grupos = {};
  movs.forEach(m => {
    let k = null;
    if (anIngTab === "servicio" && !m.manual) k = m.etiqueta;
    else if (anIngTab === "empleado" && !m.manual) k = m.empleado;
    else if (anIngTab === "producto" && m.manual && m.etiqueta === "Venta de producto") k = m.concepto;
    if (!k) return;
    grupos[k] = grupos[k] || { label: k, val: 0, count: 0 };
    grupos[k].val += m.valor;
    grupos[k].count += 1;
  });

  const items = Object.values(grupos).sort((a, b) => b.val - a.val);
  const total = items.reduce((a, x) => a + x.val, 0);
  const cant = items.reduce((a, x) => a + x.count, 0);
  $("an-ing-total").textContent = money(total);
  $("an-ing-cant").textContent = String(cant);
  $("an-ing-prom").textContent = cant ? money(total / cant) : "—";

  if (!items.length) {
    $("an-ing-chart").innerHTML = msgVacio(textos.vacio);
    $("an-ing-detalle").innerHTML = msgVacio("Sin datos.");
    return;
  }

  $("an-ing-chart").innerHTML = anIngChartType === "dona"
    ? svgDona(items)
    : svgSeries({
        labels: items.map(i => i.label),
        series: [{ name: "Ingresos", color: COL.oro, data: items.map(i => i.val) }],
        tipo: anIngChartType === "barras" ? "barras" : "linea",
        fmt: fmtCorto,
      });

  $("an-ing-detalle").innerHTML = items.map(it => `
    <div class="an-det-row">
      <div><span>${escapeHtml(it.label)}</span><small>${it.count} ${it.count === 1 ? "registro" : "registros"}</small></div>
      <strong>${money(it.val)}</strong>
    </div>`).join("");
}

// ===== 3. Movimiento de clientes =====
let anCmFreq = "semanal";
let anCmChartType = "linea";

function rangoCmDefault() {
  const dias = anCmFreq === "mensual" ? 29 : anCmFreq === "quincenal" ? 14 : 6;
  return { desde: moverFecha(hoyISO(), -dias), hasta: hoyISO() };
}
const altaCliente = c => c.alta || c.ultima || hoyISO();

function ultimaVisitaHasta(nombre, limite, alta) {
  let m = alta;
  store.citas.forEach(c => {
    if (c.cliente === nombre && c.estado !== "cancelada" && c.fecha && c.fecha <= limite && c.fecha > m) m = c.fecha;
  });
  return m;
}

function renderMovClientesAnalisis() {
  const { desde, hasta } = dpGet("an-cm-rango");
  if (!desde) return;
  const largo = anCmFreq === "mensual" ? 30 : anCmFreq === "quincenal" ? 15 : 7;
  const buckets = [];
  let ini = desde;
  let guard = 0;
  while (ini <= hasta && guard < 60) {
    const fin = moverFecha(ini, largo - 1) > hasta ? hasta : moverFecha(ini, largo - 1);
    buckets.push({ ini, fin });
    ini = moverFecha(fin, 1);
    guard++;
  }

  const filas = buckets.map(b => {
    const nuevos = store.clientes.filter(c => altaCliente(c) >= b.ini && altaCliente(c) <= b.fin).length;
    const corte = moverFecha(b.fin, -60);
    let activos = 0;
    let perdidos = 0;
    store.clientes.forEach(c => {
      const alta = altaCliente(c);
      if (alta > b.fin) return;
      const visto = ultimaVisitaHasta(c.nombre, b.fin, alta);
      if (visto >= corte) activos++;
      else perdidos++;
    });
    const [, mm, dd] = b.ini.split("-");
    const mes = capital(DP_MESES[Number(mm) - 1].slice(0, 3));
    return { ...b, nuevos, activos, perdidos, label: `${Number(dd)} ${mes}` };
  });

  const ultimo = filas[filas.length - 1] || { activos: 0, perdidos: 0 };
  $("an-cm-activos").textContent = String(ultimo.activos);
  $("an-cm-nuevos").textContent = String(filas.reduce((a, f) => a + f.nuevos, 0));
  $("an-cm-perdidos").textContent = String(ultimo.perdidos);

  $("an-cm-chart").innerHTML = svgSeries({
    labels: filas.map(f => f.label),
    series: [
      { name: "Activos", color: COL.azul, data: filas.map(f => f.activos) },
      { name: "Nuevos", color: COL.verde, data: filas.map(f => f.nuevos) },
      { name: "Perdidos", color: COL.rojo, data: filas.map(f => f.perdidos) },
    ],
    tipo: anCmChartType === "barras" ? "barras" : "linea",
    fmt: n => String(Math.round(n)),
    entero: true,
  });

  $("an-cm-tabla").innerHTML = filas.map(f => `<tr>
    <td><strong>${escapeHtml(f.label)}</strong><div class="muted" style="font-size:0.74rem">${isoCorto(f.ini, true)} – ${isoCorto(f.fin, true)}</div></td>
    <td class="center"><strong>${f.activos}</strong></td>
    <td class="center grn">+${f.nuevos}</td>
    <td class="center red">-${f.perdidos}</td>
  </tr>`).join("");
}

// ===== 4. Servicios por cobrar =====
let anCobTab = "pendientes";

function renderPorCobrarAnalisis() {
  if (anCobTab === "pendientes") {
    const pend = store.citas.filter(c => c.estado === "completada" && !c.cortesia);
    if (!pend.length) {
      $("an-cob-body").innerHTML = `
        <div class="an-empty-box" style="padding:4.5rem 1rem">
          <div class="an-empty-check">✓</div>
          <h3>No hay nada por cobrar</h3>
          <p>Todas las citas cobradas ya fueron pagadas por el cliente.</p>
        </div>`;
      return;
    }
    $("an-cob-body").innerHTML = `<div class="eq-table-card"><table class="eq-table">
      <thead><tr><th>Fecha</th><th>Cliente</th><th>Servicio</th><th>Trabajador</th><th>Por cobrar (COP)</th><th class="center">Acción</th></tr></thead>
      <tbody>${pend.map(c => `<tr>
        <td>${escapeHtml(fmtDiaMesCorto(c.fecha || hoyISO(), true))} · ${escapeHtml(fmtHora12(c.hora))}</td>
        <td>${escapeHtml(c.cliente)}</td>
        <td>${escapeHtml(c.servicio)}</td>
        <td>${escapeHtml(c.especialista || "-")}</td>
        <td><strong>${money(c.precio)}</strong></td>
        <td class="center"><button type="button" class="btn-gold-sm" data-an-cobrar="${escapeHtml(c.id)}">Marcar pagada</button></td>
      </tr>`).join("")}</tbody>
    </table></div>`;
    return;
  }

  const hist = store.citas.filter(c => c.estado === "pagada").sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
  $("an-cob-body").innerHTML = hist.length
    ? `<div class="eq-table-card"><table class="eq-table">
        <thead><tr><th>Fecha</th><th>Cliente</th><th>Servicio</th><th>Trabajador</th><th>Cobrado (COP)</th></tr></thead>
        <tbody>${hist.map(c => `<tr>
          <td>${escapeHtml(fmtDiaMesCorto(c.fecha || hoyISO(), true))}</td>
          <td>${escapeHtml(c.cliente)}</td>
          <td>${escapeHtml(c.servicio)}</td>
          <td>${escapeHtml(c.especialista || "-")}</td>
          <td><strong class="grn">${c.cortesia ? "Cortesía" : money(c.precio)}</strong></td>
        </tr>`).join("")}</tbody>
      </table></div>`
    : msgVacio("Aún no hay cobros registrados en el historial.");
}

// ===== 5. Rentabilidad =====
let anRentSerie = "ingresos";
let anRentChartType = "dona";

function renderRentabilidadAnalisis() {
  const { desde, hasta } = dpGet("an-rent-rango");
  const movs = movimientosRango(desde, hasta);
  const ing = movs.filter(m => m.tipo === "ingreso");
  const gas = movs.filter(m => m.tipo === "gasto");
  const totIng = ing.reduce((a, m) => a + m.valor, 0);
  const totGas = gas.reduce((a, m) => a + m.valor, 0);
  const ganancia = totIng - totGas;

  $("an-rent-ganancia").textContent = money(ganancia);
  $("an-rent-ganancia").classList.toggle("neg", ganancia < 0);
  $("an-rent-ing-line").textContent = money(totIng);
  $("an-rent-gas-line").textContent = money(totGas);
  $("an-rent-ing-serv").textContent = money(totIng);
  $("an-rent-ing-tot").textContent = money(totIng);
  $("an-rent-gas-val").textContent = money(totGas);
  $("an-rent-gas-tot").textContent = money(totGas);
  $("an-rent-gas-desc").textContent = gas.length ? `${gas.length} ${gas.length === 1 ? "movimiento de gasto" : "movimientos de gasto"}` : "Sin gastos registrados en el mes.";

  const subs = {
    ingresos: "De dónde vino la plata que entró en el mes",
    gastos: "En qué se fue la plata en el mes",
    ganancia: "Ingresos frente a gastos del mes",
  };
  $("an-rent-chart-sub").textContent = subs[anRentSerie];

  const vacios = {
    ingresos: "Sin ingresos registrados en el mes.",
    gastos: "Sin gastos registrados en el mes.",
    ganancia: "Sin movimientos registrados en el mes.",
  };
  const hayDatos = anRentSerie === "ingresos" ? totIng > 0 : anRentSerie === "gastos" ? totGas > 0 : totIng + totGas > 0;
  if (!hayDatos) {
    $("an-rent-chart").innerHTML = msgVacio(vacios[anRentSerie]);
    return;
  }

  if (anRentChartType === "dona") {
    const agrupar = lista => {
      const g = {};
      lista.forEach(m => { g[m.etiqueta] = (g[m.etiqueta] || 0) + m.valor; });
      return Object.entries(g).map(([label, val]) => ({ label, val })).sort((a, b) => b.val - a.val);
    };
    const items = anRentSerie === "ingresos" ? agrupar(ing)
      : anRentSerie === "gastos" ? agrupar(gas)
      : [{ label: "Ingresos", val: totIng }, { label: "Gastos", val: totGas }];
    $("an-rent-chart").innerHTML = svgDona(items);
    return;
  }

  const dias = diasEntre(desde, hasta);
  const porDia = (lista) => dias.map(d => lista.filter(m => m.fecha === d).reduce((a, m) => a + m.valor, 0));
  const labels = dias.map(d => d.slice(8));
  const series = anRentSerie === "ingresos" ? [{ name: "Ingresos", color: COL.verde, data: porDia(ing) }]
    : anRentSerie === "gastos" ? [{ name: "Gastos", color: COL.rojo, data: porDia(gas) }]
    : [{ name: "Ingresos", color: COL.verde, data: porDia(ing) }, { name: "Gastos", color: COL.rojo, data: porDia(gas) }];
  $("an-rent-chart").innerHTML = svgSeries({ labels, series, tipo: anRentChartType === "barras" ? "barras" : "linea", fmt: fmtCorto });
}

function renderAnalisis() {
  renderHistAnalisis();
  renderIngresosAnalisis();
  renderMovClientesAnalisis();
  renderPorCobrarAnalisis();
  renderRentabilidadAnalisis();
}

function abrirSubAnalisis(tab) {
  anSubTab = tab || "historico";
  const map = {
    historico: "an-panel-historico",
    ingresos: "an-panel-ingresos",
    "clientes-mov": "an-panel-clientes-mov",
    "por-cobrar": "an-panel-por-cobrar",
    rentabilidad: "an-panel-rentabilidad",
  };
  Object.entries(map).forEach(([k, pid]) => $(pid).classList.toggle("hidden", k !== anSubTab));
  document.querySelectorAll("#sub-analisis .sub-item").forEach(a => {
    a.classList.toggle("active", a.dataset.analisisTab === anSubTab);
  });
  renderAnalisis();
}


TurnixInits.push(() => {
// ===== Eventos: Análisis =====
$("an-hist-view-toggle").addEventListener("click", e => {
  const btn = e.target.closest("[data-hist-mode]");
  if (!btn) return;
  anHistMode = btn.dataset.histMode;
  $("an-hist-view-toggle").querySelectorAll(".an-vt-btn").forEach(b => b.classList.toggle("active", b === btn));
  renderHistAnalisis();
});
$("an-hist-estado").addEventListener("change", renderHistAnalisis);
$("an-hist-orden").addEventListener("change", renderHistAnalisis);

$("an-ing-tabs").addEventListener("click", e => {
  const btn = e.target.closest("[data-ing-tab]");
  if (!btn) return;
  anIngTab = btn.dataset.ingTab;
  $("an-ing-tabs").querySelectorAll(".an-utab").forEach(b => b.classList.toggle("active", b === btn));
  renderIngresosAnalisis();
});
$("an-ing-chart-type").addEventListener("click", e => {
  const btn = e.target.closest("[data-chart]");
  if (!btn) return;
  anIngChartType = btn.dataset.chart;
  $("an-ing-chart-type").querySelectorAll(".an-cpill").forEach(b => b.classList.toggle("active", b === btn));
  renderIngresosAnalisis();
});

$("an-cm-freq").addEventListener("click", e => {
  const btn = e.target.closest("[data-cm-freq]");
  if (!btn) return;
  anCmFreq = btn.dataset.cmFreq;
  $("an-cm-freq").querySelectorAll(".an-fbtn").forEach(b => b.classList.toggle("active", b === btn));
  const r = rangoCmDefault();
  dpSet("an-cm-rango", r.desde, r.hasta);
  renderMovClientesAnalisis();
});
$("an-cm-chart-type").addEventListener("click", e => {
  const btn = e.target.closest("[data-cm-chart]");
  if (!btn) return;
  anCmChartType = btn.dataset.cmChart;
  $("an-cm-chart-type").querySelectorAll(".an-cpill").forEach(b => b.classList.toggle("active", b === btn));
  renderMovClientesAnalisis();
});
$("an-cm-generar").addEventListener("click", () => {
  renderMovClientesAnalisis();
  toast("Movimiento de clientes actualizado");
});
$("an-cm-limpiar").addEventListener("click", () => {
  const r = rangoCmDefault();
  dpSet("an-cm-rango", r.desde, r.hasta);
  renderMovClientesAnalisis();
});

$("an-cob-tabs").addEventListener("click", e => {
  const btn = e.target.closest("[data-cob-tab]");
  if (!btn) return;
  anCobTab = btn.dataset.cobTab;
  $("an-cob-tabs").querySelectorAll(".an-utab").forEach(b => b.classList.toggle("active", b === btn));
  renderPorCobrarAnalisis();
});
$("an-cob-body").addEventListener("click", e => {
  const btn = e.target.closest("[data-an-cobrar]");
  if (!btn) return;
  const cita = store.citas.find(c => c.id === btn.dataset.anCobrar);
  if (!cita) return;
  cita.estado = "pagada";
  guardarStore();
  renderTodo();
  toast("Cita cobrada y registrada en COP");
});

$("an-rent-serie").addEventListener("click", e => {
  const btn = e.target.closest("[data-rent-serie]");
  if (!btn) return;
  anRentSerie = btn.dataset.rentSerie;
  $("an-rent-serie").querySelectorAll(".an-cpill").forEach(b => b.classList.toggle("active", b === btn));
  renderRentabilidadAnalisis();
});
$("an-rent-chart-type").addEventListener("click", e => {
  const btn = e.target.closest("[data-rent-chart]");
  if (!btn) return;
  anRentChartType = btn.dataset.rentChart;
  $("an-rent-chart-type").querySelectorAll(".an-cpill").forEach(b => b.classList.toggle("active", b === btn));
  renderRentabilidadAnalisis();
});

$("btn-an-ver-movs").addEventListener("click", () => {
  irAVista("finanzas");
  abrirSubFinanzas("movimientos");
});
$("btn-an-nuevo-mov").addEventListener("click", abrirModalMov);

  const rangoMesActual = () => ({ desde: inicioMesISO(hoyISO()), hasta: finMesISO(hoyISO()) });
  const rangoSemana = () => ({ desde: moverFecha(hoyISO(), -6), hasta: hoyISO() });
  const textoDesdeHasta = s => `Desde ${isoCorto(s.desde)} - Hasta ${isoCorto(s.hasta)}`;
  dpInit("an-hist-rango", { mode: "range", def: null, placeholder: "Rango de fechas", texto: s => `${isoCorto(s.desde)} – ${isoCorto(s.hasta)}`, onChange: renderHistAnalisis });
  dpInit("an-ing-rango", { mode: "range", def: rangoSemana, placeholder: "Rango de fechas", texto: textoDesdeHasta, onChange: renderIngresosAnalisis });
  dpInit("an-cm-rango", { mode: "range", def: rangoCmDefault, placeholder: "Rango de fechas", texto: s => `${isoCorto(s.desde, true)} – ${isoCorto(s.hasta, true)}`, onChange: renderMovClientesAnalisis });
  dpInit("an-rent-rango", { mode: "range", def: rangoMesActual, placeholder: "Rango de fechas", texto: textoDesdeHasta, onChange: renderRentabilidadAnalisis });
});