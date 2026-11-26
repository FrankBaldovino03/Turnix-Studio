const container = document.getElementById("container");
const formLogin = document.getElementById("form-login");
const formRegistro = document.getElementById("form-registro");
const msgLogin = document.getElementById("msg-login");
const msgRegistro = document.getElementById("msg-registro");

// Blindaje LocalStorage: depurar cualquier contraseña en texto plano que haya quedado guardada antes
(function limpiarContrasenasLocales() {
  try {
    sessionStorage.removeItem("turnix_auth_token");
    const raw = JSON.parse(localStorage.getItem("turnix_cuentas") || "[]");
    if (Array.isArray(raw) && raw.some(c => c && ("password" in c || "password_hash" in c))) {
      const limpias = raw.map(c => {
        if (!c || typeof c !== "object") return c;
        const { password: _p, password_hash: _ph, ...seguro } = c;
        return seguro;
      });
      localStorage.setItem("turnix_cuentas", JSON.stringify(limpias));
    }
  } catch {}
})();

function obtenerContenedorToastAuth() {
  let root = document.getElementById("auth-toast-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "auth-toast-root";
    root.className = "auth-toast-root";
    root.setAttribute("role", "status");
    root.setAttribute("aria-live", "polite");
    document.body.appendChild(root);
  }
  return root;
}

function mostrarMensaje(el, texto, tipo, tituloCustom) {
  const root = obtenerContenedorToastAuth();
  const esOk = tipo === "ok";
  const titulo = tituloCustom || (esOk ? "Listo" : "Aviso");
  const ico = esOk
    ? `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><polyline points="8.5 12.5 11 15 15.5 9.5"/></svg>`
    : `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><line x1="12" y1="8" x2="12" y2="12.5"/><circle cx="12" cy="16" r="0.6" fill="currentColor"/></svg>`;
  root.innerHTML = `
    <div class="msg ${tipo}">
      <div class="msg-ico">${ico}</div>
      <div class="msg-body">
        <strong>${titulo}</strong>
        <span>${texto}</span>
      </div>
      <button type="button" class="msg-close" aria-label="Cerrar">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
  `;
  root.querySelector(".msg-close")?.addEventListener("click", () => {
    root.innerHTML = "";
  });
  clearTimeout(root._t);
  root._t = setTimeout(() => {
    root.innerHTML = "";
  }, 4200);
}

function limpiarMensajes() {
  const root = document.getElementById("auth-toast-root");
  if (root) root.innerHTML = "";
  msgLogin.textContent = "";
  msgLogin.className = "msg";
  msgRegistro.textContent = "";
  msgRegistro.className = "msg";
}

function irAVista(irARegistro) {
  limpiarMensajes();
  container.classList.toggle("modo-registro", irARegistro);
  window.scrollTo({ top: 0, behavior: "smooth" });

  formLogin.classList.remove("is-active");
  formRegistro.classList.remove("is-active");
  requestAnimationFrame(() => {
    (irARegistro ? formRegistro : formLogin).classList.add("is-active");
  });
}

// Movimiento deslizante entre Iniciar sesión y Registro
document.querySelectorAll("[data-go]").forEach(btn => {
  btn.addEventListener("click", () => irAVista(btn.dataset.go === "registro"));
});

// Mostrar / ocultar contraseña
document.querySelectorAll(".toggle-pass").forEach(btn => {
  btn.addEventListener("click", () => {
    const input = document.getElementById(btn.dataset.target);
    const mostrar = input.type === "password";
    input.type = mostrar ? "text" : "password";
    btn.classList.toggle("showing", mostrar);
  });
});

// Previsualización y compresión del logotipo del negocio (máx. 240x240 para localStorage)
const logoFile = document.getElementById("r-logo-file");
const logoImg = document.getElementById("logo-img");
const storeIcon = document.querySelector(".store-icon");
let logoDataUrl = "";

document.getElementById("logo-drop")?.addEventListener("click", () => logoFile?.click());

