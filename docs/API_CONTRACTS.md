# SupporTA — Contratos de API

**Versión:** 1.0  
**Fecha:** 2026-06-11  
**Alcance:** v1 (MVP Comercial)  
**Estado:** Aprobado — base para implementación de rutas

---

## Convenciones Generales

### Base URL
```
https://app.suppor.ta/api/v1
```

### Autenticación
Todos los endpoints (excepto los marcados como `público`) requieren JWT válido en cookie `httpOnly`:
```
Cookie: session=<jwt>
```

### Formato de respuesta

**Éxito:**
```json
{
  "success": true,
  "data": { ... }
}
```

**Éxito con paginación:**
```json
{
  "success": true,
  "data": [ ... ],
  "pagination": {
    "total": 240,
    "page": 1,
    "per_page": 25,
    "total_pages": 10
  }
}
```

**Error:**
```json
{
  "success": false,
  "error": {
    "code": "TICKET_NOT_FOUND",
    "message": "El ticket solicitado no existe."
  }
}
```

### Códigos de error comunes

| Código HTTP | Error code | Descripción |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Datos de entrada inválidos |
| 401 | `UNAUTHORIZED` | JWT ausente o inválido |
| 403 | `FORBIDDEN` | Sin permisos para esta acción |
| 404 | `NOT_FOUND` | Recurso no encontrado |
| 409 | `CONFLICT` | Conflicto de estado (ej: ticket ya cerrado) |
| 422 | `UNPROCESSABLE` | Lógica de negocio rechaza la operación |
| 500 | `INTERNAL_ERROR` | Error interno del servidor |

### Paginación
Los endpoints de listado aceptan:
```
?page=1&per_page=25
```
Default: `page=1`, `per_page=25`, máximo `per_page=100`.

### Filtros de tickets
```
?status=open,in_progress
?department_id=uuid
?assigned_to=me
?date_from=2026-01-01
?date_to=2026-06-30
?search=texto libre
```

---

## 1. Autenticación

### `GET /auth/microsoft` — público
Inicia flujo OAuth con Microsoft. Redirige al proveedor.

### `GET /auth/microsoft/callback` — público
Callback de Microsoft. Emite JWT + refresh token. Redirige al panel.

### `GET /auth/google` — público
Inicia flujo OAuth con Google. Redirige al proveedor.

### `GET /auth/google/callback` — público
Callback de Google. Emite JWT + refresh token. Redirige al panel.

### `POST /auth/refresh`
Renueva el JWT usando el refresh token.

**Request:** Cookie con refresh token (httpOnly).

**Response `200`:**
```json
{
  "success": true,
  "data": {
    "expires_at": "2026-06-11T15:00:00Z"
  }
}
```

### `POST /auth/logout`
Invalida el refresh token en servidor y limpia cookies.

**Response `200`:**
```json
{ "success": true }
```

### `GET /auth/me`
Retorna el perfil del usuario autenticado.

**Response `200`:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "juan@udp.cl",
    "full_name": "Juan Pérez",
    "role": "technician",
    "supervisor_scope": null,
    "departments": [
      { "id": "uuid", "name": "Mesa de Ayuda", "level": "N1" }
    ],
    "organization": {
      "id": "uuid",
      "name": "Universidad Diego Portales",
      "slug": "udp"
    }
  }
}
```

---

## 2. Tickets

### `GET /tickets`
Lista tickets accesibles por el usuario autenticado.

**Roles:** `admin`, `supervisor`, `technician`

**Query params:**
```
?status=open,in_progress
?department_id=uuid
?assigned_to=me|uuid
?origin=email|internal
?date_from=YYYY-MM-DD
?date_to=YYYY-MM-DD
?search=texto
?page=1&per_page=25
```

**Response `200`:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "ticket_number": 1042,
      "subject": "No puedo imprimir en sala 302",
      "status": "open",
      "origin": "email",
      "requester_email": "maria@udp.cl",
      "requester_name": "María González",
      "department": { "id": "uuid", "name": "Mesa de Ayuda" },
      "assigned_to": null,
      "created_at": "2026-06-11T10:00:00Z",
      "updated_at": "2026-06-11T10:05:00Z"
    }
  ],
  "pagination": { "total": 87, "page": 1, "per_page": 25, "total_pages": 4 }
}
```

---

### `POST /tickets`
Crea un ticket interno (sin requirente externo).

**Roles:** `admin`, `supervisor`, `technician`

**Request body:**
```json
{
  "subject": "Clonación equipos sala B-12",
  "body": "Se realizó clonación de 15 equipos...",
  "department_id": "uuid",
  "template_id": "uuid"  // opcional — pre-rellena desde plantilla personal
}
```

