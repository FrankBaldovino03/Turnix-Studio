// ===== Reservas por Enlace (Filtro por Día, Semana y Mes) =====
let enlPeriodo = "dia";
let enlFechaRef = hoyISO();

function toLocalISO(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function obtenerRangoEnlace(periodo, isoRef) {
  const [y, m, d] = (isoRef || hoyISO()).split("-").map(Number);
  const base = new Date(y, m - 1, d);

  if (periodo === "semana") {
    const dow = (base.getDay() + 6) % 7; // Lunes = 0 ... Domingo = 6
    const ini = new Date(base);
    ini.setDate(base.getDate() - dow);
    const fin = new Date(ini);
    fin.setDate(ini.getDate() + 6);
    const inicio = toLocalISO(ini);
    const finIso = toLocalISO(fin);
    return {
      inicio,
      fin: finIso,
      label: `${fmtDiaMesCorto(inicio)} – ${fmtDiaMesCorto(finIso, true)}`,
    };
  }

  if (periodo === "mes") {
    const ini = new Date(y, m - 1, 1);
    const fin = new Date(y, m, 0);
    const mesNombre = ini.toLocaleDateString("es-CO", { month: "long", year: "numeric" });
    return {
      inicio: toLocalISO(ini),
      fin: toLocalISO(fin),
      label: mesNombre.charAt(0).toUpperCase() + mesNombre.slice(1),
    };
  }

  const dia = toLocalISO(base);
  return {
    inicio: dia,
    fin: dia,
    label: fmtFechaLegible(dia),
  };
}

function renderReservasEnlace() {
  const rango = obtenerRangoEnlace(enlPeriodo, enlFechaRef);
  $("enl-fecha").value = enlFechaRef;
  $("enl-rango-label").textContent = rango.label;

  const q = ($("enl-buscar")?.value || "").trim().toLowerCase();
  const est = $("enl-filtro-estado")?.value || "todos";

  const enRango = store.citas
    .filter(c => {
      const f = c.fecha || hoyISO();
      return f >= rango.inicio && f <= rango.fin;
    })
    .filter(c => (est === "todos" ? true : c.estado === est))
    .filter(c => {
      if (!q) return true;
      return (c.cliente || "").toLowerCase().includes(q)
        || (c.telefono || "").toLowerCase().includes(q)
        || (c.servicio || "").toLowerCase().includes(q)
        || (c.especialista || "").toLowerCase().includes(q);
    })
    .sort((a, b) => (a.fecha || "").localeCompare(b.fecha || "") || (a.hora || "").localeCompare(b.hora || ""));

  $("enl-kpi-total").textContent = String(enRango.length);
  $("enl-kpi-comp").textContent = String(
    enRango.filter(c => c.estado === "completada" || c.estado === "pagada").length
  );
  const totalCop = enRango
    .filter(c => c.estado !== "cancelada" && !c.cortesia)
    .reduce((acc, c) => acc + Number(c.precio || 0), 0);
  $("enl-kpi-valor").textContent = money(totalCop);

  const estadoTexto = {
    agendada: "Agendada",
    progreso: "En progreso",
    completada: "Completada",
    pagada: "Pagada",
    cancelada: "Cancelada",
  };

  $("tabla-reservas-enlace").innerHTML = enRango.length
    ? enRango.map(c => {
        const valorTxt = c.cortesia ? "Cortesía" : money(c.precio);
        const horaTxt = c.horaFin ? `${fmtHora12(c.hora)} – ${fmtHora12(c.horaFin)}` : fmtHora12(c.hora);
        return `
          <tr>
            <td>
              <span class="eq-member-name">${escapeHtml(fmtDiaMesCorto(c.fecha || hoyISO(), true))}</span>
              <span class="eq-member-sub">${escapeHtml(horaTxt)}</span>
            </td>
            <td>
              <span class="eq-member-name">${escapeHtml(c.cliente)}</span>
              ${c.telefono ? `<span class="eq-member-sub">${escapeHtml(c.telefono)}</span>` : ""}
            </td>
            <td>${escapeHtml(c.servicio)}</td>
            <td>${escapeHtml(c.especialista || "-")}</td>
            <td><strong>${escapeHtml(valorTxt)}</strong></td>
            <td class="center"><span class="enl-st-badge ${escapeHtml(c.estado)}">${escapeHtml(estadoTexto[c.estado] || c.estado)}</span></td>
          </tr>`;
      }).join("")
    : `<tr><td colspan="6" class="muted" style="text-align:center;padding:2rem">No hay reservas registradas en este periodo (${escapeHtml(rango.label)}).</td></tr>`;
}


function moverFechaEnlace(dir) {
  const [y, m, d] = (enlFechaRef || hoyISO()).split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (enlPeriodo === "mes") {
    dt.setMonth(dt.getMonth() + dir);
  } else if (enlPeriodo === "semana") {
    dt.setDate(dt.getDate() + dir * 7);
  } else {
    dt.setDate(dt.getDate() + dir);
  }
  enlFechaRef = toLocalISO(dt);
  renderReservasEnlace();
}

TurnixInits.push(() => {
$("enl-periodo-tabs").addEventListener("click", e => {
  const btn = e.target.closest("[data-enl-per]");
  if (!btn) return;
  enlPeriodo = btn.dataset.enlPer;
  $("enl-periodo-tabs").querySelectorAll(".enl-per-btn").forEach(b => {
    b.classList.toggle("active", b === btn);
  });
  renderReservasEnlace();
});
$("enl-prev").addEventListener("click", () => moverFechaEnlace(-1));
$("enl-next").addEventListener("click", () => moverFechaEnlace(1));
$("enl-hoy").addEventListener("click", () => {
  enlFechaRef = hoyISO();
  renderReservasEnlace();
});
$("enl-buscar").addEventListener("input", renderReservasEnlace);
$("enl-filtro-estado").addEventListener("change", renderReservasEnlace);
$("btn-nueva-reserva-enlace").addEventListener("click", () => {
  abrirModalCita(false);
  $("c-fecha").value = enlFechaRef;
});

  dpInit(
"enl-fecha"
, { mode: 
"single"
, def: () => ({ desde: hoyISO() }), placeholder: 
"Fecha"
, texto: s => isoCorto(s.desde, true), onChange: () => { enlFechaRef = dpGet(
"enl-fecha"
).desde; renderReservasEnlace(); } });

  $("btn-abrir-enlace-pub")?.addEventListener("click", () => {
    const url = $("public-booking-url")?.value;
    if (url) window.open(url, "_blank", "noopener");
  });
});