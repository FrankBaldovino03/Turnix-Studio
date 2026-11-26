// ===== Finanzas: Movimientos, Registrar movimiento, Cierre de caja, Historial =====
let finSubTab = "movimientos";
const MV_CATEGORIAS = {
  gasto: ["Alquiler", "Alquiler de silla", "Insumos", "Limpieza", "Nómina", "Servicios públicos", "Otros"],
  ingreso: ["Ventas", "Otros"],
};

const filaMov = m => `
  <td>${escapeHtml(fmtDiaMesCorto(m.fecha, true))}</td>
  <td>${escapeHtml(m.concepto)}${m.proveedor ? ` <span class="muted">· ${escapeHtml(m.proveedor)}</span>` : ""}${m.recurrente ? ` <span class="fin-origen-tag">Recurrente</span>` : ""}</td>
  <td><span class="fin-origen-tag">${escapeHtml(m.origen)}</span></td>
  <td><span class="muted">${escapeHtml(m.formaPago || "Efectivo")}</span></td>
  <td class="center"><span class="enl-st-badge ${m.tipo === "ingreso" ? "pagada" : "cancelada"}">${m.tipo === "ingreso" ? "Ingreso" : "Gasto"}</span></td>
  <td><span class="${m.tipo === "ingreso" ? "fin-val-ing" : "fin-val-gas"}">${m.tipo === "ingreso" ? "+" : "-"} ${money(m.valor)}</span></td>`;

function refrescarProveedoresDatalist() {
  const provs = [...new Set(store.movimientos.map(m => (m.proveedor || "").trim()).filter(Boolean))];
  $("mv-prov-list").innerHTML = provs.map(p => `<option value="${escapeHtml(p)}"></option>`).join("");
}

function esPagoEfectivo(formaPago) {
  const fp = String(formaPago || "Efectivo").trim().toLowerCase();
  return !fp || fp.includes("efectivo");
}

function obtenerAperturaCaja(fecha) {
  store.aperturas ||= [];
  return store.aperturas.find(a => a.fecha === fecha) || null;
}

function calcularSaldoAcumuladoCaja(fecha) {
  const cierresPrevios = (store.cierres || [])
    .filter(c => c.fecha < fecha && !c.revertido)
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
  const ultimoCierre = cierresPrevios[0] || null;
  let saldo = ultimoCierre ? Number(ultimoCierre.contado ?? ultimoCierre.esperado ?? 0) : 0;

  // Sumar/restar movimientos en efectivo de días intermedios sin cierre (si existieran)
  const movsPrev = movimientosRango(null, null).filter(m => {
    const f = m.fecha || "";
    if (!f || f >= fecha) return false;
    if (ultimoCierre && f <= ultimoCierre.fecha) return false;
    return esPagoEfectivo(m.formaPago);
  });
  movsPrev.forEach(m => {
    const val = Number(m.valor || 0);
    if (m.tipo === "ingreso") saldo += val;
    else if (m.tipo === "gasto") saldo -= val;
  });

  return Math.max(0, Math.round(saldo));
}

function resumenCajaDia(fecha, fondo = 0) {
  const delDia = movimientosRango(fecha, fecha);
  let iDia = 0;
  let gDia = 0;
  let iEfectivo = 0;
  let gEfectivo = 0;
  let iDigital = 0;
  let gDigital = 0;
  delDia.forEach(m => {
    const val = Number(m.valor || 0);
    const ef = esPagoEfectivo(m.formaPago);
    if (m.tipo === "ingreso") {
      iDia += val;
      if (ef) iEfectivo += val;
      else iDigital += val;
    } else if (m.tipo === "gasto") {
      gDia += val;
      if (ef) gEfectivo += val;
      else gDigital += val;
    }
  });
  const netoDigital = iDigital - gDigital;
  const esperadoEfectivo = fondo + iEfectivo - gEfectivo;
  return { delDia, iDia, gDia, iEfectivo, gEfectivo, iDigital, gDigital, netoDigital, esperadoEfectivo };
}