**Response `201`:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "ticket_number": 1043,
    "subject": "Clonación equipos sala B-12",
    "status": "open",
    "origin": "internal",
    "tracking_token": "abc123xyz",
    "created_at": "2026-06-11T11:00:00Z"
  }
}
```

---

### `GET /tickets/:id`
Retorna el detalle completo de un ticket.

**Roles:** `admin`, `supervisor`, `technician`  
**Nota:** Técnico puede ver tickets de cualquier departamento (lectura). Solo actúa en los suyos.

**Response `200`:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "ticket_number": 1042,
    "subject": "No puedo imprimir en sala 302",
    "status": "in_progress",
    "origin": "email",
    "requester_email": "maria@udp.cl",
    "requester_name": "María González",
    "department": { "id": "uuid", "name": "Mesa de Ayuda", "level": "N1" },
    "assigned_to": {
      "id": "uuid",
      "full_name": "Juan Pérez"
    },
    "tracking_token": "abc123xyz",
    "inactivity_alert_sent": false,
    "resolved_at": null,
    "closed_at": null,
    "reopen_deadline": null,
    "created_at": "2026-06-11T10:00:00Z",
    "updated_at": "2026-06-11T10:30:00Z",
    "messages": [
      {
        "id": "uuid",
        "type": "public",
        "body": "Hola, no puedo imprimir desde ayer...",
        "author_email": "maria@udp.cl",
        "author_user": null,
        "created_at": "2026-06-11T10:00:00Z"
      },
      {
        "id": "uuid",
        "type": "internal",
        "body": "Revisé la cola de impresión, hay un job atascado.",
        "author_user": { "id": "uuid", "full_name": "Juan Pérez" },
        "author_email": null,
        "created_at": "2026-06-11T10:28:00Z"
      }
    ],
    "attachments": [
      {
        "id": "uuid",
        "filename": "captura.png",
        "mime_type": "image/png",
        "size_bytes": 204800,
        "is_public": true,
        "created_at": "2026-06-11T10:01:00Z"
      }
    ],
    "history": [
      {
        "action": "created",
        "performed_by": null,
        "metadata": {},
        "created_at": "2026-06-11T10:00:00Z"
      },
      {
        "action": "assigned",
        "performed_by": { "full_name": "Juan Pérez" },
        "metadata": { "assigned_to_name": "Juan Pérez" },
        "created_at": "2026-06-11T10:25:00Z"
      }
    ]
  }
}
```

---

### `PATCH /tickets/:id/assign`
Asigna o reasigna un ticket a un técnico.

**Roles:** `supervisor`, `admin`

**Request body:**
```json
{
  "user_id": "uuid"  // técnico destino
}
```

**Response `200`:**
```json
{
  "success": true,
  "data": { "assigned_to": { "id": "uuid", "full_name": "Juan Pérez" } }
}
```

---

### `PATCH /tickets/:id/take`
El técnico toma un ticket (auto-asignación o toma de ticket de otro).

**Roles:** `technician`, `supervisor`  
**Nota:** Si el ticket ya tiene asignado otro técnico, queda registrado en historial como "tomado por".

**Response `200`:**
```json
{
  "success": true,
  "data": { "status": "in_progress", "assigned_to": { "id": "uuid", "full_name": "Juan Pérez" } }
}
```

---

### `PATCH /tickets/:id/resolve`
Marca el ticket como resuelto. Requiere mensaje de cierre obligatorio.

**Roles:** `technician`, `supervisor`, `admin`

**Request body:**
```json
{
  "resolution_message": "Se limpió la cola de impresión y se reinició el servicio de spooler."
}
```

**Response `200`:**
```json
{
  "success": true,
  "data": {
    "status": "resolved",
    "resolved_at": "2026-06-11T12:00:00Z",
    "reopen_deadline": "2026-06-18T12:00:00Z"
  }
}
```

---

### `PATCH /tickets/:id/close`
Cierra definitivamente un ticket.

**Roles:** `technician`, `supervisor`, `admin`

**Response `200`:**
```json
{
  "success": true,
  "data": {
    "status": "closed",
    "closed_at": "2026-06-11T12:05:00Z",
    "reopen_deadline": null
  }
}
```

---

### `PATCH /tickets/:id/derive`
Deriva el ticket a otro departamento.

**Roles:** `technician`, `supervisor`, `admin`

**Request body:**
```json
{
  "department_id": "uuid",
  "reason": "Requiere acceso a servidor de archivos, fuera del alcance de Mesa de Ayuda."
}
```

