# SupporTA — Roadmap

**Versión:** 1.0  
**Fecha:** 2026-06-11  
**Estado:** Aprobado — base para planificación de desarrollo

---

## Filosofía de Versiones

- **v1** es el MVP comercializable: funcional, estable, desplegable en un VPS, vendible.
- **v2** agrega capacidades en tiempo real, automatizaciones y visibilidad para el negocio.
- **v3+** son capacidades de plataforma madura (integraciones externas, BI, movilidad).

Cada versión debe poder desplegarse y operarse de forma independiente. No se inicia v2 hasta que v1 esté en producción con al menos un tenant real.

---

## v1 — MVP Comercial

> **Objetivo:** Un equipo de soporte puede gestionar tickets de principio a fin. Los requirentes interactúan solo por email. El sistema es multi-tenant y factura por técnico activo.

### Módulo 1 — Infraestructura Base

| ID | Entregable | Descripción |
|---|---|---|
| INF-01 | Esquema multi-tenant | Tabla `organizations` como raíz. Todas las entidades con `organization_id`. Migraciones versionadas. |
| INF-02 | Autenticación SSO | OAuth 2.0 con Microsoft y Google. Emisión de JWT interno. Refresh token. |
| INF-03 | Control de roles | Middleware de autorización por rol (`admin`, `supervisor`, `technician`). |
| INF-04 | Configuración por tenant | Tabla de settings por organización: SLAs, plantillas, flags de notificación. |
| INF-05 | Almacenamiento de archivos | Integración con Cloudflare R2 (API S3). Upload, download y eliminación de adjuntos. |

### Módulo 2 — Gestión de Tickets

| ID | Entregable | Descripción |
|---|---|---|
| TKT-01 | Ingesta por email | Parsing de correos entrantes a la dirección pública del tenant. Creación automática de ticket. |
| TKT-02 | Ciclo de vida del ticket | Estados: `open` → `in_progress` → `resolved` → `closed`. Reapertura por email del requirente. |
| TKT-03 | Auto-asignación | Técnico puede tomar un ticket no asignado desde la cola pública del departamento. |
| TKT-04 | Asignación por supervisor | Supervisor asigna o reasigna tickets manualmente. |
| TKT-05 | Derivación entre departamentos | Mesa (N1) puede derivar a N2/N3. Historial de movimientos. Notificación al requirente configurable. |
| TKT-06 | Comentarios internos | Notas internas visibles solo para técnicos y supervisores. |
| TKT-07 | Respuesta al requirente | Técnico responde desde el panel; requirente recibe email. El hilo del ticket queda registrado. |
| TKT-08 | Adjuntos | Carga y descarga de archivos adjuntos por ticket. Almacenados en R2. |
| TKT-09 | Link de seguimiento | Token único por ticket enviado al requirente. Vista de estado sin login. |

### Módulo 3 — Departamentos y Configuración

| ID | Entregable | Descripción |
|---|---|---|
| DEP-01 | CRUD de departamentos | Admin crea, edita y elimina departamentos. Mesa (N1) es fijo y único por tenant. |
| DEP-02 | Niveles configurables | Cada departamento tiene nivel (N1 fijo, N2/N3 libres) y técnicos asignados. |
| DEP-03 | Configuración de SLA / alertas | Admin define tiempo máximo sin toma de ticket antes de alertar al supervisor. Por departamento. |
| DEP-04 | Plantillas de email | Admin configura plantillas para: confirmación, actualización, resolución, derivación (opcional). |
| DEP-05 | Gestión de técnicos | Admin invita, activa y desactiva técnicos. Facturación se basa en técnicos activos. |

### Módulo 4 — Notificaciones y Alertas (v1)

| ID | Entregable | Descripción |
|---|---|---|
| NOT-01 | Campanita en panel | Indicador de notificaciones no leídas. Autorefresco por polling. |
| NOT-02 | Alertas por inactividad | Job periódico detecta tickets sin tomar en X horas y notifica al supervisor del departamento. |
| NOT-03 | Emails transaccionales | Envío de emails al requirente en eventos configurables: creación, respuesta, resolución, derivación. |

