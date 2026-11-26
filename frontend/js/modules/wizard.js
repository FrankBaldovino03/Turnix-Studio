// ===== Pasos de bienvenida (Banner superior) =====
const PASOS_TEXTO = [
  "Crear cuenta del negocio",
  "Agregar equipo de trabajo",
  "Crear tus servicios",
  "Configurar ciclo de nómina",
  "Agendar tu primera cita",
];

function renderOnboarding() {
  if (store.especialistas.length) store.pasos[1] = true;
  if (store.servicios.length) store.pasos[2] = true;
  if (store.nomina?.configurada) store.pasos[3] = true;
  if (store.citas.length) {
    store.pasos[4] = true;
    store.pasos[5] = true;
  }

  const totalPasos = PASOS_TEXTO.length;
  const done = PASOS_TEXTO.filter((_, i) => Boolean(store.pasos[i])).length;
  $("onboarding-count").textContent = `${done} de ${totalPasos} completados`;
  // Cuando ya se agendó la primera cita (último paso), ocultar el banner de configuración
  $("onboarding-banner").classList.toggle("hidden", done >= totalPasos || Boolean(store.citas.length));

  $("onboarding-steps").innerHTML = PASOS_TEXTO.map((t, i) =>
    `<li class="${store.pasos[i] ? "done" : ""}" data-step="${i}">${store.pasos[i] ? "✓" : "○"} ${t}</li>`
  ).join("");
}


// =========================================================================
// ===== ASISTENTE DE INSTALACIÓN (CAPTURAS 1 A 4: PASOS 2 DE 6 A 5 DE 6) ==
// =========================================================================
let mostrarFormServicioCustom = false;

function sincronizarTrabajadoresAStore() {
  const validos = store.wizardWorkers
    .map(w => ({ ...w, nombre: (w.nombre || "").trim(), numDoc: (w.numDoc || "").trim() }))
    .filter(w => w.nombre.length > 0);

  if (validos.length) {
    store.especialistas = validos.map(w => {
      const existente = store.especialistas.find(e => e.id === w.id || e.nombre === w.nombre);
      return {
        id: w.id,
        nombre: w.nombre,
        tipoDoc: w.tipoDoc || existente?.tipoDoc || "CC",
        numDoc: w.numDoc || existente?.numDoc || "",
        telefono: existente?.telefono || "",
        foto: existente?.foto || "",
        calificacion: existente?.calificacion ?? 0,
        diasLaborales: existente?.diasLaborales || ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"],
        turnos: existente?.turnos || null,
        especialidad: existente?.especialidad || (user.vertical ? `Especialista · ${user.vertical}` : "Especialista"),
        horario: existente?.horario || "09:00 - 19:00",
        activo: existente ? existente.activo !== false : true,
      };
    });

    // Asignar por defecto el primer trabajador si un servicio aún no tiene ejecutor
    const primerNombre = validos[0].nombre;
    (store.wizardServices || []).forEach(s => {
      if (!s.especialistas || !s.especialistas.length) {
        s.especialistas = [primerNombre];
      }
    });
  }
}

function sincronizarServiciosAStore() {
  store.servicios = (store.wizardServices || [])
    .map(s => ({ ...s, nombre: (s.nombre || "").trim() }))
    .filter(s => s.nombre.length > 0)
    .map(s => ({
      id: s.id || `sv-${Date.now()}`,
      nombre: s.nombre,
      categoria: (s.categoria || "SERVICIOS").trim() || "SERVICIOS",
      precio: Number(s.precio || 0),
      comision: Number(s.comision ?? 40),
      duracion: Number(s.duracion || 45),
      activo: true,
      especialistas: [...(s.especialistas || [])],
    }));
  (store.citas || []).forEach(c => {
    const m = store.servicios.find(s => (s.nombre || "").trim().toLowerCase() === (c.servicio || "").trim().toLowerCase());
    if (m) c.comisionPct = Number(m.comision ?? 40);
  });
}

function abrirWizard(paso) {
  if (paso) store.wizardStep = paso;
  $("modal-wizard").classList.remove("hidden");
  renderWizard();
}

function cerrarWizard(permanente = false) {
  $("modal-wizard").classList.add("hidden");
  if (permanente) store.wizardDismissed = true;
  guardarStore();
  renderTodo();
}

