# Recarga de datos, reentrenamiento y carga en la base, sin depender de Claude.
# Uso (desde la carpeta implementacion):  powershell -ExecutionPolicy Bypass -File .\scripts\reentrenar.ps1
# Deja todo en logs\reentrenar_<fecha>.log y se detiene en el primer paso que falle.
# Para retomar desde un paso del pipeline sin volver a descargar:  ...reentrenar.ps1 -Pasos integration,features
param([string[]]$Pasos = @('all'))
$Pasos = @($Pasos | ForEach-Object { $_ -split ',' } | Where-Object { $_ })  # con -File la lista llega como un solo texto
$ErrorActionPreference = 'Continue'  # el registro de Python sale por stderr: se decide por el codigo de salida
$raiz = Split-Path -Parent $PSScriptRoot
Set-Location $raiz
$envFile = 'C:\Users\User\Documentos\PROYECTO GPS\.env'
if (Test-Path $envFile) {
    foreach ($l in Get-Content $envFile) {
        if ($l -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$') {
            [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2].Trim('"').Trim("'"), 'Process')
        }
    }
}
Remove-Item Env:SATO_ADMIN_PASSWORD -ErrorAction SilentlyContinue
$env:SATO_DATABASE_URL = "postgresql+psycopg://$($env:POSTGRES_USER):$($env:POSTGRES_PASSWORD)@127.0.0.1:5432/$($env:POSTGRES_DB)"
$env:SATO_DATA = 'C:\Users\User\Documentos\PROYECTO GPS\data'
$env:SATO_LAKE_URL = 'C:/Users/User/Documentos/PROYECTO GPS/data/lake'
$env:PYTHONIOENCODING = 'utf-8'
New-Item -ItemType Directory -Force logs | Out-Null
$log = Join-Path (Get-Location) "logs\reentrenar_$(Get-Date -Format yyyyMMdd_HHmm).log"
filter Write-Registro { $l = "$_"; [IO.File]::AppendAllText($log, $l + [Environment]::NewLine, [Text.UTF8Encoding]::new($false)); $l }  # registro en UTF-8 (Tee-Object de PowerShell 5 escribe UTF-16)
$py = '.\.venv\Scripts\python.exe'

function Invoke-Paso($nombre, [string[]]$argumentos) {
    Write-Host "`n=== $nombre ($(Get-Date -Format HH:mm)) ===" -ForegroundColor Yellow
    "=== $nombre $(Get-Date -Format s) ===" | Write-Registro | Out-Null
    & $py @argumentos 2>&1 | ForEach-Object { "$_" } | Write-Registro
    if ($LASTEXITCODE -ne 0) { Write-Host "FALLO: $nombre (codigo $LASTEXITCODE). Revise $log" -ForegroundColor Red; exit $LASTEXITCODE }
}

Invoke-Paso "Pipeline: $($Pasos -join ', ')" (@('-m', 'sato.pipeline') + $Pasos)
Invoke-Paso 'Carga en PostgreSQL y migraciones (incluye 006 y 007)' @('-m', 'sato.serving.load_db')
Invoke-Paso 'Galerias de INFOBRAS y huellas de fotos (para produccion)' @('-m', 'sato.services.galerias')
Invoke-Paso 'Avisos a suscriptores: obras que subieron a riesgo alto' @('-m', 'sato.services.escalamiento')
Invoke-Paso 'Pruebas del backend' @('-m', 'pytest', 'tests', '-q', '-p', 'no:cacheprovider', '--ignore=tests/e2e')
Write-Host "`nListo. Registro completo en $log" -ForegroundColor Green
