// ===== Núcleo compartido de Turnix =====
window.TurnixInits = window.TurnixInits || [];

// Protege la página: siempre debe iniciar sesión desde el login al abrir el proyecto
const user = JSON.parse(localStorage.getItem("turnix_user") || "null");
const sesionActivaTab = sessionStorage.getItem("turnix_logged_in") === "1";
if (!user || !sesionActivaTab) location.href = "/";

const $ = id => document.getElementById(id);
const hoyISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function moverFecha(iso, deltaDias) {
  const [y, m, d] = (iso || hoyISO()).split("-").map(Number);
  const dt = new Date(y, m - 1, d + deltaDias);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

// ===== Saludo dinámico e identidad del negocio =====
function obtenerSaludo() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return "¡Buenos días!";
  if (h >= 12 && h < 19) return "¡Buenas tardes!";
  return "¡Buenas noches!";
}

function aplicarIdentidadNegocio(data) {
  const nombre = data.nombre || "Mi Negocio";
  const meta = [data.vertical, data.ciudad].filter(Boolean).join(" · ");

  $("saludo-hora").textContent = obtenerSaludo();
  $("user-nombre").textContent = nombre;

  const tieneLogo = Boolean(data.logo);
  $("user-avatar-img").hidden = !tieneLogo;
  $("user-avatar-text").hidden = tieneLogo;
  if (tieneLogo) {
    $("user-avatar-img").src = data.logo;
  }

  const slug = nombre.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "mi-estudio";
  $("public-booking-url").value = `${location.origin}/reservar/${slug}`;
  $("cfg-resumen").textContent = `Estudio: ${nombre}${meta ? " · " + meta : ""}${data.telefono ? " · WhatsApp: " + data.telefono : ""}`;
}

// ===== Catálogo preestablecido por vertical =====
const PRESETS_VERTICAL = {
  "Barbería": [
    {
      categoria: "CORTES",
      items: [
        { nombre: "Corte de cabello", precio: 25000, comision: 40, duracion: 45, checked: true },
        { nombre: "Corte de cabello y barba", precio: 40000, comision: 40, duracion: 60, checked: false },
        { nombre: "Corte para niño", precio: 20000, comision: 40, duracion: 30, checked: false },
      ],
    },
    {
      categoria: "BARBAS",
      items: [
        { nombre: "Arreglo de barba", precio: 18000, comision: 40, duracion: 30, checked: false },
        { nombre: "Afeitado clásico", precio: 22000, comision: 40, duracion: 30, checked: false },
        { nombre: "Limpieza de barba", precio: 20000, comision: 40, duracion: 30, checked: false },
      ],
    },
    {
      categoria: "COLOR",
      items: [
        { nombre: "Tinte de cabello", precio: 60000, comision: 40, duracion: 60, checked: false },
        { nombre: "Cobertura de canas", precio: 35000, comision: 40, duracion: 40, checked: false },
        { nombre: "Pigmentación de barba", precio: 28000, comision: 40, duracion: 30, checked: false },
      ],
    },
  ],
  "Salón de Belleza": [
    {
      categoria: "CABELLO",
      items: [
        { nombre: "Corte y cepillado", precio: 45000, comision: 45, duracion: 60, checked: true },
        { nombre: "Brushing y planchado", precio: 35000, comision: 45, duracion: 45, checked: false },
        { nombre: "Hidratación profunda", precio: 55000, comision: 40, duracion: 50, checked: false },
      ],
    },
    {
      categoria: "COLOR",
      items: [
        { nombre: "Balayage / Iluminaciones", precio: 180000, comision: 40, duracion: 150, checked: false },
        { nombre: "Retoque de raíz", precio: 75000, comision: 40, duracion: 75, checked: false },
      ],
    },
    {
      categoria: "UÑAS Y CEJAS",
      items: [
        { nombre: "Manicure semipermanente", precio: 40000, comision: 50, duracion: 60, checked: false },
        { nombre: "Diseño y depilación de cejas", precio: 22000, comision: 50, duracion: 25, checked: false },
      ],
    },
  ],
  "Centro de Estética": [
    {
      categoria: "FACIALES",
      items: [
        { nombre: "Limpieza facial profunda", precio: 85000, comision: 40, duracion: 60, checked: true },
        { nombre: "Hydrafacial regenerador", precio: 130000, comision: 40, duracion: 60, checked: false },
      ],
    },
    {
      categoria: "CORPORALES",
      items: [
        { nombre: "Drenaje linfático", precio: 90000, comision: 45, duracion: 50, checked: false },
        { nombre: "Depilación láser zona media", precio: 95000, comision: 35, duracion: 30, checked: false },
      ],
    },
  ],
  "Spa": [
    {
      categoria: "MASAJES",
      items: [
        { nombre: "Masaje relajante cuerpo completo", precio: 110000, comision: 45, duracion: 60, checked: true },
        { nombre: "Masaje descontracturante", precio: 120000, comision: 45, duracion: 60, checked: false },
      ],
    },
    {
      categoria: "RITUALES SPA",
      items: [
        { nombre: "Exfoliación e hidratación corporal", precio: 140000, comision: 40, duracion: 75, checked: false },
        { nombre: "Ritual piedras volcánicas", precio: 150000, comision: 40, duracion: 75, checked: false },
      ],
    },
  ],
};