function comprimirLogo(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 240;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        const min = Math.min(img.width, img.height);
        const sx = (img.width - min) / 2;
        const sy = (img.height - min) / 2;
        ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => resolve(String(reader.result || ""));
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

logoFile?.addEventListener("change", async () => {
  const file = logoFile.files?.[0];
  if (!file) return;
  logoDataUrl = await comprimirLogo(file);
  logoImg.src = logoDataUrl;
  logoImg.hidden = false;
  storeIcon.style.display = "none";
});

// ===== Combobox buscable con ciudades de los 32 departamentos de Colombia =====
const CIUDADES_COLOMBIA = [
  ["Bogotá D.C.", "Cundinamarca"], ["Medellín", "Antioquia"], ["Cali", "Valle del Cauca"],
  ["Barranquilla", "Atlántico"], ["Cartagena", "Bolívar"], ["Bucaramanga", "Santander"],
  ["Cúcuta", "Norte de Santander"], ["Pereira", "Risaralda"], ["Santa Marta", "Magdalena"],
  ["Ibagué", "Tolima"], ["Manizales", "Caldas"], ["Villavicencio", "Meta"],
  ["Pasto", "Nariño"], ["Montería", "Córdoba"], ["Neiva", "Huila"],
  ["Armenia", "Quindío"], ["Valledupar", "Cesar"], ["Popayán", "Cauca"],
  ["Sincelejo", "Sucre"], ["Tunja", "Boyacá"], ["Riohacha", "La Guajira"],
  ["Florencia", "Caquetá"], ["Yopal", "Casanare"], ["Quibdó", "Chocó"],
  ["Arauca", "Arauca"], ["Mocoa", "Putumayo"], ["San Andrés", "San Andrés y Providencia"],
  ["Leticia", "Amazonas"], ["Inírida", "Guainía"], ["San José del Guaviare", "Guaviare"],
  ["Mitú", "Vaupés"], ["Puerto Carreño", "Vichada"],
  // Principales municipios y áreas metropolitanas
  ["Bello", "Antioquia"], ["Envigado", "Antioquia"], ["Itagüí", "Antioquia"],
  ["Sabaneta", "Antioquia"], ["Rionegro", "Antioquia"], ["Apartadó", "Antioquia"],
  ["Turbo", "Antioquia"], ["Caucasia", "Antioquia"], ["La Ceja", "Antioquia"],
  ["Soacha", "Cundinamarca"], ["Chía", "Cundinamarca"], ["Zipaquirá", "Cundinamarca"],
  ["Facatativá", "Cundinamarca"], ["Fusagasugá", "Cundinamarca"], ["Girardot", "Cundinamarca"],
  ["Mosquera", "Cundinamarca"], ["Madrid", "Cundinamarca"], ["Funza", "Cundinamarca"],
  ["Cajicá", "Cundinamarca"], ["Soledad", "Atlántico"], ["Malambo", "Atlántico"],
  ["Sabanalarga", "Atlántico"], ["Puerto Colombia", "Atlántico"],
  ["Palmira", "Valle del Cauca"], ["Buenaventura", "Valle del Cauca"], ["Tuluá", "Valle del Cauca"],
  ["Buga", "Valle del Cauca"], ["Cartago", "Valle del Cauca"], ["Jamundí", "Valle del Cauca"],
  ["Yumbo", "Valle del Cauca"], ["Floridablanca", "Santander"], ["Girón", "Santander"],
  ["Piedecuesta", "Santander"], ["Barrancabermeja", "Santander"], ["San Gil", "Santander"],
  ["Socorro", "Santander"], ["Dosquebradas", "Risaralda"], ["Santa Rosa de Cabal", "Risaralda"],
  ["Duitama", "Boyacá"], ["Sogamoso", "Boyacá"], ["Chiquinquirá", "Boyacá"], ["Paipa", "Boyacá"],
  ["Villa del Rosario", "Norte de Santander"], ["Los Patios", "Norte de Santander"],
  ["Ocaña", "Norte de Santander"], ["Pamplona", "Norte de Santander"],
  ["Magangué", "Bolívar"], ["Turbaco", "Bolívar"], ["El Carmen de Bolívar", "Bolívar"],
  ["Ciénaga", "Magdalena"], ["Fundación", "Magdalena"], ["El Banco", "Magdalena"],
  ["Maicao", "La Guajira"], ["Uribia", "La Guajira"], ["Fonseca", "La Guajira"],
  ["Aguachica", "Cesar"], ["Agustín Codazzi", "Cesar"], ["Bosconia", "Cesar"],
  ["Lorica", "Córdoba"], ["Sahagún", "Córdoba"], ["Cereté", "Córdoba"], ["Montelíbano", "Córdoba"],
  ["Corozal", "Sucre"], ["San Marcos", "Sucre"],
  ["Espinal", "Tolima"], ["Melgar", "Tolima"], ["Honda", "Tolima"], ["Líbano", "Tolima"],
  ["Pitalito", "Huila"], ["Garzón", "Huila"], ["La Plata", "Huila"],
  ["Ipiales", "Nariño"], ["Tumaco", "Nariño"], ["Túquerres", "Nariño"],
  ["Santander de Quilichao", "Cauca"], ["Puerto Tejada", "Cauca"],
  ["Chinchiná", "Caldas"], ["La Dorada", "Caldas"], ["Riosucio", "Caldas"],
  ["Calarcá", "Quindío"], ["Montenegro", "Quindío"], ["Quimbaya", "Quindío"],
  ["Acacías", "Meta"], ["Granada", "Meta"], ["Puerto López", "Meta"],
  ["Aguazul", "Casanare"], ["Villanueva", "Casanare"], ["Paz de Ariporo", "Casanare"],
  ["Puerto Asís", "Putumayo"], ["Orito", "Putumayo"],
  ["Tame", "Arauca"], ["Saravena", "Arauca"],
  ["San Vicente del Caguán", "Caquetá"], ["Istmina", "Chocó"],
];

const combobox = document.getElementById("ciudad-combobox");
const inputCiudad = document.getElementById("r-ciudad");
const dropdownCiudad = document.getElementById("ciudad-dropdown");
const btnCiudadToggle = document.getElementById("btn-ciudad-toggle");
let ciudadActivaIdx = -1;
let ciudadesFiltradas = [...CIUDADES_COLOMBIA];

const normalizar = txt =>
  txt.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function renderCiudades(filtro = "") {
  const q = normalizar(filtro.trim());
  ciudadesFiltradas = q
    ? CIUDADES_COLOMBIA.filter(([c, d]) => normalizar(c).includes(q) || normalizar(d).includes(q))
    : [...CIUDADES_COLOMBIA];

  ciudadActivaIdx = ciudadesFiltradas.length ? 0 : -1;

  if (!ciudadesFiltradas.length) {
    dropdownCiudad.innerHTML = `<li class="city-empty">No se encontró esa ciudad</li>`;
    return;
  }

  dropdownCiudad.innerHTML = ciudadesFiltradas
    .map(([ciudad, depto], idx) =>
      `<li class="city-option${idx === 0 ? " is-active" : ""}" role="option" data-ciudad="${ciudad}">
        <span>${ciudad}</span><small>${depto}</small>
      </li>`
    )
    .join("");
}

function abrirCiudades() {
  renderCiudades(inputCiudad.value);
  dropdownCiudad.hidden = false;
  combobox.classList.add("is-open");
  inputCiudad.setAttribute("aria-expanded", "true");
}

function cerrarCiudades() {
  dropdownCiudad.hidden = true;
  combobox.classList.remove("is-open");
  inputCiudad.setAttribute("aria-expanded", "false");
}

function seleccionarCiudad(ciudad) {
  inputCiudad.value = ciudad;
  cerrarCiudades();
}

inputCiudad.addEventListener("focus", abrirCiudades);
inputCiudad.addEventListener("input", () => {
  renderCiudades(inputCiudad.value);
  dropdownCiudad.hidden = false;
  combobox.classList.add("is-open");
  inputCiudad.setAttribute("aria-expanded", "true");
});

btnCiudadToggle.addEventListener("click", (e) => {
  e.stopPropagation();
  if (dropdownCiudad.hidden) {
    renderCiudades("");
    dropdownCiudad.hidden = false;
    combobox.classList.add("is-open");
    inputCiudad.setAttribute("aria-expanded", "true");
    inputCiudad.focus();
  } else {
    cerrarCiudades();
  }
});

dropdownCiudad.addEventListener("mousedown", (e) => {
  const item = e.target.closest(".city-option");
  if (!item) return;
  e.preventDefault();
  seleccionarCiudad(item.dataset.ciudad);
});

inputCiudad.addEventListener("keydown", (e) => {
  if (dropdownCiudad.hidden) {
    if (e.key === "ArrowDown") { abrirCiudades(); e.preventDefault(); }
    return;
  }
  const items = dropdownCiudad.querySelectorAll(".city-option");
  if (!items.length) return;

  if (e.key === "ArrowDown") {
    e.preventDefault();
    ciudadActivaIdx = (ciudadActivaIdx + 1) % items.length;
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    ciudadActivaIdx = (ciudadActivaIdx - 1 + items.length) % items.length;
  } else if (e.key === "Enter" && ciudadActivaIdx >= 0) {
    e.preventDefault();
    seleccionarCiudad(items[ciudadActivaIdx].dataset.ciudad);
    return;
  } else if (e.key === "Escape") {
    cerrarCiudades();
    return;
  } else {
    return;
  }

  items.forEach((el, i) => el.classList.toggle("is-active", i === ciudadActivaIdx));
  items[ciudadActivaIdx]?.scrollIntoView({ block: "nearest" });
});

// ===== Combobox buscable para Categoría del sitio (igual que Ciudad) =====
const CATEGORIAS_SITIO = [
  ["Barbería", "Cortes y barba"],
  ["Salón de Belleza", "Cabello y estilismo"],
  ["Centro de Estética", "Tratamientos faciales y corporales"],
  ["Spa", "Spa & Bienestar"],
  ["Peluquería", "Cabello y color"],
  ["Estudio de Uñas", "Manicure y pedicure"],
  ["Cejas y Pestañas", "Diseño y lifting"],
  ["Estudio de Tatuajes", "Tatuajes y piercing"],
];

const verticalCombobox = document.getElementById("vertical-combobox");
const selectVertical = document.getElementById("r-vertical");
const dropdownVertical = document.getElementById("vertical-dropdown");
const btnVerticalToggle = document.getElementById("btn-vertical-toggle");
let verticalActivaIdx = -1;
let verticalesFiltradas = [...CATEGORIAS_SITIO];

function sincronizarSlideCategoria(val) {
  const vNorm = normalizar(String(val || "").trim());
  const idx = Array.from(bgSlides).findIndex(s => normalizar(s.dataset.vertical || "") === vNorm);
  if (idx >= 0) {
    clearInterval(carouselTimer);
    mostrarSlide(idx);
    carouselTimer = setInterval(() => mostrarSlide(slideIdx + 1), 4500);
  }
}

function renderVerticales(filtro = "") {
  const q = normalizar(filtro.trim());
  verticalesFiltradas = q
    ? CATEGORIAS_SITIO.filter(([c, d]) => normalizar(c).includes(q) || normalizar(d).includes(q))
    : [...CATEGORIAS_SITIO];
  verticalActivaIdx = verticalesFiltradas.length ? 0 : -1;

  if (!verticalesFiltradas.length) {
    dropdownVertical.innerHTML = `<li class="city-option is-active" role="option" data-vertical="${filtro.trim()}"><span>Usar «${filtro.trim()}»</span><small>Personalizada</small></li>`;
    return;
  }
  dropdownVertical.innerHTML = verticalesFiltradas
    .map(([cat, desc], idx) =>
      `<li class="city-option${idx === 0 ? " is-active" : ""}" role="option" data-vertical="${cat}">
        <span>${cat}</span><small>${desc}</small>
      </li>`
    )
    .join("");
}

function abrirVerticales() {
  renderVerticales(selectVertical.value);
  dropdownVertical.hidden = false;
  verticalCombobox.classList.add("is-open");
  selectVertical.setAttribute("aria-expanded", "true");
}

function cerrarVerticales() {
  dropdownVertical.hidden = true;
  verticalCombobox.classList.remove("is-open");
  selectVertical.setAttribute("aria-expanded", "false");
}

function seleccionarVertical(val) {
  selectVertical.value = val;
  cerrarVerticales();
  sincronizarSlideCategoria(val);
}

selectVertical.addEventListener("focus", abrirVerticales);
selectVertical.addEventListener("input", () => {
  renderVerticales(selectVertical.value);
  dropdownVertical.hidden = false;
  verticalCombobox.classList.add("is-open");
  selectVertical.setAttribute("aria-expanded", "true");
  sincronizarSlideCategoria(selectVertical.value);
});

btnVerticalToggle?.addEventListener("click", e => {
  e.stopPropagation();
  if (dropdownVertical.hidden) {
    renderVerticales("");
    dropdownVertical.hidden = false;
    verticalCombobox.classList.add("is-open");
    selectVertical.setAttribute("aria-expanded", "true");
    selectVertical.focus();
  } else {
    cerrarVerticales();
  }
});

dropdownVertical?.addEventListener("mousedown", e => {
  const item = e.target.closest(".city-option");
  if (!item) return;
  e.preventDefault();
  seleccionarVertical(item.dataset.vertical);
});

selectVertical.addEventListener("keydown", e => {
  if (dropdownVertical.hidden) {
    if (e.key === "ArrowDown") { abrirVerticales(); e.preventDefault(); }
    return;
  }
  const items = dropdownVertical.querySelectorAll(".city-option");
  if (!items.length) return;
  if (e.key === "ArrowDown") {
    e.preventDefault();
    verticalActivaIdx = (verticalActivaIdx + 1) % items.length;
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    verticalActivaIdx = (verticalActivaIdx - 1 + items.length) % items.length;
  } else if (e.key === "Enter" && verticalActivaIdx >= 0) {
    e.preventDefault();
    seleccionarVertical(items[verticalActivaIdx].dataset.vertical);
    return;
  } else if (e.key === "Escape") {
    cerrarVerticales();
    return;
  } else {
    return;
  }
  items.forEach((el, i) => el.classList.toggle("is-active", i === verticalActivaIdx));
  items[verticalActivaIdx]?.scrollIntoView({ block: "nearest" });
});

document.addEventListener("click", (e) => {
  if (!combobox.contains(e.target)) cerrarCiudades();
  if (verticalCombobox && !verticalCombobox.contains(e.target)) cerrarVerticales();
});

// Solo Colombia (+57) y solo dígitos en el número de celular
const inputTelefono = document.getElementById("r-telefono");
inputTelefono.addEventListener("input", () => {
  inputTelefono.value = inputTelefono.value.replace(/\D/g, "").slice(0, 10);
});

// Carrusel automático de fondo (pasa solo cada 4.5 s)
const bgSlides = document.querySelectorAll(".bg-slide");
let slideIdx = 0;

function mostrarSlide(idx) {
  slideIdx = (idx + bgSlides.length) % bgSlides.length;
  bgSlides.forEach((s, i) => s.classList.toggle("is-active", i === slideIdx));
}

let carouselTimer = setInterval(() => mostrarSlide(slideIdx + 1), 4500);

// ===== Recuperar contraseña (código de 6 dígitos → Nueva contraseña + Repita contraseña + Guardar) =====
const modalOlvide = document.getElementById("modal-olvide-clave");
const forgotStep1 = document.getElementById("forgot-step-1");
const forgotStep2 = document.getElementById("forgot-step-2");
const forgotStep3 = document.getElementById("forgot-step-3");
const forgotEmailInp = document.getElementById("forgot-email");
const forgotEmailShow = document.getElementById("forgot-email-show");
const forgotCodigoInp = document.getElementById("forgot-codigo-input");
const forgotPass1 = document.getElementById("forgot-pass1");
const forgotPass2 = document.getElementById("forgot-pass2");
const msgForgot1 = document.getElementById("msg-forgot-1");
const msgForgot2 = document.getElementById("msg-forgot-2");
const msgForgot3 = document.getElementById("msg-forgot-3");
const btnForgotEnviar = document.getElementById("btn-forgot-enviar");
const btnForgotVerificar = document.getElementById("btn-forgot-verificar");
const btnForgotGuardar = document.getElementById("btn-forgot-guardar");
const btnForgotCerrar = document.getElementById("btn-forgot-cerrar");
let forgotEmailActivo = "";
let forgotCodigoActivo = "";

forgotCodigoInp?.addEventListener("input", () => {
  forgotCodigoInp.value = forgotCodigoInp.value.replace(/\D/g, "").slice(0, 6);
});

forgotCodigoInp?.addEventListener("keydown", e => {
  if (e.key === "Enter") {
    e.preventDefault();
    btnForgotVerificar?.click();
  }
});

document.getElementById("btn-forgot").addEventListener("click", () => {
  forgotEmailActivo = "";
  forgotCodigoActivo = "";
  forgotStep1.hidden = false;
  forgotStep2.hidden = true;
  forgotStep3.hidden = true;
  forgotEmailInp.value = "";
  forgotCodigoInp.value = "";
  forgotPass1.value = "";
  forgotPass2.value = "";
  [msgForgot1, msgForgot2, msgForgot3].forEach(el => {
    if (el) { el.innerHTML = ""; el.className = "msg"; }
  });
  modalOlvide.hidden = false;
  setTimeout(() => forgotEmailInp.focus(), 60);
});

btnForgotCerrar?.addEventListener("click", () => {
  modalOlvide.hidden = true;
});

btnForgotEnviar?.addEventListener("click", async () => {
  const email = forgotEmailInp.value.trim();
  if (!email || !email.includes("@")) {
    mostrarMensaje(msgForgot1, "Ingresa un correo electrónico válido.", "error");
    forgotEmailInp.focus();
    return;
  }

  const cuentas = JSON.parse(localStorage.getItem("turnix_cuentas") || "[]");
  const negGuard = JSON.parse(localStorage.getItem("turnix_negocio") || "null");
  const emailLow = email.toLowerCase();
  const matchCuenta = Array.isArray(cuentas)
    ? cuentas.find(c => String(c.email || "").trim().toLowerCase() === emailLow)
    : null;
  const matchNeg = negGuard?.email && String(negGuard.email).trim().toLowerCase() === emailLow ? negGuard : null;
  const cuentaObj = matchCuenta || matchNeg;

  if (!cuentaObj) {
    mostrarMensaje(msgForgot1, "No estás registrado con ese correo electrónico.", "error");
    return;
  }

  btnForgotEnviar.disabled = true;
  btnForgotEnviar.innerHTML = 'Enviando código<span class="bounce-dots"><span>.</span><span>.</span><span>.</span></span>';
  try {
    const resp = await fetch("/api/auth/olvide-clave", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, nombre: cuentaObj.nombre || "" }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.ok) {
      mostrarMensaje(msgForgot1, data.error || "No se pudo enviar el código de recuperación.", "error");
      return;
    }
    forgotEmailActivo = email;
    forgotEmailShow.textContent = email;
    forgotStep1.hidden = true;
    forgotStep2.hidden = false;
    forgotStep3.hidden = true;
    mostrarMensaje(msgForgot2, "Enviamos el código a tu dirección de correo electrónico.", "ok", "Código enviado");
    setTimeout(() => forgotCodigoInp.focus(), 60);
  } catch {
    mostrarMensaje(msgForgot1, "Error de conexión con el servidor.", "error");
  } finally {
    btnForgotEnviar.disabled = false;
    btnForgotEnviar.textContent = "Enviar código →";
  }
});

