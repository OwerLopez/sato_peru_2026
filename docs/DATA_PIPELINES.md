# Pipelines de datos

**Fecha:** 08-12-2026. Orquestador: `python -m sato.pipeline <paso>` (`sato/pipeline.py`). Cada paso es idempotente, lee solo
las salidas del anterior y escribe en `SATO_DATA` (datos) o `SATO_ARTIFACTS` (modelos y reportes). Diagramas del flujo y de la
carga transaccional: `README.md` §6.

## 1. Pasos

| Paso | Entrada | Salida | Controles |
|---|---|---|---|
| `ingest` | Catálogo `sato/ingest/sources.py` | `data/raw/` + `manifest.jsonl` (SHA-256, `Last-Modified`) | Verificación de tamaño, identidad remota y SHA-256; descubre adjuntos oficiales por la API de OECE |
| `staging` | `data/raw/` | `data/staging/*.parquet` | Parsers por fuente con tipos explícitos |
| `integration` | staging | `data/curated/` | Enlace cuaderno → CUI calibrado (precisión 99,1 % en 10 075 pares con CUI explícito) |
| `features` | curated | `data/features/` | Panel obra-mes **as-of** (solo datos ≤ corte); `tests/test_no_leakage.py` |
| `embeddings` | asientos | `asiento_embeddings.npy` | GPU recomendada |
| `experiments` | features | `artifacts/experiments/` | Grilla temporal, *rolling-origin*, A vs B con IC bootstrap |
| `release` | features + experimentos | `artifacts/release/` | Backtest as-of, SHAP, evidencia, sensibilidad, ficha del modelo |
| `cartera_experimentos`, `cartera` | INFOBRAS + SIAF | `artifacts/exante/`, `artifacts/cartera/` | Corte observado, etiquetas fechadas, historial previo a cada inicio y huellas del dataset y del panel |
| `monitor` | release + datos nuevos | `artifacts/monitoring/reporte.json` | PSI por variable, desempeño realizado, anomalías |
| `load` | todo lo anterior | PostgreSQL | Validación de entradas, conciliación, 32 chequeos de calidad, compuerta de integridad, una sola transacción |
| `normativa` (nuevo) | Normas consolidadas de gob.pe (`sato/rag/corpus.py`) | `data/rag/normativa_fragmentos.parquet`, `normativa_calidad.json` | SHA-256, secuencia completa de artículos, filtro de encabezados y pies de página |

`all` ejecuta todos en ese orden. El worker (`sato/cron_runner.py`) los corre cada mes con candado, reintentos y avisos.

## 2. Flujo del asistente normativo

```mermaid
flowchart LR
  Q["Pregunta<br/>(+ obra opcional)"] --> R{"Enrutador<br/>de alcance"}
  R -- fuera --> X["Respuesta fija:<br/>fuera de alcance"]
  R -- dentro --> H["Recuperación híbrida<br/>BM25 + denso, RRF<br/>(filtrada por régimen)"]
  H --> E{"Evaluador LLM<br/>P(Sí) por fragmento"}
  E -- "máx ≥ 0,7 (CORRECTA)" --> C["Fragmentos ≥ 0,3"]
  E -- "máx < 0,7 (AMBIGUA o INCORRECTA)" --> A["Reformular consulta,<br/>recuperar y evaluar 10 más;<br/>conservar ≥ 0,3"]
  C & A --> N{"¿Queda<br/>evidencia?"}
  N -- no --> AB
  N -- sí --> F["Refinado por tiras<br/>(top 6)"] --> G["Generación con<br/>citas [n]"] --> V{"Verificación<br/>de citas"}
  V -- válidas --> OK["Respuesta + fuentes<br/>con enlace al PDF oficial"]
  V -- "sin cita o inválida" --> AB["Abstención"]
```

Si se indica una obra, se agregan como fuentes citables los asientos del cuaderno recuperados (texto delimitado y
neutralizado, nunca tratado como instrucción) y la explicación del modelo de riesgo.

## 3. Reproducibilidad

* Semillas fijas en particiones y bootstrap (p. ej. 20261208 en la evaluación del asistente).
* Versiones de dependencias fijadas en `requirements*.txt` y `web/package-lock.json`.
* Los portales regeneran archivos: el manifiesto con SHA-256 permite comprobar si un resultado se obtuvo con el mismo corte.


## 4. Controles antes de publicar un corte

- INFOBRAS conserva dos fechas distintas. `fecha_consulta` identifica el archivo y `corte_observacion` es el último avance válido en ese archivo. El XLSX publicado el 8 de diciembre de 2026 contenía 191 180 registros brutos y avances hasta el 31 de marzo de 2026.
- Para cartera, el retraso requiere evidencia fechada en el corte. Una paralización por sí sola deja el resultado sin confirmar. El historial del actor y su tasa nacional de referencia usan únicamente evidencia anterior al inicio. Los experimentos deben declarar la misma versión temporal, fecha de corte y SHA-256 del dataset y del panel que se sirven.
- Antes de tocar PostgreSQL, la carga comprueba el SHA-256 del modelo, la ventana temporal, los umbrales y el dominio de las predicciones. También exige archivos y continuidad mensual de asientos en los doce meses, incluido el mes del corte. En la descarga del 8 de diciembre, el catálogo de OECE tenía adjuntos hasta octubre y faltaba el archivo de julio de 2026.
- La fecha de un registro administrativo no demuestra cuándo estuvo disponible ni si se corrigió después. Una validación prospectiva necesita congelar las predicciones y los identificadores de las fuentes antes de observar los resultados. Evalúe esa cohorte cuando madure el horizonte, con precisión, recall, calibración y cobertura por sector y región.
