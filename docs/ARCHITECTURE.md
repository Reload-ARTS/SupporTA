# SupporTA — Arquitectura del Sistema

**Versión:** 1.0  
**Fecha:** 2026-06-11  
**Alcance:** v1 (MVP Comercial)  
**Estado:** Aprobado — base para implementación

---

## 1. Visión General

SupporTA es un **monolito modular** desplegado en un VPS único. No hay microservicios. La simplicidad operacional es una decisión deliberada para v1: un solo proceso para desplegar, monitorear y escalar verticalmente si es necesario.

La arquitectura soporta multi-tenancy a nivel de datos (una base de datos compartida, aislamiento por `organization_id`) y está diseñada para que agregar capacidades de v2 (SSE, reportes) no requiera cambios estructurales.

```
┌─────────────────────────────────────────────────────────────┐
│                        Internet                             │
└──────────────┬──────────────────────────┬───────────────────┘
               │ HTTPS                    │ SMTP entrante
               ▼                          ▼
┌──────────────────────┐     ┌────────────────────────┐
│   Reverse Proxy      │     │   Email Ingestion       │
│   (Nginx / Caddy)    │     │   (SMTP / Webhook)      │
└──────────┬───────────┘     └────────────┬───────────┘
           │                              │
           ▼                              ▼
┌──────────────────────────────────────────────────────────┐
│                    Node.js + Express                      │
│                                                          │
│  ┌─────────────┐  ┌──────────────┐  ┌────────────────┐  │
│  │  API REST   │  │  Auth Module │  │  Email Worker  │  │
│  │  /api/v1    │  │  SSO + JWT   │  │  (procesador)  │  │
│  └─────────────┘  └──────────────┘  └────────────────┘  │
│                                                          │
│  ┌─────────────┐  ┌──────────────┐  ┌────────────────┐  │
│  │  Static     │  │  Job Runner  │  │  Mailer        │  │
│  │  Serving    │  │  (alertas)   │  │  (SMTP salida) │  │
│  └─────────────┘  └──────────────┘  └────────────────┘  │
└────────────────────────────┬─────────────────────────────┘
                             │
              ┌──────────────┼──────────────┐
              ▼              ▼              ▼
     ┌─────────────┐  ┌──────────┐  ┌────────────────┐
     │ PostgreSQL  │  │  Redis   │  │ Cloudflare R2  │
     │  (datos)    │  │ (cache / │  │  (adjuntos)    │
     │             │  │  jobs)   │  │                │
     └─────────────┘  └──────────┘  └────────────────┘
```

---

## 2. Decisiones Arquitectónicas Clave

### 2.1 Monolito modular, no microservicios

**Decisión:** Un único proceso Node.js con módulos internos bien separados.

**Razón:** En v1 con pocos tenants, la complejidad operacional de microservicios supera los beneficios. El código se organiza en módulos (`/modules/tickets`, `/modules/auth`, `/modules/email`, etc.) con interfaces claras entre ellos, lo que permite extraerlos como servicios independientes en el futuro si el volumen lo justifica.

### 2.2 Multi-tenancy por `organization_id`, no por schema/base de datos

**Decisión:** Una sola base de datos PostgreSQL, todas las tablas tienen columna `organization_id`. El aislamiento se garantiza a nivel de aplicación (middleware + queries).

**Razón:** Más simple de operar y mantener en v1. Escala bien hasta cientos de tenants. La alternativa (un schema PostgreSQL por tenant) agrega complejidad de migraciones y gestión de conexiones sin beneficio real a esta escala.

**Compensación:** Requiere disciplina absoluta en el código — ninguna query puede omitir el filtro `organization_id`. Se implementa mediante un helper de query que lo inyecta automáticamente.

### 2.3 Frontend en JS Vanilla + Bootstrap, no SPA framework

**Decisión:** HTML renderizado desde el servidor (Express + template engine) con JS vanilla para interactividad. Bootstrap para componentes UI.