function renderWizard() {
  const step = store.wizardStep;
  const titulos = {
    2: "Agrega tu equipo",
    3: "Crea tu servicio",
    4: "Configura tu nómina",
    5: "Agenda tu primera cita",
  };

  $("wiz-title").textContent = titulos[step] || "Completa tu instalación";
  $("wiz-step-label").textContent = `Paso ${step} de 6`;
  $("wiz-progress-bar").style.width = `${Math.round((step / 6) * 100)}%`;
  $("wiz-next").textContent = step === 5 ? "Agendar cita" : "Siguiente";
  $("wiz-prev").style.visibility = step <= 2 ? "visible" : "visible";

  const body = $("wiz-body");

  if (step === 2) {
    body.innerHTML = `
      <div class="wiz-info-banner">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
        <span>Solo lo básico. El correo, la foto, los servicios y el horario los agregas después en Equipo de trabajo. Al ponerle correo, le llegan sus datos de acceso.</span>
      </div>
      <div id="wiz-workers-list">
        ${store.wizardWorkers.map((w, i) => `
          <div class="worker-card" data-widx="${i}">
            <div class="worker-card-head">
              <span class="worker-tag">TRABAJADOR ${i + 1}</span>
              ${store.wizardWorkers.length > 1 ? `<button type="button" class="worker-remove" data-remove-worker="${i}">Quitar</button>` : ""}
            </div>
            <label class="wiz-field-label">Nombre</label>
            <input type="text" class="wiz-underline-input" data-wfield="nombre" data-widx="${i}" value="${escapeHtml(w.nombre)}" placeholder="Ej. Juan Pérez">
            <label class="wiz-field-label">Cédula o NIT *</label>
            <div class="wiz-doc-row">
              <select class="wiz-underline-select" data-wfield="tipoDoc" data-widx="${i}">
                <option value="CC" ${w.tipoDoc === "CC" ? "selected" : ""}>CC · Colombiano</option>
                <option value="CE" ${w.tipoDoc === "CE" ? "selected" : ""}>CE · Extranjería</option>
                <option value="NIT" ${w.tipoDoc === "NIT" ? "selected" : ""}>NIT · Jurídico</option>
                <option value="TI" ${w.tipoDoc === "TI" ? "selected" : ""}>TI · Identidad</option>
              </select>
              <input type="text" class="wiz-underline-input" inputmode="numeric" data-wfield="numDoc" data-widx="${i}" value="${escapeHtml(w.numDoc)}" placeholder="12345678">
            </div>
          </div>
        `).join("")}
      </div>
      <button type="button" class="wiz-add-dashed" id="wiz-add-worker">+ Agregar otro</button>
    `;

    body.querySelectorAll("[data-wfield]").forEach(el => {
      el.addEventListener("input", () => {
        const idx = Number(el.dataset.widx);
        store.wizardWorkers[idx][el.dataset.wfield] = el.value;
        guardarStore();
      });
      el.addEventListener("change", () => {
        const idx = Number(el.dataset.widx);
        store.wizardWorkers[idx][el.dataset.wfield] = el.value;
        guardarStore();
      });
    });

    body.querySelectorAll("[data-remove-worker]").forEach(btn => {
      btn.addEventListener("click", () => {
        store.wizardWorkers.splice(Number(btn.dataset.removeWorker), 1);
        guardarStore();
        renderWizard();
      });
    });

    $("wiz-add-worker").addEventListener("click", () => {
      store.wizardWorkers.push({ id: `w-${Date.now()}`, nombre: "", tipoDoc: "CC", numDoc: "" });
      guardarStore();
      renderWizard();
    });
    return;
  }

  if (step === 3) {
    sincronizarTrabajadoresAStore();
    const workers = store.especialistas.length
      ? store.especialistas.map(e => e.nombre)
      : ["Especialista 1"];

    if (!Array.isArray(store.wizardServices) || !store.wizardServices.length) {
      store.wizardServices = (store.servicios && store.servicios.length)
        ? store.servicios.map(s => ({
            id: s.id || `sv-${Date.now()}`,
            nombre: s.nombre || "",
            categoria: s.categoria || "SERVICIOS",
            precio: Number(s.precio || 25000),
            comision: Number(s.comision ?? 40),
            duracion: Number(s.duracion || 45),
            especialistas: Array.isArray(s.especialistas) && s.especialistas.length ? [...s.especialistas] : [workers[0]],
          }))
        : [
            {
              id: `sv-${Date.now()}`,
              nombre: "",
              categoria: "",
              precio: 25000,
              comision: 40,
              duracion: 45,
              especialistas: [workers[0]],
            },
          ];
    }

    store.categoriasServicios ||= [];
    const guardarCategoriaServicio = rawCat => {
      const val = String(rawCat || "").trim();
      if (!val) return;
      store.categoriasServicios ||= [];
      const existe = store.categoriasServicios.some(c => String(c || "").trim().toLowerCase() === val.toLowerCase());
      if (!existe) {
        store.categoriasServicios.push(val);
      }
    };
    const obtenerCategoriasGuardadas = () => {
      const mapa = new Map();
      const agregar = c => {
        const v = String(c || "").trim();
        if (!v) return;
        const k = v.toLowerCase();
        if (!mapa.has(k)) mapa.set(k, v);
      };
      (store.categoriasServicios || []).forEach(agregar);
      (store.wizardServices || []).forEach(s => agregar(s.categoria));
      (store.servicios || []).forEach(s => agregar(s.categoria));
      return Array.from(mapa.values());
    };

    store.wizardServices.forEach(s => {
      if (!Array.isArray(s.especialistas) || !s.especialistas.length) {
        s.especialistas = [workers[0]];
      }
    });

    const totalActivos = store.wizardServices.filter(s => (s.nombre || "").trim().length > 0).length;
    const sym = "$";

    body.innerHTML = `
      <p class="wiz-lead">Crea los servicios que ofrece tu negocio en pesos colombianos (COP). Define su nombre, precio, duración y el porcentaje de comisión que se lleva quien ejecuta el servicio.</p>
      <div class="currency-bar">
        <span>Moneda</span>
        <button type="button" class="curr-pill active" data-curr="COP">COP · Pesos Colombianos</button>
      </div>

      <div id="wiz-services-list">
        ${store.wizardServices.map((s, idx) => `
          <div class="worker-card" data-sidx="${idx}">
            <div class="worker-card-head">
              <span class="worker-tag">SERVICIO ${idx + 1}</span>
              ${store.wizardServices.length > 1 ? `<button type="button" class="worker-remove" data-remove-svc="${idx}">Quitar</button>` : ""}
            </div>

            <label class="wiz-field-label">Nombre del servicio *</label>
            <input type="text" class="wiz-underline-input" data-sfield="nombre" data-sidx="${idx}" value="${escapeHtml(s.nombre)}" placeholder="Ej. Corte de cabello">

            <label class="wiz-field-label">Categoría</label>
            <div class="wiz-cat-wrap" data-cat-wrap="${idx}">
              <input type="text" class="wiz-underline-input" data-sfield="categoria" data-sidx="${idx}" value="${escapeHtml(s.categoria || "")}" placeholder="Ej. CORTES" autocomplete="off">
              <div class="wiz-cat-menu" data-cat-menu="${idx}" hidden></div>
            </div>

            <div class="svc-inputs-grid" style="margin-top:0.35rem;">
              <div>
                <label class="wiz-field-label" style="margin-top:0;">Precio (COP)</label>
                <div class="svc-num-box">
                  <span>${sym}</span>
                  <input type="number" min="0" step="1000" data-snum="precio" data-sidx="${idx}" value="${s.precio}">
                </div>
              </div>
              <div>
                <label class="wiz-field-label" style="margin-top:0;">Comisión</label>
                <div class="svc-num-box">
                  <input type="number" min="0" max="100" data-snum="comision" data-sidx="${idx}" value="${s.comision}">
                  <span>%</span>
                </div>
                <div class="svc-comm-sub">trabajador</div>
              </div>
              <div>
                <label class="wiz-field-label" style="margin-top:0;">Duración</label>
                <div class="svc-num-box">
                  <input type="number" min="5" step="5" data-snum="duracion" data-sidx="${idx}" value="${s.duracion}">
                  <span>min</span>
                </div>
              </div>
            </div>

            <div class="svc-exec-label">¿Quién ejecuta este servicio?</div>
            <div class="svc-workers-pills">
              ${workers.map(wn => {
                const active = (s.especialistas || []).includes(wn);
                return `<button type="button" class="worker-assign-pill ${active ? "active" : ""}" data-assign-idx="${idx}" data-wname="${escapeHtml(wn)}">${escapeHtml(wn)}</button>`;
              }).join("")}
            </div>
          </div>
        `).join("")}
      </div>

      <button type="button" class="wiz-add-dashed" id="wiz-add-svc">+ Agregar otro servicio</button>
      <div class="svc-count-foot" id="wiz-svc-count">${totalActivos} ${totalActivos === 1 ? "servicio creado" : "servicios creados"}</div>
    `;

    const mostrarMenuCategorias = inp => {
      const idx = Number(inp.dataset.sidx);
      const menu = body.querySelector(`[data-cat-menu="${idx}"]`);
      if (!menu) return;
      const q = String(inp.value || "").trim().toLowerCase();
      const todas = obtenerCategoriasGuardadas();
      const filtradas = q
        ? todas.filter(c => c.toLowerCase().includes(q))
        : todas;
      if (!filtradas.length) {
        menu.hidden = true;
        menu.innerHTML = "";
        return;
      }
      menu.innerHTML = filtradas
        .map(c => `<button type="button" class="wiz-cat-opt" data-cat-pick="${escapeHtml(c)}"><span>${escapeHtml(c)}</span><small>Guardada</small></button>`)
        .join("");
      menu.hidden = false;
    };

    body.querySelectorAll("[data-sfield]").forEach(inp => {
      inp.addEventListener("input", () => {
        const idx = Number(inp.dataset.sidx);
        store.wizardServices[idx][inp.dataset.sfield] = inp.value;
        const cnt = store.wizardServices.filter(x => (x.nombre || "").trim().length > 0).length;
        if ($("wiz-svc-count")) $("wiz-svc-count").textContent = `${cnt} ${cnt === 1 ? "servicio creado" : "servicios creados"}`;
        if (inp.dataset.sfield === "categoria") mostrarMenuCategorias(inp);
        guardarStore();
      });
      if (inp.dataset.sfield === "categoria") {
        inp.addEventListener("focus", () => mostrarMenuCategorias(inp));
        inp.addEventListener("blur", () => {
          const idx = Number(inp.dataset.sidx);
          const val = String(inp.value || "").trim();
          if (val) {
            guardarCategoriaServicio(val);
            guardarStore();
          }
          const menu = body.querySelector(`[data-cat-menu="${idx}"]`);
          if (menu) menu.hidden = true;
        });
      }
    });

    body.querySelectorAll("[data-cat-menu]").forEach(menu => {
      menu.addEventListener("mousedown", e => {
        const opt = e.target.closest("[data-cat-pick]");
        if (!opt) return;
        e.preventDefault();
        const idx = Number(menu.dataset.catMenu);
        const val = opt.dataset.catPick;
        const inp = body.querySelector(`[data-sfield="categoria"][data-sidx="${idx}"]`);
        if (inp) inp.value = val;
        if (store.wizardServices[idx]) store.wizardServices[idx].categoria = val;
        guardarCategoriaServicio(val);
        menu.hidden = true;
        guardarStore();
      });
    });

    body.querySelectorAll("[data-snum]").forEach(inp => {
      inp.addEventListener("input", () => {
        const idx = Number(inp.dataset.sidx);
        store.wizardServices[idx][inp.dataset.snum] = Number(inp.value || 0);
        guardarStore();
      });
    });

    body.querySelectorAll("[data-remove-svc]").forEach(btn => {
      btn.addEventListener("click", () => {
        store.wizardServices.splice(Number(btn.dataset.removeSvc), 1);
        guardarStore();
        renderWizard();
      });
    });

    body.querySelectorAll("[data-assign-idx]").forEach(pill => {
      pill.addEventListener("click", () => {
        const idx = Number(pill.dataset.assignIdx);
        const svc = store.wizardServices[idx];
        if (!svc) return;
        const wn = pill.dataset.wname;
        svc.especialistas ||= [];
        if (svc.especialistas.includes(wn)) {
          svc.especialistas = svc.especialistas.filter(x => x !== wn);
        } else {
          svc.especialistas.push(wn);
        }
        guardarStore();
        renderWizard();
      });
    });

    $("wiz-add-svc").addEventListener("click", () => {
      (store.wizardServices || []).forEach(s => guardarCategoriaServicio(s.categoria));
      store.wizardServices.push({
        id: `sv-${Date.now()}`,
        nombre: "",
        categoria: "",
        precio: 25000,
        comision: 40,
        duracion: 45,
        especialistas: [workers[0]],
      });
      guardarStore();
      renderWizard();
    });
    return;
  }

  if (step === 4) {
    const haceUnMes = new Date();
    haceUnMes.setMonth(haceUnMes.getMonth() - 1);
    const minFecha = haceUnMes.toISOString().slice(0, 10);

    body.innerHTML = `
      <p class="wiz-lead">Define tu ciclo de pago. Con esto, tus comisiones se agrupan solas en cada período. Puedes cambiarlo después.</p>
      <div class="nomina-card">
        <div class="nomina-head">
          <div class="nomina-ico">🚀</div>
          <div>
            <h4>Activar nómina</h4>
            <p>Elige el día en que arranca y con qué frecuencia se paga</p>
          </div>
        </div>

        <label class="nomina-field-label" for="wiz-nomina-fecha">DÍA DE INICIO</label>
        <div class="nomina-input-box">
          <input type="date" id="wiz-nomina-fecha" min="${minFecha}" value="${store.nomina.fechaInicio || hoyISO()}">
        </div>

        <label class="nomina-field-label" for="wiz-nomina-freq">FRECUENCIA</label>
        <div class="nomina-input-box">
          <select id="wiz-nomina-freq">
            <option value="Quincenal" ${store.nomina.frecuencia === "Quincenal" ? "selected" : ""}>Quincenal</option>
            <option value="Semanal" ${store.nomina.frecuencia === "Semanal" ? "selected" : ""}>Semanal</option>
            <option value="Mensual" ${store.nomina.frecuencia === "Mensual" ? "selected" : ""}>Mensual</option>
          </select>
        </div>

        <div class="nomina-note">
          <span>ⓘ</span>
          <span>Puedes arrancar hasta un mes atrás. Lo cobrado antes de ese día no entra; el periodo arranca justo ahí y los siguientes encadenan solos.</span>
        </div>
      </div>
    `;

    $("wiz-nomina-fecha").addEventListener("change", e => {
      store.nomina.fechaInicio = e.target.value;
      guardarStore();
    });
    $("wiz-nomina-freq").addEventListener("change", e => {
      store.nomina.frecuencia = e.target.value;
      guardarStore();
    });
    return;
  }

  if (step === 5) {
    body.innerHTML = `
      <div class="wiz-ready-box">
        <div class="wiz-ready-ico">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="M12 14v4M10 16h4"/></svg>
        </div>
        <h4>¡Tu negocio ya está listo para agendar!</h4>
        <p>Elige un cliente y reserva su primer servicio.</p>
      </div>
    `;
  }
}

