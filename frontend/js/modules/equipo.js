// ===== Equipo de trabajo (Lista + Formulario Agregar/Editar trabajador) =====
let eqSortField = "nombre";
let eqSortAsc = true;
let eqFotoTemp = "";

function calificacionRealEspecialista(nombre) {
  const nomLow = String(nombre || "").trim().toLowerCase();
  if (!nomLow) return 0;
  const suyas = (store.resenas || []).filter(
    r => r.tipo === "trabajador" && String(r.trabajador || r.objetivo || "").trim().toLowerCase() === nomLow
  );
  if (!suyas.length) return 0;
  const suma = suyas.reduce((acc, r) => acc + Number(r.estrellas || 0), 0);
  return suma / suyas.length;
}

function renderEquipo() {
  const q = ($("eq-buscar")?.value || "").trim().toLowerCase();
  const est = $("eq-filtro-estado")?.value || "todos";

  const filtrados = store.especialistas
    .map((e, idx) => ({ e, idx }))
    .filter(({ e }) => {
      const activo = e.activo !== false;
      if (est === "activo" && !activo) return false;
      if (est === "inactivo" && activo) return false;
      if (!q) return true;
      return (e.nombre || "").toLowerCase().includes(q)
        || (e.numDoc || "").toLowerCase().includes(q)
        || (e.telefono || "").toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (eqSortField === "calificacion") {
        const diff = calificacionRealEspecialista(a.e.nombre) - calificacionRealEspecialista(b.e.nombre);
        return eqSortAsc ? diff : -diff;
      }
      const cmp = (a.e.nombre || "").localeCompare(b.e.nombre || "", "es");
      return eqSortAsc ? cmp : -cmp;
    });

  $("tabla-equipo").innerHTML = filtrados.length
    ? filtrados.map(({ e, idx }) => {
        const activo = e.activo !== false;
        const inicial = (e.nombre || "T").trim().charAt(0).toUpperCase();
        const calif = calificacionRealEspecialista(e.nombre).toFixed(1);
        const docTxt = e.numDoc ? `${e.tipoDoc || "CC"} ${e.numDoc}` : "";
        return `
          <tr>
            <td>
              <div class="eq-member-cell">
                <div class="eq-member-avatar">
                  ${e.foto ? `<img src="${escapeHtml(e.foto)}" alt="${escapeHtml(e.nombre)}" />` : escapeHtml(inicial)}
                </div>
                <div>
                  <span class="eq-member-name">${escapeHtml(e.nombre)}</span>
                  ${docTxt ? `<span class="eq-member-sub">${escapeHtml(docTxt)}</span>` : ""}
                </div>
              </div>
            </td>
            <td class="center"><span class="eq-star-rating"><span class="eq-star">★</span> ${calif}</span></td>
            <td class="center"><span class="${activo ? "eq-badge-activo" : "eq-badge-inactivo"}">${activo ? "Activo" : "Inactivo"}</span></td>
            <td class="center">
              <div class="eq-actions">
                <button type="button" class="eq-act-btn edit" data-eq-edit="${idx}" title="Editar trabajador" aria-label="Editar">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                </button>
                <button type="button" class="eq-act-btn del" data-eq-del="${idx}" title="Eliminar trabajador" aria-label="Eliminar">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                </button>
              </div>
            </td>
          </tr>`;
      }).join("")
    : `<tr><td colspan="4" class="muted" style="text-align:center;padding:2rem">No se encontraron miembros con ese criterio.</td></tr>`;
}

function cambiarTabEquipo(tab) {
  const esDatos = tab === "datos";
  $("eq-tab-datos").classList.toggle("active", esDatos);
  $("eq-tab-horario").classList.toggle("active", !esDatos);
  $("eq-panel-datos").style.display = esDatos ? "flex" : "none";
  $("eq-panel-horario").style.display = esDatos ? "none" : "flex";
}

function actualizarPreviewSideEquipo() {
  const nombre = $("es-nombre").value.trim();
  $("eq-side-name").textContent = nombre || "Nuevo trabajador";
  $("eq-side-initial").textContent = (nombre || "N").charAt(0).toUpperCase();

  if (eqFotoTemp) {
    $("es-foto-img").src = eqFotoTemp;
    $("es-foto-img").style.display = "block";
    $("es-foto-placeholder").style.display = "none";
    $("eq-side-img").src = eqFotoTemp;
    $("eq-side-img").style.display = "block";
    $("eq-side-initial").style.display = "none";
  } else {
    $("es-foto-img").style.display = "none";
    $("es-foto-placeholder").style.display = "block";
    $("eq-side-img").style.display = "none";
    $("eq-side-initial").style.display = "inline";
  }
}

