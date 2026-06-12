# SupporTA — Decisiones de Seguridad

**Versión:** 1.0  
**Fecha:** 2026-06-11  
**Alcance:** v1 (MVP Comercial)  
**Estado:** Aprobado — base para implementación

---

## Filosofía de Seguridad

SupporTA sigue el principio de **defensa en profundidad**: múltiples capas de protección independientes. Si una capa falla, las demás siguen protegiendo el sistema. No existe un único punto de seguridad — cada capa asume que las otras pueden fallar.

Las decisiones de seguridad se toman priorizando:
1. Protección de datos de los tenants (aislamiento absoluto).
2. Protección de los requirentes (personas que interactúan sin cuenta).
3. Simplicidad operacional — una medida de seguridad que nadie entiende no se aplica correctamente.

---

## 1. Autenticación

### 1.1 SSO exclusivo, sin contraseñas

**Decisión:** No existe login por contraseña en SupporTA. El único método de autenticación para usuarios con cuenta es OAuth 2.0 con Microsoft o Google.

**Por qué:** Las contraseñas son el vector de ataque más común. Eliminarlas elimina: fuerza bruta, credential stuffing, contraseñas débiles, recuperación de contraseña insegura y almacenamiento de hashes. Microsoft y Google ya resuelven estos problemas por nosotros.

**Implicancia:** Si un tenant no usa Microsoft 365 ni Google Workspace, no puede usar SupporTA en v1. Es una restricción aceptada — las PyMEs objetivo casi universalmente usan uno de los dos.

---

### 1.2 JWT de vida corta + Refresh Token

**Decisión:**
- JWT interno: vida útil de **1 hora**.
- Refresh token: vida útil de **30 días**, almacenado en Redis con posibilidad de revocación.

**Por qué:** Un JWT robado es válido hasta que expira. Con vida de 1 hora, la ventana de ataque es corta. El refresh token permite sesiones largas sin comprometer la seguridad.

**Implementación:**
```
JWT payload:
{
  "sub": "user-uuid",
  "org": "organization-uuid",
  "role": "technician",
  "scope": null,
  "depts": ["uuid-1", "uuid-2"],
  "exp": 1718100000
}
```

**Lo que NO va en el JWT:** email, nombre, datos personales. Solo identificadores y permisos mínimos necesarios.

---

### 1.3 JWT en cookie httpOnly, no en localStorage

**Decisión:** El JWT se almacena en una cookie con flags `httpOnly`, `Secure` y `SameSite=Strict`.

**Por qué:** `localStorage` es accesible desde JavaScript — cualquier script XSS puede robar el token. Una cookie `httpOnly` no es accesible desde JS, solo el navegador la envía automáticamente en cada request.

```
Set-Cookie: session=<jwt>; HttpOnly; Secure; SameSite=Strict; Path=/
```

---

### 1.4 Invalidación de Refresh Token en logout

**Decisión:** Al cerrar sesión, el refresh token se marca como revocado en Redis (`revoked_at = NOW()`). No basta con borrar la cookie del navegador.

**Por qué:** Si alguien copió el refresh token antes del logout (ej: desde un equipo compartido), seguiría pudiendo renovar el JWT indefinidamente. La revocación en servidor corta eso.

---

### 1.5 Hash del Refresh Token en base de datos

**Decisión:** En la tabla `refresh_tokens` se almacena el hash SHA-256 del token, nunca el valor en claro.

**Por qué:** Si la base de datos es comprometida, el atacante obtiene hashes, no tokens válidos. El token real solo existe en la cookie del usuario.

---

## 2. Autorización y Aislamiento de Tenant

### 2.1 Middleware de tenant en cada request

**Decisión:** Todo request autenticado pasa por un middleware que extrae el `organization_id` del JWT y lo inyecta en `req.tenant`. Ninguna lógica de negocio recibe datos sin este contexto.

**Implementación:**
```javascript
// middleware/tenant.js
function tenantMiddleware(req, res, next) {
    req.tenant = {
        id: req.user.organization_id  // extraído del JWT verificado
    };
    next();
}
```