TurnixInits.push(() => {
$("onboarding-toggle").addEventListener("click", () => {
  abrirWizard(Math.min(Math.max(store.wizardStep || 2, 2), 5));
});

$("onboarding-steps").addEventListener("click", e => {
  const li = e.target.closest("li[data-step]");
  if (!li) return;
  const idx = Number(li.dataset.step);
  if (idx >= 1 && idx <= 4) abrirWizard(idx + 1);
});

$("wiz-close").addEventListener("click", () => cerrarWizard(true));
$("wiz-explorar").addEventListener("click", () => cerrarWizard(true));
$("wiz-ver-video").addEventListener("click", () => toast("Video tutorial de configuración inicial disponible en el centro de ayuda Turnix"));
$("wiz-pedir-ayuda").addEventListener("click", () => toast("Asesor Turnix disponible 24/7 por WhatsApp para ayudarte a configurar tu cuenta"));

$("wiz-prev").addEventListener("click", () => {
  if (store.wizardStep <= 2) {
    cerrarWizard(false);
    toast("Cuenta creada en el Paso 1 de 6");
    return;
  }
  store.wizardStep -= 1;
  guardarStore();
  renderWizard();
});

$("wiz-next").addEventListener("click", () => {
  if (store.wizardStep === 2) {
    const validos = store.wizardWorkers.filter(w => (w.nombre || "").trim().length > 0);
    if (!validos.length) {
      return toast("Agrega al menos el nombre de un trabajador para continuar");
    }
    sincronizarTrabajadoresAStore();
    store.pasos[1] = true;
    store.wizardStep = 3;
    guardarStore();
    renderTodo();
    renderWizard();
    return;
  }

  if (store.wizardStep === 3) {
    sincronizarServiciosAStore();
    if (!store.servicios.length) {
      return toast("Crea al menos un servicio con su nombre para continuar");
    }
    store.pasos[2] = true;
    store.wizardStep = 4;
    guardarStore();
    renderTodo();
    renderWizard();
    return;
  }

  if (store.wizardStep === 4) {
    store.nomina.configurada = true;
    store.pasos[3] = true;
    store.wizardStep = 5;
    guardarStore();
    renderTodo();
    renderWizard();
    return;
  }

  if (store.wizardStep === 5) {
    cerrarWizard(true);
    activarModoAgenda();
    abrirModalCita(true);
  }
});
  if (!store.wizardDismissed && store.citas.length === 0 && store.especialistas.length === 0) {
    abrirWizard(store.wizardStep || 2);
  }
});