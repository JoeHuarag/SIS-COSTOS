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

La instalación trae las 67 partidas, 47 insumos y 27 especialidades. Los precios vienen del Excel de referencia y están marcados como **simulados**.

- **Insumos:** escriba el precio en la tabla y pulse Enter. Se quita la marca de simulado y se recalculan las partidas que lo usan. El precio anterior queda en *Historial de precios*.
- **Partidas y APU:** abra una partida para cambiar consumos, desperdicio o rendimiento. El precio unitario cambia mientras escribe y se guarda con *Guardar*.
- **Especialidades:** se pueden crear, ordenar, desactivar o duplicar con todas sus partidas. Aquí también están las unidades.

Cada insumo del APU se calcula de una de estas formas:

| Cálculo | Valor que se escribe | Consumo por unidad |
|---|---|---|
| Cantidad | Consumo directo | Valor |
| Cuadrilla | Número de trabajadores o equipos | Valor × horas por jornada ÷ rendimiento |
| % mano de obra | Porcentaje, por ejemplo 3 | Porcentaje del costo de mano de obra |

El desperdicio aumenta el consumo. Las horas por jornada se cambian en *Empresa*.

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
