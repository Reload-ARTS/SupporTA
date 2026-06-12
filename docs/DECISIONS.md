# SupporTA — Registro de Decisiones

**Versión:** 1.0  
**Fecha:** 2026-06-11  
**Estado:** Documento vivo — se actualiza con cada decisión relevante

---

## Propósito

Este documento registra todas las decisiones de diseño, arquitectura y producto que se tomaron durante el desarrollo de SupporTA, junto con su contexto y justificación. Su objetivo es que cualquier persona que se incorpore al proyecto entienda **por qué** el sistema es como es, no solo **cómo** funciona.

Cada vez que se tome una decisión que afecte arquitectura, modelo de datos, flujo de negocio o seguridad, debe registrarse aquí antes de implementarse.

---

## Formato de Registro

```
### DEC-XXX — Título de la decisión
**Fecha:** YYYY-MM-DD
**Estado:** Aprobado | En revisión | Reemplazado por DEC-XXX
**Contexto:** Por qué surgió esta decisión.
**Decisión:** Qué se decidió exactamente.
**Razón:** Por qué se eligió esta opción sobre las alternativas.
**Alternativas consideradas:** Qué más se evaluó.
**Impacto:** Qué documentos o módulos afecta.
```

---

## Decisiones de Producto

---

### DEC-001 — Los requirentes no tienen cuenta en el sistema

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se evaluó si los empleados que generan solicitudes (requirentes) debían tener una cuenta con login en SupporTA.

**Decisión:** Los requirentes no tienen cuenta, no tienen contraseña y no pueden iniciar sesión. Su única interacción con el sistema es por correo electrónico. Para ver el estado de su ticket reciben un link con token único que no requiere login.

**Razón:** El mayor obstáculo para adoptar un sistema de helpdesk en una organización es convencer a todos los empleados de registrarse y aprender a usarlo. Al eliminar esa fricción, la adopción es inmediata — los empleados siguen haciendo lo que ya hacen: enviar un correo.

**Alternativas consideradas:** Portal web con login para requirentes (descartado por fricción de adopción), app móvil (descartado para v1 por complejidad).

**Impacto:** `PRODUCT_BRIEF.md`, `FUNCTIONAL_REQUIREMENTS.md`, `DATABASE_SCHEMA.md` (no existe tabla de requirentes), `API_CONTRACTS.md` (endpoint público `/track/:token`).

---

### DEC-002 — Una sola dirección de email pública como puerta de entrada

**Fecha:** 2026-06-11  
**Estado:** Reemplazado por DEC-003

**Contexto:** Se definió inicialmente que cada tenant tendría una única dirección de email pública (`mesa.ayuda@empresa.cl`) a la que llegarían todos los tickets.

**Decisión original:** Un solo buzón por tenant.

**Razón del reemplazo:** Se identificó que una organización puede necesitar servicios completamente separados (TI, Mantención, RRHH) con sus propios buzones de entrada, sin mezclar colas.

---

### DEC-003 — Múltiples buzones de entrada por tenant, cada uno con departamento destino

**Fecha:** 2026-06-11  
**Estado:** Aprobado  
**Reemplaza:** DEC-002

**Contexto:** Una organización como una universidad puede querer `mesa.ayuda@udp.cl` para TI y `mantencion@udp.cl` para Mantención, operando como servicios completamente independientes dentro del mismo tenant.

**Decisión:** Cada tenant puede tener uno o más buzones de entrada. Cada buzón tiene una dirección de email única y un departamento destino configurado. Los tickets que llegan a ese buzón se crean directamente en ese departamento, sin pasar por Mesa de Ayuda.

**Razón:** Flexibilidad para organizaciones con múltiples áreas de servicio. Un solo tenant puede gestionar TI, Mantención y RRHH sin mezclarse.

**Alternativas consideradas:** Un tenant por servicio (descartado — obliga a pagar múltiples suscripciones), un solo buzón con categorización manual (descartado — genera trabajo extra en Mesa de Ayuda).