btnForgotVerificar?.addEventListener("click", async () => {
  const codigo = (forgotCodigoInp.value || "").replace(/\D/g, "");
  if (codigo.length !== 6) {
    mostrarMensaje(msgForgot2, "Ingresa el código de 6 dígitos que llegó a tu correo.", "error");
    forgotCodigoInp.focus();
    return;
  }

  btnForgotVerificar.disabled = true;
  btnForgotVerificar.textContent = "Verificando...";
  try {
    const resp = await fetch("/api/auth/verificar-codigo-clave", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: forgotEmailActivo, codigo }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.ok) {
      mostrarMensaje(msgForgot2, data.error || "Código incorrecto.", "error");
      forgotCodigoInp.focus();
      return;
    }
    forgotCodigoActivo = codigo;
    forgotStep2.hidden = true;
    forgotStep3.hidden = false;
    setTimeout(() => forgotPass1.focus(), 60);
  } catch {
    mostrarMensaje(msgForgot2, "Error de conexión al verificar el código.", "error");
  } finally {
    btnForgotVerificar.disabled = false;
    btnForgotVerificar.textContent = "Verificar código →";
  }
});

btnForgotGuardar?.addEventListener("click", async () => {
  const p1 = forgotPass1.value;
  const p2 = forgotPass2.value;
  if (p1.length < 6) {
    mostrarMensaje(msgForgot3, "La nueva contraseña debe tener al menos 6 caracteres.", "error");
    forgotPass1.focus();
    return;
  }
  if (p1 !== p2) {
    mostrarMensaje(msgForgot3, "Las contraseñas no coinciden.", "error");
    forgotPass2.focus();
    return;
  }

  btnForgotGuardar.disabled = true;
  btnForgotGuardar.textContent = "Guardando...";
  try {
    const resp = await fetch("/api/auth/restablecer-clave", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: forgotEmailActivo, codigo: forgotCodigoActivo, nuevaClave: p1 }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.ok) {
      mostrarMensaje(msgForgot3, data.error || "No se pudo actualizar la contraseña.", "error");
      return;
    }

    // La contraseña NUNCA se guarda en localStorage (se almacena cifrada únicamente en Supabase)
    modalOlvide.hidden = true;
    document.getElementById("l-email").value = forgotEmailActivo;
    document.getElementById("l-pass").value = "";
    mostrarMensaje(msgLogin, "¡Contraseña guardada! Ya puedes iniciar sesión con tu nueva clave.", "ok");
    document.getElementById("l-pass").focus();
  } catch {
    mostrarMensaje(msgForgot3, "Error de conexión al guardar la nueva contraseña.", "error");
  } finally {
    btnForgotGuardar.disabled = false;
    btnForgotGuardar.textContent = "Guardar";
  }
});