function crearCatalogoInicial(vertical) {
  const grupos = PRESETS_VERTICAL[vertical] || PRESETS_VERTICAL["Barbería"];
  const list = [];
  let idx = 1;
  grupos.forEach(g => {
    g.items.forEach(it => {
      list.push({
        id: `sv-${idx++}`,
        nombre: it.nombre,
        categoria: g.categoria,
        precio: it.precio,
        comision: it.comision,
        duracion: it.duracion,
        activoWizard: Boolean(it.checked),
        especialistas: [],
      });
    });
  });
  return list;
}

// ===== Estado persistido (aislado por id_establecimiento, fuente de verdad = Supabase) =====
const _rawStoreParsed = JSON.parse(localStorage.getItem("turnix_admin_data") || "null");
const _estIdActual = String(user?.id_establecimiento || "");
const _mismoEstLocal = _rawStoreParsed && (!_estIdActual || !_rawStoreParsed._estId || String(_rawStoreParsed._estId) === _estIdActual);
const rawStore = _mismoEstLocal ? _rawStoreParsed : null;
const esPrimeraVersionSinWizard = Boolean(rawStore && !rawStore.wizardCatalogo);

const store = (!rawStore || (esPrimeraVersionSinWizard && (!rawStore.citas || !rawStore.citas.length)))
  ? {
      _estId: _estIdActual,
      moneda: "COP",
      nomina: { fechaInicio: hoyISO(), frecuencia: "Quincenal" },
      wizardStep: 2,
      wizardDismissed: false,
      wizardWorkers: [{ id: "w-1", nombre: "", tipoDoc: "CC", numDoc: "" }],
      wizardCatalogo: [
        { id: "sv-1", nombre: "", categoria: "SERVICIOS", precio: 25000, comision: 40, duracion: 45, activoWizard: true, especialistas: [] },
      ],
      servicios: [],
      especialistas: [],
      clientes: [],
      citas: [],
      productos: [],
      categoriasProductos: [],
      ventasProductos: [],
      movimientos: [],
      aperturas: [],
      cierres: [],
      resenas: [],
      pasos: [true, false, false, false, false, false],
    }
  : rawStore;

// Migración segura y moneda fija en Pesos Colombianos (COP)
store._estId = _estIdActual || store._estId || "";
store.moneda = "COP";
store.nomina ||= { fechaInicio: hoyISO(), frecuencia: "Quincenal" };
store.nominaConceptos ||= [];
store.nominaHistorial ||= [];
store.wizardStep ||= 2;
store.wizardWorkers ||= [{ id: "w-1", nombre: "", tipoDoc: "CC", numDoc: "" }];
store.wizardCatalogo ||= [
  { id: "sv-1", nombre: "", categoria: "SERVICIOS", precio: 25000, comision: 40, duracion: 45, activoWizard: true, especialistas: [] },
];
store.servicios ||= [];
store.productos ||= [];
store.categoriasProductos ||= [];
store.ventasProductos ||= [];
store.especialistas ||= [];
store.clientes ||= [];
store.citas ||= [];
store.movimientos ||= [];
store.aperturas ||= [];
store.cierres ||= [];
store.resenas ||= [];
store.notificacionesSistema ||= [];
store.pasos ||= [true, false, false, false, false, false];

