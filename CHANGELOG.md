# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Fechas en formato AAAA-MM-DD.

## [Sin publicar] — rama `audit/transformacion-integral`

### Agregado
- Asistente de consulta fundamentada con CRAG local (`sato/rag/`): corpus de la Ley 32069, su reglamento y el reglamento de la
  Ley 30225 desde gob.pe con procedencia por artículo; recuperación híbrida BM25 + embeddings con RRF; Qwen3-4B en 4 bits como
  enrutador de alcance, evaluador de relevancia y generador; reescritura de consulta, refinamiento por tiras, verificación de
  citas y abstención. Servicio local de inferencia y ruta `/api/v1/asistente` (503 explícito sin servicio).
- Página «Asistente normativo» y pestaña «Preguntar» en la ficha de cada obra.
- Experimentos reproducibles de recuperación y de RAG frente a CRAG (`python -m sato.rag.evaluacion`), resultados en
  `artifacts/rag/`.
- Auditoría inicial con línea base 72,1/100 (`docs/AUDIT_INITIAL.md`), registro de avance, modelo de negocio y análisis
  financiero.
- `SECURITY.md`, `CONTRIBUTING.md`, este registro.
- CI: búsqueda de secretos con gitleaks, SBOM CycloneDX (Python y web), acciones fijadas por SHA, permisos de solo lectura.

### Corregido
- 6 avisos de seguridad de dependencias de desarrollo de la web (Vite, launch-editor); `npm audit` sin hallazgos.

## [0.1.0] — 2026-09-30

Versión de la tesis: pipeline de datos oficiales, alerta a 60 días, cartera INFOBRAS, explicaciones TreeSHAP en lenguaje
claro, plataforma web, operación autocontrolada y artículo científico. Detalle en el historial de commits y en
`docs/DECISIONS.md`.
