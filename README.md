# SupporTA

Sistema de helpdesk web profesional orientado a pequeñas y medianas empresas, con arquitectura SaaS multi-tenant.

## Stack

| Capa | Tecnología |
|---|---|
| Backend | Node.js + Express |
| Base de datos | PostgreSQL |
| Frontend | JavaScript Vanilla + Bootstrap |
| Template engine | Nunjucks |
| Archivos adjuntos | Cloudflare R2 |
| Autenticación | SSO OAuth 2.0 (Microsoft / Google) + JWT |
| Email | Postmark (entrante via webhook, saliente via SMTP) |
| Jobs | node-cron |
| Logger | Pino |

## Requisitos

- Node.js >= 20
- PostgreSQL >= 15
- Redis >= 7

## Configuración inicial

```bash
# 1. Clonar e instalar dependencias
npm install

# 2. Configurar variables de entorno
cp .env.example .env
# Editar .env con los valores correspondientes

# 3. Crear base de datos
createdb suppor_ta

# 4. Ejecutar migraciones
npm run migrate

# 5. Iniciar en modo desarrollo
npm run dev
```

## Scripts disponibles

| Script | Descripción |
|---|---|
| `npm run dev` | Servidor con hot-reload (nodemon) |
| `npm start` | Servidor en producción |
| `npm run migrate` | Ejecutar migraciones pendientes |
| `npm run migrate:rollback` | Revertir última migración |
| `npm run seed` | Cargar datos de prueba |
| `npm test` | Ejecutar todos los tests |

## Estructura del proyecto

```
src/
├── app.js              — Punto de entrada
├── config/             — Conexiones a servicios externos
├── middleware/         — Auth, tenant, RBAC, errores
├── modules/            — Módulos de funcionalidad (routes + controller + service)
├── email/              — Procesamiento de email entrante y saliente
├── db/                 — Migraciones y seeds
└── utils/              — Helpers transversales
```

## Documentación

Ver carpeta `docs/` para la documentación completa de arquitectura, schema, API y decisiones de diseño.
