# Pipelines de datos

**Fecha:** 08-12-2026. Orquestador: `python -m sato.pipeline <paso>` (`sato/pipeline.py`). Cada paso es idempotente, lee solo
las salidas del anterior y escribe en `SATO_DATA` (datos) o `SATO_ARTIFACTS` (modelos y reportes). Diagramas del flujo y de la
carga transaccional: `README.md` §6.

## 1. Pasos

| Paso | Entrada | Salida | Controles |
|---|---|---|---|
| `ingest` | Catálogo `sato/ingest/sources.py` | `data/raw/` + `manifest.jsonl` (SHA-256, `Last-Modified`) | Descarga idempotente; descubre URLs de OECE por la API de su wiki |
| `staging` | `data/raw/` | `data/staging/*.parquet` | Parsers por fuente con tipos explícitos |
| `integration` | staging | `data/curated/` | Enlace cuaderno → CUI calibrado (precisión 99,1 % en 10 075 pares con CUI explícito) |
| `features` | curated | `data/features/` | Panel obra-mes **as-of** (solo datos ≤ corte); `tests/test_no_leakage.py` |
| `embeddings` | asientos | `asiento_embeddings.npy` | GPU recomendada |
| `experiments` | features | `artifacts/experiments/` | Grilla temporal, *rolling-origin*, A vs B con IC bootstrap |
| `release` | features + experimentos | `artifacts/release/` | Backtest as-of, SHAP, evidencia, sensibilidad, ficha del modelo |
| `cartera_experimentos`, `cartera` | INFOBRAS + SIAF | `artifacts/exante/`, `artifacts/cartera/` | Validación temporal de la cartera |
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
