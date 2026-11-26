// ===== API de WhatsApp (Estado, Conexión QR y Consultas) =====
(function (global) {
  const http = global.TurnixHttp;
  global.TurnixApi = global.TurnixApi || {};
  global.TurnixApi.whatsapp = {
    status: telefono => http.get(`/api/whatsapp/status?telefono=${encodeURIComponent(telefono)}`),
    connect: (telefono, accion = "conectar") => http.post("/api/whatsapp/connect", { telefono, accion }),
    ask: payload => http.post("/api/whatsapp/ask", payload),
  };
})(window);

