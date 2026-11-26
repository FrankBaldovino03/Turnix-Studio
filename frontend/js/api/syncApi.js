// ===== API de Sincronización con Supabase y Cola de Reservas =====
(function (global) {
  const http = global.TurnixHttp;
  global.TurnixApi = global.TurnixApi || {};
  global.TurnixApi.sync = {
    push: (telefono, user, store) => http.post("/api/assistant/sync", { telefono, user, store }),
    load: ({ id_establecimiento = "", email = "" } = {}) => {
      const qs = new URLSearchParams();
      if (id_establecimiento) qs.set("id_establecimiento", id_establecimiento);
      if (email) qs.set("email", email);
      qs.set("_t", String(Date.now()));
      return http.get(`/api/supabase/load?${qs.toString()}`);
    },
    pullPublic: ({ telefono = "", estId = "", email = "" } = {}) => {
      const qs = new URLSearchParams({
        telefono,
        estId,
        email,
        _t: String(Date.now()),
      });
      return http.get(`/api/assistant/pull?${qs.toString()}`);
    },
    checkUsuario: (usuario, excluirEsp = "") => {
      const qs = new URLSearchParams({ usuario, excluirEsp, _t: String(Date.now()) });
      return http.get(`/api/auth/check-usuario?${qs.toString()}`);
    },
  };
})(window);

