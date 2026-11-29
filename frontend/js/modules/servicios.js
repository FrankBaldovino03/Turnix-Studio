// ===== Catálogo: Servicios (Lista, Tarjetas y Crear/Editar Servicio) =====
let svcSortField = "nombre";
let svcSortAsc = true;
let svcVistaModo = "lista";
let svcTrabSeleccionados = [];
let svcComisionesFijasTmp = [];
let svcFotoActual = "";

function renderPreviewFotoServicio() {
  const prev = $("sv-foto-preview");
  const btn = $("sv-foto-btn");
  const quitar = $("sv-foto-quitar");
  const title = $("sv-foto-title");
  if (!prev) return;
  if (svcFotoActual) {
    prev.innerHTML = `<img src="${escapeHtml(svcFotoActual)}" alt="Foto del servicio" />`;
    if (btn) btn.textContent = "Cambiar foto";
    if (title) title.textContent = "Foto del servicio cargada";
    quitar?.classList.remove("hidden");
  } else {
    prev.innerHTML = `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>`;
    if (btn) btn.textContent = "Adjuntar foto";
    if (title) title.textContent = "Adjunta una imagen representativa";
    quitar?.classList.add("hidden");
  }
}

function comprimirFotoServicio(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Archivo de imagen inválido."));
      img.onload = () => {
        const maxSide = 480;
        let w = img.width;
        let h = img.height;
        if (w > maxSide || h > maxSide) {
          if (w >= h) { h = Math.round((h * maxSide) / w); w = maxSide; }
          else { w = Math.round((w * maxSide) / h); h = maxSide; }
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function renderServicios() {
  const q = ($("svc-buscar")?.value || "").trim().toLowerCase();
  const est = $("svc-filtro-estado")?.value || "todos";

  const filas = store.servicios
    .map((s, idx) => ({
      s,
      idx,
      activo: s.activo !== false,
      cat: s.categoria || "General",
      precio: Number(s.precio || 0),
    }))
    .filter(({ s, activo, cat }) => {
      if (est === "activo" && !activo) return false;
      if (est === "inactivo" && activo) return false;
      if (!q) return true;
      return (
        (s.nombre || "").toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q) ||
        (s.descripcion || "").toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      let cmp = 0;
      if (svcSortField === "precio") {
        cmp = a.precio - b.precio;
      } else if (svcSortField === "categoria") {
        cmp = a.cat.localeCompare(b.cat, "es");
      } else {
        cmp = (a.s.nombre || "").localeCompare(b.s.nombre || "", "es");
      }
      return svcSortAsc ? cmp : -cmp;
    });

  $("svc-table-wrap").classList.toggle("hidden", svcVistaModo !== "lista");
  $("svc-grid-wrap").classList.toggle("hidden", svcVistaModo !== "grid");

  $("tabla-servicios").innerHTML = filas.length
    ? filas.map(({ s, idx, activo, cat, precio }) => `
        <tr>
          <td>
            <div class="svc-row-name">
              ${s.foto ? `<img class="svc-thumb" src="${escapeHtml(s.foto)}" alt="${escapeHtml(s.nombre)}" />` : ""}
              <div>
                <strong>${escapeHtml(s.nombre)}</strong>
                ${s.interno ? `<span class="fin-origen-tag" style="margin-left:0.4rem">Interno</span>` : ""}
              </div>
            </div>
          </td>
          <td class="muted">${escapeHtml(cat)} · Comisión ${Number(s.comision ?? 40)}%</td>
          <td><strong>${money(precio)}</strong></td>
          <td class="center">
            <span class="eq-badge-estado ${activo ? "activo" : "inactivo"}">${activo ? "Activo" : "Inactivo"}</span>
          </td>
          <td class="center">
            <div class="eq-actions">
              <button type="button" class="eq-act-btn edit" data-svc-edit="${idx}" title="Editar servicio" aria-label="Editar">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              </button>
              <button type="button" class="eq-act-btn del" data-svc-del="${idx}" title="Eliminar servicio" aria-label="Eliminar">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>
              </button>
            </div>
          </td>
        </tr>`).join("")
    : `<tr><td colspan="5" class="muted" style="text-align:center;padding:2rem">No hay servicios registrados con esos filtros.</td></tr>`;

  $("svc-grid-wrap").innerHTML = filas.length
    ? filas.map(({ s, idx, activo, cat, precio }) => `
        <div class="svc-card-item">
          <div class="svc-card-top">
            <div class="svc-row-name">
              ${s.foto ? `<img class="svc-thumb" src="${escapeHtml(s.foto)}" alt="${escapeHtml(s.nombre)}" />` : ""}
              <div>
                <strong>${escapeHtml(s.nombre)}</strong>
                <div class="svc-card-meta">${escapeHtml(cat)} · ${Number(s.duracion || 30)} min · Comisión ${Number(s.comision ?? 40)}%</div>
              </div>
            </div>
            <span class="eq-badge-estado ${activo ? "activo" : "inactivo"}">${activo ? "Activo" : "Inactivo"}</span>
          </div>
          <div class="svc-card-bottom">
            <span class="svc-card-price">${money(precio)}</span>
            <div class="eq-actions">
              <button type="button" class="eq-act-btn edit" data-svc-edit="${idx}" title="Editar servicio" aria-label="Editar">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              </button>
              <button type="button" class="eq-act-btn del" data-svc-del="${idx}" title="Eliminar servicio" aria-label="Eliminar">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>
              </button>
            </div>
          </div>
        </div>`).join("")
    : `<div class="panel-card" style="grid-column:1/-1;text-align:center"><p class="muted">No hay servicios registrados con esos filtros.</p></div>`;
}

function actualizarLabelTrabajadoresSvc() {
  const todos = store.especialistas.map(e => e.nombre);
  if (!todos.length) {
    $("sv-trab-label").textContent = "Todos los trabajadores";
    return;
  }
  if (!svcTrabSeleccionados.length) {
    $("sv-trab-label").textContent = "Seleccionar trabajadores";
  } else if (svcTrabSeleccionados.length >= todos.length) {
    $("sv-trab-label").textContent = `Todos los trabajadores (${todos.length})`;
  } else {
    $("sv-trab-label").textContent = svcTrabSeleccionados.join(", ");
  }
}

function renderPopTrabajadoresSvc() {
  const pop = $("sv-trab-pop");
  const q = ($("sv-trab-search")?.value || "").trim().toLowerCase();
  const lista = store.especialistas.filter(e => !q || (e.nombre || "").toLowerCase().includes(q));
  $("btn-sv-trab-guardar")?.classList.toggle("has-sel", svcTrabSeleccionados.length > 0);

  if (!store.especialistas.length) {
    pop.innerHTML = `<div class="svc-cf-empty" style="text-align:center;padding:1rem">Aún no has registrado trabajadores en Equipo de trabajo.</div>`;
    return;
  }
  if (!lista.length) {
    pop.innerHTML = `<div class="svc-cf-empty" style="text-align:center;padding:1rem">No se encontraron trabajadores con ese nombre.</div>`;
    return;
  }

  pop.innerHTML = lista.map(esp => {
    const sel = svcTrabSeleccionados.includes(esp.nombre);
    const calif = Number(esp.calificacion || 0).toFixed(1);
    const avatarHtml = esp.foto
      ? `<img src="${escapeHtml(esp.foto)}" alt="${escapeHtml(esp.nombre)}" />`
      : `<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6.5 8-6.5s8 2.5 8 6.5"/></svg>`;
    return `
      <div class="svc-trab-card ${sel ? "selected" : ""}" data-sv-trab="${escapeHtml(esp.nombre)}">
        <div class="svc-trab-avatar">${avatarHtml}</div>
        <div class="svc-trab-info">
          <strong>${escapeHtml(esp.nombre)}</strong>
          <span class="svc-trab-rating"><span class="star">★</span> ${calif}</span>
        </div>
      </div>
    `;
  }).join("");
}

function obtenerCategoriasServiciosGuardadas() {
  store.categoriasServicios ||= [];
  const mapa = new Map();
  const agregar = raw => {
    const clean = String(raw || "").trim();
    if (!clean || clean.toLowerCase() === "general") return;
    const k = clean.toLowerCase();
    if (!mapa.has(k)) mapa.set(k, clean);
  };
  (store.categoriasServicios || []).forEach(agregar);
  (store.servicios || []).forEach(s => agregar(s.categoria));
  return [...mapa.values()];
}

function renderCategoriasServiciosChips() {
  const chipsEl = $("sv-cat-chips");
  const listEl = $("sv-cat-datalist");
  const cats = obtenerCategoriasServiciosGuardadas();
  if (listEl) {
    listEl.innerHTML = cats.map(c => `<option value="${escapeHtml(c)}"></option>`).join("");
  }
  if (chipsEl) {
    chipsEl.innerHTML = cats.length
      ? cats.map(c => `<button type="button" class="mini-act" data-sv-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join("")
      : `<small class="muted" style="font-size:0.75rem;">Escribe una categoría nueva y se guardará automáticamente para futuros servicios.</small>`;
  }
}

function abrirFormServicio(idx = null) {
  const editando = idx !== null && store.servicios[idx];
  $("sv-edit-idx").value = editando ? String(idx) : "";
  $("svc-form-title").textContent = editando ? "Editar Servicio" : "Crear Servicio";

  const s = editando ? store.servicios[idx] : null;
  svcFotoActual = s?.foto || "";
  renderPreviewFotoServicio();
  $("sv-nombre").value = s ? s.nombre || "" : "";
  $("sv-desc").value = s ? s.descripcion || "" : "";
  if ($("sv-categoria")) {
    $("sv-categoria").value = s && s.categoria && s.categoria !== "General" ? s.categoria : "";
  }
  renderCategoriasServiciosChips();

  svcTrabSeleccionados = s && Array.isArray(s.especialistas) && s.especialistas.length
    ? [...s.especialistas]
    : [];
  actualizarLabelTrabajadoresSvc();
  renderPopTrabajadoresSvc();
  $("modal-svc-trabajadores").classList.add("hidden");

  $("sv-duracion").value = s && s.duracion ? Number(s.duracion) : 30;
  $("sv-precio").value = s && s.precio ? Number(s.precio).toLocaleString("es-CO") : "";
  if ($("sv-comision")) $("sv-comision").value = s && s.comision !== undefined ? Number(s.comision) : 40;
  $("sv-activo").checked = s ? s.activo !== false : true;

  $("svc-view-list").classList.add("hidden");
  $("svc-view-form").classList.remove("hidden");
  setTimeout(() => $("sv-nombre").focus(), 40);
}

function volverListaServicios() {
  $("svc-view-form").classList.add("hidden");
  $("svc-view-list").classList.remove("hidden");
  $("modal-svc-trabajadores").classList.add("hidden");
  renderServicios();
}

TurnixInits.push(() => {
  // Inicializar menús desplegables personalizados en Servicios
  ["svc-filtro-estado"].forEach(id => {
    const el = $(id);
    if (el) ddInit(el);
  });

  // Búsqueda, filtro de estado y cambio de vista (lista / grid)
  $("svc-buscar").addEventListener("input", renderServicios);
  $("svc-filtro-estado").addEventListener("change", renderServicios);
  $("svc-view-toggle").addEventListener("click", e => {
    const btn = e.target.closest("[data-svc-view]");
    if (!btn) return;
    svcVistaModo = btn.dataset.svcView;
    $("svc-view-toggle").querySelectorAll(".an-vt-btn").forEach(b => b.classList.toggle("active", b === btn));
    renderServicios();
  });

  // Ordenamiento de columnas
  const bindSort = (id, field) => {
    $(id).addEventListener("click", () => {
      if (svcSortField === field) svcSortAsc = !svcSortAsc;
      else { svcSortField = field; svcSortAsc = true; }
      renderServicios();
    });
  };
  bindSort("svc-sort-nombre", "nombre");
  bindSort("svc-sort-cat", "categoria");
  bindSort("svc-sort-precio", "precio");

  // Botón agregar servicio y volver
  $("btn-nuevo-serv").addEventListener("click", () => abrirFormServicio(null));
  $("btn-svc-volver").addEventListener("click", volverListaServicios);

  // Acciones Editar / Eliminar en tabla y grid
  const handleAccionSvc = e => {
    const editBtn = e.target.closest("[data-svc-edit]");
    if (editBtn) {
      abrirFormServicio(Number(editBtn.dataset.svcEdit));
      return;
    }
    const delBtn = e.target.closest("[data-svc-del]");
    if (delBtn) {
      const idx = Number(delBtn.dataset.svcDel);
      const eliminado = store.servicios[idx];
      if (!eliminado) return;
      store.servicios.splice(idx, 1);
      store.wizardCatalogo = store.wizardCatalogo.filter(w => w.id !== eliminado.id && w.nombre !== eliminado.nombre);
      guardarStore();
      renderTodo();
      toast("Servicio eliminado");
    }
  };
  $("tabla-servicios").addEventListener("click", handleAccionSvc);
  $("svc-grid-wrap").addEventListener("click", handleAccionSvc);

  // Modal de selección de trabajadores en el formulario
  $("sv-trab-btn").addEventListener("click", () => {
    $("sv-trab-search").value = "";
    renderPopTrabajadoresSvc();
    $("modal-svc-trabajadores").classList.remove("hidden");
    setTimeout(() => $("sv-trab-search").focus(), 40);
  });
  $("sv-trab-search").addEventListener("input", renderPopTrabajadoresSvc);
  $("sv-trab-pop").addEventListener("click", e => {
    const card = e.target.closest("[data-sv-trab]");
    if (!card) return;
    const val = card.dataset.svTrab;
    if (svcTrabSeleccionados.includes(val)) {
      svcTrabSeleccionados = svcTrabSeleccionados.filter(x => x !== val);
    } else {
      svcTrabSeleccionados.push(val);
    }
    renderPopTrabajadoresSvc();
    actualizarLabelTrabajadoresSvc();
  });
  $("btn-sv-trab-guardar").addEventListener("click", () => {
    actualizarLabelTrabajadoresSvc();
    $("modal-svc-trabajadores").classList.add("hidden");
  });
  $("modal-svc-trabajadores").addEventListener("click", e => {
    if (e.target === $("modal-svc-trabajadores")) {
      $("modal-svc-trabajadores").classList.add("hidden");
    }
  });

  // Adjuntar / quitar foto del servicio
  const abrirSelectorFotoSvc = () => $("sv-foto-input")?.click();
  $("sv-foto-btn")?.addEventListener("click", abrirSelectorFotoSvc);
  $("sv-foto-preview")?.addEventListener("click", abrirSelectorFotoSvc);
  $("sv-foto-quitar")?.addEventListener("click", () => {
    svcFotoActual = "";
    renderPreviewFotoServicio();
  });
  $("sv-foto-input")?.addEventListener("change", async e => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      return toast("Selecciona una imagen válida (JPG, PNG o WebP)");
    }
    try {
      svcFotoActual = await comprimirFotoServicio(file);
      renderPreviewFotoServicio();
    } catch (err) {
      toast(err?.message || "No se pudo cargar la foto");
    }
  });

  // Formateo de precio COP, comisión, categorías guardadas y botones rápidos de duración
  $("sv-precio").addEventListener("input", e => formatearMiles(e.target));
  $("sv-cat-chips")?.addEventListener("click", e => {
    const btn = e.target.closest("[data-sv-cat]");
    if (btn && $("sv-categoria")) $("sv-categoria").value = btn.dataset.svCat;
  });
  $("sv-dur-chips")?.addEventListener("click", e => {
    const btn = e.target.closest("[data-dur]");
    if (btn) $("sv-duracion").value = btn.dataset.dur;
  });
  $("sv-com-chips")?.addEventListener("click", e => {
    const btn = e.target.closest("[data-com]");
    if (btn && $("sv-comision")) $("sv-comision").value = btn.dataset.com;
  });

  // Guardar servicio (crear o editar)
  $("form-servicio").addEventListener("submit", e => {
    e.preventDefault();
    const nombre = $("sv-nombre").value.trim();
    const descripcion = $("sv-desc").value.trim();
    const categoriaInput = ($("sv-categoria")?.value || "").trim();
    const categoria = categoriaInput || "General";
    const duracion = Math.max(5, Math.min(480, Number($("sv-duracion").value || 30)));
    const precio = leerMiles($("sv-precio"));
    const comision = Math.max(0, Math.min(100, Number($("sv-comision")?.value ?? 40)));
    const activo = $("sv-activo").checked;

    if (!nombre) {
      $("sv-nombre").focus();
      return toast("Escribe el nombre del servicio");
    }
    if (duracion < 5) {
      $("sv-duracion").focus();
      return toast("Ingresa una duración válida en minutos");
    }
    if (precio <= 0) {
      $("sv-precio").focus();
      return toast("Ingresa el precio del servicio en pesos colombianos (COP)");
    }

    // Guardar automáticamente la categoría escrita para reutilizarla en futuros servicios
    if (categoriaInput && categoriaInput.toLowerCase() !== "general") {
      store.categoriasServicios ||= [];
      const existeCat = store.categoriasServicios.some(
        c => String(c || "").trim().toLowerCase() === categoriaInput.toLowerCase()
      );
      if (!existeCat) store.categoriasServicios.push(categoriaInput);
    }

    const editIdxStr = $("sv-edit-idx").value;
    const prev = editIdxStr !== "" ? store.servicios[Number(editIdxStr)] : null;
    const datos = {
      id: prev ? prev.id : `sv-${Date.now()}`,
      nombre,
      descripcion,
      foto: svcFotoActual || "",
      categoria,
      duracion,
      precio,
      comision,
      activo,
      activoWizard: activo,
      especialistas: svcTrabSeleccionados.length ? [...svcTrabSeleccionados] : store.especialistas.map(esp => esp.nombre),
    };

    if (editIdxStr !== "" && store.servicios[Number(editIdxStr)]) {
      store.servicios[Number(editIdxStr)] = datos;
      const wIdx = store.wizardCatalogo.findIndex(w => w.id === datos.id || w.nombre === datos.nombre);
      if (wIdx >= 0) store.wizardCatalogo[wIdx] = { ...datos };
      else store.wizardCatalogo.push({ ...datos });
      toast("Servicio actualizado en COP");
    } else {
      store.servicios.push(datos);
      store.wizardCatalogo.push({ ...datos });
      toast("Servicio creado en COP");
    }

    (store.citas || []).forEach(c => {
      if ((c.servicio || "").trim().toLowerCase() === datos.nombre.trim().toLowerCase()) {
        c.comisionPct = Number(datos.comision ?? 40);
      }
    });

    guardarStore();
    volverListaServicios();
    renderTodo();
  });
});