function renderFinanzas() {
  // 1. Movimientos
  const { desde, hasta } = dpGet("fin-rango");
  const tipo = $("fin-tipo").value;
  const cat = $("fin-cat").value;
  const q = ($("fin-buscar").value || "").trim().toLowerCase();
  const lista = movimientosRango(desde, hasta)
    .filter(m => tipo === "todos" || m.tipo === tipo)
    .filter(m => cat === "todas" || m.origen === cat)
    .filter(m => !q || m.concepto.toLowerCase().includes(q) || m.origen.toLowerCase().includes(q) || (m.proveedor || "").toLowerCase().includes(q));
  const hay = lista.length > 0;
  $("fin-tabla-wrap").classList.toggle("hidden", !hay);
  $("fin-mov-empty").classList.toggle("hidden", hay);
  $("fin-tabla").innerHTML = hay
    ? lista.map(m => `<tr>${filaMov(m)}</tr>`).join("")
    : "";

  // 2. Cierre de caja y Apertura de caja
  const fecha = dpGet("fin-cierre-fecha").desde || hoyISO();
  const cerrado = store.cierres.find(c => c.fecha === fecha && !c.revertido);
  const apertura = obtenerAperturaCaja(fecha);
  const saldoAcumulado = calcularSaldoAcumuladoCaja(fecha);
  const previos = store.cierres.filter(c => !c.revertido).length;

  // Panel de Apertura de caja
  if ($("fin-apertura-card")) {
    const apControls = $("fin-apertura-controls");
    const apBadge = $("fin-apertura-badge");
    const apDesc = $("fin-apertura-desc");
    const apSaldoInp = $("fin-apertura-saldo");
    if (cerrado) {
      apBadge.textContent = `Cerrada (${cerrado.hora})`;
      apDesc.textContent = `La caja de este día ya fue cerrada. El saldo final (${money(cerrado.contado)}) se acumula automáticamente para el siguiente día.`;
      apControls.classList.add("hidden");
    } else if (apertura) {
      apBadge.textContent = `Abierta (${apertura.hora})`;
      apDesc.textContent = `✓ Caja abierta a las ${apertura.hora} con saldo inicial acumulado de ${money(apertura.saldoInicial)}.`;
      apControls.classList.add("hidden");
    } else {
      apBadge.textContent = "Sin abrir";
      apDesc.textContent = `Saldo acumulado disponible de días anteriores: ${money(saldoAcumulado)} (restando pagos y gastos realizados). Pulsa "Abrir caja" para iniciar el día.`;
      apControls.classList.remove("hidden");
      if (apSaldoInp.dataset.fechaCargada !== fecha) {
        apSaldoInp.value = saldoAcumulado > 0 ? saldoAcumulado.toLocaleString("es-CO") : "0";
        apSaldoInp.dataset.fechaCargada = fecha;
      }
    }
  }

  $("fin-cierre-badge").textContent = cerrado
    ? `Cerrado (${cerrado.hora})`
    : apertura
      ? `Abierta (${apertura.hora})`
      : (previos === 0 ? "Sin abrir" : `${previos} cierre(s)`);

  const banner = $("fin-cierre-banner");
  banner.classList.toggle("hidden", !cerrado);
  if (cerrado) {
    banner.textContent = `✓ Caja cerrada a las ${cerrado.hora} (contado: ${money(cerrado.contado)}). Todos los saldos quedaron en $ 0 · Consulta el detalle en Historial de cierres.`;
  }

  const bloquearCierre = Boolean(cerrado || !apertura);
  $("fin-contado").disabled = bloquearCierre;
  $("fin-fondo-input").disabled = Boolean(cerrado || apertura);
  $("fin-cierre-notas").disabled = bloquearCierre;
  $("fin-cerrar").disabled = bloquearCierre;
  $("fin-cerrar").style.opacity = bloquearCierre ? "0.45" : "1";
  $("fin-cerrar").textContent = cerrado
    ? "Caja cerrada"
    : (!apertura ? "Abre la caja primero para cerrar" : "Cerrar caja");

  if (cerrado) {
    // Una vez cerrada la caja del día, todos los saldos e indicadores vuelven a $ 0
    $("fin-cierre-ing").textContent = money(0);
    $("fin-cierre-gas").textContent = money(0);
    if ($("fin-cierre-digital")) {
      $("fin-cierre-digital").textContent = money(0);
      $("fin-cierre-digital-sub").textContent = "Caja cerrada en $ 0";
    }
    $("fin-cierre-esp").textContent = money(0);
    if ($("fin-cierre-esp-sub")) {
      $("fin-cierre-esp-sub").textContent = "Caja cerrada en $ 0";
    }
    $("fin-cierre-kpis").classList.remove("hidden");
    $("fin-cierre-empty-msg").classList.add("hidden");
    $("fin-cierre-tabla-wrap").classList.add("hidden");
    $("fin-cierre-tabla").innerHTML = "";
    $("fin-contado").value = "";
    $("fin-contado").placeholder = "0";
    $("fin-fondo-input").value = "";
    $("fin-cierre-notas").value = "";
    $("fin-cierre-notas").style.borderColor = "";
    if ($("fin-cierre-notas-help")) {
      $("fin-cierre-notas-help").textContent = "Caja cerrada. Puedes ver el detalle en Historial de cierres.";
      $("fin-cierre-notas-help").style.color = "";
    }
    $("fin-diff").textContent = "$ 0 · caja cerrada";
    $("fin-diff").className = "fin-readonly-box fin-diff-ok";
    $("fin-fondo-texto").textContent = "Caja cerrada · saldos en $ 0.";
  } else {
    const fondo = apertura ? Number(apertura.saldoInicial || 0) : saldoAcumulado;
    $("fin-fondo-input").value = fondo > 0 ? fondo.toLocaleString("es-CO") : "";
    const res = resumenCajaDia(fecha, fondo);
    const { delDia, iDia, gDia, iDigital, gDigital, netoDigital, esperadoEfectivo } = res;

    $("fin-cierre-ing").textContent = money(iDia);
    $("fin-cierre-gas").textContent = money(gDia);
    if ($("fin-cierre-digital")) {
      $("fin-cierre-digital").textContent = netoDigital < 0 ? `- ${money(Math.abs(netoDigital))}` : money(netoDigital);
      $("fin-cierre-digital-sub").textContent = gDigital > 0
        ? `Ing: ${money(iDigital)} · Gas: ${money(gDigital)}`
        : (iDigital > 0 ? "Nequi / Daviplata / Transf." : "Sin pagos digitales");
    }
    $("fin-cierre-esp").textContent = esperadoEfectivo < 0 ? `- ${money(Math.abs(esperadoEfectivo))}` : money(esperadoEfectivo);
    if ($("fin-cierre-esp-sub")) {
      $("fin-cierre-esp-sub").textContent = fondo > 0 ? `Incluye saldo acumulado (${money(fondo)})` : "Resto en efectivo";
    }
    $("fin-contado").placeholder = esperadoEfectivo > 0 ? esperadoEfectivo.toLocaleString("es-CO") : "0";

    const hayDia = delDia.length > 0;
    $("fin-cierre-kpis").classList.toggle("hidden", !hayDia && fondo === 0);
    $("fin-cierre-empty-msg").classList.toggle("hidden", hayDia || fondo > 0);
    $("fin-cierre-tabla-wrap").classList.toggle("hidden", !hayDia);
    $("fin-cierre-tabla").innerHTML = hayDia
      ? delDia.map(m => `<tr>${filaMov(m)}</tr>`).join("")
      : "";
    $("fin-fondo-texto").textContent = fondo > 0
      ? `Saldo de apertura acumulado: ${money(fondo)}`
      : "Saldo inicial: $ 0.";
    actualizarDiffCierre();
  }

  // 3. Historial de cierres (sin revertir)
  const hr = dpGet("fin-hist-rango");
  const cierres = store.cierres
    .filter(c => !c.revertido)
    .filter(c => (!hr.desde || c.fecha >= hr.desde) && (!hr.hasta || c.fecha <= hr.hasta))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
  $("fin-hist-empty").classList.toggle("hidden", cierres.length > 0);
  $("fin-hist-tabla-wrap").classList.toggle("hidden", cierres.length === 0);
  $("fin-hist-tabla").innerHTML = cierres.map(c => `<tr>
      <td>${escapeHtml(fmtDiaMesCorto(c.fecha, true))}</td>
      <td><span class="fin-val-ing">${money(c.ingresos)}</span></td>
      <td><span class="fin-val-gas">${money(c.gastos)}</span></td>
      <td>${money(c.esperado)}</td>
      <td>${money(c.contado)}</td>
      <td><span class="${c.diferencia === 0 ? "fin-diff-ok" : "fin-diff-bad"}">${c.diferencia > 0 ? "+" : c.diferencia < 0 ? "-" : ""}${money(Math.abs(c.diferencia))}</span></td>
      <td class="center"><span class="enl-st-badge pagada">Cerrado · ${escapeHtml(c.hora)}</span></td>
    </tr>`).join("");

  // 4. Ganancias del local
  renderGananciasLocal();
}

