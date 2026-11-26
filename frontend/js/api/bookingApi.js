// ===== API de Reservas Públicas (/reservar/<slug>) =====
(function (global) {
  const http = global.TurnixHttp;
  global.TurnixApi = global.TurnixApi || {};
  global.TurnixApi.booking = {
    getBusiness: slug => http.get(`/api/public/booking/${encodeURIComponent(slug)}`),
    create: (slug, payload) => http.post(`/api/public/booking/${encodeURIComponent(slug)}`, payload),
  };
})(window);

