# SupporTA — Requerimientos Funcionales

**Versión:** 1.1  
**Fecha:** 2026-06-11  
**Alcance:** v1 (MVP Comercial)  
**Estado:** Aprobado — base para diseño técnico y desarrollo

---

## Convenciones

- **RF-XXX:** Requerimiento Funcional numerado.
- **Prioridad:** `MUST` (obligatorio v1) / `SHOULD` (recomendado v1) / `COULD` (deseable, puede diferirse).
- **Actor:** quién ejecuta o desencadena la acción.
- Los requerimientos marcados como `MUST` bloquean el lanzamiento de v1 si no están implementados.

---

## 1. Gestión de Organizaciones (Multi-Tenant)

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-001 | El sistema soporta múltiples organizaciones (tenants) completamente aisladas. Ningún dato de un tenant es visible para otro, incluso compartiendo la misma infraestructura. | MUST | Sistema |
| RF-002 | Cada organización tiene un identificador único que la distingue en la plataforma. | MUST | Sistema |
| RF-003 | El registro de una nueva organización crea automáticamente: la organización, el primer buzón de entrada público, el departamento Mesa de Ayuda (N1) asociado a ese buzón, y la cuenta del primer administrador. | MUST | Sistema |
| RF-004 | El administrador puede editar el nombre, logo y configuración general de su organización. | MUST | Admin |
| RF-005 | El sistema impide que un usuario de una organización acceda o modifique datos de otra organización, incluso con JWT válido. Este control se aplica a nivel de código en cada consulta, no solo en la interfaz. | MUST | Sistema |

---

## 2. Buzones de Entrada

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-008 | Cada organización puede tener uno o más buzones de email de entrada. Cada buzón tiene una dirección única y un departamento destino configurado. | MUST | Admin |
| RF-009 | Al crear la organización se genera automáticamente el primer buzón (ej: `mesa.ayuda@empresa.suppor.ta`) asociado a Mesa de Ayuda. | MUST | Sistema |
| RF-010 | El admin puede crear buzones adicionales (ej: `mantencion@empresa.suppor.ta`) y asociarlos a cualquier departamento. Los tickets que lleguen a ese buzón se crean directamente en ese departamento. | MUST | Admin |
| RF-011 | Los buzones adicionales permiten que servicios distintos (TI, Mantención, RRHH) operen de forma completamente separada dentro del mismo tenant, sin mezclar colas. | MUST | Sistema |
| RF-012 | Los requirentes solo conocen la dirección del buzón que corresponde a su servicio. Las direcciones de derivación interna entre departamentos no son públicas. | MUST | Sistema |

---

## 3. Autenticación y Sesiones

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-020 | Los usuarios con cuenta (admin, supervisor, technician) se autentican exclusivamente mediante SSO OAuth 2.0 con Microsoft o Google. No existe login por contraseña. | MUST | Usuario |
| RF-021 | Tras autenticación SSO exitosa, el sistema emite un JWT interno con los claims: `user_id`, `organization_id`, `role`, `supervisor_scope` (si aplica), `department_ids`, `exp`. | MUST | Sistema |
| RF-022 | El JWT tiene vida útil corta (default: 1 hora). El sistema emite un refresh token de vida larga para renovación silenciosa. | MUST | Sistema |
| RF-023 | Si el email del usuario no pertenece a ninguna organización registrada, el sistema rechaza el login con mensaje claro. | MUST | Sistema |
| RF-024 | El cierre de sesión invalida el refresh token en el servidor. No basta con eliminarlo del navegador — si alguien obtuvo el token antes del cierre, ya no puede usarlo. | MUST | Usuario |
| RF-025 | Los requirentes NO tienen cuenta, NO tienen sesión y NO pueden autenticarse en el panel. Su única interacción autenticada es el link de seguimiento con token único por ticket. | MUST | Sistema |

---