let _sesionCerradaPorDB = false;
function cerrarSesionPorEliminacion() {
  if (_sesionCerradaPorDB) return;
  _sesionCerradaPorDB = true;
  try {
    const emailLow = String(user?.email || "").trim().toLowerCase();
    const nomLow = String(user?.nombre || "").trim().toLowerCase();
    const cuentas = JSON.parse(localStorage.getItem("turnix_cuentas") || "[]");
    if (Array.isArray(cuentas)) {
      const filtradas = cuentas.filter(
        c => String(c.email || "").trim().toLowerCase() !== emailLow && String(c.nombre || "").trim().toLowerCase() !== nomLow
      );
      localStorage.setItem("turnix_cuentas", JSON.stringify(filtradas));
    }
  } catch {}
  sessionStorage.removeItem("turnix_logged_in");
  localStorage.removeItem("turnix_user");
  localStorage.removeItem("turnix_negocio");
  localStorage.removeItem("turnix_admin_data");
  location.replace("/");
}

let _syncWaTimer = null;
let _syncEnCurso = false;
let _ultimoGuardadoLocalTs = 0;

function sincronizarAsistenteBackend() {
  if (!user || !store || _sesionCerradaPorDB) return;
  const tel = String(user.telefono || "").replace(/\D/g, "");
  _ultimoGuardadoLocalTs = Date.now();
  clearTimeout(_syncWaTimer);
  _syncWaTimer = setTimeout(async () => {
    _syncEnCurso = true;
    try {
      const { status, data } = await TurnixApi.sync.push(tel, user, store);
      if (status === 410 || data?.deleted) {
        cerrarSesionPorEliminacion();
      }
    } catch {} finally {
      _syncEnCurso = false;
      _ultimoGuardadoLocalTs = Date.now();
    }
  }, 250);
}

function guardarStore() {
  store._estId = String(user?.id_establecimiento || store._estId || "");
  localStorage.setItem("turnix_admin_data", JSON.stringify(store));
  sincronizarAsistenteBackend();
}

const _CLAVES_SYNC_DB = [
  "servicios", "especialistas", "clientes", "citas",
  "productos", "categoriasProductos", "ventasProductos",
  "movimientos", "aperturas", "cierres", "resenas",
  "nomina", "nominaConceptos", "nominaHistorial",
  "suscripcion", "configuracion", "wizardDismissed"
];

let _cargandoDesdeSupabase = false;
let _ultimaEscrituraTs = 0;
document.addEventListener("input", () => { _ultimaEscrituraTs = Date.now(); }, true);

async function sincronizarDesdeSupabase(forzar = false) {
  if (!user || !store || _sesionCerradaPorDB || _cargandoDesdeSupabase) return;
  if (!forzar && (_syncEnCurso || (Date.now() - _ultimoGuardadoLocalTs) < 4000)) return;
  const idEst = String(user.id_establecimiento || "").trim();
  const email = String(user.email || "").trim().toLowerCase();
  const ident = email || String(user.nombre || "").trim();
  if (!idEst && !ident) {
    cerrarSesionPorEliminacion();
    return;
  }

  _cargandoDesdeSupabase = true;
  try {
    const { ok, status, data } = await TurnixApi.sync.load({ id_establecimiento: idEst, email: ident });

    if (status === 404 || status === 410 || data?.deleted) {
      cerrarSesionPorEliminacion();
      return;
    }
    if (!ok || !data?.ok || !data.store) return;
    if (!forzar && (_syncEnCurso || (Date.now() - _ultimoGuardadoLocalTs) < 4000)) return;

    // Si el usuario está escribiendo en cualquier formulario (ej. Editar perfil, Horario, etc.),
    // NO sobrescribir ni re-renderizar los campos mientras edita.
    const elActivo = document.activeElement;
    const estaEditando = Boolean(
      elActivo && (
        elActivo.tagName === "INPUT" ||
        elActivo.tagName === "TEXTAREA" ||
        elActivo.tagName === "SELECT" ||
        elActivo.isContentEditable
      )
    );
    const editandoReciente = (Date.now() - _ultimaEscrituraTs) < 15000;
    if (!forzar && (estaEditando || editandoReciente)) return;

    // Actualizar datos del negocio
    if (data.user) {
      Object.assign(user, data.user);
      localStorage.setItem("turnix_user", JSON.stringify(user));
      localStorage.setItem("turnix_negocio", JSON.stringify(user));
    }

    // Comparar y sincronizar las colecciones de Supabase (para 'citas' se fusiona para que NUNCA se borre ninguna cita)
    let cambio = false;
    _CLAVES_SYNC_DB.forEach(k => {
      if (data.store[k] !== undefined) {
        let nextVal = data.store[k];
        if (k === "citas" && Array.isArray(nextVal) && Array.isArray(store.citas)) {
          const fusion = [...nextVal];
          const existeEnRemoto = c => fusion.some(r =>
            (c.id && r.id === c.id) ||
            (
              String(r.fecha || "") === String(c.fecha || "") &&
              String(r.hora || "").slice(0, 5) === String(c.hora || "").slice(0, 5) &&
              String(r.cliente || "").trim().toLowerCase() === String(c.cliente || "").trim().toLowerCase() &&
              String(r.servicio || "").trim().toLowerCase() === String(c.servicio || "").trim().toLowerCase()
            )
          );
          store.citas.forEach(loc => {
            if (loc && !existeEnRemoto(loc)) {
              fusion.push(loc);
            }
          });
          nextVal = fusion;
        }
        const prevJson = JSON.stringify(store[k] ?? null);
        const nextJson = JSON.stringify(nextVal ?? null);
        if (prevJson !== nextJson) {
          store[k] = nextVal;
          cambio = true;
        }
      }
    });
    store._estId = String(user.id_establecimiento || "");

    if (cambio || forzar) {
      localStorage.setItem("turnix_admin_data", JSON.stringify(store));
      if (!estaEditando && typeof renderTodo === "function") {
        try { renderTodo(); } catch {}
      }
    }
  } catch {} finally {
    _cargandoDesdeSupabase = false;
  }
}