// ===== Ganancias del local (Día, Semana, Mes, Año) =====
let finGanPeriodo = "dia";
let finGanFechaRef = hoyISO();

function obtenerRangoGanancias(periodo, isoRef) {
  const [y, m, d] = (isoRef || hoyISO()).split("-").map(Number);
  const base = new Date(y, m - 1, d);
  const toIso = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;

  if (periodo === "semana") {
    const dow = (base.getDay() + 6) % 7;
    const ini = new Date(base);
    ini.setDate(base.getDate() - dow);
    const fin = new Date(ini);
    fin.setDate(ini.getDate() + 6);
    const inicio = toIso(ini);
    const finIso = toIso(fin);
    return { inicio, fin: finIso, label: `${fmtDiaMesCorto(inicio)} – ${fmtDiaMesCorto(finIso, true)}` };
  }
  if (periodo === "mes") {
    const ini = new Date(y, m - 1, 1);
    const fin = new Date(y, m, 0);
    const mesNombre = ini.toLocaleDateString("es-CO", { month: "long", year: "numeric" });
    return { inicio: toIso(ini), fin: toIso(fin), label: mesNombre.charAt(0).toUpperCase() + mesNombre.slice(1) };
  }
  if (periodo === "anio") {
    return { inicio: `${y}-01-01`, fin: `${y}-12-31`, label: `Año ${y}` };
  }
  const dia = toIso(base);
  return { inicio: dia, fin: dia, label: fmtFechaLegible(dia) };
}

