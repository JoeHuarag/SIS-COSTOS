# CONSTRUCT COST: alcance y arquitectura

Estado: propuesta para revisión. Todavía no hay código.
Referencia funcional: `Vivienda_Area_3D.xlsxAUTOMATIZADO.xlsx` (15 hojas) y el documento de requerimientos.

> **Decisión posterior:** la visita del inspector y la app móvil quedan en pausa. Una cotización empieza cargando un plano, donde se miden las áreas, o escribiendo pisos y metros.

## 1. Flujo principal

Todo gira alrededor de la cotización. El metrado de la visita la alimenta y la obra nace de ella.

```mermaid
flowchart LR
  A[Cliente y proyecto] --> B{Origen de cantidades}
  B -->|Área y pisos| C[Estimación rápida]
  B -->|Inspector en campo| D[Visita con metrado]
  B -->|Planos o Excel| E[Metrado de gabinete]
  C --> F[Cotización en borrador]
  D -->|Validada| F
  E --> F
  F --> G[Revisión y aprobación]
  G --> H[PDF o Excel al cliente]
  H -->|Pide cambios| I[Nueva versión]
  I --> F
  H -->|Acepta| J[Obra]
  J --> K[Cronograma, parte diario, almacén, Curva S]
```

Reglas:

1. Se puede cotizar sin visita. El resultado se marca como **estimación referencial**.
2. Cuando llega el metrado de una visita validada, el sistema muestra la cantidad estimada y la medida, y el presupuestista decide cuál usar por partida. Nada se reemplaza en silencio.
3. Cada cantidad guarda su origen: `Automático`, `Visita`, `Planos`, `Importado` o `Manual`.
4. En remodelaciones y ampliaciones se exige visita validada para aprobar (la empresa puede cambiar esta regla).
5. En obra nueva, la visita aporta terreno, accesos y servicios. Las cantidades de estructuras deben venir de planos: no se miden en un terreno vacío.

## 2. Visita del inspector

Se usa desde el celular, incluso sin internet, y se sincroniza al recuperar señal.

| Sección | Datos |
|---|---|
| Programación | Fecha, inspector, dirección, contacto, motivo |
| Condiciones del lugar | Accesos, agua, luz, desagüe, tipo de suelo observado, pendiente, construcciones existentes, colindantes, espacio de acopio |
| Metrado | Partida, piso, ambiente, número de elementos, largo, ancho, alto, espesor, factor, deducciones (vanos) |
| Evidencia | Fotos por partida o ambiente, croquis, ubicación, observaciones |
| Cierre | Pendientes por confirmar, firma del cliente opcional |

Estados: `Programada`, `En curso`, `Enviada`, `Observada`, `Validada`.

- El inspector no ve precios ni márgenes.
- Si encuentra algo que no está en el catálogo, registra una partida provisional. Oficina le asigna su APU antes de aprobar.
- Una visita validada no se modifica. Una nueva medición genera otra visita.

## 3. Qué se puede editar

| Elemento | Editable por | Nivel |
|---|---|---|
| Especialidades, partidas, unidades, orden | Administrador, ingeniero de costos | Empresa |
| APU: insumos, consumos, rendimientos, cuadrillas, desperdicio | Ingeniero de costos | Empresa o solo en la cotización |
| Precios de insumos, tarifas de mano de obra | Ingeniero de costos, presupuestista | Empresa o solo en la cotización |
| Cantidades base y factores de estimación por área | Ingeniero de costos | Empresa o solo en la cotización |
| Metrado de cada partida | Presupuestista; inspector en su visita | Cotización o visita |
| Incluir Sí/No por especialidad, subespecialidad y partida | Presupuestista | Cotización |
| Gastos generales, utilidad, contingencia, imprevistos, transporte, descuento | Según permiso | Valor por defecto de la empresa, editable en la cotización |
| IGV y moneda | Administrador | Empresa, editable en la cotización con permiso |
| Condiciones, forma de pago, exclusiones, vigencia, logotipo, plantillas | Administrador, presupuestista | Empresa o cotización |
| Roles y permisos | Administrador | Empresa |

No se edita: importes calculados, cotizaciones aprobadas, visitas validadas ni registro de auditoría.

Editar en una cotización nunca cambia el catálogo. Editar el catálogo nunca cambia una cotización existente: en los borradores se ofrece actualizar precios y se muestra el impacto antes de aceptar.

## 4. Motor de cálculo

Orden de aplicación:

