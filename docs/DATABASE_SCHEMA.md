# SupporTA — Esquema de Base de Datos

**Versión:** 1.0  
**Fecha:** 2026-06-11  
**Motor:** PostgreSQL 16+  
**Estado:** Aprobado — base para migraciones

---

## Convenciones

- Toda tabla que pertenece a un tenant tiene columna `organization_id` (FK a `organizations`).
- PKs son `UUID` generados en base de datos (`gen_random_uuid()`). No se usan enteros autoincrementales para evitar enumeración.
- Timestamps: `created_at` y `updated_at` en todas las tablas. `updated_at` se actualiza automáticamente via trigger.
- Soft delete: las tablas que lo requieren usan `deleted_at TIMESTAMPTZ NULL` en lugar de borrado físico.
- Nombres de tablas en `snake_case` plural.
- Enums de PostgreSQL para campos de dominio cerrado (estados, roles, niveles).

---

## Diagrama de Relaciones (simplificado)

```
organizations
    │
    ├── users (admin, supervisor, technician)
    │       └── user_departments (N:M con departments)
    │
    ├── departments
    │       └── mailboxes (buzones de entrada)
    │
    ├── tickets
    │       ├── messages (públicos e internos)
    │       ├── attachments
    │       ├── ticket_history (log de cambios)
    │       └── ticket_derivations (log de derivaciones)
    │
    ├── notifications
    ├── email_templates
    ├── ticket_templates (plantillas internas de técnicos)
    └── organization_settings
```

---

## Enums

```sql
CREATE TYPE user_role AS ENUM ('admin', 'supervisor', 'technician');
CREATE TYPE supervisor_scope AS ENUM ('department', 'organization');
CREATE TYPE department_level AS ENUM ('N1', 'N2', 'N3');
CREATE TYPE ticket_status AS ENUM ('open', 'in_progress', 'resolved', 'closed');
CREATE TYPE ticket_origin AS ENUM ('email', 'internal');
CREATE TYPE message_type AS ENUM ('public', 'internal', 'resolution');
CREATE TYPE history_action AS ENUM (
    'created', 'assigned', 'reassigned', 'taken',
    'status_changed', 'derived', 'resolved', 'closed', 'reopened',
    'message_added', 'attachment_added'
);
CREATE TYPE template_event AS ENUM (
    'ticket_created', 'ticket_replied', 'ticket_resolved',
    'ticket_derived', 'ticket_reopened'
);
```

---

## Tablas

---

### `organizations`

Raíz de todo el sistema. Cada fila es un tenant.

```sql
CREATE TABLE organizations (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                VARCHAR(255) NOT NULL,
    slug                VARCHAR(100) NOT NULL UNIQUE,  -- identificador URL-safe, ej: "udp"
    logo_url            TEXT,
    is_active           BOOLEAN NOT NULL DEFAULT true,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_organizations_slug ON organizations(slug);
```

**Notas:**
- `slug` se usa para identificar el tenant en URLs y configuración.
- `is_active = false` suspende el acceso al tenant (ej: impago) sin borrar datos.

---

### `organization_settings`

Configuración de negocio por tenant. Una fila por organización.

```sql
CREATE TABLE organization_settings (
    id                              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id                 UUID NOT NULL REFERENCES organizations(id),
    
    -- Ventanas de reapertura
    reopen_window_resolved_days     INTEGER NOT NULL DEFAULT 7,
    reopen_window_closed_days       INTEGER NOT NULL DEFAULT 0,
    
    -- Notificaciones
    notify_on_derivation            BOOLEAN NOT NULL DEFAULT false,
    send_creation_confirmation      BOOLEAN NOT NULL DEFAULT true,
    
    -- Adjuntos
    max_attachment_size_mb          INTEGER NOT NULL DEFAULT 10,
    max_attachments_per_ticket_mb   INTEGER NOT NULL DEFAULT 50,
    
    -- Identidad del técnico en comunicaciones al requirente
    show_technician_identity        BOOLEAN NOT NULL DEFAULT false,
    
    created_at                      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_settings_org UNIQUE (organization_id)
);
```

---

### `users`

Técnicos, supervisores y administradores. Los requirentes NO están en esta tabla.

