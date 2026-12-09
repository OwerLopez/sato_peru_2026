# Requisitos del producto

**Fecha:** 08-12-2026. Requisitos del producto actual, redactados para ser verificables (ISO/IEC/IEEE 29148). La trazabilidad
del MVP académico original (18 criterios) está en `../docs/requirements/traceability.csv` del repositorio contenedor.

Estado: **V** verificado con prueba o medición; **P** parcial; **N** no verificado.

## 1. Funcionales

| Id | Requisito | Criterio de aceptación | Verificación | Estado |
|---|---|---|---|---|
| RF-01 | Priorizar obras con cuaderno digital por probabilidad de atraso formal en 60 días | Lista ordenada con nivel, probabilidad y confiabilidad del nivel | `tests/test_api.py` | V |
| RF-02 | Explicar cada estimación en lenguaje claro | 0 explicaciones con nombres internos de variables | `tests/test_lenguaje.py` | V |
| RF-03 | Mostrar la evidencia oficial de cada factor | Cada factor enlaza asientos o registros del corte | `tests/test_api.py` | V |
| RF-04 | Estimar el riesgo de la cartera INFOBRAS | Probabilidad por obra con validación temporal publicada | `artifacts/cartera/cartera_card.json` | V |
| RF-05 | Registrar revisión humana de una alerta | Solo usuarios autenticados; queda auditado | `tests/test_seguridad.py` | V |
| RF-06 | Publicar la calidad y procedencia de los datos | 32 chequeos y manifiesto con SHA-256 visibles | Pantalla «Datos y fuentes» | V |
| RF-07 | Sincronizar los datos cada mes sin intervención | Compuerta de integridad; versión anterior se conserva si falla | `tests/test_operacion.py` | V |
| RF-08 | Responder preguntas sobre la normativa de contrataciones con citas a la norma oficial | Cada afirmación lleva cita [n] a un fragmento con enlace al PDF oficial; las citas inválidas provocan abstención | `tests/test_rag.py`; `artifacts/rag/evaluacion_respuestas_prueba.json` | V |
| RF-09 | Aplicar el régimen normativo correcto a cada obra | Obras con apertura bajo Ley 32069 → LGCP/RLGCP; las demás → RLCE | `sato/rag/crag.py` (`contexto_obra`, `_mascara`) | P (sin prueba automatizada con base) |
| RF-10 | Rechazar preguntas fuera de alcance e intentos de inyección | ≥ 95 % de rechazo correcto en el conjunto de prueba fuera de alcance | `artifacts/rag/evaluacion_respuestas_prueba.json` | V |
| RF-11 | Abstenerse cuando no hay evidencia suficiente | Respuesta fija de abstención, sin texto generado | `tests/test_rag.py` | V |

## 2. No funcionales

| Id | Requisito | Criterio | Verificación | Estado |
|---|---|---|---|---|
| RNF-01 | Latencia de la API (consultas de lectura) | p95 < 500 ms con 20 usuarios | k6 (27-09-2026): p95 168 ms | V (histórico) |
| RNF-02 | Latencia del asistente | Respuesta en < 180 s; recuperación < 50 ms | Recuperación híbrida p50 13 ms; CRAG medido en la evaluación | V |
| RNF-03 | Costo por consulta del asistente | < S/ 0,01 | ≈ S/ 0,0006 (energía medida, tarifa supuesta) | V |
| RNF-04 | Privacidad del asistente | Ningún dato sale del equipo; sin API de terceros | Modelo local; `HF_HUB_OFFLINE=1` | V |
| RNF-05 | Disponibilidad durante la recarga | La API responde durante la carga | 417/417 respuestas | V |
| RNF-06 | Accesibilidad | WCAG 2.2 AA en pantallas principales | Lighthouse 100; E2E a 375 px | P (sin auditoría manual) |
| RNF-07 | Seguridad de dependencias | 0 vulnerabilidades altas | `pip-audit`, `npm audit` (08-12-2026) | V |
| RNF-08 | Ausencia de fuga temporal | Ninguna variable usa datos posteriores al corte | `tests/test_no_leakage.py` | V |
| RNF-09 | Degradación controlada | Sin servicio de IA, la API responde 503 y la interfaz lo indica | `tests/test_rag.py` | V |
