# Informe de pruebas

**Fecha de ejecución:** 08-12-2026, rama `audit/transformacion-integral`, Windows 11, Python 3.12, PostgreSQL 16 con la base
nacional real (corte 31-08-2026). Ninguna prueba usa datos inventados: las que consultan la base comparan contra consultas a la
misma base; las unitarias usan casos construidos a mano para una regla concreta.

## 1. Resultados

| Suite | Comando | Resultado |
|---|---|---|
| Backend (unitarias, API, contratos, base, seguridad, concurrencia, servicios, RAG, cartera) | `python -m pytest --ignore=tests/e2e` | **179 aprobadas**, 0 fallidas, 0 omitidas (67,8 s) |
| Frontend | `cd web && npm test` | 18 aprobadas (2 archivos) |
| Frontend: lint, tipos, compilación | `npm run lint`, `tsc -b`, `npm run build` | Sin errores (última ejecución 08-12-2026, tras los cambios del asistente) |
| Análisis estático | `ruff check sato tests` | Sin hallazgos |
| Seguridad estática | `ruff --select S` | 55 avisos, 0 explotables (triage en `docs/SECURITY_AUDIT.md`) |
| Extremo a extremo y despliegue | `pytest tests/e2e` | No ejecutadas en esta sesión (requieren Playwright y la pila Docker completa); última evidencia en `docs/articulo/evaluacion/` |

Evolución: la línea base del 08-12-2026 tenía 156 pruebas; se agregaron 10 del asistente (`tests/test_rag.py`) y 13 de la
cartera y la publicación del modelo (`tests/test_cartera_release.py`).

## 2. Cobertura de líneas del backend (`coverage run --source=sato`)

| Paquete | Sentencias | Cubiertas | Cobertura |
|---|---|---|---|
| `api` | 1 051 | 970 | 92 % |
| `services` | 89 | 75 | 84 % |
| `serving` | 944 | 408 | 43 % |
| `rag` | 659 | 253 | 38 % |
| `models` | 516 | 193 | 37 % |
| `exante` | 495 | 146 | 29 % |
| `integration` | 116 | 29 | 25 % |
| `staging` | 272 | 60 | 22 % |
| `features` | 304 | 65 | 21 % |
| `ingest`, `labels` | 143 | 0 | 0 % |
| **Total** | **4 813** | **2 314** | **48 %** (línea base: 44 %) |

**Lectura.** La superficie expuesta a usuarios (API) está bien cubierta. El pipeline de datos tiene baja cobertura de líneas
porque sus pasos completos procesan gigabytes; sus reglas críticas sí tienen pruebas dirigidas (anti-fuga, etiqueta de la
cartera, enlace de entidades, parsers). En el asistente, la evaluación (`evaluacion.py`) y el servicio con GPU se ejecutan en
la evaluación ciega, no en la suite unitaria, porque cargar el LLM no es viable en CI sin GPU.

## 3. Pruebas por tipo

| Tipo | Ejemplos | Archivo |
|---|---|---|
| Caja blanca | Lenguaje claro, compuerta, reintentos, PSI, etiqueta de cartera, historial as-of, TreeSHAP aditivo | `test_lenguaje.py`, `test_operacion.py`, `test_pipeline_units.py`, `test_cartera_release.py` |
| Caja negra (API) | Filtros, detalle, explicaciones, PDF, revisión autenticada | `test_api.py` |
| Contratos | OpenAPI y rutas usadas por el frontend | `test_contratos.py` |
| No fuga temporal | Ninguna variable posterior al corte | `test_no_leakage.py` |
| Base de datos | Migraciones, restricciones, reversión | `test_bd.py` |
| Seguridad | JWT, roles, fuerza bruta, inyección, CORS | `test_seguridad.py` |
| Concurrencia y rendimiento | Consistencia simultánea, p95 por endpoint | `test_concurrencia_rendimiento.py` |
| Asistente | Segmentación, ventanas, BM25, verificación de citas, limpieza anti-inyección, degradación 503, validación 422 | `test_rag.py` |
| Evaluación de IA | Recuperación (659 consultas) y respuestas RAG vs CRAG en prueba ciega | `sato/rag/evaluacion.py` → `artifacts/rag/` |

## 4. Pendientes

* Ejecutar `tests/e2e` con la pila Docker actualizada (incluye la nueva pantalla del asistente).
* Prueba de la selección de régimen normativo con una obra real de cada régimen (RF-09).
* Subir la cobertura de `serving/release.py` (15 %) con un conjunto de datos reducido de prueba.


## 5. Revalidación de la experiencia de supervisión

El 8 de diciembre de 2026, la revisión de diseño, accesibilidad y microcopy de Claude guió los cambios en Panorama, alertas, cartera, contratación y el lanzador de Quipu.

| Comprobación | Resultado |
|---|---|
| Backend con PostgreSQL local cargado | 188 aprobadas y 18 omitidas en la suite general. La reejecución de contratos con la nueva conciliación obtuvo 11 aprobadas. |
| Frontend | 20 pruebas, lint y compilación aprobados. |
| Navegación local en Edge con Playwright | 34 aprobadas. Incluye búsqueda, filtro geográfico a 320 px, menú móvil, recuperación de errores y restauración de foco. |
| axe-core con reglas WCAG 2.1 AA | Sin infracciones detectadas en Panorama, alertas, cartera, contratación y Estado a 390 y 1440 px. El resultado cubre el análisis automatizado de esas vistas. |
| Conciliación pública | Panorama y listados coinciden en fecha y horizonte de cuaderno y en las 190 alertas del cuaderno y 1 166 obras de cartera en riesgo alto. Verificados la ficha y el PDF. |
| Artefacto publicado | 44 790 predicciones superaron los controles de integridad, horizonte, dominios y umbrales. |

La verificación de interfaz y datos publicados cubre el corte existente. La prueba prospectiva y la verificación con lectores de pantalla siguen pendientes. OECE mantiene el faltante de julio de 2026 en el catálogo consultado de asientos. El archivo de INFOBRAS publicado el 8 de diciembre contiene avances hasta el 31 de marzo de 2026.