function eqTurnosDefault() {
  return {
    mananaActiva: true,
    mananaIni: { h: 9, m: 0, p: "AM" },
    mananaFin: { h: 12, m: 0, p: "PM" },
    tardeActiva: true,
    tardeIni: { h: 12, m: 0, p: "PM" },
    tardeFin: { h: 6, m: 0, p: "PM" },
  };
}

let eqTurnosState = eqTurnosDefault();

function renderTurnosEquipoUI() {
  $("eq-turno-manana").checked = eqTurnosState.mananaActiva;
  $("eq-turno-tarde").checked = eqTurnosState.tardeActiva;
  $("eq-manana-times").classList.toggle("disabled", !eqTurnosState.mananaActiva);
  $("eq-tarde-times").classList.toggle("disabled", !eqTurnosState.tardeActiva);

  const fmtMin = m => String(m).padStart(2, "0");
  $("tm-ini-h").textContent = eqTurnosState.mananaIni.h;
  $("tm-ini-m").textContent = fmtMin(eqTurnosState.mananaIni.m);
  $("tm-ini-p").textContent = eqTurnosState.mananaIni.p;
  $("tm-fin-h").textContent = eqTurnosState.mananaFin.h;
  $("tm-fin-m").textContent = fmtMin(eqTurnosState.mananaFin.m);
  $("tm-fin-p").textContent = eqTurnosState.mananaFin.p;

  $("tt-ini-h").textContent = eqTurnosState.tardeIni.h;
  $("tt-ini-m").textContent = fmtMin(eqTurnosState.tardeIni.m);
  $("tt-ini-p").textContent = eqTurnosState.tardeIni.p;
  $("tt-fin-h").textContent = eqTurnosState.tardeFin.h;
  $("tt-fin-m").textContent = fmtMin(eqTurnosState.tardeFin.m);
  $("tt-fin-p").textContent = eqTurnosState.tardeFin.p;
  if (typeof habilitarEscrituraTurnos === "function") {
    habilitarEscrituraTurnos("", () => eqTurnosState, renderTurnosEquipoUI);
  }
}

function fmtTurno24(t) {
  let h24 = Number(t.h) % 12;
  if (t.p === "PM") h24 += 12;
  return `${String(h24).padStart(2, "0")}:${String(t.m).padStart(2, "0")}`;
}

function resumirHorarioTurnos(st) {
  const tramos = [];
  if (st.mananaActiva) tramos.push(`${fmtTurno24(st.mananaIni)} - ${fmtTurno24(st.mananaFin)}`);
  if (st.tardeActiva) tramos.push(`${fmtTurno24(st.tardeIni)} - ${fmtTurno24(st.tardeFin)}`);
  if (!tramos.length) return "Sin horario";
  if (st.mananaActiva && st.tardeActiva) {
    return `${fmtTurno24(st.mananaIni)} - ${fmtTurno24(st.tardeFin)}`;
  }
  return tramos.join(" / ");
}

