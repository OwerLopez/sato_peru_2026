# Auditoría inicial (línea base) — SATO

**Fecha de la auditoría:** 08-12-2026 · **Commit auditado:** `5af90c8` (submódulo `implementacion`, repo `OwerLopez/sato_peru_2026`)
y `4ad59b0` (repo contenedor `jperezh04/GSTI-proyecto`) · **Rama de trabajo:** `audit/transformacion-integral` (sin publicar).

La calificación usa la rúbrica interna de 13 dimensiones pedida por el equipo. **No es una certificación** ni una evaluación
externa: es una línea base para medir mejoras. Cada cifra de esta página se obtuvo ejecutando el sistema o leyendo un archivo del
repositorio; lo que no se pudo comprobar se indica como tal.

---

## 1. Qué es realmente el proyecto

| Pregunta | Respuesta comprobada |
|---|---|
| Problema | El atraso de las obras públicas se detecta tarde. Los datos para anticiparlo son públicos pero están dispersos en OECE, MEF y Contraloría, sin identificadores comunes. |
| Qué hace | Integra esas fuentes, estima la probabilidad de que una obra registre el **atraso formal** (regla del 80 %, RLCE art. 203 / RLGCP art. 207) en 60 días, explica cada estimación con TreeSHAP en lenguaje claro y enlaza la evidencia oficial (asientos, SIAF, F12-B). Una segunda línea estima el riesgo de retraso al término para la cartera INFOBRAS. |
| Usuarios | Supervisores e inspectores de obra, Órganos de Control Institucional (OCI), entidades contratantes, investigadores y ciudadanía. |
| Repositorios | `GSTI-proyecto` contiene la gestión del curso (ISO, riesgos, issues OF-01..06) y un perfilador mínimo; **el producto real está en el submódulo `implementacion/`**. |

## 2. Entorno y evidencia de ejecución

| Elemento | Detectado |
|---|---|
| CPU / RAM / disco | Intel i7-12700KF (12 núcleos, 20 hilos) · 15,8 GB · 52 GB libres en C: |
| GPU | NVIDIA GeForce RTX 4060 Ti, **8 188 MiB de VRAM** (verificado con `nvidia-smi`), driver 616.56, CUDA 13.4; PyTorch 2.11.0+cu128 con CUDA disponible |
| Modelos locales ya en caché | `paraphrase-multilingual-MiniLM-L12-v2` (458 MB), `Qwen2.5-1.5B-Instruct` (2,9 GB), `Qwen3-4B-Instruct-2507` (7,6 GB) |
| Datos reales | 15 GB en `PROYECTO GPS/data` (134 archivos en `manifest.jsonl` con SHA-256), base PostgreSQL cargada de 12 GB, respaldo `.dump` de 548 MB |
| Normativa oficial local | Ley 32069, Reglamento (DS 009-2025-EF y versión actualizada 09-01-2026), RLCE (DS 344-2018-EF), Ley 31589 |

Comandos ejecutados (08-12-2026):

| Comando | Resultado |
|---|---|
| `pytest -q` (con `SATO_DATABASE_URL` apuntando a la base real, sin E2E) | **156 aprobadas, 0 fallidas, 0 omitidas** en 51 s |
| `coverage run -m pytest` | **44 %** de líneas de `sato/` (API 72–100 %; `serving/release.py` y `exante/serving.py` 0 %) |
| `npm run lint && npm test && npm run build` | oxlint sin hallazgos · 18/18 pruebas · build correcto (bundle principal 414 kB, 133 kB gzip) |
| `ruff check sato tests research docs` | sin hallazgos |
| `pip-audit -r requirements.txt -r requirements-api.txt` | sin vulnerabilidades conocidas |
| `npm audit` | 6 (4 altas, 2 moderadas), **todas en dependencias de desarrollo** (Vite 8.3.0–8.3.2, launch-editor); `npm audit --omit=dev` limpio |
| `radon cc sato -a` | complejidad media A (4,6); 5 funciones E/F (`factor_cuaderno` F-74, `factor_cartera` E-40, `evidence` E-35, `_cargar` E-33, `monitor.report` D-21) |
| Escaneo de secretos en todo el historial | sin secretos reales; solo valores de ejemplo |
| `gh run list` | CI del submódulo verde en los 5 últimos commits; Pages desplegado |
| `python -m unittest` (repo contenedor) | 6/6 aprobadas (fixture sintética, declarado como tal) |

