# Despliegue y operación

## 1. Local (verificado)

```bash
cp .env.example .env                       # reemplazar todas las claves (python -c "import secrets;print(secrets.token_urlsafe(48))")
docker compose up -d --build db api web
docker compose --profile carga run --rm cargador
```

* Web: <http://localhost:8080> · API: <http://localhost:8080/api/v1> · OpenAPI: <http://localhost:8080/api/docs>
* Salud: `curl http://localhost:8080/api/ready` → `{"status":"ready","modelo":"atraso-H60-B_full-…","corte_datos":"…"}`
* Estado operativo: `curl http://localhost:8080/api/v1/sistema/estado` (o la pantalla «Estado y monitoreo»).
* La base de datos escucha solo en `127.0.0.1:5432` y la web en `127.0.0.1:8080`. Para mostrarla en la red local se define
  `WEB_BIND=0.0.0.0` y `WEB_BIND6=[::]` en `.env` (sin HTTPS: solo en redes de confianza).

## 2. Público con dominio propio (VM + Docker + HTTPS automático)

**Lo que debe hacer el equipo (requiere cuentas o pagos que no se automatizan desde aquí):**

1. Contratar una VM Linux (2 vCPU, 4 GB de RAM y 30 GB de disco; la base nacional ocupa unos 6,4 GB).
2. Registrar un dominio (o subdominio institucional) y crear un registro DNS `A` hacia la IP de la VM.
3. Abrir solo los puertos 80 y 443 en el firewall del proveedor.

**Luego, en la VM:**

```bash
git clone <repositorio> sato && cd sato
cp .env.example .env && nano .env         # secretos fuertes; SATO_CORS_ORIGINS=https://<dominio>; SATO_BASE_URL=https://<dominio>
# Copiar los artefactos generados por el pipeline (los datos pesados no se versionan):
#   rsync -a data/curated data/staging data/features data/raw/manifest.jsonl artifacts/ usuario@vm:sato/...
DOMAIN=<dominio> docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml up -d --build
docker compose --profile carga run --rm cargador
docker compose --profile worker up -d worker   # sincronización mensual automática y resumen semanal
```

