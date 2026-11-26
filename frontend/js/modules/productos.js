// ===== Catálogo: Productos, Venta y Categorías (100% COP $) =====
store.productos ||= [];
store.categoriasProductos ||= [];
store.ventasProductos ||= [];

let prdSubTab = "lista";
let prdSortField = "nombre";
let prdSortAsc = true;
let vtaSubTab = "nueva";
let vtaMetodoPago = "Efectivo";
let vtaCarrito = [];

function obtenerListaCategoriasObj() {
  const mapa = new Map();
  (store.categoriasProductos || []).forEach(item => {
    const nombre = (typeof item === "string" ? item : item?.nombre || "").trim();
    const descripcion = (typeof item === "object" && item ? item.descripcion || "" : "").trim();
    if (nombre && !mapa.has(nombre.toLowerCase())) {
      mapa.set(nombre.toLowerCase(), { nombre, descripcion });
    }
  });
  store.productos.forEach(p => {
    const nombre = (p.categoria || "").trim();
    if (nombre && !mapa.has(nombre.toLowerCase())) {
      mapa.set(nombre.toLowerCase(), { nombre, descripcion: "" });
    }
  });
  return Array.from(mapa.values());
}

function obtenerCategoriasProductos() {
  return obtenerListaCategoriasObj().map(c => c.nombre);
}

function guardarCategoriaConDescripcion(nombre, descripcion = "") {
  const nom = (nombre || "").trim();
  const desc = (descripcion || "").trim();
  if (!nom) return;
  store.categoriasProductos ||= [];
  const idx = store.categoriasProductos.findIndex(c => {
    const n = (typeof c === "string" ? c : c?.nombre || "").trim();
    return n.toLowerCase() === nom.toLowerCase();
  });
  if (idx >= 0) {
    const prev = store.categoriasProductos[idx];
    const prevDesc = typeof prev === "object" && prev ? prev.descripcion || "" : "";
    store.categoriasProductos[idx] = { nombre: nom, descripcion: desc || prevDesc };
  } else {
    store.categoriasProductos.push({ nombre: nom, descripcion: desc });
  }
}

function sincronizarSelectsCategoriasProd(seleccionada = "") {
  const catsObj = obtenerListaCategoriasObj();
  const cats = catsObj.map(c => c.nombre);

  const filtro = $("prd-filtro-cat");
  if (filtro) {
    const prev = filtro.value || "todas";
    filtro.innerHTML = `<option value="todas">Todas las categorías</option>`
      + catsObj.map(c => `<option value="${escapeHtml(c.nombre)}">${escapeHtml(c.nombre)}</option>`).join("");
    filtro.value = cats.includes(prev) ? prev : "todas";
    filtro._ddRefresh?.();
  }

  const sel = $("pr-cat");
  if (sel) {
    sel.innerHTML = catsObj.map(c => `<option value="${escapeHtml(c.nombre)}">${escapeHtml(c.nombre)}${c.descripcion ? ` · ${escapeHtml(c.descripcion)}` : ""}</option>`).join("")
      + `<option value="__nueva__">+ Escribir nueva categoría...</option>`;
    if (seleccionada && cats.includes(seleccionada)) {
      sel.value = seleccionada;
    } else if (cats.length) {
      sel.value = cats[0];
    }
    sel._ddRefresh?.();
  }
}

function mostrarModoCategoriaProd(modoNueva) {
  const cats = obtenerCategoriasProductos();
  const usarInput = modoNueva || cats.length === 0;
  $("pr-cat-select-wrap").classList.toggle("hidden", usarInput);
  $("pr-cat-nueva-wrap").classList.toggle("hidden", !usarInput);
  $("btn-pr-cat-usar-lista").classList.toggle("hidden", cats.length === 0);
  if (usarInput) {
    setTimeout(() => $("pr-cat-nueva").focus(), 30);
  }
}

