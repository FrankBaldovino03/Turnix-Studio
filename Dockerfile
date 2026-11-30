FROM python:3.11-slim

# Instalar Node.js 20 LTS y zona horaria oficial de Colombia (America/Bogota)
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates gnupg tzdata \
    && ln -snf /usr/share/zoneinfo/America/Bogota /etc/localtime && echo "America/Bogota" > /etc/timezone \
    && mkdir -p /etc/apt/keyrings \
    && curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg \
    && echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_20.x nodistro main" > /etc/apt/sources.list.d/nodesource.list \
    && apt-get update && apt-get install -y --no-install-recommends nodejs \
    && apt-get clean && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Dependencias Python
COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

# Dependencias Node.js del Bot de WhatsApp
COPY whatsapp-bot/package*.json ./whatsapp-bot/
RUN cd whatsapp-bot && npm ci --omit=dev

# Código fuente completo
COPY . .

RUN sed -i 's/\r$//' /app/start_cloud.sh && chmod +x /app/start_cloud.sh

ENV TZ=America/Bogota
ENV PORT=5000
ENV HOST=0.0.0.0
ENV PYTHONUNBUFFERED=1

EXPOSE 5000

CMD ["/app/start_cloud.sh"]
