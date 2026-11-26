const estado = document.getElementById("estado");

fetch("/api/health")
  .then(r => r.json())
  .then(d => {
    estado.textContent = d.ok ? "● Conectado" : "● Sin conexión: " + d.error;
    estado.className = "estado " + (d.ok ? "ok" : "error");
  })
  .catch(() => {
    estado.textContent = "● Servidor no disponible";
    estado.className = "estado error";
  });