No ejecutado en esta sesión: pruebas E2E con navegador, k6 y Lighthouse. Se toman sus resultados del 27-09-2026 de
`docs/articulo/evaluacion/metricas_prototipo.json` y se marcan como **evidencia histórica**.

## 3. Calificación por dimensión

Escala: 0–19 concepto · 20–39 prototipo académico · 40–59 MVP · 60–74 producto intermedio · 75–84 profesional competitivo ·
85–94 avanzado internacional · 95–100 excelencia demostrada.

| # | Dimensión | Peso | Nota | Ponderado | Confianza |
|---|---|---:|---:|---:|---|
| 1 | Arquitectura y diseño | 10 % | 82 | 8,20 | Alta |
| 2 | Calidad y mantenibilidad del código | 8 % | 76 | 6,08 | Alta |
| 3 | Madurez funcional | 10 % | 75 | 7,50 | Alta |
| 4 | Inteligencia artificial e innovación | 12 % | 62 | 7,44 | Alta |
| 5 | Ingeniería y gobernanza de datos | 8 % | 84 | 6,72 | Alta |
| 6 | Seguridad y privacidad | 10 % | 80 | 8,00 | Media-alta |
| 7 | Pruebas y aseguramiento de calidad | 8 % | 72 | 5,76 | Alta |
| 8 | Rendimiento y escalabilidad | 6 % | 78 | 4,68 | Media (evidencia histórica) |
| 9 | UX/UI y accesibilidad | 6 % | 78 | 4,68 | Media (sin prueba con usuarios) |
| 10 | DevOps, MLOps e infraestructura | 6 % | 68 | 4,08 | Alta |
| 11 | Potencial científico | 6 % | 72 | 4,32 | Media |
| 12 | Viabilidad económica y comercial | 6 % | 20 | 1,20 | Alta |
| 13 | Documentación y reproducibilidad | 4 % | 85 | 3,40 | Alta |
| | **Total** | **100 %** | | **72,1 / 100** | |

**Clasificación: producto funcional con madurez intermedia (60–74), a 3 puntos del umbral "profesional competitivo".**
La ingeniería es de nivel profesional; lo que baja la nota es la ausencia de modelo de negocio, de IA generativa con
recuperación fundamentada, de validación con usuarios reales y la antigüedad de los datos cargados.

### 3.1 Arquitectura (82)

* **Evidencia:** monolito modular (`sato/ingest → staging → integration → features → models → serving → api`), cada paso
  idempotente; PostgreSQL 16 + DuckDB/Parquet; FastAPI con OpenAPI; React/Vite; Docker Compose con worker; 22 decisiones
  registradas con evidencia (`docs/DECISIONS.md`), incluida la justificación de no usar Airflow/Kubernetes (D9).
* **Deficiencias:** no hay diagramas C4 formales (sí Mermaid de flujo); no hay ADR por archivo; el worker y el pipeline
  comparten disco con la base (latencia mediana de 2,1 s durante la recarga).
* **Para subir:** C4 (contexto/contenedores/componentes), ADR numerados, separar el volumen de trabajo del de la base.

### 3.2 Código (76)

* **Evidencia:** ruff limpio, complejidad media A, tipado Pydantic en la API, consultas parametrizadas.
* **Deficiencias:** `lenguaje.factor_cuaderno` (CC 74) y `factor_cartera` (CC 40) concentran reglas en cadenas de `if`;
  `release.evidence` (35) y `load_db._cargar` (33) son difíciles de probar.
* **Para subir:** convertir las reglas de lenguaje en tablas declarativas; dividir `_cargar` por tabla.

### 3.3 Madurez funcional (75)

* **Implementado y probado:** panorama, alertas, cartera nacional, ficha con evidencia, PDF, comparador, validación,
  transparencia de datos, monitoreo, suscripción con doble confirmación, búsqueda en asientos.
* **Desplegado:** copia estática de solo lectura en GitHub Pages; túnel Cloudflare (contenedor detenido hace 2 meses).
* **No validado con usuarios reales** (README §14). **Datos con 3 meses de antigüedad:** corte del cuaderno 31-08-2026,
  INFOBRAS hasta 31-03-2026; el worker mensual no está corriendo.

### 3.4 Inteligencia artificial (62)

* **Funciona realmente:** LightGBM A/B con validación temporal ciega y purga; ROC-AUC 0,774 / PR-AUC 0,159 (prevalencia
  5 %); IC 95 % de la mejora del texto [0,019; 0,045]; Sentence-BERT multilingüe, TF-IDF/LSA y léxico del dominio con
  ablación; TreeSHAP + capa de lenguaje claro; calibración por decil; PSI y anomalías; cartera INFOBRAS ROC-AUC 0,753.