**Razón:** Reduce la complejidad del build pipeline, elimina la necesidad de una API completamente separada para el frontend, y es más fácil de mantener para un equipo pequeño. El panel de helpdesk no requiere la reactividad de React/Vue — es principalmente lectura de listas y formularios.

**Excepción:** Las partes más interactivas del panel (vista de ticket, notificaciones) usan JS vanilla con fetch para actualizaciones parciales sin recargar la página.

### 2.4 Autenticación SSO-only, sin contraseñas

**Decisión:** OAuth 2.0 con Microsoft/Google como único método de login. JWT interno de vida corta + refresh token.

**Razón:** Elimina la gestión de contraseñas (recuperación, rotación, almacenamiento seguro). Las PyMEs con Microsoft 365 o Google Workspace ya tienen SSO disponible. Reduce la superficie de ataque.

### 2.5 Jobs periódicos en proceso, no cola externa

**Decisión:** Los jobs (alertas de inactividad, limpieza) corren dentro del mismo proceso Node.js usando `node-cron`.

**Razón:** Suficiente para v1. Si el volumen crece, se migra a Bull/BullMQ con Redis como broker sin cambiar la lógica de negocio.

---

## 3. Estructura de Directorios

```
suppor-ta/
├── src/
│   ├── app.js                  # Entry point, Express setup
│   ├── config/
│   │   ├── database.js         # Pool de conexiones PostgreSQL
│   │   ├── redis.js            # Cliente Redis
│   │   ├── storage.js          # Cliente Cloudflare R2 (S3)
│   │   └── mailer.js           # Configuración SMTP salida
│   │
│   ├── middleware/
│   │   ├── auth.js             # Verificación JWT
│   │   ├── tenant.js           # Inyección de organization_id en req
│   │   ├── rbac.js             # Control de roles y permisos
│   │   └── errorHandler.js     # Manejo global de errores
│   │
│   ├── modules/
│   │   ├── auth/               # SSO OAuth, emisión JWT, refresh
│   │   ├── organizations/      # CRUD tenant, onboarding
│   │   ├── users/              # Gestión de usuarios, invitaciones
│   │   ├── departments/        # CRUD departamentos, niveles
│   │   ├── mailboxes/          # Buzones de entrada por tenant
│   │   ├── tickets/            # Core: ciclo de vida, derivación
│   │   ├── messages/           # Mensajes públicos e internos
│   │   ├── attachments/        # Upload/download R2
│   │   ├── notifications/      # Campanita, polling
│   │   ├── templates/          # Plantillas de email
│   │   └── jobs/               # Jobs periódicos (alertas, limpieza)
│   │
│   ├── email/
│   │   ├── inbound/            # Parser de emails entrantes
│   │   └── outbound/           # Renderizador y enviador de emails
│   │
│   ├── db/
│   │   ├── migrations/         # Migraciones versionadas (node-pg-migrate)
│   │   └── seeds/              # Datos iniciales para desarrollo
│   │
│   └── utils/
│       ├── queryBuilder.js     # Helper que inyecta organization_id
│       ├── tokenGenerator.js   # Generador de tokens seguros
│       └── logger.js           # Logger estructurado (pino)
│
├── public/                     # Assets estáticos
│   ├── css/
│   ├── js/
│   └── img/
│
├── views/                      # Templates HTML (Nunjucks)
│   ├── layouts/
│   ├── partials/
│   └── pages/
│
├── docs/                       # Documentación del proyecto
├── tests/
│   ├── unit/
│   └── integration/
│
├── .env.example
├── package.json
└── README.md
```

---

## 4. Módulos Internos — Responsabilidades

### 4.1 `modules/auth`
- Manejo del flujo OAuth 2.0 con Microsoft (MSAL) y Google.
- Emisión de JWT interno con claims de tenant y rol.
- Refresh token: almacenado en Redis con TTL, invalidable en logout.
- Middleware de verificación JWT para todas las rutas protegidas.

