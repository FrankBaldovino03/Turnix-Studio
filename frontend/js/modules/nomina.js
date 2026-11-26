function fmtDiaMesCorto(iso, conAnio = false) {
  const [y, m, d] = (iso || hoyISO()).split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const mes = dt.toLocaleDateString("es-CO", { month: "short" }).replace(".", "");
  return conAnio ? `${d} ${mes} ${y}` : `${d} ${mes}`;
}

function obtenerPeriodoNomina() {
  const hoy = hoyISO();
  let inicio = store.nomina?.fechaInicio || hoy;
  // Si la fecha de inicio guardada está en el futuro, ajustar al día de hoy para acumular las citas actuales
  if (inicio > hoy) {
    inicio = hoy;
    if (store.nomina) store.nomina.fechaInicio = hoy;
  }
  const freq = store.nomina?.frecuencia || "Quincenal";
  const dias = freq === "Semanal" ? 6 : freq === "Mensual" ? 29 : 14;
  const fin = moverFecha(inicio, dias);
  const rangoLargo = `${fmtDiaMesCorto(inicio)} – ${fmtDiaMesCorto(fin, true)}`;
  const rangoCorto = `${fmtDiaMesCorto(inicio)} – ${fmtDiaMesCorto(fin)}`;
  return { inicio, fin, freq, rangoLargo, rangoCorto };
}

function obtenerInfoServicioNomina(cita) {
  const nombreSvc = (cita.servicio || "").trim().toLowerCase();
  const svcCat = (store.servicios || []).find(s => (s.nombre || "").trim().toLowerCase() === nombreSvc);
  const precio = Number(cita.precio !== undefined && cita.precio !== null ? cita.precio : (svcCat?.precio || 0));
  const pct = Number(svcCat?.comision !== undefined ? svcCat.comision : (cita.comisionPct ?? 40));
  const comision = Math.round(precio * (pct / 100));
  return { precio, pct, comision };
}

function citasLiquidablesNomina(per) {
  return (store.citas || []).filter(c =>
    (c.estado === "pagada" || c.estado === "completada") &&
    !c.cortesia &&
    !c.nominaCerrada &&
    (!c.fecha || c.fecha <= per.fin)
  );
}

