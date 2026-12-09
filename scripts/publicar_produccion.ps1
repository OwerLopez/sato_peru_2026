# Publica en produccion (https://sato-peru.vercel.app) la carga que esta en la base local, sin depender de Claude.
# Uso (desde la carpeta implementacion, despues de reentrenar.ps1):
#   powershell -ExecutionPolicy Bypass -File .\scripts\publicar_produccion.ps1 [-SinLake] [-SinNeon]
# Requisitos: sesion de Vercel (vercel login) y de GitHub (gh auth login), y PostgreSQL local con la carga nueva.
# Pasos: lakehouse en un Release de GitHub, respaldo + migraciones + reemplazo atomico en Neon, variables de Vercel,
# despliegue de produccion y comprobacion de la API publicada. Se detiene en el primer paso que falle.
param([switch]$SinLake, [switch]$SinNeon)
$ErrorActionPreference = 'Continue'
Set-Location (Split-Path -Parent $PSScriptRoot)
$envFile = 'C:\Users\User\Documentos\PROYECTO GPS\.env'
if (Test-Path $envFile) {
    foreach ($l in Get-Content $envFile) {
        if ($l -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$') {
            [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2].Trim('"').Trim("'"), 'Process')
        }
    }
}
# SATO_ADMIN_EMAIL y SATO_ADMIN_PASSWORD se conservan: la publicacion asegura ese administrador en Neon
$env:SATO_DATABASE_URL = "postgresql+psycopg://$($env:POSTGRES_USER):$($env:POSTGRES_PASSWORD)@127.0.0.1:5432/$($env:POSTGRES_DB)"
$env:SATO_DATA = 'C:\Users\User\Documentos\PROYECTO GPS\data'
$env:PYTHONIOENCODING = 'utf-8'
New-Item -ItemType Directory -Force logs | Out-Null
$log = Join-Path (Get-Location) "logs\publicar_$(Get-Date -Format yyyyMMdd_HHmm).log"
filter Write-Registro { $l = "$_"; [IO.File]::AppendAllText($log, $l + [Environment]::NewLine, [Text.UTF8Encoding]::new($false)); $l }  # registro en UTF-8 (Tee-Object de PowerShell 5 escribe UTF-16)
$py = '.\.venv\Scripts\python.exe'
$base = 'https://sato-peru.vercel.app'

function Fallo($msg) { Write-Host "FALLO: $msg. Revise $log" -ForegroundColor Red; exit 1 }
function Paso($nombre) { Write-Host "`n=== $nombre ($(Get-Date -Format HH:mm)) ===" -ForegroundColor Yellow; "=== $nombre $(Get-Date -Format s) ===" | Write-Registro | Out-Null }

function Set-VercelEnv($nombre, $valor) {
    vercel env rm $nombre production --yes 2>&1 | Out-Null  # puede no existir
    # el valor va en un archivo sin salto de linea: una tuberia de PowerShell 5 le agregaria un CRLF al final
    $f = Join-Path $env:TEMP "sato_valor_$([guid]::NewGuid().ToString('N')).txt"
    [IO.File]::WriteAllText($f, $valor)
    cmd /c "vercel env add $nombre production < `"$f`"" 2>&1 | Write-Registro | Out-Null
    $codigo = $LASTEXITCODE
    Remove-Item $f -Force -ErrorAction SilentlyContinue
    if ($codigo -ne 0) { Fallo "no se pudo configurar $nombre en Vercel" }
}

# la URL de Neon se lee del entorno de Vercel a un archivo temporal que se borra al terminar (nunca se imprime)
$tmp = Join-Path $env:TEMP "sato_vercel_$([guid]::NewGuid().ToString('N')).env"
try {
    Paso 'Entorno de produccion (Vercel)'
    vercel env pull $tmp --environment=production --yes 2>&1 | Out-Null
    if (-not (Test-Path $tmp)) { Fallo 'vercel env pull no devolvio el entorno (vercel login)' }

    $argumentos = @('-m', 'sato.serving.publicar', '--neon-env', $tmp)
    if ($SinLake) { $argumentos += '--sin-lake' }
    if ($SinNeon) { $argumentos += '--sin-neon' }
    Paso 'Lakehouse y base de datos de produccion'
    $salida = & $py @argumentos 2>&1 | ForEach-Object { "$_" } | Write-Registro
    $salida | ForEach-Object { Write-Host $_ }
    if ($LASTEXITCODE -ne 0) { Fallo 'publicacion de datos (Neon queda como estaba si fallo el reemplazo)' }

    Paso 'Variables de Vercel'
    $lake = ($salida | Select-String '^SATO_LAKE_URL=(.+)$' | Select-Object -Last 1)
    if ($lake) { Set-VercelEnv 'SATO_LAKE_URL' $lake.Matches[0].Groups[1].Value }
    Set-VercelEnv 'SATO_INFOBRAS_PORTAL' '0'   # el portal de INFOBRAS no responde fuera del Peru: se usa la copia mensual

    Paso 'Despliegue de produccion'
    vercel deploy --prod --yes 2>&1 | Write-Registro | Out-Null
    if ($LASTEXITCODE -ne 0) { Fallo 'vercel deploy' }

    Paso 'Comprobacion de la API publicada'
    $rutas = @('/api/health', '/api/ready', '/api/v1/resumen', '/api/v1/impacto/resumen', '/api/v1/cartera?tamanio=5')
    foreach ($r in $rutas) {
        $ok = $false
        for ($i = 0; $i -lt 3 -and -not $ok; $i++) {
            try { $ok = (Invoke-WebRequest "$base$r" -UseBasicParsing -TimeoutSec 60).StatusCode -eq 200 } catch { Start-Sleep -Seconds 5 }
        }
        if (-not $ok) { Fallo "la API publicada no responde en $r" }
        Write-Host "  ok $r"
    }
    Write-Host "`nListo: produccion actualizada en $base. Registro en $log" -ForegroundColor Green
}
finally {
    Remove-Item $tmp -Force -ErrorAction SilentlyContinue
}