### 4.2 `modules/tickets`
- Creación de tickets (por email y por técnico interno).
- Máquina de estados: transiciones válidas entre `open`, `in_progress`, `resolved`, `closed`.
- Derivación entre departamentos con log de historial.
- Lógica de reapertura según ventanas configuradas.
- Gestión de tickets internos con plantillas personales.

### 4.3 `email/inbound`
- Recepción de emails vía webhook (Mailgun/Postmark) o servidor SMTP embebido.
- Identificación del buzón destino → departamento destino.
- Detección de respuestas a tickets existentes (por Message-ID o token en asunto).
- Extracción de adjuntos y despacho a `modules/attachments`.
- Creación o actualización de ticket vía `modules/tickets`.

### 4.4 `email/outbound`
- Renderizado de plantillas con variables dinámicas.
- Envío de emails transaccionales: confirmación, respuesta, resolución, derivación.
- Incluye siempre el token de seguimiento en el footer del email.

### 4.5 `modules/jobs`
- Job de alertas de inactividad: corre cada 15 minutos (configurable), consulta tickets `open` sin asignar que superaron el umbral del departamento.
- Job de limpieza: marca tickets como `closed` cuando vence la ventana de reapertura de `resolved` (v2).
- Todos los jobs son idempotentes — si corren dos veces seguidas, no generan efectos duplicados.

### 4.6 `utils/queryBuilder`
- Wrapper sobre el cliente PostgreSQL.
- **Toda query que toca datos de tenant pasa por aquí.**
- Inyecta automáticamente `WHERE organization_id = $n` en selects, updates y deletes.
- Si se detecta una query sin `organization_id` en tablas que lo requieren, lanza error en desarrollo y alerta en producción.

---

## 5. Flujo de Autenticación SSO

```
Usuario hace clic en "Iniciar sesión con Microsoft/Google"
        │
        ▼
Redirect a proveedor OAuth (Microsoft/Google)
        │
        ▼
Usuario autoriza → proveedor redirige a /auth/callback?code=xxx
        │
        ▼
Backend intercambia code por access_token con el proveedor
        │
        ▼
Backend extrae email del perfil OAuth
        │
        ├─ Email no existe en users → rechaza con mensaje claro
        │
        ├─ Usuario desactivado → rechaza con mensaje claro
        │
        ▼
Backend emite:
  - JWT interno (1h) con: user_id, organization_id, role, scope, department_ids
  - Refresh token (30 días) → almacenado en Redis
        │
        ▼
JWT se almacena en httpOnly cookie (no accesible desde JS)
        │
        ▼
Redirect al panel según rol
```

---

## 6. Flujo de Ingesta de Email

```
Email llega al proveedor SMTP (Mailgun/Postmark)
        │
        ▼
Proveedor dispara webhook POST /api/v1/email/inbound
        │
        ▼
Sistema identifica buzón destino por dirección To:
        │
        ├─ Buzón no encontrado → email ignorado (log de error)
        │
        ▼
Sistema detecta si es email nuevo o respuesta a ticket existente
  │
  ├─ Respuesta a ticket existente:
  │     └─ Agrega mensaje al ticket
  │         ├─ Si ticket está resolved/closed dentro de ventana → reabre
  │         └─ Notifica a técnico/supervisor asignado
  │
  └─ Email nuevo:
        └─ Crea ticket en departamento del buzón
            └─ Envía email de confirmación al requirente (si configurado)
```

---

## 7. Flujo de Notificaciones (v1 — Polling)

```
Frontend (panel del técnico/supervisor)
        │
        ▼
Cada 60 segundos: GET /api/v1/notifications?since={last_check}
        │
        ▼
Backend consulta tabla notifications WHERE user_id = X AND read = false
        │
        ▼
Retorna lista de notificaciones no leídas
        │
        ▼
Frontend actualiza campanita con contador
```

En v2, este polling se reemplaza por Server-Sent Events (SSE) — el endpoint cambia pero la estructura de datos de notificaciones no.