---

### 2.2 Query builder con organization_id obligatorio

**Decisión:** Toda query a tablas de tenant pasa por `utils/queryBuilder.js`, que inyecta automáticamente el filtro `WHERE organization_id = $n`.

**Por qué:** Un desarrollador que olvida el filtro en una query expone datos de todos los tenants. El query builder hace imposible olvidarlo — si no se pasa `organization_id`, la query falla en desarrollo.

```javascript
// Ejemplo de uso
const tickets = await db.findMany('tickets', {
    where: { status: 'open' },
    tenant: req.tenant.id  // obligatorio — el builder lo inyecta en WHERE
});

// Query generada internamente:
// SELECT * FROM tickets WHERE organization_id = $1 AND status = $2
```

---

### 2.3 RBAC por middleware en cada ruta

**Decisión:** Cada ruta declara explícitamente qué roles pueden acceder. El middleware RBAC verifica antes de ejecutar cualquier lógica.

```javascript
// Ejemplo de declaración de ruta
router.patch(
    '/tickets/:id/assign',
    authenticate,           // verifica JWT
    requireRole(['supervisor', 'admin']),  // verifica rol
    tenantMiddleware,       // inyecta tenant
    ticketController.assign
);
```

**Verificaciones adicionales en lógica de negocio:**
- Técnico solo actúa en tickets de sus departamentos.
- Supervisor con `scope: department` solo ve métricas de sus departamentos.
- Plantillas de tickets internos solo son editables por su creador.

---

### 2.4 Verificación de pertenencia al tenant en cada operación

**Decisión:** Antes de cualquier operación sobre un recurso (ticket, usuario, departamento), se verifica que pertenezca al tenant del usuario autenticado, incluso si el ID es válido en otra organización.

**Por qué:** Sin esta verificación, un atacante con JWT válido de Empresa A podría operar sobre recursos de Empresa B conociendo sus UUIDs.

```javascript
// Ejemplo: técnico intenta ver ticket de otra organización
GET /api/v1/tickets/uuid-de-empresa-b

// El sistema busca: SELECT * FROM tickets WHERE id = $1 AND organization_id = $2
// Si no existe (o pertenece a otro tenant): 404 NOT_FOUND
// Nunca: 403 FORBIDDEN (no confirmamos que el recurso existe)
```

**Nota importante:** Los errores siempre retornan `404 NOT_FOUND`, nunca `403 FORBIDDEN`, para recursos de otros tenants. Esto evita que un atacante confirme la existencia de recursos en otros tenants.

---

## 3. Seguridad en Comunicaciones

### 3.1 HTTPS obligatorio

**Decisión:** Todo el tráfico es HTTPS. El reverse proxy (Caddy o Nginx) maneja TLS y redirige HTTP → HTTPS automáticamente. No existe acceso HTTP en producción.

**Caddy** es la opción recomendada para este proyecto porque gestiona certificados Let's Encrypt automáticamente sin configuración adicional.

---

### 3.2 Headers de seguridad HTTP

**Decisión:** El middleware `helmet` se aplica globalmente en Express para configurar headers de seguridad.

```javascript
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "https://cdn.jsdelivr.net"],  // Bootstrap CDN
            imgSrc: ["'self'", "data:", "https://r2.suppor.ta"],
            connectSrc: ["'self'"]
        }
    },
    hsts: { maxAge: 31536000, includeSubDomains: true },
    referrerPolicy: { policy: 'same-origin' }
}));
```

**Headers resultantes:**
- `Strict-Transport-Security` — fuerza HTTPS por 1 año.
- `X-Frame-Options: DENY` — previene clickjacking.
- `X-Content-Type-Options: nosniff` — previene MIME sniffing.
- `Content-Security-Policy` — restringe orígenes de scripts y recursos.

---

### 3.3 Validación de firma del webhook de Postmark

**Decisión:** El endpoint `POST /email/inbound` verifica la firma HMAC enviada por Postmark antes de procesar cualquier email.

**Por qué:** Sin esta verificación, cualquiera podría enviar requests falsos al endpoint y crear tickets fraudulentos.

