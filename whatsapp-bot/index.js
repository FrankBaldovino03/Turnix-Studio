const fs = require("fs");
const path = require("path");
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
} = require("@whiskeysockets/baileys");
const pino = require("pino");
const qrcode = require("qrcode-terminal");
const QRCode = require("qrcode");

process.on("unhandledRejection", err => {
  console.error("Aviso Baileys (unhandledRejection):", err?.message || err);
});
process.on("uncaughtException", err => {
  console.error("Aviso Baileys (uncaughtException):", err?.message || err);
});

const TURNIX_API_URL = process.env.TURNIX_API_URL || `http://127.0.0.1:${process.env.PORT || 5000}`;
const CUSTOM_DATA_DIR = (process.env.TURNIX_DATA_DIR || "").trim();
const STATE_JSON_PATH = CUSTOM_DATA_DIR
  ? path.join(CUSTOM_DATA_DIR, "assistant_state.json")
  : path.join(__dirname, "..", "backend", "data", "assistant_state.json");
const DEFAULT_AUTH_DIR = CUSTOM_DATA_DIR
  ? path.join(CUSTOM_DATA_DIR, "whatsapp", "auth_info")
  : path.join(__dirname, "auth_info");
const SESSIONS_ROOT = CUSTOM_DATA_DIR
  ? path.join(CUSTOM_DATA_DIR, "whatsapp", "sessions")
  : path.join(__dirname, "sessions");
const QR_PNG_PATH = process.env.QR_PNG_PATH || (CUSTOM_DATA_DIR ? path.join(CUSTOM_DATA_DIR, "whatsapp", "qr_whatsapp.png") : path.join(__dirname, "qr_whatsapp.png"));
const TIMEOUT_CIERRE_MS = 15 * 60 * 1000; // 15 minutos
const TIMEOUT_RESOLVI_DUDA_MS = 3 * 60 * 1000; // 3 minutos

if (!fs.existsSync(SESSIONS_ROOT)) {
  fs.mkdirSync(SESSIONS_ROOT, { recursive: true });
}

// Map de instancias activas: sessionKey ("default" o "573205064171") -> { sock, connected, negocioTel, cerrar }
const activeSockets = new Map();
const startingSessions = new Set();
const reconnectTimers = new Map();

function leerEstadoJson() {
  try {
    if (!fs.existsSync(STATE_JSON_PATH)) return {};
    return JSON.parse(fs.readFileSync(STATE_JSON_PATH, "utf8"));
  } catch (_) {
    return {};
  }
}

function guardarEstadoJson(db) {
  try {
    fs.mkdirSync(path.dirname(STATE_JSON_PATH), { recursive: true });
    fs.writeFileSync(STATE_JSON_PATH, JSON.stringify(db, null, 2), "utf8");
  } catch (e) {
    console.error("Error guardando assistant_state.json:", e.message);
  }
}

function reportarEstadoSesion(telefono, estado, qrDataUrl = "", numeroVinculado = "") {
  if (!telefono) return;
  const db = leerEstadoJson();
  db.whatsapp_bot_sessions = db.whatsapp_bot_sessions || {};
  const sess = db.whatsapp_bot_sessions[telefono] || { telefono };
  sess.telefono = telefono;
  sess.estado = estado;
  if (qrDataUrl !== null && qrDataUrl !== undefined) {
    sess.qr = qrDataUrl;
  }
  if (numeroVinculado) {
    sess.numeroVinculado = numeroVinculado;
  }
  if (estado === "connected" || estado === "qr" || estado === "disconnected") {
    sess.accion = "";
  }
  sess.updated_at = new Date().toISOString().slice(0, 19);
  db.whatsapp_bot_sessions[telefono] = sess;
  guardarEstadoJson(db);
}

function mensajeDespedidaPorHora() {
  const h = new Date().getHours();
  let saludoFinal = "¡Feliz noche!";
  if (h >= 5 && h < 12) saludoFinal = "¡Feliz mañana!";
  else if (h >= 12 && h < 19) saludoFinal = "¡Feliz tarde!";
  return `Fue un gusto ayudarte 😊. Como han pasado 15 minutos sin nuevas consultas, doy por terminada esta conversación por ahora. Cuando necesites algo más, escríbeme con confianza. ${saludoFinal}`;
}

function extraerTextoMensaje(msg) {
  const m = msg?.message;
  if (!m) return "";
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    ""
  ).trim();
}

async function extraerNumeroRemitente(sock, msg) {
  const key = msg?.key || {};
  const candidatos = [key.remoteJidAlt, key.participantAlt, key.participant, key.remoteJid].filter(Boolean);
  for (const jid of candidatos) {
    if (jid.endsWith("@g.us")) return ""; // Ignorar grupos
    if (jid.endsWith("@s.whatsapp.net")) {
      return jid.split("@")[0].split(":")[0].replace(/\D/g, "");
    }
  }
  const lidJid = candidatos.find(j => j.endsWith("@lid"));
  if (lidJid && sock?.signalRepository?.lidMapping?.getPNForLID) {
    try {
      const pn = await sock.signalRepository.lidMapping.getPNForLID(lidJid);
      if (pn) return String(pn).split("@")[0].split(":")[0].replace(/\D/g, "");
    } catch (_) {}
  }
  return "";
}

function normalizarTxt(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[¿?¡!.,;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function moneyCop(val) {
  return "$ " + Math.round(Number(val || 0)).toLocaleString("es-CO");
}

function fmtHora12(hhmm) {
  if (!hhmm || !hhmm.includes(":")) return hhmm || "";
  const [h, m] = hhmm.split(":");
  const hi = Number(h);
  const suf = hi >= 12 ? "pm" : "am";
  const h12 = hi % 12 || 12;
  return `${h12}:${m}${suf}`;
}

function procesarEncuestaDirecto(remitente, texto, jid = "") {
  const dig = String(remitente || "").replace(/\D/g, "");
  const num = dig ? (dig.startsWith("57") && dig.length >= 12 ? dig.slice(0, 12) : `57${dig.slice(-10)}`) : "";
  const db = leerEstadoJson();
  const surveys = db.whatsapp_surveys || {};
  const surveyKey = (jid && surveys[jid]) ? jid : (num && surveys[num]) ? num : "";
  const enc = surveyKey ? surveys[surveyKey] : null;
  if (!enc) return null;

  const t = String(texto || "").trim();
  const mNum = t.match(/\b([1-5])\b/);
  const cntStars = (t.match(/⭐|★/g) || []).length;
  const estrellas = mNum ? Number(mNum[1]) : cntStars > 0 ? Math.min(5, cntStars) : 0;
  if (estrellas < 1 || estrellas > 5) return null;

  const barra = "⭐".repeat(estrellas) + "☆".repeat(5 - estrellas);

  if (enc.step === "local") {
    enc.estrellasLocal = estrellas;
    enc.step = "especialista";
    surveys[surveyKey] = enc;
    guardarEstadoJson(db);
    return {
      survey: true,
      reply:
        `¡Gracias! Calificaste a *${enc.negocio}* con *${estrellas}/5* (${barra}).\n\n` +
        `2️⃣ *Ahora:* ¿Cómo calificas la atención de tu especialista *${enc.especialista}*?\n` +
        "Responde con el número de estrellas (del *1 al 5*):\n" +
        "*5* ⭐⭐⭐⭐⭐ Excelente\n" +
        "*4* ⭐⭐⭐⭐☆ Muy bueno\n" +
        "*3* ⭐⭐⭐☆☆ Bueno\n" +
        "*2* ⭐⭐☆☆☆ Regular\n" +
        "*1* ⭐☆☆☆☆ Por mejorar",
    };
  }

  const estLocal = Number(enc.estrellasLocal || 5);
  const estEsp = estrellas;
  const barraLocal = "⭐".repeat(estLocal) + "☆".repeat(5 - estLocal);
  const hoyIso = new Date().toISOString().slice(0, 10);
  const cid = enc.citaId || String(Date.now());

  const resenaServicio = {
    id: `res-srv-${cid}`,
    tipo: "servicio",
    cliente: "Anónimo",
    objetivo: enc.servicio || "Servicio",
    trabajador: enc.especialista || "",
    estrellas: estLocal,
    comentario: `Calificación por WhatsApp para ${enc.negocio}`,
    fecha: hoyIso,
  };
  const resenaTrabajador = {
    id: `res-trb-${cid}`,
    tipo: "trabajador",
    cliente: "Anónimo",
    objetivo: enc.especialista || "Especialista",
    trabajador: enc.especialista || "Especialista",
    estrellas: estEsp,
    comentario: `Atención en ${enc.servicio}`,
    fecha: hoyIso,
  };

  const negTel = enc.negocioTel || "";
  const target = (db.by_phone || {})[negTel] || db.latest;
  if (target && target.store) {
    target.store.resenas = target.store.resenas || [];
    target.store.resenas.unshift(resenaTrabajador);
    target.store.resenas.unshift(resenaServicio);
    // Actualizar promedio de calificación en el especialista atendido
    if (Array.isArray(target.store.especialistas)) {
      const espNomNorm = normalizarTxt(enc.especialista);
      const espObj = target.store.especialistas.find(e => normalizarTxt(e.nombre) === espNomNorm);
      if (espObj) {
        const resEsp = target.store.resenas.filter(
          r => r.tipo === "trabajador" && normalizarTxt(r.trabajador || r.objetivo) === espNomNorm
        );
        if (resEsp.length) {
          espObj.calificacion = Number((resEsp.reduce((s, r) => s + Number(r.estrellas || 5), 0) / resEsp.length).toFixed(1));
        }
      }
    }
    target.store.publicQueue = target.store.publicQueue || [];
    target.store.publicQueue.push({ resenas: [resenaServicio, resenaTrabajador] });
    if (db.latest && db.latest.telefono === target.telefono) {
      db.latest.store = target.store;
    }
  }
  delete surveys[surveyKey];
  db.whatsapp_survey_sent = Array.isArray(db.whatsapp_survey_sent) ? db.whatsapp_survey_sent : [];
  if (enc.citaId && !db.whatsapp_survey_sent.includes(enc.citaId)) db.whatsapp_survey_sent.push(enc.citaId);
  if (enc.fp && !db.whatsapp_survey_sent.includes(enc.fp)) db.whatsapp_survey_sent.push(enc.fp);
  guardarEstadoJson(db);

  const esMalaCalificacion = estLocal <= 3 || estEsp <= 3;
  const replyFinal = esMalaCalificacion
    ? `🙌 *¡Muchas gracias por tu calificación, ${enc.cliente}!*\n\n` +
      "Tu opinión ya quedó registrada y la tendremos muy en cuenta para mejorar cada día y brindarte una mejor experiencia. ¡Te esperamos pronto!"
    : `🙌 *¡Muchas gracias por tu calificación, ${enc.cliente}!*\n\n` +
      "¡Nos alegra mucho que hayas tenido una excelente experiencia! ¡Te esperamos pronto!";

  return {
    survey: true,
    done: true,
    reply: replyFinal,
  };
}

// Flujo conversacional inteligente para agendar/gestionar citas desde el WhatsApp de reservas del local
const bookingFlows = new Map();

const MESES_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
const DIAS_LARGO_ES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const DIAS_CORTO_ES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function ahoraColombia() {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Bogota",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date());
    const get = t => parts.find(p => p.type === t)?.value || "00";
    const h = Number(get("hour")) % 24;
    const m = Number(get("minute"));
    return {
      fechaISO: `${get("year")}-${get("month")}-${get("day")}`,
      horaMin: h * 60 + m,
      hora: h,
      minuto: m,
    };
  } catch (_) {
    const d = new Date();
    return {
      fechaISO: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
      horaMin: d.getHours() * 60 + d.getMinutes(),
      hora: d.getHours(),
      minuto: d.getMinutes(),
    };
  }
}

function hoyLocalISO() {
  return ahoraColombia().fechaISO;
}

function moverDiasISO(iso, delta) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

function fmtFechaBonita(iso) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} de ${MESES_ES[m - 1] || ""}`;
}

function fmtFechaDMY(iso) {
  const [y, m, d] = String(iso || "").split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

function fmtHora12Upper(hhmm) {
  if (!hhmm || !String(hhmm).includes(":")) return String(hhmm || "");
  const [h, m] = String(hhmm).split(":").map(Number);
  const suf = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${h12}:${String(m || 0).padStart(2, "0")} ${suf}`;
}