1. Precio unitario = materiales + mano de obra + equipos + herramientas + subcontratos. Redondeo a 2 decimales.
2. Parcial = metrado (3 decimales) × precio unitario. Redondeo a 2 decimales.
3. **Costo directo (CD)** = suma de parciales activos.
4. Contingencia, imprevistos y transporte = CD × % (o monto fijo). Valor inicial: 0.
5. Gastos generales = CD × %.
6. Utilidad = CD × %.
7. Subtotal = pasos 3 a 6.
8. Base imponible = subtotal - descuento.
9. IGV = base imponible × tasa.
10. **Total = base imponible + IGV.**

El requerimiento restaba el descuento después del IGV. Se propone restarlo antes para no cobrar impuesto sobre un monto no facturado. **Debe validarlo el contador.**

Otras reglas:

- Aritmética decimal exacta y redondeo comercial (0.5 hacia arriba, alejándose de cero). Nunca `float`.
- Si el área o el CD es cero, costo por m² y participación muestran cero.
- El costo por m² se muestra con y sin IGV.
- El desglose por materiales y mano de obra se ajusta para sumar exactamente el parcial. En el Excel actual difiere del CD en unos S/ 17 por redondeo.
- Gastos generales: por porcentaje o detallados en la especialidad 27, nunca ambos.
- Herramientas: porcentaje de mano de obra o monto fijo.
- Mano de obra por categoría: operario, oficial, peón y otras. Horas por unidad = trabajadores × horas de jornada / rendimiento diario.
- Escenarios: cada partida puede tener un APU propio por escenario. Si no lo tiene, se usa un porcentaje y se rotula `Simulado`.
- El navegador muestra un cálculo inmediato; el servidor recalcula y guarda el valor definitivo.

## 5. Estimación rápida por área

Conserva la lógica de la hoja `Parametros`: cantidad base (referencia de 2 pisos de 95 m²) por un factor.

| Método | Factor |
|---|---|
| Área total | área total / 190 |
| Área de planta | área por piso / 95 |
| Perímetro | raíz(área por piso / 95) |
| Fachada | raíz(área por piso / 95) × pisos / 2 |
| Niveles | pisos / 2 |
| Fijo | 1 |

Mejoras: área distinta por piso, varias tipologías de referencia y límite de uso. El Excel admite hasta 20 pisos, pero mantiene la misma cimentación con 3 o con 20 y deja las zapatas en cero. Por eso la estimación automática se habilita hasta 3 pisos (configurable); desde ahí exige metrado estructural de planos.

La estimación no dimensiona estructuras ni reemplaza el criterio de un profesional responsable.

## 6. Módulos y plataformas

| Módulo | Etapa | Web y escritorio | Celular |
|---|---|---|---|
| Empresas, usuarios, permisos | 1 | Completo | No |
| Clientes y proyectos | 1 | Completo | Consultar y crear |
| Catálogo, insumos y APU | 1 | Completo | Consulta |
| **Visitas y metrado de campo** | 1 | Programar y validar | **Completo, sin internet** |
| **Cotización, estimación y versiones** | 1 | Completo | Ver, activar o desactivar, aprobar |
| Exportación Excel y PDF | 1 | Completo | Compartir PDF |
| Dashboard | 1 básico, 2 completo | Completo | Resumen |
| Metrado de gabinete e importación | 2 | Completo | No |
| Proveedores y comparaciones | 2 | Completo | Consultar y registrar precio |
| Cronograma y Curva S | 3 | Completo | Consulta |
| Parte diario, almacén, restricciones | 3 | Completo | Completo, sin internet |
| Adicionales, deductivos y valorizaciones | 3 | Completo | Consulta |
| Planes y cobro del SaaS | 4 | Completo | No |

La etapa 1 usa una web instalable en computadora y celular. La app para tiendas (Capacitor) llega en la etapa 3 con el mismo código. Como la visita inicia el flujo, su uso en celular no puede esperar a esa etapa.

En el escritorio se trabaja con internet. Sin internet solo funcionan visitas y registros de obra.

### Haberes que faltaban en el requerimiento

- Rol **Inspector**, con acceso solo a sus visitas.
- Adicionales y deductivos: todo cambio después de aceptar se registra aparte y no altera la cotización aceptada.
- Valorizaciones, adelantos y saldo por cobrar.
- Alerta de precios vencidos antes de aprobar.
- Cronograma con dependencias, trabajos en paralelo, domingos y feriados. El Excel programa todo en fila y coloca los puntos de agua después de la pintura.
- Partidas ausentes en el catálogo del Excel: escaleras, cisterna y tanque, gas, seguridad en obra, y equipos y herramientas (hoy en cero).
- Protección de datos personales de clientes (Ley N.° 29733).