function renderNomina() {
  const per = obtenerPeriodoNomina();
  $("nomina-freq-select").value = per.freq;
  $("nomina-periodo-header").textContent = `PERIODO ACTUAL · ${per.freq.toUpperCase()}`;
  $("nomina-periodo-rango").textContent = per.rangoLargo;
  $("nomina-det-rango").textContent = per.rangoLargo;

  const liquidables = citasLiquidablesNomina(per);

  // Asegurar que aparezcan tanto los especialistas registrados como cualquiera con citas en el periodo
  const nombresEsps = new Set((store.especialistas || []).map(e => e.nombre).filter(Boolean));
  liquidables.forEach(c => {
    if (c.especialista) nombresEsps.add(c.especialista);
  });
  const listaEmpleados = Array.from(nombresEsps);

  let totalDevengado = 0;
  let totalDeducciones = 0;

  const filas = listaEmpleados.map(nombreEmp => {
    const suyas = liquidables.filter(c => (c.especialista || "").trim().toLowerCase() === nombreEmp.trim().toLowerCase());
    let totalFacturadoEmp = 0;
    let comisiones = 0;
    const pctsUsados = new Set();

    suyas.forEach(c => {
      const info = obtenerInfoServicioNomina(c);
      totalFacturadoEmp += info.precio;
      comisiones += info.comision;
      pctsUsados.add(`${info.pct}%`);
    });

    const conceptosEmp = (store.nominaConceptos || []).filter(x => (x.empleado || "").trim().toLowerCase() === nombreEmp.trim().toLowerCase());
    const devExtra = conceptosEmp.filter(x => x.tipo === "devengado").reduce((a, x) => a + Number(x.valor || 0), 0);
    const dedEmp = conceptosEmp.filter(x => x.tipo === "deduccion").reduce((a, x) => a + Number(x.valor || 0), 0);

    const devEmp = comisiones + devExtra;
    const netoEmp = devEmp - dedEmp;
    totalDevengado += devEmp;
    totalDeducciones += dedEmp;

    const pctLabel = pctsUsados.size ? Array.from(pctsUsados).join(" / ") : "—";
    const ini = (nombreEmp || "E").trim()[0].toUpperCase();
    return `
      <tr>
        <td>
          <div class="emp-cell-name">
            <span class="emp-row-avatar">${escapeHtml(ini)}</span>
            <span>${escapeHtml(nombreEmp)}</span>
          </div>
        </td>
        <td class="num">${suyas.length}</td>
        <td class="num">${money(totalFacturadoEmp)}</td>
        <td class="num">${money(comisiones)} <small class="muted">(${escapeHtml(pctLabel)})</small></td>
        <td class="num"><strong>${money(netoEmp)}</strong></td>
      </tr>
    `;
  });

  const totalNeto = totalDevengado - totalDeducciones;
  const cantServicios = liquidables.length;

  $("nomina-periodo-sub").textContent = `${cantServicios} ${cantServicios === 1 ? "servicio" : "servicios"} · acumulando en vivo según % de comisión`;
  $("nomina-periodo-neto").textContent = money(totalNeto);
  $("nomina-det-sub").textContent = `${per.rangoCorto} · ${listaEmpleados.length} ${listaEmpleados.length === 1 ? "empleado" : "empleados"} · ${cantServicios} ${cantServicios === 1 ? "servicio" : "servicios"}`;

  $("nom-kpi-neto").textContent = money(totalNeto);
  $("nom-kpi-devengado").textContent = money(totalDevengado);
  $("nom-kpi-deducciones").textContent = money(totalDeducciones);
  $("nom-kpi-saldo").textContent = money(totalNeto);

  $("tabla-nomina").innerHTML = listaEmpleados.length
    ? filas.join("")
    : `<tr><td colspan="5" class="muted">Agrega tu equipo de trabajo para calcular su nómina en pesos colombianos.</td></tr>`;

  if ($("tabla-nomina-desglose")) {
    $("tabla-nomina-desglose").innerHTML = liquidables.length
      ? liquidables.map(c => {
          const info = obtenerInfoServicioNomina(c);
          return `
            <tr>
              <td><strong>${escapeHtml(fmtDiaMesCorto(c.fecha || hoyISO()))}</strong> · ${escapeHtml(c.cliente || "Cliente")}</td>
              <td>${escapeHtml(c.especialista || "Equipo")}</td>
              <td>${escapeHtml(c.servicio || "Servicio")}</td>
              <td class="num">${money(info.precio)}</td>
              <td class="num"><span class="eq-badge-estado activo">${info.pct}%</span></td>
              <td class="num"><strong>${money(info.comision)}</strong></td>
            </tr>
          `;
        }).join("")
      : `<tr><td colspan="6" class="muted">Aún no hay servicios completados o pagados en este periodo.</td></tr>`;
  }

  $("nomina-historial-list").innerHTML = store.nominaHistorial.length
    ? store.nominaHistorial.map(h => `
        <div class="nomina-periodo-card" style="border-color: var(--border); cursor: default;">
          <div class="nomina-per-left">
            <div class="nomina-per-title-row">
              <strong>${escapeHtml(h.rango)}</strong>
              <span class="nomina-badge-cerrado">Cerrado</span>
            </div>
            <span class="nomina-per-sub">${h.servicios} servicios · ${h.frecuencia}</span>
          </div>
          <div class="nomina-per-right">
            <strong>${money(h.neto)}</strong>
            <small>pagado</small>
          </div>
        </div>
      `).join("")
    : `<div class="nomina-historial-empty">Aún no hay periodos cerrados en el historial.</div>`;
}