## 4. Roles y Permisos

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-030 | Existen tres roles con cuenta: `admin`, `supervisor`, `technician`. | MUST | Sistema |
| RF-031 | El rol `admin` puede: gestionar usuarios, departamentos, buzones, configuración del tenant, plantillas de email y settings de notificación. El rol de admin puede asignarse a más de un usuario y puede reasignarse. | MUST | Admin |
| RF-032 | El rol `supervisor` tiene un campo de alcance (`scope`): `department` (ve y gestiona solo sus departamentos asignados) u `organization` (ve y gestiona todos los departamentos del tenant). El admin configura este campo. | MUST | Admin |
| RF-033 | El rol `technician` puede: ver tickets de todos los departamentos en modo lectura, actuar (responder, cerrar, reasignar, derivar) solo en tickets de sus departamentos asignados. | MUST | Sistema |
| RF-034 | Un usuario tiene un solo rol por organización. El admin puede cambiar el rol de cualquier usuario. | MUST | Admin |
| RF-035 | Un técnico o supervisor puede estar asignado a uno o más departamentos. | MUST | Admin |
| RF-036 | Las métricas por técnico (tickets cerrados, tiempos, carga) son visibles solo para supervisores y admins, no para otros técnicos. | MUST | Sistema |

---

## 5. Gestión de Departamentos

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-040 | Cada organización tiene al menos un departamento de tipo Mesa de Ayuda (N1), creado automáticamente al registrar el tenant. No puede eliminarse ni cambiar de tipo. Puede existir más de uno si el tenant tiene múltiples buzones principales. | MUST | Sistema |
| RF-041 | El admin puede crear departamentos adicionales de nivel N2 o N3, con nombre libre. | MUST | Admin |
| RF-042 | El admin puede editar el nombre y nivel de los departamentos N2/N3. | MUST | Admin |
| RF-043 | El admin puede eliminar un departamento N2/N3 solo si no tiene tickets activos asignados. | MUST | Admin |
| RF-044 | El sistema advierte (sin bloquear) si un departamento queda sin supervisor asignado. Los técnicos del departamento pueden seguir operando. | SHOULD | Sistema |
| RF-045 | El admin configura por departamento el tiempo máximo en horas que un ticket puede estar sin ser tomado antes de generar una alerta. Esta funcionalidad es opcional y puede desactivarse por departamento. | MUST | Admin |

---

## 6. Ingesta de Tickets por Email

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-050 | Al recibir un email en cualquier buzón configurado, el sistema crea automáticamente un ticket con: asunto como título, cuerpo como descripción inicial, email del remitente como requirente, estado `open`, y el departamento asociado al buzón de destino. | MUST | Sistema |
| RF-051 | Si el email del requirente ya tiene tickets anteriores, el sistema lo reconoce por `requester_email` y asocia el historial. No se crea una cuenta. | MUST | Sistema |
| RF-052 | Si el email entrante es una respuesta a un ticket existente (detectado por hilo o token en el asunto), se agrega como mensaje al ticket existente, no se crea uno nuevo. | MUST | Sistema |
| RF-053 | Si un requirente responde un ticket `resolved` dentro de la ventana de reapertura configurada, el ticket vuelve a estado `open` y se notifica al técnico/supervisor. | MUST | Sistema |
| RF-054 | Si un requirente responde un ticket `closed` dentro de la ventana de reapertura de `closed` (default: 0 días, configurable por admin), el ticket se reabre. Fuera de esa ventana, se crea un ticket nuevo. | MUST | Sistema |
| RF-055 | Los archivos adjuntos en el email entrante se almacenan en Cloudflare R2 y se asocian al ticket. | MUST | Sistema |
| RF-056 | El sistema maneja emails malformados o sin cuerpo sin fallar: crea el ticket con la información disponible y lo marca para revisión. | SHOULD | Sistema |

---

## 7. Tickets Internos (Creados por Técnicos)

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-058 | Un técnico puede crear un ticket interno desde el panel, sin requirente externo. Útil para registrar trabajo propio: clonaciones, mantenciones, tareas recurrentes. | MUST | Technician |
| RF-059 | En un ticket interno, el campo `requester_email` es opcional. El creador del ticket queda registrado como responsable de origen. | MUST | Sistema |
| RF-060 | El técnico puede crear plantillas de tickets internos para tareas repetitivas (ej: "Encendido de laboratorio"). Al usar la plantilla, se pre-rellena título, descripción y departamento. | MUST | Technician |
| RF-061 | Las plantillas de tickets internos son personales de cada técnico y no son visibles para otros. | SHOULD | Sistema |

---

## 8. Ciclo de Vida del Ticket

### 8.1 Estados

```
open → in_progress → resolved → closed
 ↑          ↑            │
 └──────────┴────────────┘  (reapertura configurable por estado)
```