```javascript
function verifyPostmarkSignature(req, res, next) {
    const signature = req.headers['x-postmark-signature'];
    const expected = crypto
        .createHmac('sha256', process.env.EMAIL_WEBHOOK_SECRET)
        .update(JSON.stringify(req.body))
        .digest('hex');

    if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
        return res.status(401).json({ error: 'Invalid webhook signature' });
    }
    next();
}
```

**`timingSafeEqual`:** Previene ataques de timing — comparar strings con `===` puede filtrar información sobre cuántos caracteres coinciden.

---

## 4. Seguridad en Inputs

### 4.1 Validación con Joi en todos los endpoints

**Decisión:** Cada endpoint que recibe datos tiene un schema Joi que valida tipos, formatos, longitudes y valores permitidos antes de ejecutar cualquier lógica.

```javascript
const createMessageSchema = Joi.object({
    type: Joi.string().valid('public', 'internal').required(),
    body: Joi.string().min(1).max(10000).required()
});
```

**Si la validación falla:** `400 VALIDATION_ERROR` con detalle de qué campo falló. Nunca llega a la base de datos.

---

### 4.2 Queries parametrizadas, nunca interpolación de strings

**Decisión:** Toda interacción con PostgreSQL usa queries parametrizadas. Está prohibido construir queries con concatenación de strings o template literals con datos del usuario.

```javascript
// ✅ Correcto
const result = await db.query(
    'SELECT * FROM tickets WHERE id = $1 AND organization_id = $2',
    [ticketId, req.tenant.id]
);

// ❌ Prohibido — SQL injection
const result = await db.query(
    `SELECT * FROM tickets WHERE id = '${ticketId}'`
);
```

---

### 4.3 Sanitización contra XSS en contenido HTML

**Decisión:** El cuerpo de mensajes y plantillas de email que contengan HTML se sanitizan con `DOMPurify` (server-side) antes de almacenarse y antes de renderizarse.

**Por qué:** Un técnico o requirente podría intentar inyectar scripts en el cuerpo de un mensaje que luego se renderiza en el panel de otro técnico.

---

## 5. Seguridad en Archivos

### 5.1 Validación de tipo de archivo por contenido, no por extensión

**Decisión:** El tipo de archivo se verifica leyendo los primeros bytes (magic bytes / file signature), no confiando en la extensión del nombre.

**Por qué:** Un atacante puede renombrar `malware.exe` a `reporte.pdf`. Los magic bytes no mienten.

```javascript
// Tipos permitidos con sus magic bytes
const ALLOWED_TYPES = {
    'application/pdf':  [0x25, 0x50, 0x44, 0x46],  // %PDF
    'image/jpeg':       [0xFF, 0xD8, 0xFF],
    'image/png':        [0x89, 0x50, 0x4E, 0x47],
    // ... etc
};
```

---

### 5.2 URLs firmadas temporales para descarga

**Decisión:** Los archivos en Cloudflare R2 nunca son públicos. Para descargar un adjunto, el backend genera una URL firmada con expiración de 15 minutos.

**Por qué:** Si alguien obtiene la URL de un adjunto, solo la puede usar durante 15 minutos. Además, la URL no revela la estructura interna del bucket R2.

---

### 5.3 Clave R2 con prefijo de tenant

**Decisión:** Todos los archivos se almacenan con la clave `{organization_id}/{ticket_id}/{uuid}.{ext}`.

**Por qué:** Organización lógica por tenant y por ticket. Facilita limpieza futura si un tenant elimina su cuenta. Imposibilita acceso cruzado entre tenants incluso a nivel de R2.

---

### 5.4 Archivos adjuntos de emails entrantes escaneados en tamaño

**Decisión:** Los adjuntos que llegan por email se validan en tamaño antes de subirse a R2. Si superan el límite configurado del tenant, se descartan con registro en el log del ticket.

---

## 6. Seguridad del Token de Seguimiento

### 6.1 Token criptográficamente aleatorio

**Decisión:** El `tracking_token` se genera con `crypto.randomBytes(32).toString('hex')` — 64 caracteres hexadecimales de entropía real.