function moverFechaGanancias(dir) {
  const [y, m, d] = (finGanFechaRef || hoyISO()).split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (finGanPeriodo === "anio") dt.setFullYear(dt.getFullYear() + dir);
  else if (finGanPeriodo === "mes") dt.setMonth(dt.getMonth() + dir);
  else if (finGanPeriodo === "semana") dt.setDate(dt.getDate() + dir * 7);
  else dt.setDate(dt.getDate() + dir);
  finGanFechaRef = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  if (typeof dpSet === "function") dpSet("fin-gan-fecha", finGanFechaRef);
  renderGananciasLocal();
}

function renderGananciasLocal() {
  const lbl = $("fin-gan-rango-label");
  if (!lbl) return;
  const rango = obtenerRangoGanancias(finGanPeriodo, finGanFechaRef);
  lbl.textContent = rango.label;

  const citas = (store.citas || [])
    .filter(c => (c.estado === "pagada" || c.estado === "completada") && !c.cortesia)
    .filter(c => {
      const f = c.fecha || hoyISO();
      return f >= rango.inicio && f <= rango.fin;
    });

  const movsManuales = (store.movimientos || [])
    .filter(m => !m.citaId && !String(m.id || "").startsWith("mov-cita-"))
    .filter(m => {
      const f = m.fecha || hoyISO();
      return f >= rango.inicio && f <= rango.fin;
    });

  let ingServicios = 0;
  let totalComisiones = 0;
  let otrosIngresos = 0;
  let totalGastos = 0;
  let cntGastos = 0;

  const registros = [];

  citas.forEach(c => {
    const info = typeof obtenerInfoServicioNomina === "function"
      ? obtenerInfoServicioNomina(c)
      : (() => {
          const precio = Number(c.precio || 0);
          const pct = Number(c.comisionPct ?? 40);
          return { precio, pct, comision: Math.round(precio * (pct / 100)) };
        })();
    const ganancia = info.precio - info.comision;
    ingServicios += info.precio;
    totalComisiones += info.comision;
    registros.push({
      fecha: c.fecha || hoyISO(),
      orden: c.hora || "00:00",
      html: `
        <tr>
          <td>
            <span class="eq-member-name">${escapeHtml(fmtDiaMesCorto(c.fecha || hoyISO(), true))}</span>
            ${c.hora ? `<span class="eq-member-sub">${escapeHtml(fmtHora12(c.hora))}</span>` : ""}
          </td>
          <td>
            <span class="eq-member-name">${escapeHtml(c.servicio || "Servicio")}</span>
            ${c.cliente ? `<span class="eq-member-sub">${escapeHtml(c.cliente)}</span>` : ""}
          </td>
          <td>${escapeHtml(c.especialista || "-")}</td>
          <td><strong>${money(info.precio)}</strong></td>
          <td><span class="fin-val-gas">- ${money(info.comision)}</span> <small class="muted">(${info.pct}%)</small></td>
          <td><span class="fin-val-ing">+ ${money(ganancia)}</span></td>
        </tr>`,
    });
  });

  movsManuales.forEach(m => {
    const val = Number(m.valor || 0);
    const cat = m.cat || m.origen || "Otros";
    const desc = m.desc || m.concepto || cat;
    if (m.tipo === "gasto") {
      totalGastos += val;
      cntGastos++;
      registros.push({
        fecha: m.fecha || hoyISO(),
        orden: "23:59",
        html: `
          <tr>
            <td><span class="eq-member-name">${escapeHtml(fmtDiaMesCorto(m.fecha || hoyISO(), true))}</span></td>
            <td>
              <span class="eq-member-name">${escapeHtml(desc)}</span>
              ${m.proveedor ? `<span class="eq-member-sub">${escapeHtml(m.proveedor)}</span>` : ""}
            </td>
            <td><span class="fin-origen-tag">${escapeHtml(cat)}</span></td>
            <td><span class="muted">—</span></td>
            <td><span class="muted">—</span></td>
            <td><span class="fin-val-gas">- ${money(val)}</span></td>
          </tr>`,
      });
    } else if (m.tipo === "ingreso") {
      otrosIngresos += val;
      registros.push({
        fecha: m.fecha || hoyISO(),
        orden: "23:58",
        html: `
          <tr>
            <td><span class="eq-member-name">${escapeHtml(fmtDiaMesCorto(m.fecha || hoyISO(), true))}</span></td>
            <td>
              <span class="eq-member-name">${escapeHtml(desc)}</span>
              ${m.proveedor ? `<span class="eq-member-sub">${escapeHtml(m.proveedor)}</span>` : ""}
            </td>
            <td><span class="fin-origen-tag">${escapeHtml(cat)}</span></td>
            <td><strong>${money(val)}</strong></td>
            <td><span class="muted">—</span></td>
            <td><span class="fin-val-ing">+ ${money(val)}</span></td>
          </tr>`,
      });
    }
  });

  registros.sort((a, b) => b.fecha.localeCompare(a.fecha) || b.orden.localeCompare(a.orden));

  const totalIngresos = ingServicios + otrosIngresos;
  const gananciaLibre = totalIngresos - totalComisiones - totalGastos;
  const pctComProm = ingServicios > 0 ? Math.round((totalComisiones / ingServicios) * 100) : 0;

  $("fin-gan-bruto").textContent = money(totalIngresos);
  const subIng = otrosIngresos > 0
    ? `${citas.length} servicio(s) + ${money(otrosIngresos)} otros ingresos`
    : `${citas.length} ${citas.length === 1 ? "servicio cobrado" : "servicios cobrados"}`;
  $("fin-gan-citas-sub").textContent = subIng;

  $("fin-gan-comisiones").textContent = money(totalComisiones);
  $("fin-gan-com-sub").textContent = `${pctComProm}% sobre servicios`;

  if ($("fin-gan-gastos")) {
    $("fin-gan-gastos").textContent = money(totalGastos);
    $("fin-gan-gastos-sub").textContent = `${cntGastos} ${cntGastos === 1 ? "gasto registrado" : "gastos registrados"}`;
  }

  const netoEl = $("fin-gan-neto");
  const netoCard = $("fin-gan-neto-card");
  netoEl.textContent = gananciaLibre < 0 ? `- ${money(Math.abs(gananciaLibre))}` : money(gananciaLibre);
  netoEl.style.color = gananciaLibre < 0 ? "#e89191" : "#8fd47e";
  if (netoCard) {
    netoCard.style.borderColor = gananciaLibre < 0 ? "rgba(232,145,145,0.45)" : "rgba(143,212,126,0.38)";
  }
  $("fin-gan-neto-sub").textContent = gananciaLibre < 0
    ? "Los gastos superan los ingresos del periodo"
    : "Libre después de comisiones y gastos";

  const hay = registros.length > 0;
  $("fin-gan-empty").classList.toggle("hidden", hay);
  $("fin-gan-tabla-wrap").classList.toggle("hidden", !hay);
  $("fin-gan-tabla").innerHTML = hay ? registros.map(r => r.html).join("") : "";
}