function renderCategoriasProductos() {
  const catsObj = obtenerListaCategoriasObj();
  const tbody = $("tabla-cats-prod");
  if (!tbody) return;
  tbody.innerHTML = catsObj.length
    ? catsObj.map(c => {
        const count = store.productos.filter(p => (p.categoria || "").toLowerCase() === c.nombre.toLowerCase()).length;
        return `
          <tr>
            <td><strong>${escapeHtml(c.nombre)}</strong></td>
            <td class="muted">${c.descripcion ? escapeHtml(c.descripcion) : "Sin descripción"}</td>
            <td class="center">${count}</td>
            <td class="center">
              <button type="button" class="eq-act-btn del" data-cat-prod-del="${escapeHtml(c.nombre)}" title="Eliminar categoría" aria-label="Eliminar">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>
              </button>
            </td>
          </tr>`;
      }).join("")
    : `<tr><td colspan="4" class="muted" style="text-align:center;padding:1.8rem">Aún no has creado categorías de productos.</td></tr>`;
}

function renderVentaProductos() {
  // Poblar selector de clientes
  const selCli = $("vta-cliente");
  if (selCli) {
    const prevCli = selCli.value;
    selCli.innerHTML = `<option value="">Seleccionar cliente</option>`
      + `<option value="Cliente de mostrador">Cliente de mostrador</option>`
      + store.clientes.map(c => `<option value="${escapeHtml(c.nombre)}">${escapeHtml(c.nombre)}</option>`).join("");
    if (prevCli) selCli.value = prevCli;
    selCli._ddRefresh?.();
  }

  // Renderizar ítems del carrito de venta
  const wrapItems = $("vta-items-list");
  if (wrapItems) {
    wrapItems.innerHTML = vtaCarrito.map((it, idx) => `
      <div class="vta-item-row">
        <div class="vta-item-info">
          <strong>${escapeHtml(it.nombre)}</strong>
          <small>${money(it.precio)} c/u · Subtotal: ${money(it.precio * it.cantidad)}</small>
        </div>
        <div class="vta-item-controls">
          <button type="button" class="vta-qty-btn" data-vta-qty="${idx}" data-delta="-1">−</button>
          <span class="vta-qty-val">${it.cantidad}</span>
          <button type="button" class="vta-qty-btn" data-vta-qty="${idx}" data-delta="1">+</button>
          <button type="button" class="eq-act-btn del" data-vta-del="${idx}" title="Quitar" aria-label="Quitar">✕</button>
        </div>
      </div>
    `).join("");
  }

  const total = vtaCarrito.reduce((acc, it) => acc + it.precio * it.cantidad, 0);
  const unidades = vtaCarrito.reduce((acc, it) => acc + it.cantidad, 0);
  const clienteElegido = $("vta-cliente")?.value || "";

  $("vta-resumen-total").textContent = money(total);
  $("vta-resumen-sub").textContent = `${unidades} producto(s) · genera 0 concepto(s) de nómina`;
  $("vta-total-cobrar").textContent = money(total);

  if (!clienteElegido) {
    $("vta-hint").textContent = "Selecciona un cliente.";
  } else if (!vtaCarrito.length) {
    $("vta-hint").textContent = "Agrega al menos un producto.";
  } else {
    $("vta-hint").textContent = `${unidades} unidad(es) listas para cobrar en COP.`;
  }

  $("btn-vta-registrar").classList.toggle("ready", Boolean(clienteElegido && vtaCarrito.length > 0));

  // Historial de ventas de productos
  const ventas = [...(store.ventasProductos || [])].sort((a, b) => (b.id || "").localeCompare(a.id || ""));
  const hayVentas = ventas.length > 0;
  $("vta-hist-empty").classList.toggle("hidden", hayVentas);
  $("vta-hist-wrap").classList.toggle("hidden", !hayVentas);
  $("tabla-ventas-prod").innerHTML = hayVentas
    ? ventas.map(v => `
        <tr>
          <td>${escapeHtml(fmtDiaMesCorto(v.fecha, true))}</td>
          <td><strong>${escapeHtml(v.cliente)}</strong></td>
          <td class="muted">${escapeHtml(v.resumen)}</td>
          <td><span class="fin-origen-tag">${escapeHtml(v.metodo)}</span></td>
          <td><strong class="fin-val-ing">+ ${money(v.total)}</strong></td>
        </tr>`).join("")
    : "";
}

