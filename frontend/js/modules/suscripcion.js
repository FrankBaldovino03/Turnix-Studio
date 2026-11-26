// ===== Ajustes: Mi Suscripción (Plan Premium · Nequi 3145678437 · 15 días desde registro) =====
const DIAS_PRUEBA_TOTAL = 15;
const NUMERO_NEQUI_TURNIX = "3145678437";
let susPlanSel = { nombre: "Plan Premium", dias: 30, precio: 59900 };

function isoDesdeTimestampLocal(ms) {
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function obtenerFechaRegistroUsuario() {
  const regUser = (user && typeof user.fechaRegistro === "string" && /^\d{4}-\d{2}-\d{2}$/.test(user.fechaRegistro))
    ? user.fechaRegistro
    : null;
  const regStore = (store?.suscripcion?.fechaInicio && /^\d{4}-\d{2}-\d{2}$/.test(store.suscripcion.fechaInicio))
    ? store.suscripcion.fechaInicio
    : null;

  // Conservar siempre la fecha más antigua conocida para no reiniciar nunca el descuento diario
  let fechaFinal = regUser || regStore || hoyISO();
  if (regUser && regStore && regStore < regUser) {
    fechaFinal = regStore;
  }

  if (user && typeof user === "object" && user.fechaRegistro !== fechaFinal) {
    user.fechaRegistro = fechaFinal;
    localStorage.setItem("turnix_user", JSON.stringify(user));
    localStorage.setItem("turnix_negocio", JSON.stringify(user));
  }
  return fechaFinal;
}

function asegurarSuscripcionStore() {
  const fechaReg = obtenerFechaRegistroUsuario();
  const finPrueba = moverFecha(fechaReg, DIAS_PRUEBA_TOTAL);

  if (!store.suscripcion || typeof store.suscripcion !== "object") {
    store.suscripcion = {
      planActual: "Plan Premium",
      estado: "prueba", // "prueba" | "activo" | "vencida"
      fechaInicio: fechaReg,
      fechaFin: finPrueba,
      diasTotal: DIAS_PRUEBA_TOTAL,
      pagos: [],
    };
    guardarStore();
  } else if (store.suscripcion.estado === "prueba") {
    // Respetar fechaFin de Supabase; solo calcular si no existe una fechaFin válida
    const inicioReal = (store.suscripcion.fechaInicio && /^\d{4}-\d{2}-\d{2}$/.test(store.suscripcion.fechaInicio))
      ? store.suscripcion.fechaInicio
      : fechaReg;
    store.suscripcion.planActual = "Plan Premium";
    store.suscripcion.fechaInicio = inicioReal;
    if (!store.suscripcion.fechaFin || !/^\d{4}-\d{2}-\d{2}$/.test(store.suscripcion.fechaFin)) {
      store.suscripcion.fechaFin = moverFecha(inicioReal, DIAS_PRUEBA_TOTAL);
    }
    store.suscripcion.diasTotal = DIAS_PRUEBA_TOTAL;
  } else if (store.suscripcion.estado === "activo") {
    // Corregir desfase UTC si el pago se registró en la noche (hora Colombia) usando el timestamp real del pago
    const pagos = store.suscripcion.pagos || [];
    const ultimoPago = pagos[pagos.length - 1];
    const matchTs = String(ultimoPago?.id || "").match(/^ps-(\d+)$/);
    if (matchTs) {
      const fechaLocalPago = isoDesdeTimestampLocal(Number(matchTs[1]));
      const diasPlan = Number(store.suscripcion.diasTotal || 30);
      if (fechaLocalPago && store.suscripcion.fechaInicio !== fechaLocalPago) {
        store.suscripcion.fechaInicio = fechaLocalPago;
        store.suscripcion.fechaFin = moverFecha(fechaLocalPago, diasPlan);
        ultimoPago.fecha = fechaLocalPago;
        guardarStore();
      }
    }
  }
  store.suscripcion.pagos ||= [];
}

function diasRestantesSuscripcion() {
  asegurarSuscripcionStore();
  const hoy = hoyISO();
  const fin = store.suscripcion.fechaFin || hoy;
  const [y1, m1, d1] = hoy.split("-").map(Number);
  const [y2, m2, d2] = fin.split("-").map(Number);
  const ms = new Date(y2, m2 - 1, d2) - new Date(y1, m1 - 1, d1);
  return Math.max(0, Math.round(ms / 86400000));
}

function pruebaGratuitaVencida() {
  asegurarSuscripcionStore();
  if (store.suscripcion.estado === "vencida") return true;
  return diasRestantesSuscripcion() <= 0;
}

function esPlanBasicoActivo() {
  asegurarSuscripcionStore();
  return store.suscripcion?.estado === "activo" && /b[aá]sico/i.test(String(store.suscripcion?.planActual || ""));
}

function maxTrabajadoresPermitidos() {
  return esPlanBasicoActivo() ? 2 : 20;
}

function seleccionarPlanModal(nombrePlan, dias = 30, precio = 59900) {
  susPlanSel = { nombre: nombrePlan, dias: Number(dias || 30), precio: Number(precio || 59900) };
  $("sus-plans-grid")?.querySelectorAll(".sus-plan-option").forEach(b => {
    b.classList.toggle("active", b.dataset.planId === nombrePlan);
  });
}

function fmtFechaLargaEs(iso) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
}

