# Instalación y uso en Windows

Requisitos: Docker Desktop en ejecución ("Engine running") y Git.

## Instalar

En PowerShell normal, sin administrador:

```bash
cd $HOME
```

```bash
git clone -b claude/intelligent-ritchie-f0y79g https://github.com/JoeHuarag/SIS-COSTOS.git
```

```bash
cd SIS-COSTOS
```

```bash
powershell -ExecutionPolicy Bypass -File .\iniciar.ps1
```

El script pide la razón social y los datos del administrador, crea las claves y levanta el sistema. La primera vez descarga cerca de 1 GB. Al terminar muestra el usuario y una clave temporal, y abre el sistema, normalmente en `http://localhost:8080`.

La clave nueva debe tener al menos 12 caracteres.

**Guarde una copia del archivo `.env` en un lugar seguro.** Contiene las claves de la base de datos. No lo suba a GitHub ni lo comparta.

## Uso diario

El sistema arranca solo al abrir Docker Desktop.

| Tarea | Comando, dentro de la carpeta `SIS-COSTOS` |
|---|---|
| Detener | `docker compose stop` |
| Volver a iniciar | `docker compose start` |
| Ver el estado | `docker compose ps` |

**No use `docker compose down -v`: borra todos los datos.**

## Catálogo y APU

La instalación trae dos catálogos que conviven:

| Catálogo | Códigos | Contenido |
|---|---|---|
| Excel de referencia | `01.01` a `27` | 67 partidas con precios **simulados**. Entran solo donde al maestro le falta un precio |
| Maestro | `CM01.01.01` en adelante | 369 partidas para Lima y Callao, sin IGV, consultadas el 23/12/2026 |

En el catálogo maestro:

- La mano de obra es la oficial de CAPECO-FTCCP y vence el **31/12/2026**. En *Análisis de precios unitarios (APU)*, *Actualizar con CAPECO* lee la tabla oficial de su web, cambia *Operario*, *Oficial* y *Peón* y recalcula todas sus partidas. Necesita internet. La tabla sale una vez al año, entre diciembre y enero; mientras no esté, el botón avisa y no cambia nada.
- CAPECO no publica en su web precios de materiales ni de partidas. Esos se cambian en *Insumos*.
- Los materiales tienen precio comercial y cada insumo indica su fuente. Los rendimientos, cuadrillas y consumos son criterio técnico: valídelos con su experiencia.
- 156 partidas tienen precio completo. Las otras 213 dicen **por cotizar**: les falta el precio de algún material, equipo o servicio, que aparece con S/ 0.00. En *Insumos*, marque *Solo por cotizar* para ver la lista y escriba los precios.
- La estimación por área usa este catálogo. Si a una partida le falta un precio, entra en su lugar la del Excel; al completarlo, las cotizaciones nuevas ya usan la del maestro. Cada partida muestra a cuál reemplaza.
- El resto se agrega con *Agregar partida*, *Del catálogo*. La cotización avisa si una partida incluida está incompleta.


- **Insumos:** escriba el precio en la tabla y pulse Enter. Se quita la marca de simulado y se recalculan las partidas que lo usan. El precio anterior queda en *Historial de precios*.
- **Análisis de precios unitarios (APU):** muestra solo las partidas que usted agregó. *Agregar partida* abre el análisis: elija *Especialidad*, *Clasificación* y *Partida* para traer una guardada, o escriba la suya, y pulse *Agregar a la lista*. La X la quita de la lista, no del catálogo. La lista es de toda la empresa. El presupuesto desde el área o el plano usa todo el catálogo, esté o no en la lista.
- **Llevar a cotización:** en esa lista, marque las partidas y pulse *Llevar a cotización*. Elija una cotización nueva o un borrador. Las que lleva salen de la lista y siguen en el catálogo; para conservarlas en la lista, desmarque *Quitar de la lista al llevarlas*. Si el proyecto tiene un plano medido, puede elegirlo para llenar los metrados.
- **Cambiar una partida:** ábrala desde la lista para cambiar consumos, desperdicio o rendimiento. El precio unitario cambia mientras escribe y se guarda con *Guardar*.
- **Especialidades:** son los títulos con que se ordena la cotización. Se abren desde *Análisis de precios unitarios (APU)*, con el botón *Especialidades y unidades*. Cada una muestra debajo sus clasificaciones. Se pueden crear, ordenar, desactivar o duplicar con todas sus partidas. Aquí también están las unidades. El catálogo inicial tiene ocho principales, de *Obras provisionales y trabajos preliminares* a *Comunicaciones y sistemas especiales*.
- **Buscar por especialidad:** en *Análisis de precios unitarios (APU)*, elija la especialidad y la lista muestra solo las que agregó de ella. Dentro de una partida, los campos *Especialidad*, *Clasificación* y *Partida* permiten pasar a otra sin volver a la lista. Para mover una partida de especialidad se usa *Pertenece a*.