function abrirFormEquipo(idx = null) {
  if (idx === null || !store.especialistas[idx]) {
    const maxTrab = typeof maxTrabajadoresPermitidos === "function" ? maxTrabajadoresPermitidos() : 20;
    if ((store.especialistas || []).length >= maxTrab) {
      const msg = maxTrab <= 2
        ? "Tu Plan Básico permite hasta 2 trabajadores. Actualiza al Plan Premium ($ 59.900) para agregar hasta 20 trabajadores."
        : "Has alcanzado el límite de 20 trabajadores del Plan Premium.";
      toast(msg, "warn");
      return;
    }
  }
  $("equipo-lista-view").style.display = "none";
  $("equipo-form-view").style.display = "block";
  cambiarTabEquipo("datos");

  if (idx === null || !store.especialistas[idx]) {
    $("eq-form-title").textContent = "Agregar trabajador";
    $("es-edit-idx").value = "";
    eqFotoTemp = "";
    $("es-nombre").value = "";
    if ($("es-usuario")) $("es-usuario").value = "";
    if ($("es-correo")) $("es-correo").value = "";
    $("es-tipo-doc").value = "CC";
    $("es-num-doc").value = "";
    $("es-tel").value = "";
    $("es-activo").checked = true;
    if ($("es-chk-terminos")) $("es-chk-terminos").checked = false;
    if ($("es-chk-privacidad")) $("es-chk-privacidad").checked = false;
    const defDays = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
    $("eq-horario-days").querySelectorAll(".eq-day-input").forEach(inp => {
      inp.checked = defDays.includes(inp.dataset.day);
    });
    eqTurnosState = eqTurnosDefault();
  } else {
    const e = store.especialistas[idx];
    $("eq-form-title").textContent = "Editar trabajador";
    $("es-edit-idx").value = String(idx);
    eqFotoTemp = e.foto || "";
    $("es-nombre").value = e.nombre || "";
    if ($("es-usuario")) $("es-usuario").value = e.usuario || "";
    if ($("es-correo")) $("es-correo").value = e.correo || "";
    $("es-tipo-doc").value = e.tipoDoc || "CC";
    $("es-num-doc").value = e.numDoc || "";
    $("es-tel").value = String(e.telefono || "").replace(/^\+57\s*/, "").replace(/\D/g, "").slice(0, 10);
    $("es-activo").checked = e.activo !== false;
    if ($("es-chk-terminos")) $("es-chk-terminos").checked = true;
    if ($("es-chk-privacidad")) $("es-chk-privacidad").checked = true;
    const dias = e.diasLaborales || ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
    $("eq-horario-days").querySelectorAll(".eq-day-input").forEach(inp => {
      inp.checked = dias.includes(inp.dataset.day);
    });
    const def = eqTurnosDefault();
    eqTurnosState = e.turnos
      ? {
          mananaActiva: Boolean(e.turnos.mananaActiva),
          mananaIni: { ...(e.turnos.mananaIni || def.mananaIni) },
          mananaFin: { ...(e.turnos.mananaFin || def.mananaFin) },
          tardeActiva: Boolean(e.turnos.tardeActiva),
          tardeIni: { ...(e.turnos.tardeIni || def.tardeIni) },
          tardeFin: { ...(e.turnos.tardeFin || def.tardeFin) },
        }
      : def;
  }
  renderTurnosEquipoUI();
  actualizarPreviewSideEquipo();
}

function volverListaEquipo() {
  $("equipo-form-view").style.display = "none";
  $("equipo-lista-view").style.display = "block";
}


TurnixInits.push(() => {
$("eq-buscar").addEventListener("input", renderEquipo);
$("eq-filtro-estado").addEventListener("change", renderEquipo);
$("eq-sort-nombre").addEventListener("click", () => {
  eqSortAsc = eqSortField === "nombre" ? !eqSortAsc : true;
  eqSortField = "nombre";
  renderEquipo();
});
$("eq-sort-calif").addEventListener("click", () => {
  eqSortAsc = eqSortField === "calificacion" ? !eqSortAsc : false;
  eqSortField = "calificacion";
  renderEquipo();
});

$("btn-eq-volver").addEventListener("click", volverListaEquipo);
$("eq-tab-datos").addEventListener("click", () => cambiarTabEquipo("datos"));
$("eq-tab-horario").addEventListener("click", () => cambiarTabEquipo("horario"));
$("btn-eq-atras").addEventListener("click", () => cambiarTabEquipo("datos"));
$("es-nombre").addEventListener("input", actualizarPreviewSideEquipo);

$("es-num-doc").addEventListener("input", e => {
  e.target.value = e.target.value.replace(/\D/g, "");
});
$("es-tel").addEventListener("input", e => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
});

$("eq-turno-manana").addEventListener("change", e => {
  eqTurnosState.mananaActiva = e.target.checked;
  renderTurnosEquipoUI();
});
$("eq-turno-tarde").addEventListener("change", e => {
  eqTurnosState.tardeActiva = e.target.checked;
  renderTurnosEquipoUI();
});

$("eq-panel-horario").addEventListener("click", e => {
  const btn = e.target.closest("[data-picker][data-step]");
  if (!btn) return;
  const picker = eqTurnosState[btn.dataset.picker];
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
  renderTurnosEquipoUI();
});

$("es-foto-file").addEventListener("change", e => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const size = 220;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      const minSide = Math.min(img.width, img.height);
      const sx = (img.width - minSide) / 2;
      const sy = (img.height - minSide) / 2;
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
      eqFotoTemp = canvas.toDataURL("image/jpeg", 0.8);
      actualizarPreviewSideEquipo();
    };
    img.src = String(reader.result || "");
  };
  reader.readAsDataURL(file);
  e.target.value = "";
});

$("btn-eq-siguiente").addEventListener("click", () => {
  const nombre = $("es-nombre").value.trim();
  const numDoc = $("es-num-doc").value.trim();
  if (!nombre) {
    $("es-nombre").focus();
    return toast("Ingresa el nombre completo del trabajador");
  }
  if (!numDoc) {
    $("es-num-doc").focus();
    return toast("Ingresa la cédula o NIT del trabajador");
  }
  if ($("es-chk-terminos") && !$("es-chk-terminos").checked) {
    return toast("Marca la casilla de aceptación de Términos y Condiciones del trabajador", "warn");
  }
  if ($("es-chk-privacidad") && !$("es-chk-privacidad").checked) {
    return toast("Marca la autorización de Política de Privacidad (Ley 1581 de 2012) del trabajador", "warn");
  }
  cambiarTabEquipo("horario");
});