### Módulo 5 — Panel de Administración

| ID | Entregable | Descripción |
|---|---|---|
| ADM-01 | Onboarding de tenant | Registro de organización, configuración inicial, primera cuenta admin. |
| ADM-02 | Dashboard de tickets | Vista agregada: tickets abiertos, en curso, resueltos, sin asignar. Por departamento. |
| ADM-03 | Gestión de usuarios | Alta/baja de técnicos y supervisores. Asignación de roles y departamentos. |
| ADM-04 | Configuración general | Email entrante, nombre de organización, logo, settings de notificación. |

---

## v2 — Plataforma Completa

> **Objetivo:** Tiempo real, visibilidad operacional y automatizaciones configurables.

| ID | Entregable | Descripción |
|---|---|---|
| V2-01 | Notificaciones en tiempo real (SSE) | Reemplaza polling. Server-Sent Events para actualizaciones de tickets en vivo. |
| V2-02 | Reportes operacionales | Tiempo promedio de resolución, carga por técnico, tickets por departamento, SLA cumplido/incumplido. |
| V2-03 | Exportación de reportes | CSV / PDF descargable desde el panel. |
| V2-04 | Reglas de automatización | Admin configura reglas: "si ticket lleva X horas en N2 sin respuesta → escalar a N1" o similares. |
| V2-05 | Historial completo de auditoría | Log de todas las acciones sobre un ticket (quién hizo qué y cuándo). |
| V2-06 | Reapertura configurable | Ventana de tiempo post-resolución en que el requirente puede reabrir respondiendo el email. |
| V2-07 | Plantillas enriquecidas | Editor de plantillas de email con variables dinámicas (nombre, número de ticket, técnico, etc.). |
| V2-08 | Prioridades de tickets | Campo de prioridad (baja/media/alta/crítica). Afecta ordenamiento y alertas. |
| V2-09 | Etiquetas / categorías | Clasificación libre de tickets por tags configurables por el admin. |

---

## v3+ — Plataforma Madura

> **Objetivo:** Ecosistema de integraciones, base de conocimiento y escala.

| ID | Entregable | Descripción |
|---|---|---|
| V3-01 | API pública REST | Endpoints documentados para integraciones de terceros. API keys por tenant. |
| V3-02 | Integración Slack / Teams | Notificaciones y acciones básicas desde canales de mensajería. |
| V3-03 | Base de conocimiento | Artículos internos vinculables a tickets. Búsqueda por técnicos. |
| V3-04 | Portal de autoservicio | Vista pública (con login ligero) donde el requirente puede ver todos sus tickets históricos. |
| V3-05 | Aplicación móvil | App nativa iOS/Android para técnicos y supervisores. |
| V3-06 | Soporte multiidioma | i18n completo del panel y emails. |
| V3-07 | SSO empresarial (SAML) | Integración con Active Directory vía SAML 2.0 para grandes cuentas. |
| V3-08 | Módulo de facturación | Billing embebido: gestión de planes, métodos de pago, facturas. |

---

## Criterios de Paso entre Versiones

### v1 → v2
- [ ] Al menos 3 tenants activos en producción.
- [ ] Ningún bug crítico abierto por más de 48 horas.
- [ ] Uptime >= 99.5% durante 30 días consecutivos.
- [ ] Feedback de usuarios v1 incorporado (al menos una ronda de entrevistas).

### v2 → v3
- [ ] Al menos 10 tenants activos.
- [ ] Módulo de reportes utilizado por >70% de los tenants.
- [ ] Arquitectura revisada para escala horizontal si se proyecta crecimiento > 50 tenants.

---

## Elementos Explícitamente Fuera de Alcance (todas las versiones iniciales)

- Chatbot o asistente IA embebido.
- Módulo de inventario o activos.
- Ticketing público (estilo Zendesk externo para clientes finales).
- Sistema de turnos o colas presenciales.

---

*Para cambios de prioridad o adición de ítems al roadmap, registrar decisión en `docs/DECISIONS.md` con justificación y fecha.*