document.querySelectorAll("#btn-home, #btn-home-reg").forEach(el => {
  el.addEventListener("click", e => {
    e.preventDefault();
    location.href = "/inicio";
  });
});

// Si viene desde la Landing Page hacia Registro (/login?modo=registro o /registro), abrir vista de registro
if (location.pathname === "/registro" || new URLSearchParams(location.search).get("modo") === "registro") {
  setTimeout(() => irAVista(true), 20);
}

// Inicio de sesión unificado: el sistema detecta internamente si es Administrador o Trabajador
formLogin.addEventListener("submit", async e => {
  e.preventDefault();
  const identificador = document.getElementById("l-email").value.trim();
  const pass = document.getElementById("l-pass").value.trim();

  if (!identificador || !pass) {
    mostrarMensaje(msgLogin, "Por favor ingresa tu nombre de usuario o correo y tu contraseña.", "error");
    return;
  }

  const btnLogin = formLogin.querySelector('button[type="submit"]');
  const btnLoginHtmlOrig = btnLogin ? btnLogin.innerHTML : "";
  if (btnLogin) {
    btnLogin.disabled = true;
    btnLogin.innerHTML = 'Iniciando sesión<span class="bounce-dots"><span>.</span><span>.</span><span>.</span></span>';
  }
  mostrarMensaje(msgLogin, "Verificando tus credenciales, espera un momento...", "ok", "Iniciando sesión");

  try {
    const { ok, data } = await TurnixApi.auth.login(identificador, pass);
    if (ok && data?.ok && data.rol === "trabajador" && data.trabajador) {
      mostrarMensaje(msgLogin, `¡Hola ${data.trabajador.nombre}! Abriendo tu portal...`, "ok", "¡Bienvenido!");
      sessionStorage.setItem("turnix_trabajador_logged", "1");
      localStorage.setItem("turnix_trabajador_data", JSON.stringify(data));
      location.href = "/trabajador";
      return;
    }
    if (ok && data?.ok && data.user) {
      mostrarMensaje(msgLogin, "Credenciales verificadas. Abriendo tu panel de Turnix...", "ok", "¡Bienvenido!");
      sessionStorage.setItem("turnix_logged_in", "1");
      sessionStorage.setItem("turnix_just_logged_ts", String(Date.now()));
      localStorage.setItem("turnix_negocio", JSON.stringify(data.user));
      localStorage.setItem("turnix_user", JSON.stringify(data.user));
      if (data.store) {
        const st = { ...data.store, _estId: data.user.id_establecimiento || "" };
        localStorage.setItem("turnix_admin_data", JSON.stringify(st));
      } else {
        localStorage.removeItem("turnix_admin_data");
      }
      location.href = "/dashboard";
      return;
    }

    // Si la cuenta no existe en Supabase (por ejemplo, fue eliminada), limpiar cualquier rastro local
    const errMsg = data.error || "No encontramos una cuenta registrada con ese nombre o correo.";
    if (!errMsg.toLowerCase().includes("contraseña incorrecta")) {
      const idLow = identificador.toLowerCase();
      try {
        const cuentas = JSON.parse(localStorage.getItem("turnix_cuentas") || "[]");
        if (Array.isArray(cuentas)) {
          const filtradas = cuentas.filter(
            c => String(c.email || "").trim().toLowerCase() !== idLow && String(c.nombre || "").trim().toLowerCase() !== idLow
          );
          localStorage.setItem("turnix_cuentas", JSON.stringify(filtradas));
        }
        const uPrev = JSON.parse(localStorage.getItem("turnix_user") || "null");
        if (uPrev && (String(uPrev.email || "").trim().toLowerCase() === idLow || String(uPrev.nombre || "").trim().toLowerCase() === idLow)) {
          localStorage.removeItem("turnix_user");
          localStorage.removeItem("turnix_negocio");
          localStorage.removeItem("turnix_admin_data");
          sessionStorage.removeItem("turnix_logged_in");
        }
      } catch {}
    }
    if (btnLogin) {
      btnLogin.disabled = false;
      btnLogin.innerHTML = btnLoginHtmlOrig;
    }
    mostrarMensaje(msgLogin, errMsg, "error");
  } catch {
    if (btnLogin) {
      btnLogin.disabled = false;
      btnLogin.innerHTML = btnLoginHtmlOrig;
    }
    mostrarMensaje(msgLogin, "Error de conexión con el servidor. Verifica que Turnix esté activo.", "error");
  }
});