$("tabla-equipo").addEventListener("click", e => {
  const editBtn = e.target.closest("[data-eq-edit]");
  if (editBtn) {
    abrirFormEquipo(Number(editBtn.dataset.eqEdit));
    return;
  }
  const delBtn = e.target.closest("[data-eq-del]");
  if (delBtn) {
    const idx = Number(delBtn.dataset.eqDel);
    const eliminado = store.especialistas[idx];
    if (!eliminado) return;
    store.especialistas.splice(idx, 1);
    store.wizardWorkers = store.wizardWorkers.filter(w => w.id !== eliminado.id && w.nombre !== eliminado.nombre);
    if (!store.wizardWorkers.length) {
      store.wizardWorkers = [{ id: "w-1", nombre: "", tipoDoc: "CC", numDoc: "" }];
    }
    store.pasos[1] = store.especialistas.length > 0;
    guardarStore();
    renderTodo();
    toast("Trabajador eliminado");
  }
});

$("btn-nuevo-esp").addEventListener("click", () => abrirFormEquipo(null));

// Bloquear espacios en tiempo real en Nombre de usuario
$("es-usuario")?.addEventListener("keydown", ev => {
  if (ev.key === " ") ev.preventDefault();
});
$("es-usuario")?.addEventListener("input", ev => {
  const sinEsp = ev.target.value.replace(/\s+/g, "");
  if (sinEsp !== ev.target.value) ev.target.value = sinEsp;
});