**Response `200`:**
```json
{
  "success": true,
  "data": {
    "department": { "id": "uuid", "name": "Sistemas" },
    "status": "open"
  }
}
```

---

## 3. Mensajes

### `POST /tickets/:id/messages`
Agrega un mensaje público o comentario interno al ticket.

**Roles:** `technician`, `supervisor`, `admin`

**Request body:**
```json
{
  "type": "public",
  "body": "Estimada María, hemos identificado el problema..."
}
```

**`type` válidos:** `public` (visible al requirente) | `internal` (solo equipo)

**Response `201`:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "type": "public",
    "body": "Estimada María, hemos identificado el problema...",
    "author_user": { "id": "uuid", "full_name": "Juan Pérez" },
    "created_at": "2026-06-11T11:00:00Z"
  }
}
```

---

## 4. Adjuntos

### `POST /tickets/:id/attachments`
Sube un archivo adjunto al ticket.

**Roles:** `technician`, `supervisor`, `admin`  
**Content-Type:** `multipart/form-data`

**Form fields:**
```
file: <archivo binario>
is_public: true | false
message_id: uuid (opcional — asocia el adjunto a un mensaje específico)
```

**Response `201`:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "filename": "captura.png",
    "mime_type": "image/png",
    "size_bytes": 204800,
    "is_public": true,
    "created_at": "2026-06-11T11:05:00Z"
  }
}
```

---

### `GET /tickets/:id/attachments/:attachment_id/download`
Genera URL firmada temporal para descargar un adjunto.

**Roles:** `technician`, `supervisor`, `admin`

**Response `200`:**
```json
{
  "success": true,
  "data": {
    "url": "https://r2.suppor.ta/signed/...",
    "expires_at": "2026-06-11T11:20:00Z"
  }
}
```

---

## 5. Seguimiento Público (sin autenticación)

### `GET /track/:token` — público
Vista HTML de seguimiento para el requirente. No es un endpoint JSON — retorna HTML renderizado.

Muestra: número de ticket, estado actual, departamento actual, mensajes públicos y de resolución, adjuntos públicos.

No expone: nombre del técnico, comentarios internos, departamentos de derivaciones previas.

---

### `GET /api/v1/track/:token` — público
Versión JSON del estado del ticket para el requirente.

**Response `200`:**
```json
{
  "success": true,
  "data": {
    "ticket_number": 1042,
    "subject": "No puedo imprimir en sala 302",
    "status": "resolved",
    "current_department": "Soporte Técnico",
    "messages": [
      {
        "type": "public",
        "body": "Hola, no puedo imprimir desde ayer...",
        "author": "María González",
        "created_at": "2026-06-11T10:00:00Z"
      },
      {
        "type": "resolution",
        "body": "Se limpió la cola de impresión y se reinició el spooler.",
        "author": "Equipo de Soporte",
        "created_at": "2026-06-11T12:00:00Z"
      }
    ],
    "attachments": [
      {
        "filename": "captura.png",
        "download_url": "https://r2.suppor.ta/signed/..."
      }
    ],
    "created_at": "2026-06-11T10:00:00Z",
    "resolved_at": "2026-06-11T12:00:00Z"
  }
}
```

---

## 6. Notificaciones

### `GET /notifications`
Lista notificaciones no leídas del usuario autenticado. Es el endpoint que llama el polling cada 60 segundos.

**Response `200`:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "type": "ticket_assigned",
      "title": "Ticket #1042 asignado a ti",
      "body": "No puedo imprimir en sala 302",
      "ticket_id": "uuid",
      "ticket_number": 1042,
      "is_read": false,
      "created_at": "2026-06-11T10:25:00Z"
    }
  ],
  "unread_count": 3
}
```

---

### `PATCH /notifications/:id/read`
Marca una notificación como leída.

**Response `200`:**
```json
{ "success": true }
```

---

### `PATCH /notifications/read-all`
Marca todas las notificaciones del usuario como leídas.

**Response `200`:**
```json
{ "success": true, "data": { "marked_count": 5 } }
```

---

## 7. Departamentos

### `GET /departments`
Lista todos los departamentos del tenant.

**Roles:** `admin`, `supervisor`, `technician`

**Response `200`:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "name": "Mesa de Ayuda",
      "level": "N1",
      "is_helpdesk": true,
      "inactivity_alert_enabled": true,
      "inactivity_threshold_hours": 4,
      "member_count": 5
    }
  ]
}
```

---

### `POST /departments`
Crea un nuevo departamento N2 o N3.

**Roles:** `admin`

**Request body:**
```json
{
  "name": "Sistemas",
  "level": "N2",
  "inactivity_alert_enabled": true,
  "inactivity_threshold_hours": 8
}
```