// ===== Notificación de cierre de caja (10 minutos antes del cierre del negocio) =====
let ultimoAvisoCierreFecha = "";

function cajaCerradaHoy() {
  const hoy = hoyISO();
  return (store.cierres || []).some(c => c.fecha === hoy && !c.revertido);
}

function minutosAHora12Cierre(totalMin) {
  const mNorm = ((Math.round(totalMin) % 1440) + 1440) % 1440;
  const h24 = Math.floor(mNorm / 60);
  const mins = mNorm % 60;
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(mins).padStart(2, "0")} ${ampm}`;
}

function obtenerHoraCierreNegocioHoy() {
  const hoy = hoyISO();
  const cfg = store.configuracion || {};
  const diaLargo = typeof nombreDiaSemanaCortoYLargo === "function"
    ? nombreDiaSemanaCortoYLargo(hoy).largo
    : ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"][new Date().getDay()];

  if (typeof coincideReglaHorarioAgenda === "function") {
    const esNoLab = (cfg.diasNoLaborables || []).some(nl => coincideReglaHorarioAgenda(nl, hoy, diaLargo));
    if (esNoLab) return { laborable: false };
    const excDia = (cfg.excepcionesHorario || []).find(ex => coincideReglaHorarioAgenda(ex, hoy, diaLargo));
    const diasNeg = cfg.diasAtencion;
    if (!excDia && Array.isArray(diasNeg) && diasNeg.length && !diasNeg.includes(diaLargo)) {
      return { laborable: false };
    }
    const trNeg = excDia?.turnos || cfg.turnos;
    if (trNeg && typeof turnoAMinutos === "function") {
      if (trNeg.tardeActiva && trNeg.tardeFin) {
        const finMin = turnoAMinutos(trNeg.tardeFin);
        return { laborable: true, finMin, avisoMin: finMin - 10, horaCierreTxt: minutosAHora12Cierre(finMin) };
      }
      if (trNeg.mananaActiva && trNeg.mananaFin) {
        const finMin = turnoAMinutos(trNeg.mananaFin);
        return { laborable: true, finMin, avisoMin: finMin - 10, horaCierreTxt: minutosAHora12Cierre(finMin) };
      }
    }
  }

  const finMin = typeof parseHora12AMinutos === "function"
    ? parseHora12AMinutos(cfg.horaCierra || "08:00 PM", 20)
    : 20 * 60;
  return { laborable: true, finMin, avisoMin: finMin - 10, horaCierreTxt: minutosAHora12Cierre(finMin) };
}

function verificarNotificacionCierreCaja() {
  if (cajaCerradaHoy()) return;
  const info = obtenerHoraCierreNegocioHoy();
  if (!info.laborable) return;
  const ahora = new Date();
  const ahoraMin = ahora.getHours() * 60 + ahora.getMinutes();
  if (ahoraMin < info.avisoMin) return;

  const hoy = hoyISO();
  if (typeof renderPanelNotificaciones === "function") renderPanelNotificaciones();
  if (ultimoAvisoCierreFecha === hoy) return;
  ultimoAvisoCierreFecha = hoy;

  const faltan = Math.max(0, info.finMin - ahoraMin);
  const msg = faltan > 0
    ? `Faltan ${faltan} min para el cierre del negocio (${info.horaCierreTxt}). Realiza el cierre de caja diario antes de cerrar sesión.`
    : `Ya es hora de cierre del negocio (${info.horaCierreTxt}). Realiza el cierre de caja diario antes de cerrar sesión.`;
  toast(msg, "danger", "🔔 Cierre de caja diario");
}

function actualizarDiffCierre() {
  const el = $("fin-diff");
  const helpEl = $("fin-cierre-notas-help");
  const notasEl = $("fin-cierre-notas");
  const crudo = $("fin-contado").value;
  if (!crudo) {
    el.textContent = "—";
    el.className = "fin-readonly-box";
    if (helpEl) {
      helpEl.textContent = "Opcional (obligatoria si hay faltante en efectivo).";
      helpEl.style.color = "";
    }
    if (notasEl) notasEl.style.borderColor = "";
    return;
  }
  const fecha = dpGet("fin-cierre-fecha").desde || hoyISO();
  const apertura = obtenerAperturaCaja(fecha);
  const fondo = apertura ? Number(apertura.saldoInicial || 0) : calcularSaldoAcumuladoCaja(fecha);
  const { esperadoEfectivo } = resumenCajaDia(fecha, fondo);
  const diff = leerMiles($("fin-contado")) - esperadoEfectivo;
  el.textContent = diff === 0
    ? "$ 0 · caja cuadrada"
    : `${diff > 0 ? "+" : "-"} ${money(Math.abs(diff))} ${diff > 0 ? "(sobrante en efectivo)" : "(faltante en efectivo)"}`;
  el.className = `fin-readonly-box ${diff === 0 ? "fin-diff-ok" : "fin-diff-bad"}`;

  const faltaNota = diff < 0 && !String(notasEl?.value || "").trim();
  if (helpEl) {
    if (diff < 0) {
      helpEl.textContent = faltaNota
        ? "⚠️ Obligatoria: escribe el motivo del faltante en efectivo para poder cerrar la caja."
        : "✓ Nota registrada para justificar el faltante en efectivo.";
      helpEl.style.color = faltaNota ? "#e89191" : "#8fd47e";
    } else {
      helpEl.textContent = "Opcional (obligatoria si hay faltante en efectivo).";
      helpEl.style.color = "";
    }
  }
  if (notasEl) {
    notasEl.style.borderColor = faltaNota ? "rgba(232,145,145,0.7)" : "";
  }
}

function abrirSubFinanzas(tab) {
  finSubTab = tab || "movimientos";
  const map = {
    movimientos: "fin-panel-movimientos",
    nuevo: "fin-panel-nuevo",
    cierre: "fin-panel-cierre",
    historial: "fin-panel-historial",
    ganancias: "fin-panel-ganancias",
  };
  Object.entries(map).forEach(([k, pid]) => $(pid)?.classList.toggle("hidden", k !== finSubTab));
  document.querySelectorAll("#sub-finanzas .sub-item").forEach(a => {
    a.classList.toggle("active", a.dataset.finTab === finSubTab);
  });
  if (finSubTab === "nuevo") prepararFormMovimiento();
  renderFinanzas();
}

function setTipoMov(tipo) {
  $("mv-tipo").value = tipo;
  $("mv-tipo-toggle").querySelectorAll(".fin-reg-tab").forEach(b => b.classList.toggle("active", b.dataset.mvTipo === tipo));
  $("mv-rec-title").textContent = tipo === "ingreso" ? "Ingreso recurrente" : "Gasto recurrente";
  $("mv-cat").innerHTML = `<option value="">Selecciona una categoría</option>`
    + MV_CATEGORIAS[tipo].map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  $("mv-cat").value = "";
  $("mv-cat")._ddRefresh?.();
}

function prepararFormMovimiento() {
  setTipoMov("gasto");
  $("mv-desc").value = "";
  $("mv-prov").value = "";
  $("mv-valor").value = "";
  $("mv-recurrente").checked = false;
  $("mv-pago").value = "Efectivo";
  $("mv-pago")._ddRefresh?.();
  dpSet("mv-fecha", hoyISO());
  refrescarProveedoresDatalist();
  setTimeout(() => $("mv-desc").focus(), 40);
}

function abrirModalMov() {
  irAVista("finanzas");
  abrirSubFinanzas("nuevo");
}

TurnixInits.push(() => {
  // Navegación interna de Finanzas
  $("btn-fin-nuevo").addEventListener("click", () => abrirSubFinanzas("nuevo"));
  $("fin-ver-historial").addEventListener("click", () => abrirSubFinanzas("historial"));
  document.querySelectorAll("[data-fin-back]").forEach(btn => {
    btn.addEventListener("click", () => {
      const dest = btn.dataset.finBack;
      if (dest === "agenda") irAVista("agenda");
      else abrirSubFinanzas(dest);
    });
  });

  // Filtros de Movimientos
  $("fin-tipo").addEventListener("change", renderFinanzas);
  $("fin-cat").addEventListener("change", renderFinanzas);
  $("fin-buscar").addEventListener("input", renderFinanzas);

  // Registrar movimiento
  $("mv-tipo-toggle").addEventListener("click", e => {
    const btn = e.target.closest("[data-mv-tipo]");
    if (btn) setTipoMov(btn.dataset.mvTipo);
  });
  $("mv-valor").addEventListener("input", e => formatearMiles(e.target));
  $("form-movimiento").addEventListener("submit", e => {
    e.preventDefault();
    const tipo = $("mv-tipo").value;
    const desc = $("mv-desc").value.trim();
    const cat = $("mv-cat").value;
    const proveedor = $("mv-prov").value.trim();
    const valor = leerMiles($("mv-valor"));
    const fecha = dpGet("mv-fecha").desde || hoyISO();
    const formaPago = $("mv-pago").value || "Efectivo";
    const recurrente = $("mv-recurrente").checked;
    if (!desc) {
      $("mv-desc").focus();
      return toast("Escribe el concepto del movimiento");
    }
    if (!cat) {
      return toast("Selecciona una categoría");
    }
    if (valor <= 0) {
      $("mv-valor").focus();
      return toast("Ingresa el monto en pesos colombianos");
    }
    store.movimientos.push({ id: String(Date.now()), tipo, cat, desc, proveedor, valor, fecha, formaPago, recurrente });
    guardarStore();
    renderTodo();
    toast("Movimiento guardado en COP");
    abrirSubFinanzas("movimientos");
  });

  // Apertura y Cierre de caja
  const moverDiaCierre = delta => {
    const actual = dpGet("fin-cierre-fecha").desde || hoyISO();
    dpSet("fin-cierre-fecha", moverFecha(actual, delta));
    $("fin-contado").value = "";
    $("fin-fondo-input").value = "";
    $("fin-cierre-notas").value = "";
    if ($("fin-apertura-saldo")) $("fin-apertura-saldo").dataset.fechaCargada = "";
    renderFinanzas();
  };
  $("fin-cierre-prev").addEventListener("click", () => moverDiaCierre(-1));
  $("fin-cierre-next").addEventListener("click", () => moverDiaCierre(1));
  $("fin-apertura-saldo")?.addEventListener("input", e => formatearMiles(e.target));
  $("fin-btn-abrir-caja")?.addEventListener("click", () => {
    const fecha = dpGet("fin-cierre-fecha").desde || hoyISO();
    if (store.cierres.some(c => c.fecha === fecha && !c.revertido)) {
      return toast("Esta fecha ya fue cerrada y no se puede volver a abrir", "warn");
    }
    if (obtenerAperturaCaja(fecha)) {
      return toast("La caja de este día ya está abierta");
    }
    const saldoInicial = leerMiles($("fin-apertura-saldo"));
    const ahora = new Date();
    const hora = `${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;
    store.aperturas ||= [];
    store.aperturas.push({ fecha, saldoInicial, hora });
    guardarStore();
    renderTodo();
    toast(`Caja abierta con saldo inicial de ${money(saldoInicial)}`, "ok", "🔓 Caja abierta");
  });
  $("fin-contado").addEventListener("input", e => { formatearMiles(e.target); actualizarDiffCierre(); });
  $("fin-cierre-notas").addEventListener("input", actualizarDiffCierre);
  $("fin-fondo-input").addEventListener("input", e => { formatearMiles(e.target); renderFinanzas(); });
  $("fin-cerrar").addEventListener("click", () => {
    const fecha = dpGet("fin-cierre-fecha").desde || hoyISO();
    if (store.cierres.some(c => c.fecha === fecha && !c.revertido)) return toast("Esta fecha ya está cerrada");
    const apertura = obtenerAperturaCaja(fecha);
    if (!apertura) {
      return toast("Primero debes abrir la caja del día antes de cerrarla", "warn");
    }
    const fondo = Number(apertura.saldoInicial || 0);
    const { iDia, gDia, netoDigital, esperadoEfectivo } = resumenCajaDia(fecha, fondo);
    const contado = leerMiles($("fin-contado"));
    const diferencia = contado - esperadoEfectivo;
    const notas = $("fin-cierre-notas").value.trim();

    if (diferencia < 0 && !notas) {
      actualizarDiffCierre();
      $("fin-cierre-notas").focus();
      return toast(
        `Hay un faltante de ${money(Math.abs(diferencia))} en efectivo. Debes escribir una nota explicando el motivo para poder cerrar la caja.`,
        "danger",
        "⚠️ Nota obligatoria"
      );
    }

    const ahora = new Date();
    const hora = `${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;
    store.cierres.push({
      fecha,
      fondo,
      ingresos: iDia,
      gastos: gDia,
      digital: netoDigital,
      esperado: esperadoEfectivo,
      contado,
      diferencia,
      notas,
      hora,
      revertido: false,
    });
    guardarStore();
    renderTodo();
    toast("Caja cerrada correctamente. Los saldos volvieron a $ 0.");
  });

  // Inicialización de selectores de fecha
  const rangoMesActual = () => ({ desde: inicioMesISO(hoyISO()), hasta: finMesISO(hoyISO()) });
  dpInit("fin-rango", { mode: "range", def: null, placeholder: "Rango de fechas", texto: s => `${isoCorto(s.desde)} – ${isoCorto(s.hasta)}`, onChange: renderFinanzas });
  dpInit("fin-cierre-fecha", {
    mode: "single",
    def: () => ({ desde: hoyISO() }),
    placeholder: "Fecha de cierre",
    texto: s => `${s.desde === hoyISO() ? "Hoy · " : ""}${fmtFechaConDia(s.desde)}`,
    onChange: () => {
      $("fin-contado").value = "";
      $("fin-fondo-input").value = "";
      $("fin-cierre-notas").value = "";
      if ($("fin-apertura-saldo")) $("fin-apertura-saldo").dataset.fechaCargada = "";
      renderFinanzas();
    },
  });
  dpInit("fin-hist-rango", {
    mode: "range",
    def: rangoMesActual,
    placeholder: "Rango de fechas",
    texto: s => `Desde ${isoCorto(s.desde)} - Hasta ${isoCorto(s.hasta)}`,
    onChange: renderFinanzas,
  });
  dpInit("mv-fecha", { mode: "single", def: () => ({ desde: hoyISO() }), placeholder: "Fecha", texto: s => isoCorto(s.desde, true), onChange: null });
  if ($("fin-gan-fecha")) {
    dpInit("fin-gan-fecha", {
      mode: "single",
      def: () => ({ desde: hoyISO() }),
      placeholder: "Fecha",
      texto: s => isoCorto(s.desde, true),
      onChange: () => {
        finGanFechaRef = dpGet("fin-gan-fecha").desde || hoyISO();
        renderGananciasLocal();
      },
    });
  }

  // Controles de Ganancias del local (Día, Semana, Mes, Año)
  $("fin-gan-tabs")?.addEventListener("click", e => {
    const btn = e.target.closest("[data-gan-per]");
    if (!btn) return;
    finGanPeriodo = btn.dataset.ganPer;
    $("fin-gan-tabs").querySelectorAll(".enl-per-btn").forEach(b => b.classList.toggle("active", b === btn));
    renderGananciasLocal();
  });
  $("fin-gan-prev")?.addEventListener("click", () => moverFechaGanancias(-1));
  $("fin-gan-next")?.addEventListener("click", () => moverFechaGanancias(1));
  $("fin-gan-hoy")?.addEventListener("click", () => {
    finGanFechaRef = hoyISO();
    if (typeof dpSet === "function") dpSet("fin-gan-fecha", finGanFechaRef);
    renderGananciasLocal();
  });

  // Notificación automática 10 minutos antes del cierre del negocio
  setTimeout(verificarNotificacionCierreCaja, 900);
  setInterval(verificarNotificacionCierreCaja, 30000);
  window.addEventListener("focus", verificarNotificacionCierreCaja);

  setTipoMov("gasto");
});
