# Auditoría final (versión 2) — SATO

**Fecha:** 08-12-2026 · **Rama:** `v2` de `OwerLopez/sato_peru_2026` · **Despliegue:** <https://sato-peru.vercel.app>

Se usa la misma rúbrica interna de 13 dimensiones y los mismos pesos de la línea base (`docs/AUDIT_INITIAL.md`, 72,1/100), para
que la comparación sea directa. **No es una certificación ni una evaluación externa.** Cada nota se apoya en una evidencia
ejecutada o en un archivo del repositorio; lo que no se pudo comprobar se dice.

## 1. Calificación

| # | Dimensión | Peso | Línea base | v2 | Evidencia principal del cambio |
|---|---|---|---|---|---|
| 1 | Arquitectura y diseño | 10 % | 82 | 87 | API serverless + Neon (tablas calientes) + lakehouse Parquet en GitHub Releases leído con DuckDB por rangos HTTP; proveedor del asistente intercambiable (local o Gemini) con la misma política |
| 2 | Calidad y mantenibilidad del código | 8 % | 76 | 79 | Lógica RAG común (`comun.py`, `texto.py`) compartida por el CRAG local y el de la nube; ruff y oxlint sin hallazgos |
| 3 | Madurez funcional | 10 % | 75 | 86 | Todas las páginas y más de 20 endpoints verificados en producción; asistente en cada página (Quipu) |
| 4 | Inteligencia artificial e innovación | 12 % | 62 | 85 | CRAG con enrutador de alcance, juez de relevancia, reescritura, verificación de citas y abstención; en la nube acierta el 90 % (IC 81,5–94,8) con 0 % de respuestas sin fundamento (`docs/AI_EVALUATION.md` §4) |
| 5 | Ingeniería y gobernanza de datos | 8 % | 84 | 84 | Lakehouse con manifiesto (filas, rangos de clave y SHA-256 por archivo); paridad verificada con PostgreSQL. **Los datos siguen con corte 31-08-2026 y la deriva no se ha corregido** |
| 6 | Seguridad y privacidad | 10 % | 80 | 83 | Datos personales fuera de la nube; cuota diaria por IP y caché del asistente; IP del cliente desde la cabecera del proveedor; clave nunca registrada ni devuelta |
| 7 | Pruebas y aseguramiento de calidad | 8 % | 72 | 80 | 190 pruebas aprobadas (5 omitidas), 11 nuevas para el asistente de la nube; 18 pruebas de la web |
| 8 | Rendimiento y escalabilidad | 6 % | 78 | 78 | Endpoints en 0,3–4,6 s en producción; primera consulta del asistente tras inactividad ≈ 22 s y repetida desde caché ≈ 2 s |
| 9 | UX/UI y accesibilidad | 6 % | 78 | 85 | Navegación con lo esencial arriba y el análisis plegable; Quipu con contexto de la obra; **sin prueba con usuarios** |
| 10 | DevOps, MLOps e infraestructura | 6 % | 68 | 84 | Despliegue continuo desde `v2` en Vercel, Dependabot, SBOM, gitleaks, acciones fijadas por SHA |
| 11 | Potencial científico | 6 % | 72 | 76 | Comparación RAG/CRAG con IC de Wilson y McNemar; H2 no significativa (p = 0,5), reportado tal cual |
| 12 | Viabilidad económica y comercial | 6 % | 20 | 60 | Modelo de negocio y análisis financiero; operación a costo cero. **Sin clientes ni cartas de intención; el plan Hobby de Vercel no admite uso comercial** |
| 13 | Documentación y reproducibilidad | 4 % | 85 | 88 | Arquitectura de IA, evaluación, despliegue paso a paso, fichas de modelo, trazabilidad con estándares |
| | **Total ponderado** | **100 %** | **72,1** | **81,7** | |

## 2. Qué falta para 90

Ordenado por puntos recuperables. Ninguno se resuelve solo con código.

| Brecha | Dimensiones | Puntos posibles | Qué hace falta |
|---|---|---|---|
| Actualizar datos (sep–dic 2026) y reentrenar | Datos, IA, Madurez | ≈ 2,5 | Descargar los cortes nuevos de OECE, MEF e INFOBRAS (≈ 15 GB), recalcular el panel, reentrenar y validar en la partición temporal; la alerta de deriva (PSI > 0,25 en 8 variables) está activa |
| Validación con usuarios | UX, Científico, Económica | ≈ 2,5 | Sesiones con un OCI o un equipo de supervisión; requiere personas e institución |
| Cliente piloto o carta de intención | Económica | ≈ 1,5 | Contacto institucional; para cobrar, plan Pro de Vercel o despliegue Docker propio |
| Latencia en frío | Rendimiento | ≈ 0,5 | Precalentar la función o mover el corpus a un formato que cargue más rápido |
| Cobertura de pruebas (48 %) | Pruebas | ≈ 0,5 | Pruebas de `serving/release.py` y `exante/serving.py` |

## 3. Estado por funcionalidad

| Funcionalidad | Implementado | Probado | Desplegado | Validado con usuarios |
|---|---|---|---|---|
| Alerta a 60 días y cartera INFOBRAS | Sí | Sí | Vercel | No |
| Explicaciones y evidencia oficial | Sí | Sí | Vercel (evidencia desde el lakehouse) | No |
| Informe PDF | Sí | Sí | Vercel | No |
| Asistente normativo (CRAG) | Sí | Sí (11 + evaluación) | Vercel con Gemini; local con Qwen3-4B | No |
| Quipu (asistente flotante) | Sí | Manual en producción | Vercel | No |
| Monitoreo de deriva | Sí | Sí | Vercel (solo lectura) | — |
| Actualización mensual automática | Sí (local) | Sí | **No en la nube**: el pipeline y la GPU siguen en el equipo local | — |
| Suscripción por correo | Sí | Sí | No (sin SMTP; los datos personales no salen a la nube) | No |