**Impacto:** `DATABASE_SCHEMA.md` (tabla `mailboxes`), `FUNCTIONAL_REQUIREMENTS.md` (RF-008 a RF-012), `API_CONTRACTS.md` (sección 8 — Buzones).

---

### DEC-004 — Mesa de Ayuda es N1 fijo, departamentos adicionales son N2/N3 configurables

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se definió cómo estructurar la jerarquía de departamentos dentro de un tenant.

**Decisión:** Cada organización tiene exactamente un departamento de tipo Mesa de Ayuda (N1) creado automáticamente al registrarse. Este departamento no puede eliminarse ni cambiar de tipo. Los departamentos adicionales son N2 o N3, con nombre completamente libre, creados y gestionados por el admin.

**Razón:** Mesa de Ayuda siempre es el primer punto de contacto en el modelo de soporte IT clásico. Fijarla evita configuraciones inconsistentes. Los niveles N2/N3 son libres porque cada organización tiene su propia estructura (Sistemas, Soporte, Infraestructura, RRHH, Mantención, etc.).

**Alternativas consideradas:** Todos los departamentos completamente libres sin jerarquía (descartado — pierde el modelo N1/N2/N3 que refleja la realidad operacional).

**Impacto:** `DATABASE_SCHEMA.md` (columna `is_helpdesk`, índice único), `FUNCTIONAL_REQUIREMENTS.md` (RF-040), `API_CONTRACTS.md`.

---

### DEC-005 — Derivación visible u oculta para el requirente, configurable por admin

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Cuando un ticket se deriva de Mesa de Ayuda a otro departamento, se evaluó si el requirente debía recibir notificación.

**Decisión:** El admin del tenant decide si el requirente recibe un email al derivar su ticket. Si está habilitado, recibe un mensaje genérico ("tu solicitud está siendo atendida por otro equipo") sin revelar el nombre del departamento interno. El texto del mensaje es configurable.

**Razón:** Algunas organizaciones prefieren transparencia con el requirente; otras prefieren no exponer su estructura interna. Ambas necesidades son válidas.

**Impacto:** `organization_settings` (campo `notify_on_derivation`), `FUNCTIONAL_REQUIREMENTS.md` (RF-063, RF-064), `API_CONTRACTS.md`.

---

### DEC-006 — Identidad del técnico configurable en comunicaciones al requirente

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se identificó que en algunos contextos (tickets de RRHH como altas, bajas o desvinculaciones) la empresa no quiere que el requirente sepa quién procesó su solicitud. En otros contextos, mostrar el nombre del técnico genera confianza y cercanía.

**Decisión:** El admin configura si las comunicaciones al requirente muestran el nombre real del técnico (`show_technician_identity = true`) o un nombre genérico como "Equipo de Soporte" (`false`). Default: desactivado. El campo `From:` del email siempre es el buzón genérico en ambos casos.

**Razón:** Ambas necesidades son legítimas y coexisten dentro de la misma organización dependiendo del tipo de solicitud. La configuración a nivel de tenant es la solución más simple para v1.

**Alternativas consideradas:** Configurable por departamento (más granular pero más complejo — diferido a v2 si hay demanda), fijo genérico (descartado — pierde el caso de uso de cercanía).

**Impacto:** `organization_settings` (campo `show_technician_identity`), `FUNCTIONAL_REQUIREMENTS.md` (RF-159), `DATABASE_SCHEMA.md`, `API_CONTRACTS.md` (sección 12).

---

### DEC-007 — Técnicos pueden ver tickets de todos los departamentos en modo lectura

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se evaluó si los técnicos debían ver solo los tickets de sus departamentos asignados o tener visibilidad más amplia.

**Decisión:** Los técnicos pueden ver tickets de cualquier departamento en modo lectura. Solo pueden actuar (responder, cerrar, derivar, reasignar) en tickets de sus departamentos asignados.