function fmtFechaCortaMesEs(iso) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });
}

function renderSuscripcion() {
  asegurarSuscripcionStore();
  if (!$("sus-title")) return;

  const dias = diasRestantesSuscripcion();
  const vencida = pruebaGratuitaVencida();
  const esActivo = store.suscripcion.estado === "activo" && !vencida;
  const totalPeriodo = Number(store.suscripcion.diasTotal || DIAS_PRUEBA_TOTAL);
  const transcurridos = Math.max(0, Math.min(totalPeriodo, totalPeriodo - dias));
  const pctRestante = totalPeriodo > 0 ? Math.round((dias / totalPeriodo) * 100) : 0;

  const hero = $("sus-hero-card");
  const badge = $("sus-badge");
  const planNom = esPlanBasicoActivo() ? "Plan Básico" : "Plan Premium";
  hero.classList.toggle("expired", vencida);
  badge.className = `sus-badge ${esActivo ? "active" : vencida ? "expired" : ""}`;
  $("sus-plan-tag").textContent = planNom;

  // Activar modo Plan Básico para mostrar solo las funciones incluidas en Básico ($40.000)
  const basico = esPlanBasicoActivo();
  document.body.classList.toggle("plan-basico-activo", basico);
  if (basico) {
    const vistaAct = document.querySelector(".view.active")?.id || "";
    if (vistaAct === "view-nomina" || vistaAct === "view-analisis") {
      irAVista("agenda");
    } else if (vistaAct === "view-finanzas" && typeof abrirSubFinanzas === "function") {
      const subVisible = !$("fin-panel-cierre")?.classList.contains("hidden") || !$("fin-panel-historial")?.classList.contains("hidden");
      if (!subVisible) abrirSubFinanzas("cierre");
    }
  }

  if (vencida) {
    badge.textContent = "Prueba vencida";
    $("sus-title").textContent = "Te quedan 0 días libres · Tu suscripción ha vencido";
    $("sus-subtitle").textContent = `Para seguir navegando en Turnix, elige tu Plan Básico ($ 40.000) o Plan Premium ($ 59.900), paga al Nequi ${NUMERO_NEQUI_TURNIX} y registra tu referencia.`;
    $("sus-progress-bar").style.width = "0%";
    $("btn-sus-activar").textContent = "Elegir plan y pagar por Nequi";
    $("sus-det-plan").textContent = `${store.suscripcion.planActual || "Plan Premium"} (Vencido)`;
    $("sus-det-estado").textContent = "Vencida (solo pago habilitado)";
    $("sus-det-fin-label").textContent = "Tu prueba terminó";
  } else if (esActivo) {
    badge.textContent = "Activo";
    $("sus-title").textContent = `${planNom} activo · Te quedan ${dias} ${dias === 1 ? "día" : "días"}`;
    $("sus-subtitle").textContent = `Tu ${planNom} está activo hasta el ${fmtFechaLargaEs(store.suscripcion.fechaFin)}.`;
    $("sus-progress-bar").style.width = `${Math.max(0, Math.min(100, pctRestante))}%`;
    $("btn-sus-activar").textContent = basico ? "Cambiar a Plan Premium o Renovar" : "Renovar o cambiar plan";
    $("sus-det-plan").textContent = planNom;
    $("sus-det-estado").textContent = "Activo";
    $("sus-det-fin-label").textContent = "Próximo vencimiento";
  } else {
    badge.textContent = "En prueba";
    $("sus-title").textContent = `Te quedan ${dias} ${dias === 1 ? "día libre" : "días libres"} de prueba`;
    $("sus-subtitle").textContent = `Tu prueba de 15 días termina el ${fmtFechaLargaEs(store.suscripcion.fechaFin)}. Activa tu Plan Básico ($ 40.000) o Plan Premium ($ 59.900) para no perder acceso.`;
    $("sus-progress-bar").style.width = `${Math.max(0, Math.min(100, pctRestante))}%`;
    $("btn-sus-activar").textContent = "Elegir plan y activar";
    $("sus-det-plan").textContent = "Prueba gratuita (15 días)";
    $("sus-det-estado").textContent = "En prueba";
    $("sus-det-fin-label").textContent = "Tu prueba termina";
  }

  $("sus-det-inicio").textContent = fmtFechaCortaMesEs(store.suscripcion.fechaInicio);
  $("sus-det-fin").textContent = fmtFechaCortaMesEs(store.suscripcion.fechaFin);
  $("sus-det-dias").textContent = String(dias);

  // Actualizar aviso en la barra superior (rebaja automáticamente cada día)
  const topBadge = $("trial-badge");
  if (topBadge) {
    topBadge.textContent = vencida
      ? "⚠️ Prueba vencida (0 días) · Pagar Plan"
      : esActivo
        ? `✓ ${planNom} activo (${dias} ${dias === 1 ? "día" : "días"})`
        : `🕒 Te quedan ${dias} ${dias === 1 ? "día libre" : "días libres"}`;
    topBadge.style.cursor = "pointer";
  }

  // Renderizar tabla de Mis Pagos
  const pagos = [...(store.suscripcion.pagos || [])].reverse();
  const hayPagos = pagos.length > 0;
  $("sus-pagos-empty")?.classList.toggle("hidden", hayPagos);
  $("sus-pagos-wrap")?.classList.toggle("hidden", !hayPagos);
  if ($("tabla-pagos-sus")) {
    $("tabla-pagos-sus").innerHTML = hayPagos
      ? pagos.map(p => `
          <tr>
            <td>${escapeHtml(fmtFechaCortaMesEs(p.fecha))}</td>
            <td><strong>${escapeHtml(p.plan)}</strong></td>
            <td><span class="fin-origen-tag">${escapeHtml(p.metodo)}</span></td>
            <td><strong>${escapeHtml(p.referencia || "—")}</strong></td>
            <td><strong>${money(p.monto)}</strong></td>
            <td class="center"><span class="eq-badge-estado activo">Pagado</span></td>
          </tr>`).join("")
      : "";
  }

  if (vencida) {
    document.body.classList.add("suscripcion-bloqueada");
    $("onboarding-banner")?.classList.add("hidden");
    $("modal-wizard")?.classList.add("hidden");
    $("sub-ajustes")?.classList.add("open");
    document.querySelector('[data-sub="sub-ajustes"]')?.classList.add("open");
    const vistaActiva = document.querySelector(".view.active")?.id || "";
    if (vistaActiva !== "view-suscripcion" && vistaActiva !== "view-pagos") {
      irAVista("suscripcion");
    }
    if (!window._modalSusAbiertoPorBloqueo) {
      window._modalSusAbiertoPorBloqueo = true;
      setTimeout(abrirModalActivarPlan, 120);
    }
  } else {
    document.body.classList.remove("suscripcion-bloqueada");
    window._modalSusAbiertoPorBloqueo = false;
  }
}

