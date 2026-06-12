'use strict';

require('dotenv').config();
require('express-async-errors');

const express = require('express');
const path = require('path');
const nunjucks = require('nunjucks');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');

const logger = require('./utils/logger');
const { httpLogger } = require('./utils/logger');
const errorHandler = require('./middleware/errorHandler');
const db = require('./config/database');
const redis = require('./config/redis');

// ----------------------------------------------------------------------------
// Inicialización
// ----------------------------------------------------------------------------
const app = express();
const PORT = process.env.PORT || 3000;

// ----------------------------------------------------------------------------
// Configurar Nunjucks (template engine)
// ----------------------------------------------------------------------------
nunjucks.configure(path.join(__dirname, '../views'), {
  autoescape: true,
  express: app,
  noCache: process.env.NODE_ENV !== 'production',
  watch: process.env.NODE_ENV !== 'production',
});
app.set('view engine', 'njk');

// ----------------------------------------------------------------------------
// Seguridad — Helmet (headers HTTP seguros)
// ----------------------------------------------------------------------------
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'cdn.jsdelivr.net'],  // Bootstrap CDN
        styleSrc: ["'self'", 'cdn.jsdelivr.net', "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', process.env.R2_PUBLIC_URL].filter(Boolean),
        connectSrc: ["'self'"],
        fontSrc: ["'self'", 'cdn.jsdelivr.net'],
        objectSrc: ["'none'"],
        upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false, // Permite cargar recursos de R2
  })
);

// ----------------------------------------------------------------------------
// CORS
// ----------------------------------------------------------------------------
const allowedOrigins = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim())
  : ['http://localhost:3000'];

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true, // Necesario para cookies httpOnly
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// ----------------------------------------------------------------------------
// Rate limiting global (protege toda la API)
// ----------------------------------------------------------------------------
const globalLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAX) || 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes. Intenta nuevamente más tarde.' },
  skip: (req) => process.env.NODE_ENV === 'test', // No aplicar en tests
});
app.use('/api', globalLimiter);

// ----------------------------------------------------------------------------
// Parsers
// ----------------------------------------------------------------------------
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());

// ----------------------------------------------------------------------------
// Logger HTTP (pino-http)
// ----------------------------------------------------------------------------
if (process.env.NODE_ENV !== 'test') {
  app.use(httpLogger);
}

// ----------------------------------------------------------------------------
// Archivos estáticos
// ----------------------------------------------------------------------------
app.use(express.static(path.join(__dirname, '../public')));

// ----------------------------------------------------------------------------
// Rutas de salud (sin autenticación)
// ----------------------------------------------------------------------------
app.get('/health', async (req, res) => {
  const checks = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
    environment: process.env.NODE_ENV,
    services: {
      database: 'unknown',
      redis: 'unknown',
    },
  };

  try {
    await db.query('SELECT 1');
    checks.services.database = 'ok';
  } catch (err) {
    checks.services.database = 'error';
    checks.status = 'degraded';
  }

  try {
    await redis.ping();
    checks.services.redis = 'ok';
  } catch (err) {
    checks.services.redis = 'error';
    checks.status = 'degraded';
  }

  const statusCode = checks.status === 'ok' ? 200 : 503;
  res.status(statusCode).json(checks);
});

// ----------------------------------------------------------------------------
// Registro de módulos de rutas
// (Se irán habilitando a medida que se implementen)
// ----------------------------------------------------------------------------

// TODO: app.use('/auth', require('./modules/auth/auth.routes'));
// TODO: app.use('/api/organizations', require('./modules/organizations/organizations.routes'));
// TODO: app.use('/api/users', require('./modules/users/users.routes'));
// TODO: app.use('/api/departments', require('./modules/departments/departments.routes'));
// TODO: app.use('/api/mailboxes', require('./modules/mailboxes/mailboxes.routes'));
// TODO: app.use('/api/tickets', require('./modules/tickets/tickets.routes'));
// TODO: app.use('/api/messages', require('./modules/messages/messages.routes'));
// TODO: app.use('/api/attachments', require('./modules/attachments/attachments.routes'));
// TODO: app.use('/email/inbound', require('./email/inbound/inbound.routes'));

// ----------------------------------------------------------------------------
// Manejo de rutas no encontradas (404)
// ----------------------------------------------------------------------------
app.use((req, res) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/email')) {
    return res.status(404).json({ error: 'Endpoint no encontrado.' });
  }
  // Para rutas de vistas, responder con 404 HTML en el futuro
  res.status(404).json({ error: 'Página no encontrada.' });
});

// ----------------------------------------------------------------------------
// Middleware de manejo de errores (siempre al final)
// ----------------------------------------------------------------------------
app.use(errorHandler);

// ----------------------------------------------------------------------------
// Arranque del servidor
// ----------------------------------------------------------------------------
async function start() {
  try {
    // Verificar conexión a base de datos
    await db.query('SELECT 1');
    logger.info('Conexión a PostgreSQL establecida');

    // Verificar conexión a Redis
    await redis.ping();
    logger.info('Conexión a Redis establecida');

    app.listen(PORT, () => {
      logger.info({ port: PORT, env: process.env.NODE_ENV }, 'SupporTA iniciado');
    });
  } catch (err) {
    logger.fatal({ err }, 'Error fatal al iniciar la aplicación');
    process.exit(1);
  }
}

// Iniciar solo si es el módulo principal (no en tests)
if (require.main === module) {
  start();
}

module.exports = app; // Exportar para tests con supertest