**Razón:** Caso de uso real: un ticket puede quedar estancado en un departamento y un técnico de otro departamento necesita verlo para escalarlo o alertar a alguien. La visibilidad total evita que los tickets se pierdan en silos.

**Impacto:** `FUNCTIONAL_REQUIREMENTS.md` (RF-033), `API_CONTRACTS.md` (`GET /tickets/:id`).

---

### DEC-008 — Cualquier técnico puede derivar tickets a cualquier departamento

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se evaluó si la derivación debía ser exclusiva de Mesa de Ayuda o de supervisores.

**Decisión:** Cualquier técnico o supervisor puede derivar un ticket a cualquier departamento. La derivación requiere un motivo obligatorio (texto libre) que queda registrado en el historial.

**Razón:** La realidad operacional es que cualquier técnico puede identificar que un ticket no corresponde a su área. Restringir la derivación genera cuellos de botella. El motivo obligatorio mantiene la trazabilidad.

**Impacto:** `FUNCTIONAL_REQUIREMENTS.md` (RF-080, RF-081), `API_CONTRACTS.md` (`PATCH /tickets/:id/derive`).

---

### DEC-009 — Técnico puede tomar ticket asignado a otro técnico

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se evaluó qué pasa cuando un técnico está ausente (enfermedad, emergencia) y sus tickets quedan sin atender.

**Decisión:** Un técnico puede tomar un ticket que está asignado a otro técnico de su departamento. La acción queda registrada explícitamente en el historial: "Ticket tomado por [X] desde [Y]".

**Razón:** La continuidad del servicio es prioritaria. No se puede bloquear la atención de un ticket por ausencia de un técnico. El historial asegura la trazabilidad.

**Impacto:** `FUNCTIONAL_REQUIREMENTS.md` (RF-066), `API_CONTRACTS.md` (`PATCH /tickets/:id/take`), `DATABASE_SCHEMA.md` (history action `taken`).

---

### DEC-010 — Resolución de ticket requiere mensaje obligatorio

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se evaluó si al marcar un ticket como resuelto era suficiente con cambiar el estado o si debía acompañarse de información adicional.

**Decisión:** Al marcar un ticket como resuelto, el técnico debe incluir obligatoriamente un mensaje de cierre explicando cómo se resolvió. El mensaje puede incluir texto y adjuntos (imágenes, documentos, video). Este mensaje se envía al requirente y queda visible en el link de seguimiento.

**Razón:** Sin mensaje de cierre, el requirente solo sabe que "se resolvió" pero no sabe qué se hizo. Esto genera llamadas de seguimiento innecesarias y no deja registro útil para problemas futuros similares.

**Impacto:** `FUNCTIONAL_REQUIREMENTS.md` (RF-069), `API_CONTRACTS.md` (`PATCH /tickets/:id/resolve`).

---

### DEC-011 — Ventanas de reapertura separadas para `resolved` y `closed`

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se evaluó cómo manejar la posibilidad de que el requirente reabra un ticket después de que fue cerrado.

**Decisión:**
- `resolved`: ventana de reapertura de **7 días** por defecto, configurable por admin.
- `closed`: ventana de reapertura de **0 días** por defecto (no se puede reabrir), configurable hasta 2 días por admin para cubrir el caso de cierre por error.
- Fuera de la ventana: si el requirente responde el email, se crea un ticket nuevo en lugar de reabrir el original.

**Razón:** `resolved` y `closed` tienen semánticas distintas. `resolved` es "creemos que está resuelto, confirma". `closed` es "terminado definitivamente". La ventana de `closed` existe solo como válvula de escape para errores operacionales.

**Alternativas consideradas:** Un solo estado final (descartado — pierde la distinción semántica), reapertura ilimitada (descartado — genera ruido con emails de meses atrás).