---

## 8. Almacenamiento de Archivos

```
Técnico adjunta archivo desde el panel
        │
        ▼
Frontend envía multipart/form-data a POST /api/v1/tickets/:id/attachments
        │
        ▼
Backend valida: tipo de archivo, tamaño, pertenencia al tenant
        │
        ▼
Backend sube archivo a Cloudflare R2
  Clave: {organization_id}/{ticket_id}/{uuid}.{ext}
        │
        ▼
Backend guarda en tabla attachments:
  ticket_id, organization_id, filename, r2_key, size, mime_type, is_public
        │
        ▼
Para descargar: Backend genera URL firmada temporal (15 min) desde R2
  → No se expone la clave R2 directamente al frontend
```

---

## 9. Seguridad en Capas

| Capa | Mecanismo |
|---|---|
| Red | HTTPS obligatorio. Reverse proxy maneja TLS. |
| Autenticación | SSO OAuth 2.0. JWT en httpOnly cookie. |
| Autorización | Middleware RBAC por rol en cada ruta. |
| Aislamiento de tenant | `organization_id` inyectado en toda query via `queryBuilder`. |
| Archivos | URLs firmadas temporales (15 min). Validación de tipo y tamaño. |
| Inputs | Validación con Joi/Zod en cada endpoint. Sanitización contra XSS. |
| Base de datos | Queries parametrizadas (nunca interpolación de strings). |
| Secretos | Variables de entorno. Nunca en código fuente. |

Detalle completo en `docs/SECURITY_DECISIONS.md`.

---

## 10. Dependencias Principales

| Paquete | Uso |
|---|---|
| `express` | Framework HTTP |
| `pg` | Cliente PostgreSQL |
| `node-pg-migrate` | Migraciones de base de datos |
| `redis` | Cliente Redis (refresh tokens, caché) |
| `@aws-sdk/client-s3` | Cliente Cloudflare R2 (compatible S3) |
| `passport` + `passport-microsoft` + `passport-google-oauth20` | SSO OAuth 2.0 |
| `jsonwebtoken` | Emisión y verificación JWT |
| `nunjucks` | Template engine HTML |
| `nodemailer` | Envío de emails SMTP |
| `multer` | Manejo de uploads multipart |
| `node-cron` | Jobs periódicos |
| `joi` | Validación de inputs |
| `pino` | Logger estructurado |
| `helmet` | Headers de seguridad HTTP |
| `dotenv` | Variables de entorno |

---

## 11. Proveedor de Email Elegido: Postmark

**Decisión:** Postmark como proveedor único para email entrante (webhook) y saliente (SMTP/API).

**Razón:** Mejor tasa de entrega del mercado, webhook de ingesta simple y bien documentado, un solo proveedor para entrada y salida. Plan gratuito de 100 emails/mes suficiente para desarrollo y demos de portafolio.

**Cómo funciona:**
1. El dominio configura un registro MX apuntando a Postmark.
2. Postmark recibe los emails entrantes y llama a `POST /api/v1/email/inbound` con el contenido ya parseado (JSON: remitente, asunto, cuerpo, adjuntos).
3. SupporTA valida la firma del webhook (header `X-Postmark-Signature`) y procesa el ticket.

Este patrón es estándar — Zendesk, Freshdesk y Linear lo usan exactamente igual.

---

## 12. Stack Gratuito para Desarrollo y Portafolio

El proyecto completo puede desarrollarse y demostrarse sin costo:

| Servicio | Plan gratuito | Límite |
|---|---|---|
| **Postmark** | 100 emails/mes | Suficiente para desarrollo y demos |
| **Cloudflare R2** | 10 GB + 1M operaciones/mes | Más que suficiente |
| **Railway** | $5 crédito mensual | Corre la app sin pagar |
| **Neon** (PostgreSQL) | Plan gratuito generoso | Alternativa a Railway Postgres |
| **Upstash** (Redis) | 10.000 requests/día | Suficiente para desarrollo |

