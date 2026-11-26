// ===== Cliente HTTP centralizado de Turnix (autenticación exclusiva por cookie HttpOnly) =====
(function (global) {
  try { sessionStorage.removeItem("turnix_auth_token"); } catch {}

  async function request(url, { method = "GET", body = null, headers = {}, noStore = true } = {}) {
    const opts = {
      method,
      credentials: "same-origin",
      headers: { ...headers },
    };
    if (noStore) opts.cache = "no-store";
    if (body !== null) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    const resp = await fetch(url, opts);
    const data = await resp.json().catch(() => ({}));
    return { resp, ok: resp.ok, status: resp.status, data };
  }

  global.TurnixHttp = {
    get: (url, opts = {}) => request(url, { ...opts, method: "GET" }),
    post: (url, body, opts = {}) => request(url, { ...opts, method: "POST", body }),
    request,
  };
})(window);