const modalCodigoReg = document.getElementById("modal-codigo-registro");
const regCodeEmailEl = document.getElementById("reg-code-email");
const regCodigoInput = document.getElementById("reg-codigo-input");
const msgCodigoReg = document.getElementById("msg-codigo-reg");
const btnConfirmarCodigo = document.getElementById("btn-confirmar-codigo");
const btnReenviarCodigo = document.getElementById("btn-reenviar-codigo");
const btnCancelarCodigo = document.getElementById("btn-cancelar-codigo");

let registroPendiente = null;
let reenvioTimer = null;

function iniciarCooldownReenvio(seg = 30) {
  clearInterval(reenvioTimer);
  let restante = seg;
  btnReenviarCodigo.disabled = true;
  btnReenviarCodigo.textContent = `Reenviar en ${restante}s`;
  reenvioTimer = setInterval(() => {
    restante--;
    if (restante <= 0) {
      clearInterval(reenvioTimer);
      btnReenviarCodigo.disabled = false;
      btnReenviarCodigo.textContent = "Reenviar código";
    } else {
      btnReenviarCodigo.textContent = `Reenviar en ${restante}s`;
    }
  }, 1000);
}

async function solicitarCodigoRegistro(email, nombre) {
  const resp = await fetch("/api/auth/enviar-codigo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, nombre }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || "No se pudo enviar el código de confirmación.");
  }
  return data;
}

