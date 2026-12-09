# Hoja de ruta técnica

**Fecha:** 08-12-2026. Ordenada por impacto sobre el puntaje de auditoría y por dependencia. Los ítems con 🔒 requieren una
autorización o un recurso listado en `docs/BLOCKERS.md`.

## Ahora (0–1 mes)

| # | Acción | Resultado verificable | Depende de |
|---|---|---|---|
| 1 | 🔒 Descargar los cortes oficiales de septiembre a noviembre de 2026 y recalcular | Alertas con corte ≥ 30-11-2026; nueva conciliación aprobada por la compuerta | B1 |
| 2 | 🔒 Reentrenar y repetir la validación temporal ciega | ROC-AUC y calibración del nuevo corte publicados; PSI < 0,25 en variables clave o justificación | 1 |
| 3 | 🔒 Publicar la rama y ejecutar el CI endurecido (SBOM, gitleaks, auditorías) | CI verde en GitHub | B5 |
| 4 | Pruebas de `sato/serving/release.py` y `sato/exante/` | Cobertura de líneas ≥ 60 % (hoy 44 %) | — |
| 5 | Prueba automatizada de la selección de régimen con la base real | RF-09 verificado | — |
| 6 | Centro de control a pantalla completa: el mapa del Perú es el protagonista, sin barra lateral fija; el menú se abre como cajón y los paneles Resumen/Análisis se pliegan a los costados (hecho en `/panel` el 08-12-2026). Falta llevar el mismo criterio a las listas de obras y cartera, y probarlo con 5 personas | En escritorio el mapa ocupa todo el ancho; 5 personas encuentran el menú y abren/cierran los paneles sin ayuda | — |

## Siguiente (1–3 meses)

| # | Acción | Resultado verificable |
|---|---|---|
| 6 | 🔒 Revisión jurídica de ≥ 50 respuestas del asistente por un especialista | Tasa de respuestas correctas según experto, con acuerdo entre revisores |
| 7 | Verificación semántica de citas (modelo de inferencia textual en vez del solapamiento léxico) | Tasa de respuestas sin fundamento medida con el verificador semántico |
| 8 | Servir el LLM con un motor de inferencia optimizado (p. ej. vLLM o llama.cpp con cuantización GGUF) | Latencia CRAG p50 < 15 s (hoy ≈ 26–32 s con bitsandbytes) en la misma GPU |
| 9 | 🔒 Piloto con 2–3 entidades u OCI y prueba de usabilidad (SUS y tareas) | SUS ≥ 70; tiempo para priorizar 10 obras |
| 10 | Refactorizar las 5 funciones con complejidad E/F | Complejidad ciclomática ≤ C |

## Después (3–12 meses)

| # | Acción | Resultado verificable |
|---|---|---|
| 11 | Evaluación de impacto: obras alertadas vs. no alertadas tras la supervisión | Diferencia en paralizaciones o ampliaciones con diseño cuasi-experimental preregistrado |
| 12 | Imágenes satelitales abiertas para verificar avance físico de obras georreferenciadas grandes | Precisión frente a inspecciones de campo |
| 13 | Sistema de gestión de IA y de seguridad alineado con ISO/IEC 42001 y 27001 | Políticas, roles y auditoría interna; certificación solo con auditor acreditado |
| 14 | 🔒 Despliegue gestionado con GPU para el asistente o servicio institucional | Disponibilidad medida (SLO) y costo real por consulta |
