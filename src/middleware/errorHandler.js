'use strict';

const logger = require('../utils/logger');

// ----------------------------------------------------------------------------
// Clases de errores del dominio
// ----------------------------------------------------------------------------
// Extender Error con un statusCode permite lanzar errores desde cualquier
// capa (service, controller) y que el handler los mapee al código HTTP correcto.
// ----------------------------------------------------------------------------

class AppError extends Error {
  constructor(message, statusCode = 500, code = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code; // Código interno (ej: 'TICKET_NOT_FOUND', 'FORBIDDEN')
    this.isOperational = true; // Error esperado, no un bug
    Error.captureStackTrace(this, this.constructor);
  }
}

class NotFoundError extends AppError {
  constructor(message = 'Recurso no encontrado') {
    super(message, 404, 'NOT_FOUND');
  }
}

class ValidationError extends AppError {
  constructor(message = 'Datos inválidos', details = null) {
    super(message, 422, 'VALIDATION_ERROR');
    this.details = details; // Errores de Joi, por ejemplo
  }
}

class AuthenticationError extends AppError {
  constructor(message = 'No autenticado') {
    super(message, 401, 'UNAUTHENTICATED');
  }
}

class AuthorizationError extends AppError {
  constructor(message = 'Sin permisos para realizar esta acción') {
    super(message, 403, 'FORBIDDEN');
  }
}

class ConflictError extends AppError {
  constructor(message = 'Conflicto con el estado actual') {
    super(message, 409, 'CONFLICT');
  }
}

// ----------------------------------------------------------------------------
// Middleware de manejo de errores
// Express requiere 4 parámetros para reconocer un middleware de errores.
// Se registra SIEMPRE al final de la cadena de middlewares en app.js.
// ----------------------------------------------------------------------------

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // Errores de Joi (validación)
  if (err.isJoi || err.name === 'ValidationError') {
    const details = err.details
      ? err.details.map((d) => ({ field: d.path.join('.'), message: d.message }))
      : null;

    return res.status(422).json({
      error: 'Datos inválidos',
      code: 'VALIDATION_ERROR',
      details,
    });
  }

  // Errores de JWT
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({
      error: 'Token inválido',
      code: 'INVALID_TOKEN',
    });
  }

  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({
      error: 'Token expirado',
      code: 'TOKEN_EXPIRED',
    });
  }

  // Errores de PostgreSQL (pg)
  if (err.code) {
    // Violación de unique constraint
    if (err.code === '23505') {
      return res.status(409).json({
        error: 'Ya existe un registro con esos datos',
        code: 'DUPLICATE_ENTRY',
        detail: process.env.NODE_ENV !== 'production' ? err.detail : undefined,
      });
    }

    // Violación de foreign key
    if (err.code === '23503') {
      return res.status(400).json({
        error: 'Referencia a un recurso que no existe',
        code: 'FOREIGN_KEY_VIOLATION',
      });
    }
  }

  // Errores operacionales propios (AppError y subclases)
  if (err.isOperational) {
    const response = {
      error: err.message,
      code: err.code,
    };

    if (err.details) {
      response.details = err.details;
    }

    return res.status(err.statusCode).json(response);
  }

  // Error inesperado (bug, error de programación)
  // Loggear con stack trace completo
  logger.error(
    {
      err,
      req: {
        method: req.method,
        url: req.url,
        ip: req.ip,
        userId: req.user?.id,
        organizationId: req.user?.organizationId,
      },
    },
    'Error no controlado'
  );

  // En producción, no exponer detalles del error
  const message =
    process.env.NODE_ENV === 'production'
      ? 'Error interno del servidor'
      : err.message;

  return res.status(500).json({
    error: message,
    code: 'INTERNAL_ERROR',
    ...(process.env.NODE_ENV !== 'production' && { stack: err.stack }),
  });
}

module.exports = errorHandler;
module.exports.AppError = AppError;
module.exports.NotFoundError = NotFoundError;
module.exports.ValidationError = ValidationError;
module.exports.AuthenticationError = AuthenticationError;
module.exports.AuthorizationError = AuthorizationError;
module.exports.ConflictError = ConflictError;
