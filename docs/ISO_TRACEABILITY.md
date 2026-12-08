# Matriz de trazabilidad con estándares

**Fecha:** 08-12-2026. **Alcance:** el software SATO de este repositorio. **No es una certificación ni una evaluación de
conformidad**: muestra qué prácticas del proyecto se alinean con requisitos o controles de cada referencia, con qué evidencia
verificable y qué brecha queda. Una conformidad formal requiere la norma completa, un sistema de gestión en operación y una
auditoría independiente. Ediciones confirmadas en iso.org el 08-12-2026 salvo indicación.

Estados: **Implementado** (existe y se ejecuta), **Verificado** (con prueba o medición reproducible), **Parcial**, **Pendiente**.

## 1. Calidad del producto y de los datos

| Referencia | Requisito o característica | Implementación y evidencia | Verificación | Estado | Brecha |
|---|---|---|---|---|---|
| ISO/IEC 25010:2023 | Adecuación funcional | Funciones de `README.md` §3; ruta por función en `sato/api/routes/` | `tests/test_api.py`, `tests/test_contratos.py` (166 pruebas aprobadas el 08-12-2026) | Verificado | Sin aceptación de usuarios reales |
| ISO/IEC 25010:2023 | Eficiencia de desempeño | k6: p95 168 ms con 20 usuarios; recarga sin corte | `docs/articulo/evaluacion/k6_*.json` (27-09-2026); `tests/test_concurrencia_rendimiento.py` | Verificado (histórico) | Repetir con la versión actual |
| ISO/IEC 25010:2023 | Interacción (usabilidad, accesibilidad) | Diseño institucional, Lighthouse accesibilidad 100 | `docs/articulo/evaluacion/lighthouse_*.json`; `tests/e2e/test_interfaz.py` | Parcial | Sin prueba de usabilidad (SUS / tareas) |
| ISO/IEC 25010:2023 | Fiabilidad | Compuerta de integridad, reintentos, recarga MVCC, latido del worker | `tests/test_operacion.py`, `tests/test_bd.py`; `artifacts/disponibilidad_durante_carga.json` (417/417) | Verificado | Sin objetivo de disponibilidad (SLO) acordado |
| ISO/IEC 25010:2023 | Seguridad | Ver sección 3 | `tests/test_seguridad.py` | Verificado | — |
| ISO/IEC 25010:2023 | Mantenibilidad | Monolito modular, ruff sin hallazgos, complejidad media A (4,6) | `radon`, `ruff` (08-12-2026) | Parcial | 5 funciones con complejidad E/F; cobertura 44 % |
| ISO/IEC 25012:2008 | Exactitud, completitud, consistencia, actualidad, trazabilidad de datos | 32 chequeos de calidad, conciliación, manifiesto SHA-256, enlace calibrado (99,1 %) | `sato/serving/calidad.py`; página «Datos y fuentes» | Verificado | **Actualidad**: corte 31-08-2026 sin refrescar |
| ISO/IEC 25059:2023 | Calidad de sistemas de IA (corrección funcional, robustez, transparencia, controlabilidad) | Validación temporal ciega, calibración, SHAP con evidencia, revisión humana; asistente con abstención | `artifacts/release/modelo_card.json`, `artifacts/rag/` | Parcial | Robustez ante cambios de datos: deriva detectada, reentrenamiento pendiente |

## 2. Ciclo de vida, requisitos y arquitectura

| Referencia | Requisito | Evidencia | Estado | Brecha |
|---|---|---|---|---|
| ISO/IEC/IEEE 12207:2017 | Procesos de implementación, verificación, gestión de configuración | Git con ramas, CI (`.github/workflows/ci.yml`), migraciones versionadas | Implementado | Sin proceso formal de liberación ni versionado semántico de entregas |
| ISO/IEC/IEEE 29148:2018 | Requisitos trazables y verificables | `docs/requirements/traceability.csv` (repo contenedor, 18 criterios); RNF en `docs/quality/rnf-matrix.csv` | Parcial | Requisitos del producto actual (asistente, cartera) sin especificación formal |
| ISO/IEC/IEEE 42010:2022 | Descripción de arquitectura con vistas y decisiones | `docs/architecture/ARCHITECTURE.md`, 22 decisiones en `docs/DECISIONS.md` | Parcial | Sin vistas por interesado ni modelo C4 |

## 3. Seguridad y privacidad