regCodigoInput?.addEventListener("input", () => {
  regCodigoInput.value = regCodigoInput.value.replace(/\D/g, "").slice(0, 6);
});

regCodigoInput?.addEventListener("keydown", e => {
  if (e.key === "Enter") {
    e.preventDefault();
    btnConfirmarCodigo?.click();
  }
});

btnCancelarCodigo?.addEventListener("click", () => {
  modalCodigoReg.hidden = true;
  clearInterval(reenvioTimer);
  btnReenviarCodigo.disabled = false;
  btnReenviarCodigo.textContent = "Reenviar código";
  document.getElementById("r-email")?.focus();
});

btnReenviarCodigo?.addEventListener("click", async () => {
  if (!registroPendiente) return;
  btnReenviarCodigo.disabled = true;
  btnReenviarCodigo.innerHTML = 'Enviando<span class="bounce-dots"><span>.</span><span>.</span><span>.</span></span>';
  try {
    await solicitarCodigoRegistro(registroPendiente.email, registroPendiente.nombre);
    mostrarMensaje(msgCodigoReg, "Enviamos el código a tu dirección de correo electrónico.", "ok", "Código enviado");
    iniciarCooldownReenvio(30);
    regCodigoInput.value = "";
    regCodigoInput.focus();
  } catch (err) {
    mostrarMensaje(msgCodigoReg, err.message, "error");
    btnReenviarCodigo.disabled = false;
    btnReenviarCodigo.textContent = "Reenviar código";
  }
});