const REGEX_REF_NEQUI = /^[A-Z][0-9]{8}$/;

function normalizarRefNequi(raw) {
  const s = String(raw || "").toUpperCase();
  let letra = "";
  let digitos = "";
  for (const ch of s) {
    if (!letra) {
      if (/^[A-Z]$/.test(ch)) letra = ch;
    } else if (/^[0-9]$/.test(ch) && digitos.length < 8) {
      digitos += ch;
    }
  }
  return letra + digitos;
}

function actualizarEstadoBotonPagoSus() {
  const inp = $("sus-pay-ref");
  const btn = $("btn-sus-confirmar-pago");
  const help = $("sus-ref-help");
  if (!inp || !btn || !help) return;

  const val = inp.value.trim().toUpperCase();
  const esValida = REGEX_REF_NEQUI.test(val);
  btn.disabled = !esValida;

  if (!val) {
    help.textContent = "Formato obligatorio: 1 letra seguida de 8 números (ej. M12345678)";
    help.className = "sus-ref-help";
  } else if (esValida) {
    help.textContent = `✓ Referencia Nequi válida (${val})`;
    help.className = "sus-ref-help ok";
  } else {
    const faltan = Math.max(0, 8 - Math.max(0, val.length - 1));
    help.textContent = `Faltan ${faltan} número(s) · Formato: 1 letra + 8 números (ej. M12345678)`;
    help.className = "sus-ref-help err";
  }
}