* **No existe:** IA generativa, recuperación aumentada (RAG/CRAG), asistente sobre normativa o cuaderno, visión
  computacional, estimación formal de incertidumbre por predicción.
* **Riesgo abierto:** el monitoreo detecta **PSI > 0,25 en 8 variables**; el reentrenamiento está pendiente.
* **Señal moderada:** en nivel alto, 17,6 % registra el evento (3,1× el promedio). Útil para priorizar, no para decidir.

### 3.5 Datos (84)

* **Evidencia:** solo fuentes oficiales (OECE, MEF, Contraloría); manifiesto con URL, fecha del servidor, fecha de descarga y
  SHA-256; auditoría de calidad con 32 chequeos; compuerta de integridad (11 chequeos críticos + caída máxima 20 %);
  conciliación de registros; enlace cuaderno→CUI con 99,1 % de precisión sobre 10 075 pares; política anti-fuga con pruebas.
* **Deficiencias:** sin contratos de esquema declarativos (p. ej. Pandera); sin versionado de datasets (DVC o similar);
  datos desactualizados; ficha de licencia por fuente incompleta.

### 3.6 Seguridad (80)

* **Evidencia:** 13/13 casos OWASP contra nginx (histórico); `test_seguridad.py` en verde (JWT alterado/vencido, escalamiento,
  fuerza bruta, enumeración, inyección SQL y de cabeceras, CORS); bcrypt; rol leído de la base; CSP; límites de tasa;
  `statement_timeout`; puertos solo en 127.0.0.1; sin secretos en el historial.
* **Deficiencias:** 4 vulnerabilidades altas en herramientas de desarrollo (Vite); sin SBOM ni SAST/secret-scanning en CI;
  token en `sessionStorage` (mitigado por CSP); **ningún repositorio tiene LICENSE**; sin `SECURITY.md`; no hay evaluación
  formal frente a la Ley 29733 (el sistema guarda correos de suscriptores y analistas).

### 3.7 Pruebas (72)

* **Evidencia:** 156 pruebas Python (unitarias, no-fuga, API, contratos, BD, seguridad, concurrencia, rendimiento, servicios) +
  18 de frontend + E2E con navegador; se ejecutan contra los datos oficiales cargados y comparan con consultas, no cifras fijas.
* **Deficiencias:** cobertura 44 %; el código que construye el modelo publicado y la cartera no tiene pruebas
  (`release.py` 0 %, `exante/serving.py` 0 %); sin pruebas de mutación ni de propiedades.

### 3.8 Rendimiento (78) — evidencia histórica 27-09-2026

* k6: p95 45 ms (1 VU), 168 ms (20 VU, 266 rps), 420 ms (50 VU), 0 % errores. Lighthouse rendimiento 94–100, LCP 0,6–1,6 s.
* Durante una recarga completa la API respondió 417/417 sondeos con mediana 2,1 s.
* Sin pruebas de estrés más allá de 50 VU ni de dispositivos de gama baja con red 3G.

### 3.9 UX/UI (78)

* Lighthouse accesibilidad 100 en las pantallas medidas; diseño institucional, controles de 44 px, 375 px sin desborde,
  movimiento reducido. Lenguaje claro y confiabilidad observada en vez de puntajes técnicos.
* **Sin evaluación de usabilidad con supervisores u OCI** (SUS o tareas cronometradas); sin modo offline/PWA.

### 3.10 DevOps / MLOps (68)

* CI verde (ruff, migraciones en PostgreSQL limpio, pytest, pip-audit, npm audit, build Docker); worker con candado,
  reintentos, latido y avisos; monitoreo de deriva.
* Acciones de CI del submódulo sin fijar por SHA (`@v4`, el contenedor sí las fija); sin registro de modelos ni de
  experimentos (MLflow u equivalente); sin métricas Prometheus/OpenTelemetry; sin CD; reentrenamiento manual.

### 3.11 Potencial científico (72)

* Artículo de 13 186 palabras con 37 referencias con DOI verificadas, figuras reproducibles, trazabilidad de cifras, ablación,
  *rolling-origin*, estabilidad de semillas, IC por bootstrap por conglomerados.
* Para una revista Q1 falta: comparación con métodos publicados de predicción de atrasos en construcción, evaluación externa
  (otro país o periodo posterior al corte), contribución metodológica más clara (p. ej. recuperación fundamentada sobre el
  cuaderno de obra), y una evaluación con usuarios. Las afirmaciones de cuartil de cualquier revista deben verificarse en
  SJR/JCR del año vigente.