Caddy obtiene y renueva el certificado TLS (Let's Encrypt) y añade HSTS. En esta superposición la web no publica puertos:
todo el tráfico entra por Caddy.

## 3. Operación

| Tarea | Cómo | Frecuencia |
|---|---|---|
| Actualización de datos | Automática con el worker (día `SATO_SYNC_DIA`), o manual: `python -m sato.pipeline all` en el equipo con GPU, copiar `data/` y `artifacts/`, correr el `cargador` | Mensual |
| Revisar el resultado de una carga | Pantalla «Estado y monitoreo» → «Actualizaciones de datos» (compuerta y conciliación), o `/api/v1/sistema/cargas` | Tras cada carga |
| Carga rechazada por caída de filas | Revisar la fuente; si la caída es real y está justificada, repetir con `SATO_CARGA_FORZAR=1` (queda registrado) | Excepcional |
| Deriva del modelo (PSI > 0,25) | Contrastar con el desempeño realizado; si se sostiene, reentrenar (`experiments`, `release`) y repetir la validación temporal | Según aviso |
| Respaldo | `0 3 * * * cd /ruta/sato && ./scripts/backup_db.sh /ruta/backups` | Diario |
| Avisos | Definir `SATO_ALERTAS_EMAIL` y SMTP (`SATO_SMTP_*`); sin SMTP los avisos quedan en `artifacts/outbox` | Continuo |
| Errores completos de sincronización | `/api/v1/admin/sincronizaciones` (rol admin) | Según aviso |

**Recuperación.** Una carga fallida o rechazada no modifica la base (transacción única). Si el proceso se interrumpe, la
siguiente sincronización marca la anterior como interrumpida y vuelve a intentar. El respaldo es de la base completa
(esquema, extensiones, configuración de búsqueda y registro de migraciones) y se restaura en una base nueva:
`docker compose exec -T db createdb -U sato sato_restaurada` y
`docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d sato_restaurada --no-owner' < sato_AAAAMMDD_HHMMSS.dump`;
luego se apunta `POSTGRES_DB` a la base restaurada. Toda la base, salvo usuarios, revisiones,
suscripciones y auditoría, se puede reconstruir desde el pipeline.

**Disponibilidad durante la carga.** La carga borra y reinserta dentro de una transacción con `DELETE` (no `TRUNCATE`): la API
sigue respondiendo con los datos vigentes hasta el `COMMIT`. La medición de una recarga completa está en
`artifacts/disponibilidad_durante_carga.json`.

## 3 bis. Asistente normativo (RAG/CRAG con GPU local)

El asistente corre como **servicio aparte** en el equipo con GPU, porque la imagen de la API no incluye PyTorch ni el modelo
de lenguaje. La API solo hace de *proxy*; si el servicio no está, la pantalla lo indica y el
resto del sistema funciona igual.

| Requisito | Valor verificado |
|---|---|
| GPU | NVIDIA con ≥ 8 GB (probado en RTX 4060 Ti 8 GB: 7,9 GB en uso con escritorio abierto, 86–90 W, 53–58 °C) |
| Software | `pip install -r requirements.txt -r requirements-nlp.txt` (PyTorch con CUDA, transformers, bitsandbytes, pymupdf) |
| Modelos | `Qwen/Qwen3-4B-Instruct-2507` (7,6 GB en disco en bf16; se cuantiza a 4 bits al cargar) y `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` en la caché de Hugging Face |
| Corpus | `python -m sato.pipeline normativa` → `data/rag/normativa_fragmentos.parquet` |

```powershell
$env:SATO_DATA = "C:\ruta\a\data"; $env:HF_HUB_OFFLINE = "1"
python -m sato.rag.servicio
```

Escucha en `127.0.0.1:8001` (`SATO_ASISTENTE_HOST`, `SATO_ASISTENTE_PORT`); al iniciar carga el índice y el modelo (≈ 15 s).
En `.env` se define `SATO_ASISTENTE_URL=http://host.docker.internal:8001` (API en Docker; verificado el 08-12-2026 con Docker
Desktop: el contenedor alcanza un servicio del anfitrión ligado a 127.0.0.1) o `http://127.0.0.1:8001` (API sin Docker).

**Controles:** la API admite 2 consultas simultáneas (429 si hay más) y corta a `SATO_ASISTENTE_TIMEOUT` (180 s); nginx limita
`/api/v1/asistente/consultar` a 6 por minuto por IP con un tiempo de espera propio de 200 s. Cada consulta queda en
`auditoria` (acción `ASISTENTE_CONSULTA`, sin el texto de la respuesta). Umbrales del CRAG: `SATO_CRAG_ALTO` (0,7),
`SATO_CRAG_BAJO` (0,3), `SATO_CRAG_ALCANCE` (0,3, ajustado en la partición de desarrollo).

**No exponer el puerto 8001 a la red:** el servicio no autentica; solo debe escuchar en la interfaz local.

## 4. Vercel sin costo (rama `v2`): serverless + Neon + lakehouse en GitHub Releases

Arquitectura del despliegue:

```
navegador ──> Vercel CDN (web/dist, React)
          └─> /api/* ──> función Python (api/index.py = sato.api.main:app)
                          ├─ Neon PostgreSQL (capa Free): obras, predicciones, explicaciones, cartera, usuarios, auditoría
                          ├─ DuckDB + HTTP por rango ──> GitHub Release `lake-2026-08-31` (Parquet, 425 MB):
                          │     asientos (2,4 M), evidencia, SIAF mensual, fichas INFOBRAS
                          └─ Gemini API (asistente; caché y cuota por IP en Neon)
pipeline, entrenamiento y servicio con GPU: fuera de Vercel (equipo local)
```

¿Por qué esta arquitectura?

- La base completa ocupa unos 12 GB, y la capa gratuita de Neon admite 1 GB por proyecto.
- Las cuatro tablas voluminosas, exportadas a Parquet ordenado por la clave de consulta, ocupan 425 MB.
- Un Release de GitHub admite archivos de hasta 2 GiB y entrega rangos HTTP.
- DuckDB lee solo el pie del archivo y los grupos de filas de la obra consultada. La paridad con PostgreSQL está verificada: consultas idénticas salvo la búsqueda de texto, que en el lake es por subcadena sin tildes.
- La API no cambia: sin `SATO_LAKE_URL`, todo se lee de PostgreSQL, como en Docker.

Variables de entorno del proyecto (Production):

| Variable | Valor |
|---|---|
| `DATABASE_URL_UNPOOLED` | La crea la integración de Neon. Se usa la conexión directa porque admite `statement_timeout` |
| `SATO_ENV` | `prod` |
| `SATO_JWT_SECRET` | 48 bytes aleatorios. Se generan y se cargan sin mostrarlos: `python -c "import secrets;print(secrets.token_urlsafe(48))" \| vercel env add SATO_JWT_SECRET production` |
| `SATO_CORS_ORIGINS`, `SATO_BASE_URL` | El dominio de producción (`https://<proyecto>.vercel.app`) |
| `SATO_LAKE_URL` | `https://github.com/OwerLopez/sato_peru_2026/releases/download/lake-2026-08-31` |
| `SATO_LLM_PROVEEDOR` | `gemini` |
| `GEMINI_API_KEY` | La clave del titular. La agrega él mismo: `vercel env add GEMINI_API_KEY production` |
| `SATO_IP_HEADER` | `x-real-ip` (Vercel reescribe la cabecera con la IP del cliente) |

Carga de los datos en Neon. Se cargan todas las tablas salvo las cuatro del lake (`asiento`, `evidencia`, `siaf_mensual`,
`infobras_obra`), `mef_seguimiento` (no la usa la API) y las de datos personales u operación local (`usuario`, `suscripcion`,
`auditoria`, `envio_correo`, `revision_alerta`). `NEON_URL` es la cadena `DATABASE_URL_UNPOOLED` del proyecto: la conexión
con pgbouncer rechaza las opciones de sesión de `pg_restore`.

```bash
# 1. Volcado desde la base local (PostgreSQL 16)
pg_dump -n sato --schema-only --no-owner --no-privileges -f neon_schema.sql "$LOCAL_URL"
pg_dump -n sato --data-only -Fc --no-owner \
  -T sato.asiento -T sato.evidencia -T sato.siaf_mensual -T sato.infobras_obra -T sato.mef_seguimiento \
  -T sato.usuario -T sato.suscripcion -T sato.auditoria -T sato.envio_correo -T sato.revision_alerta \
  -T sato.asistente_cache -T sato.asistente_uso -f neon_data.dump "$LOCAL_URL"

# 2. Carga en Neon
psql "$NEON_URL" -c "create extension if not exists pg_trgm; create extension if not exists unaccent;"
psql "$NEON_URL" -v ON_ERROR_STOP=1 -f neon_schema.sql
psql "$NEON_URL" -v ON_ERROR_STOP=1 -f db/migrations/004_asistente_nube.sql
pg_restore --no-owner --no-privileges -d "$NEON_URL" neon_data.dump
psql "$NEON_URL" -c "refresh materialized view sato.obra_prediccion_vigente; refresh materialized view sato.cartera_riesgo_vigente; refresh materialized view sato.perfil_actor; analyze;"
# Base Neon ya cargada antes de la migracion 005 (perfiles de entidades y contratistas): aplicarla una sola vez
# psql "$NEON_URL" -v ON_ERROR_STOP=1 -c "set search_path to sato, public" -f db/migrations/005_perfiles_actor.sql
```

**Publicación mensual sin asistencia (recomendada).** Tras `scripts/reentrenar.ps1`, desde `implementacion`:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\publicar_produccion.ps1
```

El script (`sato/serving/publicar.py`) hace todo lo de esta sección y lo deja registrado en `logs\publicar_<fecha>.log`:

1. Lee `DATABASE_URL_UNPOOLED` con `vercel env pull` a un archivo temporal. Nunca la imprime y borra el archivo al terminar.
2. Exporta el lakehouse a `data/lake` (también lo usa la API local) y lo sube al Release `lake-<corte>`.
3. Respalda Neon completo en `data/respaldos/neon_<fecha>.dump`.
4. Aplica en Neon las migraciones pendientes. Registra 001 a 005 como base si falta `public.schema_migrations`.
5. Reemplaza las tablas de datos en una sola transacción (`TRUNCATE` + `COPY`). Si algo falla, Neon queda exactamente como estaba. Usuarios, suscripciones, auditoría, revisiones y la caché del asistente no se tocan.
6. Compara los conteos local y Neon.
7. Actualiza `SATO_LAKE_URL` y `SATO_INFOBRAS_PORTAL=0` en Vercel, despliega producción y comprueba la API publicada.

`SATO_INFOBRAS_PORTAL=0`: el portal de INFOBRAS no responde a servidores fuera del Perú. Producción sirve la copia de las galerías que guarda el equipo local (`python -m sato.services.galerias`, incluido en `reentrenar.ps1`), con la huella de las fotos de las obras en riesgo alto para el veredicto.

Procedimiento manual equivalente para el lakehouse:

```bash
python -m sato.lake.exportar <carpeta>                       # Parquet ordenados + manifest.json
gh release create lake-AAAA-MM-DD --target v2 <carpeta>/*    # y SATO_LAKE_URL apunta al nuevo Release
```

Límites que hay que conocer:

- **Uso no comercial.** El plan Hobby de Vercel es solo para uso no comercial. Para vender el servicio hace falta el plan Pro, o volver al despliegue con Docker (sección 2).
- **Cuota del asistente.** Gemini en capa gratuita tiene un límite diario de solicitudes por proyecto. SATO usa 2 o 3 llamados por pregunta nueva y ninguno para las que están en caché.
- **Primera consulta.** La primera consulta de una función fría descarga la extensión `httpfs` de DuckDB, por eso la API de esa consulta tarda algunos segundos más.

## 4 bis. Alternativa gestionada con contenedores


* Frontend estático (`web/dist`) en un CDN con reglas de proxy de `/api` al servicio de la API (mismo origen).
* API: la imagen `docker/api.Dockerfile` corre en cualquier servicio de contenedores (`SATO_DATABASE_URL`, `SATO_JWT_SECRET`,
  `SATO_ENV=prod`, `SATO_CORS_ORIGINS`, `SATO_BASE_URL`).
* PostgreSQL 16 gestionado con respaldos automáticos; cargar con `DATABASE_URL=… python -m sato.pipeline load`.

## 5. URL pública temporal (demostraciones)

Un túnel efímero (por ejemplo, `cloudflared tunnel --url http://localhost:8080`) publica la instancia local mientras el equipo
esté encendido. Implica descargar el binario oficial del proveedor y exponer el equipo a Internet: debe hacerlo o autorizarlo
expresamente el equipo. No reemplaza un despliegue.

## Publicación temporal sin servidor (túnel de Cloudflare)

Para una demostración sin servidor propio, `deploy/docker-compose.tunel.yml` añade un túnel de Cloudflare
(`cloudflared`, sin cuenta ni puertos abiertos en el router) que publica la web con HTTPS en una URL
`*.trycloudflare.com`:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/publicar.ps1
```

El script levanta `db`, `api`, `web` y `tunel`, espera a que el túnel entregue su URL y verifica `/api/health`.
nginx confía en `X-Forwarded-For` solo cuando la conexión viene del contenedor del túnel (IP fija 172.31.0.10),
de modo que los límites de tasa se aplican por visitante. Limitaciones: la URL cambia cada vez que se reinicia el
túnel o el equipo, y el sistema deja de responder si el equipo anfitrión se apaga o entra en suspensión. Para una URL
estable se usa `deploy/docker-compose.prod.yml` en un servidor con dominio propio.

## Copia pública permanente en GitHub Pages (solo lectura)

https://owerlopez.github.io/sato_peru_2026/ publica, sin servidor, la interfaz con las respuestas reales de la API
del corte vigente. `scripts/exportar_estatico.py` recorre la interfaz con un navegador contra una API local sin
límite de tasa, registra cada consulta GET y guarda su respuesta como JSON (más el informe PDF de cada ficha); la
interfaz compilada con `VITE_ESTATICO=1` lee esos archivos con la misma clave (`web/src/estatico.ts`, verificada
por `web/src/estatico.test.ts`). El resultado se publica en la rama `gh-pages`.

```bash
# API local sin límite de tasa y la interfaz normal con proxy a esa API
SATO_RATE_LIMIT=100000/minute python -m uvicorn sato.api.main:app --port 8000 --workers 4
cd web && npx vite build --outDir dist-crawl && VITE_API_PROXY=http://127.0.0.1:8000 npx vite preview --outDir dist-crawl --port 4173
# interfaz estática y exportación de datos
VITE_ESTATICO=1 npx vite build --base /sato_peru_2026/ --outDir dist-pages
python scripts/exportar_estatico.py --web http://127.0.0.1:4173 --salida web/dist-pages/datos
cp web/dist-pages/index.html web/dist-pages/404.html && touch web/dist-pages/.nojekyll
# publicar el contenido de web/dist-pages en la rama gh-pages
```

Alcance: todas las pantallas para todo el Perú y los 25 departamentos, las fichas de las obras en riesgo alto y
las 60 primeras en riesgo medio del cuaderno digital, y las 100 primeras de la cartera en riesgo alto. No incluye
búsqueda libre, ingreso de analistas, suscripciones ni combinaciones de filtros fuera del recorrido: la interfaz
lo indica con un mensaje en lugar de mostrar datos incompletos.