**Impacto:** `organization_settings` (campos `reopen_window_resolved_days`, `reopen_window_closed_days`), `tickets` (campo `reopen_deadline`), `FUNCTIONAL_REQUIREMENTS.md` (RF-072, RF-073).

---

### DEC-012 — Técnicos pueden crear tickets internos con plantillas personales

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se identificó que en la práctica los técnicos deben registrar trabajo propio que no viene de un requirente externo (clonaciones de equipos, mantenciones preventivas, encendido de laboratorios, etc.).

**Decisión:** Los técnicos pueden crear tickets internos desde el panel, sin requirente externo. Pueden guardar plantillas personales para tickets repetitivos (ej: "Encendido laboratorio L-204"). Las plantillas son personales y no visibles para otros técnicos.

**Razón:** Un helpdesk que no permite registrar trabajo propio obliga a los técnicos a llevar registros paralelos (Excel, notas, etc.), lo que derrota el propósito del sistema.

**Impacto:** `DATABASE_SCHEMA.md` (tabla `ticket_templates`, campo `origin` en `tickets`), `FUNCTIONAL_REQUIREMENTS.md` (RF-058 a RF-061), `API_CONTRACTS.md` (sección 11).

---

## Decisiones de Arquitectura

---

### DEC-013 — Monolito modular, no microservicios

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se evaluó la arquitectura general del sistema.

**Decisión:** SupporTA v1 es un monolito modular: un único proceso Node.js con módulos internos bien separados por dominio.

**Razón:** Con un equipo pequeño y pocos tenants iniciales, la complejidad operacional de microservicios supera los beneficios. El código modular permite extraer servicios independientes en el futuro sin reescribir la lógica de negocio.

**Impacto:** `ARCHITECTURE.md`.

---

### DEC-014 — Multi-tenancy por `organization_id`, no por schema separado

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se evaluaron tres estrategias de multi-tenancy: base de datos por tenant, schema por tenant, o tabla compartida con `organization_id`.

**Decisión:** Una sola base de datos PostgreSQL. Todas las tablas de tenant tienen columna `organization_id`. El aislamiento se garantiza a nivel de aplicación mediante un query builder que inyecta el filtro automáticamente.

**Razón:** Más simple de operar y migrar. Escala bien hasta cientos de tenants. Las alternativas agregan complejidad de gestión de conexiones y migraciones sin beneficio real a esta escala.

**Riesgo aceptado:** Requiere disciplina en el código — ninguna query puede omitir el filtro. Mitigado con `utils/queryBuilder.js`.

