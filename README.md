# CONSTRUCT COST

Sistema de cotizaciones, metrados y presupuestos de edificaciones. Uso interno en red local.

- [Alcance y arquitectura](docs/01-alcance-y-arquitectura.md)
- [Instalación y uso en Windows](docs/02-instalacion.md)

## Avance

| Parte | Contenido | Estado |
|---|---|---|
| 1 | Base: acceso, empresa, usuarios, roles, historial | Lista para probar |
| 2 | Catálogo, insumos y APU | Lista para probar |
| 3 | Clientes, proyectos, cotización y estimación por área | Lista para probar |
| 4 | Visita del inspector | Pendiente |
| 5 | Versiones, aprobación, Excel y PDF | Pendiente |

## Estructura

- `packages/motor-calculo`: fórmulas y redondeo. Lo usan la API, que decide el importe, y la pantalla, que lo anticipa.
- `apps/api`: servidor y base de datos.
- `apps/web`: pantallas.

## Desarrollo

Requiere Node 24 y Docker.

```bash
npm install
npm run build
npm test
docker compose up -d --build --wait
npm run test:integracion --workspace apps/api
```

Las pruebas de integración crean datos. Solo se ejecutan si `ADMIN_CORREO` termina en `@prueba.pe`.

`npm start --workspace apps/web` sirve las pantallas con recarga automática. El ingreso siempre vuelve a la dirección de `URL_PUBLICA`.
