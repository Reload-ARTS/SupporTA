'use strict';

const nodemailer = require('nodemailer');
const logger = require('../utils/logger');

// ----------------------------------------------------------------------------
// Cliente de email saliente — Postmark
// ----------------------------------------------------------------------------
// Postmark es el proveedor de email transaccional de SupporTA.
// En desarrollo se puede usar una cuenta de prueba de Postmark o
// redirigir a Ethereal (SMTP fake) configurando MAILER_MODE=test.
// ----------------------------------------------------------------------------

const MAILER_MODE = process.env.MAILER_MODE || 'postmark';

// Transportes disponibles
let transporter;

function getTransporter() {
  if (transporter) return transporter;

  if (MAILER_MODE === 'test' || process.env.NODE_ENV === 'test') {
    // Ethereal: SMTP falso que captura emails en ethereal.email
    // Solo para testing — los emails no se envían realmente
    transporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      auth: {
        user: process.env.ETHEREAL_USER || 'test@ethereal.email',
        pass: process.env.ETHEREAL_PASS || 'testpassword',
      },
    });
    logger.info('Mailer: usando Ethereal (modo test)');
    return transporter;
  }

  // Postmark via SMTP
  transporter = nodemailer.createTransport({
    host: 'smtp.postmarkapp.com',
    port: 587,
    secure: false, // STARTTLS
    auth: {
      user: process.env.POSTMARK_SERVER_TOKEN,
      pass: process.env.POSTMARK_SERVER_TOKEN,
    },
  });

  logger.info('Mailer: usando Postmark');
  return transporter;
}

// ----------------------------------------------------------------------------
// Función principal de envío
// ----------------------------------------------------------------------------

/**
 * Envía un email transaccional.
 * @param {Object} options
 * @param {string} options.to — Destinatario
 * @param {string} options.subject — Asunto
 * @param {string} options.html — Cuerpo en HTML
 * @param {string} [options.text] — Cuerpo en texto plano (fallback)
 * @param {string} [options.replyTo] — Reply-To (útil para tickets)
 * @param {Object[]} [options.attachments] — Adjuntos nodemailer
 * @returns {Promise<Object>} — Info del mensaje enviado
 */
async function sendMail({ to, subject, html, text, replyTo, attachments }) {
  const transport = getTransporter();

  const from = process.env.POSTMARK_FROM_ADDRESS
    ? `"${process.env.POSTMARK_FROM_NAME || 'SupporTA'}" <${process.env.POSTMARK_FROM_ADDRESS}>`
    : '"SupporTA" <soporte@suppor-ta.com>';

  const mailOptions = {
    from,
    to,
    subject,
    html,
    text: text || stripHtml(html),
    replyTo,
    attachments,
  };

  try {
    const info = await transport.sendMail(mailOptions);
    logger.info({ to, subject, messageId: info.messageId }, 'Email enviado');
    return info;
  } catch (err) {
    logger.error({ err, to, subject }, 'Error al enviar email');
    throw err;
  }
}

/**
 * Extrae texto plano de HTML de forma básica.
 * Para el fallback text/ de los emails.
 */
function stripHtml(html) {
  if (!html) return '';
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ----------------------------------------------------------------------------
// Templates de email comunes
// Cada módulo puede definir sus propios templates, pero estos son los base.
// ----------------------------------------------------------------------------

/**
 * Envuelve contenido en el layout base del email.
 * @param {string} content — HTML del cuerpo del mensaje
 * @returns {string}
 */
function emailLayout(content) {
  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #333; margin: 0; padding: 0; background: #f5f5f5; }
    .container { max-width: 600px; margin: 24px auto; background: white; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
    .header { background: #1a56db; padding: 24px; text-align: center; }
    .header h1 { color: white; margin: 0; font-size: 20px; font-weight: 600; }
    .body { padding: 32px; }
    .footer { background: #f9fafb; padding: 16px 32px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; }
    .btn { display: inline-block; padding: 10px 20px; background: #1a56db; color: white; text-decoration: none; border-radius: 6px; font-weight: 500; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>SupporTA</h1>
    </div>
    <div class="body">
      ${content}
    </div>
    <div class="footer">
      Este es un mensaje automático del sistema de soporte. Por favor, no responda directamente a este email si no es una consulta de soporte.
    </div>
  </div>
</body>
</html>`;
}

module.exports = {
  sendMail,
  emailLayout,
};