El análisis agrupa los insumos en mano de obra, materiales, equipos, transporte y subcontratos, cada uno con su subtotal:

| Columna | Qué se escribe |
|---|---|
| Cuadrilla | Número de trabajadores o equipos, solo en insumos medidos por hora. La cantidad sale sola: cuadrilla × horas de jornada ÷ rendimiento |
| Cantidad | Consumo por unidad. Donde hay cuadrilla, se puede escribir si está vacía |
| Cantidad con unidad %MO | Porcentaje del costo de mano de obra, por ejemplo 3 |

El *Metrado* del pie sirve para probar cuánto costaría y cuántos días tomaría. No se guarda.

El desperdicio aumenta el consumo. La *Jornada* se elige en cada partida, de 1 a 8 horas; las que no se tocan usan la de *Empresa*. El rendimiento es lo que se avanza en esa jornada: al cambiarla en una partida se ajusta solo, en proporción, y puede corregirlo.

El rendimiento se calcula solo: rendimiento = cuadrilla × jornada ÷ horas-hombre.

- **Si tiene las horas-hombre de una tabla:** escriba la cuadrilla y luego las horas en *Cantidad*. El rendimiento sale solo, y las horas de los demás trabajadores se recalculan con él.
- **Si cambia el personal:** se mantiene el total de horas-hombre por unidad y sube o baja el rendimiento. De 1 operario y 1 peón a 5 y 5, 30 m² pasan a 150 m². Cambiar un equipo no altera el rendimiento.
- **Si escribe el rendimiento:** se recalculan las horas-hombre.
- **Si agrega un trabajador nuevo:** suma sus horas y el rendimiento no cambia.

## Cotizaciones

El menú *Trabajo* sigue el orden de una cotización: *Proyectos*, *Planos*, *APU* y *Cotizaciones*. Lo que se toca de vez en cuando está en *Configuración*.

1. En *Inicio*, pulse *Cotizar con plano* o *Cotizar sin plano*. Desde ahí también puede crear el proyecto y el cliente. *Nueva cotización*, en *Cotizaciones*, abre lo mismo.
2. Con plano, vea la sección siguiente. Sin plano, elija el tipo de cotización:
   - **Por actividades:** empieza vacía y lleva solo lo que agregue. El área es opcional.
   - **Vivienda completa:** trae todas las partidas de una casa con el metrado estimado.

Cada borrador muestra arriba su avance: *Partidas*, *Metrado*, *Precios y totales* y *Aprobar*. Pulse un paso para ir a lo que falta.

*Inicio* muestra las 5 últimas cotizaciones y los planos que aún no tienen una. La lista de *Cotizaciones* muestra las 10 cotizaciones más recientes. Con *Anteriores* ve las demás; la búsqueda revisa todas.

### Por actividades

