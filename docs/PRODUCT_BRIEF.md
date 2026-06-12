# SupporTA — Product Brief

**Versión:** 1.0  
**Fecha:** 2026-06-11  
**Estado:** Aprobado — base para desarrollo  

---

## 1. Visión del Producto

SupporTA es un sistema de helpdesk web orientado a pequeñas y medianas empresas que necesitan gestionar solicitudes de soporte interno de forma estructurada, sin imponer fricción a los usuarios finales que generan esas solicitudes.

**Propuesta de valor central:**  
Los empleados de una organización piden ayuda por correo electrónico, exactamente como ya lo hacen hoy. El equipo de soporte recibe, gestiona y responde desde una plataforma unificada. No hay que convencer a nadie de aprender un sistema nuevo.

---

## 2. Problema que Resuelve

Las PyMEs con equipos de soporte (IT, RRHH, Infraestructura, etc.) habitualmente gestionan solicitudes por correo electrónico sin estructura, lo que genera:

- Tickets perdidos o sin respuesta.
- Imposibilidad de medir tiempos de atención ni carga de trabajo.
- Sin visibilidad para supervisores sobre el estado real de las solicitudes.
- Dificultad para escalar hacia niveles superiores de soporte (N1 → N2 → N3).
- Sin historial trazable por requirente, departamento o técnico.

---

## 3. Solución

Una plataforma SaaS multi-tenant donde:

- **Los requirentes** (empleados generales) **no necesitan cuenta**. Envían un correo a una dirección configurada y automáticamente se crea un ticket. Reciben actualizaciones por email y pueden seguir el estado de su solicitud mediante un link con token único, sin login.
- **Los técnicos y supervisores** acceden a un panel web con login SSO (Microsoft/Google) para gestionar, responder y resolver tickets.
- **Los administradores** configuran la organización, departamentos, reglas de escalamiento y respuestas automáticas.

---

## 4. Usuarios Objetivo

| Segmento | Descripción |
|---|---|
| PyMEs con equipo IT | 5–50 técnicos, múltiples departamentos de soporte |
| Áreas de servicios internos | RRHH, Infraestructura, Finanzas con mesa de ayuda propia |
| Empresas con filiales | Necesidad de multi-tenant sin montar infraestructura propia |

**Tamaño de organización objetivo:** 50–500 empleados como requirentes; 3–30 técnicos activos por tenant.

---

## 5. Modelo de Negocio

- **SaaS multi-tenant** con facturación mensual.
- **Precio por técnico activo** por mes (no por requirente, no por ticket).
- Los requirentes son ilimitados — reduciendo la fricción de adopción.
- Planes diferenciados por funcionalidades (v1 base / v2 con SSE, reportes avanzados, etc.).
- Despliegue en VPS compartido (Railway o Hetzner); cada tenant es una fila en `organizations`, no una instancia separada.

---

## 6. Roles del Sistema

| Rol | Tiene cuenta | Acceso |
|---|---|---|
| `admin` | Sí | Panel de configuración completo. Gestión de técnicos, departamentos, reglas. |
| `supervisor` | Sí | Vista de todos los tickets de sus departamentos. Puede asignar y reasignar. Recibe alertas. |
| `technician` | Sí | Toma y trabaja tickets. Ve su cola y los no asignados. |
| `requester` | **No** | Solo interactúa por email. Accede a tracking via link con token. |

---

## 7. Flujo Central de un Ticket

**Puerta de entrada única:** cada tenant tiene una sola dirección de email pública (`mesa.ayuda@empresa.cl`). Los requirentes siempre escriben ahí. Las derivaciones internas son movimientos dentro del sistema, invisibles o notificables según configuración del admin.

```
Requirente envía email a mesa.ayuda@empresa.cl
        │
        ▼
Sistema crea ticket y lo deposita en Mesa de Ayuda (N1)
        │
        ▼
Técnico N1 toma el ticket (self-assign) ── o ── Supervisor asigna manualmente
        │
        ├─ Si no es tomado en X horas → alerta automática al supervisor N1
        │
        ▼
¿Mesa puede resolverlo?
   │ Sí                          │ No
   ▼                             ▼
Resuelve y cierra       Deriva a departamento N2/N3
                        (ej: soporte@, sistemas@)
                                 │
                                 ├─ Notificación al requirente: configurable por admin
                                 │  (puede informar derivación sin revelar detalles internos)
                                 │
                                 ▼
                        Técnico N2/N3 toma el ticket
                                 │
                                 ├─ Si no es tomado en X horas → alerta al supervisor N2/N3
                                 │
                                 ▼
                        Técnico trabaja el ticket
                        (comentarios internos / respuestas al requirente)
                                 │
                                 ▼
                        Ticket resuelto → requirente notificado por email
                                 │
                                 ▼
                        Requirente puede reabrir respondiendo al email
                        (dentro de ventana configurable)
```