function sumarMinutosHHMM(hhmm, mins) {
  const [h, m] = String(hhmm || "09:00").split(":").map(Number);
  const tot = Math.min(23 * 60 + 59, h * 60 + m + Number(mins || 30));
  return `${String(Math.floor(tot / 60)).padStart(2, "0")}:${String(tot % 60).padStart(2, "0")}`;
}

function hhmmAMin(hhmm) {
  const [h, m] = String(hhmm || "00:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function parseHora12A24Min(str, fallbackH = 8) {
  if (!str) return fallbackH * 60;
  const m = String(str).trim().match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!m) return fallbackH * 60;
  let h = Number(m[1]);
  const mins = Number(m[2] || 0);
  const per = (m[3] || "").toUpperCase();
  if (per === "PM" && h < 12) h += 12;
  if (per === "AM" && h === 12) h = 0;
  return h * 60 + mins;
}

function turnoAMin(t) {
  if (!t) return 0;
  let h = Number(t.h ?? t.hora ?? 9);
  const m = Number(t.m ?? t.min ?? 0);
  const ap = String(t.p || t.ap || t.ampm || "AM").toUpperCase();
  if (ap === "PM" && h < 12) h += 12;
  if (ap === "AM" && h === 12) h = 0;
  return h * 60 + m;
}

function diaInfoISO(iso) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const idx = dt.getDay();
  return { largo: DIAS_LARGO_ES[idx], corto: DIAS_CORTO_ES[idx], idx };
}

