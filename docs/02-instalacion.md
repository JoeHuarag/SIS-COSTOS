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

- La mano de obra es la oficial de CAPECO-FTCCP y vence el **31/12/2026**. En *Insumos*, *Actualizar con CAPECO* lee la tabla oficial de su web, cambia *Operario*, *Oficial* y *Peón* y recalcula todas sus partidas. Necesita internet. La tabla sale una vez al año, entre diciembre y enero; mientras no esté, el botón avisa y no cambia nada.
- CAPECO no publica en su web precios de materiales ni de partidas. Esos se cambian en *Insumos*.
- Los materiales tienen precio comercial y cada insumo indica su fuente. Los rendimientos, cuadrillas y consumos son criterio técnico: valídelos con su experiencia.
- 156 partidas tienen precio completo. Las otras 213 dicen **por cotizar**: les falta el precio de algún material, equipo o servicio, que aparece con S/ 0.00. En *Insumos*, marque *Solo por cotizar* para ver la lista y escriba los precios.
- La estimación por área usa este catálogo. Si a una partida le falta un precio, entra en su lugar la del Excel; al completarlo, las cotizaciones nuevas ya usan la del maestro. Cada partida muestra a cuál reemplaza.
- El resto se agrega con *Agregar partida*, *Del catálogo*. La cotización avisa si una partida incluida está incompleta.


- **Insumos:** escriba el precio en la tabla y pulse Enter. Se quita la marca de simulado y se recalculan las partidas que lo usan. El precio anterior queda en *Historial de precios*.
- **Partidas y APU:** abra una partida para cambiar consumos, desperdicio o rendimiento. El precio unitario cambia mientras escribe y se guarda con *Guardar*.
- **Especialidades:** son los títulos con que se ordena la cotización. Se abren desde *Partidas y APU*, con el botón *Especialidades y unidades*. Cada una muestra debajo sus clasificaciones. Se pueden crear, ordenar, desactivar o duplicar con todas sus partidas. Aquí también están las unidades.

Cada insumo del APU se calcula de una de estas formas:

| Cálculo | Valor que se escribe | Consumo por unidad |
|---|---|---|
| Cantidad | Consumo directo | Valor |
| Cuadrilla | Número de trabajadores o equipos | Valor × horas por jornada ÷ rendimiento |
| % mano de obra | Porcentaje, por ejemplo 3 | Porcentaje del costo de mano de obra |

El desperdicio aumenta el consumo. Las horas por jornada se cambian en *Empresa*.

## Cotizaciones

1. En *Cotizaciones*, pulse *Nueva cotización*. Desde ahí también puede crear el proyecto y el cliente.
2. Elija cómo obtener las áreas: *Escribir pisos y metros* o *Cargar plano* (vea la sección siguiente). El sistema estima los metrados con las reglas del Excel y enciende 41 partidas, el mismo alcance que cotiza el Excel. Las demás se ven con *Mostrar partidas no incluidas*.
3. Encienda o apague especialidades y partidas. Apagar *Arquitectura* apaga también sus subespecialidades.
4. Escriba encima del metrado o del precio para reemplazarlos. Queda la marca *manual*: púlsela, o borre la celda, para volver al valor calculado.
5. Ajuste gastos generales, utilidad, descuento e IGV en *Totales* y pulse *Guardar*.

| Regla | Detalle |
|---|---|
| Precios | Se copian del catálogo al crear la cotización. No cambian hasta usar *Actualizar precios del catálogo*, que muestra el efecto antes de aceptar |
| Descuento | Se resta antes del IGV |
| Unidades enteras | La estimación redondea hacia arriba puertas, puntos y aparatos |
| Más de 3 pisos | Avisa que las estructuras deben metrarse según planos |
| Márgenes | Sin el permiso de márgenes solo se ve el costo directo |

La estimación de cada partida (método, cantidad base y si entra encendida) se cambia en *Partidas y APU*, y rige para las cotizaciones nuevas. Una partida sin estimación y no encendida ya no se copia a las cotizaciones nuevas: se agrega desde el catálogo.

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
- No mide partidas como muros, puertas o acero: esas cantidades se estiman por área o se escriben en la cotización.

### Corregir o marcar a mano

Pulse *Corregir a mano*. En fotos y escaneos, que no traen líneas, este es el único camino.

1. **Escala:** pulse los dos extremos de una cota que conozca y escriba su medida en metros. Use la cota más larga que encuentre. Cada página lleva su propia escala.
2. **Compruebe la escala** midiendo otra cota con *Longitud*. Si no coincide, márquela otra vez.
3. **Área:** pulse las esquinas del área techada de cada piso y cierre en el primer punto. Con la tecla Mayús la línea sale recta. Si varios pisos son iguales, dibuje uno y asígnele todos.
   En un PDF exportado de AutoCAD, el punto se pega a la esquina o al cruce de líneas más cercano, señalado con un cuadro rosado. Desmarque *Pegar a esquinas* para marcar libre. En fotos y escaneos no hay esquinas que detectar y se marca a pulso.
4. **Vacío:** marque patios, ductos o vacíos que se restan.
5. Pulse *Cotizar con estas áreas*.

Para acercar, use los botones o Ctrl y la rueda del mouse. Para corregir un contorno, elija *Mover*, púlselo y arrastre sus puntos.

Los planos quedan en *Planos*. Si corrige uno ya cotizado, la cotización avisa que difiere y ofrece *Usar áreas del plano*: nada cambia solo. Un plano usado en una cotización no se puede eliminar.

Una foto tomada de lado deforma las medidas: use el PDF o un escaneo.

## Actualizar

```bash
git pull
```

```bash
powershell -ExecutionPolicy Bypass -File .\iniciar.ps1
```

Los datos se conservan.

## Problemas frecuentes

| Síntoma | Solución |
|---|---|
| "Docker no responde" | Abra Docker Desktop y espere "Engine running" |
| "port is already allocated" | Otro programa tomó el puerto después de instalar. Cierre ese programa y ejecute otra vez `iniciar.ps1` |
| "No terminó de iniciar" | Envíe el resultado de los dos comandos que muestra el script |
| Cuenta bloqueada | Tras 5 claves erróneas hay que esperar entre 1 y 15 minutos |

## Límites de esta parte

- Solo se puede abrir desde la misma PC. El acceso desde otros equipos y celulares se habilitará con HTTPS, antes de la parte 4.
- Todavía no hay respaldo automático. No registre información que no pueda volver a escribir.
- No hay envío de correos: el administrador entrega las claves temporales.