Costo en producción real solo escala cuando hay tenants activos con volumen real.

---

## 13. Infraestructura de Despliegue

```
┌─────────────────────────────────────────────┐
│                   VPS                        │
│  (Railway o Hetzner, mínimo 2 GB RAM)        │
│                                             │
│  ┌─────────────┐   ┌─────────────────────┐  │
│  │  Caddy /    │   │   Node.js App       │  │
│  │  Nginx      │──▶│   (PM2 cluster)     │  │
│  │  (TLS/proxy)│   │   Puerto 3000       │  │
│  └─────────────┘   └─────────────────────┘  │
│                                             │
│  ┌─────────────┐   ┌─────────────────────┐  │
│  │ PostgreSQL  │   │       Redis         │  │
│  │  (local o   │   │  (local, caché +    │  │
│  │  managed)   │   │   refresh tokens)   │  │
│  └─────────────┘   └─────────────────────┘  │
└─────────────────────────────────────────────┘
          │                        │
          ▼                        ▼
  Cloudflare R2            Proveedor SMTP
  (adjuntos)          (Mailgun / Postmark /
                         Resend)
```

**Recomendación para v1:**
- Railway: más simple de operar, ideal para arrancar. PostgreSQL y Redis como add-ons gestionados.
- Hetzner: más económico a mediano plazo, requiere más configuración manual (ideal cuando hay > 20 tenants activos).

**PM2** gestiona el proceso Node.js: reinicio automático, cluster mode para aprovechar múltiples cores, logs persistentes.

---

## 14. Variables de Entorno Requeridas

```bash
# Base de datos
DATABASE_URL=postgresql://user:pass@host:5432/suppor_ta

# Redis
REDIS_URL=redis://localhost:6379

# JWT
JWT_SECRET=...
JWT_EXPIRY=1h
REFRESH_TOKEN_EXPIRY=30d

# OAuth Microsoft
MICROSOFT_CLIENT_ID=...
MICROSOFT_CLIENT_SECRET=...
MICROSOFT_REDIRECT_URI=https://app.suppor.ta/auth/microsoft/callback

# OAuth Google
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=https://app.suppor.ta/auth/google/callback

# Cloudflare R2
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET_NAME=suppor-ta-attachments
R2_PUBLIC_URL=https://...

# Email salida
SMTP_HOST=...
SMTP_PORT=587
SMTP_USER=...
SMTP_PASS=...
SMTP_FROM=noreply@suppor.ta

# Email entrada (webhook secret para validar origen)
EMAIL_WEBHOOK_SECRET=...

# App
APP_URL=https://app.suppor.ta
NODE_ENV=production
PORT=3000
```

---

## 15. Estrategia de Migraciones

- Herramienta: `node-pg-migrate`.
- Cada migración es un archivo versionado con timestamp: `20260611120000_create_organizations.js`.
- Las migraciones son **siempre hacia adelante** en v1 (no rollback automático).
- Antes de cada despliegue: `npm run migrate` corre las migraciones pendientes.
- El esquema completo se documenta en `docs/DATABASE_SCHEMA.md`.

---

## 16. Consideraciones para v2

Los siguientes cambios de arquitectura están previstos para v2 y **no requieren refactoring del núcleo**:

| Cambio v2 | Impacto arquitectónico |
|---|---|
| SSE para notificaciones | Nuevo endpoint `/api/v1/notifications/stream`. El módulo de notificaciones existente no cambia. |
| Jobs más complejos | Migración de `node-cron` a `BullMQ` + Redis como broker. Lógica de negocio intacta. |
| Reportes | Nuevas queries de agregación. Sin cambios estructurales. |
| AD/LDAP sync | Nuevo módulo `modules/directory`. No toca auth existente. |

---

*La arquitectura debe revisarse formalmente cuando el número de tenants supere 50 o cuando el tiempo de respuesta p95 supere 500ms sostenido. Registrar en `docs/DECISIONS.md`.*