$("form-especialista").addEventListener("submit", async e => {
  e.preventDefault();
  const nombre = $("es-nombre").value.trim();
  const usuario = ($("es-usuario")?.value || "").replace(/\s+/g, "").trim();
  const correo = ($("es-correo")?.value || "").trim().toLowerCase();
  const tipoDoc = $("es-tipo-doc").value;
  const numDoc = $("es-num-doc").value.trim();
  const telDigits = $("es-tel").value.trim();
  const telefono = telDigits ? `+57 ${telDigits}` : "";
  const activo = $("es-activo").checked;
  const diasLaborales = Array.from($("eq-horario-days").querySelectorAll(".eq-day-input:checked"))
    .map(inp => inp.dataset.day);
  const turnosGuardados = {
    mananaActiva: eqTurnosState.mananaActiva,
    mananaIni: { ...eqTurnosState.mananaIni },
    mananaFin: { ...eqTurnosState.mananaFin },
    tardeActiva: eqTurnosState.tardeActiva,
    tardeIni: { ...eqTurnosState.tardeIni },
    tardeFin: { ...eqTurnosState.tardeFin },
  };
  const horarioTexto = resumirHorarioTurnos(turnosGuardados);

  if (!nombre) {
    cambiarTabEquipo("datos");
    $("es-nombre").focus();
    return toast("Ingresa el nombre completo del trabajador");
  }
  if (!numDoc) {
    cambiarTabEquipo("datos");
    $("es-num-doc").focus();
    return toast("Ingresa la cédula o NIT del trabajador");
  }
  if ($("es-chk-terminos") && !$("es-chk-terminos").checked) {
    cambiarTabEquipo("datos");
    return toast("Marca la casilla de aceptación de Términos y Condiciones del trabajador", "warn");
  }
  if ($("es-chk-privacidad") && !$("es-chk-privacidad").checked) {
    cambiarTabEquipo("datos");
    return toast("Marca la autorización de Política de Privacidad (Ley 1581 de 2012) del trabajador", "warn");
  }

  if (window.TurnixLegal?.registrarConsentimiento) {
    window.TurnixLegal.registrarConsentimiento({
      titular_nombre: nombre,
      titular_identificador: `${tipoDoc} ${numDoc}`,
      rol_titular: "especialista",
      formulario_origen: "registro_especialista",
      acepto_terminos: true,
      acepto_privacidad: true,
      id_establecimiento: user?.id_establecimiento || "",
      negocio_nombre: user?.nombre || "Turnix",
      metodo_aceptacion: "Doble casilla independiente de verificación expresa (Opt-in) en Equipo de Trabajo",
      datos_recolectados: ["nombre", "documento_identidad", "telefono_whatsapp_opcional", "correo_opcional"],
    });
  }

  const editIdxRaw = $("es-edit-idx").value;
  const editIdxNum = editIdxRaw !== "" ? Number(editIdxRaw) : -1;
  if (editIdxNum < 0) {
    const maxTrab = typeof maxTrabajadoresPermitidos === "function" ? maxTrabajadoresPermitidos() : 20;
    if ((store.especialistas || []).length >= maxTrab) {
      const msg = maxTrab <= 2
        ? "Tu Plan Básico permite hasta 2 trabajadores. Actualiza al Plan Premium ($ 59.900) para agregar hasta 20 trabajadores."
        : "Has alcanzado el límite de 20 trabajadores del Plan Premium.";
      return toast(msg, "warn");
    }
  }
  if (usuario) {
    if (/\s/.test(usuario)) {
      cambiarTabEquipo("datos");
      $("es-usuario")?.focus();
      return toast("El nombre de usuario no puede llevar espacios", "warn");
    }
    const uLow = usuario.toLowerCase();
    const dupLocal = store.especialistas.some(
      (esp, i) => i !== editIdxNum && String(esp.usuario || "").trim().toLowerCase() === uLow
    ) || String(user?.nombre || "").trim().toLowerCase() === uLow;
    if (dupLocal) {
      cambiarTabEquipo("datos");
      $("es-usuario")?.focus();
      return toast("Ese nombre de usuario ya está en uso. Elige uno diferente.", "warn");
    }
    try {
      const prevEspId = editIdxNum >= 0 ? String(store.especialistas[editIdxNum]?.id || "") : "";
      const { ok, data } = await TurnixApi.sync.checkUsuario(usuario, prevEspId);
      if (ok && data && data.disponible === false) {
        cambiarTabEquipo("datos");
        $("es-usuario")?.focus();
        return toast("Ese nombre de usuario ya existe en el sistema. Elige otro.", "warn");
      }
    } catch {}
  }

  if (editIdxRaw !== "" && store.especialistas[Number(editIdxRaw)]) {
    const idx = Number(editIdxRaw);
    const prev = store.especialistas[idx];
    const nombreAnterior = prev.nombre;
    store.especialistas[idx] = {
      ...prev,
      nombre,
      usuario,
      correo,
      tipoDoc,
      numDoc,
      telefono,
      foto: eqFotoTemp,
      diasLaborales: diasLaborales.length ? diasLaborales : ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"],
      turnos: turnosGuardados,
      horario: horarioTexto,
      activo,
    };

    // Sincronizar nombre e identidad en wizardWorkers y referencias existentes
    const ww = store.wizardWorkers.find(w => w.id === prev.id || w.nombre === nombreAnterior);
    if (ww) {
      ww.nombre = nombre;
      ww.tipoDoc = tipoDoc;
      ww.numDoc = numDoc;
    }
    if (nombreAnterior && nombreAnterior !== nombre) {
      store.citas.forEach(c => { if (c.especialista === nombreAnterior) c.especialista = nombre; });
      store.nominaConceptos.forEach(cn => { if (cn.empleado === nombreAnterior) cn.empleado = nombre; });
      [store.servicios, store.wizardCatalogo].forEach(arr => {
        arr.forEach(sv => {
          if (Array.isArray(sv.especialistas)) {
            sv.especialistas = sv.especialistas.map(n => (n === nombreAnterior ? nombre : n));
          }
        });
      });
    }
    toast("Trabajador actualizado");
  } else {
    const nuevo = {
      id: `w-${Date.now()}`,
      nombre,
      usuario,
      correo,
      tipoDoc,
      numDoc,
      telefono,
      foto: eqFotoTemp,
      calificacion: 0,
      diasLaborales: diasLaborales.length ? diasLaborales : ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"],
      turnos: turnosGuardados,
      especialidad: user.vertical ? `Especialista · ${user.vertical}` : "Especialista",
      horario: horarioTexto,
      activo,
    };
    store.especialistas.push(nuevo);
    const emptySlot = store.wizardWorkers.find(w => !(w.nombre || "").trim());
    if (emptySlot) {
      emptySlot.id = nuevo.id;
      emptySlot.nombre = nuevo.nombre;
      emptySlot.tipoDoc = tipoDoc;
      emptySlot.numDoc = numDoc;
    } else {
      store.wizardWorkers.push({ id: nuevo.id, nombre: nuevo.nombre, tipoDoc, numDoc });
    }
    toast("Trabajador agregado");
  }

  store.pasos[1] = store.especialistas.length > 0;
  guardarStore();
  renderTodo();
  volverListaEquipo();
});

  document.querySelectorAll("select.eq-select").forEach(ddInit);
});