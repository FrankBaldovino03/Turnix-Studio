// ===== API de Autenticación (Login, Registro, Códigos, Recuperación) =====
(function (global) {
  const http = global.TurnixHttp;
  global.TurnixApi = global.TurnixApi || {};
  global.TurnixApi.auth = {
    login: (identificador, password) => http.post("/api/auth/login", { identificador, password }),
    loginTrabajador: (nombre, numDoc) => http.post("/api/auth/login-trabajador", { nombre, numDoc }),
    panelTrabajador: ({ id_establecimiento = "", id_especialista = "", nombre = "", numDoc = "" } = {}) => {
      const qs = new URLSearchParams({ id_establecimiento, id_especialista, nombre, numDoc, _t: String(Date.now()) });
      return http.get(`/api/trabajador/panel?${qs.toString()}`);
    },
    actualizarPerfilTrabajador: (id_especialista, telefono, correo) => {
      if (id_especialista && typeof id_especialista === "object") {
        return http.post("/api/trabajador/perfil", id_especialista);
      }
      return http.post("/api/trabajador/perfil", { id_especialista, telefono, correo });
    },
    registro: payload => http.post("/api/auth/registro", payload),
    enviarCodigo: (email, nombre) => http.post("/api/auth/enviar-codigo", { email, nombre }),
    verificarCodigo: (email, codigo) => http.post("/api/auth/verificar-codigo", { email, codigo }),
    olvideClave: (email, nombre) => http.post("/api/auth/olvide-clave", { email, nombre }),
    verificarCodigoClave: (email, codigo) => http.post("/api/auth/verificar-codigo-clave", { email, codigo }),
    restablecerClave: (email, codigo, nuevaClave) => http.post("/api/auth/restablecer-clave", { email, codigo, nuevaClave }),
  };
})(window);