### 3.12 Viabilidad económica (20)

* No existe modelo de negocio, costos operativos, precios ni análisis de clientes en ningún repositorio. La nota no es 0 porque
  la arquitectura ya es de bajo costo (un servidor, sin servicios pagos) y el problema tiene compradores institucionales
  identificables (OCI de la Contraloría, gobiernos regionales y locales, supervisores privados).

### 3.13 Documentación (85)

* README completo con métricas reales, arquitectura, decisiones, despliegue, política anti-fuga, evidencia, trazabilidad del
  artículo, guías de exposición y de uso.
* Faltan `LICENSE`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, modelo de negocio, model cards en formato estándar.

## 4. Estado por funcionalidad

| Funcionalidad | Implementado | Probado | Validado (datos) | Desplegado | Validado con usuarios |
|---|---|---|---|---|---|
| Ingesta oficial con SHA-256 | Sí | Parcial | Sí | Local | — |
| Panel obra-mes sin fuga | Sí | Sí | Sí | — | — |
| Alerta a 60 días (LightGBM + texto) | Sí | Sí | Sí (prueba ciega) | Pages (solo lectura) | No |
| Cartera INFOBRAS | Sí | Parcial | Sí | Pages | No |
| SHAP + lenguaje claro + evidencia | Sí | Sí | Sí | Pages | No |
| Informe PDF | Sí | Sí | — | Local | No |
| Monitoreo de deriva | Sí | Sí | Sí (alerta activa) | Local | — |
| Worker mensual | Sí | Sí | — | **Detenido** | — |
| Suscripción por correo | Sí | Sí | — | Local (sin SMTP real) | No |
| Asistente RAG/CRAG | **No** | — | — | — | — |
| Visión computacional | **No** | — | — | — | — |
| Modelo de negocio | **No** | — | — | — | — |

## 5. Brechas priorizadas

Prioridad = impacto × viabilidad con los recursos verificados (hardware, datos y modelos ya en el equipo).

| # | Brecha | Impacto | Viabilidad local | Decisión |
|---|---|---|---|---|
| 1 | Asistente de consulta fundamentada (RAG + CRAG) sobre la normativa oficial y el cuaderno de cada obra, con citas y abstención | Alto: convierte la alerta en una explicación verificable y responde "¿qué exige la norma ahora?" | Alta: Qwen3-4B y MiniLM ya en caché, normativa descargada, asientos en PostgreSQL | **Implementar primero** |
| 2 | Actualizar datos (sep–nov 2026) y reentrenar por la deriva detectada | Alto | Alta (horas de cómputo, GPU para embeddings) | Implementar |
| 3 | Modelo de negocio y análisis financiero en soles | Alto para concursos e incubadoras | Alta (investigación de precios y presupuestos públicos) | Implementar |
| 4 | Higiene de producto: LICENSE, SECURITY, CHANGELOG, CONTRIBUTING, `npm audit fix`, SBOM y secret-scanning en CI, fijar acciones por SHA | Medio | Alta | Implementar (la licencia requiere decisión del equipo) |
| 5 | Pruebas del código de modelo (`release.py`, `exante`) | Medio | Alta | Implementar |
| 6 | Visión computacional | Bajo con los datos actuales: los datasets abiertos no publican fotos de obra; la normativa escaneada tiene versión de texto. OCR solo tendría uso para documentos que suban los usuarios | — | **Evaluar y documentar; no agregar sin utilidad demostrable** |
| 7 | Validación con usuarios (OCI, supervisores) | Alto | Requiere personas e institución | Bloqueo externo: preparar protocolo |
| 8 | Registro de modelos/experimentos y observabilidad | Medio | Alta | Después de 1–5 |

## 6. Riesgos

| Riesgo | Probabilidad | Impacto | Tratamiento |
|---|---|---|---|
| Presentar datos de agosto como vigentes en una demostración | Alta | Alto | Actualizar (brecha 2) y mostrar siempre la fecha de corte |
| Alucinación del asistente generativo | Media | Alto | Recuperación híbrida, evaluador CRAG, abstención, citas verificables, evaluación medida |
| Deriva del modelo (PSI > 0,25 en 8 variables) | Ya ocurre | Medio | Reentrenar y comparar con el modelo vigente antes de publicar |
| Uso sin licencia definida | Alta | Medio | Elegir licencia |
| Tratamiento de correos sin política explícita (Ley 29733) | Media | Medio | Política de privacidad, retención y baja |
