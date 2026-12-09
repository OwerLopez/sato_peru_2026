# Ejecuta un modulo de SATO con el entorno de esta PC (base local, datos y lakehouse), sin escribir contrasenas.
# Uso (desde la carpeta implementacion):  powershell -ExecutionPolicy Bypass -File .\scripts\ejecutar.ps1 sato.services.galerias
# Los argumentos siguientes se pasan al modulo. Registro en logs\<modulo>_<fecha>.log; el codigo de salida es el de Python.
param([Parameter(Mandatory = $true)][string]$Modulo, [Parameter(ValueFromRemainingArguments = $true)][string[]]$Resto)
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
Remove-Item Env:SATO_ADMIN_PASSWORD -ErrorAction SilentlyContinue
$env:SATO_DATABASE_URL = "postgresql+psycopg://$($env:POSTGRES_USER):$($env:POSTGRES_PASSWORD)@127.0.0.1:5432/$($env:POSTGRES_DB)"
$env:SATO_DATA = 'C:\Users\User\Documentos\PROYECTO GPS\data'
$env:SATO_LAKE_URL = 'C:/Users/User/Documentos/PROYECTO GPS/data/lake'
$env:PYTHONIOENCODING = 'utf-8'
New-Item -ItemType Directory -Force logs | Out-Null
$log = Join-Path (Get-Location) "logs\$($Modulo -replace '[^A-Za-z0-9]', '_')_$(Get-Date -Format yyyyMMdd_HHmm).log"
filter Write-Registro { $l = "$_"; [IO.File]::AppendAllText($log, $l + [Environment]::NewLine, [Text.UTF8Encoding]::new($false)); $l }  # registro en UTF-8 (Tee-Object de PowerShell 5 escribe UTF-16)
$argumentos = @('-m', $Modulo) + @($Resto | Where-Object { $_ })
& '.\.venv\Scripts\python.exe' @argumentos 2>&1 | ForEach-Object { "$_" } | Write-Registro
$codigo = $LASTEXITCODE
if ($codigo -eq 0) { Write-Host "`nListo: $Modulo. Registro en $log" -ForegroundColor Green }
else { Write-Host "`nFALLO: $Modulo (codigo $codigo). Revise $log" -ForegroundColor Red }
exit $codigo