1. Pulse *Agregar partidas*, marque las que necesite y pulse *Agregar*. Aparecen primero las de su lista de APU; marque *Buscar también en el catálogo completo* para ver el resto.
2. Cada una entra con el precio de su APU. El metrado sale del plano si lo mide, o estimado si depende del área. Lo demás dice **por llenar**: escríbalo, porque con metrado cero no se puede aprobar.
3. La X quita una partida. Su nombre abre el APU; si lo cambia, use *Actualizar precios del catálogo* para traerlo a la cotización.

- Si agrega otra vez la misma partida, entra por llenar, para separar el metrado por piso o ambiente.
- Si dos partidas distintas usan la misma cantidad del plano, por ejemplo dos tipos de puerta, el sistema avisa para que reparta el metrado.
- Para algo que no tiene APU, use *Solo para esta cotización* y escriba descripción, unidad, metrado y precio.

### Vivienda completa

1. El sistema estima los metrados con las reglas del Excel y enciende 41 partidas, el mismo alcance que cotiza el Excel. Las demás se ven con *Mostrar partidas no incluidas*.
2. Encienda o apague especialidades y partidas. Apagar *Arquitectura* apaga también sus subespecialidades.
3. Escriba encima del metrado o del precio para reemplazarlos. Queda la marca *manual*: púlsela, o borre la celda, para volver al valor calculado.
4. Ajuste gastos generales, utilidad, descuento e IGV en *Totales* y pulse *Guardar*.

Para eliminar una cotización, use el icono de su fila o *Eliminar* en el menú de tres puntos. No se puede deshacer. Si solo quiere descartarla y conservarla, use *Anular*. Las aprobadas no se eliminan. Si elimina la última, su número se vuelve a usar.

| Regla | Detalle |
|---|---|
| Precios | Se copian del catálogo al crear la cotización. No cambian hasta usar *Actualizar precios del catálogo*, que muestra el efecto antes de aceptar |
| Descuento | Se resta antes del IGV |
| Unidades enteras | La estimación redondea hacia arriba puertas, puntos y aparatos |
| Más de 3 pisos | Avisa que las estructuras deben metrarse según planos |
| Márgenes | Sin el permiso de márgenes solo se ve el costo directo |

La estimación de cada partida (método, cantidad base y si entra encendida) se cambia en *Análisis de precios unitarios (APU)*, y rige para las cotizaciones nuevas. Una partida sin estimación y no encendida ya no se copia a las cotizaciones nuevas: se agrega desde el catálogo.

### Aprobar y entregar

1. En *Para el cliente* escriba la validez, la forma de pago, el plazo y lo que no incluye.
2. *Descargar* genera el PDF para el cliente, solo con las partidas principales y sus totales, un PDF detallado y un Excel con fórmulas. Mientras no esté aprobada, todos dicen BORRADOR.
3. *Aprobar* cierra la cotización. No se puede modificar ni anular, tampoco desde la base de datos.
4. Para cambiar algo después, pulse *Nueva versión*: copia todo con el mismo número y termina en V2, V3, etc. La anterior se conserva y figura como *Reemplazada* cuando se aprueba la nueva.

| Regla | Detalle |
|---|---|
| No deja aprobar | Si una partida incluida tiene metrado cero, precio cero o insumos por cotizar |
| Precios simulados | Pide aceptarlos y queda anotado en el historial. Reemplácelos antes de entregar a un cliente |
| Quién aprueba | Administrador e ingeniero de costos. Se cambia en *Roles* |
| Datos del documento | Los de la empresa, el cliente y la obra quedan fijos al aprobar. Complete antes el RUC y la dirección en *Empresa* |
| Qué ve el cliente | El total de cada partida principal, gastos generales, utilidad, IGV y total. Los metrados y precios unitarios salen solo en el PDF detallado y en el Excel. Las notas internas y los insumos no salen en ninguno |

## Cotizar desde un plano

Admite PDF, JPG y PNG de hasta 25 MB. Un archivo de AutoCAD se exporta antes a PDF, con todas las plantas en un solo archivo.

Al abrir un PDF con líneas, el sistema lo lee en su propia PC y propone la escala, el contorno exterior de cada planta y a qué pisos corresponde. **Confirme siempre dos cosas antes de cotizar:** que el contorno verde siga la planta y que la línea morada mida lo que dice su cota.

