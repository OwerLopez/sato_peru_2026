# Propuesta científica

**Fecha:** 08-12-2026. Dos contribuciones publicables con la evidencia que ya existe en el repositorio, más las brechas que
habría que cerrar para un envío a revistas de alto impacto. El artículo vigente sobre el modelo de alerta está en
`docs/articulo/` con la trazabilidad de cada cifra.

## Contribución 1 — Alerta temprana del atraso formal de obras con registros oficiales

**Pregunta.** ¿Puede predecirse, con datos abiertos y sin fuga temporal, el primer asiento de atraso formal (regla del 80 %,
RLCE art. 203 / RLGCP art. 207) de una obra pública peruana con 60 días de anticipación, y aporta el texto del cuaderno de obra
información más allá de los datos estructurados?

| Elemento | Estado |
|---|---|
| Datos | 17 100 contratos, 2,42 M asientos, SIAF, Invierte.pe, INFOBRAS (corte 31-08-2026) |
| Diseño | Panel obra-mes *as-of*, prueba temporal ciega, *rolling-origin*, ablación A (estructurado) vs B (+ texto) |
| Resultado | ROC-AUC 0,774 (B) vs 0,742 (A); diferencia IC 95 % [0,019; 0,045]; 77,5 % de las obras con atraso alertadas antes (mediana 48,5 días) |
| Validez | Política anti-fuga verificada por pruebas; calibración por decil; deriva monitoreada |
| Brecha para alto impacto | (a) validación externa en un corte posterior (B1/B2); (b) comparación con un método de supervivencia (p. ej. Cox o *gradient boosting* de supervivencia); (c) análisis de equidad por nivel de gobierno y región |

## Contribución 2 — CRAG con fuentes exclusivamente oficiales para normativa de contratación pública

**Preguntas.**
1. En normativa peruana en español, ¿qué recuperador (léxico, denso o híbrido) maximiza la recuperación del artículo correcto?
2. ¿Reduce un esquema CRAG sin búsqueda web —evaluador por *logits*, reformulación sobre el corpus oficial, refinado y
   verificación de citas— las respuestas sin fundamento frente a un RAG estándar, y a qué costo en abstenciones?
3. ¿Resiste el enrutador de alcance las inyecciones directas sin rechazar preguntas legítimas?

**Hipótesis.** H1: BM25 con lematización supera a un embedding multilingüe genérico (MRR@10). H2: CRAG reduce las respuestas
sin fundamento respecto de RAG (prueba de McNemar, α = 0,05). H3: el enrutador rechaza ≥ 95 % de preguntas fuera de alcance con
≤ 5 % de rechazos indebidos.

**Método.** Corpus: 3 normas consolidadas oficiales, 1 537 fragmentos por artículo con SHA-256. Conjunto de recuperación:
659 consultas formadas por el epígrafe oficial de cada artículo contra el cuerpo sin epígrafe (sin anotación manual, sin
sesgo del autor). Conjunto de respuestas: partición desarrollo (30 %) / prueba (70 %) con semilla fija; los umbrales se
ajustaron solo en desarrollo; 20 preguntas fuera de alcance de prueba escritas antes de evaluar, incluidas inyecciones.
Modelo: Qwen3-4B-Instruct-2507 en 4 bits, decodificación determinista (*greedy*). Métricas con IC bootstrap y McNemar exacto.

**Resultados disponibles.** H1 se confirma (`artifacts/rag/evaluacion_recuperacion.json`): BM25 MRR@10 0,622 frente a 0,441
del denso (IC de la diferencia híbrido − denso [0,131; 0,179]); el híbrido no difiere significativamente de BM25 en MRR
(IC [−0,054; 0,003]) pero obtiene el mejor recall@10 (0,882).

H2 no se confirma con significancia: CRAG dio 0/80 respuestas sin fundamento y RAG 2/80, pero con solo 2 pares discordantes McNemar exacto da p = 0,5. El costo fue una abstención indebida de 8,3 % (CRAG) frente a 10,0 % (RAG).

H3 se cumple en la estimación puntual. El enrutador rechazó 20/20 preguntas fuera de alcance (IC 95 % de Wilson [83,9; 100]), incluida la inyección directa que RAG obedeció, y rechazó indebidamente 1 de 60 preguntas legítimas (1,7 %). El límite inferior del intervalo no alcanza el 95 % con 20 casos: confirmar H3 requiere un conjunto mayor. Detalle en `docs/AI_EVALUATION.md`.

**Amenazas a la validez.**
* Consultas sintéticas a partir de epígrafes: miden la recuperación del artículo, no la calidad jurídica de la respuesta.
* «Artículo correcto citado» es una aproximación automática; falta el juicio de un especialista (B7).
* Un solo LLM y una sola GPU; los resultados pueden cambiar con modelos mayores.
* Conjunto fuera de alcance pequeño (20 en prueba) → IC amplios.

**Brecha para alto impacto.** Conjunto de preguntas reales de supervisores con respuestas validadas por abogados; comparación
con al menos otro LLM local y con Self-RAG; verificación semántica de citas; análisis de errores por tipo de pregunta.

## Revistas objetivo (a verificar su cuartil vigente al enviar)

| Contribución | Revistas |
|---|---|
| 1 | *Automation in Construction*; *Journal of Construction Engineering and Management* (ASCE); *Government Information Quarterly* |
| 2 | *Artificial Intelligence and Law*; *Government Information Quarterly*; talleres de NLP jurídico |

Diseño de investigación: ciencia del diseño (Hevner et al., 2004, 10.2307/25148625; Peffers et al., 2007,
10.2753/mis0742-1222240302).
