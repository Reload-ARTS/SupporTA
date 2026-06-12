'use strict';

const pino = require('pino');
const pinoHttp = require('pino-http');

// ----------------------------------------------------------------------------
// Logger principal — Pino
// ----------------------------------------------------------------------------
// Pino es el logger más rápido disponible para Node.js.
// En desarrollo usa pino-pretty para output legible en la consola.
// En producción emite JSON estructurado, ideal para ingestores de logs
// (Datadog, Loki, CloudWatch, etc.)
// ----------------------------------------------------------------------------

const isDev = process.env.NODE_ENV !== 'production';
const isTest = process.env.NODE_ENV === 'test';

const logger = pino({
  level: process.env.LOG_LEVEL || (isDev ? 'debug' : 'info'),

  // En test, silenciar logs para no ensuciar la salida de jest
  enabled: !isTest,

  transport: isDev
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'HH:MM:ss',
          ignore: 'pid,hostname',
          messageFormat: '{msg}',
        },
      }
    : undefined,

  // Serializers para objetos comunes
  serializers: {
    err: pino.stdSerializers.err,
    req: pino.stdSerializers.req,
    res: pino.stdSerializers.res,
  },

  // Campos base en todos los logs
  base: {
    app: 'suppor-ta',
    env: process.env.NODE_ENV,
  },

  // Timestamp en ISO 8601
  timestamp: pino.stdTimeFunctions.isoTime,

  // Redactar campos sensibles para que no aparezcan en los logs
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'body.password',
      'body.token',
      'body.refreshToken',
    ],
    censor: '[REDACTED]',
  },
});

// ----------------------------------------------------------------------------
// Logger HTTP (middleware Express con pino-http)
// ----------------------------------------------------------------------------
// Loggea automáticamente cada request con su duración y status code.
// Se monta en app.js como middleware.
// ----------------------------------------------------------------------------

const httpLogger = pinoHttp({
  logger,

  // No loggear el endpoint de health check para evitar ruido
  autoLogging: {
    ignore: (req) => req.url === '/health',
  },

  // Nivel de log según status code
  customLogLevel: (req, res, err) => {
    if (res.statusCode >= 500 || err) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },

  // Mensaje personalizado
  customSuccessMessage: (req, res) => {
    return `${req.method} ${req.url} → ${res.statusCode}`;
  },

  customErrorMessage: (req, res, err) => {
    return `${req.method} ${req.url} → ${res.statusCode} — ${err.message}`;
  },
});

module.exports = logger;
module.exports.httpLogger = httpLogger;
