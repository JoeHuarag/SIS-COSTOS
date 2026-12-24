# Instala o actualiza CONSTRUCT COST en esta PC.
# Uso:  powershell -ExecutionPolicy Bypass -File .\iniciar.ps1
#   -Red          Permite entrar desde otros equipos de la misma red, con HTTPS.
#   -SoloEstaPC   Vuelve a permitir el ingreso solo desde esta PC.
param(
  [string]$Empresa, [string]$Correo, [string]$Nombres, [string]$Apellidos,
  [int]$Puerto = 8080, [switch]$SoloConfigurar,
  [switch]$Red, [switch]$SoloEstaPC, [string]$DireccionRed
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

function Puerto-Libre([int]$p, [System.Net.IPAddress]$donde = [System.Net.IPAddress]::Loopback) {
  $l = New-Object System.Net.Sockets.TcpListener $donde, $p
  try { $l.Start(); return $true } catch { return $false } finally { $l.Stop() }
}

$sinMarca = New-Object System.Text.UTF8Encoding $false # Docker Compose no admite la marca UTF-8.

function Leer-Valor([string]$nombre) {
  $texto = [System.IO.File]::ReadAllText($archivo, [System.Text.Encoding]::UTF8)
  return [regex]::Match($texto, "(?m)^$nombre=(.*)$").Groups[1].Value.Trim()
}

# Cambia, agrega o, con un valor vacío, quita valores del archivo .env.
function Poner-Valores([System.Collections.Specialized.OrderedDictionary]$valores) {
  $texto = [System.IO.File]::ReadAllText($archivo, [System.Text.Encoding]::UTF8)
  $lineas = @(($texto -replace "`r", '').TrimEnd("`n") -split "`n")
  foreach ($n in $valores.Keys) {
    $nueva = "$n=$($valores[$n])"
    if (-not $valores[$n]) { $lineas = @($lineas | Where-Object { $_ -notmatch "^$n=" }) }
    elseif ($lineas -match "^$n=") { $lineas = @($lineas | ForEach-Object { if ($_ -match "^$n=") { $nueva } else { $_ } }) }
    else { $lineas += $nueva }
  }
  [System.IO.File]::WriteAllText($archivo, ($lineas -join "`n") + "`n", $sinMarca)
}

$privada = '^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)\d{1,3}(\.\d{1,3}){1,2}$'

# La dirección de la conexión que se usa para salir a internet.
function Buscar-Direccion {
  $rutas = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
    Sort-Object { $_.RouteMetric + $_.InterfaceMetric }
  foreach ($r in $rutas) {
    $ip = Get-NetIPAddress -InterfaceIndex $r.InterfaceIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue |
      Where-Object { $_.IPAddress -match $privada } | Select-Object -First 1
    if ($ip) { return $ip.IPAddress }
  }
  throw 'No se encontró una red. Conecte esta PC al wifi o al cable e intente otra vez.'
}

# El permiso vale solo para equipos de la misma red y pide confirmación de Windows.
function Abrir-Cortafuegos([int]$p) {
  $regla = "CONSTRUCT COST puerto $p"
  if (Get-NetFirewallRule -DisplayName $regla -ErrorAction SilentlyContinue) { return }
  Write-Host 'Windows pedirá permiso para abrir el sistema a su red local. Pulse Sí.' -ForegroundColor Cyan
  $orden = "New-NetFirewallRule -DisplayName '$regla' -Direction Inbound -Action Allow -Protocol TCP -LocalPort $p -RemoteAddress LocalSubnet -Profile Private,Domain"
  try { Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile', '-Command', "`"$orden`"" } catch { }
  if (-not (Get-NetFirewallRule -DisplayName $regla -ErrorAction SilentlyContinue)) {
    Write-Host 'No se dio el permiso: los otros equipos no podrán entrar. Ejecute otra vez este comando y acepte.' -ForegroundColor Yellow
  }
}

# Para que el navegador de esta PC reconozca el sistema. Windows pregunta antes.
function Confiar-Certificado([string]$ruta) {
  $c = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 $ruta
  if (Test-Path "Cert:\CurrentUser\Root\$($c.Thumbprint)") { return }
  Write-Host 'Windows preguntará si confía en «CONSTRUCT COST red local». Pulse Sí.' -ForegroundColor Cyan
  certutil -user -addstore Root $ruta *> $null
  if ($LASTEXITCODE -ne 0) {
    Write-Host 'No se instaló el certificado: el navegador mostrará un aviso antes de entrar.' -ForegroundColor Yellow
  }
}

if ($Red -and $SoloEstaPC) { throw 'Elija solo una opción: -Red o -SoloEstaPC.' }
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
  [System.IO.File]::WriteAllText($archivo, ($lineas -join "`n") + "`n", $sinMarca)
  Write-Host 'Se creó el archivo .env con claves aleatorias.' -ForegroundColor Green
}

$estabaEnRed = [bool](Leer-Valor 'RED_DIRECCION')
$enRed = ($Red -or $estabaEnRed) -and -not $SoloEstaPC
if ($enRed) {
  # Se revisa siempre: el router puede haberle dado otra dirección a esta PC.
  if (-not $DireccionRed) { $DireccionRed = Buscar-Direccion }
  if ($DireccionRed -notmatch $privada) { throw "La dirección $DireccionRed no es de una red local." }
  $puertoRed = [int]('0' + (Leer-Valor 'PUERTO_RED'))
  if (-not $puertoRed) {
    $puertoRed = 8443
    while (-not (Puerto-Libre $puertoRed ([System.Net.IPAddress]::Any))) {
      $puertoRed++
      if ($puertoRed -gt 8463) { throw 'No se encontró un puerto libre para la red.' }
    }
  }
  Poner-Valores ([ordered]@{
    URL_PUBLICA = "https://${DireccionRed}:$puertoRed"
    RED_DIRECCION = $DireccionRed
    PUERTO_RED = $puertoRed
    COMPOSE_PATH_SEPARATOR = ':'
    COMPOSE_FILE = 'docker-compose.yml:docker-compose.red.yml'
  })
} elseif ($estabaEnRed) {
  Poner-Valores ([ordered]@{
    URL_PUBLICA = "http://localhost:$(Leer-Valor 'PUERTO')"
    RED_DIRECCION = ''; PUERTO_RED = ''; COMPOSE_PATH_SEPARATOR = ''; COMPOSE_FILE = ''
  })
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

$url = Leer-Valor 'URL_PUBLICA'
if ($enRed) {
  $certificado = Join-Path $PSScriptRoot 'certificado-red.crt'
  docker compose cp web:/certificado/autoridad.crt $certificado *> $null
  Abrir-Cortafuegos $puertoRed
  if (Test-Path $certificado) { Confiar-Certificado $certificado }
}
Write-Host ''
Write-Host "Listo: $url" -ForegroundColor Green
if ($nueva) {
  Write-Host "  Usuario:        $Correo"
  Write-Host "  Clave temporal: $clave"
  Write-Host '  El sistema le pedirá cambiarla al ingresar.'
}
if ($enRed) {
  Write-Host ''
  Write-Host 'Otros equipos de la misma red entran con esa dirección, cada persona con su propio usuario.'
  Write-Host "  Certificado para instalar en ellos: $certificado"
  $conexion = Get-NetIPAddress -IPAddress $DireccionRed -ErrorAction SilentlyContinue |
    ForEach-Object { Get-NetConnectionProfile -InterfaceIndex $_.InterfaceIndex -ErrorAction SilentlyContinue }
  if ($conexion.NetworkCategory -eq 'Public') {
    Write-Host '  Atención: Windows trata esta red como pública y no dejará entrar a otros equipos.' -ForegroundColor Yellow
    Write-Host '  Si es la red de su casa u oficina: Configuración, Red e Internet, propiedades de la red, Red privada.' -ForegroundColor Yellow
  }
}
Start-Process $url