| Estado | Descripción |
|---|---|
| `open` | Ticket recibido o reabierto, sin técnico asignado activo. |
| `in_progress` | Ticket tomado por un técnico. |
| `resolved` | Técnico marcó como resuelto con mensaje de cierre. Ventana de reapertura activa (default: 7 días). |
| `closed` | Cerrado definitivamente. Ventana de reapertura muy corta (default: 0 días, configurable hasta 2 días). |

### 8.2 Requerimientos de Ciclo de Vida

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-065 | Un ticket `open` puede ser tomado por cualquier técnico del departamento (auto-asignación). El estado cambia a `in_progress`. | MUST | Technician |
| RF-066 | Un técnico puede tomar un ticket `in_progress` asignado a otro técnico de su departamento (por emergencia u ausencia). La acción queda registrada en el historial: quién tomó el ticket y desde quién. | MUST | Technician |
| RF-067 | Un supervisor puede asignar un ticket `open` a un técnico específico de su departamento. | MUST | Supervisor |
| RF-068 | Un supervisor puede reasignar un ticket `in_progress` a otro técnico del mismo departamento. | MUST | Supervisor |
| RF-069 | Al marcar un ticket como `resolved`, el técnico debe incluir obligatoriamente un mensaje de cierre explicando cómo se resolvió. El mensaje puede incluir texto y adjuntos (imágenes, documentos, video). | MUST | Technician |
| RF-070 | Al resolver un ticket, el sistema envía automáticamente el mensaje de cierre al requirente por email (si la plantilla está configurada). | MUST | Sistema |
| RF-071 | Un supervisor, admin o técnico puede cerrar (`closed`) un ticket manualmente. La acción queda registrada en el historial con el nombre de quien cerró. | MUST | Supervisor / Admin / Technician |
| RF-072 | Un ticket `resolved` puede reabrirse si el requirente responde el email dentro de la ventana configurada (default: 7 días). | MUST | Sistema |
| RF-073 | Un ticket `closed` puede reabrirse si el requirente responde el email dentro de la ventana configurada (default: 0 días). Fuera de esa ventana, se crea ticket nuevo. | MUST | Sistema |

---

## 9. Derivación entre Departamentos

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-080 | Cualquier técnico o supervisor puede derivar un ticket a otro departamento. La derivación no es exclusiva de Mesa de Ayuda. | MUST | Technician / Supervisor |
| RF-081 | Al derivar, el técnico debe ingresar un motivo de derivación (texto libre). Queda registrado en el historial. | MUST | Technician / Supervisor |
| RF-082 | Al derivar, el ticket cambia al departamento destino y vuelve a estado `open` en su cola. | MUST | Sistema |
| RF-083 | El historial completo del ticket (mensajes, comentarios, adjuntos, derivaciones previas) se conserva íntegramente al derivar. | MUST | Sistema |
| RF-084 | Si el admin habilitó notificación de derivación, el sistema envía un email al requirente informando que su solicitud está siendo atendida por otro equipo. El nombre del departamento interno no se revela. El texto es configurable. | MUST | Sistema |
| RF-085 | El log de derivaciones registra: quién derivó, desde qué departamento, hacia cuál, motivo y fecha. | MUST | Sistema |
| RF-086 | Un departamento N2/N3 puede derivar a otro departamento N2/N3. El flujo no es unidireccional. | MUST | Technician / Supervisor |

---

## 10. Comunicación con el Requirente

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-090 | El técnico puede escribir una respuesta al requirente desde el panel. El sistema la envía como email. | MUST | Technician |
| RF-091 | El email de respuesta incluye siempre el link de seguimiento del ticket. | MUST | Sistema |
| RF-092 | La respuesta del requirente al email se agrega como mensaje al ticket (no crea ticket nuevo). | MUST | Sistema |
| RF-093 | El técnico puede escribir comentarios internos en el ticket, visibles solo para técnicos y supervisores. El requirente nunca los ve. | MUST | Technician |
| RF-094 | El admin configura plantillas de email para: creación de ticket, respuesta del técnico, resolución, derivación (si habilitado). | MUST | Admin |
| RF-095 | Las plantillas soportan variables: `{{ticket_number}}`, `{{ticket_title}}`, `{{requester_name}}`, `{{tracking_url}}`, `{{organization_name}}`. | MUST | Sistema |
| RF-096 | El email de confirmación de creación se envía automáticamente al requirente. Puede deshabilitarse por el admin. | MUST | Sistema |

