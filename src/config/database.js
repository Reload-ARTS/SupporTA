'use strict';

const { Pool } = require('pg');
const logger = require('../utils/logger');

// ----------------------------------------------------------------------------
// Configuración del pool de conexiones
// ----------------------------------------------------------------------------
// Se usa DATABASE_URL en producción (Railway, Hetzner) o variables individuales
// en desarrollo local.
// ----------------------------------------------------------------------------

const poolConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl:
        process.env.NODE_ENV === 'production'
          ? { rejectUnauthorized: false } // Requerido en Railway
          : false,
    }
  : {
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT) || 5432,
      database: process.env.DB_NAME || 'suppor_ta',
      user: process.env.DB_USER || 'suppor_ta_user',
      password: process.env.DB_PASSWORD,
      min: parseInt(process.env.DB_POOL_MIN) || 2,
      max: parseInt(process.env.DB_POOL_MAX) || 10,
    };

const pool = new Pool(poolConfig);

// Loggear errores del pool que no tienen un handler específico
// (ej: conexión caída mientras el pool está idle)
pool.on('error', (err) => {
  logger.error({ err }, 'Error inesperado en cliente idle del pool de PostgreSQL');
});

// ----------------------------------------------------------------------------
// Helpers de query
// ----------------------------------------------------------------------------

/**
 * Ejecuta una query simple.
 * @param {string} text — Query SQL con placeholders ($1, $2, ...)
 * @param {Array} [params] — Parámetros para la query
 * @returns {Promise<import('pg').QueryResult>}
 */
async function query(text, params) {
  const start = Date.now();
  const result = await pool.query(text, params);
  const duration = Date.now() - start;

  if (process.env.NODE_ENV === 'development') {
    logger.debug({ query: text, duration, rows: result.rowCount }, 'Query ejecutada');
  }

  return result;
}

/**
 * Obtiene un cliente del pool para operaciones transaccionales.
 * SIEMPRE usar en un bloque try/finally para liberar el cliente.
 *
 * @example
 * const client = await db.getClient();
 * try {
 *   await client.query('BEGIN');
 *   await client.query('INSERT INTO ...', [...]);
 *   await client.query('COMMIT');
 * } catch (err) {
 *   await client.query('ROLLBACK');
 *   throw err;
 * } finally {
 *   client.release();
 * }
 *
 * @returns {Promise<import('pg').PoolClient>}
 */
async function getClient() {
  const client = await pool.connect();

  // Envolver release() para loggear si el cliente estuvo demasiado tiempo checado
  const originalRelease = client.release.bind(client);
  const checkoutTime = Date.now();

  client.release = () => {
    const holdDuration = Date.now() - checkoutTime;
    if (holdDuration > 5000) {
      logger.warn(
        { holdDuration },
        'Cliente de DB retenido más de 5 segundos — posible conexión no liberada'
      );
    }
    return originalRelease();
  };

  return client;
}

/**
 * Ejecuta un conjunto de operaciones dentro de una transacción.
 * Hace commit automático en éxito, rollback automático en error.
 *
 * @param {Function} fn — Función async que recibe el cliente de transacción
 * @returns {Promise<any>} — Lo que retorne fn()
 *
 * @example
 * const result = await db.transaction(async (client) => {
 *   const { rows } = await client.query('INSERT INTO tickets ... RETURNING *');
 *   await client.query('INSERT INTO ticket_history ...', [...]);
 *   return rows[0];
 * });
 */
async function transaction(fn) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  query,
  getClient,
  transaction,
  pool, // Expuesto para casos excepcionales (ej: health check, migraciones)
};
