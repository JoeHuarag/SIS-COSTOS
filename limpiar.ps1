# Elimina las cotizaciones y los planos para empezar de nuevo.
# Conserva empresa, usuarios, clientes, proyectos, insumos, precios y APU.
# Las cotizaciones aprobadas y sus planos no se eliminan.
# Uso:  powershell -ExecutionPolicy Bypass -File .\limpiar.ps1
param([switch]$SinPreguntar)
$ErrorActionPreference = 'Continue'
Set-Location $PSScriptRoot

function Terminar([string]$mensaje) {
  Write-Host $mensaje -ForegroundColor Red
  exit 1
}

# Solo letras sin tilde en el SQL: Windows PowerShell las cambia al enviarlas.
function Consultar([string]$sql) {
  $sql | docker compose exec -T postgres psql -U postgres -d construct -v ON_ERROR_STOP=1 -q -t -A
}

if (-not (Test-Path '.env')) { Terminar 'El sistema no está instalado en esta carpeta.' }
$conteo = Consultar @'
SELECT (SELECT count(*) FROM cotizacion WHERE estado::text <> 'APROBADA'),
  (SELECT count(*) FROM plano p WHERE NOT EXISTS
    (SELECT 1 FROM cotizacion c WHERE c.plano_id = p.id AND c.estado::text = 'APROBADA')),
  (SELECT count(*) FROM cotizacion WHERE estado::text = 'APROBADA');
'@
if ($LASTEXITCODE -ne 0) { Terminar 'No se pudo leer la base de datos. Abra Docker Desktop, ejecute iniciar.ps1 y vuelva a intentar.' }
$n = "$conteo".Trim() -split '\|'

Write-Host ''
Write-Host "Se eliminarán $($n[0]) cotizaciones y $($n[1]) planos." -ForegroundColor Yellow
if ([int]$n[2] -gt 0) { Write-Host "Se conservan $($n[2]) cotizaciones aprobadas, con sus planos." }
Write-Host 'Se conservan clientes, proyectos, insumos, precios, APU y usuarios.'
if ([int]$n[0] + [int]$n[1] -eq 0) { Write-Host 'No hay nada que eliminar.'; exit 0 }
if (-not $SinPreguntar) {
  $respuesta = Read-Host 'Escriba BORRAR para continuar'
  if ("$respuesta".Trim() -cne 'BORRAR') { Write-Host 'No se eliminó nada.'; exit 0 }
}

# Sin respaldo no se borra.
$carpeta = Join-Path $PSScriptRoot 'respaldos'
New-Item -ItemType Directory -Force $carpeta | Out-Null
$nombre = "antes-de-limpiar-$(Get-Date -Format 'yyyyMMdd-HHmmss').dump"
$copia = Join-Path $carpeta $nombre
docker compose exec -T postgres pg_dump -U postgres -d construct -Fc -f /tmp/respaldo.dump
if ($LASTEXITCODE -ne 0) { Terminar 'No se pudo crear el respaldo. No se eliminó nada.' }
docker compose cp postgres:/tmp/respaldo.dump "respaldos/$nombre" *> $null
$guardado = $LASTEXITCODE -eq 0 -and (Test-Path $copia) -and (Get-Item $copia).Length -gt 0
docker compose exec -T postgres rm -f /tmp/respaldo.dump
if (-not $guardado) { Terminar 'No se pudo guardar el respaldo. No se eliminó nada.' }

Consultar @'
BEGIN;
LOCK TABLE cotizacion, plano IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO auditoria (empresa_id, usuario, accion, entidad, nuevo)
  SELECT e.id, 'limpiar.ps1', 'registros.limpiar', 'empresa', jsonb_build_object(
    'cotizaciones', (SELECT count(*) FROM cotizacion c WHERE c.empresa_id = e.id AND c.estado::text <> 'APROBADA'),
    'planos', (SELECT count(*) FROM plano p WHERE p.empresa_id = e.id AND NOT EXISTS
      (SELECT 1 FROM cotizacion c WHERE c.plano_id = p.id AND c.estado::text = 'APROBADA')))
  FROM empresa e;
CREATE TEMP TABLE borrar ON COMMIT DROP AS SELECT id FROM cotizacion WHERE estado::text <> 'APROBADA';
DELETE FROM cotizacion_partida WHERE cotizacion_id IN (SELECT id FROM borrar);
UPDATE cotizacion_seccion SET padre_id = NULL WHERE cotizacion_id IN (SELECT id FROM borrar);
DELETE FROM cotizacion_seccion WHERE cotizacion_id IN (SELECT id FROM borrar);
DELETE FROM cotizacion WHERE id IN (SELECT id FROM borrar);
DELETE FROM plano p WHERE NOT EXISTS (SELECT 1 FROM cotizacion c WHERE c.plano_id = p.id);
COMMIT;
'@
if ($LASTEXITCODE -ne 0) { Terminar 'No se pudo eliminar. Todo quedó como estaba.' }
Write-Host ''
Write-Host 'Listo: las cotizaciones y los planos se eliminaron.' -ForegroundColor Green
Write-Host "Respaldo: respaldos\$nombre"