---

## 11. Link de Seguimiento para el Requirente

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-100 | Cada ticket tiene un token de seguimiento único generado al crearse. | MUST | Sistema |
| RF-101 | El link tiene la forma: `https://app.suppor.ta/track/{token}`. No requiere login. | MUST | Sistema |
| RF-102 | La vista de seguimiento muestra: número de ticket, título, estado actual, departamento actual (sin nombre de técnico), historial de mensajes visibles al requirente, y adjuntos públicos. | MUST | Sistema |
| RF-103 | El token no expira. El requirente puede consultar el historial de su ticket en cualquier momento, incluso si está cerrado. Lo que expira es la posibilidad de reabrir, no la de consultar. | MUST | Sistema |
| RF-104 | La vista de seguimiento no expone: nombre del técnico asignado, comentarios internos, ni nombres de departamentos de derivaciones internas anteriores. Solo muestra el departamento actual. | MUST | Sistema |

---

## 12. Adjuntos

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-110 | Un técnico puede adjuntar archivos a un ticket desde el panel. | MUST | Technician |
| RF-111 | Los adjuntos enviados por el requirente en el email se capturan y asocian al ticket. | MUST | Sistema |
| RF-112 | Los adjuntos se almacenan en Cloudflare R2. El sistema guarda la referencia en la base de datos. | MUST | Sistema |
| RF-113 | Tamaño máximo por archivo: 10 MB (configurable por admin). Total por ticket: 50 MB (configurable). | SHOULD | Admin |
| RF-114 | El técnico puede marcar un adjunto como público (visible al requirente en el link de seguimiento) o interno. | SHOULD | Technician |
| RF-115 | Formatos aceptados: PDF, Word, Excel, imágenes (JPG, PNG, GIF), ZIP, TXT, MP4 (para videos de resolución). Rechaza ejecutables (.exe, .bat, .sh, .ps1). | MUST | Sistema |

---

## 13. Notificaciones y Alertas

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-120 | El panel muestra una campanita con contador de notificaciones no leídas. Se actualiza por polling (default: 60 segundos). | MUST | Sistema |
| RF-121 | Eventos que notifican al técnico: ticket asignado, nuevo mensaje del requirente, ticket reasignado, ticket tomado por otro técnico (si era suyo). | MUST | Sistema |
| RF-122 | Eventos que notifican al supervisor: ticket sin tomar pasado el umbral, ticket derivado a su departamento. | MUST | Sistema |
| RF-123 | El job de alertas de inactividad es opcional y configurable por departamento. Si está desactivado, no genera alertas ni notificaciones. | MUST | Admin |
| RF-124 | Cuando está activo, el job revisa cada 15 minutos (configurable) tickets `open` sin técnico asignado. Si superan el umbral de horas del departamento, alerta al supervisor. | MUST | Sistema |
| RF-125 | La alerta de inactividad se envía una sola vez por ticket. Se marca internamente como "alerta enviada" para no repetirse. | MUST | Sistema |
| RF-126 | El usuario puede marcar notificaciones como leídas individualmente o todas a la vez. | MUST | Usuario |

---

## 14. Panel del Técnico

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-130 | El técnico accede a una vista unificada de tickets con todos los estados visibles. La vista es filtrable y personalizable. | MUST | Technician |
| RF-131 | Filtros disponibles: estado, departamento, fecha de creación, fecha de última actualización, asignado a mí / sin asignar / todos. | MUST | Technician |
| RF-132 | El técnico puede guardar combinaciones de filtros como vistas personalizadas (ej: "Mis tickets abiertos", "Cola de sistemas"). | SHOULD | Technician |
| RF-133 | El técnico puede buscar tickets por número, título o email del requirente. | SHOULD | Technician |
| RF-134 | El técnico ve el detalle completo de un ticket: historial de mensajes, comentarios internos, adjuntos, log de derivaciones. | MUST | Technician |
| RF-135 | Desde el detalle del ticket, el técnico puede: responder al requirente, agregar comentario interno, adjuntar archivos, cambiar estado, derivar a otro departamento, y tomar o reasignar el ticket. | MUST | Technician |
| RF-136 | El técnico puede crear tickets internos y gestionar sus plantillas personales desde el panel. | MUST | Technician |

---

