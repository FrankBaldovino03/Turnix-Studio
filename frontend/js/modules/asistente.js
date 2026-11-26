// ===== Asistente por Voz (STT + TTS del navegador, RF-11 / RF-13) =====
function normalizarTextoVoz(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[¿?¡!.,;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function resolverPeriodoVoz(qNorm) {
  const hoy = hoyISO();
  const [y, m, d] = hoy.split("-").map(Number);
  const dtHoy = new Date(y, m - 1, d);

  if (/\bpasado manana\b/.test(qNorm)) {
    const f = moverFecha(hoy, 2);
    return { tipo: "dia", fecha: f, etiqueta: `pasado mañana (${fmtFechaLegible(f)})` };
  }
  if (/\bmanana\b/.test(qNorm)) {
    const f = moverFecha(hoy, 1);
    return { tipo: "dia", fecha: f, etiqueta: `mañana (${fmtFechaLegible(f)})` };
  }
  if (/\bayer\b/.test(qNorm)) {
    const f = moverFecha(hoy, -1);
    return { tipo: "dia", fecha: f, etiqueta: `ayer (${fmtFechaLegible(f)})` };
  }
  if (/\bhoy\b/.test(qNorm)) {
    return { tipo: "dia", fecha: hoy, etiqueta: `hoy (${fmtFechaLegible(hoy)})` };
  }
  if (/\b(esta semana|semana)\b/.test(qNorm)) {
    const diaSem = (dtHoy.getDay() + 6) % 7; // 0 = lunes
    const ini = moverFecha(hoy, -diaSem);
    const fin = moverFecha(ini, 6);
    return { tipo: "rango", desde: ini, hasta: fin, etiqueta: "esta semana" };
  }
  if (/\b(este mes|mes)\b/.test(qNorm)) {
    return { tipo: "mes", prefijo: hoy.slice(0, 7), etiqueta: "este mes" };
  }

  const diasSemana = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
  for (let i = 0; i < diasSemana.length; i++) {
    if (new RegExp(`\\b${diasSemana[i]}\\b`).test(qNorm)) {
      let diff = (i - dtHoy.getDay() + 7) % 7;
      if (diff === 0 && /\bproximo\b/.test(qNorm)) diff = 7;
      const f = moverFecha(hoy, diff);
      return { tipo: "dia", fecha: f, etiqueta: `el ${diasSemana[i]} (${fmtFechaLegible(f)})` };
    }
  }

  return null;
}

function coincidePeriodoFecha(fechaIso, periodo) {
  if (!fechaIso || !periodo) return true;
  if (periodo.tipo === "dia") return fechaIso === periodo.fecha;
  if (periodo.tipo === "rango") return fechaIso >= periodo.desde && fechaIso <= periodo.hasta;
  if (periodo.tipo === "mes") return fechaIso.startsWith(periodo.prefijo);
  return true;
}

function pluralVoz(n, singular, pluralTxt) {
  const num = Number(n || 0);
  return `${num} ${num === 1 ? singular : pluralTxt}`;
}

function calcularRespuestaVoz(texto) {
  const q = normalizarTextoVoz(texto);
  if (!q) return "Dime o escribe qué deseas consultar de tu negocio.";

  const hoy = hoyISO();
  const periodo = resolverPeriodoVoz(q);
  const citas = store.citas || [];
  const productos = store.productos || [];
  const servicios = typeof obtenerCatalogoActivo === "function" ? obtenerCatalogoActivo() : (store.servicios || []);
  const clientes = store.clientes || [];
  const especialistas = store.especialistas || [];
  const movimientos = store.movimientos || [];
  const ventasProd = store.ventasProductos || [];

  // 1. Navegación por voz ("abre agenda", "ir a productos", etc.)
  if (/\b(abre|abrir|ir a|llevame a|ver|muestra|mostrar|entra a)\b/.test(q)) {
    const rutas = [
      { keys: ["agenda", "calendario"], vista: "agenda", nom: "Agenda" },
      { keys: ["nomina", "comisiones"], vista: "nomina", nom: "Nómina" },
      { keys: ["equipo", "trabajadores", "especialistas"], vista: "equipo", nom: "Equipo de trabajo" },
      { keys: ["clientes", "directorio"], vista: "clientes", nom: "Clientes" },
      { keys: ["enlaces", "reservas por enlace"], vista: "enlaces", nom: "Reservas por enlace" },
      { keys: ["analisis", "estadisticas", "historico"], vista: "analisis", nom: "Análisis de Datos" },
      { keys: ["finanzas", "caja", "movimientos"], vista: "finanzas", nom: "Finanzas" },
      { keys: ["servicios", "catalogo"], vista: "servicios", nom: "Servicios" },
      { keys: ["productos", "inventario"], vista: "productos", nom: "Productos" },
      { keys: ["resenas", "opiniones"], vista: "resenas", nom: "Reseñas" },
      { keys: ["suscripcion", "plan", "nequi"], vista: "suscripcion", nom: "Mi suscripción" },
      { keys: ["pagos", "mis pagos"], vista: "pagos", nom: "Mis pagos" },
      { keys: ["configuracion", "ajustes", "tema"], vista: "configuracion", nom: "Configuración" },
    ];
    const encontrada = rutas.find(r => r.keys.some(k => q.includes(k)));
    if (encontrada && typeof irAVista === "function") {
      irAVista(encontrada.vista);
      return `Listo, te llevé al módulo de ${encontrada.nom}.`;
    }
  }

  // 2. Conversación natural, identidad, hora y fecha actual
  if (/\b(como te llamas|quien eres|que eres|tu nombre)\b/.test(q)) {
    return "Soy Turnix Asistente, tu asistente virtual para ayudarte a consultar y manejar todo tu negocio.";
  }
  if (/\b(como estas|que tal|todo bien)\b/.test(q)) {
    return "¡Muy bien y lista para ayudarte! ¿Qué deseas consultar hoy en tu negocio?";
  }
  if (/\b(gracias|muchas gracias|te agradezco)\b/.test(q)) {
    return "¡Con mucho gusto! Cuando necesites algo más, solo dime Hey Turnix.";
  }
  if (/^(hola|buenos dias|buenas tardes|buenas noches|hey|que puedes hacer|ayuda)\b/.test(q)) {
    return "Puedo responderte sobre reservas de hoy, mañana o la semana, ingresos y gastos, stock de productos, precios de servicios, horarios del negocio, clientes, equipo, reseñas y tu suscripción.";
  }
  if (/\b(que hora es|hora actual|dime la hora)\b/.test(q)) {
    const ahora = new Date();
    const hhmm = `${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;
    return `En este momento son las ${fmtHora12(hhmm)}.`;
  }
  if (/\b(que dia es|que fecha es|fecha de hoy|fecha de manana)\b/.test(q)) {
    if (/\bmanana\b/.test(q)) {
      const m = moverFecha(hoy, 1);
      return `Mañana es ${fmtFechaConDia(m)} de ${m.slice(0, 4)}.`;
    }
    return `Hoy es ${fmtFechaConDia(hoy)} de ${hoy.slice(0, 4)}.`;
  }

  // 2b. Operaciones matemáticas simples ("cuánto es 25000 por 3", "15000 + 8000")
  const mathMatch = q.match(/(\d+)\s*(\+|mas|-|menos|\*|x|por|\/|entre|dividido)\s*(\d+)/);
  if (mathMatch) {
    const a = Number(mathMatch[1]);
    const op = mathMatch[2];
    const b = Number(mathMatch[3]);
    let res = 0;
    if (op === "+" || op === "mas") res = a + b;
    else if (op === "-" || op === "menos") res = a - b;
    else if (op === "*" || op === "x" || op === "por") res = a * b;
    else if ((op === "/" || op === "entre" || op === "dividido") && b !== 0) res = a / b;
    return `El resultado es ${Number.isInteger(res) ? res.toLocaleString("es-CO") : res.toFixed(2)}.`;
  }

  // 2c. Horario, ubicación, enlace o soporte del negocio (mismas preguntas y respuestas que Soporte WhatsApp)
  if (/\b(horario|a que hora|abren|cierran|dias de atencion)\b/.test(q)) {
    const diasAt = (store.configuracion?.diasAtencion || []).join(", ") || "Lunes a Sábado";
    const abre = store.configuracion?.horaAbre || "8:00 AM";
    const cierra = store.configuracion?.horaCierra || "8:00 PM";
    return `Tu negocio atiende ${diasAt}, desde las ${abre} hasta las ${cierra}.`;
  }
  if (/^(si|sii|claro|sip|yes|resuelto|ya quedo|ya)$/.test(q)) {
    return "¡Me da mucho gusto haber resuelto tu duda! En Turnix estamos para brindarte la mejor experiencia y atención para tu negocio. Cuando necesites otra consulta, dime con confianza.";
  }
  if (/^(no|noo|nop|aun no|todavia no|agente|asesor|humano|persona)$/.test(q)) {
    return "Entiendo, puedes contactar directamente a un agente de soporte de Turnix por WhatsApp al 3015454159 para ayudarte personalmente.";
  }
  const mOpVoz = q.match(/^(?:opcion\s*)?([1-8])$/);
  if (mOpVoz) {
    const op = mOpVoz[1];
    const respOp = {
      "1": "Para agendar una cita ve a Agenda, pulsa + Agendar cita o haz clic en cualquier espacio del calendario, elige el servicio, especialista y cliente.",
      "2": "Para cobrar ve a Agenda y pulsa Cobrar (Efectivo, Nequi, Daviplata, Transferencia o Tarjeta). En Finanzas → Cierre de caja, primero pulsa Abrir caja; al final del día el sistema separa Nequi y Transferencias y calcula el efectivo esperado. Si hay faltante exige nota obligatoria, avisa 10 minutos antes del cierre y no deja cerrar sesión sin cerrar caja.",
      "3": "Ve a Mi suscripción, envía el valor del Plan Premium ($ 59.900 mensual o $ 599.000 anual) al Nequi 3145678437 y registra tu referencia de pago.",
      "4": "Ve a Configuración → Editar perfil, escribe tu número en Teléfono / WhatsApp (+57), guarda los cambios y pulsa Vincular WhatsApp para escanear el código QR.",
      "5": "Cada 15 días desde la última visita, Turnix avisa en Clientes y envía el recordatorio por WhatsApp. El cliente puede responder 1 para agendar ahí mismo o usar el enlace.",
      "6": "Ve a Catálogo → Productos, haz clic en el ícono de lápiz del producto y actualiza la cantidad en el campo Stock.",
      "7": "Ve a Configuración → Configurar tema, elige Claro u Oscuro en Apariencia y selecciona la paleta de colores que prefieras.",
    };
    if (respOp[op]) return respOp[op];
    const citasHoyOp = citas.filter(c => c.fecha === hoy && c.estado !== "cancelada").length;
    const mananaOp = moverFecha(hoy, 1);
    const citasManOp = citas.filter(c => c.fecha === mananaOp && c.estado !== "cancelada").length;
    const bajosOp = productos.filter(p => Number(p.stock ?? 0) <= 3).length;
    return `Resumen actual de ${user?.nombre || "tu negocio"}: hoy tienes ${pluralVoz(citasHoyOp, "reserva", "reservas")}, mañana ${pluralVoz(citasManOp, "reserva", "reservas")}, ${pluralVoz(clientes.length, "cliente registrado", "clientes registrados")} y ${pluralVoz(bajosOp, "producto", "productos")} con stock bajo.`;
  }
  if (/\b(soporte|ayuda tecnica|contacto turnix|menu|opciones)\b/.test(q)) {
    return "Menú de Soporte Turnix (escribe o di el número del 1 al 8): 1. Cómo agendo una cita · 2. Cómo cobro o cierro caja · 3. Cómo activo mi Plan Premium por Nequi · 4. Cómo conecto mi WhatsApp con el Bot · 5. Recordatorios de 15 días · 6. Actualizar stock · 7. Modo Claro y Oscuro · 8. Resumen actual de mi negocio.";
  }
  if (/\b(como agendo|como agendar|como creo una cita)\b/.test(q)) {
    return "Para agendar una cita ve a Agenda, pulsa + Agendar cita o haz clic en cualquier espacio del calendario. Elige el servicio, el especialista, la hora disponible y el cliente.";
  }
  if (/\b(como abro caja|abrir caja|apertura de caja|saldo acumulado)\b/.test(q)) {
    return "Ve a Finanzas → Cierre de caja. En el panel Apertura de caja verás el saldo acumulado de días anteriores y solo debes pulsar Abrir caja para iniciar la jornada.";
  }
  if (/\b(como cobro|como cobrar|como cierro caja|como hacer cierre de caja)\b/.test(q)) {
    return "Para cobrar ve a Agenda y pulsa Cobrar (Efectivo, Nequi, Daviplata, Transferencia o Tarjeta). Para cerrar caja ve a Finanzas → Cierre de caja: separa Nequi/Transferencias del efectivo esperado, exige nota si hay faltante, avisa 10 minutos antes y no deja cerrar sesión sin cerrar caja.";
  }
  if (/\b(excepcion|excepciones|no laborable|no laborables|festivo|festivos)\b/.test(q)) {
    return "Para configurar horarios especiales o días no laborables ve a Configuración → Horario del negocio y usa los botones Añadir excepción o Añadir no laborable.";
  }
  if (/\b(olvide.*contrasena|recuperar.*contrasena|recuperar.*clave|cambiar.*contrasena)\b/.test(q)) {
    return "En la pantalla de inicio de sesión pulsa ¿Olvidaste tu contraseña?, ingresa tu correo registrado, escribe el código de 6 dígitos que llega al correo y crea tu nueva contraseña.";
  }
  if (/\b(como conecto|conectar.*whatsapp|whatsapp.*bot)\b/.test(q)) {
    return "Ve a Configuración → Editar perfil, guarda tu número de WhatsApp (+57) y pulsa Vincular WhatsApp para escanear el código QR.";
  }
  if (/\b(como funcionan.*recordatorios|recordatorios de 15 dias)\b/.test(q)) {
    return "Cada 15 días desde la última visita, Turnix avisa en Clientes y envía el recordatorio por WhatsApp. El cliente puede responder 1 para agendar ahí mismo o usar el enlace.";
  }
  if (/\b(como actualizo.*stock|actualizar.*stock)\b/.test(q)) {
    return "Ve a Catálogo → Productos, haz clic en el ícono de lápiz del producto y actualiza la cantidad en el campo Stock.";
  }
  if (/\b(como cambio.*tema|modo claro|modo oscuro)\b/.test(q)) {
    return "Ve a Configuración → Configurar tema, elige Claro u Oscuro en Apariencia y selecciona la paleta de colores que prefieras.";
  }

  // 3. Suscripción / Plan
  if (/\b(suscripcion|plan|premium|prueba|nequi|vence|vencimiento)\b/.test(q) || (/\bdias\b/.test(q) && /\b(quedan|restan|faltan)\b/.test(q))) {
    const dias = typeof diasRestantesSuscripcion === "function" ? diasRestantesSuscripcion() : 0;
    const vencida = typeof pruebaGratuitaVencida === "function" && pruebaGratuitaVencida();
    if (vencida) {
      return "Tu suscripción está vencida, te quedan 0 días. Puedes activarla pagando por Nequi al 3145678437 en Mi suscripción.";
    }
    const estado = store.suscripcion?.estado === "activo" ? "Plan Premium activo" : "prueba gratuita";
    return `Tu ${estado} tiene ${pluralVoz(dias, "día restante", "días restantes")}, vigente hasta el ${fmtFechaLegible(store.suscripcion?.fechaFin)}.`;
  }

  // 4. Productos / Inventario / Stock
  const prodMencionado = productos.find(p => q.includes(normalizarTextoVoz(p.nombre)));
  if (prodMencionado || /\b(product|stock|inventar|agotad|unidades|bajo stock)\b/.test(q)) {
    if (prodMencionado) {
      const st = Number(prodMencionado.stock ?? 0);
      return `El producto ${prodMencionado.nombre} tiene ${pluralVoz(st, "unidad", "unidades")} en stock y su precio es ${money(prodMencionado.precio)}.`;
    }
    const bajos = productos.filter(p => Number(p.stock ?? 0) <= 3);
    if (/\b(bajo|agotad|poco|falt|acab|menos)\b/.test(q)) {
      if (!bajos.length) return `Todos tus ${pluralVoz(productos.length, "producto", "productos")} tienen buen stock, con más de 3 unidades.`;
      const lista = bajos.slice(0, 4).map(p => `${p.nombre} con ${Number(p.stock ?? 0)}`).join(", ");
      return `Tienes ${pluralVoz(bajos.length, "producto", "productos")} con stock bajo o agotado: ${lista}.`;
    }
    return `Tienes ${pluralVoz(productos.length, "producto registrado", "productos registrados")} en inventario${bajos.length ? ` y ${bajos.length} con stock bajo` : ""}.`;
  }

  // 5. Servicio específico o catálogo de servicios
  const servMencionado = servicios.find(s => q.includes(normalizarTextoVoz(s.nombre)));
  if (servMencionado) {
    return `El servicio ${servMencionado.nombre} tiene un valor de ${money(servMencionado.precio)} y una duración aproximada de ${servMencionado.duracion || 30} minutos.`;
  }
  if (/\b(servicio|servicios)\b/.test(q) && !/\b(cita|reserva)\b/.test(q)) {
    return `Tienes ${pluralVoz(servicios.length, "servicio activo", "servicios activos")} en tu catálogo.`;
  }

  // 6. Citas / Reservas (hoy, mañana, semana, mes, por especialista o estado)
  if (/\b(cita|citas|cit|reserva|reservas|reserv|reserev|resev|reservado|reservada|agenda|agendada|agendadas|turno|turnos|proxima|proximo|siguiente|quien viene)\b/.test(q)) {
    const perCitas = periodo || { tipo: "dia", fecha: hoy, etiqueta: `hoy, ${fmtFechaLegible(hoy)}` };
    const espMencionado = especialistas.find(e => q.includes(normalizarTextoVoz(e.nombre)));

    let filtradas = citas.filter(c => coincidePeriodoFecha(c.fecha, perCitas));
    if (espMencionado) {
      filtradas = filtradas.filter(c => normalizarTextoVoz(c.especialista) === normalizarTextoVoz(espMencionado.nombre));
    }

    if (/\b(cancelad)\b/.test(q)) {
      const canc = filtradas.filter(c => c.estado === "cancelada");
      return `Para ${perCitas.etiqueta} tienes ${pluralVoz(canc.length, "cita cancelada", "citas canceladas")}.`;
    }

    const activas = filtradas.filter(c => c.estado !== "cancelada");

    if (/\b(proxima|proximo|siguiente|quien viene)\b/.test(q)) {
      const prox = activas
        .filter(c => c.estado === "agendada" || c.estado === "progreso")
        .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora))[0];
      return prox
        ? `La próxima reserva para ${perCitas.etiqueta} es de ${prox.cliente} a las ${fmtHora12(prox.hora)} para ${prox.servicio} con ${prox.especialista}.`
        : `No tienes próximas reservas pendientes para ${perCitas.etiqueta}.`;
    }

    if (!activas.length) {
      return `No tienes reservas registradas para ${perCitas.etiqueta}${espMencionado ? ` con ${espMencionado.nombre}` : ""}.`;
    }

    const detalle = activas
      .slice(0, 3)
      .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora))
      .map(c => `${c.cliente} a las ${fmtHora12(c.hora)}`)
      .join(", ");
    const mas = activas.length > 3 ? ` y ${activas.length - 3} más` : "";
    return `Tienes ${pluralVoz(activas.length, "reserva", "reservas")} para ${perCitas.etiqueta}${espMencionado ? ` con ${espMencionado.nombre}` : ""}: ${detalle}${mas}.`;
  }

  // 7. Finanzas: facturación, ventas, ingresos, gastos, caja
  if (/\b(factur|vend|venta|dinero|plata|ingres|gananc|cobrad|gasto|egreso|caja|balance|finanza)\b/.test(q)) {
    const perFin = periodo || { tipo: "dia", fecha: hoy, etiqueta: `hoy, ${fmtFechaLegible(hoy)}` };
    const citasPagadas = citas.filter(c => coincidePeriodoFecha(c.fecha, perFin) && c.estado === "pagada" && !c.cortesia);
    const ventasPeriodo = ventasProd.filter(v => coincidePeriodoFecha(v.fecha, perFin));
    const movsPeriodo = movimientos.filter(m => coincidePeriodoFecha(m.fecha, perFin));

    const ingCitas = citasPagadas.reduce((a, c) => a + Number(c.precio || 0), 0);
    const ingVentas = ventasPeriodo.reduce((a, v) => a + Number(v.total || 0), 0);
    const ingMovs = movsPeriodo.filter(m => m.tipo === "ingreso" && !m.ventaId).reduce((a, m) => a + Number(m.monto || 0), 0);
    const gastos = movsPeriodo.filter(m => m.tipo === "gasto").reduce((a, m) => a + Number(m.monto || 0), 0);
    const totalIng = ingCitas + ingVentas + ingMovs;

    if (/\b(gasto|egreso)\b/.test(q)) {
      return `Para ${perFin.etiqueta} registras ${money(gastos)} en gastos.`;
    }
    return `Para ${perFin.etiqueta} llevas ${money(totalIng)} en ingresos, con ${pluralVoz(citasPagadas.length, "cita pagada", "citas pagadas")} y ${pluralVoz(ventasPeriodo.length, "venta", "ventas")} de productos, más ${money(gastos)} en gastos. Tu saldo neto es de ${money(totalIng - gastos)}.`;
  }

  // 8. Clientes y recordatorios de 15 días
  const cliMencionado = clientes.find(c => q.includes(normalizarTextoVoz(c.nombre)));
  if (cliMencionado) {
    return `El cliente ${cliMencionado.nombre} tiene WhatsApp ${cliMencionado.telefono || "no registrado"} y su última visita fue el ${fmtFechaLegible(cliMencionado.ultima)}.`;
  }
  if (/\b(cliente|clientes|recordatorio|15 dias)\b/.test(q)) {
    const pend15 = clientes.filter(c => typeof estadoRecordatorioCliente === "function" && estadoRecordatorioCliente(c).tocaRecordatorio);
    if (/\b(recordatorio|15 dias)\b/.test(q)) {
      return pend15.length
        ? `Tienes ${pluralVoz(pend15.length, "cliente pendiente", "clientes pendientes")} de recordatorio de 15 días: ${pend15.slice(0, 3).map(c => c.nombre).join(", ")}.`
        : "No tienes clientes pendientes de recordatorio de 15 días por ahora.";
    }
    return `Tienes ${pluralVoz(clientes.length, "cliente registrado", "clientes registrados")}${pend15.length ? ` y ${pend15.length} cumplió 15 días para recordatorio` : ""}.`;
  }

  // 9. Equipo y Nómina
  if (/\b(trabajador|trabajadores|especialista|especialistas|equipo|barbero|estilista|nomina)\b/.test(q)) {
    const activos = especialistas.filter(e => e.activo !== false);
    return `Tienes ${pluralVoz(activos.length, "trabajador activo", "trabajadores activos")} en tu equipo: ${activos.slice(0, 4).map(e => e.nombre).join(", ") || "ninguno registrado aún"}.`;
  }

  // 10. Reseñas
  if (/\b(resena|resenas|calificacion|estrellas|opinion)\b/.test(q)) {
    const res = store.resenas || [];
    if (!res.length) return "Aún no tienes reseñas registradas.";
    const prom = (res.reduce((a, r) => a + Number(r.estrellas || 5), 0) / res.length).toFixed(1);
    return `Tienes ${pluralVoz(res.length, "reseña", "reseñas")} con una calificación promedio de ${prom} estrellas.`;
  }

  // Respuesta inteligente de respaldo con resumen real del negocio (sin "(s)")
  const citasHoy = citas.filter(c => c.fecha === hoy && c.estado !== "cancelada").length;
  const manana = moverFecha(hoy, 1);
  const citasManana = citas.filter(c => c.fecha === manana && c.estado !== "cancelada").length;
  const bajos = productos.filter(p => Number(p.stock ?? 0) <= 3).length;
  return `No encontré un dato exacto para esa pregunta, pero aquí tienes tu resumen: hoy tienes ${pluralVoz(citasHoy, "reserva", "reservas")}, mañana ${pluralVoz(citasManana, "reserva", "reservas")}, ${pluralVoz(clientes.length, "cliente registrado", "clientes registrados")} y ${pluralVoz(bajos, "producto", "productos")} con stock bajo.`;
}

function extraerPreguntaHeyTurnix(texto) {
  const m = String(texto || "").trim().match(/^(?:hey|ei|hay|oye|hola)\s+turnix[\s,.:;!?-]*(.*)$/i);
  return m ? m[1].trim() : String(texto || "").trim();
}

function obtenerVozFemeninaEs() {
  if (!("speechSynthesis" in window)) return null;
  const voces = window.speechSynthesis.getVoices() || [];
  const esVoces = voces.filter(v => (v.lang || "").toLowerCase().startsWith("es"));
  if (!esVoces.length) return null;

  const femRe = /(sabina|helena|laura|paulina|monica|mónica|lucia|lucía|sofia|sofía|camila|valentina|ximena|salome|salomé|dalia|paloma|elena|maria|maría|carmen|isabel|patricia|female|mujer|femenina|google español)/i;
  const mascRe = /(pablo|raul|raúl|jorge|diego|alvaro|álvaro|gonzalo|tomas|tomás|carlos|juan|male|hombre)/i;

  return esVoces.find(v => femRe.test(v.name) && (v.lang || "").toLowerCase().includes("co"))
    || esVoces.find(v => femRe.test(v.name))
    || esVoces.find(v => !mascRe.test(v.name))
    || esVoces[0];
}

if ("speechSynthesis" in window && typeof window.speechSynthesis.onvoiceschanged !== "undefined") {
  window.speechSynthesis.onvoiceschanged = () => { obtenerVozFemeninaEs(); };
}

function hablarTextoFemenino(texto) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(texto);
  const vozFem = obtenerVozFemeninaEs();
  if (vozFem) u.voice = vozFem;
  u.lang = vozFem?.lang || "es-CO";
  u.pitch = 1.12;
  u.rate = 1.02;
  window.speechSynthesis.speak(u);
}

function agregarMensajeChat(texto, quien = "bot") {
  const cont = $("voice-messages");
  if (!cont) return;
  const div = document.createElement("div");
  div.className = `voice-msg ${quien}`;
  div.textContent = texto;
  cont.appendChild(div);
  cont.scrollTop = cont.scrollHeight;
}

function responderComandoVoz(texto) {
  const limpio = extraerPreguntaHeyTurnix(texto);
  const textoUsuario = String(texto || "").trim();
  if (textoUsuario) agregarMensajeChat(textoUsuario, "user");

  const resp = limpio
    ? calcularRespuestaVoz(limpio)
    : "¡Hola! Aquí estoy. Dime tu pregunta.";

  agregarMensajeChat(resp, "bot");
  if ($("voice-input")) $("voice-input").value = "";
  $("voice-card")?.classList.remove("hidden");

  hablarTextoFemenino(resp);
}

