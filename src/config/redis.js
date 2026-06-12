'use strict';

const { createClient } = require('redis');
const logger = require('../utils/logger');

// ----------------------------------------------------------------------------
// Cliente Redis
// ----------------------------------------------------------------------------
// Usos en SupporTA:
//   - Almacenamiento de refresh tokens (con TTL = expiración del token)
//   - Lista negra de tokens revocados al hacer logout
//   - Caché de datos frecuentes (configuración de org, departamentos)
// ----------------------------------------------------------------------------

const client = createClient({
  url: process.env.REDIS_URL || 'redis://localhost:6379',
  socket: {
    reconnectStrategy: (retries) => {
      if (retries > 10) {
        logger.error('Redis: demasiados intentos de reconexión, abortando');
        return new Error('Redis no disponible');
      }
      // Espera exponencial: 100ms, 200ms, 400ms, ... (máx 3s)
      const delay = Math.min(retries * 100, 3000);
      logger.warn({ retries, delay }, 'Redis: intentando reconectar');
      return delay;
    },
  },
});

client.on('error', (err) => {
  logger.error({ err }, 'Error en cliente Redis');
});

client.on('connect', () => {
  logger.info('Redis: conexión establecida');
});

client.on('reconnecting', () => {
  logger.warn('Redis: reconectando...');
});

// Conectar al iniciar (la conexión es lazy por defecto en redis v4)
client.connect().catch((err) => {
  logger.fatal({ err }, 'Redis: no se pudo establecer conexión inicial');
});

// ----------------------------------------------------------------------------
// Helpers semánticos para el dominio de SupporTA
// ----------------------------------------------------------------------------

const PREFIXES = {
  REFRESH_TOKEN: 'rt:',      // rt:<userId>:<tokenId>
  TOKEN_BLACKLIST: 'bl:',    // bl:<jti>
  ORG_CONFIG: 'org:cfg:',    // org:cfg:<organizationId>
};

/**
 * Guarda un refresh token con su TTL.
 * @param {string} userId
 * @param {string} tokenId — ID único del token (para revocación individual)
 * @param {string} tokenHash — Hash del token (no el token en claro)
 * @param {number} ttlSeconds
 */
async function saveRefreshToken(userId, tokenId, tokenHash, ttlSeconds) {
  const key = `${PREFIXES.REFRESH_TOKEN}${userId}:${tokenId}`;
  await client.set(key, tokenHash, { EX: ttlSeconds });
}

/**
 * Obtiene el hash de un refresh token almacenado.
 * @param {string} userId
 * @param {string} tokenId
 * @returns {Promise<string|null>}
 */
async function getRefreshToken(userId, tokenId) {
  const key = `${PREFIXES.REFRESH_TOKEN}${userId}:${tokenId}`;
  return client.get(key);
}

/**
 * Elimina un refresh token específico (logout de un dispositivo).
 * @param {string} userId
 * @param {string} tokenId
 */
async function deleteRefreshToken(userId, tokenId) {
  const key = `${PREFIXES.REFRESH_TOKEN}${userId}:${tokenId}`;
  await client.del(key);
}

/**
 * Elimina todos los refresh tokens de un usuario (logout de todos los dispositivos).
 * @param {string} userId
 */
async function deleteAllRefreshTokens(userId) {
  const pattern = `${PREFIXES.REFRESH_TOKEN}${userId}:*`;
  const keys = await client.keys(pattern);
  if (keys.length > 0) {
    await client.del(keys);
  }
}

/**
 * Agrega un JWT a la lista negra hasta que expire.
 * Se usa cuando el usuario hace logout para invalidar el access token activo.
 * @param {string} jti — JWT ID (claim 'jti' del token)
 * @param {number} ttlSeconds — Tiempo hasta que expire el token
 */
async function blacklistToken(jti, ttlSeconds) {
  const key = `${PREFIXES.TOKEN_BLACKLIST}${jti}`;
  await client.set(key, '1', { EX: ttlSeconds });
}

/**
 * Verifica si un JWT está en la lista negra.
 * @param {string} jti
 * @returns {Promise<boolean>}
 */
async function isTokenBlacklisted(jti) {
  const key = `${PREFIXES.TOKEN_BLACKLIST}${jti}`;
  const result = await client.get(key);
  return result !== null;
}

module.exports = {
  // Cliente raw (para casos excepcionales o health check)
  ping: () => client.ping(),
  client,

  // Helpers de refresh tokens
  saveRefreshToken,
  getRefreshToken,
  deleteRefreshToken,
  deleteAllRefreshTokens,

  // Helpers de blacklist
  blacklistToken,
  isTokenBlacklisted,

  PREFIXES,
};
