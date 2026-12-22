# Instala o actualiza CONSTRUCT COST en esta PC.
# Uso:  powershell -ExecutionPolicy Bypass -File .\iniciar.ps1
param(
  [string]$Empresa, [string]$Correo, [string]$Nombres, [string]$Apellidos,
  [int]$Puerto = 8080, [switch]$SoloConfigurar
)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$archivo = Join-Path $PSScriptRoot '.env'

function Nueva-Clave([int]$bytes = 32) {
  $b = New-Object byte[] $bytes
  $g = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $g.GetBytes($b); $g.Dispose()
  return -join ($b | ForEach-Object { $_.ToString('x2') })
}

function Pedir([string]$valor, [string]$pregunta, [string]$patron) {
  while ($true) {
    if (-not $valor) { $valor = Read-Host $pregunta }
    $valor = $valor.Trim()
    if ($valor -match $patron) { return $valor }
    Write-Host '  Dato no válido. No use comillas simples ni barras invertidas.' -ForegroundColor Yellow
    $valor = ''
  }
}

function Verificar-Docker {
  if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw 'No se encontró Docker. Instale Docker Desktop.'
  }
  $previo = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  docker info *> $null
  $ok = $LASTEXITCODE -eq 0
  $ErrorActionPreference = $previo
  if (-not $ok) { throw 'Docker no responde. Abra Docker Desktop y espere a que diga "Engine running".' }
}

function Puerto-Libre([int]$p) {
  $l = New-Object System.Net.Sockets.TcpListener ([System.Net.IPAddress]::Loopback), $p
  try { $l.Start(); return $true } catch { return $false } finally { $l.Stop() }
}

if (-not $SoloConfigurar) { Verificar-Docker }

$nueva = -not (Test-Path $archivo)
if ($nueva) {
  if (-not $SoloConfigurar) {
    $volumen = docker volume ls -q --filter 'name=^construct-cost_datos-postgres$'
    if ($volumen) {
      throw 'Ya hay datos guardados, pero falta el archivo .env con sus claves. Recupere ese archivo de su copia. No se cambió nada.'
    }
  }
  # Si otro programa usa el puerto, se toma el siguiente libre.
  $limite = $Puerto + 20
  while (-not (Puerto-Libre $Puerto)) {
    $Puerto++
    if ($Puerto -gt $limite) { throw 'No se encontró un puerto libre.' }
  }
  Write-Host ''
  Write-Host 'Primera instalación. Responda cuatro datos:' -ForegroundColor Cyan
  $texto = "^[^'\\\r\n]{2,100}$"
  $Empresa   = Pedir $Empresa   'Razón social de la empresa' $texto
  $Nombres   = Pedir $Nombres   'Nombres del administrador' $texto
  $Apellidos = Pedir $Apellidos 'Apellidos del administrador' $texto
  $Correo    = Pedir $Correo    'Correo del administrador' "^[^'\\\s@]+@[^'\\\s@]+\.[^'\\\s@]+$"

  $clave = (Nueva-Clave 8) -replace '(.{4})(?=.)', '$1-'
  $lineas = @(
    '# Claves de esta instalación. Guarde una copia segura. No lo comparta ni lo suba a GitHub.',
    "PUERTO=$Puerto",
    "URL_PUBLICA=http://localhost:$Puerto",
    'API_DOCUMENTACION=0',
    '',
    "EMPRESA_RAZON_SOCIAL='$Empresa'",
    "ADMIN_CORREO='$Correo'",
    "ADMIN_NOMBRES='$Nombres'",
    "ADMIN_APELLIDOS='$Apellidos'",
    "ADMIN_CLAVE_TEMPORAL=$clave",
    ''
  )
  foreach ($n in 'BD_CLAVE_POSTGRES', 'BD_CLAVE_PROPIETARIO', 'BD_CLAVE_APP', 'BD_CLAVE_KEYCLOAK',
                 'VALKEY_CLAVE', 'KC_ADMIN_CLAVE', 'KC_CLIENTE_WEB_SECRETO', 'KC_CLIENTE_ADMIN_SECRETO') {
    $lineas += "$n=$(Nueva-Clave)"
  }
  # UTF-8 sin marca: Docker Compose no la admite.
  [System.IO.File]::WriteAllText($archivo, ($lineas -join "`n") + "`n", (New-Object System.Text.UTF8Encoding $false))
  Write-Host 'Se creó el archivo .env con claves aleatorias.' -ForegroundColor Green
}
if ($SoloConfigurar) { return }

Write-Host ''
Write-Host 'Preparando el sistema. La primera vez puede tardar varios minutos...' -ForegroundColor Cyan
$ErrorActionPreference = 'Continue'
docker compose up -d --build --wait
if ($LASTEXITCODE -ne 0) {
  Write-Host ''
  Write-Host 'No terminó de iniciar. Copie y envíe el resultado de estos comandos:' -ForegroundColor Red
  Write-Host '  docker compose ps -a'
  Write-Host '  docker compose logs --tail 60 instalador keycloak api'
  exit 1
}

$config = [System.IO.File]::ReadAllText($archivo, [System.Text.Encoding]::UTF8)
$url = [regex]::Match($config, '(?m)^URL_PUBLICA=(.+)$').Groups[1].Value.Trim()
Write-Host ''
Write-Host "Listo: $url" -ForegroundColor Green
if ($nueva) {
  Write-Host "  Usuario:        $Correo"
  Write-Host "  Clave temporal: $clave"
  Write-Host '  El sistema le pedirá cambiarla al ingresar.'
}
Start-Process $url