```sql
CREATE TABLE users (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id     UUID NOT NULL REFERENCES organizations(id),
    email               VARCHAR(255) NOT NULL,
    full_name           VARCHAR(255) NOT NULL,
    avatar_url          TEXT,
    role                user_role NOT NULL,
    supervisor_scope    supervisor_scope,           -- solo aplica si role = 'supervisor'
    is_active           BOOLEAN NOT NULL DEFAULT false,  -- false hasta aceptar invitación
    invited_at          TIMESTAMPTZ,
    invitation_token    TEXT,                       -- NULL una vez aceptada la invitación
    invitation_expires_at TIMESTAMPTZ,
    last_login_at       TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at          TIMESTAMPTZ,               -- soft delete

    CONSTRAINT uq_user_email_org UNIQUE (organization_id, email)
);

CREATE INDEX idx_users_org       ON users(organization_id);
CREATE INDEX idx_users_email     ON users(email);
CREATE INDEX idx_users_role      ON users(organization_id, role);
CREATE INDEX idx_users_active    ON users(organization_id, is_active);
```

**Notas:**
- `supervisor_scope` es NULL para roles que no son supervisor.
- `is_active = false` mientras la invitación no ha sido aceptada, y cuando el admin desactiva al usuario.
- `invitation_token` se anula (NULL) al aceptar la invitación.

---

### `departments`

Departamentos de soporte dentro de un tenant.

```sql
CREATE TABLE departments (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id     UUID NOT NULL REFERENCES organizations(id),
    name                VARCHAR(255) NOT NULL,
    level               department_level NOT NULL DEFAULT 'N2',
    is_helpdesk         BOOLEAN NOT NULL DEFAULT false,  -- true solo para Mesa de Ayuda (N1 fijo)
    inactivity_alert_enabled  BOOLEAN NOT NULL DEFAULT false,
    inactivity_threshold_hours INTEGER,             -- NULL si alerta desactivada
    is_active           BOOLEAN NOT NULL DEFAULT true,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_dept_name_org UNIQUE (organization_id, name)
);

-- Solo puede existir un departamento helpdesk por organización
CREATE UNIQUE INDEX idx_one_helpdesk_per_org
    ON departments(organization_id)
    WHERE is_helpdesk = true;

CREATE INDEX idx_departments_org ON departments(organization_id);
```

---

### `user_departments`

Relación N:M entre usuarios y departamentos.

```sql
CREATE TABLE user_departments (
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    department_id   UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
    assigned_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (user_id, department_id)
);

CREATE INDEX idx_user_departments_dept ON user_departments(department_id);
```

---

### `mailboxes`

Buzones de email de entrada por organización. Cada buzón tiene un departamento destino.

```sql
CREATE TABLE mailboxes (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id     UUID NOT NULL REFERENCES organizations(id),
    department_id       UUID NOT NULL REFERENCES departments(id),
    email_address       VARCHAR(255) NOT NULL UNIQUE,  -- ej: mesa.ayuda@udp.suppor.ta
    display_name        VARCHAR(255),                  -- ej: "Mesa de Ayuda UDP"
    is_active           BOOLEAN NOT NULL DEFAULT true,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_mailboxes_org     ON mailboxes(organization_id);
CREATE INDEX idx_mailboxes_email   ON mailboxes(email_address);
```

**Notas:**
- El índice en `email_address` es crítico — cada email entrante hace lookup por esta columna.
- `UNIQUE` en `email_address` garantiza que no haya dos buzones con la misma dirección entre todos los tenants.

---

### `tickets`

Entidad central del sistema.

```sql
CREATE TABLE tickets (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id         UUID NOT NULL REFERENCES organizations(id),
    ticket_number           SERIAL,                    -- número legible, ej: #1042
    
    -- Origen
    origin                  ticket_origin NOT NULL DEFAULT 'email',
    mailbox_id              UUID REFERENCES mailboxes(id),  -- NULL si origin = 'internal'
    
    -- Requirente (solo para tickets de email)
    requester_email         VARCHAR(255),
    requester_name          VARCHAR(255),
    
    -- Contenido
    subject                 VARCHAR(500) NOT NULL,
    
    -- Estado y asignación
    status                  ticket_status NOT NULL DEFAULT 'open',
    department_id           UUID NOT NULL REFERENCES departments(id),
    assigned_to             UUID REFERENCES users(id),     -- NULL si sin asignar
    
    -- Seguimiento
    tracking_token          TEXT NOT NULL UNIQUE,
    
    -- Alertas
    inactivity_alert_sent   BOOLEAN NOT NULL DEFAULT false,
    
    -- Resolución
    resolved_at             TIMESTAMPTZ,
    closed_at               TIMESTAMPTZ,
    
    -- Reapertura
    reopen_deadline         TIMESTAMPTZ,               -- calculado al resolver/cerrar
    
    -- Técnico creador (para tickets internos)
    created_by              UUID REFERENCES users(id),
    
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_tickets_org            ON tickets(organization_id);
CREATE INDEX idx_tickets_status         ON tickets(organization_id, status);
CREATE INDEX idx_tickets_department     ON tickets(department_id, status);
CREATE INDEX idx_tickets_assigned       ON tickets(assigned_to, status);
CREATE INDEX idx_tickets_requester      ON tickets(organization_id, requester_email);
CREATE INDEX idx_tickets_tracking       ON tickets(tracking_token);
CREATE INDEX idx_tickets_inactivity     ON tickets(organization_id, status, inactivity_alert_sent, created_at)
    WHERE status = 'open' AND inactivity_alert_sent = false;
```