**Response `201`:**
```json
{
  "success": true,
  "data": { "id": "uuid", "name": "Sistemas", "level": "N2" }
}
```

---

### `PATCH /departments/:id`
Edita un departamento existente.

**Roles:** `admin`

**Request body:** (todos los campos son opcionales)
```json
{
  "name": "Sistemas e Infraestructura",
  "inactivity_alert_enabled": false
}
```

---

### `DELETE /departments/:id`
Elimina un departamento. Falla si tiene tickets activos.

**Roles:** `admin`

**Response `409` si tiene tickets activos:**
```json
{
  "success": false,
  "error": {
    "code": "DEPARTMENT_HAS_ACTIVE_TICKETS",
    "message": "No se puede eliminar un departamento con tickets activos."
  }
}
```

---

## 8. Buzones de Entrada

### `GET /mailboxes`
Lista los buzones del tenant.

**Roles:** `admin`

**Response `200`:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "email_address": "mesa.ayuda@udp.suppor.ta",
      "display_name": "Mesa de Ayuda UDP",
      "department": { "id": "uuid", "name": "Mesa de Ayuda" },
      "is_active": true
    }
  ]
}
```

---

### `POST /mailboxes`
Crea un nuevo buzón de entrada.

**Roles:** `admin`

**Request body:**
```json
{
  "email_address": "mantencion@udp.suppor.ta",
  "display_name": "Mantención UDP",
  "department_id": "uuid"
}
```

---

### `PATCH /mailboxes/:id`
Edita un buzón (display name, departamento destino, activo/inactivo).

**Roles:** `admin`

---

## 9. Usuarios

### `GET /users`
Lista usuarios del tenant.

**Roles:** `admin`

**Response `200`:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "email": "juan@udp.cl",
      "full_name": "Juan Pérez",
      "role": "technician",
      "supervisor_scope": null,
      "is_active": true,
      "departments": [
        { "id": "uuid", "name": "Mesa de Ayuda" }
      ],
      "last_login_at": "2026-06-10T09:00:00Z"
    }
  ]
}
```

---

### `POST /users/invite`
Invita a un nuevo usuario al tenant.

**Roles:** `admin`

**Request body:**
```json
{
  "email": "pedro@udp.cl",
  "full_name": "Pedro Soto",
  "role": "supervisor",
  "supervisor_scope": "department",
  "department_ids": ["uuid-soporte"]
}
```

