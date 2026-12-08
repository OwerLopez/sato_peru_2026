# Arquitectura

**Fecha:** 08-12-2026. La descripción completa del modelo de datos, la API y los módulos está en
[`architecture/ARCHITECTURE.md`](architecture/ARCHITECTURE.md) y las decisiones con su evidencia en
[`DECISIONS.md`](DECISIONS.md). Este documento resume la vista de despliegue actual e incorpora el asistente normativo.

## 1. Vista de contenedores

```mermaid
flowchart LR
  U["Usuario<br/>(navegador)"] --> N["nginx<br/>estáticos + proxy<br/>límites de tasa"]
  N --> A["API FastAPI<br/>(Docker)"]
  A --> P[("PostgreSQL 16<br/>datos, auditoría")]
  W["Worker mensual<br/>(Docker)"] --> PL["Pipeline<br/>sato.pipeline"] --> P
  A -. "HTTP local<br/>/consultar" .-> S["Servicio del asistente<br/>sato.rag.servicio<br/>(anfitrión con GPU)"]
  S --> IX["Índice BM25 + denso<br/>(normativa y asientos)"]
  S --> L["Qwen3-4B 4 bits<br/>(RTX 4060 Ti)"]
  S -. "solo lectura" .-> P
```

| Componente | Tecnología | Responsabilidad | Escala / límites |
|---|---|---|---|
| nginx | nginx 1.x | Estáticos, cabeceras de seguridad, límites por IP (general 5 r/s; ingreso 10 r/min; asistente 6 r/min) | Un contenedor |
| API | FastAPI, SQLAlchemy, Pydantic | Lectura, revisión humana, autenticación, proxy al asistente | 2 *workers* uvicorn |
| PostgreSQL | 16, MVCC, vistas materializadas | Datos, versiones de modelo, auditoría | ≈ 6,4 GB con la base nacional |
| Worker | Python | Sincronización mensual con candado, reintentos, avisos | Un proceso |
| Pipeline | pandas, DuckDB, LightGBM, SHAP | Ingesta → carga | Equipo con GPU para embeddings |
| Asistente | FastAPI, PyTorch, transformers, bitsandbytes | RAG/CRAG sobre normativa y cuaderno de obra | 1 GPU; consultas serializadas (candado), 2 en cola por la API |

## 2. Decisiones de la incorporación del asistente

| Decisión | Alternativas | Motivo |
|---|---|---|
| Servicio separado de la API | Cargar el LLM dentro de la API | La API queda liviana (sin PyTorch), escala con *workers* y sigue funcionando si la GPU no está |
| LLM local cuantizado (Qwen3-4B-Instruct-2507, NF4) | API comercial de LLM | Sin costo por consulta, sin enviar datos a terceros, cabe en 8 GB de VRAM |
| Recuperación híbrida + evaluador LLM | Solo denso | Medido: BM25 supera al denso en este corpus; el híbrido maximiza recall@10 y el evaluador reordena |
| Reformulación sobre el corpus oficial en vez de búsqueda web (variante de CRAG) | Búsqueda web como en el artículo original | La consigna exige solo fuentes oficiales; la web abierta introduce texto no verificable |
| Abstención ante citas no verificables | Entregar la respuesta igual | Evita afirmaciones jurídicas sin respaldo |
| Corpus segmentado por artículo | Ventanas de tamaño fijo | Las citas apuntan a artículos reales, verificables por un abogado |
