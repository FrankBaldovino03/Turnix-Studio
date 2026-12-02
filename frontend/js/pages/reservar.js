(() => {
  const $ = id => document.getElementById(id);
  const slug = decodeURIComponent(location.pathname.split("/").filter(Boolean).pop() || "mi-estudio");

  const hoyLocalISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  let pubData = null;
  let selServicio = null;
  let selEspecialista = "__cualquiera__";
  let selFecha = hoyLocalISO();
  let selHora = "";
  let selCatFiltro = "Servicios";
  let modoCalendarioMes = false;
  let calMesRef = new Date();

  const money = n => "$ " + Math.round(Number(n || 0)).toLocaleString("es-CO");

  const fmtHora12 = hhmm => {
    const [h, m] = String(hhmm || "08:00").split(":").map(Number);
    const suf = h >= 12 ? "pm" : "am";
    return `${String(h % 12 || 12).padStart(2, "0")}:${String(m).padStart(2, "0")}${suf}`;
  };

  const parseHora12A24 = (txt, defH) => {
    const m = String(txt || "").trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    if (!m) return defH * 60;
    let h = Number(m[1]);
    const mins = Number(m[2]);
    const p = (m[3] || "").toUpperCase();
    if (p === "PM" && h < 12) h += 12;
    if (p === "AM" && h === 12) h = 0;
    return h * 60 + mins;
  };

  const turnoAMin = t => {
    if (!t) return 0;
    let h24 = Number(t.h) % 12;
    if (t.p === "PM") h24 += 12;
    return h24 * 60 + Number(t.m || 0);
  };

  const isoADate = iso => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  };

  const dateAIso = dt =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;

  function aplicarTemaPublico() {
    document.documentElement.classList.remove("tema-claro");
  }

  function textoResumen() {
    if (!selServicio || !selFecha || !selHora) return "";
    const precioTxt = selServicio.precio !== null ? ` · ${money(selServicio.precio)}` : "";
    const espTxt = selEspecialista === "__cualquiera__" ? "Cualquier disponible" : selEspecialista;
    return `${selServicio.nombre}${precioTxt} · ${selFecha} a las ${fmtHora12(selHora)} (${espTxt})`;
  }

  function actualizarResumen() {
    const txt = textoResumen();
    $("pub-sum-text").textContent = txt || "Selecciona un servicio, fecha y hora";
    if ($("pub-chosen-summary")) $("pub-chosen-summary").textContent = txt || "—";
  }

  function irAPaso(num) {
    const esPaso2 = num === 2;
    $("pub-pane-1").classList.toggle("hidden", esPaso2);
    $("pub-pane-2").classList.toggle("hidden", !esPaso2);
    $("pub-pill-1").classList.toggle("active", !esPaso2);
    $("pub-pill-1").classList.toggle("done", esPaso2);
    $("pub-pill-2").classList.toggle("active", esPaso2);
    $("pub-step-line").classList.toggle("done", esPaso2);
    $("pub-error-1").classList.add("hidden");
    $("pub-error-2").classList.add("hidden");
    if (esPaso2) {
      actualizarResumen();
      setTimeout(() => $("pub-cli-nombre")?.focus(), 40);
    }
    $("pub-booking-card")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function iconoServicioSvg(nombreOCat, size = 32) {
    const c = String(nombreOCat || "").toLowerCase();
    // Cortes / Barba / Cabello: tijeras + peine
    if (/(corte|barba|afeitado|pelo|cabello|peluqu)/.test(c)) {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="6.5" r="2.3"/><circle cx="5.5" cy="17.5" r="2.3"/><path d="M7.4 8.1 19 19"/><path d="M7.4 15.9 19 5"/><path d="m14.5 4.2 5.3 5.3-1.8 1.8-5.3-5.3z"/><path d="m16.2 6.8-1.1 1.1M17.6 8.2l-1.1 1.1"/></svg>`;
    }
    // Cejas / Maquillaje / Depilación: ceja arqueada + perfilador
    if (/(ceja|maquill|pestana|depil)/.test(c)) {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5c2.8-3.6 7.5-4.8 13.5-2.6-4.2-.6-8 .2-11.2 2.9Z"/><path d="M13 20l6.8-6.8-2.2-2.2L10.8 17.8 10 20.8 13 20Z"/><path d="M16.2 12.4l2.2 2.2"/></svg>`;
    }
    // Promoción / Combo / Oferta: etiqueta de porcentaje %
    if (/(promo|oferta|descuento|combo|\+)/.test(c)) {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L3 13V4a1 1 0 0 1 1-1h9l7.59 7.59a2 2 0 0 1 0 2.82Z"/><circle cx="8" cy="8" r="1.2" fill="currentColor"/><line x1="9.5" y1="14.5" x2="14.5" y2="9.5"/><circle cx="10" cy="10" r="0.8"/><circle cx="14" cy="14" r="0.8"/></svg>`;
    }
    // Limpieza facial / Rostro: cara relajada con destellos
    if (/(facial|limpieza|hydra|piel|rostro)/.test(c)) {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7.2"/><path d="M8.5 11.2c.6.8 1.4.8 2 0M13.5 11.2c.6.8 1.4.8 2 0"/><path d="M9.6 14.8c1.4 1.1 3.4 1.1 4.8 0"/><path d="M4.5 5.5v2M3.5 6.5h2M19.5 16.5v2M18.5 17.5h2"/></svg>`;
    }
    // Uñas / Manicure / Pedicure: frasco de esmalte
    if (/(una|manicure|pedicure|acrilic|semi)/.test(c)) {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><rect x="9.5" y="3" width="5" height="6" rx="1"/><path d="M7.5 11.5A2.5 2.5 0 0 1 10 9h4a2.5 2.5 0 0 1 2.5 2.5V19a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2v-7.5Z"/><path d="M10 14h4"/></svg>`;
    }
    // Color / Tinte: gota y brocha
    if (/(color|tinte|balayage|raiz|pigment)/.test(c)) {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.7 17.6 8.3a8 8 0 1 1-11.2 0L12 2.7Z"/><path d="M9.5 15.5a3 3 0 0 0 3 3"/></svg>`;
    }
    // Masajes / Spa / Bienestar
    if (/(masaje|spa|relaj|drenaje|ritual)/.test(c)) {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20c4.5-3.2 7-6.8 7-10.5A7 7 0 0 0 5 9.5C5 13.2 7.5 16.8 12 20Z"/><path d="M12 6.5c1.5 2 2.2 3.8 2.2 5.2a2.2 2.2 0 1 1-4.4 0c0-1.4.7-3.2 2.2-5.2Z"/></svg>`;
    }
    // Servicios (todos / catálogo general): tarjeta de lista de servicios con destello
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M16.5 13.5v6M13.5 16.5h6"/></svg>`;
  }

  function renderCategoriasCirculos() {
    const cont = $("pub-cat-circles");
    if (!cont) return;
    const list = pubData?.servicios || [];
    const mapaCats = new Map();
    list.forEach(s => {
      const cat = (s.categoria || "").trim();
      if (!cat) return;
      const key = cat.toLowerCase();
      if (key === "servicios" || key === "general") return;
      if (!mapaCats.has(key)) mapaCats.set(key, cat);
    });
    const catsUnicas = ["Servicios", ...Array.from(mapaCats.values())];
    if (!catsUnicas.includes(selCatFiltro)) selCatFiltro = "Servicios";

    cont.innerHTML = catsUnicas.map(cat => `
      <button type="button" class="pub-cat-circle ${selCatFiltro === cat ? "active" : ""}" data-pub-cat="${cat}">
        ${iconoServicioSvg(cat === "Servicios" ? "catalogo general" : cat, 32)}
        <span>${cat}</span>
      </button>
    `).join("");
    if ($("pub-cat-active-title")) {
      $("pub-cat-active-title").textContent = selCatFiltro === "Servicios" ? "Todos los servicios" : selCatFiltro;
    }
  }

  const descAbiertas = new Set();

  function renderServicios() {
    const list = pubData?.servicios || [];
    if (!list.length) {
      $("pub-services-grid").innerHTML = `<p style="color:var(--pub-muted)">Este negocio aún no tiene servicios publicados.</p>`;
      return;
    }
    const q = ($("pub-svc-search")?.value || "").trim().toLowerCase();
    const filtroNorm = selCatFiltro.toLowerCase();
    const filtrados = list
      .map((s, origIdx) => ({ s, origIdx }))
      .filter(({ s }) => {
        if (selCatFiltro !== "Servicios") {
          const catS = (s.categoria || "").trim().toLowerCase();
          if (catS !== filtroNorm) return false;
        }
        if (q && !(s.nombre || "").toLowerCase().includes(q)) return false;
        return true;
      });

    $("pub-services-grid").innerHTML = filtrados.length
      ? filtrados.map(({ s, origIdx }) => `
        <button type="button" class="pub-svc-card ${selServicio?.nombre === s.nombre ? "active" : ""}" data-svc-idx="${origIdx}">
          <span class="pub-svc-ck">✓</span>
          ${s.foto
            ? `<img src="${s.foto}" alt="${s.nombre}" style="width:100%;height:126px;border-radius:10px;object-fit:cover;display:block;margin-bottom:0.6rem;border:1px solid var(--pub-border);" />`
            : ""}
          <div style="display:flex;align-items:center;gap:0.55rem;color:var(--pub-gold);">
            ${!s.foto ? iconoServicioSvg(`${s.nombre} ${s.categoria || ""}`, 24) : ""}
            <strong style="color:var(--pub-text);padding-right:1.25rem;">${s.nombre}</strong>
          </div>
          ${s.descripcion
            ? `
              <p class="pub-svc-desc ${descAbiertas.has(origIdx) ? "" : "hidden"}" style="margin:0.3rem 0 0.25rem;font-size:0.8rem;line-height:1.42;color:var(--pub-muted);text-align:left;">${String(s.descripcion).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>
              <span class="pub-svc-more" role="button" tabindex="0" data-svc-more="${origIdx}" style="align-self:flex-start;font-size:0.76rem;font-weight:700;color:var(--pub-gold);text-decoration:underline;margin:0.1rem 0 0.2rem;cursor:pointer;">${descAbiertas.has(origIdx) ? "Ver menos" : "Ver más"}</span>
            `
            : ""}
          <small>⏱ ${s.duracion} min · ${s.categoria || "General"}</small>
          ${s.precio !== null ? `<span class="pub-svc-price">${money(s.precio)}</span>` : ""}
        </button>
      `).join("")
      : `<p style="color:var(--pub-muted);grid-column:1/-1">No se encontraron servicios con ese filtro.</p>`;
  }

  function renderEspecialistas() {
    const esps = pubData?.especialistas || [];
    const icoTodos = `<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`;
    const icoPersona = `<svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6.5 8-6.5s8 2.5 8 6.5"/></svg>`;
    const items = [
      { nombre: "__cualquiera__", label: "Cualquier disponible", icoHtml: icoTodos },
      ...esps.map(e => ({
        nombre: e.nombre,
        label: e.nombre,
        icoHtml: e.foto
          ? `<img src="${e.foto}" alt="${e.nombre}" />`
          : icoPersona,
      })),
    ];
    $("pub-workers-row").innerHTML = items.map(it => `
      <button type="button" class="pub-worker-pill ${selEspecialista === it.nombre ? "active" : ""}" data-esp="${it.nombre}">
        <span class="pub-worker-ini">${it.icoHtml}</span>
        <span>${it.label}</span>
      </button>
    `).join("");
  }

  function diaInfo(iso) {
    const dt = isoADate(iso);
    const idx = dt.getDay();
    const cortos = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
    const largos = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
    return { corto: cortos[idx], largo: largos[idx], diaNum: dt.getDate() };
  }

  function renderFechasUI() {
    const hoy = hoyLocalISO();
    const dtHoy = isoADate(hoy);

    // 1. Vista por días (próximos 30 días)
    const tag = dtHoy.toLocaleDateString("es-CO", { month: "short", year: "numeric" });
    if ($("pub-days-month-tag")) $("pub-days-month-tag").textContent = tag.charAt(0).toUpperCase() + tag.slice(1);

    const diasArr = [];
    for (let i = 0; i < 30; i++) {
      const dt = new Date(dtHoy);
      dt.setDate(dtHoy.getDate() + i);
      const iso = dateAIso(dt);
      const info = diaInfo(iso);
      diasArr.push(`
        <button type="button" class="pub-day-box ${iso === selFecha ? "active" : ""}" data-pub-date="${iso}">
          <span>${info.corto}</span>
          <strong>${info.diaNum}</strong>
        </button>
      `);
    }
    if ($("pub-days-grid")) $("pub-days-grid").innerHTML = diasArr.join("");

    // 2. Vista calendario mensual completo
    const y = calMesRef.getFullYear();
    const m = calMesRef.getMonth();
    const labelMes = new Date(y, m, 1).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
    if ($("pub-cal-month-label")) $("pub-cal-month-label").textContent = labelMes;

    const primerDia = (new Date(y, m, 1).getDay() + 6) % 7; // Lunes = 0
    const totalDias = new Date(y, m + 1, 0).getDate();
    const celdas = [];
    for (let i = 0; i < primerDia; i++) celdas.push(`<span></span>`);
    for (let d = 1; d <= totalDias; d++) {
      const iso = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const pasado = iso < hoy;
      const cls = [
        "pub-cal-day",
        iso === hoy ? "today" : "",
        iso === selFecha ? "active" : "",
      ].filter(Boolean).join(" ");
      celdas.push(`<button type="button" class="${cls}" data-pub-date="${iso}" ${pasado ? "disabled" : ""}>${d}</button>`);
    }
    if ($("pub-cal-days")) $("pub-cal-days").innerHTML = celdas.join("");

    $("pub-days-view")?.classList.toggle("hidden", modoCalendarioMes);
    $("pub-month-view")?.classList.toggle("hidden", !modoCalendarioMes);
    if ($("pub-cal-toggle-txt")) {
      $("pub-cal-toggle-txt").textContent = modoCalendarioMes ? "Ver calendario por días" : "Ver calendario completo";
    }
  }

  function trabajadorDisponibleEnHora(esp, infoDia, minIni, minFin) {
    if (!esp) return true;
    if (Array.isArray(esp.diasLaborales) && esp.diasLaborales.length && !esp.diasLaborales.includes(infoDia.corto)) {
      return false;
    }
    if (esp.turnos) {
      const tr = esp.turnos;
      const enM = tr.mananaActiva && minIni >= turnoAMin(tr.mananaIni) && minFin <= turnoAMin(tr.mananaFin);
      const enT = tr.tardeActiva && minIni >= turnoAMin(tr.tardeIni) && minFin <= turnoAMin(tr.tardeFin);
      if (!enM && !enT) return false;
    }
    return true;
  }

  function renderHoras() {
    if (!pubData) return;
    const neg = pubData.negocio;
    const infoDia = diaInfo(selFecha);
    const diasNeg = neg.diasAtencion || [];
    const coincideReglaFecha = (item, iso) => {
      if (!item) return false;
      const diaL = diaInfo(iso).largo;
      if (Array.isArray(item.diasSemana) && item.diasSemana.includes(diaL)) return true;
      const fechas = item.fechas || [];
      if (fechas.includes(iso)) return true;
      const rep = item.repetir || "";
      if (!rep) return false;
      const [y2, m2, d2] = iso.split("-").map(Number);
      const dow2 = new Date(y2, m2 - 1, d2).getDay();
      return fechas.some(f => {
        const [y1, m1, d1] = String(f).split("-").map(Number);
        if (rep === "anual") return m1 === m2 && d1 === d2;
        if (rep === "mensual") return d1 === d2;
        if (rep === "semanal") return new Date(y1, m1 - 1, d1).getDay() === dow2;
        return false;
      });
    };

    const esNoLaborable = (neg.diasNoLaborables || []).some(nl => coincideReglaFecha(nl, selFecha));
    const excepcionDia = (neg.excepcionesHorario || []).find(ex => coincideReglaFecha(ex, selFecha));
    const negAbierto = !esNoLaborable && (Boolean(excepcionDia) || !diasNeg.length || diasNeg.includes(infoDia.largo));
    const turnosNegocioDia = excepcionDia?.turnos || neg.turnos || null;

    const durSvc = selServicio ? Math.max(5, Number(selServicio.duracion || 45)) : 0;
    if (!selServicio) {
      selHora = "";
      $("pub-hours-grid").innerHTML = `
        <div class="pub-hours-empty">
          Selecciona primero un servicio arriba para calcular y mostrar los horarios disponibles según su duración.
        </div>`;
      actualizarResumen();
      return;
    }

    const iniMin = parseHora12A24(neg.horaAbre, 8);
    const finMin = Math.max(iniMin + 60, parseHora12A24(neg.horaCierra, 20));
    const esHoy = selFecha === hoyLocalISO();
    const ahora = new Date();
    const minAhora = ahora.getHours() * 60 + ahora.getMinutes();

    const espObj = selEspecialista !== "__cualquiera__"
      ? (pubData.especialistas || []).find(e => e.nombre === selEspecialista)
      : null;

    const hhmmAMin = h => {
      const [hh, mm] = String(h || "00:00").split(":").map(Number);
      return (hh || 0) * 60 + (mm || 0);
    };

    const ocupadasDia = (pubData.ocupadas || [])
      .filter(c => c.fecha === selFecha)
      .map(c => {
        const ini = hhmmAMin(c.hora);
        const fin = c.horaFin ? hhmmAMin(c.horaFin) : ini + 45;
        return { especialista: String(c.especialista || "").trim().toLowerCase(), ini, fin: Math.max(ini + 5, fin) };
      });

    const tramosDia = [];
    if (turnosNegocioDia) {
      if (turnosNegocioDia.mananaActiva) {
        tramosDia.push([turnoAMin(turnosNegocioDia.mananaIni), turnoAMin(turnosNegocioDia.mananaFin)]);
      }
      if (turnosNegocioDia.tardeActiva) {
        tramosDia.push([turnoAMin(turnosNegocioDia.tardeIni), turnoAMin(turnosNegocioDia.tardeFin)]);
      }
    } else {
      tramosDia.push([iniMin, finMin]);
    }

    const calcularSlotsParaEspecialista = (espItem, nombreEsp) => {
      const normEsp = String(nombreEsp || "").trim().toLowerCase();
      const ocupadasEsp = ocupadasDia
        .filter(o => !normEsp || !o.especialista || o.especialista === normEsp)
        .sort((a, b) => a.ini - b.ini);
      const resMins = [];
      for (const [tIni, tFin] of tramosDia) {
        let m = tIni;
        while (m + durSvc <= tFin) {
          const choque = ocupadasEsp.find(o => m < o.fin && (m + durSvc) > o.ini);
          if (choque) {
            // Saltar exactamente al minuto en que termina la cita que choca
            m = Math.max(m + 1, choque.fin);
            continue;
          }
          if (espItem && !trabajadorDisponibleEnHora(espItem, infoDia, m, m + durSvc)) {
            m += durSvc;
            continue;
          }
          if (!esHoy || m > minAhora) {
            resMins.push(m);
          }
          m += durSvc;
        }
      }
      return resMins;
    };

    const listaEsps = pubData.especialistas || [];
    const disponibles = [];
    if (negAbierto) {
      const minsSet = new Set();
      if (selEspecialista !== "__cualquiera__") {
        calcularSlotsParaEspecialista(espObj, selEspecialista).forEach(m => minsSet.add(m));
      } else if (listaEsps.length > 0) {
        listaEsps.forEach(e => {
          calcularSlotsParaEspecialista(e, e.nombre).forEach(m => minsSet.add(m));
        });
      } else {
        calcularSlotsParaEspecialista(null, "").forEach(m => minsSet.add(m));
      }
      [...minsSet]
        .sort((a, b) => a - b)
        .forEach(m => {
          const hhmm = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
          disponibles.push(hhmm);
        });
    }

    if (!disponibles.includes(selHora)) {
      selHora = disponibles[0] || "";
    }

    if (!disponibles.length) {
      const profTxt = espObj ? `El profesional ${espObj.nombre}` : "El estudio";
      $("pub-hours-grid").innerHTML = `
        <div class="pub-hours-empty">
          ${profTxt} no tiene horarios disponibles para este día. Intenta otro día.
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M5 3 2 6M22 6l-3-3M2 2l20 20"/>
          </svg>
        </div>`;
    } else {
      $("pub-hours-grid").innerHTML = disponibles
        .map(hhmm => `<button type="button" class="pub-hour-btn ${hhmm === selHora ? "active" : ""}" data-hour="${hhmm}">${fmtHora12(hhmm)}</button>`)
        .join("");
    }
    actualizarResumen();
  }

  async function cargarDatos() {
    try {
      const res = await fetch(`/api/public/booking/${encodeURIComponent(slug)}`);
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "No disponible");
      pubData = data;
      const neg = data.negocio;
      aplicarTemaPublico(neg);

      document.title = `Reservar en ${neg.nombre} · Turnix`;
      $("pub-nombre").textContent = neg.nombre;
      $("pub-vertical").textContent = neg.vertical || "Estudio";

      let uLocal = null;
      let stLocal = null;
      try { uLocal = JSON.parse(localStorage.getItem("turnix_user") || "null"); } catch (_) {}
      try { stLocal = JSON.parse(localStorage.getItem("turnix_admin_data") || "null"); } catch (_) {}

      // Combinar datos locales más recientes si se abre desde el mismo navegador
      if (stLocal) {
        if (Array.isArray(stLocal.servicios) && stLocal.servicios.length >= (data.servicios || []).length) {
          const mostrarP = stLocal.configuracion?.mostrarPrecioEnlace !== false;
          const apiPorNombre = new Map((data.servicios || []).map(x => [String(x.nombre || "").trim().toLowerCase(), x]));
          data.servicios = stLocal.servicios
            .filter(s => s.activo !== false)
            .map(s => {
              const apiMatch = apiPorNombre.get(String(s.nombre || "").trim().toLowerCase()) || {};
              return {
                id: s.id,
                nombre: s.nombre,
                descripcion: s.descripcion || apiMatch.descripcion || "",
                foto: s.foto || apiMatch.foto || "",
                categoria: s.categoria || "Servicios",
                duracion: s.duracion || 45,
                precio: mostrarP ? s.precio : null,
              };
            });
        }
        if (Array.isArray(stLocal.especialistas) && stLocal.especialistas.length >= (data.especialistas || []).length) {
          data.especialistas = stLocal.especialistas
            .filter(e => e.activo !== false && e.nombre)
            .map(e => ({
              nombre: e.nombre,
              foto: e.foto || "",
              diasLaborales: e.diasLaborales || [],
              turnos: e.turnos || null,
            }));
        }
      }
      const dirVal = neg.direccion || uLocal?.direccion || "";
      const ciudadVal = neg.ciudad || uLocal?.ciudad || "";
      const ubicacion = [dirVal, ciudadVal].filter(Boolean).join(", ");
      const ordenDias = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
      const diasLargoPorDow = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
      const fmtTurnoCorto = t => `${String(t?.h ?? 8).padStart(2, "0")}:${String(t?.m ?? 0).padStart(2, "0")} ${t?.p || "AM"}`;
      const fmtRangoTurnos = tr => {
        if (!tr) return `${neg.horaAbre} - ${neg.horaCierra}`;
        const ini = tr.mananaActiva ? fmtTurnoCorto(tr.mananaIni) : (tr.tardeActiva ? fmtTurnoCorto(tr.tardeIni) : neg.horaAbre);
        const fin = tr.tardeActiva ? fmtTurnoCorto(tr.tardeFin) : (tr.mananaActiva ? fmtTurnoCorto(tr.mananaFin) : neg.horaCierra);
        return `${ini} - ${fin}`;
      };
      const formatearGrupoDias = arr => {
        const idxs = arr.map(d => ordenDias.indexOf(d)).filter(i => i >= 0).sort((a, b) => a - b);
        if (!idxs.length) return "";
        if (idxs.length === 1) return ordenDias[idxs[0]];
        const esContiguo = idxs.every((v, i) => i === 0 || v === idxs[i - 1] + 1);
        return esContiguo
          ? `${ordenDias[idxs[0]]} a ${ordenDias[idxs[idxs.length - 1]]}`
          : idxs.map(i => ordenDias[i]).join(", ");
      };

      // Detectar excepciones semanales o por día de la semana (ej. Sábados 8:00 AM - 12:00 PM)
      const excPorDia = new Map();
      (neg.excepcionesHorario || []).forEach(ex => {
        const diasEx = new Set(ex.diasSemana || []);
        if (ex.repetir === "semanal") {
          (ex.fechas || []).forEach(f => {
            const [y, m, d] = String(f).split("-").map(Number);
            if (y && m && d) diasEx.add(diasLargoPorDow[new Date(y, m - 1, d).getDay()]);
          });
        }
        diasEx.forEach(dl => {
          if (ordenDias.includes(dl)) excPorDia.set(dl, fmtRangoTurnos(ex.turnos));
        });
      });

      const diasNormales = (neg.diasAtencion || []).filter(d => ordenDias.includes(d) && !excPorDia.has(d));
      const partesHorario = [];
      if (diasNormales.length) {
        partesHorario.push(`${formatearGrupoDias(diasNormales)} · ${neg.horaAbre} - ${neg.horaCierra}`);
      }
      // Agrupar días con la misma excepción de horario
      const gruposExc = new Map();
      ordenDias.forEach(d => {
        if (!excPorDia.has(d)) return;
        const r = excPorDia.get(d);
        if (!gruposExc.has(r)) gruposExc.set(r, []);
        gruposExc.get(r).push(d);
      });
      gruposExc.forEach((ds, rango) => {
        partesHorario.push(`${formatearGrupoDias(ds)} · ${rango}`);
      });
      const horarioTxt = partesHorario.length ? partesHorario.join("  |  ") : `${neg.horaAbre} - ${neg.horaCierra}`;
      const icoPin = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`;
      const icoClock = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>`;
      $("pub-meta").innerHTML = [
        ubicacion ? `<span class="pub-meta-item">${icoPin}<span>${ubicacion}</span></span>` : "",
        `<span class="pub-meta-item">${icoClock}<span>${horarioTxt}</span></span>`,
      ].filter(Boolean).join("");

      if ($("pub-stats-row")) {
        const estVal = Number(neg.estrellas ?? 5).toFixed(1);
        const totRes = Number(neg.totalResenas ?? 0);
        const totAg = Number(neg.totalAgendamientos ?? 0);
        const icoStar = `<svg width="14" height="14" viewBox="0 0 24 24" fill="#eab308" stroke="#ca8a04" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
        const icoCal = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 16 2 2 4-4"/></svg>`;
        $("pub-stats-row").innerHTML = `
          <span class="pub-stat-pill star">${icoStar}<span>${estVal} (${totRes} ${totRes === 1 ? "reseña" : "reseñas"})</span></span>
          <span class="pub-stat-pill">${icoCal}<span>${totAg} ${totAg === 1 ? "agendamiento" : "agendamientos"}</span></span>
        `;
      }

      const logoSrc = neg.logo || uLocal?.logo || "";
      if (logoSrc) {
        $("pub-logo").innerHTML = `<img src="${logoSrc}" alt="${neg.nombre}" />`;
      } else {
        $("pub-logo").textContent = (neg.nombre.trim()[0] || "T").toUpperCase();
      }

      const redes = [];
      if (neg.instagram) redes.push(`IG: ${neg.instagram}`);
      if (neg.tiktok) redes.push(`TikTok: ${neg.tiktok}`);
      if (neg.facebook) redes.push(`FB: ${neg.facebook}`);
      $("pub-social").innerHTML = redes.map(r => `<span>${r}</span>`).join("");

      if ((neg.portafolio || []).length) {
        $("pub-portfolio").classList.remove("hidden");
        $("pub-port-grid").innerHTML = neg.portafolio.map((src, i) => `<img src="${src}" alt="Trabajo ${i + 1}" />`).join("");
      }

      if (data.bloqueado) {
        $("pub-form").classList.add("hidden");
        $("pub-stepper").classList.add("hidden");
        $("pub-blocked").classList.remove("hidden");
        return;
      }

      renderCategoriasCirculos();
      renderServicios();
      renderEspecialistas();
      renderFechasUI();
      renderHoras();
      irAPaso(1);
    } catch (_) {
      $("pub-nombre").textContent = "Enlace no disponible";
      $("pub-form").classList.add("hidden");
      $("pub-stepper").classList.add("hidden");
      $("pub-blocked").classList.remove("hidden");
    }
  }

  $("pub-cat-circles")?.addEventListener("click", e => {
    const btn = e.target.closest("[data-pub-cat]");
    if (!btn) return;
    selCatFiltro = btn.dataset.pubCat;
    renderCategoriasCirculos();
    renderServicios();
  });

  $("pub-svc-search")?.addEventListener("input", renderServicios);

  $("pub-services-grid").addEventListener("click", e => {
    const moreBtn = e.target.closest("[data-svc-more]");
    if (moreBtn) {
      e.preventDefault();
      e.stopPropagation();
      const idx = Number(moreBtn.dataset.svcMore);
      if (descAbiertas.has(idx)) descAbiertas.delete(idx);
      else descAbiertas.add(idx);
      renderServicios();
      return;
    }
    const btn = e.target.closest("[data-svc-idx]");
    if (!btn) return;
    selServicio = pubData.servicios[Number(btn.dataset.svcIdx)];
    renderServicios();
    renderHoras();
  });

  $("pub-workers-row").addEventListener("click", e => {
    const btn = e.target.closest("[data-esp]");
    if (!btn) return;
    selEspecialista = btn.dataset.esp;
    renderEspecialistas();
    renderHoras();
  });

  $("pub-cal-toggle")?.addEventListener("click", () => {
    modoCalendarioMes = !modoCalendarioMes;
    renderFechasUI();
  });

  $("pub-cal-prev")?.addEventListener("click", () => {
    calMesRef = new Date(calMesRef.getFullYear(), calMesRef.getMonth() - 1, 1);
    renderFechasUI();
  });
  $("pub-cal-next")?.addEventListener("click", () => {
    calMesRef = new Date(calMesRef.getFullYear(), calMesRef.getMonth() + 1, 1);
    renderFechasUI();
  });

  $("pub-booking-card").addEventListener("click", e => {
    const dBtn = e.target.closest("[data-pub-date]");
    if (dBtn && !dBtn.disabled) {
      selFecha = dBtn.dataset.pubDate;
      renderFechasUI();
      renderHoras();
    }
  });

  $("pub-hours-grid").addEventListener("click", e => {
    const btn = e.target.closest("[data-hour]");
    if (!btn || btn.disabled) return;
    selHora = btn.dataset.hour;
    renderHoras();
  });

  $("pub-cli-tel").addEventListener("input", e => {
    e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
  });

  $("pub-btn-next").addEventListener("click", () => {
    const err1 = $("pub-error-1");
    err1.classList.add("hidden");
    if (!selServicio) {
      err1.textContent = "Elige un servicio para continuar.";
      return err1.classList.remove("hidden");
    }
    if (!selFecha || !selHora) {
      err1.textContent = "Elige una fecha y una hora disponible para continuar.";
      return err1.classList.remove("hidden");
    }
    irAPaso(2);
  });

  $("pub-btn-back").addEventListener("click", () => irAPaso(1));
  $("pub-btn-change").addEventListener("click", () => irAPaso(1));

  $("pub-form").addEventListener("submit", async e => {
    e.preventDefault();
    const err2 = $("pub-error-2");
    err2.classList.add("hidden");

    const nombre = $("pub-cli-nombre").value.trim();
    const telefono = $("pub-cli-tel").value.trim();
    const correo = $("pub-cli-correo").value.trim();

    if (!nombre) {
      $("pub-cli-nombre").focus();
      err2.textContent = "Escribe tu nombre y apellido.";
      return err2.classList.remove("hidden");
    }
    if (telefono.length !== 10) {
      $("pub-cli-tel").focus();
      err2.textContent = "Ingresa un número de WhatsApp válido de 10 dígitos.";
      return err2.classList.remove("hidden");
    }

    $("pub-submit-btn").disabled = true;
    try {
      const res = await fetch(`/api/public/booking/${encodeURIComponent(slug)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre,
          telefono,
          correo,
          servicio: selServicio.nombre,
          especialista: selEspecialista,
          fecha: selFecha,
          hora: selHora,
          aceptoTerminos: true,
          aceptoPrivacidad: true,
        }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "No se pudo confirmar tu reserva.");

      const c = data.cita;
      const negInfo = pubData?.negocio || {};
      let uLocal = null;
      try { uLocal = JSON.parse(localStorage.getItem("turnix_user") || "null"); } catch (_) {}
      const dirTxt = [negInfo.direccion || uLocal?.direccion, negInfo.ciudad || uLocal?.ciudad].filter(Boolean).join(", ");

      $("pub-form").classList.add("hidden");
      $("pub-stepper").classList.add("hidden");
      $("pub-discover")?.classList.add("hidden");
      $("pub-success").classList.remove("hidden");

      $("pub-success-box").innerHTML = `
        <p><strong>Servicio:</strong> ${c.servicio}</p>
        <p><strong>Profesional:</strong> ${c.especialista}</p>
        <p><strong>Fecha:</strong> ${c.fecha}</p>
        <p><strong>Hora:</strong> ${fmtHora12(c.hora)}</p>
        ${dirTxt ? `<p><strong>Dirección:</strong> ${dirTxt}</p>` : ""}
        <p><strong>Cliente:</strong> ${c.cliente} (${c.telefono})</p>
      `;
    } catch (err) {
      err2.textContent = err.message;
      err2.classList.remove("hidden");
    } finally {
      $("pub-submit-btn").disabled = false;
    }
  });

  $("pub-btn-otra").addEventListener("click", () => {
    $("pub-success").classList.add("hidden");
    $("pub-discover")?.classList.remove("hidden");
    $("pub-stepper").classList.remove("hidden");
    $("pub-form").classList.remove("hidden");
    cargarDatos();
  });

  cargarDatos();
})();