**Response `201`:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "pedro@udp.cl",
    "invited_at": "2026-06-11T12:00:00Z",
    "invitation_expires_at": "2026-06-13T12:00:00Z"
  }
}
```

---

### `POST /users/invite/:id/resend`
Reenvía la invitación a un usuario pendiente.

**Roles:** `admin`

---

### `PATCH /users/:id`
Edita rol, scope, departamentos o estado activo de un usuario.

**Roles:** `admin`

**Request body:** (todos opcionales)
```json
{
  "role": "supervisor",
  "supervisor_scope": "organization",
  "department_ids": ["uuid-1", "uuid-2"],
  "is_active": false
}
```

---

### `GET /users/accept-invitation/:token` — público
Valida el token de invitación antes de redirigir al SSO.

**Response `200`:** Token válido → redirige a SSO.  
**Response `410`:** Token expirado.

---

## 10. Plantillas de Email

### `GET /email-templates`
Lista las plantillas del tenant.

**Roles:** `admin`

---

### `PATCH /email-templates/:event`
Actualiza la plantilla de un evento específico.

**Roles:** `admin`

**Request body:**
```json
{
  "subject": "Tu solicitud #{{ticket_number}} fue recibida",
  "body_html": "<p>Hola {{requester_name}},</p><p>Hemos recibido tu solicitud...</p>",
  "is_active": true
}
```

---

## 11. Plantillas de Tickets Internos

### `GET /ticket-templates`
Lista las plantillas personales del técnico autenticado.

**Roles:** `technician`, `supervisor`, `admin`

---

### `POST /ticket-templates`
Crea una nueva plantilla personal.

**Roles:** `technician`, `supervisor`, `admin`

**Request body:**
```json
{
  "title": "Encendido laboratorio L-204",
  "description": "Encendido y verificación de 30 equipos en laboratorio L-204.",
  "department_id": "uuid"
}
```

---

### `PATCH /ticket-templates/:id`
Edita una plantilla personal propia.

---

### `DELETE /ticket-templates/:id`
Elimina una plantilla personal propia.

---

## 12. Configuración del Tenant

### `GET /settings`
Retorna la configuración del tenant.

**Roles:** `admin`

**Response `200`:**
```json
{
  "success": true,
  "data": {
    "reopen_window_resolved_days": 7,
    "reopen_window_closed_days": 0,
    "notify_on_derivation": false,
    "send_creation_confirmation": true,
    "max_attachment_size_mb": 10,
    "max_attachments_per_ticket_mb": 50,
    "show_technician_identity": false
  }
}
```

---

### `PATCH /settings`
Actualiza la configuración del tenant.

**Roles:** `admin`

**Request body:** (todos opcionales)
```json
{
  "reopen_window_resolved_days": 14,
  "reopen_window_closed_days": 2,
  "notify_on_derivation": true,
  "send_creation_confirmation": false,
  "show_technician_identity": true
}
```

---

## 13. Email Entrante (Webhook Postmark)

### `POST /email/inbound` — solo Postmark
Endpoint exclusivo para el webhook de Postmark. No requiere JWT — valida firma del webhook.

**Headers requeridos:**
```
X-Postmark-Signature: <firma HMAC>
```

**Body (enviado por Postmark):**
```json
{
  "From": "maria@udp.cl",
  "FromName": "María González",
  "To": "mesa.ayuda@udp.suppor.ta",
  "Subject": "No puedo imprimir en sala 302",
  "TextBody": "Buen día, desde ayer no puedo imprimir...",
  "HtmlBody": "<p>Buen día...</p>",
  "MessageID": "<abc123@mail.udp.cl>",
  "InReplyTo": null,
  "Attachments": []
}
```

**Response `200`:** El sistema procesa el email y responde `200` a Postmark. Si Postmark no recibe `200`, reintenta.

---

## Resumen de Endpoints

| Método | Ruta | Descripción | Roles |
|---|---|---|---|
| GET | `/auth/me` | Perfil del usuario | Todos |
| POST | `/auth/refresh` | Renovar JWT | Todos |
| POST | `/auth/logout` | Cerrar sesión | Todos |
| GET | `/tickets` | Listar tickets | Todos |
| POST | `/tickets` | Crear ticket interno | Todos |
| GET | `/tickets/:id` | Detalle de ticket | Todos |
| PATCH | `/tickets/:id/assign` | Asignar ticket | supervisor, admin |
| PATCH | `/tickets/:id/take` | Tomar ticket | Todos |
| PATCH | `/tickets/:id/resolve` | Resolver ticket | Todos |
| PATCH | `/tickets/:id/close` | Cerrar ticket | Todos |
| PATCH | `/tickets/:id/derive` | Derivar ticket | Todos |
| POST | `/tickets/:id/messages` | Agregar mensaje | Todos |
| POST | `/tickets/:id/attachments` | Subir adjunto | Todos |
| GET | `/tickets/:id/attachments/:aid/download` | URL de descarga | Todos |
| GET | `/track/:token` | Vista pública HTML | Público |
| GET | `/api/v1/track/:token` | Estado público JSON | Público |
| GET | `/notifications` | Listar notificaciones | Todos |
| PATCH | `/notifications/:id/read` | Marcar leída | Todos |
| PATCH | `/notifications/read-all` | Marcar todas leídas | Todos |
| GET | `/departments` | Listar departamentos | Todos |
| POST | `/departments` | Crear departamento | admin |
| PATCH | `/departments/:id` | Editar departamento | admin |
| DELETE | `/departments/:id` | Eliminar departamento | admin |
| GET | `/mailboxes` | Listar buzones | admin |
| POST | `/mailboxes` | Crear buzón | admin |
| PATCH | `/mailboxes/:id` | Editar buzón | admin |
| GET | `/users` | Listar usuarios | admin |
| POST | `/users/invite` | Invitar usuario | admin |
| POST | `/users/invite/:id/resend` | Reenviar invitación | admin |
| PATCH | `/users/:id` | Editar usuario | admin |
| GET | `/email-templates` | Listar plantillas email | admin |
| PATCH | `/email-templates/:event` | Editar plantilla email | admin |
| GET | `/ticket-templates` | Plantillas internas propias | Todos |
| POST | `/ticket-templates` | Crear plantilla interna | Todos |
| PATCH | `/ticket-templates/:id` | Editar plantilla interna | Todos |
| DELETE | `/ticket-templates/:id` | Eliminar plantilla interna | Todos |
| GET | `/settings` | Ver configuración tenant | admin |
| PATCH | `/settings` | Editar configuración tenant | admin |
| POST | `/email/inbound` | Webhook Postmark | Solo Postmark |

---

*Los contratos de v2 (SSE, reportes, API pública) se documentarán en una versión separada de este archivo cuando se inicie esa fase.*