btnConfirmarCodigo?.addEventListener("click", async () => {
  if (!registroPendiente) return;
  const codigo = (regCodigoInput.value || "").replace(/\D/g, "");
  if (codigo.length !== 6) {
    mostrarMensaje(msgCodigoReg, "Ingresa el código de 6 dígitos que llegó a tu correo.", "error");
    regCodigoInput.focus();
    return;
  }

  btnConfirmarCodigo.disabled = true;
  btnConfirmarCodigo.textContent = "Verificando...";
  try {
    const resp = await fetch("/api/auth/verificar-codigo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: registroPendiente.email, codigo }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.ok) {
      mostrarMensaje(msgCodigoReg, data.error || "Código incorrecto.", "error");
      btnConfirmarCodigo.disabled = false;
      btnConfirmarCodigo.textContent = "Confirmar y crear cuenta";
      regCodigoInput.focus();
      return;
    }

    // Código verificado: registrar cuenta en Supabase y guardar copia local
    let userFinal = null;
    try {
      const rReg = await fetch("/api/auth/registro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(registroPendiente),
      });
      const dReg = await rReg.json().catch(() => ({}));
      if (rReg.ok && dReg.ok && dReg.user) {
        userFinal = dReg.user;
      } else if (dReg.error && dReg.error.toLowerCase().includes("ya existe")) {
        mostrarMensaje(msgCodigoReg, dReg.error, "error");
        btnConfirmarCodigo.disabled = false;
        btnConfirmarCodigo.textContent = "Confirmar y crear cuenta";
        return;
      }
    } catch {
      // Si falla red temporalmente, continúa con copia local y sincronizará en /dashboard
    }

    const cuentas = JSON.parse(localStorage.getItem("turnix_cuentas") || "[]");
    const listaCuentas = Array.isArray(cuentas) ? cuentas : [];
    const { password: _omit, password_hash: _omitHash, ...sesionNueva } = userFinal
      ? { ...registroPendiente, ...userFinal }
      : registroPendiente;
    const idxExist = listaCuentas.findIndex(
      c => String(c.nombre || "").trim().toLowerCase() === sesionNueva.nombre.toLowerCase()
    );
    if (idxExist >= 0) listaCuentas[idxExist] = sesionNueva;
    else listaCuentas.push(sesionNueva);
    localStorage.setItem("turnix_cuentas", JSON.stringify(listaCuentas));

    localStorage.removeItem("turnix_admin_data");
    sessionStorage.setItem("turnix_logged_in", "1");
    localStorage.setItem("turnix_negocio", JSON.stringify(sesionNueva));
    localStorage.setItem("turnix_user", JSON.stringify(sesionNueva));
    mostrarMensaje(msgCodigoReg, "¡Correo confirmado! Abriendo tu panel...", "ok");
    setTimeout(() => { location.href = "/dashboard"; }, 450);
  } catch (err) {
    mostrarMensaje(msgCodigoReg, "Error de conexión al verificar el código.", "error");
    btnConfirmarCodigo.disabled = false;
    btnConfirmarCodigo.textContent = "Confirmar y crear cuenta";
  }
});

// ===== Indicador compacto de seguridad (solo en Contraseña; desaparece al pasar a Confirmar) =====
const rPassInput = document.getElementById("r-pass");
const rPass2Input = document.getElementById("r-pass2");
const pwStrengthBox = document.getElementById("pw-strength-box");
const pwStrengthLabel = document.getElementById("pw-strength-label");
const pwStrengthBars = document.getElementById("pw-strength-bars");
const pwMatchBadge = document.getElementById("pw-match-badge");
const pwRulesEls = {
  len: { el: document.getElementById("pw-rule-len"), text: "8+ caracteres" },
  upper: { el: document.getElementById("pw-rule-upper"), text: "Mayúscula" },
  num: { el: document.getElementById("pw-rule-num"), text: "Número" },
  sym: { el: document.getElementById("pw-rule-sym"), text: "Símbolo" }
};

function marcarReglaClave(item, cumplida) {
  if (!item?.el) return;
  item.el.classList.toggle("met", cumplida);
  item.el.textContent = `${cumplida ? "✓" : "•"} ${item.text}`;
}

