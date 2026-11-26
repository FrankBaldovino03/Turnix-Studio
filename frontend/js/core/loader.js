// ===== Cargador modular de vistas HTML parciales =====
(async function cargarModulosTurnix() {
  const parciales = [
    { url: "/static/views/agenda.html", target: "views-root" },
    { url: "/static/views/nomina.html", target: "views-root" },
    { url: "/static/views/equipo.html", target: "views-root" },
    { url: "/static/views/clientes.html", target: "views-root" },
    { url: "/static/views/enlaces.html", target: "views-root" },
    { url: "/static/views/analisis.html", target: "views-root" },
    { url: "/static/views/finanzas.html", target: "views-root" },
    { url: "/static/views/servicios.html", target: "views-root" },
    { url: "/static/views/productos.html", target: "views-root" },
    { url: "/static/views/resenas.html", target: "views-root" },
    { url: "/static/views/suscripcion.html", target: "views-root" },
    { url: "/static/views/voz.html", target: "views-root" },
    { url: "/static/views/wizard.html", target: "modals-root" }
  ];

  const CACHE_KEY = "turnix_views_html_cache_v7";
  let textos = null;
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
    if (Array.isArray(cached) && cached.length === parciales.length) {
      textos = cached;
    }
  } catch {}

  if (!textos) {
    textos = await Promise.all(
      parciales.map(p => fetch(p.url, { cache: "default" }).then(r => {
        if (!r.ok) throw new Error(`No se pudo cargar ${p.url} (${r.status})`);
        return r.text();
      }))
    );
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(textos)); } catch {}
  }

  const viewsHtml = [];
  const modalsHtml = [];
  parciales.forEach((p, idx) => {
    if (p.target === "modals-root") {
      modalsHtml.push(textos[idx]);
    } else {
      // Separar secciones (.view) y modales (.modal-bg) incluidos en el parcial
      const tpl = document.createElement("template");
      tpl.innerHTML = textos[idx];
      Array.from(tpl.content.children).forEach(node => {
        if (node.classList && node.classList.contains("modal-bg")) {
          modalsHtml.push(node.outerHTML);
        } else {
          viewsHtml.push(node.outerHTML);
        }
      });
    }
  });

  $("views-root").innerHTML = viewsHtml.join("\n");
  $("modals-root").innerHTML = modalsHtml.join("\n");

  (window.TurnixInits || []).forEach(fn => {
    try {
      fn();
    } catch (err) {
      console.error("Error inicializando módulo Turnix:", err);
    }
  });
  renderTodo();
})();