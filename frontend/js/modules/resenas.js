// ===== Ajustes: Reseñas (Por Servicio y por Trabajador) =====
store.resenas ||= [];
let resTabActual = "servicio";

function svgEstrellaResena(llena) {
  return `<svg width="16" height="16" class="${llena ? "filled" : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
}

function renderResenasTrabajadores() {
  const grid = $("res-workers-cards-grid");
  if (!grid) return;
  const esps = store.especialistas || [];
  if (!esps.length) {
    grid.innerHTML = `
      <div class="res-empty-box" style="grid-column:1/-1">
        <p>Aún no tienes trabajadores registrados en Equipo de trabajo.</p>
      </div>`;
    return;
  }

  const resTrab = (store.resenas || []).filter(r => r.tipo === "trabajador");

  grid.innerHTML = esps.map(e => {
    const nombre = (e.nombre || "Trabajador").trim();
    const ini = nombre[0]?.toUpperCase() || "T";
    const suyas = resTrab.filter(r => (r.trabajador || r.objetivo || "").toLowerCase() === nombre.toLowerCase());
    const total = suyas.length;
    const suma = suyas.reduce((acc, r) => acc + Number(r.estrellas || 0), 0);
    const prom = total > 0 ? suma / total : 0;
    const red = Math.round(prom);

    const barras = [5, 4, 3, 2, 1].map(est => {
      const cant = suyas.filter(r => Math.round(Number(r.estrellas || 0)) === est).length;
      const pct = total > 0 ? Math.round((cant / total) * 100) : 0;
      return `
        <div class="res-bar-row">
          <span>${est}</span>
          <span class="res-bar-star">★</span>
          <div class="res-bar-track"><div class="res-bar-fill" style="width:${pct}%"></div></div>
          <span class="res-bar-pct">${pct}%</span>
        </div>`;
    }).join("");

    return `
      <div class="res-summary-card res-worker-card">
        <div class="res-worker-card-head">
          <div class="res-worker-card-photo">
            ${e.foto ? `<img src="${escapeHtml(e.foto)}" alt="${escapeHtml(nombre)}" />` : escapeHtml(ini)}
          </div>
          <div>
            <h3>${escapeHtml(nombre)}</h3>
            <small>${e.activo !== false ? "Especialista activo" : "Inactivo"}</small>
          </div>
        </div>

        <div class="res-avg-row">
          <strong class="res-avg-num">${prom.toFixed(1)}</strong>
          <span class="res-avg-den">/ 5</span>
        </div>
        <div class="res-stars-row">${[1, 2, 3, 4, 5].map(n => svgEstrellaResena(n <= red)).join("")}</div>
        <small class="res-count-label">${total} ${total === 1 ? "reseña" : "reseñas"}</small>
        <div class="res-bars-wrap">${barras}</div>
      </div>`;
  }).join("");
}

function renderResenas() {
  if (!$("res-avg-num")) return;

  const esTrabajador = resTabActual === "trabajador";
  $("res-workers-cards-grid")?.classList.toggle("hidden", !esTrabajador);
  $("res-service-layout")?.classList.toggle("hidden", esTrabajador);

  if (esTrabajador) {
    renderResenasTrabajadores();
    return;
  }

  const lista = (store.resenas || []).filter(r => (r.tipo || "servicio") === "servicio");
  const total = lista.length;
  const suma = lista.reduce((acc, r) => acc + Number(r.estrellas || 0), 0);
  const prom = total > 0 ? suma / total : 0;

  $("res-prom-title").textContent = "Promedio";
  $("res-avg-num").textContent = prom.toFixed(1);
  $("res-total-count").textContent = `${total} ${total === 1 ? "reseña" : "reseñas"}`;

  const redondeado = Math.round(prom);
  $("res-avg-stars").innerHTML = [1, 2, 3, 4, 5]
    .map(n => svgEstrellaResena(n <= redondeado))
    .join("");

  $("res-bars-wrap").innerHTML = [5, 4, 3, 2, 1]
    .map(est => {
      const cant = lista.filter(r => Math.round(Number(r.estrellas || 0)) === est).length;
      const pct = total > 0 ? Math.round((cant / total) * 100) : 0;
      return `
        <div class="res-bar-row">
          <span>${est}</span>
          <span class="res-bar-star">★</span>
          <div class="res-bar-track">
            <div class="res-bar-fill" style="width:${pct}%"></div>
          </div>
          <span class="res-bar-pct">${pct}%</span>
        </div>`;
    })
    .join("");

  const hay = total > 0;
  $("res-empty").classList.toggle("hidden", hay);
  $("res-list").classList.add("hidden");
  $("res-empty-msg").textContent = "Aún no tienes reseñas.";
  $("res-list").innerHTML = "";
}

TurnixInits.push(() => {
  $("res-tabs").addEventListener("click", e => {
    const btn = e.target.closest("[data-res-tab]");
    if (!btn) return;
    resTabActual = btn.dataset.resTab;
    $("res-tabs").querySelectorAll(".fin-reg-tab").forEach(b => b.classList.toggle("active", b === btn));
    renderResenas();
  });
});