function actualizarIndicadorSeguridad() {
  if (!pwStrengthBox || !rPassInput) return;
  const p = rPassInput.value || "";
  pwStrengthBox.hidden = false;

  const hasLen = p.length >= 8;
  const hasUpper = /[A-ZÁÉÍÓÚÑ]/.test(p);
  const hasNum = /\d/.test(p);
  const hasSym = /[^A-Za-z0-9ÁÉÍÓÚÑáéíóúñ\s]/.test(p);

  marcarReglaClave(pwRulesEls.len, hasLen);
  marcarReglaClave(pwRulesEls.upper, hasUpper);
  marcarReglaClave(pwRulesEls.num, hasNum);
  marcarReglaClave(pwRulesEls.sym, hasSym);

  if (!p) {
    pwStrengthBars.dataset.level = "0";
    pwStrengthLabel.textContent = "";
    pwStrengthLabel.className = "pw-strength-label";
    return;
  }

  let score = 1;
  if (hasLen && (hasUpper || hasNum)) score = 2;
  if (hasLen && hasUpper && hasNum) score = 3;
  if (hasLen && hasUpper && hasNum && hasSym) score = 4;

  const textos = ["", "Débil", "Media", "Buena", "Segura"];
  pwStrengthBars.dataset.level = String(score);
  pwStrengthLabel.textContent = textos[score];
  pwStrengthLabel.className = `pw-strength-label lvl-${score}`;
}

function actualizarCoincidenciaClave() {
  if (!pwMatchBadge || !rPassInput || !rPass2Input) return;
  const p = rPassInput.value || "";
  const p2 = rPass2Input.value || "";
  const noCoinciden = p2.length > 0 && p !== p2;
  pwMatchBadge.hidden = !noCoinciden;
}

rPassInput?.addEventListener("focus", actualizarIndicadorSeguridad);
rPassInput?.addEventListener("input", () => {
  actualizarIndicadorSeguridad();
  actualizarCoincidenciaClave();
});
rPass2Input?.addEventListener("focus", () => {
  if (pwStrengthBox) pwStrengthBox.hidden = true;
});
rPass2Input?.addEventListener("input", () => {
  if (pwStrengthBox) pwStrengthBox.hidden = true;
  actualizarCoincidenciaClave();
});

formRegistro.addEventListener("submit", async e => {
  e.preventDefault();
  const nombre = document.getElementById("r-nombre").value.trim();
  const email = document.getElementById("r-email").value.trim();
  const ciudad = inputCiudad.value.trim();
  const numTel = inputTelefono.value.trim();
  const telefono = "+57 " + numTel;
  const vertical = selectVertical.value;
  const pass = document.getElementById("r-pass").value;
  const pass2 = document.getElementById("r-pass2").value;

  if (!nombre || !email || !ciudad || !vertical) {
    mostrarMensaje(msgRegistro, "Completa todos los campos obligatorios del negocio.", "error");
    return;
  }
  if (numTel.length !== 10) {
    mostrarMensaje(msgRegistro, "Ingresa un número celular de Colombia válido (10 dígitos).", "error");
    return;
  }
  if (pass.length < 6) {
    mostrarMensaje(msgRegistro, "La contraseña debe tener al menos 6 caracteres.", "error");
    return;
  }
  if (pass !== pass2) {
    mostrarMensaje(msgRegistro, "Las contraseñas no coinciden.", "error");
    return;
  }

  const chkTerminos = document.getElementById("r-chk-terminos")?.checked;
  const chkPrivacidad = document.getElementById("r-chk-privacidad")?.checked;
  if (!chkTerminos) {
    mostrarMensaje(msgRegistro, "Debes aceptar los Términos y Condiciones de Uso para registrarte.", "error");
    return;
  }
  if (!chkPrivacidad) {
    mostrarMensaje(msgRegistro, "Debes autorizar el tratamiento de datos según la Política de Privacidad (Ley 1581 de 2012).", "error");
    return;
  }

  const dReg = new Date();
  const fechaRegistro = `${dReg.getFullYear()}-${String(dReg.getMonth() + 1).padStart(2, "0")}-${String(dReg.getDate()).padStart(2, "0")}`;
  registroPendiente = {
    nombre,
    usuario: nombre,
    email,
    ciudad,
    telefono,
    vertical,
    logo: logoDataUrl,
    fechaRegistro,
    password: pass,
    aceptoTerminos: true,
    aceptoPrivacidad: true,
    fechaConsentimiento: dReg.toISOString(),
  };

  const btnSubmit = formRegistro.querySelector('button[type="submit"]');
  if (btnSubmit) {
    btnSubmit.disabled = true;
    btnSubmit.innerHTML = 'Enviando código<span class="bounce-dots"><span>.</span><span>.</span><span>.</span></span>';
  }
  try {
    await solicitarCodigoRegistro(email, nombre);
    regCodeEmailEl.textContent = email;
    regCodigoInput.value = "";
    msgCodigoReg.innerHTML = "";
    msgCodigoReg.className = "msg";
    modalCodigoReg.hidden = false;
    mostrarMensaje(msgCodigoReg, "Enviamos el código a tu dirección de correo electrónico.", "ok", "Código enviado");
    iniciarCooldownReenvio(30);
    setTimeout(() => regCodigoInput.focus(), 60);
  } catch (err) {
    mostrarMensaje(msgRegistro, err.message, "error");
  } finally {
    if (btnSubmit) {
      btnSubmit.disabled = false;
      btnSubmit.innerHTML = 'Enviar código <span class="btn-arrow" aria-hidden="true">→</span>';
    }
  }
});