## 15. Panel del Supervisor

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-140 | El supervisor con `scope: department` ve todos los tickets de sus departamentos asignados. El supervisor con `scope: organization` ve todos los tickets del tenant. | MUST | Supervisor |
| RF-141 | El supervisor tiene todas las capacidades operacionales del técnico (responder, cerrar, derivar, reasignar) más las exclusivas de su rol. | MUST | Supervisor |
| RF-142 | Capacidades exclusivas del supervisor: asignar tickets a técnicos específicos, ver métricas por técnico (tickets cerrados, tiempos, carga de trabajo). | MUST | Supervisor |
| RF-143 | Las métricas del supervisor con `scope: department` aplican solo a los técnicos de sus departamentos. Las del supervisor con `scope: organization` aplican a todos los técnicos del tenant. | MUST | Sistema |
| RF-144 | El supervisor ve un resumen por departamento: tickets por estado, tickets sin asignar, tiempo promedio de respuesta. | SHOULD | Supervisor |

---

## 16. Panel del Administrador

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-150 | El admin ve un dashboard general: total de tickets por estado, tickets sin asignar, tickets resueltos hoy y esta semana. | MUST | Admin |
| RF-151 | El admin gestiona usuarios: invitar por email, asignar rol, configurar scope (si supervisor), asignar departamentos, activar/desactivar. | MUST | Admin |
| RF-152 | El admin gestiona departamentos: crear, editar, eliminar (con validaciones). | MUST | Admin |
| RF-153 | El admin gestiona buzones de entrada: crear, asociar a departamento, activar/desactivar. | MUST | Admin |
| RF-154 | El admin configura plantillas de email por evento. | MUST | Admin |
| RF-155 | El admin configura el umbral de inactividad por departamento y puede activar/desactivar las alertas. | MUST | Admin |
| RF-156 | El admin configura las ventanas de reapertura: días para `resolved` (default: 7) y días para `closed` (default: 0). | MUST | Admin |
| RF-157 | El admin puede habilitar o deshabilitar la notificación de derivación al requirente. | MUST | Admin |
| RF-158 | El admin ve el conteo de técnicos activos (base para facturación). | MUST | Admin |
| RF-159 | El admin configura si la identidad del técnico es visible para el requirente (`show_technician_identity`). Cuando está desactivado, el remitente del email y la firma siempre muestran el nombre genérico del buzón ("Equipo de Soporte"). Cuando está activado, se muestra el nombre real del técnico en la firma del email y en el link de seguimiento. Default: desactivado. | MUST | Admin |

---

## 17. Invitación de Usuarios

| ID | Requerimiento | Prioridad | Actor |
|---|---|---|---|
| RF-160 | El admin ingresa el email del nuevo usuario, selecciona rol, scope (si supervisor) y departamentos. | MUST | Admin |
| RF-161 | El sistema envía un email de invitación. El link es válido por 48 horas. | MUST | Sistema |
| RF-162 | El usuario invitado hace clic en el link y completa el acceso mediante SSO. Su cuenta queda activa. | MUST | Usuario |
| RF-163 | Si el link expira, el admin puede reenviar la invitación. | MUST | Admin |
| RF-164 | El admin puede desactivar un usuario. Un usuario desactivado no puede iniciar sesión. Sus tickets asignados no se reasignan automáticamente — el supervisor debe hacerlo manualmente. | MUST | Admin |
| RF-165 | La integración con Active Directory / LDAP para creación automática de usuarios queda diferida a v2/v3. En v1 toda alta de usuario es manual vía invitación. | MUST | — |

---

## 18. Restricciones Globales del Sistema

| ID | Requerimiento | Prioridad |
|---|---|---|
| RF-170 | Toda entidad del sistema pertenece a una organización. No existen entidades globales compartidas entre tenants. | MUST |
| RF-171 | Todas las operaciones de escritura deben ser atómicas. No deben existir estados inconsistentes por fallos parciales. | MUST |
| RF-172 | El sistema no expone información de un tenant en errores de otro (ni siquiera mensajes como "organización no encontrada"). | MUST |
| RF-173 | El campo `requester_email` es opcional en tickets internos creados por técnicos. En tickets originados por email, es obligatorio. | MUST |

---

*Cualquier requerimiento no listado aquí que surja durante el desarrollo debe evaluarse contra el alcance de v1 y registrarse en `docs/DECISIONS.md` antes de implementarse.*
