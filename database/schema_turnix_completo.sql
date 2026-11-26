-- =============================================================================
-- TURNIX · ESQUEMA COMPLETO DE BASE DE DATOS (PostgreSQL / Supabase)
-- Cubre el 100% de los módulos del proyecto:
--   1. Autenticación, Negocios, Configuración, Horarios, Excepciones y Temas
--   2. Equipo de trabajo (Especialistas) y Catálogo de Servicios con Comisiones
--   3. Clientes y Recordatorios automáticos cada 15 días / 20 min antes
--   4. Agenda, Reservas por enlace público y Reservas por WhatsApp
--   5. Inventario (Categorías, Productos y Ventas de productos)
--   6. Finanzas: Movimientos, Ganancias libres, Apertura y Cierre de caja diario
--   7. Nómina: Configuración, Conceptos extra e Historial de liquidaciones
--   8. Reseñas, Suscripciones (Nequi), Códigos de verificación y Bots WhatsApp
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =============================================================================
-- TIPOS ENUM
-- =============================================================================
DO $$ BEGIN
  CREATE TYPE estado_cita_enum AS ENUM ('agendada', 'progreso', 'completada', 'pagada', 'cancelada');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE estado_recordatorio_enum AS ENUM ('pendiente', 'enviado', 'respondido', 'fallido');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE metodo_pago_enum AS ENUM ('Efectivo', 'Nequi', 'Daviplata', 'Transferencia', 'Nequi / Daviplata', 'Tarjeta');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE tipo_movimiento_enum AS ENUM ('ingreso', 'gasto');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- =============================================================================
