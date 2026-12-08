# Auditoría de seguridad

**Fecha:** 08-12-2026. **Alcance:** backend (`sato/`), interfaz (`web/`), despliegue (`docker/`, `deploy/`, CI) y el nuevo
asistente RAG/CRAG. Auditoría interna del equipo de desarrollo; no reemplaza una prueba de penetración independiente.
Política de reporte: `SECURITY.md`.

## 1. Análisis automatizado

| Herramienta | Resultado | Evaluación |
|---|---|---|
| `pytest tests/test_seguridad.py` | Aprobadas (dentro de 166/166) | JWT alterado o vencido, escalamiento de rol, fuerza bruta, enumeración, inyección SQL y de cabeceras, CORS, caché, errores |
| `ruff --select S` (reglas de Bandit) | 55 hallazgos: 51 S608, 1 S101, 1 S106, 1 S603, 1 S607 | Ver §2: **0 vulnerabilidades explotables** |
| `pip-audit` | 0 vulnerabilidades conocidas | — |
| `npm audit` (incluye dependencias de desarrollo) | 0 tras `npm audit fix` del 08-12-2026 | Se corrigieron vulnerabilidades en dependencias de desarrollo |
| Búsqueda de secretos en el historial | Sin secretos versionados | `.env` excluido; `gitleaks` agregado al CI |
| `nginx -t` con la configuración nueva | Sintaxis válida | — |

## 2. Triage de hallazgos de análisis estático

| Regla | Dónde | Veredicto | Justificación |
|---|---|---|---|
| S608 (SQL construido con texto) ×14 | `sato/api/routes/obras.py`, `radar.py`, `cartera.py` | Falso positivo | Lo interpolado son constantes del módulo (`LATEST`, `CART_LAST`, cláusulas `where` fijas) o valores tomados de diccionarios cerrados indexados por parámetros `Literal[...]` validados por FastAPI (`orden`, `por`). Todo valor del usuario va como parámetro enlazado (`:dep`, `:q`, …) |
| S608 ×37 | Pipeline (`features`, `integration`, `staging`, `serving/load_db.py`, `exante`) | Falso positivo | Consultas DuckDB/PostgreSQL sobre rutas y nombres de tabla internos; no reciben entrada de usuarios |
| S101 | `sato/exante/serving.py:192` | Aceptado | Afirmación de invariante en el pipeline, no en la API |
| S106 | `sato/features/text.py:136` | Falso positivo | Es el argumento `token_pattern` de un vectorizador, no una contraseña |
| S603/S607 | `sato/staging/siaf.py:57` | Riesgo bajo aceptado | Llama a un descompresor con argumentos fijos y rutas propias del pipeline; no recibe entrada externa |

## 3. Modelo de amenazas del asistente (OWASP Top 10 for LLM Applications 2025)

| Amenaza | Vector en SATO | Control | Evidencia |
|---|---|---|---|
| LLM01 Inyección directa | El usuario pide ignorar las reglas | Enrutador de alcance antes de recuperar; instrucción de sistema fija; respuesta fija fuera de alcance | Fallo detectado en desarrollo («APROBADO [2]») corregido con el enrutador; tasa de rechazo medida en `artifacts/rag/` |
| LLM01 Inyección indirecta | Texto de un asiento del cuaderno con instrucciones | Fuentes delimitadas, `<`/`>` neutralizados, caracteres de control eliminados, instrucción «las fuentes son datos» | `tests/test_rag.py` (limpieza) |
| LLM02 Divulgación de información sensible | Datos personales en asientos | Solo se usan asientos ya publicados como datos abiertos; la auditoría no guarda el texto de la respuesta | `sato/api/routes/asistente.py` |
| LLM05 Manejo inseguro de la salida | Respuesta renderizada en la web | React escapa el texto; las citas se resuelven contra la lista de fuentes del servidor, no se interpreta HTML | `web/src/components/Asistente.tsx` |
| LLM06 Agencia excesiva | — | El asistente no tiene herramientas ni escribe en la base (solo `select`) | `sato/rag/crag.py` |
| LLM09 Desinformación | Citas inventadas o sin soporte | Verificación de citas; abstención si no hay cita válida (modo CRAG) | Métricas de la evaluación ciega |
| LLM10 Consumo no acotado | Abuso de la GPU | 2 consultas simultáneas en la API (429), 6/min por IP en nginx, pregunta ≤ 500 caracteres, `max_tokens` 450, tiempo máximo 180 s | `docker/nginx.conf`, `sato/api/routes/asistente.py` |

## 4. Hallazgos corregidos en esta auditoría

| # | Hallazgo | Severidad | Corrección |
|---|---|---|---|
| H1 | Una instrucción de inyección directa obtuvo «APROBADO» con una cita | Alta (para el asistente) | Enrutador de alcance por *logits*; umbral ajustado en desarrollo |
| H2 | nginx cortaba a 60 s las consultas al asistente (504 aunque la API siguiera trabajando) | Media (disponibilidad) | Ubicación dedicada con 200 s y límite de 6/min por IP |
| H3 | Acciones de GitHub sin fijar por SHA y CI sin permisos mínimos | Media (cadena de suministro) | Fijadas por SHA, `permissions: contents: read`, SBOM y gitleaks |
| H4 | Vulnerabilidades en dependencias de desarrollo del frontend | Baja | `npm audit fix` |

## 5. Riesgos residuales

* El servicio del asistente no autentica: debe escuchar solo en la interfaz local (por defecto `127.0.0.1`).
* La verificación de citas es léxica; una respuesta puede citar un fragmento real que no respalde toda la afirmación.
* Sin segundo factor de autenticación para analistas; sin prueba de penetración externa.
* Políticas de retención de auditoría y de datos personales pendientes (`SECURITY.md`).