**Regla clave:** El requirente nunca conoce la estructura interna de departamentos. Solo ve estado, respuestas y, opcionalmente, el mensaje genérico de derivación si el admin lo habilita.

---

## 8. Principios de Diseño del Producto

1. **Zero friction para el requirente.** El correo electrónico es la interfaz. Nada de forzar registro.
2. **Configuración sin código.** Departamentos, SLAs, respuestas automáticas y escalamientos son configurables desde el panel admin, no hardcodeados.
3. **Multi-tenant desde el origen.** Toda entidad del sistema pertenece a una `organization`. No hay datos cruzados entre tenants.
4. **Progresivo por diseño.** v1 es funcional y comercializable. v2 agrega capacidades en tiempo real (SSE), reportes avanzados y automatizaciones.
5. **Operación simple.** Desplegable en un VPS único. Sin dependencias de microservicios. Monolito modular.

---

## 9. Alcance v1 (MVP Comercial)

### Incluido

- Ingesta de tickets por email (parsing de correos entrantes).
- Panel web para técnicos y supervisores.
- Panel de configuración para admin.
- SSO con Microsoft y Google (OAuth 2.0 + JWT interno).
- Gestión de departamentos configurables (N1/N2/N3 o cualquier jerarquía).
- Asignación manual y auto-asignación de tickets.
- Alertas por inactividad de tickets (configurable por horas).
- Notificaciones vía email al requirente (plantillas configurables).
- Link de seguimiento para requirente (token en URL, sin login).
- Adjuntos en tickets (almacenados en Cloudflare R2).
- Comentarios internos (no visibles al requirente).
- Notificaciones en panel: campanita + autorefresco.
- Multi-tenant: tabla `organizations` como raíz.
- Roles: `admin`, `supervisor`, `technician`.

### Excluido de v1

- Chat en tiempo real (SSE — v2).
- Reportes y métricas avanzadas (v2).
- API pública para integraciones (v2).
- Aplicación móvil nativa.
- Soporte multiidioma.
- Módulo de base de conocimiento.
- Integración con Slack/Teams.

---

## 10. Métricas de Éxito (v1)

| Métrica | Objetivo |
|---|---|
| Tiempo hasta primer ticket procesado (nuevo tenant) | < 10 minutos desde el registro |
| Uptime | ≥ 99.5% mensual |
| Tiempo de respuesta API (p95) | < 400 ms |
| Retención mensual de tenants activos | > 85% |
| NPS técnicos | > 30 |

---

## 11. Stack Tecnológico Seleccionado

| Capa | Tecnología |
|---|---|
| Backend | Node.js + Express |
| Base de datos | PostgreSQL |
| Frontend | JavaScript Vanilla + Bootstrap |
| Archivos adjuntos | Cloudflare R2 (API compatible S3) |
| Autenticación | SSO OAuth 2.0 (Microsoft / Google) + JWT |
| Despliegue | VPS — Railway o Hetzner |
| Notificaciones v1 | Polling + campanita (autorefresco) |
| Notificaciones v2 | Server-Sent Events (SSE) |

---

## 12. Restricciones y Condicionantes

- Sin multiidioma en v1 (español o inglés según configuración del tenant, sin UI dinámica).
- Un solo binario desplegable (no microservicios).
- Los requirentes nunca tendrán contraseña ni sesión en la plataforma.
- Toda la configuración de negocio (SLAs, alertas, plantillas) es por-tenant, no global.
- El esquema de base de datos debe soportar multi-tenancy desde la primera migración; no es retrofittable.

---

*Documento generado como base formal del proyecto SupporTA. Cualquier cambio de alcance o decisión que contradiga este brief debe quedar registrado en `docs/DECISIONS.md`.*