function renderProductos() {
  sincronizarSelectsCategoriasProd();
  renderCategoriasProductos();
  renderVentaProductos();

  const cats = obtenerCategoriasProductos();
  $("prd-cat-warn").classList.toggle("hidden", cats.length > 0);

  const q = ($("prd-buscar")?.value || "").trim().toLowerCase();
  const catFiltro = $("prd-filtro-cat")?.value || "todas";
  const estFiltro = $("prd-filtro-estado")?.value || "todos";

  const filas = store.productos
    .map((p, idx) => ({
      p,
      idx,
      activo: p.activo !== false,
      cat: p.categoria || "Sin categoría",
      stock: Number(p.stock ?? 0),
      precio: Number(p.precio || 0),
    }))
    .filter(({ p, activo, cat }) => {
      if (catFiltro !== "todas" && cat !== catFiltro) return false;
      if (estFiltro === "activo" && !activo) return false;
      if (estFiltro === "inactivo" && activo) return false;
      if (!q) return true;
      return (
        (p.nombre || "").toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q) ||
        (p.descripcion || "").toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      let cmp = 0;
      if (prdSortField === "precio") cmp = a.precio - b.precio;
      else if (prdSortField === "stock") cmp = a.stock - b.stock;
      else if (prdSortField === "categoria") cmp = a.cat.localeCompare(b.cat, "es");
      else cmp = (a.p.nombre || "").localeCompare(b.p.nombre || "", "es");
      return prdSortAsc ? cmp : -cmp;
    });

  const hay = filas.length > 0;
  $("prd-empty").classList.toggle("hidden", hay);
  $("prd-table-wrap").classList.toggle("hidden", !hay);

  $("tabla-productos").innerHTML = hay
    ? filas.map(({ p, idx, activo, cat, stock, precio }) => `
        <tr>
          <td>
            <strong>${escapeHtml(p.nombre)}</strong>
            ${p.descripcion ? `<div class="muted" style="font-size:0.76rem">${escapeHtml(p.descripcion)}</div>` : ""}
          </td>
          <td class="muted">${escapeHtml(cat)}</td>
          <td><strong>${stock}</strong></td>
          <td><strong>${money(precio)}</strong></td>
          <td class="center">
            <span class="eq-badge-estado ${activo ? "activo" : "inactivo"}">${activo ? "Activo" : "Inactivo"}</span>
          </td>
          <td class="center">
            <div class="eq-actions">
              <button type="button" class="eq-act-btn edit" data-prd-edit="${idx}" title="Editar producto" aria-label="Editar">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              </button>
              <button type="button" class="eq-act-btn del" data-prd-del="${idx}" title="Eliminar producto" aria-label="Eliminar">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>
              </button>
            </div>
          </td>
        </tr>`).join("")
    : "";
}

function abrirSubProductos(tab) {
  prdSubTab = tab || "lista";
  $("prd-view-list").classList.toggle("hidden", prdSubTab !== "lista");
  $("prd-view-form").classList.toggle("hidden", prdSubTab !== "crear");
  $("prd-view-venta").classList.toggle("hidden", prdSubTab !== "venta");
  $("prd-view-categorias").classList.toggle("hidden", prdSubTab !== "categorias");

  document.querySelectorAll("#sub-productos .sub-item").forEach(a => {
    a.classList.toggle("active", a.dataset.prdTab === prdSubTab);
  });
  renderProductos();
}