| Referencia | Control | Evidencia | Estado | Brecha |
|---|---|---|---|---|
| ISO/IEC 27002:2022 — 8.5 Autenticación segura | bcrypt, bloqueo por intentos, respuestas uniformes | `sato/api/security.py`, `tests/test_seguridad.py` | Verificado | Sin segundo factor |
| ISO/IEC 27002:2022 — 8.2/5.15 Control de acceso | Roles `analista`/`admin` leídos de la base | `tests/test_seguridad.py` (escalamiento) | Verificado | — |
| ISO/IEC 27002:2022 — 8.15 Registro | Tabla `auditoria`, request-id | `sato/api/main.py` | Implementado | Plazo de retención sin definir |
| ISO/IEC 27002:2022 — 8.8 Vulnerabilidades técnicas | `pip-audit`, `npm audit` en CI | CI; 0 hallazgos el 08-12-2026 | Verificado | — |
| ISO/IEC 27002:2022 — 8.28 Codificación segura | Consultas parametrizadas, CSP, validación Pydantic | `tests/test_seguridad.py` | Verificado | Sin SAST dedicado |
| ISO/IEC 27002:2022 — 8.13 Respaldo | `scripts/backup_db.sh`, restauración documentada | `docs/DEPLOYMENT.md` | Implementado | Sin prueba periódica de restauración |
| ISO/IEC 27002:2022 — 5.21 Cadena de suministro TIC | Acciones fijadas por SHA, SBOM CycloneDX, gitleaks | `.github/workflows/ci.yml` | Implementado | No verificado en GitHub (la rama no se ha publicado) |
| ISO/IEC 27001:2022 | Sistema de gestión de seguridad | — | Pendiente | El equipo no opera un SGSI; los controles anteriores son técnicos |
| ISO/IEC 27701:2025 (ed. 2, independiente) | Gestión de información de privacidad | Minimización, consentimiento con doble confirmación, baja permanente (`SECURITY.md`) | Parcial | Política publicada, retención, registro ante la ANPD (Ley 29733) |
| OWASP Top 10 for LLM Applications (2025) — LLM01 Inyección | Texto de asientos delimitado y neutralizado; enrutador de alcance; sin herramientas | `sato/rag/crag.py`, `tests/test_rag.py`, preguntas de inyección en la evaluación | Verificado (medido en `artifacts/rag/`) | Pruebas adversariales más amplias |
| OWASP LLM — LLM09 Desinformación | Citas verificadas; respuestas sin cita se descartan; abstención | `sato/rag/crag.py` (`verificar`) | Verificado | Verificación semántica (no solo léxica) |

## 4. Gestión de IA y riesgos

| Referencia | Requisito | Evidencia | Estado | Brecha |
|---|---|---|---|---|
| ISO/IEC 22989:2022 | Terminología de IA | Uso consistente de «estimación», «nivel», «confiabilidad observada» (`web/src/glosario.ts`) | Implementado | — |
| ISO/IEC 23053:2022 | Marco para sistemas de ML: datos, entrenamiento, evaluación, despliegue | Pipeline `sato/pipeline.py` por etapas; política anti-fuga | Implementado | Registro de modelos/experimentos |
| ISO/IEC 23894:2023 | Gestión de riesgos de IA | Riesgos en `docs/AUDIT_INITIAL.md` §6; monitoreo PSI y anomalías | Parcial | Evaluación de impacto formal y revisión periódica |
| ISO/IEC 42001:2023 | Sistema de gestión de IA | Elementos aislados (fichas de modelo, monitoreo, supervisión humana) | Pendiente | No hay sistema de gestión, roles ni política de IA aprobados |
| NIST AI RMF 1.0 | Gobernar, mapear, medir, gestionar | Medir: métricas por nivel y deriva; gestionar: compuerta y revisión humana | Parcial | Función «gobernar» |
| Model Cards (Mitchell et al., 2019) | Ficha del modelo | `artifacts/release/modelo_card.json`, `artifacts/cartera/cartera_card.json` | Parcial | Falta sección de usos no previstos y análisis por subgrupo publicado en la interfaz |
| ISO 31000:2018 | Proceso de gestión de riesgos | `docs/management/risk-register.csv` (repo contenedor) | Parcial | Seguimiento periódico |

## 5. Diseño centrado en las personas

| Referencia | Requisito | Evidencia | Estado | Brecha |
|---|---|---|---|---|
| ISO 9241-210:2019 | Entender el contexto de uso, involucrar usuarios, evaluar con usuarios | Lenguaje claro, revisión humana, glosario | Parcial | **No hubo evaluación con supervisores ni OCI** |
| WCAG 2.2 AA | Contraste, foco, objetivos táctiles, sin desborde | Lighthouse 100; `tests/e2e/test_interfaz.py` | Parcial | Auditoría manual con lector de pantalla |