**Impacto:** `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `SECURITY_DECISIONS.md`.

---

### DEC-015 — Postmark como proveedor de email (entrante y saliente)

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se evaluó cómo manejar el email entrante (tickets que llegan por correo) y el email saliente (notificaciones al requirente).

**Decisión:** Postmark como proveedor único para ambos. Email entrante vía webhook: Postmark recibe el correo y llama a `POST /api/v1/email/inbound` con el contenido ya parseado. Email saliente vía API de Postmark.

**Razón:** Montar un servidor SMTP propio en el VPS es complejo y frágil (gestión de reputación IP, TLS, SPF/DKIM/DMARC, spam). Postmark tiene la mejor tasa de entrega del mercado y un plan gratuito de 100 emails/mes suficiente para desarrollo y portafolio.

**Costo en producción:** Plan de pago solo cuando el volumen supera 100 emails/mes.

**Alternativas consideradas:** Mailgun (similar, levemente más barato), Resend (descartado — no soporta email entrante), servidor SMTP propio (descartado por complejidad).

**Impacto:** `ARCHITECTURE.md` (sección 11), variables de entorno `SMTP_*` y `EMAIL_WEBHOOK_SECRET`.

---

### DEC-016 — Frontend en JS Vanilla + Bootstrap, sin framework SPA

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se evaluó qué tecnología usar para el frontend del panel.

**Decisión:** HTML renderizado desde el servidor (Express + Nunjucks) con JavaScript vanilla para interactividad dinámica. Bootstrap para componentes UI. Sin React, Vue ni Angular.

**Razón:** El panel de helpdesk es principalmente lectura de listas y formularios — no requiere la reactividad de un SPA framework. Elimina el build pipeline, reduce dependencias y es más fácil de mantener. Las partes más interactivas usan fetch + DOM manipulation directamente.

**Impacto:** `ARCHITECTURE.md`, estructura de directorios (`/views`, `/public`).

---

### DEC-017 — Jobs periódicos con node-cron dentro del proceso principal

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se evaluó cómo implementar los jobs periódicos (alertas de inactividad, limpieza de tokens).

**Decisión:** Los jobs corren dentro del mismo proceso Node.js usando `node-cron`. No hay cola de trabajos externa en v1.

**Razón:** Suficiente para el volumen de v1. Más simple de operar — no requiere un proceso worker separado.

**Riesgo aceptado:** Si el proceso principal cae, los jobs también se detienen. Mitigado con PM2 (reinicio automático).

**Migración futura:** Si el volumen crece, migrar a BullMQ + Redis sin cambiar la lógica de negocio de los jobs.

**Impacto:** `ARCHITECTURE.md`, `package.json` (dependencia `node-cron`).

---

### DEC-018 — Notificaciones en tiempo real: polling en v1, SSE en v2

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se evaluó cómo implementar las notificaciones en el panel (campanita).

**Decisión:** v1 usa polling cada 60 segundos (`GET /notifications`). v2 migra a Server-Sent Events (SSE) sin cambiar el esquema de la tabla `notifications`.

**Razón:** Polling es simple de implementar y suficiente para v1. SSE agrega complejidad de conexiones persistentes que no vale la pena en una fase inicial con pocos usuarios simultáneos.

**Impacto:** `ARCHITECTURE.md`, `DATABASE_SCHEMA.md` (tabla `notifications` diseñada para soportar ambos).

---

## Decisiones de Seguridad

---

### DEC-019 — SSO exclusivo, sin contraseñas

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se evaluó el método de autenticación para usuarios con cuenta.

**Decisión:** OAuth 2.0 con Microsoft o Google como único método. No existe login por contraseña.

**Razón:** Elimina el vector de ataque más común. Microsoft y Google resuelven contraseñas, 2FA y seguridad de cuentas por nosotros.

**Restricción aceptada:** Tenants que no usan Microsoft 365 ni Google Workspace no pueden usar SupporTA en v1.

**Impacto:** `SECURITY_DECISIONS.md`, `FUNCTIONAL_REQUIREMENTS.md` (RF-020).

---

### DEC-020 — JWT en cookie httpOnly, no en localStorage

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se evaluó dónde almacenar el JWT en el cliente.

**Decisión:** Cookie con flags `httpOnly`, `Secure` y `SameSite=Strict`.

**Razón:** localStorage es accesible desde JavaScript — cualquier ataque XSS puede robar el token. Una cookie httpOnly no es accesible desde JS.

**Impacto:** `SECURITY_DECISIONS.md`.

---

### DEC-021 — 404 en lugar de 403 para recursos de otros tenants

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se definió qué código HTTP retornar cuando un usuario intenta acceder a un recurso de otro tenant.

**Decisión:** Siempre retornar `404 NOT_FOUND`, nunca `403 FORBIDDEN`, para recursos que pertenecen a otro tenant.

**Razón:** Un `403` confirma al atacante que el recurso existe pero no tiene permiso. Un `404` no revela ninguna información sobre otros tenants.

**Impacto:** `SECURITY_DECISIONS.md`, manejo de errores en todos los módulos.

---

### DEC-022 — Alertas de inactividad opcionales por departamento

**Fecha:** 2026-06-11  
**Estado:** Aprobado

**Contexto:** Se evaluó si las alertas automáticas por tickets sin atender debían ser obligatorias o configurables.

**Decisión:** Las alertas de inactividad son opcionales y se activan por departamento. El admin decide si las activa y cuántas horas de umbral configura.

**Razón:** No todos los departamentos o empresas quieren este tipo de notificaciones. Una funcionalidad no deseada que genera notificaciones constantes hace que los usuarios ignoren todas las notificaciones.

**Impacto:** `FUNCTIONAL_REQUIREMENTS.md` (RF-123), `DATABASE_SCHEMA.md` (campos `inactivity_alert_enabled`, `inactivity_threshold_hours`).

---

### DEC-023 — Estado `waiting_client` en el ciclo de vida del ticket

**Fecha:** 2026-06-12  
**Estado:** Aprobado

**Contexto:** Al implementar las migraciones de base de datos se identificó que el enum `ticket_status` del schema original solo contemplaba cuatro estados: `open`, `in_progress`, `resolved`, `closed`. Sin embargo, existe un caso de uso real en el que el técnico envía un mensaje al requirente y el ticket queda bloqueado esperando su respuesta — sin ninguna acción pendiente por parte del equipo de soporte.

**Decisión:** Agregar el estado `waiting_client` al enum `ticket_status`. Un ticket en este estado:
- Está esperando una respuesta del requirente antes de que el técnico pueda continuar.
- No genera alertas de inactividad mientras permanece en este estado.
- Vuelve automáticamente a `in_progress` cuando el requirente responde (webhook de email entrante).
- Si el requirente no responde en X días (configurable), puede cerrarse automáticamente mediante job periódico (comportamiento a definir en la implementación del módulo de tickets).

**Razón:** Sin este estado, el sistema no puede distinguir entre un ticket activo (`in_progress`) y uno bloqueado esperando al requirente. Ambos aparecerían mezclados en la cola del técnico y el job de alertas de inactividad los trataría igual, generando falsos positivos. El estado `waiting_client` hace esta distinción explícita y pausa el SLA de forma semánticamente correcta.

**Alternativas consideradas:** Campo boolean `waiting_for_requester` en la tabla `tickets` (descartado — introduce estado implícito que complica las queries de filtrado y el job de inactividad), mantener solo cuatro estados y manejar la espera con lógica en capa de aplicación (descartado — genera acoplamiento innecesario y pierde la claridad del estado en la base de datos).

**Impacto:** `DATABASE_SCHEMA.md` (enum `ticket_status`), migración `001_create_enums.up.sql` (ya incluido), módulo de tickets (lógica de transición de estados), job de alertas de inactividad (excluir tickets en `waiting_client`).

---

## Decisiones Pendientes (para evaluar en v2)

| ID | Decisión pendiente | Contexto |
|---|---|---|
| PEN-001 | Integración con Active Directory / LDAP | Alta de usuarios automática al crear cuenta corporativa. Diferido a v2/v3 por variabilidad entre implementaciones. |
| PEN-002 | `show_technician_identity` configurable por departamento | Actualmente es a nivel de tenant. Si hay demanda, hacerlo por departamento en v2. |
| PEN-003 | Múltiples admins con permisos diferenciados | Actualmente admin tiene acceso total. Podría haber admin de solo usuarios, admin de solo configuración, etc. |
| PEN-004 | Reapertura de tickets: crear nuevo vs reabrir original | Fuera de la ventana, hoy siempre se crea ticket nuevo. Evaluar si conviene ofrecer opción al supervisor. |
| PEN-005 | Prioridades de tickets (baja/media/alta/crítica) | Diferido a v2. Afecta ordenamiento de colas y alertas. |

---

*Este documento es el registro oficial de decisiones del proyecto SupporTA. Toda decisión que contradiga o modifique algo aquí registrado debe agregarse como nueva entrada, no editar las existentes. El historial de decisiones es inmutable.*