function parsearHoraUsuario(txt) {
  const q = normalizarTxt(txt);
  const m = q.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
  if (!m) return null;
  let h = Number(m[1]);
  const mins = Number(m[2] || 0);
  const suf = m[3] || "";
  if (h > 23 || mins > 59) return null;
  if (suf === "pm" && h < 12) h += 12;
  if (suf === "am" && h === 12) h = 0;
  return `${String(h).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

function parsearFechaUsuario(texto, hoyISO) {
  const q = normalizarTxt(texto);
  if (/\bpasado manana\b/.test(q)) return moverDiasISO(hoyISO, 2);
  if (/\bmanana\b/.test(q)) return moverDiasISO(hoyISO, 1);
  if (/\bhoy\b/.test(q)) return hoyISO;

  // YYYY-MM-DD
  const mIso = texto.trim().match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (mIso) {
    return `${mIso[1]}-${String(mIso[2]).padStart(2, "0")}-${String(mIso[3]).padStart(2, "0")}`;
  }
  // DD/MM/YYYY o DD-MM-YYYY o DD/MM
  const mDmy = texto.trim().match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
  if (mDmy) {
    const d = Number(mDmy[1]);
    const mo = Number(mDmy[2]);
    let y = mDmy[3] ? Number(mDmy[3]) : Number(hoyISO.slice(0, 4));
    if (y < 100) y += 2000;
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) {
      return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  // "22 de noviembre"
  const mMes = q.match(/\b(\d{1,2})\s*(?:de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/);
  if (mMes) {
    const d = Number(mMes[1]);
    const mo = MESES_ES.indexOf(mMes[2]) + 1;
    const y = Number(hoyISO.slice(0, 4));
    if (d >= 1 && d <= 31 && mo >= 1) {
      return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  // Días de la semana ("lunes", "martes", ...)
  const diasSem = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
  for (let i = 0; i < diasSem.length; i++) {
    if (new RegExp(`\\b${diasSem[i]}\\b`).test(q)) {
      const hoyIdx = diaInfoISO(hoyISO).idx;
      let diff = (i - hoyIdx + 7) % 7;
      if (diff === 0 && /\bproximo\b/.test(q)) diff = 7;
      return moverDiasISO(hoyISO, diff);
    }
  }
  return null;
}

function hayChoqueCitaWhatsapp(citas, fecha, especialista, horaIni, horaFin) {
  const ini = hhmmAMin(horaIni);
  const fin = Math.max(ini + 15, hhmmAMin(horaFin));
  const normEsp = normalizarTxt(especialista);
  return (citas || []).some(c => {
    if (!c || c.estado === "cancelada" || c.fecha !== fecha) return false;
    const cEsp = normalizarTxt(c.especialista);
    if (normEsp && cEsp && cEsp !== normEsp) return false;
    const cIni = hhmmAMin(c.hora);
    const cFin = Math.max(cIni + 15, hhmmAMin(c.horaFin || sumarMinutosHHMM(c.hora, 45)));
    return ini < cFin && fin > cIni;
  });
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

function coincideReglaFechaHorario(item, iso) {
  if (!item) return false;
  const diaL = diaInfoISO(iso).largo;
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
}

function calcularHorariosDisponibles(st, fechaISO, espNombre, durSvc, desdeMinFiltro = null) {
  const cfg = st.configuracion || {};
  const infoDia = diaInfoISO(fechaISO);
  if ((cfg.diasNoLaborables || []).some(nl => coincideReglaFechaHorario(nl, fechaISO))) {
    return [];
  }
  const excepcionDia = (cfg.excepcionesHorario || []).find(ex => coincideReglaFechaHorario(ex, fechaISO));
  const diasNeg = cfg.diasAtencion || [];
  if (!excepcionDia && diasNeg.length && !diasNeg.includes(infoDia.largo)) {
    return [];
  }
  const turnosNegocioDia = excepcionDia?.turnos || cfg.turnos || null;

  const col = ahoraColombia();
  if (fechaISO < col.fechaISO) return [];

  const dur = Math.max(10, Number(durSvc || 30));
  const iniMin = parseHora12A24Min(cfg.horaAbre, 8);
  const finMin = Math.max(iniMin + 60, parseHora12A24Min(cfg.horaCierra, 20));
  const esHoy = fechaISO === col.fechaISO;

  const especialistas = (st.especialistas || []).filter(e => e && e.activo !== false && e.nombre);
  const esCualquiera = !espNombre || espNombre === "__cualquiera__";
  const espObj = !esCualquiera
    ? especialistas.find(e => normalizarTxt(e.nombre) === normalizarTxt(espNombre))
    : null;

  const citas = [
    ...(st.citas || []),
    ...(st.publicQueue || []).map(it => it?.cita || it),
  ].filter(Boolean);

  const hhmmAMin = h => {
    const [hh, mm] = String(h || "00:00").slice(0, 5).split(":").map(Number);
    return (hh || 0) * 60 + (mm || 0);
  };

  const ocupadasDia = citas
    .filter(c => c.fecha === fechaISO && c.estado !== "cancelada")
    .map(c => {
      const ini = hhmmAMin(c.hora);
      const fin = c.horaFin ? hhmmAMin(c.horaFin) : ini + 45;
      return {
        especialista: normalizarTxt(c.especialista || ""),
        ini,
        fin: Math.max(ini + 5, fin),
      };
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

  const calcularSlotsParaEsp = (eObj, nombreE) => {
    const normE = normalizarTxt(nombreE || "");
    const ocupadasE = ocupadasDia
      .filter(o => !normE || !o.especialista || o.especialista === normE)
      .sort((a, b) => a.ini - b.ini);
    const out = [];
    for (const [tIni, tFin] of tramosDia) {
      let m = tIni;
      while (m + dur <= tFin) {
        const choque = ocupadasE.find(o => m < o.fin && (m + dur) > o.ini);
        if (choque) {
          m = Math.max(m + 1, choque.fin);
          continue;
        }
        if (eObj && !trabajadorDisponibleEnHora(eObj, infoDia, m, m + dur)) {
          m += dur;
          continue;
        }
        const pasaAhora = !esHoy || m > col.horaMin;
        const pasaFiltro = desdeMinFiltro === null || m >= desdeMinFiltro;
        if (pasaAhora && pasaFiltro) {
          out.push(m);
        }
        m += dur;
      }
    }
    return out;
  };

  const slotMap = new Map();
  if (!esCualquiera) {
    const nomFinal = espObj?.nombre || espNombre;
    calcularSlotsParaEsp(espObj, nomFinal).forEach(m => {
      if (!slotMap.has(m)) slotMap.set(m, nomFinal);
    });
  } else if (especialistas.length > 0) {
    for (const e of especialistas) {
      calcularSlotsParaEsp(e, e.nombre).forEach(m => {
        if (!slotMap.has(m)) slotMap.set(m, e.nombre);
      });
    }
  } else {
    calcularSlotsParaEsp(null, "").forEach(m => {
      if (!slotMap.has(m)) slotMap.set(m, "Equipo");
    });
  }

  return [...slotMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([m, especialista]) => ({
      hora: `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`,
      especialista,
    }));
}

function buscarSiguienteDiaDisponible(st, desdeISO, espNombre, durSvc) {
  for (let d = 1; d <= 14; d++) {
    const f = moverDiasISO(desdeISO, d);
    const s = calcularHorariosDisponibles(st, f, espNombre, durSvc);
    if (s.length) return { fecha: f, slots: s };
  }
  return null;
}

function construirUrlMaps(usr, neg) {
  const query = [usr?.direccion, usr?.ciudad].filter(Boolean).join(", ") || neg || "Colombia";
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function fmtDiaYFecha(iso) {
  const info = diaInfoISO(iso);
  return `${info.largo}, ${fmtFechaBonita(iso)}`;
}

function construirMensajeHorarios(fl, slots, st) {
  const esCualquiera = fl.especialista === "__cualquiera__";
  const labelDiaFecha = fmtDiaYFecha(fl.fecha);
  const labelProf = esCualquiera ? "Cualquiera disponible" : fl.especialista;

  if (!slots.length) {
    const sig = buscarSiguienteDiaDisponible(st, fl.fecha, fl.especialista, fl.servicioObj?.duracion || 30);
    if (sig) {
      fl.fechaSugerida = sig.fecha;
      return (
        `⚠️ No tenemos cupos disponibles con *${labelProf}* para esa fecha. El próximo turno libre es el *${fmtDiaYFecha(sig.fecha)}*.\n` +
        "¿Deseas consultar los horarios de ese día? Responde *Sí* o escribe *cambiar profesional*."
      );
    }
    return (
      `⚠️ No tenemos cupos disponibles con *${labelProf}* para esa fecha.\n` +
      "Por favor escribe otra fecha o escribe *cambiar profesional*."
    );
  }

  fl.slotsDisponibles = slots;
  fl.fechaSugerida = "";
  const visibles = slots.slice(0, 14);
  const lista = visibles
    .map((s, i) =>
      esCualquiera
        ? `*${i + 1}.* ${fmtHora12Upper(s.hora)} _(${s.especialista})_`
        : `*${i + 1}.* ${fmtHora12Upper(s.hora)}`
    )
    .join("\n");

  return (
    `📅 *Horarios disponibles · ${labelDiaFecha}*\n` +
    `👤 *${labelProf}* | ✂️ _${fl.servicioObj?.nombre}_ (${fl.servicioObj?.duracion || 30} min)\n\n` +
    `${lista}\n\n` +
    "Responde con el *número* o la *hora* que prefieras (ej. *1* o *2:30 PM*).\n" +
    "_(Atajos: *cambiar profesional* · *cambiar fecha*)_"
  );
}

function buscarClienteRegistrado(st, remitenteNum, jid = "") {
  const tel10 = String(remitenteNum || "").replace(/\D/g, "").slice(-10);
  if (tel10.length === 10) {
    const cli = (st.clientes || []).find(c => String(c.telefono || "").replace(/\D/g, "").endsWith(tel10));
    if (cli && String(cli.nombre || "").trim() && String(cli.nombre || "").trim().toLowerCase() !== "cliente") {
      return cli;
    }
  }
  const jidClean = String(jid || "").trim();
  const citasRev = [...(st.citas || [])].reverse();
  const citaMatch = citasRev.find(c => {
    const nom = String(c.cliente || "").trim();
    if (!nom || nom.toLowerCase() === "cliente") return false;
    if (jidClean && String(c.waJid || "").trim() === jidClean) return true;
    if (tel10.length === 10 && String(c.telefono || "").replace(/\D/g, "").endsWith(tel10)) return true;
    return false;
  });
  if (citaMatch) {
    return { nombre: String(citaMatch.cliente).trim(), telefono: citaMatch.telefono || "" };
  }
  return null;
}

function construirPromptFecha(hoyISO) {
  const mananaISO = moverDiasISO(hoyISO, 1);
  return (
    `📅 *¿Qué día deseas tu cita?*\n\n` +
    `*1.* Hoy _(${fmtFechaBonita(hoyISO)})_\n` +
    `*2.* Mañana _(${fmtFechaBonita(mananaISO)})_\n` +
    `*3.* Elegir otra fecha\n\n` +
    "_(Responde con el número o escribe la fecha, ej. *sábado* o *25/11/2026*)_"
  );
}

function construirPromptProfesional(especialistas) {
  const listaEsp = especialistas.map((e, i) => `*${i + 1}.* ${e.nombre}`).join("\n");
  return (
    `👤 *¿Con qué especialista deseas atenderte?*\n\n` +
    `*0.* 🔀 Cualquiera disponible\n` +
    `${listaEsp}\n\n` +
    "_(Responde con el número)_"
  );
}

function construirComprobanteFinal(cita, dur, mapsUrl) {
  return (
    `✅ *${cita.cliente}, ¡tu cita está confirmada!*\n\n` +
    `✂️ *Servicio:* ${cita.servicio} (${moneyCop(cita.precio)} COP · ${dur} min)\n` +
    `💈 *Especialista:* ${cita.especialista}\n` +
    `📅 *Fecha y Hora:* ${fmtDiaYFecha(cita.fecha)} · ${fmtHora12Upper(cita.hora)}\n` +
    `📍 *Ubicación:* ${mapsUrl}\n\n` +
    "⏰ _Te sugerimos llegar *15 minutos antes*. Recibirás un recordatorio automático 20 minutos antes de tu cita._\n\n" +
    "_(Si necesitas modificar o cancelar tu cita, responde *5* o escribe *Menú*)_."
  );
}

function guardarCitaDesdeWhatsapp(negocioTel, remitenteNum, flow, remitenteJid = "") {
  const db = leerEstadoJson();
  const target = (db.by_phone || {})[negocioTel] || db.latest;
  if (!target || !target.store) return null;
  const st = target.store;
  const usr = target.user || {};
  const neg = usr.nombre || "Nuestro Estudio";
  const ubicacion = [usr.direccion, usr.ciudad].filter(Boolean).join(", ") || "En nuestro local";

  const tel10 = String(remitenteNum || "").replace(/\D/g, "").slice(-10);
  const svc = flow.servicioObj || {};
  const precio = Number(svc.precio || 0);
  const dur = Number(svc.duracion || 30);
  const comision = Number(svc.comision ?? 40);
  const horaFin = sumarMinutosHHMM(flow.hora, dur);
  const espElegido = flow.especialistaFinal || (flow.especialista === "__cualquiera__" ? "Equipo" : flow.especialista) || "Equipo";

  // Si es reprogramación, marcar la cita anterior como cancelada
  if (flow.reagendarCitaId && Array.isArray(st.citas)) {
    const prev = st.citas.find(c => c.id === flow.reagendarCitaId);
    if (prev) prev.estado = "cancelada";
  }

  // Doble verificación de disponibilidad justo antes de guardar (incluye citas de web, móvil y WhatsApp)
  const todasCitasCheck = [...(st.citas || []), ...(st.publicQueue || [])];
  if (hayChoqueCitaWhatsapp(todasCitasCheck, flow.fecha, espElegido, flow.hora, horaFin)) {
    return { ocupado: true };
  }

  const id = `wa-${Date.now()}`;
  const codigo = `TX-${id.slice(-5)}`;

  const nuevaCita = {
    id,
    cliente: flow.nombre || "Cliente WhatsApp",
    telefono: tel10 ? `+57 ${tel10}` : "",
    servicio: svc.nombre || "Servicio",
    precio,
    comisionPct: comision,
    cortesia: false,
    especialista: espElegido,
    fecha: flow.fecha,
    hora: flow.hora,
    horaFin,
    estado: "agendada",
    origen: "whatsapp",
    waJid: remitenteJid || "",
  };

  st.citas = st.citas || [];
  st.citas.push(nuevaCita);
  st.clientes = st.clientes || [];
  let nuevoCli = null;
  if (tel10 && !st.clientes.some(c => String(c.telefono || "").replace(/\D/g, "").endsWith(tel10))) {
    nuevoCli = {
      nombre: nuevaCita.cliente,
      telefono: `+57 ${tel10}`,
      correo: "-",
      ultima: flow.fecha,
    };
    st.clientes.push(nuevoCli);
  }
  st.publicQueue = st.publicQueue || [];
  st.publicQueue.push({ cita: nuevaCita, cliente: nuevoCli });

  if (db.latest && db.latest.telefono === target.telefono) {
    db.latest.store = st;
  }

  // Programar recordatorio automático exactamente 20 minutos antes (hora oficial de Colombia UTC-5)
  const citaMs = Date.parse(`${flow.fecha}T${String(flow.hora).slice(0, 5)}:00-05:00`);
  if (!Number.isNaN(citaMs)) {
    const recMs = citaMs - 20 * 60 * 1000;
    const yaPaso = Date.now() > recMs + 90 * 1000;
    const pad = n => String(n).padStart(2, "0");
    const toColombiaIso = ms => {
      const d = new Date(ms - 5 * 60 * 60 * 1000);
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00`;
    };
    db.whatsapp_reminders = db.whatsapp_reminders || [];
    db.whatsapp_reminders.push({
      id: `rem-${id}`,
      citaId: id,
      negocioTel,
      to: tel10 ? `57${tel10}` : "",
      toJid: remitenteJid || (tel10 ? `57${tel10}@s.whatsapp.net` : ""),
      correo: "",
      cliente: nuevaCita.cliente,
      negocio: neg,
      ubicacion,
      cita: nuevaCita,
      send_at: toColombiaIso(recMs),
      cita_at: toColombiaIso(citaMs),
      mensaje:
        `⏰ *Recordatorio de cita · ${neg}*\n` +
        `Hola *${nuevaCita.cliente}*, tu turno de *${nuevaCita.servicio}* con *${nuevaCita.especialista}* ` +
        `comienza en 20 minutos (*${fmtHora12Upper(nuevaCita.hora)}*). Te esperamos. 📍 ${construirUrlMaps(usr, neg)}`,
      enviado: yaPaso,
      correo_enviado_rem: true,
    });
  }

  // Notificar por WhatsApp ÚNICAMENTE al número del especialista con quien hicieron esta reserva
  try {
    const espNorm = normalizarTxt(nuevaCita.especialista);
    if (espNorm && espNorm !== "equipo" && espNorm !== "cualquiera" && espNorm !== "__cualquiera__") {
      const espObj = (st.especialistas || []).find(
        e => e && e.activo !== false && normalizarTxt(e.nombre) === espNorm
      );
      const telEsp10 = String(espObj?.telefono || "").replace(/\D/g, "").slice(-10);
      if (telEsp10.length === 10) {
        db.whatsapp_esp_notif_sent = Array.isArray(db.whatsapp_esp_notif_sent) ? db.whatsapp_esp_notif_sent : [];
        const keyId = `esp-id:${espNorm}:${id}`;
        const fpEsp = `esp:${espNorm}|${nuevaCita.fecha}|${String(nuevaCita.hora || "").slice(0, 5)}|${normalizarTxt(nuevaCita.cliente)}|${normalizarTxt(nuevaCita.servicio)}`;
        if (!db.whatsapp_esp_notif_sent.includes(keyId) && !db.whatsapp_esp_notif_sent.includes(fpEsp)) {
          const espNombreReal = espObj.nombre || nuevaCita.especialista;
          const msgEsp =
            `📅 *Nueva cita agendada contigo en ${neg}*\n\n` +
            `Hola *${espNombreReal}*, tienes una nueva cita asignada:\n` +
            `• *Cliente:* ${nuevaCita.cliente}\n` +
            `• *Servicio:* ${nuevaCita.servicio}\n` +
            `• *Fecha:* ${fmtDiaYFecha(nuevaCita.fecha)}\n` +
            `• *Hora:* ${fmtHora12Upper(nuevaCita.hora)}`;
          db.whatsapp_outbox = Array.isArray(db.whatsapp_outbox) ? db.whatsapp_outbox : [];
          db.whatsapp_outbox.push({
            id: `esp-notif-${id}`,
            negocioTel,
            to: `57${telEsp10}`,
            especialista: espObj.nombre || nuevaCita.especialista,
            mensaje: msgEsp,
          });
          db.whatsapp_esp_notif_sent.push(keyId, fpEsp);
          if (db.whatsapp_esp_notif_sent.length > 2500) {
            db.whatsapp_esp_notif_sent = db.whatsapp_esp_notif_sent.slice(-2500);
          }
        }
      }
    }
  } catch (_) {}

  guardarEstadoJson(db);

  // Persistir inmediatamente en Supabase vía backend local para que ninguna cita de WhatsApp se pierda jamás
  try {
    fetch(`${TURNIX_API_URL}/api/whatsapp/sync-cita`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id_establecimiento: String(usr.id_establecimiento || ""),
        email: String(usr.email || ""),
        cita: { ...nuevaCita, codigoReserva: codigo },
        cliente: nuevoCli,
      }),
    }).catch(() => {});
  } catch (_) {}

  return { cita: nuevaCita, codigo, neg, ubicacion, dur };
}