// ===== Interacciones del módulo Nómina =====
function abrirDetalleNomina() {
  $("nomina-lista-view").classList.add("hidden");
  $("nomina-detalle-view").classList.remove("hidden");
  renderNomina();
}

function volverListaNomina() {
  $("nomina-detalle-view").classList.add("hidden");
  $("nomina-lista-view").classList.remove("hidden");
  renderNomina();
}


TurnixInits.push(() => {
$("nomina-freq-select").addEventListener("change", e => {
  store.nomina.frecuencia = e.target.value;
  guardarStore();
  renderNomina();
  toast(`Frecuencia actualizada a ${e.target.value}`);
});

$("btn-revertir-nomina").addEventListener("click", () => {
  if (store.nominaHistorial.length > 0) {
    return toast("Ya existen periodos cerrados; no es posible revertir.");
  }
  store.nomina = { fechaInicio: hoyISO(), frecuencia: "Quincenal", configurada: false };
  store.nominaConceptos = [];
  store.pasos[3] = false;
  guardarStore();
  renderTodo();
  abrirWizard(4);
});

$("nomina-periodo-card").addEventListener("click", abrirDetalleNomina);
$("nomina-periodo-card").addEventListener("keydown", e => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    abrirDetalleNomina();
  }
});
$("btn-nomina-volver").addEventListener("click", volverListaNomina);

$("btn-concepto-manual").addEventListener("click", () => {
  if (!store.especialistas.length) {
    return toast("Primero agrega al menos un trabajador en Equipo de trabajo");
  }
  $("cn-empleado").innerHTML = store.especialistas
    .map(e => `<option value="${escapeHtml(e.nombre)}">${escapeHtml(e.nombre)}</option>`)
    .join("");
  $("modal-concepto-nomina").classList.remove("hidden");
});

$("form-concepto-nomina").addEventListener("submit", e => {
  e.preventDefault();
  store.nominaConceptos.push({
    id: String(Date.now()),
    empleado: $("cn-empleado").value,
    tipo: $("cn-tipo").value,
    desc: $("cn-desc").value.trim(),
    valor: Number($("cn-valor").value || 0),
  });
  e.target.reset();
  $("modal-concepto-nomina").classList.add("hidden");
  guardarStore();
  renderNomina();
  toast("Concepto agregado en COP");
});

$("btn-cerrar-periodo").addEventListener("click", () => {
  const per = obtenerPeriodoNomina();
  const liquidables = citasLiquidablesNomina(per);
  const comisiones = liquidables.reduce((acc, c) => acc + obtenerInfoServicioNomina(c).comision, 0);
  const devExtra = store.nominaConceptos.filter(x => x.tipo === "devengado").reduce((a, x) => a + Number(x.valor || 0), 0);
  const ded = store.nominaConceptos.filter(x => x.tipo === "deduccion").reduce((a, x) => a + Number(x.valor || 0), 0);
  const neto = comisiones + devExtra - ded;

  liquidables.forEach(c => {
    c.nominaCerrada = true;
  });

  store.nominaHistorial.unshift({
    id: String(Date.now()),
    rango: per.rangoLargo,
    frecuencia: per.freq,
    servicios: liquidables.length,
    neto,
  });

  const dias = per.freq === "Semanal" ? 7 : per.freq === "Mensual" ? 30 : 15;
  store.nomina.fechaInicio = moverFecha(per.inicio, dias);
  store.nominaConceptos = [];
  guardarStore();
  volverListaNomina();
  toast(`Periodo cerrado por ${money(neto)} COP`);
});

$("btn-copiar-enlace").addEventListener("click", () => {
  navigator.clipboard?.writeText($("public-booking-url").value);
  guardarStore();
  renderOnboarding();
  toast("Enlace de reservas copiado");
});

});