function abrirModalActivarPlan() {
  $("sus-pay-ref").value = "";
  actualizarEstadoBotonPagoSus();
  $("modal-activar-plan").classList.remove("hidden");
  setTimeout(() => $("sus-pay-ref").focus(), 40);
}

TurnixInits.push(() => {
  asegurarSuscripcionStore();
  renderSuscripcion();

  document.querySelectorAll('[data-view="suscripcion"], [data-view="pagos"]').forEach(el => {
    el.addEventListener("click", () => setTimeout(renderSuscripcion, 10));
  });

  // Revisión periódica y al volver a la pestaña para rebajar el contador automáticamente al cambiar de día
  setInterval(renderSuscripcion, 30000);
  window.addEventListener("focus", renderSuscripcion);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) renderSuscripcion();
  });

  const cerrarModalPlan = () => $("modal-activar-plan").classList.add("hidden");
  $("btn-sus-activar").addEventListener("click", abrirModalActivarPlan);
  $("btn-sus-como-pagar").addEventListener("click", abrirModalActivarPlan);
  $("btn-pagos-activar").addEventListener("click", abrirModalActivarPlan);
  document.querySelectorAll("[data-select-plan]").forEach(card => {
    card.addEventListener("click", () => {
      seleccionarPlanModal(
        card.dataset.selectPlan,
        Number(card.dataset.planDias || 30),
        Number(card.dataset.planPrecio || 59900)
      );
      abrirModalActivarPlan();
    });
  });
  $("btn-sus-cerrar-modal").addEventListener("click", cerrarModalPlan);
  $("btn-sus-cancelar-modal").addEventListener("click", cerrarModalPlan);
  $("modal-activar-plan").addEventListener("click", e => {
    if (e.target === $("modal-activar-plan")) cerrarModalPlan();
  });

  $("btn-copiar-nequi").addEventListener("click", () => {
    navigator.clipboard?.writeText(NUMERO_NEQUI_TURNIX);
    toast(`Número Nequi ${NUMERO_NEQUI_TURNIX} copiado`);
  });

  $("btn-sus-historial").addEventListener("click", () => irAVista("pagos"));
  $("btn-pagos-volver-sus").addEventListener("click", () => irAVista("suscripcion"));
  $("trial-badge")?.addEventListener("click", () => irAVista("suscripcion"));

  $("sus-plans-grid").addEventListener("click", e => {
    const opt = e.target.closest("[data-plan-id]");
    if (!opt) return;
    susPlanSel = {
      nombre: opt.dataset.planId,
      dias: Number(opt.dataset.planDias || 30),
      precio: Number(opt.dataset.planPrecio || 59900),
    };
    $("sus-plans-grid").querySelectorAll(".sus-plan-option").forEach(b => b.classList.toggle("active", b === opt));
  });

  $("sus-pay-ref").addEventListener("input", e => {
    const limpio = normalizarRefNequi(e.target.value);
    if (e.target.value !== limpio) e.target.value = limpio;
    actualizarEstadoBotonPagoSus();
  });

  $("btn-sus-confirmar-pago").addEventListener("click", () => {
    const ref = normalizarRefNequi($("sus-pay-ref").value);
    $("sus-pay-ref").value = ref;
    actualizarEstadoBotonPagoSus();

    if (!REGEX_REF_NEQUI.test(ref)) {
      $("sus-pay-ref").focus();
      return toast("La referencia de pago Nequi debe tener 1 letra seguida de 8 números (ej. M12345678)");
    }

    if ((store.suscripcion.pagos || []).some(p => (p.referencia || "").toUpperCase() === ref)) {
      $("sus-pay-ref").focus();
      return toast("Ese número de referencia Nequi ya fue registrado anteriormente");
    }

    const hoy = hoyISO();
    const nuevaFechaFin = moverFecha(hoy, susPlanSel.dias);
    store.suscripcion.planActual = susPlanSel.nombre;
    store.suscripcion.estado = "activo";
    store.suscripcion.fechaInicio = hoy;
    store.suscripcion.fechaFin = nuevaFechaFin;
    store.suscripcion.diasTotal = susPlanSel.dias;
    store.suscripcion.pagos.push({
      id: `ps-${Date.now()}`,
      fecha: hoy,
      plan: susPlanSel.nombre,
      metodo: `Nequi ${NUMERO_NEQUI_TURNIX}`,
      referencia: ref,
      monto: susPlanSel.precio,
    });

    guardarStore();
    cerrarModalPlan();
    renderTodo();
    toast(`¡${susPlanSel.nombre} activado con referencia ${ref}!`);
  });

  // Guardián global: si la prueba gratuita o suscripción venció, bloquea todo el sistema salvo pagar o cerrar sesión
  document.addEventListener("click", e => {
    if (!pruebaGratuitaVencida()) return;

    // Permitir siempre acciones dentro de Mi suscripción, Mis pagos, modal de pago, confirmación de logout y botón menú móvil
    const permitido = e.target.closest(
      "#view-suscripcion, #view-pagos, #modal-activar-plan, #turnix-confirm-modal, #toast, " +
      '[data-view="suscripcion"], [data-view="pagos"], [data-sub="sub-ajustes"], ' +
      "#btn-cerrar-sesion, #trial-badge, #btn-toggle-sidebar, #sidebar-backdrop"
    );
    if (permitido) return;

    const intentaNavegarOAccionar = e.target.closest(
      ".nav-item, .sub-item, .has-sub, button, a, [role='button'], input, select"
    );
    if (intentaNavegarOAccionar) {
      e.preventDefault();
      e.stopPropagation();
      irAVista("suscripcion");
      abrirModalActivarPlan();
      toast("🔒 Sistema bloqueado: Tu prueba gratuita terminó. Realiza el pago de tu Plan Premium para seguir navegando en Turnix.", "warn");
    }
  }, true);
});