**Notas:**
- `ticket_number` es un SERIAL por tabla — es el número legible (#1042). No es la PK.
- `tracking_token` es el token único del link de seguimiento para el requirente.
- `reopen_deadline` se calcula al momento de `resolved` o `closed` usando el setting del tenant.
- `inactivity_alert_sent` evita que el job de alertas envíe notificaciones repetidas.
- El índice parcial en `inactivity` es la query exacta que corre el job cada 15 minutos — debe ser rápida.

---

### `messages`

Todos los mensajes de un ticket: respuestas al requirente, comentarios internos y mensaje de resolución.

```sql
CREATE TABLE messages (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    ticket_id       UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    author_user_id  UUID REFERENCES users(id),         -- NULL si el autor es el requirente
    author_email    VARCHAR(255),                       -- email del requirente si author_user_id es NULL
    type            message_type NOT NULL,              -- public | internal | resolution
    body            TEXT NOT NULL,
    email_message_id TEXT,                              -- Message-ID del email para threading
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_messages_ticket  ON messages(ticket_id, created_at);
CREATE INDEX idx_messages_email_id ON messages(email_message_id) WHERE email_message_id IS NOT NULL;
```

**Notas:**
- `type = 'public'`: visible al requirente en el link de seguimiento.
- `type = 'internal'`: solo visible para técnicos y supervisores.
- `type = 'resolution'`: mensaje obligatorio al marcar como resuelto. Visible al requirente.
- `email_message_id` almacena el `Message-ID` del email SMTP para detectar respuestas en el mismo hilo.

---

### `attachments`

Archivos adjuntos asociados a tickets o mensajes.

```sql
CREATE TABLE attachments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    ticket_id       UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    message_id      UUID REFERENCES messages(id) ON DELETE SET NULL,
    uploaded_by     UUID REFERENCES users(id),         -- NULL si vino en email del requirente
    filename        VARCHAR(500) NOT NULL,
    r2_key          TEXT NOT NULL,                     -- clave en Cloudflare R2
    mime_type       VARCHAR(100) NOT NULL,
    size_bytes      INTEGER NOT NULL,
    is_public       BOOLEAN NOT NULL DEFAULT false,    -- visible al requirente en tracking
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_attachments_ticket   ON attachments(ticket_id);
CREATE INDEX idx_attachments_message  ON attachments(message_id);
```

---

### `ticket_history`

Log inmutable de todas las acciones sobre un ticket. No se edita ni se borra.

```sql
CREATE TABLE ticket_history (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    ticket_id       UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    action          history_action NOT NULL,
    performed_by    UUID REFERENCES users(id),         -- NULL si fue el sistema
    metadata        JSONB,                             -- datos adicionales según la acción
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_history_ticket   ON ticket_history(ticket_id, created_at);
```

**Ejemplos de `metadata` por acción:**

```json
// assigned
{ "assigned_to": "uuid-tecnico", "assigned_to_name": "Juan Pérez" }

// derived
{ "from_department": "uuid-mesa", "from_name": "Mesa de Ayuda",
  "to_department": "uuid-sistemas", "to_name": "Sistemas",
  "reason": "Requiere acceso a servidor" }

// status_changed
{ "from": "open", "to": "in_progress" }

// taken (técnico toma ticket de otro)
{ "previous_assignee": "uuid-otro", "previous_name": "María López" }
```

---

### `ticket_derivations`

Log específico de derivaciones entre departamentos (complementa `ticket_history` con más detalle).

```sql
CREATE TABLE ticket_derivations (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id     UUID NOT NULL REFERENCES organizations(id),
    ticket_id           UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    from_department_id  UUID NOT NULL REFERENCES departments(id),
    to_department_id    UUID NOT NULL REFERENCES departments(id),
    derived_by          UUID NOT NULL REFERENCES users(id),
    reason              TEXT NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_derivations_ticket ON ticket_derivations(ticket_id);
```

---

### `notifications`

Notificaciones en panel para técnicos y supervisores.

```sql
CREATE TABLE notifications (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ticket_id       UUID REFERENCES tickets(id) ON DELETE CASCADE,
    type            VARCHAR(100) NOT NULL,  -- 'ticket_assigned', 'new_message', 'inactivity_alert', etc.
    title           VARCHAR(255) NOT NULL,
    body            TEXT,
    is_read         BOOLEAN NOT NULL DEFAULT false,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_user    ON notifications(user_id, is_read, created_at DESC);
CREATE INDEX idx_notifications_org     ON notifications(organization_id);
```

**Notas:**
- Este es el índice que consulta el polling cada 60 segundos: `WHERE user_id = $1 AND is_read = false`.
- En v2, SSE leerá la misma tabla — sin cambios de esquema.

---

### `email_templates`

Plantillas de email configurables por tenant y por evento.

```sql
CREATE TABLE email_templates (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    event           template_event NOT NULL,
    subject         VARCHAR(500) NOT NULL,
    body_html       TEXT NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_template_event_org UNIQUE (organization_id, event)
);
```

**Variables disponibles en plantillas:**
- `{{ticket_number}}` — número legible del ticket
- `{{ticket_title}}` — asunto del ticket
- `{{requester_name}}` — nombre del requirente
- `{{tracking_url}}` — link de seguimiento
- `{{organization_name}}` — nombre de la organización
- `{{department_name}}` — departamento actual (solo para derivación)

---

### `ticket_templates`

Plantillas de tickets internos personales de cada técnico.

```sql
CREATE TABLE ticket_templates (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    created_by      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    department_id   UUID NOT NULL REFERENCES departments(id),
    title           VARCHAR(500) NOT NULL,
    description     TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ticket_templates_user ON ticket_templates(created_by);
```

---

### `refresh_tokens`

Registro de refresh tokens activos. Permite invalidación en logout.

```sql
CREATE TABLE refresh_tokens (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    token_hash      TEXT NOT NULL UNIQUE,   -- hash SHA-256 del token, nunca el token en claro
    expires_at      TIMESTAMPTZ NOT NULL,
    revoked_at      TIMESTAMPTZ,            -- NULL = activo
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_refresh_tokens_user    ON refresh_tokens(user_id);
CREATE INDEX idx_refresh_tokens_hash    ON refresh_tokens(token_hash);
```

**Nota:** Se almacena el hash del token, nunca el valor en claro. Si la base de datos es comprometida, los tokens no son utilizables.

---

## Trigger: `updated_at` automático

```sql
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Aplicar a todas las tablas con updated_at
CREATE TRIGGER trg_organizations_updated_at
    BEFORE UPDATE ON organizations
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_departments_updated_at
    BEFORE UPDATE ON departments
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_tickets_updated_at
    BEFORE UPDATE ON tickets
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- (ídem para organization_settings, mailboxes, email_templates, ticket_templates)
```

---

## Resumen de Tablas

| Tabla | Filas esperadas (por tenant) | Notas |
|---|---|---|
| `organizations` | 1 | Raíz del tenant |
| `organization_settings` | 1 | Configuración |
| `users` | 3–50 | Técnicos, supervisores, admins |
| `departments` | 2–10 | Mesa + N2/N3 |
| `user_departments` | 5–100 | Relación N:M |
| `mailboxes` | 1–5 | Buzones de entrada |
| `tickets` | 100–10.000+ | Crece indefinidamente |
| `messages` | 300–50.000+ | ~3–5 por ticket promedio |
| `attachments` | Variable | Depende del uso |
| `ticket_history` | 500–100.000+ | ~5–10 acciones por ticket |
| `ticket_derivations` | Variable | Solo tickets derivados |
| `notifications` | Variable | Limpiar leídas > 30 días |
| `email_templates` | 5 | Una por evento |
| `ticket_templates` | Variable | Por técnico |
| `refresh_tokens` | 1–3 por usuario activo | Limpiar expirados |

---

## Consideraciones de Mantenimiento

- **Limpieza de notificaciones leídas:** Job mensual elimina notificaciones con `is_read = true` y `created_at < NOW() - INTERVAL '30 days'`.
- **Limpieza de refresh tokens expirados:** Job diario elimina tokens con `expires_at < NOW()`.
- **Backups:** PostgreSQL dump diario. Recomendado: Neon o Railway managed con backups automáticos en desarrollo/portafolio.
- **El historial de tickets nunca se elimina** — es el registro de auditoría del sistema.

---

*El esquema completo se implementa como migraciones versionadas en `src/db/migrations/`. Cada tabla corresponde a una migración separada en orden de dependencias.*