- La escala sale de las cotas, también si AutoCAD las exportó como trazos. Si no puede leerlas, propone la del rótulo y espera su confirmación: un PDF impreso a otro tamaño no respeta su rótulo.
- El área incluye muros exteriores, balcones con parapeto y escalera. Los patios y ductos se restan a mano con *Vacío*.
- El piso sale del título, por ejemplo «PLANTA TERCER Y CUARTO PISO». Los dibujos sin número de piso no se agregan.

### Cantidades

Con el contorno listo, el sistema busca dentro de cada planta puertas, ventanas, mamparas, muros, columnas, inodoros, lavatorios y duchas. Los muestra en la tabla *Cantidades por piso*, debajo del plano, y marca cada uno en el dibujo: verde si está confirmado, naranja si falta confirmarlo.

1. **Revise la lista.** Lo que se ve claro viene marcado. Lo dudoso viene sin marcar y no entra al presupuesto hasta que lo marque. Corrija, quite o agregue filas.
2. **Escriba la altura de piso a techo.** Una planta no la trae y sin ella no se miden muros ni columnas.
3. **Escriba el alto** de ventanas, mamparas y parapetos.
4. Pulse *Cotizar por actividades* o *Cotizar vivienda completa*.

| Se lee del plano | Se usa en |
| --- | --- |
| Puertas, inodoros, lavatorios y duchas | Sus partidas, por unidad |
| Ventanas y mamparas | Sus partidas, en m² |
| Muros | Muro de soga o de cabeza, tarrajeo, empastado y pintura interior |
| Columnas | Concreto y encofrado de columnas |

- Todo se multiplica por los pisos del contorno.
- El largo de los muros no incluye puertas ni mamparas, y las ventanas se descuentan. No se agrega el tramo de muro sobre las puertas ni se descuenta de la pintura el enchape de los baños.
- El acero, las vigas, la cimentación, los techos y los puntos de agua y luz no están en una planta de arquitectura: se siguen estimando por área.
- En la cotización cada metrado dice de dónde sale: *del plano*, *estimado* o *manual*. Lo escrito a mano manda.
- Si falta leer un piso, todo se estima por área hasta completarlo.
- Un plano escaneado no se puede leer: agregue las filas a mano. En un plano sin capas o con muchas tramas se reconoce menos.
- Para que una partida propia use una cantidad del plano, elíjala en la partida, en *Opciones avanzadas*, *Si el plano se lee, usa*.

### Corregir o marcar a mano

Pulse *Corregir a mano*. En fotos y escaneos, que no traen líneas, este es el único camino.

1. **Escala:** pulse los dos extremos de una cota que conozca y escriba su medida en metros. Use la cota más larga que encuentre. Cada página lleva su propia escala.
2. **Compruebe la escala** midiendo otra cota con *Longitud*. Si no coincide, márquela otra vez.
3. **Área:** pulse las esquinas del área techada de cada piso y cierre en el primer punto. Con la tecla Mayús la línea sale recta. Si varios pisos son iguales, dibuje uno y asígnele todos.
   En un PDF exportado de AutoCAD, el punto se pega a la esquina o al cruce de líneas más cercano, señalado con un cuadro rosado. Desmarque *Pegar a esquinas* para marcar libre. En fotos y escaneos no hay esquinas que detectar y se marca a pulso.
4. **Vacío:** marque patios, ductos o vacíos que se restan.
5. Pulse *Cotizar por actividades* o *Cotizar vivienda completa*.

Para acercar, use los botones o Ctrl y la rueda del mouse. Para corregir un contorno, elija *Mover*, púlselo y arrastre sus puntos.

Los planos quedan en *Planos*. Si corrige uno ya cotizado, la cotización avisa que difiere y ofrece *Traer del plano*: nada cambia solo y se conserva lo escrito a mano. En un plano cargado antes, pulse *Leer del plano* en la tabla de cantidades. Para eliminar un plano, use el icono de su fila: los borradores que lo usaban conservan sus áreas y metrados. Un plano usado en una cotización aprobada no se puede eliminar.