### Fuera de alcance

Facturación electrónica SUNAT, planillas, contabilidad, cálculo estructural, lectura automática de planos o BIM e importación de S10. Se pueden evaluar después.

## 7. Roles

| Rol | Visita | Cotización | Márgenes | Aprobar | Catálogo |
|---|---|---|---|---|---|
| Superadministrador | Soporte auditado | Soporte auditado | No | No | Plantillas globales |
| Administrador de empresa | Todo | Todo | Sí | Sí | Sí |
| Ingeniero de costos | Validar | Editar | Sí | Configurable | Sí |
| Presupuestista | Validar | Editar | Configurable | No | Precios |
| Arquitecto | Ver | Comentar y metrar | No | No | Ver |
| Supervisor | Ver | Ver | No | No | Ver |
| Inspector | Las asignadas | No | No | No | Descripciones |
| Usuario de consulta | Ver | Ver | No | No | Ver |
| Cliente | No | Las suyas, versión comercial | No | Aceptar o rechazar | No |

Son valores iniciales. Cada empresa puede ajustar los permisos.

## 8. Arquitectura

```mermaid
flowchart TB
  W[Angular: web, escritorio y celular] -->|HTTPS, cookie HttpOnly| N[Nginx]
  N --> API[API NestJS]
  API --> PG[(PostgreSQL con RLS)]
  API --> R[(Redis: sesiones y colas)]
  API --> S3[(S3: fotos y documentos)]
  API --> KC[Keycloak: acceso y MFA]
  R --> WK[Worker: Excel y PDF]
  WK --> PG
  WK --> S3
```

- **Sesión:** la API gestiona el intercambio con Keycloak. Los tokens nunca llegan al navegador.
- **Aislamiento:** toda tabla de negocio lleva `empresa_id`, con RLS forzado. La API usa un usuario de base de datos sin privilegio para saltarse RLS y fija la empresa dentro de cada transacción.
- **Concurrencia:** cada cotización tiene número de revisión. Guardar sobre una revisión vieja devuelve conflicto y muestra las diferencias.
- **Sin internet:** los registros se crean con UUID en el dispositivo y se envían con reintento seguro, sin duplicar.
- **Excel:** el texto que empiece con `=`, `+`, `-` o `@` se exporta como texto. Los archivos importados se validan por tipo, tamaño y contenido.

### Modalidad inicial: uso interno

Por ahora el sistema lo usa una sola empresa, instalado con Docker Compose en un equipo de la oficina y accesible desde su red local.

- **Se conserva:** `empresa_id`, RLS, roles y auditoría. Agregarlos después obligaría a rehacer la base de datos.
- **Se posterga:** planes, cobro, registro público de empresas y acceso de clientes externos. La cotización se entrega en PDF o Excel.
- **HTTPS también en la red local:** el navegador lo exige para instalar la web y trabajar sin internet en el celular. Se usará un certificado propio instalado en cada equipo, o un dominio con certificado gratuito.
- **Visitas:** el inspector descarga sus visitas en la oficina, trabaja sin conexión y sincroniza al volver. Para sincronizar desde la calle se puede añadir una VPN.
- **Respaldos:** copia diaria automática y otra fuera del equipo, en disco externo o nube, con prueba de restauración.
- **Almacenamiento y Redis:** servicio local compatible con S3 y Valkey, ambos sin costo de licencia.

```text
apps/
  web/                Angular
  api/                NestJS
    src/modules/      identidad, empresas, clientes, proyectos, catalogo,
                      apu, visitas, metrados, cotizaciones, exportacion,
                      proveedores, reportes, auditoria
                      (cada uno: domain, application, infrastructure, http)
  worker/             Generación de Excel y PDF
packages/
  motor-calculo/      Fórmulas puras, usadas por web y API
  contratos/          Tipos generados desde OpenAPI
prisma/               Esquema, migraciones y datos demostrativos
infra/                Docker Compose, Nginx, Keycloak, respaldos
docs/
```

## 9. Modelo de datos

Todas las tablas incluyen `empresa_id`, fechas y usuario responsable. Importes y cantidades en `DECIMAL`.