const _justLoggedTs = Number(sessionStorage.getItem("turnix_just_logged_ts") || 0);
if (Date.now() - _justLoggedTs > 4000) {
  setTimeout(() => sincronizarDesdeSupabase(true), 120);
} else {
  sessionStorage.removeItem("turnix_just_logged_ts");
}
setInterval(() => sincronizarDesdeSupabase(false), 5000);

async function pullReservasPublicas() {
  if (!user || !store) return;
  const tel = String(user.telefono || "").replace(/\D/g, "");
  const estId = String(user.id_establecimiento || "");
  const email = String(user.email || "").trim().toLowerCase();
  try {
    const { data } = await TurnixApi.sync.pullPublic({ telefono: tel, estId, email });
    const items = data?.items || [];
    if (!items.length) return;

    let nuevas = 0;
    let nuevasResenas = 0;
    items.forEach(it => {
      const c = it?.cita;
      if (c) {
        const yaExiste = store.citas.some(x =>
          x.id === c.id ||
          (
            String(x.fecha || "") === String(c.fecha || "") &&
            String(x.hora || "").slice(0, 5) === String(c.hora || "").slice(0, 5) &&
            String(x.cliente || "").trim().toLowerCase() === String(c.cliente || "").trim().toLowerCase() &&
            String(x.servicio || "").trim().toLowerCase() === String(c.servicio || "").trim().toLowerCase()
          )
        );
        if (!yaExiste) {
          store.citas.push(c);
          nuevas++;
        }
      }
      const cli = it?.cliente;
      if (cli && !store.clientes.some(x => x.telefono === cli.telefono && x.nombre === cli.nombre)) {
        store.clientes.push(cli);
      }
      const resList = it?.resenas;
      if (Array.isArray(resList)) {
        store.resenas ||= [];
        resList.forEach(r => {
          if (r && r.id && !store.resenas.some(x => x.id === r.id)) {
            store.resenas.unshift(r);
            nuevasResenas++;
          }
        });
      }
    });

    if (nuevas > 0 || nuevasResenas > 0) {
      if (nuevasResenas > 0 && Array.isArray(store.especialistas)) {
        store.especialistas.forEach(e => {
          const nom = String(e.nombre || "").trim().toLowerCase();
          const resEsp = (store.resenas || []).filter(
            r => r.tipo === "trabajador" && String(r.trabajador || r.objetivo || "").trim().toLowerCase() === nom
          );
          if (resEsp.length) {
            e.calificacion = Number((resEsp.reduce((s, r) => s + Number(r.estrellas || 5), 0) / resEsp.length).toFixed(1));
          }
        });
      }
      guardarStore();
      renderTodo();
      if (nuevas > 0) {
        toast(`Llegó ${nuevas === 1 ? "1 nueva reserva" : `${nuevas} nuevas reservas`} (Enlace / WhatsApp)`, "ok", "Nueva reserva recibida");
      } else if (nuevasResenas > 0) {
        toast("Un cliente acaba de calificar el servicio y al especialista por WhatsApp", "ok", "Nueva calificación recibida");
      }
    }
  } catch (_) {}
}

setTimeout(pullReservasPublicas, 600);
setInterval(pullReservasPublicas, 4000);

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