function cancelarCitaDesdeWhatsapp(negocioTel, citaId) {
  const db = leerEstadoJson();
  const target = (db.by_phone || {})[negocioTel] || db.latest;
  if (!target || !target.store) return null;
  const st = target.store;
  const usr = target.user || {};
  const cita = (st.citas || []).find(c => c.id === citaId);
  if (!cita) return null;
  cita.estado = "cancelada";
  if (db.latest && db.latest.telefono === target.telefono) {
    db.latest.store = st;
  }
  guardarEstadoJson(db);

  try {
    fetch(`${TURNIX_API_URL}/api/whatsapp/sync-cita`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id_establecimiento: String(usr.id_establecimiento || ""),
        email: String(usr.email || ""),
        cita,
      }),
    }).catch(() => {});
  } catch (_) {}

  return cita;
}

function extraerIntencionNatural(texto, servicios, especialistas, hoyISO) {
  const q = normalizarTxt(texto);
  const res = { servicioObj: null, especialista: null, fecha: null, desdeMin: null, horaExacta: null };

  // Detectar servicio mencionado
  for (const s of servicios) {
    const ns = normalizarTxt(s.nombre);
    if (ns && (q.includes(ns) || ns.split(" ").filter(w => w.length > 3).some(w => q.includes(w)))) {
      res.servicioObj = s;
      break;
    }
  }
  // Detectar profesional mencionado o "cualquiera"
  if (/\bcualquier(a)?\b/.test(q)) {
    res.especialista = "__cualquiera__";
  } else {
    for (const e of especialistas) {
      const ne = normalizarTxt(e.nombre);
      const primerNombre = ne.split(" ")[0];
      if (ne && (q.includes(ne) || (primerNombre.length >= 3 && new RegExp(`\\b${primerNombre}\\b`).test(q)))) {
        res.especialista = e.nombre;
        break;
      }
    }
  }
  // Detectar fecha
  res.fecha = parsearFechaUsuario(texto, hoyISO);

  // Detectar "después de las X" o "a las X"
  const mDesp = q.match(/despues de las?\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
  if (mDesp) {
    let h = Number(mDesp[1]);
    const mi = Number(mDesp[2] || 0);
    const suf = mDesp[3] || (h >= 1 && h <= 7 ? "pm" : "");
    if (suf === "pm" && h < 12) h += 12;
    if (suf === "am" && h === 12) h = 0;
    res.desdeMin = h * 60 + mi;
  } else {
    const mAlas = q.match(/a las?\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
    if (mAlas) {
      let h = Number(mAlas[1]);
      const mi = Number(mAlas[2] || 0);
      const suf = mAlas[3] || (h >= 1 && h <= 7 ? "pm" : "");
      if (suf === "pm" && h < 12) h += 12;
      if (suf === "am" && h === 12) h = 0;
      res.horaExacta = `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
    }
  }
  return res;
}

function responderClienteLocalDirecto(negocioTel, remitenteNum, texto, remitenteJid = "", yaSaludado = false) {
  const db = leerEstadoJson();
  const estado = (db.by_phone || {})[negocioTel] || db.latest;
  if (!estado || !estado.store) return null;
  const st = estado.store;
  const usr = estado.user || {};
  const cfg = st.configuracion || {};
  const neg = usr.nombre || "Nuestro Estudio";
  const slug = normalizarTxt(neg).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "mi-estudio";
  const publicBase = (process.env.TURNIX_PUBLIC_URL || "https://turnix-studio-production.up.railway.app").replace(/\/+$/, "");
  const linkReservas = `${publicBase}/reservar/${slug}`;
  const ubicacion = [usr.direccion, usr.ciudad].filter(Boolean).join(", ") || "Consulta nuestra ubicación";
  const servicios = (st.servicios || []).filter(s => s && s.activo !== false && s.nombre);
  const especialistas = (st.especialistas || []).filter(e => e && e.activo !== false && e.nombre);
  const dias = (cfg.diasAtencion || ["Lunes a Sábado"]).join(", ");
  const horario = `${cfg.horaAbre || "08:00 AM"} a ${cfg.horaCierra || "08:00 PM"}`;
  const q = normalizarTxt(texto);
  const hoyISO = hoyLocalISO();
  const flowKey = `${negocioTel}:${remitenteNum || remitenteJid || "anon"}`;

  const mapsUrl = construirUrlMaps(usr, neg);

  const cliConocido = buscarClienteRegistrado(st, remitenteNum, remitenteJid);
  const saludoNombre = cliConocido?.nombre ? ` *${cliConocido.nombre}*` : "";
  const menuPrincipal = (omitirSaludo = yaSaludado) =>
    (omitirSaludo
      ? `📋 *Menú principal · ${neg}*\n\n¿En qué más podemos ayudarte? _(Responde con el número)_\n\n`
      : `👋 ¡Hola${saludoNombre}! Bienvenido/a a *${neg}*.\n\n¿En qué podemos ayudarte hoy? _(Responde con el número)_\n\n`) +
    "*1.* 📅 Agendar una cita\n" +
    "*2.* ✨ Ver servicios y precios\n" +
    "*3.* 🕒 Consultar horarios\n" +
    "*4.* 📍 Ver ubicación\n" +
    "*5.* 🔄 Gestionar o cancelar mi cita";

  // Permitir volver al menú principal en cualquier momento (sin repetir el saludo)
  if (/^(menu|inicio|salir|reiniciar)$/.test(q)) {
    bookingFlows.delete(flowKey);
    return menuPrincipal(true);
  }

  // Cancelar flujo en curso
  if (/^(cancelar|anular)$/.test(q) && bookingFlows.has(flowKey)) {
    bookingFlows.delete(flowKey);
    return `Reserva cancelada. Cuando desees volver a agendar en *${neg}*, escríbeme *Menú* o *1*.`;
  }

  // Helper interno: guardar directo y devolver el comprobante oficial
  const guardarYConfirmarDirecto = fl => {
    const resGuardado = guardarCitaDesdeWhatsapp(negocioTel, remitenteNum, fl, remitenteJid);
    if (resGuardado?.ocupado) {
      fl.step = "hora";
      const nuevosSlots = calcularHorariosDisponibles(st, fl.fecha, fl.especialista, fl.servicioObj?.duracion || 30);
      return (
        `⚠️ Justo se acaba de ocupar la hora *${fmtHora12Upper(fl.hora)}* con *${fl.especialistaFinal || fl.especialista}*.\n\n` +
        construirMensajeHorarios(fl, nuevosSlots, st)
      );
    }
    bookingFlows.delete(flowKey);
    if (!resGuardado) return "Ocurrió un inconveniente guardando tu cita. Intenta de nuevo por favor.";
    const { cita, dur } = resGuardado;
    return construirComprobanteFinal(cita, dur, mapsUrl);
  };

  // ===== CONTINUAR FLUJO ACTIVO =====
  if (bookingFlows.has(flowKey)) {
    const fl = bookingFlows.get(flowKey);

    // Atajo global dentro del flujo: cambiar profesional sin reiniciar todo
    if (/\b(cambiar profesional|otro profesional|otro barbero|cambiar barbero)\b/.test(q) && especialistas.length > 0) {
      fl.step = "especialista";
      return construirPromptProfesional(especialistas);
    }

    // Atajo global dentro del flujo: cambiar fecha sin reiniciar todo
    if (/\b(cambiar fecha|otro dia|otra fecha)\b/.test(q) && fl.servicioObj) {
      fl.step = "fecha";
      return construirPromptFecha(hoyISO);
    }

    // Atajo global: cambiar hora
    if (/\b(cambiar hora|otra hora)\b/.test(q) && fl.servicioObj && fl.fecha) {
      fl.step = "hora";
      const slots = calcularHorariosDisponibles(st, fl.fecha, fl.especialista, fl.servicioObj?.duracion || 30);
      return construirMensajeHorarios(fl, slots, st);
    }

    // --- Gestión de citas existentes (cancelar / modificar) ---
    if (fl.step === "gestion_elegir") {
      const idx = Number(q) - 1;
      const citaSel = !Number.isNaN(idx) ? (fl.misCitas || [])[idx] : null;
      if (!citaSel) {
        return "Responde con el *número* de la cita que deseas gestionar (o escribe *Menú*).";
      }
      fl.citaGestion = citaSel;
      fl.step = "gestion_accion";
      return (
        `🔄 *Cita seleccionada:*\n` +
        `${citaSel.servicio} con *${citaSel.especialista}* (${fmtFechaDMY(citaSel.fecha)} · ${fmtHora12Upper(citaSel.hora)})\n\n` +
        "Selecciona una acción:\n\n" +
        "*1.* 📅 Reprogramar fecha u hora\n" +
        "*2.* ❌ Cancelar reserva\n" +
        "*3.* ↩️ Volver al menú principal"
      );
    }

    if (fl.step === "gestion_accion") {
      if (q === "2" || /\bcancelar\b/.test(q)) {
        const canc = cancelarCitaDesdeWhatsapp(negocioTel, fl.citaGestion.id);
        bookingFlows.delete(flowKey);
        if (!canc) return "No pude encontrar esa cita. Escribe *Menú* para continuar.";
        return `❌ Tu reserva de *${canc.servicio}* del *${fmtFechaDMY(canc.fecha)}* a las *${fmtHora12Upper(canc.hora)}* ha sido cancelada.\n\nResponde *1* si deseas agendar una nueva cita o *Menú* para volver.`;
      }
      if (q === "1" || /\b(cambiar|modificar|reagendar|reprogramar)\b/.test(q)) {
        const svcMatch = servicios.find(s => normalizarTxt(s.nombre) === normalizarTxt(fl.citaGestion.servicio)) || {
          nombre: fl.citaGestion.servicio,
          precio: fl.citaGestion.precio || 0,
          duracion: 30,
          comision: fl.citaGestion.comisionPct || 40,
        };
        fl.servicioObj = svcMatch;
        fl.especialista = fl.citaGestion.especialista || "__cualquiera__";
        fl.nombre = fl.citaGestion.cliente;
        fl.reagendarCitaId = fl.citaGestion.id;
        fl.step = "fecha";
        return `🔄 Reprogramando *${svcMatch.nombre}* con *${fl.especialista}*.\n\n${construirPromptFecha(hoyISO)}`;
      }
      bookingFlows.delete(flowKey);
      return menuPrincipal();
    }

    // --- Paso 1: Servicio ---
    if (fl.step === "servicio") {
      const idx = Number(q) - 1;
      const elegido = (!Number.isNaN(idx) && servicios[idx]) || servicios.find(s => normalizarTxt(s.nombre).includes(q));
      if (!elegido) {
        return "Por favor responde con el *número* del servicio de la lista o escribe *Menú* para volver.";
      }
      fl.servicioObj = elegido;
      if (especialistas.length > 1) {
        fl.step = "especialista";
        return construirPromptProfesional(especialistas);
      }
      fl.especialista = especialistas[0]?.nombre || "Equipo";
      fl.step = "fecha";
      return construirPromptFecha(hoyISO);
    }

    // --- Paso 2: Profesional ---
    if (fl.step === "especialista") {
      if (q === "0" || /\b(cualquier(a)?|primero|disponible|todos)\b/.test(q)) {
        fl.especialista = "__cualquiera__";
      } else {
        const idx = Number(q) - 1;
        const esp = (!Number.isNaN(idx) && especialistas[idx]) || especialistas.find(e => normalizarTxt(e.nombre).includes(q));
        if (!esp) {
          return "Por favor responde con el *número* del especialista (o *0* para el primero disponible).";
        }
        fl.especialista = esp.nombre;
      }
      if (fl.fecha) {
        fl.step = "hora";
        const slots = calcularHorariosDisponibles(st, fl.fecha, fl.especialista, fl.servicioObj?.duracion || 30, fl.desdeMin ?? null);
        return construirMensajeHorarios(fl, slots, st);
      }
      fl.step = "fecha";
      return construirPromptFecha(hoyISO);
    }

    // --- Paso 3: Fecha ---
    if (fl.step === "fecha") {
      let fechaSel = null;
      if (q === "1") fechaSel = hoyISO;
      else if (q === "2") fechaSel = moverDiasISO(hoyISO, 1);
      else if (q === "3") {
        fl.step = "fecha_custom";
        return `📅 Escribe la fecha que deseas en formato *DD/MM/YYYY* (ej. *${fmtFechaDMY(moverDiasISO(hoyISO, 2))}*) o el día (ej. *sábado*).`;
      } else {
        fechaSel = parsearFechaUsuario(texto, hoyISO);
      }

      if (!fechaSel) {
        return `No entendí la fecha.\n\n${construirPromptFecha(hoyISO)}`;
      }
      if (fechaSel < hoyISO) {
        return `⚠️ No puedes agendar en una fecha pasada (*${fmtFechaDMY(fechaSel)}*).\n\n${construirPromptFecha(hoyISO)}`;
      }
      fl.fecha = fechaSel;
      fl.step = "hora";
      const slots = calcularHorariosDisponibles(st, fl.fecha, fl.especialista, fl.servicioObj?.duracion || 30, fl.desdeMin ?? null);
      return construirMensajeHorarios(fl, slots, st);
    }

    if (fl.step === "fecha_custom") {
      const fechaSel = parsearFechaUsuario(texto, hoyISO);
      if (!fechaSel) {
        return `No entendí esa fecha. Escribe algo como *25/11/2026*, *mañana* o *sábado*.`;
      }
      if (fechaSel < hoyISO) {
        return `⚠️ Esa fecha ya pasó. Por favor escribe una fecha desde hoy (*${fmtFechaDMY(hoyISO)}*) en adelante.`;
      }
      fl.fecha = fechaSel;
      fl.step = "hora";
      const slots = calcularHorariosDisponibles(st, fl.fecha, fl.especialista, fl.servicioObj?.duracion || 30, fl.desdeMin ?? null);
      return construirMensajeHorarios(fl, slots, st);
    }

    // --- Paso 4: Selección de hora realmente disponible ---
    if (fl.step === "hora") {
      if (fl.fechaSugerida && /^(si|sii|claro|dale|ok|vale)$/.test(q)) {
        fl.fecha = fl.fechaSugerida;
        fl.fechaSugerida = "";
        const slots = calcularHorariosDisponibles(st, fl.fecha, fl.especialista, fl.servicioObj?.duracion || 30);
        return construirMensajeHorarios(fl, slots, st);
      }

      const posibleFecha = parsearFechaUsuario(texto, hoyISO);
      if (posibleFecha && !/^\d{1,2}$/.test(q)) {
        if (posibleFecha < hoyISO) {
          return "⚠️ Esa fecha ya pasó. Elige una fecha de hoy en adelante.";
        }
        fl.fecha = posibleFecha;
        const slots = calcularHorariosDisponibles(st, fl.fecha, fl.especialista, fl.servicioObj?.duracion || 30);
        return construirMensajeHorarios(fl, slots, st);
      }

      const slots = fl.slotsDisponibles || calcularHorariosDisponibles(st, fl.fecha, fl.especialista, fl.servicioObj?.duracion || 30);
      let elegido = null;
      if (/^\d{1,2}$/.test(q)) {
        const idx = Number(q) - 1;
        if (idx >= 0 && idx < slots.length) elegido = slots[idx];
      }
      if (!elegido) {
        const hParsed = parsearHoraUsuario(texto);
        if (hParsed) {
          elegido = slots.find(s => s.hora === hParsed) || null;
          if (!elegido) {
            const col = ahoraColombia();
            if (fl.fecha === col.fechaISO && hhmmAMin(hParsed) <= col.horaMin) {
              return `⚠️ La hora *${fmtHora12Upper(hParsed)}* ya pasó. Elige una hora disponible:\n\n${construirMensajeHorarios(fl, slots, st)}`;
            }
            return `⚠️ La hora *${fmtHora12Upper(hParsed)}* no está disponible.\n\n${construirMensajeHorarios(fl, slots, st)}`;
          }
        }
      }
      if (!elegido) {
        return `Por favor elige un *número* o una *hora* de la lista disponible (ej. *1* o *${slots[0] ? fmtHora12Upper(slots[0].hora) : "2:30 PM"}*).`;
      }

      fl.hora = elegido.hora;
      fl.especialistaFinal = elegido.especialista;

      // Si viene de reprogramación y ya tiene nombre, guardar inmediatamente
      if (fl.nombre) {
        return guardarYConfirmarDirecto(fl);
      }

      // Paso 5: Identificación automática del cliente (si ya conocemos su número/JID, confirma directo sin pedir el nombre)
      const cliReg = buscarClienteRegistrado(st, remitenteNum, remitenteJid);
      if (cliReg?.nombre) {
        fl.nombre = cliReg.nombre;
        return guardarYConfirmarDirecto(fl);
      }

      fl.step = "nombre";
      return (
        `✍️ ¡Excelente! Has seleccionado las *${fmtHora12Upper(fl.hora)}*.\n` +
        "Para confirmar tu cita, por favor escribe tu *nombre y apellido*."
      );
    }

    // --- Paso 5 -> 6: Guardado inmediato y envío del comprobante oficial (sin paso de resumen previo) ---
    if (fl.step === "nombre") {
      if (fl.nombreRegistrado && /^(si|sii|claro|ok|vale|ese|si gracias)$/.test(q)) {
        fl.nombre = fl.nombreRegistrado;
      } else {
        const nom = texto.trim();
        if (nom.length < 2) return "Para confirmar tu cita, por favor escribe tu *nombre y apellido*.";
        fl.nombre = nom;
      }
      return guardarYConfirmarDirecto(fl);
    }
  }

  // ===== OPCIÓN 5: GESTIONAR O CANCELAR CITA =====
  if (q === "5" || /\b(cancelar mi cita|modificar|reagendar|reprogramar|cambiar mi cita|mis citas|gestionar)\b/.test(q)) {
    const tel10 = String(remitenteNum || "").replace(/\D/g, "").slice(-10);
    const misCitas = (st.citas || []).filter(c => {
      if (!c || c.estado === "cancelada" || c.estado === "pagada" || c.estado === "completada") return false;
      if (c.fecha < hoyISO) return false;
      const cTel = String(c.telefono || "").replace(/\D/g, "");
      return (tel10 && cTel.endsWith(tel10)) || (remitenteJid && c.waJid === remitenteJid);
    });
    if (!misCitas.length) {
      return `No encontré citas programadas asociadas a tu WhatsApp en *${neg}*.\n\nResponde *1* para agendar una cita o *Menú* para volver.`;
    }
    if (misCitas.length === 1) {
      const c = misCitas[0];
      bookingFlows.set(flowKey, { step: "gestion_accion", misCitas, citaGestion: c });
      return (
        `🔄 *Tus citas programadas:*\n` +
        `*1.* ${c.servicio} con *${c.especialista}* (${fmtFechaDMY(c.fecha)} · ${fmtHora12Upper(c.hora)})\n\n` +
        "Selecciona una acción:\n\n" +
        "*1.* 📅 Reprogramar fecha u hora\n" +
        "*2.* ❌ Cancelar reserva\n" +
        "*3.* ↩️ Volver al menú principal"
      );
    }
    bookingFlows.set(flowKey, { step: "gestion_elegir", misCitas });
    const lista = misCitas
      .map((c, i) => `*${i + 1}.* ${c.servicio} con *${c.especialista}* (${fmtFechaDMY(c.fecha)} · ${fmtHora12Upper(c.hora)})`)
      .join("\n");
    return `🔄 *Tus citas programadas:*\n\n${lista}\n\nResponde con el *número* de la cita que deseas gestionar.`;
  }

  // ===== LENGUAJE NATURAL INTELIGENTE + OPCIÓN 1 =====
  const nlp = extraerIntencionNatural(texto, servicios, especialistas, hoyISO);
  const tieneIntencionReserva =
    q === "1" ||
    /\b(agendar|reservar|cita|turno|apartar|quiero|cortarme|corte|barba|cejas)\b/.test(q) ||
    Boolean(nlp.servicioObj && (nlp.fecha || nlp.especialista || nlp.desdeMin !== null));

  if (tieneIntencionReserva) {
    if (!servicios.length) {
      return `En *${neg}* puedes agendar en línea aquí:\n👉 ${linkReservas}`;
    }

    const fl = {
      step: "servicio",
      servicioObj: nlp.servicioObj,
      especialista: nlp.especialista,
      fecha: nlp.fecha && nlp.fecha >= hoyISO ? nlp.fecha : null,
      desdeMin: nlp.desdeMin,
    };

    if (!fl.servicioObj) {
      bookingFlows.set(flowKey, fl);
      const lista = servicios.slice(0, 10).map((s, i) => `*${i + 1}.* _${s.nombre}_ — *${moneyCop(s.precio)}* (${s.duracion || 30} min)`).join("\n");
      return (
        `✂️ *Selecciona el servicio que deseas:*\n\n` +
        `${lista}\n\n` +
        "_(Responde con el número o escribe *Menú* para volver)_"
      );
    }

    if (!fl.especialista) {
      if (especialistas.length > 1) {
        fl.step = "especialista";
        bookingFlows.set(flowKey, fl);
        return construirPromptProfesional(especialistas);
      }
      fl.especialista = especialistas[0]?.nombre || "Equipo";
    }

    if (!fl.fecha) {
      fl.step = "fecha";
      bookingFlows.set(flowKey, fl);
      return construirPromptFecha(hoyISO);
    }

    fl.step = "hora";
    bookingFlows.set(flowKey, fl);
    const slots = calcularHorariosDisponibles(st, fl.fecha, fl.especialista, fl.servicioObj.duracion || 30, fl.desdeMin ?? null);
    if (nlp.horaExacta) {
      const matchHora = slots.find(s => s.hora === nlp.horaExacta);
      if (matchHora) {
        fl.hora = matchHora.hora;
        fl.especialistaFinal = matchHora.especialista;
        const cliReg = buscarClienteRegistrado(st, remitenteNum, remitenteJid);
        if (cliReg?.nombre) {
          fl.nombre = cliReg.nombre;
          return guardarYConfirmarDirecto(fl);
        }
        fl.step = "nombre";
        return (
          `✍️ ¡Excelente! Has seleccionado las *${fmtHora12Upper(fl.hora)}*.\n` +
          "Para confirmar tu cita, por favor escribe tu *nombre y apellido*."
        );
      }
    }
    return construirMensajeHorarios(fl, slots, st);
  }

  // ===== OPCIÓN 2: SERVICIOS Y PRECIOS =====
  if (/\b(servicio|servicios|precio|precios|catalogo|cuanto cuesta|cuanto vale|tarifa)\b/.test(q) || q === "2") {
    if (!servicios.length) {
      return `En *${neg}* estamos actualizando nuestro catálogo. Responde *Menú* para regresar.`;
    }
    const lista = servicios.slice(0, 12).map(s => `• *${s.nombre}:* ${moneyCop(s.precio)} COP _(${s.duracion || 30} min)_`).join("\n");
    return (
      `✨ *Catálogo de servicios · ${neg}*\n\n` +
      `${lista}\n\n` +
      "Responde *1* para agendar ahora o *Menú* para regresar."
    );
  }

  // ===== OPCIÓN 3 (HORARIOS) Y OPCIÓN 4 (UBICACIÓN) =====
  if (
    q === "3" ||
    q === "4" ||
    /\b(horario|horarios|hora|abren|cierran|abierto|dias|atencion|direccion|ubicacion|donde quedan|donde estan|llegar|local|mapa)\b/.test(q)
  ) {
    return (
      `📍 *Información de contacto · ${neg}*\n\n` +
      `*Dirección:* ${ubicacion}\n` +
      `*Mapa:* ${mapsUrl}\n` +
      `*Horario de atención:* ${dias} de ${horario}\n\n` +
      "Responde *1* para reservar un turno o *Menú* para regresar."
    );
  }

  // Saludos -> Menú Principal
  if (/^(hola|buenos|buenas|hey|buen dia|saludos|que tal|info|informacion|opciones)\b/.test(q)) {
    return menuPrincipal();
  }

  // Devolver null para que Gemini IA responda preguntas libres con los datos reales del negocio
  return null;
}

async function iniciarSesionWhatsApp(sessionKey, authDir, esSesionNegocio = false) {
  if (startingSessions.has(sessionKey) || activeSockets.has(sessionKey)) return;
  if (reconnectTimers.has(sessionKey)) {
    clearTimeout(reconnectTimers.get(sessionKey));
    reconnectTimers.delete(sessionKey);
  }
  startingSessions.add(sessionKey);

  try {
    fs.mkdirSync(authDir, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(authDir);
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
      version,
      auth: state,
      logger: pino({ level: "silent" }),
      printQRInTerminal: false,
    });

    const botSentIds = new Set();
    const conversacionesActivas = new Map();
    const followUpTimers = new Map();

    const instanceInfo = {
      sessionKey,
      esSesionNegocio,
      authDir,
      sock,
      connected: false,
      lastQr: "",
      botSentIds,
      cerrar: async (borrarCreds = false) => {
        try {
          sock.ev.removeAllListeners("connection.update");
          sock.end(undefined);
        } catch (_) {}
        activeSockets.delete(sessionKey);
        if (borrarCreds && fs.existsSync(authDir)) {
          try {
            fs.rmSync(authDir, { recursive: true, force: true });
          } catch (_) {}
        }
      },
    };
    activeSockets.set(sessionKey, instanceInfo);

    function cancelarFollowUp(jid) {
      if (followUpTimers.has(jid)) {
        clearTimeout(followUpTimers.get(jid));
        followUpTimers.delete(jid);
      }
    }

    function programarFollowUpDuda(jid) {
      cancelarFollowUp(jid);
      const t = setTimeout(async () => {
        followUpTimers.delete(jid);
        try {
          const msgDuda = "¿Resolví tu duda? Responde *Sí* o *No*.";
          const sent = await sock.sendMessage(jid, { text: msgDuda });
          if (sent?.key?.id) {
            botSentIds.add(sent.key.id);
            setTimeout(() => botSentIds.delete(sent.key.id), 30000);
          }
        } catch (_) {}
      }, TIMEOUT_RESOLVI_DUDA_MS);
      followUpTimers.set(jid, t);
    }

    function cancelarCierreInactividad(jid) {
      if (conversacionesActivas.has(jid)) {
        clearTimeout(conversacionesActivas.get(jid));
        conversacionesActivas.delete(jid);
      }
    }

    function programarCierreInactividad(jid) {
      cancelarCierreInactividad(jid);
      const timer = setTimeout(async () => {
        conversacionesActivas.delete(jid);
        cancelarFollowUp(jid);
        try {
          const cierreMsg = mensajeDespedidaPorHora();
          const sent = await sock.sendMessage(jid, { text: cierreMsg });
          if (sent?.key?.id) {
            botSentIds.add(sent.key.id);
            setTimeout(() => botSentIds.delete(sent.key.id), 30000);
          }
        } catch (_) {}
      }, TIMEOUT_CIERRE_MS);
      conversacionesActivas.set(jid, timer);
    }

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
      if (qr) {
        try {
          const qrDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
          instanceInfo.lastQr = qrDataUrl;
          if (esSesionNegocio) {
            reportarEstadoSesion(sessionKey, "qr", qrDataUrl);
          } else {
            reportarEstadoSesion("default", "qr", qrDataUrl);
            await QRCode.toFile(QR_PNG_PATH, qr, { width: 360, margin: 2 });
          }
        } catch (_) {}
        console.log(`=== [${sessionKey}] Código QR generado y enviado al panel de Turnix ===`);
        qrcode.generate(qr, { small: true });
      }

      if (connection === "open") {
        instanceInfo.connected = true;
        instanceInfo.lastQr = "";
        const miNumero = String(sock.user?.id || "").split(":")[0].split("@")[0].replace(/\D/g, "");
        instanceInfo.connected = true;
        instanceInfo.connectedAtSec = Math.floor(Date.now() / 1000);
        instanceInfo.miNumero = miNumero;
        console.log(`[${sessionKey}] Bot de WhatsApp conectado en el número +${miNumero || sessionKey}`);
        if (esSesionNegocio) {
          reportarEstadoSesion(sessionKey, "connected", "", miNumero);
        } else {
          reportarEstadoSesion("default", "connected", "", miNumero);
        }
        if (miNumero && !activeSockets.has(miNumero)) {
          activeSockets.set(miNumero, instanceInfo);
          reportarEstadoSesion(miNumero, "connected", "", miNumero);
        }
      } else if (connection === "close") {
        instanceInfo.connected = false;
        const code = lastDisconnect?.error?.output?.statusCode;
        const loggedOut = code === DisconnectReason.loggedOut;
        console.log(`[${sessionKey}] Conexión cerrada (code=${code}, loggedOut=${loggedOut})`);
        if (loggedOut) {
          await instanceInfo.cerrar(true);
          reportarEstadoSesion(esSesionNegocio ? sessionKey : "default", "disconnected", "");
        } else {
          // Solo eliminar si esta instancia sigue siendo la activa, y reconectar con un único temporizador
          if (activeSockets.get(sessionKey) === instanceInfo) {
            activeSockets.delete(sessionKey);
          }
          if (!reconnectTimers.has(sessionKey)) {
            const rt = setTimeout(() => {
              reconnectTimers.delete(sessionKey);
              iniciarSesionWhatsApp(sessionKey, authDir, esSesionNegocio);
            }, 4000);
            reconnectTimers.set(sessionKey, rt);
          }
        }
      }
    });

    const processedMsgIds = new Set();

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify") return;
      const miNumero = String(sock.user?.id || "").split(":")[0].split("@")[0].replace(/\D/g, "");
      const negocioTel = esSesionNegocio ? sessionKey : miNumero;
      const ahoraSec = Math.floor(Date.now() / 1000);
      const minTsPermitido = Math.max(
        (instanceInfo.connectedAtSec || ahoraSec) - 10,
        ahoraSec - 60
      );

      for (const msg of messages) {
        if (!msg.message) continue;
        const msgId = msg.key?.id;
        if (msgId && (botSentIds.has(msgId) || processedMsgIds.has(msgId))) continue;

        // Ignorar mensajes viejos o sincronizados al reconectarse para NUNCA responder mensajes anteriores tras una desconexión
        const rawTs = Number(msg.messageTimestamp?.low ?? msg.messageTimestamp ?? 0);
        if (rawTs > 0 && rawTs < minTsPermitido) continue;

        if (msgId) {
          processedMsgIds.add(msgId);
          setTimeout(() => processedMsgIds.delete(msgId), 5 * 60 * 1000);
        }

        const jid = msg.key.remoteJid;
        if (!jid || jid.endsWith("@g.us") || jid === "status@broadcast") continue;

        const remitente = await extraerNumeroRemitente(sock, msg);
        const texto = extraerTextoMensaje(msg);

        // Si el agente humano de soporte escribe desde el WhatsApp del sistema, detectar si da la sesión por terminada
        if (!esSesionNegocio && msg.key.fromMe) {
          if (texto && estaEnSoporteHumano(jid) && esMensajeCierreAgente(texto)) {
            finalizarSoporteHumano(jid);
            conversacionesActivas.delete(jid);
            cancelarFollowUp(jid);
            cancelarCierreInactividad(jid);
            console.log(`[Soporte Humano] Sesión dada por terminada por el agente para ${jid}. Bot reactivado.`);
          }
          if (remitente && remitente !== miNumero) continue;
        } else if (msg.key.fromMe && remitente && remitente !== miNumero) {
          continue;
        }

        // Si el cliente envía audio/imagen/video/sticker/documento al Bot de reservas, responder con mensaje de respaldo
        // Ignorar mensajes internos de protocolo de WhatsApp (ej. mensajes temporales, senderKeyDistribution, etc.)
        if (!texto) {
          const mObj = msg.message?.ephemeralMessage?.message || msg.message?.viewOnceMessage?.message || msg.message || {};
          const esMediaUsuario = Boolean(
            mObj.audioMessage ||
            mObj.imageMessage ||
            mObj.videoMessage ||
            mObj.stickerMessage ||
            mObj.documentMessage ||
            mObj.documentWithCaptionMessage ||
            mObj.contactMessage ||
            mObj.locationMessage
          );
          if (esSesionNegocio && !msg.key.fromMe && esMediaUsuario) {
            const msgFallback =
              "🤔 No logré procesar ese mensaje _(actualmente solo puedo leer texto)_.\n" +
              "Por favor, selecciona una de las opciones disponibles o escribe *Menú* para volver al inicio.";
            const sentFb = await sock.sendMessage(jid, { text: msgFallback });
            if (sentFb?.key?.id) {
              botSentIds.add(sentFb.key.id);
              setTimeout(() => botSentIds.delete(sentFb.key.id), 30000);
            }
          }
          continue;
        }

        // 1. Verificar primero si el remitente está respondiendo una encuesta de calificación (1-5 estrellas)
        const respEnc = procesarEncuestaDirecto(remitente, texto, jid);
        if (respEnc?.reply) {
          const sent = await sock.sendMessage(jid, { text: respEnc.reply });
          if (sent?.key?.id) {
            botSentIds.add(sent.key.id);
            setTimeout(() => botSentIds.delete(sent.key.id), 30000);
          }
          cancelarFollowUp(jid);
          if (respEnc.done) {
            // Conversación terminada tras agradecer la calificación: cancelar todos los timers y flujos pendientes
            cancelarCierreInactividad(jid);
            bookingFlows.delete(`${negocioTel}:${remitente || jid}`);
          }
          continue;
        }

        // 2. Si es el WhatsApp propio del local (Bot de Reservas): atiende flujos de reserva + respaldo inteligente con Gemini IA
        if (esSesionNegocio) {
          const yaSaludadoNeg = conversacionesActivas.has(jid);
          let replyCli = responderClienteLocalDirecto(negocioTel, remitente, texto, jid, yaSaludadoNeg);
          if (!replyCli) {
            try {
              const resCli = await fetch(`${TURNIX_API_URL}/api/whatsapp/ask`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  from: remitente,
                  telefono: remitente,
                  negocioTel,
                  modoCliente: true,
                  yaSaludado: yaSaludadoNeg,
                  mensaje: texto,
                }),
              });
              const dataCli = await resCli.json();
              replyCli = dataCli?.reply || null;
            } catch (errCli) {
              console.error("[Bot Negocio] Error /api/whatsapp/ask:", errCli?.message || errCli);
            }
          }
          if (!replyCli) {
            replyCli = "Por favor, selecciona una de las opciones disponibles o escribe *Menú* para ver todas las opciones.";
          }
          if (replyCli) {
            const sent = await sock.sendMessage(jid, { text: replyCli });
            if (sent?.key?.id) {
              botSentIds.add(sent.key.id);
              setTimeout(() => botSentIds.delete(sent.key.id), 30000);
            }
            // Registrar conversación activa por 15 min para no repetir el saludo en mensajes siguientes
            if (conversacionesActivas.has(jid)) clearTimeout(conversacionesActivas.get(jid));
            conversacionesActivas.set(jid, setTimeout(() => conversacionesActivas.delete(jid), TIMEOUT_CIERRE_MS));
            cancelarFollowUp(jid);
          }
          continue;
        }

        // 3. Si es el Bot del sistema Turnix (+57 3015454159):
        // Si este chat fue transferido a un agente humano de soporte técnico, el bot NO responde nada
        // hasta que el agente dé la sesión por terminada.
        if (estaEnSoporteHumano(jid)) {
          cancelarFollowUp(jid);
          cancelarCierreInactividad(jid);
          continue;
        }

        try {
          const yaSaludadoSys = conversacionesActivas.has(jid);
          const res = await fetch(`${TURNIX_API_URL}/api/whatsapp/ask`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              from: remitente,
              telefono: remitente,
              chatId: jid,
              negocioTel: "",
              modoCliente: false,
              yaSaludado: yaSaludadoSys,
              mensaje: texto,
            }),
          });
          const data = await res.json();
          if (data?.reply) {
            const sent = await sock.sendMessage(jid, { text: data.reply });
            if (sent?.key?.id) {
              botSentIds.add(sent.key.id);
              setTimeout(() => botSentIds.delete(sent.key.id), 30000);
            }
            const limpio = texto.trim().toLowerCase();
            const replyLow = String(data.reply || "").toLowerCase();
            const esTransferenciaHumano = esRespuestaTransferenciaHumano(data.reply);
            if (esTransferenciaHumano) {
              activarSoporteHumano(jid);
              console.log(`[Soporte Humano] Bot pausado para ${jid} hasta que el agente dé la sesión por terminada.`);
            }
            const esCierreConversacion =
              esTransferenciaHumano ||
              replyLow.includes("haber resuelto tu duda") ||
              replyLow.includes("escríbeme con toda confianza") ||
              replyLow.includes("escribeme con toda confianza") ||
              /^(?:si+|sí+|claro|sip|yes|resuelto|ya quedo|ya quedó|ya|gracias|muchas gracias|excelente|perfecto|listo|no+|todavia no|todavía no|aun no|aún no)$/i.test(limpio);

            if (esCierreConversacion) {
              // Dar por terminada la conversación: cancelar todos los timers y no enviar nada más hasta que vuelvan a escribir
              cancelarFollowUp(jid);
              cancelarCierreInactividad(jid);
            } else {
              programarCierreInactividad(jid);
              const esMenuOSiNo =
                Boolean(data?.survey) ||
                /^(?:hola|soporte|ayuda|menu|buenos|buenas|no|noo|agente|asesor)\b/i.test(limpio);
              if (esMenuOSiNo) {
                cancelarFollowUp(jid);
              } else {
                programarFollowUpDuda(jid);
              }
            }
          }
        } catch (errSys) {
          console.error("[Bot Sistema] Error /api/whatsapp/ask:", errSys?.message || errSys);
        }
      }
    });
  } finally {
    startingSessions.delete(sessionKey);
  }
}

const soporteHumanoChats = new Set();
let _soporteHumanoCargado = false;

function _cargarSoporteHumanoSiFalta() {
  if (_soporteHumanoCargado) return;
  _soporteHumanoCargado = true;
  try {
    const db = leerEstadoJson();
    const map = db.soporte_humano_chats || {};
    Object.keys(map).forEach(k => {
      if (map[k]) soporteHumanoChats.add(k);
    });
  } catch (_) {}
}

function estaEnSoporteHumano(jid) {
  if (!jid) return false;
  _cargarSoporteHumanoSiFalta();
  return soporteHumanoChats.has(jid);
}

function activarSoporteHumano(jid) {
  if (!jid) return;
  _cargarSoporteHumanoSiFalta();
  soporteHumanoChats.add(jid);
  try {
    const db = leerEstadoJson();
    db.soporte_humano_chats = db.soporte_humano_chats || {};
    db.soporte_humano_chats[jid] = new Date().toISOString();
    guardarEstadoJson(db);
  } catch (_) {}
}

function finalizarSoporteHumano(jid) {
  if (!jid) return;
  _cargarSoporteHumanoSiFalta();
  soporteHumanoChats.delete(jid);
  try {
    const db = leerEstadoJson();
    if (db.soporte_humano_chats && db.soporte_humano_chats[jid]) {
      delete db.soporte_humano_chats[jid];
      guardarEstadoJson(db);
    }
  } catch (_) {}
}

function esRespuestaTransferenciaHumano(replyText) {
  const low = String(replyText || "").toLowerCase();
  return (
    low.includes("contacto con un agente de soporte") ||
    low.includes("agente de soporte técnico") ||
    low.includes("agente de soporte tecnico") ||
    low.includes("asesor humano de turnix") ||
    low.includes("se pondrá en contacto contigo") ||
    low.includes("se pondra en contacto contigo") ||
    low.includes("enseguida te atendemos") ||
    low.includes("transferirte con un agente") ||
    low.includes("conectaré con un agente") ||
    low.includes("conectare con un agente")
  );
}

function esMensajeCierreAgente(texto) {
  const t = String(texto || "").trim();
  if (!t) return false;
  return /(?:^\/(?:fin|cerrar|terminar|bot)\b|^#(?:fin|cerrar)\b|\b(?:sesi[oó]n\s+(?:terminada|finalizada|cerrada)|dar\s+por\s+terminada|damos\s+por\s+terminada|doy\s+por\s+terminada|fin\s+(?:de\s+)?(?:la\s+)?(?:sesi[oó]n|soporte)|cerrar\s+(?:la\s+)?(?:sesi[oó]n|soporte|caso|ticket)|caso\s+cerrado|ticket\s+cerrado|soporte\s+(?:terminado|finalizado|cerrado)|atenci[oó]n\s+(?:terminada|finalizada))\b)/i.test(t);
}

function elegirSocketParaEnvio(negocioTel) {
  const clean = String(negocioTel || "").replace(/\D/g, "");
  // Si el mensaje pertenece a un negocio específico, SOLO enviar si ESE negocio tiene su WhatsApp vinculado y conectado.
  // NUNCA usar el WhatsApp de otro negocio ni el Bot del sistema cuando el local no está vinculado.
  if (clean) {
    const inst = activeSockets.get(clean);
    return inst?.connected ? inst : null;
  }
  const def = activeSockets.get("default");
  return def?.connected ? def : null;
}

async function procesarOutboxYRecordatorios() {
  const db = leerEstadoJson();
  let changed = false;

  const outboxOriginal = Array.isArray(db.whatsapp_outbox) ? db.whatsapp_outbox : [];
  const itemsAEnviar = [];

  if (outboxOriginal.length) {
    for (const it of outboxOriginal) {
      const inst = elegirSocketParaEnvio(it?.negocioTel);
      if (inst?.sock) {
        itemsAEnviar.push({ ...it, _inst: inst });
      }
      // Si el negocio NO está vinculado, descartar el mensaje para que no se acumule ni se envíe después
    }
    db.whatsapp_outbox = [];
    changed = true;
  }

  // Revisar recordatorios programados exactamente 20 minutos antes de la cita (siempre en hora Colombia UTC-5)
  const reminders = Array.isArray(db.whatsapp_reminders) ? db.whatsapp_reminders : [];
  const ahoraMs = Date.now();
  const parseColombiaMs = isoStr => {
    const clean = String(isoStr || "").trim().slice(0, 19);
    if (!clean) return NaN;
    return Date.parse(`${clean}-05:00`);
  };
  for (const rem of reminders) {
    if (rem.enviado) continue;
    const sendMs = parseColombiaMs(rem.send_at);
    if (Number.isNaN(sendMs)) {
      rem.enviado = true;
      changed = true;
      continue;
    }
    // Si ya pasó la ventana de 20 minutos antes (por más de 90s), descartar
    if (ahoraMs > sendMs + 90 * 1000) {
      rem.enviado = true;
      changed = true;
      continue;
    }
    // Enviar puntualmente solo cuando llegue el minuto exacto (20 min antes, NUNCA antes)
    if (ahoraMs >= sendMs) {
      const inst = elegirSocketParaEnvio(rem.negocioTel);
      if (!inst?.sock) continue;
      rem.enviado = true;
      changed = true;
      itemsAEnviar.push({
        id: rem.id,
        negocioTel: rem.negocioTel || "",
        to: rem.to || "",
        toJid: rem.toJid || "",
        mensaje: rem.mensaje,
        _inst: inst,
      });
    }
  }

  if (changed) {
    guardarEstadoJson(db);
  }

  for (const it of itemsAEnviar) {
    try {
      const num = String(it?.to || "").replace(/\D/g, "");
      const jidDestino = it?.toJid || (num.length >= 10 ? `${num}@s.whatsapp.net` : "");
      if (!jidDestino || !it?.mensaje) continue;
      const inst = it._inst || elegirSocketParaEnvio(it?.negocioTel);
      if (!inst?.sock) continue;
      const sent = await inst.sock.sendMessage(jidDestino, { text: it.mensaje });
      if (sent?.key?.id) {
        inst.botSentIds.add(sent.key.id);
        setTimeout(() => inst.botSentIds.delete(sent.key.id), 30000);
      }
      console.log(`[Envío WhatsApp (${inst.sessionKey}) -> ${jidDestino}] Enviado con éxito`);
    } catch (e) {
      console.error("Error enviando mensaje de outbox:", e.message);
    }
  }
}

async function sincronizarSesionesNegocios() {
  const db = leerEstadoJson();
  db.whatsapp_bot_sessions = db.whatsapp_bot_sessions || {};

  // Cerrar cualquier socket de negocio que ya no esté autorizado/vinculado en whatsapp_bot_sessions
  for (const [key, inst] of Array.from(activeSockets.entries())) {
    if (!inst?.esSesionNegocio) continue;
    const info = db.whatsapp_bot_sessions[key];
    if (!info || info.estado === "disconnected" || info.estado === "idle") {
      await inst.cerrar(true);
    }
  }

  for (const [tel, info] of Object.entries(db.whatsapp_bot_sessions)) {
    const cleanTel = String(tel || "").replace(/\D/g, "");
    if (!cleanTel) continue;
    const dir = path.join(SESSIONS_ROOT, cleanTel);
    const accion = info?.accion || "";
    const instActual = activeSockets.get(cleanTel);

    if (accion === "desconectar") {
      if (instActual) await instActual.cerrar(true);
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
      reportarEstadoSesion(cleanTel, "disconnected", "");
      continue;
    }

    if (accion === "reiniciar") {
      if (instActual) await instActual.cerrar(true);
      await iniciarSesionWhatsApp(cleanTel, dir, true);
      continue;
    }

    if (accion === "conectar") {
      if (!instActual && !reconnectTimers.has(cleanTel)) {
        await iniciarSesionWhatsApp(cleanTel, dir, true);
      } else if (instActual?.connected) {
        reportarEstadoSesion(cleanTel, "connected", "", instActual.miNumero || cleanTel);
      } else if (instActual?.lastQr) {
        reportarEstadoSesion(cleanTel, "qr", instActual.lastQr);
      }
      continue;
    }

    if (info?.estado === "connected") {
      if (!instActual && !reconnectTimers.has(cleanTel) && fs.existsSync(dir)) {
        await iniciarSesionWhatsApp(cleanTel, dir, true);
      }
    } else if (instActual?.connected) {
      reportarEstadoSesion(cleanTel, "connected", "", instActual.miNumero || cleanTel);
    } else if (instActual?.lastQr && info?.estado !== "qr") {
      reportarEstadoSesion(cleanTel, "qr", instActual.lastQr);
    }
  }
}

async function main() {
  if (fs.existsSync(DEFAULT_AUTH_DIR)) {
    await iniciarSesionWhatsApp("default", DEFAULT_AUTH_DIR, false);
  }
  // Al arrancar, reconectar automáticamente todas las sesiones vinculadas (con creds.json) que no hayan sido desvinculadas
  const dbInit = leerEstadoJson();
  const sessMap = dbInit.whatsapp_bot_sessions || {};
  if (fs.existsSync(SESSIONS_ROOT)) {
    for (const entry of fs.readdirSync(SESSIONS_ROOT, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const cleanTel = entry.name.replace(/\D/g, "");
        const dirSess = path.join(SESSIONS_ROOT, entry.name);
        const tieneCreds = fs.existsSync(path.join(dirSess, "creds.json"));
        if (cleanTel && tieneCreds && sessMap[cleanTel]?.estado !== "disconnected") {
          await iniciarSesionWhatsApp(cleanTel, dirSess, true);
        }
      }
    }
  }

  setInterval(procesarOutboxYRecordatorios, 2000);
  setInterval(sincronizarSesionesNegocios, 2000);
  sincronizarSesionesNegocios();
}

main();