function abrirFormProducto(idx = null) {
  const editando = idx !== null && store.productos[idx];
  $("pr-edit-idx").value = editando ? String(idx) : "";
  $("prd-form-title").textContent = editando ? "Editar producto" : "Agregar producto";

  const p = editando ? store.productos[idx] : null;
  $("pr-nombre").value = p ? p.nombre || "" : "";
  $("pr-desc").value = p ? p.descripcion || "" : "";
  $("pr-cat-nueva").value = "";
  $("pr-cat-nueva-desc").value = "";

  const cats = obtenerCategoriasProductos();
  sincronizarSelectsCategoriasProd(p?.categoria || "");
  mostrarModoCategoriaProd(cats.length === 0);

  $("pr-precio").value = p && p.precio ? Number(p.precio).toLocaleString("es-CO") : "";
  $("pr-stock").value = p && p.stock !== undefined ? String(p.stock) : "";
  $("pr-activo").checked = p ? p.activo !== false : true;

  abrirSubProductos("crear");
  setTimeout(() => $("pr-nombre").focus(), 40);
}

function volverListaProductos() {
  abrirSubProductos("lista");
}

TurnixInits.push(() => {
  ["prd-filtro-cat", "prd-filtro-estado", "pr-cat", "vta-cliente", "vta-modal-prod"].forEach(id => {
    const el = $(id);
    if (el) ddInit(el);
  });

  $("prd-buscar").addEventListener("input", renderProductos);
  $("prd-filtro-cat").addEventListener("change", renderProductos);
  $("prd-filtro-estado").addEventListener("change", renderProductos);

  $("pr-cat").addEventListener("change", () => {
    if ($("pr-cat").value === "__nueva__") {
      $("pr-cat-nueva").value = "";
      mostrarModoCategoriaProd(true);
    }
  });
  $("btn-pr-cat-usar-lista").addEventListener("click", () => {
    const cats = obtenerCategoriasProductos();
    if (cats.length) {
      $("pr-cat").value = cats[0];
      $("pr-cat")._ddRefresh?.();
      mostrarModoCategoriaProd(false);
    }
  });

  const bindSort = (id, field) => {
    $(id).addEventListener("click", () => {
      if (prdSortField === field) prdSortAsc = !prdSortAsc;
      else { prdSortField = field; prdSortAsc = true; }
      renderProductos();
    });
  };
  bindSort("prd-sort-nombre", "nombre");
  bindSort("prd-sort-cat", "categoria");
  bindSort("prd-sort-stock", "stock");
  bindSort("prd-sort-precio", "precio");

  $("btn-nuevo-prod").addEventListener("click", () => abrirFormProducto(null));
  $("btn-prd-volver").addEventListener("click", volverListaProductos);

  $("tabla-productos").addEventListener("click", e => {
    const editBtn = e.target.closest("[data-prd-edit]");
    if (editBtn) {
      abrirFormProducto(Number(editBtn.dataset.prdEdit));
      return;
    }
    const delBtn = e.target.closest("[data-prd-del]");
    if (delBtn) {
      const idx = Number(delBtn.dataset.prdDel);
      if (!store.productos[idx]) return;
      store.productos.splice(idx, 1);
      guardarStore();
      renderTodo();
      toast("Producto eliminado");
    }
  });

  $("pr-precio").addEventListener("input", e => formatearMiles(e.target));
  $("pr-stock").addEventListener("input", e => {
    e.target.value = e.target.value.replace(/\D/g, "");
  });

  $("form-producto").addEventListener("submit", e => {
    e.preventDefault();
    const nombre = $("pr-nombre").value.trim();
    const descripcion = $("pr-desc").value.trim();
    const enModoNueva = !$("pr-cat-nueva-wrap").classList.contains("hidden");
    const categoria = (enModoNueva ? $("pr-cat-nueva").value : $("pr-cat").value).trim();
    const catDescNueva = enModoNueva ? $("pr-cat-nueva-desc").value.trim() : "";
    const precio = leerMiles($("pr-precio"));
    const stock = Number(($("pr-stock").value || "0").replace(/\D/g, ""));
    const activo = $("pr-activo").checked;

    if (!nombre) {
      $("pr-nombre").focus();
      return toast("Escribe el nombre del producto");
    }
    if (!categoria || categoria === "__nueva__") {
      $("pr-cat-nueva").focus();
      return toast("Escribe o selecciona la categoría del producto");
    }
    if (precio <= 0) {
      $("pr-precio").focus();
      return toast("Ingresa el precio del producto en pesos colombianos (COP)");
    }

    guardarCategoriaConDescripcion(categoria, catDescNueva);

    const editIdxStr = $("pr-edit-idx").value;
    const prev = editIdxStr !== "" ? store.productos[Number(editIdxStr)] : null;
    const datos = {
      id: prev ? prev.id : `pr-${Date.now()}`,
      nombre,
      descripcion,
      categoria,
      precio,
      stock,
      activo,
    };

    if (prev) {
      store.productos[Number(editIdxStr)] = datos;
      toast("Producto actualizado en COP");
    } else {
      store.productos.push(datos);
      toast("Producto registrado en COP");
    }

    guardarStore();
    volverListaProductos();
    renderTodo();
  });

  // ===== Eventos de Venta de Productos =====
  $("vta-tabs").addEventListener("click", e => {
    const btn = e.target.closest("[data-vta-tab]");
    if (!btn) return;
    vtaSubTab = btn.dataset.vtaTab;
    $("vta-tabs").querySelectorAll(".fin-reg-tab").forEach(b => b.classList.toggle("active", b === btn));
    $("vta-panel-nueva").classList.toggle("hidden", vtaSubTab !== "nueva");
    $("vta-panel-historial").classList.toggle("hidden", vtaSubTab !== "historial");
    renderVentaProductos();
  });

  $("vta-cliente").addEventListener("change", renderVentaProductos);

  $("vta-metodos").addEventListener("click", e => {
    const pill = e.target.closest("[data-vta-metodo]");
    if (!pill) return;
    vtaMetodoPago = pill.dataset.vtaMetodo;
    $("vta-metodos").querySelectorAll(".vta-metodo-pill").forEach(b => b.classList.toggle("active", b === pill));
  });

  $("btn-vta-abrir-modal").addEventListener("click", () => {
    const activos = store.productos.filter(p => p.activo !== false);
    const sel = $("vta-modal-prod");
    sel.innerHTML = `<option value="">Buscar en el catálogo...</option>`
      + activos.map(p => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.nombre)} · ${money(p.precio)} (Stock: ${Number(p.stock ?? 0)})</option>`).join("");
    sel.value = "";
    sel._ddRefresh?.();
    $("modal-vta-producto").classList.remove("hidden");
  });

  const cerrarModalVtaProd = () => $("modal-vta-producto").classList.add("hidden");
  $("btn-vta-cerrar-modal").addEventListener("click", cerrarModalVtaProd);
  $("btn-vta-cancelar-prod").addEventListener("click", cerrarModalVtaProd);
  $("modal-vta-producto").addEventListener("click", e => {
    if (e.target === $("modal-vta-producto")) cerrarModalVtaProd();
  });

  $("btn-vta-confirmar-prod").addEventListener("click", () => {
    const prodId = $("vta-modal-prod").value;
    if (!prodId) return toast("Selecciona un producto del catálogo");
    const prod = store.productos.find(p => String(p.id) === String(prodId));
    if (!prod) return;
    const existente = vtaCarrito.find(x => String(x.id) === String(prod.id));
    if (existente) {
      existente.cantidad += 1;
    } else {
      vtaCarrito.push({ id: prod.id, nombre: prod.nombre, precio: Number(prod.precio || 0), cantidad: 1 });
    }
    cerrarModalVtaProd();
    renderVentaProductos();
  });

  $("vta-items-list").addEventListener("click", e => {
    const qtyBtn = e.target.closest("[data-vta-qty]");
    if (qtyBtn) {
      const idx = Number(qtyBtn.dataset.vtaQty);
      const delta = Number(qtyBtn.dataset.delta);
      if (vtaCarrito[idx]) {
        vtaCarrito[idx].cantidad += delta;
        if (vtaCarrito[idx].cantidad <= 0) vtaCarrito.splice(idx, 1);
        renderVentaProductos();
      }
      return;
    }
    const delBtn = e.target.closest("[data-vta-del]");
    if (delBtn) {
      vtaCarrito.splice(Number(delBtn.dataset.vtaDel), 1);
      renderVentaProductos();
    }
  });

  $("btn-vta-registrar").addEventListener("click", () => {
    const cliente = $("vta-cliente").value;
    if (!cliente) return toast("Selecciona un cliente para registrar la venta");
    if (!vtaCarrito.length) return toast("Agrega al menos un producto a la venta");

    const total = vtaCarrito.reduce((acc, it) => acc + it.precio * it.cantidad, 0);
    const resumen = vtaCarrito.map(it => `${it.cantidad}x ${it.nombre}`).join(", ");
    const fecha = hoyISO();

    // Descontar stock
    vtaCarrito.forEach(it => {
      const p = store.productos.find(x => String(x.id) === String(it.id));
      if (p) p.stock = Math.max(0, Number(p.stock ?? 0) - it.cantidad);
    });

    store.ventasProductos.push({
      id: `vp-${Date.now()}`,
      fecha,
      cliente,
      resumen,
      metodo: vtaMetodoPago,
      referencia: $("vta-ref").value.trim(),
      total,
    });

    // Registrar ingreso en movimientos para Finanzas y Rentabilidad
    store.movimientos.push({
      id: String(Date.now()),
      tipo: "ingreso",
      cat: "Ventas",
      desc: `Venta: ${resumen} (${cliente})`,
      proveedor: "",
      valor: total,
      fecha,
      formaPago: vtaMetodoPago,
      recurrente: false,
    });

    vtaCarrito = [];
    $("vta-ref").value = "";
    guardarStore();
    renderTodo();
    toast("Venta registrada en COP");
  });

  // ===== Eventos de Categorías de Productos =====
  const crearCategoriaProducto = () => {
    store.categoriasProductos ||= [];
    const cat = $("prd-nueva-cat-inp").value.trim();
    const desc = $("prd-nueva-cat-desc").value.trim();
    if (!cat) {
      $("prd-nueva-cat-inp").focus();
      return toast("Escribe el nombre de la categoría (ej. Cera)");
    }
    if (obtenerCategoriasProductos().some(c => c.toLowerCase() === cat.toLowerCase())) {
      return toast("Esa categoría ya está registrada");
    }
    guardarCategoriaConDescripcion(cat, desc);
    $("prd-nueva-cat-inp").value = "";
    $("prd-nueva-cat-desc").value = "";
    guardarStore();
    renderProductos();
    toast(`Categoría "${cat}" creada`);
  };

  $("form-cat-prod").addEventListener("submit", e => {
    e.preventDefault();
    crearCategoriaProducto();
  });
  $("btn-crear-cat-prod").addEventListener("click", e => {
    e.preventDefault();
    crearCategoriaProducto();
  });

  $("tabla-cats-prod").addEventListener("click", e => {
    const del = e.target.closest("[data-cat-prod-del]");
    if (!del) return;
    const cat = del.dataset.catProdDel;
    store.categoriasProductos = (store.categoriasProductos || []).filter(c => {
      const n = (typeof c === "string" ? c : c?.nombre || "").trim();
      return n.toLowerCase() !== cat.toLowerCase();
    });
    guardarStore();
    renderProductos();
    toast("Categoría eliminada");
  });
});
