# Rendimiento

**Equipo de medición:** Intel Core i7-12700KF (20 hilos), 15,8 GB de RAM, NVIDIA GeForce RTX 4060 Ti 8 GB (controlador
616.56), Windows 11, Docker Desktop. PyTorch 2.11.0+cu128, transformers 5.17.0, bitsandbytes 0.50.2. Cada cifra indica su
archivo de origen; no hay valores estimados salvo donde se dice.

## 1. API y base de datos

Carga con k6 contra nginx → API → PostgreSQL con la base nacional (27-09-2026, `docs/articulo/evaluacion/k6_vus*.json`):

| Usuarios virtuales | Mediana | p95 | Máximo | Solicitudes/s | Errores |
|---|---|---|---|---|---|
| 1 | 8,7 ms | 45,4 ms | 140 ms | 56,2 | 0 % |
| 20 | 56,7 ms | 167,8 ms | 311 ms | 266,4 | 0 % |
| 50 | 166,5 ms | 420,1 ms | 1 218 ms | 255,7 | 0 % |

El rendimiento se satura cerca de 260 solicitudes/s; con 50 usuarios crece la latencia, sin errores. La suite
`test_concurrencia_rendimiento.py` controla el p95 por endpoint en cada ejecución (aprobada el 08-12-2026).

**Disponibilidad durante la recarga completa** (29-09-2026): 417/417 respuestas en 26,8 min, mediana 2,1 s
(`artifacts/disponibilidad_durante_carga.json`).

## 2. Recuperación del asistente (CPU + GPU para el embedding de la consulta)

`artifacts/rag/evaluacion_recuperacion.json` (08-12-2026; 659 consultas, 1 537 fragmentos; indexación 43,1 s incluyendo
embeddings en GPU):

| Método | p50 | p95 | MRR@10 | Recall@10 |
|---|---|---|---|---|
| BM25 | 3,0 ms | 4,1 ms | 0,622 | 0,869 |
| Denso | 11,8 ms | 15,2 ms | 0,441 | 0,722 |
| Híbrido (RRF) | 13 ms | — | 0,596 | 0,882 |

## 3. Generación (GPU)

| Medida | Valor | Origen |
|---|---|---|
| Carga del LLM (Qwen3-4B, NF4) | 13,1 s | registro de la evaluación del 08-12-2026 |
| Velocidad de generación | ≈ 11 tokens/s | medido en desarrollo con bitsandbytes 4 bits |
| VRAM en uso | 7,9 GB de 8,2 GB (incluye el escritorio y otras aplicaciones) | `nvidia-smi` durante la evaluación |
| Potencia y temperatura | 86–90 W con carga sostenida; 53–58 °C | `nvidia-smi` |
| Latencia por consulta | Ver `docs/AI_EVALUATION.md` (p50 y p95 de RAG y CRAG en la prueba ciega) | `artifacts/rag/evaluacion_respuestas_prueba.json` |
| Energía por consulta | ≈ 0,75 Wh → ≈ S/ 0,0006 con tarifa supuesta de S/ 0,80/kWh | `docs/FINANCIAL_ANALYSIS.md` |

**Cuello de botella.** La decodificación con bitsandbytes NF4 no usa núcleos optimizados para lotes de un solo usuario; un
motor dedicado (vLLM, llama.cpp/GGUF o AWQ) debería reducir la latencia en la misma GPU. No se midió aún (hoja de ruta, ítem 8).
No se modificaron controladores, BIOS ni límites de potencia.

## 4. Pruebas automatizadas

Suite completa del backend: 179 pruebas en 67,8 s; la más lenta, la reversión de una carga fallida (7,2 s).