```mermaid
erDiagram
  EMPRESA ||--o{ MEMBRESIA : tiene
  USUARIO ||--o{ MEMBRESIA : pertenece
  ROL ||--o{ MEMBRESIA : asigna
  EMPRESA ||--o{ CLIENTE : registra
  CLIENTE ||--o{ PROYECTO : encarga
  PROYECTO ||--|{ PROYECTO_NIVEL : tiene
  PROYECTO ||--o{ VISITA : recibe
  PROYECTO ||--o{ COTIZACION : tiene

  ESPECIALIDAD ||--o{ ESPECIALIDAD : agrupa
  ESPECIALIDAD ||--o{ PARTIDA : contiene
  PARTIDA ||--o{ APU : define
  PARTIDA ||--o{ PARAMETRO_ESTIMACION : estima
  APU ||--|{ APU_RECURSO : compone
  RECURSO ||--o{ APU_RECURSO : usa
  RECURSO ||--o{ PRECIO_RECURSO : historial
  PROVEEDOR ||--o{ PRECIO_RECURSO : oferta

  VISITA ||--o{ VISITA_METRADO : mide
  VISITA ||--o{ ARCHIVO : adjunta
  PARTIDA |o--o{ VISITA_METRADO : referencia

  COTIZACION ||--|{ COTIZACION_VERSION : versiona
  COTIZACION_VERSION ||--|{ COT_ESPECIALIDAD : incluye
  COT_ESPECIALIDAD ||--o{ COT_PARTIDA : incluye
  COT_PARTIDA ||--o{ COT_METRADO : sustenta
  COT_PARTIDA ||--o{ COT_APU_RECURSO : copia
  VISITA_METRADO |o--o{ COT_METRADO : origina
  COTIZACION_VERSION ||--o{ APROBACION : registra

  COTIZACION_VERSION |o--o| OBRA : genera
  OBRA ||--o{ ACTIVIDAD : programa
  OBRA ||--o{ PARTE_DIARIO : reporta
  OBRA ||--o{ MOVIMIENTO_ALMACEN : controla
  OBRA ||--o{ ADICIONAL : modifica
```

Decisiones clave:

- `COT_PARTIDA` y `COT_APU_RECURSO` son **copias** del catálogo. Por eso un cambio de precios no altera cotizaciones existentes.
- `activo` se guarda por separado en especialidad, subespecialidad y partida. Una partida suma solo si todos sus niveles están activos; al reactivar, vuelve la selección anterior.
- La versión aprobada queda bloqueada también en la base de datos, no solo en la pantalla.
- `AUDITORIA` registra valor anterior, valor nuevo, usuario, fecha y motivo. Solo permite agregar.
- Las tablas de obra se crean en la etapa 3 y dependen de la versión aceptada.

Estados de cada versión: `Borrador`, `En revisión`, `Aprobada`, `Enviada`, `Aceptada`, `Rechazada`, `Vencida`. Desde `Aprobada` es inmutable.

## 10. Equivalencia de especialidades

| Excel | Requerimiento |
|---|---|
| Preliminares | 1 y 2 |
| Movimiento de tierras | 4 |
| Estructuras | 5, 6 y 7 |
| Albañilería | 9 y 11 (tarrajeos); 12 (cielo raso) |
| Pisos y revestimientos | 13 y 11 (enchapes) |
| Acabados | 14, 16, 17 y 23 |
| Instalaciones sanitarias | 18 |
| Instalaciones eléctricas | 19 |
| Exteriores y entrega | 25 y 26 |

La especialidad 10 (Arquitectura) será un grupo que contiene las especialidades 9 y 11 a 17, para no contar dos veces.

## 11. Pruebas de aceptación añadidas

Además de las 10 del requerimiento:

| Prueba | Resultado esperado |
|---|---|
| Datos del Excel, 1 piso de 90 m² | CD 125,288.58; total 174,451.83 |
| Datos del Excel, 3 pisos de 100 m² | CD 371,585.64; total 517,395.84 |
| Visita registrada sin internet y enviada dos veces | Se guarda una sola vez |
| Visita validada con metrado distinto al estimado | Muestra ambos y espera decisión |
| Inspector consulta un precio por la API | Acceso denegado |
| Aprobar con una partida provisional sin APU | Bloqueado |

Los totales usan 10 % de gastos generales, 8 % de utilidad y 18 % de IGV. Los precios del Excel son ilustrativos y se cargarán como `Simulados`.

## 12. Etapas

1. **Cotizar desde la visita:** base segura, catálogo, visitas, cotización, versiones, Excel y PDF. Primera versión para probar con usuarios reales.
2. **Ingeniería y análisis:** metrado de gabinete, importación, proveedores, comparaciones y dashboard completo.
3. **Control de obra y app móvil:** cronograma, parte diario, almacén, restricciones, adicionales y valorizaciones.
4. **Comercialización (en espera mientras el uso sea interno):** planes, cobro, revisión de seguridad, restauración de respaldos y despliegue.
