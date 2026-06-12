'use strict';

const { S3Client, DeleteObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const path = require('path');
const fs = require('fs');
const logger = require('../utils/logger');

// ----------------------------------------------------------------------------
// Adaptador de almacenamiento
// ----------------------------------------------------------------------------
// Soporta dos proveedores configurables via STORAGE_PROVIDER:
//   'r2'    — Cloudflare R2 (API compatible con S3)
//   'local' — Sistema de archivos local (on-premise o desarrollo sin R2)
//
// La interfaz es idéntica para ambos proveedores, lo que permite cambiar
// el backend sin modificar el código de los módulos que usan storage.
// ----------------------------------------------------------------------------

const PROVIDER = process.env.STORAGE_PROVIDER || 'r2';

// --- Proveedor R2 (Cloudflare) ---

let s3Client = null;

function getS3Client() {
  if (!s3Client) {
    s3Client = new S3Client({
      region: 'auto', // Cloudflare R2 usa 'auto'
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      },
    });
  }
  return s3Client;
}

// --- Proveedor Local ---

const LOCAL_UPLOAD_PATH = process.env.STORAGE_LOCAL_PATH || path.join(process.cwd(), 'uploads');

function ensureLocalDir(filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// ----------------------------------------------------------------------------
// Interfaz pública del adaptador
// ----------------------------------------------------------------------------

/**
 * Sube un archivo al proveedor configurado.
 * @param {Object} options
 * @param {string} options.key — Ruta/nombre del archivo en el bucket (ej: 'org-uuid/ticket-uuid/archivo.pdf')
 * @param {Buffer|Stream} options.body — Contenido del archivo
 * @param {string} options.contentType — MIME type del archivo
 * @param {Object} [options.metadata] — Metadatos adicionales (opcional)
 * @returns {Promise<{ key: string, url: string }>}
 */
async function upload({ key, body, contentType, metadata = {} }) {
  if (PROVIDER === 'local') {
    const fullPath = path.join(LOCAL_UPLOAD_PATH, key);
    ensureLocalDir(fullPath);
    await fs.promises.writeFile(fullPath, body);
    const url = `${process.env.STORAGE_LOCAL_URL || 'http://localhost:3000/uploads'}/${key}`;
    logger.debug({ key, provider: 'local' }, 'Archivo subido');
    return { key, url };
  }

  // R2
  const { PutObjectCommand } = require('@aws-sdk/client-s3');
  const command = new PutObjectCommand({
    Bucket: process.env.R2_BUCKET_NAME,
    Key: key,
    Body: body,
    ContentType: contentType,
    Metadata: metadata,
  });

  await getS3Client().send(command);
  const url = `${process.env.R2_PUBLIC_URL}/${key}`;
  logger.debug({ key, provider: 'r2' }, 'Archivo subido a R2');
  return { key, url };
}

/**
 * Elimina un archivo del proveedor configurado.
 * @param {string} key — Ruta/nombre del archivo
 * @returns {Promise<void>}
 */
async function remove(key) {
  if (PROVIDER === 'local') {
    const fullPath = path.join(LOCAL_UPLOAD_PATH, key);
    try {
      await fs.promises.unlink(fullPath);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err; // Ignorar si ya no existe
    }
    logger.debug({ key, provider: 'local' }, 'Archivo eliminado');
    return;
  }

  // R2
  const command = new DeleteObjectCommand({
    Bucket: process.env.R2_BUCKET_NAME,
    Key: key,
  });
  await getS3Client().send(command);
  logger.debug({ key, provider: 'r2' }, 'Archivo eliminado de R2');
}

/**
 * Genera una URL firmada para acceso temporal a un archivo privado.
 * Útil para adjuntos que no son públicos.
 * @param {string} key — Ruta/nombre del archivo
 * @param {number} [expiresIn=3600] — Segundos hasta que expire la URL
 * @returns {Promise<string>} — URL firmada
 */
async function getSignedDownloadUrl(key, expiresIn = 3600) {
  if (PROVIDER === 'local') {
    // En local, devolver la URL directa (sin firma real)
    return `${process.env.STORAGE_LOCAL_URL || 'http://localhost:3000/uploads'}/${key}`;
  }

  // R2
  const command = new GetObjectCommand({
    Bucket: process.env.R2_BUCKET_NAME,
    Key: key,
  });
  return getSignedUrl(getS3Client(), command, { expiresIn });
}

/**
 * Construye la key de almacenamiento para un adjunto.
 * Organiza los archivos por organización y ticket para facilitar
 * la gestión y el aislamiento multi-tenant.
 * @param {string} organizationId
 * @param {string} ticketId
 * @param {string} fileName
 * @returns {string}
 */
function buildAttachmentKey(organizationId, ticketId, fileName) {
  // Sanitizar el nombre del archivo para evitar path traversal
  const safeName = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const timestamp = Date.now();
  return `attachments/${organizationId}/${ticketId}/${timestamp}_${safeName}`;
}

module.exports = {
  upload,
  remove,
  getSignedDownloadUrl,
  buildAttachmentKey,
  PROVIDER,
};