**Por qué:** Un token predecible (ej: basado en el ID del ticket) permite que alguien enumere y acceda a tickets ajenos.

```javascript
// utils/tokenGenerator.js
const crypto = require('crypto');

function generateTrackingToken() {
    return crypto.randomBytes(32).toString('hex');
}
```

---

### 6.2 Rate limiting en endpoint público de tracking

**Decisión:** El endpoint `/track/:token` tiene rate limiting estricto por IP: máximo 30 requests por minuto.

**Por qué:** Sin rate limiting, un atacante puede hacer fuerza bruta sobre tokens de seguimiento, aunque la entropía alta lo hace impráctical, el rate limiting añade una capa adicional.

---

## 7. Rate Limiting General

**Decisión:** Rate limiting por IP en todos los endpoints usando `express-rate-limit`.

| Endpoint | Límite |
|---|---|
| `/auth/*` | 10 requests / 15 minutos |
| `/api/v1/*` (autenticado) | 300 requests / minuto |
| `/track/:token` | 30 requests / minuto |
| `/email/inbound` | 100 requests / minuto (Postmark tiene IPs conocidas) |

**Por qué el límite de auth es tan estricto:** Es el endpoint más sensible. 10 intentos en 15 minutos es más que suficiente para uso legítimo y hace inviable cualquier ataque automatizado.

---

## 8. Secretos y Variables de Entorno

### 8.1 Ningún secreto en el código fuente

**Decisión:** Todas las credenciales, claves y secretos viven en variables de entorno. El repositorio incluye `.env.example` con nombres pero sin valores. `.env` está en `.gitignore`.

---

### 8.2 Rotación de secretos

**Decisión:** En caso de compromiso sospechoso:
- **JWT_SECRET:** Rotar invalida todos los JWT activos instantáneamente. Todos los usuarios deben re-autenticarse.
- **Refresh tokens:** Rotar `JWT_SECRET` también invalida los refresh tokens (están firmados con el mismo secreto).
- **Postmark webhook secret:** Rotar en el dashboard de Postmark y actualizar variable de entorno.
- **R2 keys:** Rotar en el dashboard de Cloudflare R2.

---

## 9. Privacidad de Datos

### 9.1 Identidad del técnico configurable

**Decisión:** El admin del tenant decide si los requirentes ven el nombre del técnico que los atiende (`show_technician_identity`). Default: desactivado.

**Casos de uso para desactivar:** Tickets de RRHH (altas, bajas, desvinculaciones), tickets confidenciales donde la empresa no quiere que los empleados sepan quién procesó su solicitud.

---

### 9.2 Comentarios internos nunca expuestos

**Decisión:** Los mensajes de tipo `internal` nunca aparecen en:
- El endpoint público `/api/v1/track/:token`.
- Los emails enviados al requirente.
- El log visible al requirente.

Esta regla se aplica en cada query que construye la vista del requirente — no es solo una decisión de UI.

---

### 9.3 Historial de tickets no eliminable

**Decisión:** La tabla `ticket_history` es de solo inserción. No existen endpoints para editar o eliminar registros del historial. Ni el admin puede hacerlo.

**Por qué:** El historial es el registro de auditoría del sistema. En contextos laborales (despidos, reclamos, auditorías internas), puede tener valor legal.

---

## 10. Consideraciones para Producción

| Acción | Cuándo |
|---|---|
| Revisar logs de acceso por anomalías | Semanalmente |
| Rotar JWT_SECRET | Cada 6 meses o ante sospecha de compromiso |
| Actualizar dependencias npm | Mensualmente (`npm audit`) |
| Revisar permisos de R2 bucket | Al incorporar nuevos colaboradores |
| Backup de PostgreSQL | Diariamente (automático en Neon/Railway) |
| Revisar rate limit logs | Si hay alertas de tráfico inusual |

---

*Este documento debe revisarse ante cualquier cambio de infraestructura, incorporación de nuevos proveedores o incidente de seguridad. Registrar cambios en `docs/DECISIONS.md`.*