Una foto tomada de lado deforma las medidas: use el PDF o un escaneo.

## Actualizar

```bash
git pull
```

```bash
powershell -ExecutionPolicy Bypass -File .\iniciar.ps1
```

Los datos se conservan.

## Compartir en la red local

Para que otra persona entre desde su equipo, conectado al mismo wifi o router:

```bash
powershell -ExecutionPolicy Bypass -File .\iniciar.ps1 -Red
```

1. Acepte los dos avisos de Windows: el permiso del cortafuegos y el certificado.
2. El script muestra la dirección, por ejemplo `https://192.168.1.50:8443`. Desde ahora también se usa en esta PC.
3. En *Usuarios*, cree una cuenta para la otra persona y entréguele la clave temporal. No comparta la suya.
4. En el otro equipo, abra esa dirección en el navegador.

| Rol | Qué puede hacer |
|---|---|
| Usuario de consulta | Ver cotizaciones, planos y catálogo. No cambia nada ni ve utilidad ni total |
| Presupuestista | Además crea y edita cotizaciones, y ve los totales |

El navegador del otro equipo avisa que la conexión no es privada, porque el certificado es propio. Se puede continuar con *Configuración avanzada*. Para quitar el aviso, copie allí el archivo `certificado-red.crt` y ejecute en esa carpeta:

```bash
certutil -user -addstore Root certificado-red.crt
```

- Esta PC debe estar encendida, con Docker Desktop abierto.
- Si la dirección cambia, ejecute `iniciar.ps1`: detecta la nueva y la muestra. Para que no cambie, reserve la dirección de esta PC en el router.
- Úselo en la red de su casa u oficina, no en un wifi público.

Para volver a dejarlo solo en esta PC:

```bash
powershell -ExecutionPolicy Bypass -File .\iniciar.ps1 -SoloEstaPC
```

## Empezar de nuevo

Elimina las cotizaciones y los planos. Conserva clientes, proyectos, insumos, precios, APU y usuarios. Las cotizaciones aprobadas y sus planos no se eliminan.

```powershell
powershell -ExecutionPolicy Bypass -File .\limpiar.ps1
```

Muestra cuántos registros eliminará y pide escribir `BORRAR`. Antes guarda una copia de la base de datos en la carpeta `respaldos`, que contiene los datos de la empresa: no la comparta. Si no quedan cotizaciones, la numeración vuelve a empezar en 0001.

Para volver a una copia, use su nombre en el segundo comando. Se pierde lo registrado después de esa copia.

```powershell
docker compose stop api
docker compose cp respaldos/NOMBRE.dump postgres:/tmp/respaldo.dump
docker compose exec -T postgres pg_restore -U postgres -d construct --clean --if-exists --single-transaction /tmp/respaldo.dump
docker compose start api
```

## Problemas frecuentes

| Síntoma | Solución |
|---|---|
| "Docker no responde" | Abra Docker Desktop y espere "Engine running" |
| "port is already allocated" | Otro programa tomó el puerto después de instalar. Cierre ese programa y ejecute otra vez `iniciar.ps1` |
| "No terminó de iniciar" | Envíe el resultado de los dos comandos que muestra el script |
| El otro equipo no abre la dirección | Confirme que esté en el mismo wifi, no en la red de invitados. En Windows, marque la red de esta PC como *Red privada* y ejecute otra vez `iniciar.ps1 -Red`, aceptando el permiso |
| Cuenta bloqueada | Tras 5 claves erróneas hay que esperar entre 1 y 15 minutos |

## Límites de esta parte

- Se puede abrir desde otros equipos de la misma red, no desde internet.
- Todavía no hay respaldo automático. No registre información que no pueda volver a escribir.
- No hay envío de correos: el administrador entrega las claves temporales.