-- 1. ESTABLECIMIENTOS (Negocios, Login, Configuración, Horarios y Tema)
-- =============================================================================
CREATE TABLE IF NOT EXISTS establecimientos (
  id_establecimiento        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre                    VARCHAR(150) NOT NULL,
  slug                      VARCHAR(160) NOT NULL UNIQUE,
  correo                    VARCHAR(180) NOT NULL UNIQUE,
  password_hash             TEXT NOT NULL,
  tipo_negocio              VARCHAR(100) NOT NULL DEFAULT 'Barbería',
  ciudad                    VARCHAR(120) NOT NULL DEFAULT '',
  direccion                 VARCHAR(250) DEFAULT '',
  telefono_whatsapp_business VARCHAR(30) NOT NULL,
  logo_url                  TEXT DEFAULT '',

  -- Horarios, excepciones y días no laborables
  dias_atencion             JSONB NOT NULL DEFAULT '["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"]'::jsonb,
  hora_abre                 VARCHAR(15) NOT NULL DEFAULT '08:00 AM',
  hora_cierra               VARCHAR(15) NOT NULL DEFAULT '08:00 PM',
  turnos                    JSONB DEFAULT NULL,
  excepciones_horario       JSONB NOT NULL DEFAULT '[]'::jsonb,
  dias_no_laborables        JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Redes, portafolio y preferencias visuales
  instagram                 VARCHAR(180) DEFAULT '',
  tiktok                    VARCHAR(180) DEFAULT '',
  facebook                  VARCHAR(180) DEFAULT '',
  portafolio                JSONB NOT NULL DEFAULT '[]'::jsonb,
  tema_config               JSONB NOT NULL DEFAULT '{"colorTema":"purple","apariencia":"auto"}'::jsonb,
  mostrar_precio_enlace     BOOLEAN NOT NULL DEFAULT TRUE,
  aceptacion_automatica     BOOLEAN NOT NULL DEFAULT TRUE,
  wizard_completado         BOOLEAN NOT NULL DEFAULT FALSE,
  activo                    BOOLEAN NOT NULL DEFAULT TRUE,
  fecha_creacion            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 2. ESPECIALISTAS (Equipo de trabajo)
-- =============================================================================
CREATE TABLE IF NOT EXISTS especialistas (
  id_especialista           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  nombre                    VARCHAR(140) NOT NULL,
  usuario                   TEXT DEFAULT '',
  correo                    TEXT DEFAULT '',
  tipo_documento            VARCHAR(15) DEFAULT 'CC',
  numero_documento          VARCHAR(40) DEFAULT '',
  telefono                  VARCHAR(30) DEFAULT '',
  especialidad              VARCHAR(120) DEFAULT 'Especialista',
  foto_url                  TEXT DEFAULT '',
  dias_laborales            JSONB NOT NULL DEFAULT '["Lun","Mar","Mié","Jue","Vie","Sáb"]'::jsonb,
  horario_laboral           JSONB DEFAULT NULL,
  calificacion_promedio     NUMERIC(3,2) NOT NULL DEFAULT 5.00,
  activo                    BOOLEAN NOT NULL DEFAULT TRUE,
  fecha_creacion            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 3. SERVICIOS Y RELACIÓN CON ESPECIALISTAS
-- =============================================================================
CREATE TABLE IF NOT EXISTS servicios (
  id_servicio               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  nombre                    VARCHAR(150) NOT NULL,
  categoria                 VARCHAR(100) NOT NULL DEFAULT 'Servicios',
  descripcion               TEXT DEFAULT '',
  precio                    NUMERIC(12,2) NOT NULL DEFAULT 0,
  comision_pct              NUMERIC(5,2) NOT NULL DEFAULT 40.00,
  duracion_minutos          INTEGER NOT NULL DEFAULT 45,
  dias_recordatorio         INTEGER NOT NULL DEFAULT 15,
  activo                    BOOLEAN NOT NULL DEFAULT TRUE,
  fecha_creacion            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS servicio_especialistas (
  id_servicio               UUID NOT NULL REFERENCES servicios(id_servicio) ON DELETE CASCADE,
  id_especialista           UUID NOT NULL REFERENCES especialistas(id_especialista) ON DELETE CASCADE,
  PRIMARY KEY (id_servicio, id_especialista)
);

-- =============================================================================
-- 4. CLIENTES
-- =============================================================================
CREATE TABLE IF NOT EXISTS clientes (
  id_cliente                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  nombre                    VARCHAR(160) NOT NULL,
  correo                    VARCHAR(180) DEFAULT '',
  telefono_whatsapp         VARCHAR(30) NOT NULL,
  wa_jid                    VARCHAR(120) DEFAULT '',
  fecha_registro            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fecha_ultimo_servicio     DATE DEFAULT NULL,
  fecha_ultimo_recordatorio DATE DEFAULT NULL
);

-- =============================================================================
-- 5. CITAS (Agenda, Enlace Público y Reservas por WhatsApp)
-- =============================================================================
CREATE TABLE IF NOT EXISTS citas (
  id_cita                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  id_cliente                UUID REFERENCES clientes(id_cliente) ON DELETE SET NULL,
  id_especialista           UUID REFERENCES especialistas(id_especialista) ON DELETE SET NULL,
  id_servicio               UUID REFERENCES servicios(id_servicio) ON DELETE SET NULL,

  -- Snapshot de nombres por si se edita/elimina un catálogo histórico
  cliente_nombre            VARCHAR(160) NOT NULL,
  cliente_telefono          VARCHAR(30) DEFAULT '',
  cliente_correo            VARCHAR(180) DEFAULT '',
  wa_jid                    VARCHAR(120) DEFAULT '',
  especialista_nombre       VARCHAR(140) DEFAULT '',
  servicio_nombre           VARCHAR(150) NOT NULL,

  codigo_reserva            VARCHAR(30) NOT NULL,
  fecha                     DATE NOT NULL,
  hora_inicio               TIME NOT NULL,
  hora_fin                  TIME NOT NULL,
  valor_total               NUMERIC(12,2) NOT NULL DEFAULT 0,
  comision_pct              NUMERIC(5,2) NOT NULL DEFAULT 40.00,
  comision_valor            NUMERIC(12,2) NOT NULL DEFAULT 0,
  metodo_pago               VARCHAR(30) DEFAULT NULL,
  estado                    estado_cita_enum NOT NULL DEFAULT 'agendada',
  origen                    VARCHAR(20) NOT NULL DEFAULT 'panel', -- 'panel' | 'enlace' | 'whatsapp'
  nomina_cerrada            BOOLEAN NOT NULL DEFAULT FALSE,
  notas                     TEXT DEFAULT '',
  fecha_creacion            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 6. RECORDATORIOS (Ciclo cada 15 días + 20 minutos antes de la cita)
-- =============================================================================
CREATE TABLE IF NOT EXISTS recordatorios (
  id_recordatorio           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  id_cliente                UUID REFERENCES clientes(id_cliente) ON DELETE CASCADE,
  id_cita_origen            UUID REFERENCES citas(id_cita) ON DELETE SET NULL,
  tipo                      VARCHAR(30) NOT NULL DEFAULT 'retencion_15d', -- 'retencion_15d' | 'cita_20m'
  canal                     VARCHAR(20) NOT NULL DEFAULT 'whatsapp',      -- 'whatsapp' | 'correo'
  fecha_programada          TIMESTAMPTZ NOT NULL,
  estado_envio              estado_recordatorio_enum NOT NULL DEFAULT 'pendiente',
  respuesta_cliente         VARCHAR(100) DEFAULT NULL,
  fecha_envio_real          TIMESTAMPTZ DEFAULT NULL
);

-- =============================================================================
-- 7. PRODUCTOS E INVENTARIO
-- =============================================================================
CREATE TABLE IF NOT EXISTS productos_categorias (
  id_categoria              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  nombre                    VARCHAR(100) NOT NULL,
  UNIQUE (id_establecimiento, nombre)
);

CREATE TABLE IF NOT EXISTS productos (
  id_producto               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  id_categoria              UUID REFERENCES productos_categorias(id_categoria) ON DELETE SET NULL,
  nombre                    VARCHAR(150) NOT NULL,
  precio                    NUMERIC(12,2) NOT NULL DEFAULT 0,
  costo                     NUMERIC(12,2) NOT NULL DEFAULT 0,
  stock                     INTEGER NOT NULL DEFAULT 0,
  foto_url                  TEXT DEFAULT '',
  activo                    BOOLEAN NOT NULL DEFAULT TRUE,
  fecha_creacion            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ventas_productos (
  id_venta                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  id_producto               UUID REFERENCES productos(id_producto) ON DELETE SET NULL,
  producto_nombre           VARCHAR(150) NOT NULL,
  cantidad                  INTEGER NOT NULL DEFAULT 1,
  precio_unitario           NUMERIC(12,2) NOT NULL DEFAULT 0,
  total                     NUMERIC(12,2) NOT NULL DEFAULT 0,
  forma_pago                VARCHAR(30) NOT NULL DEFAULT 'Efectivo',
  fecha                     DATE NOT NULL DEFAULT CURRENT_DATE,
  fecha_creacion            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 8. FINANZAS: MOVIMIENTOS, APERTURAS Y CIERRES DE CAJA (Sin reversión)
-- =============================================================================
CREATE TABLE IF NOT EXISTS movimientos_financieros (
  id_movimiento             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  tipo                      tipo_movimiento_enum NOT NULL,
  categoria                 VARCHAR(80) NOT NULL DEFAULT 'Otros', -- Alquiler, Servicios públicos, Insumos, Limpieza, Nómina, Ventas, Otros
  concepto                  VARCHAR(180) NOT NULL,
  proveedor                 VARCHAR(120) DEFAULT '',
  forma_pago                VARCHAR(30) NOT NULL DEFAULT 'Efectivo',
  valor                     NUMERIC(12,2) NOT NULL,
  fecha                     DATE NOT NULL DEFAULT CURRENT_DATE,
  recurrente                BOOLEAN NOT NULL DEFAULT FALSE,
  fecha_creacion            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS aperturas_caja (
  id_apertura               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  fecha                     DATE NOT NULL,
  saldo_inicial             NUMERIC(12,2) NOT NULL DEFAULT 0,
  hora_apertura             VARCHAR(10) NOT NULL,
  fecha_creacion            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id_establecimiento, fecha)
);

CREATE TABLE IF NOT EXISTS cierres_caja (
  id_cierre                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  fecha                     DATE NOT NULL,
  saldo_apertura            NUMERIC(12,2) NOT NULL DEFAULT 0,
  ingresos_totales          NUMERIC(12,2) NOT NULL DEFAULT 0,
  gastos_totales            NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_digital_cuentas     NUMERIC(12,2) NOT NULL DEFAULT 0, -- Nequi, Daviplata, Transferencias, Tarjeta
  esperado_efectivo         NUMERIC(12,2) NOT NULL DEFAULT 0,
  contado_efectivo          NUMERIC(12,2) NOT NULL DEFAULT 0,
  diferencia_efectivo       NUMERIC(12,2) NOT NULL DEFAULT 0,
  notas                     TEXT DEFAULT '',                  -- Obligatoria en app cuando diferencia_efectivo < 0
  hora_cierre               VARCHAR(10) NOT NULL,
  fecha_creacion            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id_establecimiento, fecha)
);

-- =============================================================================
-- 9. NÓMINA (Configuración, Conceptos adicionales e Historial)
-- =============================================================================
CREATE TABLE IF NOT EXISTS nomina_config (
  id_establecimiento        UUID PRIMARY KEY REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  frecuencia                VARCHAR(20) NOT NULL DEFAULT 'Quincenal', -- 'Semanal' | 'Quincenal' | 'Mensual'
  fecha_inicio_periodo      DATE NOT NULL DEFAULT CURRENT_DATE,
  configurada               BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS nomina_conceptos (
  id_concepto               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  id_especialista           UUID REFERENCES especialistas(id_especialista) ON DELETE CASCADE,
  especialista_nombre       VARCHAR(140) NOT NULL,
  tipo                      VARCHAR(20) NOT NULL, -- 'devengado' | 'deduccion'
  descripcion               VARCHAR(180) NOT NULL,
  valor                     NUMERIC(12,2) NOT NULL,
  fecha                     DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS nomina_historial (
  id_liquidacion            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  fecha_inicio              DATE NOT NULL,
  fecha_fin                 DATE NOT NULL,
  frecuencia                VARCHAR(20) NOT NULL,
  total_devengado           NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_deducciones         NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_pagado              NUMERIC(12,2) NOT NULL DEFAULT 0,
  detalle_json              JSONB NOT NULL DEFAULT '[]'::jsonb,
  fecha_cierre              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 10. RESEÑAS (Calificaciones del local/servicio y del especialista)
-- =============================================================================
CREATE TABLE IF NOT EXISTS resenas (
  id_resena                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  id_cita                   UUID REFERENCES citas(id_cita) ON DELETE SET NULL,
  id_especialista           UUID REFERENCES especialistas(id_especialista) ON DELETE SET NULL,
  tipo                      VARCHAR(20) NOT NULL DEFAULT 'servicio', -- 'servicio' | 'trabajador'
  cliente_nombre            VARCHAR(160) DEFAULT 'Cliente',
  objetivo                  VARCHAR(160) NOT NULL,
  estrellas                 SMALLINT NOT NULL CHECK (estrellas BETWEEN 1 AND 5),
  comentario                TEXT DEFAULT '',
  fecha                     DATE NOT NULL DEFAULT CURRENT_DATE,
  fecha_creacion            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 11. SUSCRIPCIONES Y PAGOS (Plan Premium por Nequi)
-- =============================================================================
CREATE TABLE IF NOT EXISTS suscripciones (
  id_establecimiento        UUID PRIMARY KEY REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  plan_actual               VARCHAR(60) NOT NULL DEFAULT 'Prueba gratuita',
  estado                    VARCHAR(20) NOT NULL DEFAULT 'prueba', -- 'prueba' | 'activa' | 'vencida'
  fecha_inicio              DATE NOT NULL DEFAULT CURRENT_DATE,
  fecha_fin                 DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '14 days')::date
);

CREATE TABLE IF NOT EXISTS suscripcion_pagos (
  id_pago                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  plan                      VARCHAR(60) NOT NULL,
  monto                     NUMERIC(12,2) NOT NULL,
  referencia_nequi          VARCHAR(80) NOT NULL,
  fecha_pago                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 12. CÓDIGOS DE VERIFICACIÓN (Registro y Recuperar Contraseña - 6 dígitos)
-- =============================================================================
CREATE TABLE IF NOT EXISTS codigos_verificacion (
  id_codigo                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  correo                    VARCHAR(180) NOT NULL,
  proposito                 VARCHAR(30) NOT NULL, -- 'registro' | 'recuperar_clave'
  codigo                    VARCHAR(6) NOT NULL,
  verificado                BOOLEAN NOT NULL DEFAULT FALSE,
  expira_en                 TIMESTAMPTZ NOT NULL,
  creado_en                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 13. WHATSAPP (Encuestas activas 1-5 estrellas y Cola de envío)
-- =============================================================================
CREATE TABLE IF NOT EXISTS whatsapp_encuestas (
  wa_key                    VARCHAR(120) PRIMARY KEY, -- número o waJid del cliente
  id_establecimiento        UUID NOT NULL REFERENCES establecimientos(id_establecimiento) ON DELETE CASCADE,
  id_cita                   UUID REFERENCES citas(id_cita) ON DELETE CASCADE,
  paso                      VARCHAR(20) NOT NULL DEFAULT 'local', -- 'local' | 'especialista'
  estrellas_local           SMALLINT DEFAULT NULL,
  datos_json                JSONB NOT NULL DEFAULT '{}'::jsonb,
  creado_en                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 14. CUMPLIMIENTO LEGAL SIC COLOMBIA (Ley 1581 de 2012, Decreto 1377 de 2013 y Ley 1480 de 2011)
--     Registro probatorio e inmutable de autorizaciones de tratamiento de datos,
--     aceptación de Términos y Condiciones y Política de Cookies.
-- =============================================================================
CREATE TABLE IF NOT EXISTS consentimientos_legales (
  id_consentimiento         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_establecimiento        UUID REFERENCES establecimientos(id_establecimiento) ON DELETE SET NULL,
  titular_nombre            VARCHAR(180) NOT NULL,
  titular_identificador     VARCHAR(180) NOT NULL, -- correo, teléfono (+57) o documento del titular
  rol_titular               VARCHAR(40) NOT NULL DEFAULT 'cliente', -- 'propietario_negocio' | 'cliente' | 'especialista' | 'visitante'
  formulario_origen         VARCHAR(80) NOT NULL, -- 'registro_negocio' | 'reserva_publica' | 'registro_cliente' | 'registro_especialista' | 'perfil_especialista' | 'banner_cookies'
  acepto_terminos           BOOLEAN NOT NULL DEFAULT TRUE,
  acepto_privacidad         BOOLEAN NOT NULL DEFAULT TRUE,
  acepto_cookies            BOOLEAN NOT NULL DEFAULT TRUE,
  version_terminos          VARCHAR(30) NOT NULL DEFAULT 'v1.0-2026',
  version_privacidad        VARCHAR(30) NOT NULL DEFAULT 'v1.0-2026',
  version_cookies           VARCHAR(30) NOT NULL DEFAULT 'v1.0-2026',
  ip_origen                 VARCHAR(80) NOT NULL DEFAULT '',
  user_agent                TEXT NOT NULL DEFAULT '',
  url_origen                TEXT NOT NULL DEFAULT '',
  metodo_aceptacion         VARCHAR(100) NOT NULL DEFAULT 'Casillas independientes de verificación expresa (Opt-in)',
  hash_evidencia            VARCHAR(80) NOT NULL, -- SHA-256 inmutable del evento probatorio
  fecha_hora_utc            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  datos_adicionales         JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- =============================================================================
-- ÍNDICES PARA RENDIMIENTO
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_citas_est_fecha        ON citas(id_establecimiento, fecha);
CREATE INDEX IF NOT EXISTS idx_citas_estado           ON citas(id_establecimiento, estado);
CREATE INDEX IF NOT EXISTS idx_clientes_est_tel       ON clientes(id_establecimiento, telefono_whatsapp);
CREATE INDEX IF NOT EXISTS idx_movs_est_fecha         ON movimientos_financieros(id_establecimiento, fecha);
CREATE INDEX IF NOT EXISTS idx_cierres_est_fecha      ON cierres_caja(id_establecimiento, fecha);
CREATE INDEX IF NOT EXISTS idx_resenas_est            ON resenas(id_establecimiento, fecha);
CREATE INDEX IF NOT EXISTS idx_codigos_correo         ON codigos_verificacion(correo, proposito);
CREATE INDEX IF NOT EXISTS idx_consentimientos_est    ON consentimientos_legales(id_establecimiento, fecha_hora_utc DESC);
CREATE INDEX IF NOT EXISTS idx_consentimientos_tit    ON consentimientos_legales(titular_identificador);

