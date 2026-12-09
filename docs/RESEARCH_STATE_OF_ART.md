# Estado del arte

**Fecha:** 08-12-2026. Solo se citan trabajos cuyo registro se verificó (DOI en `docs/articulo/referencias_verificadas.json`,
o página de arXiv / editorial consultada el 08-12-2026). Donde una afirmación proviene de prensa y no de una publicación
revisada, se indica.

## 1. Predicción de atrasos en obras

| Línea | Trabajos | Qué aportan | Diferencia con SATO |
|---|---|---|---|
| Causas de atraso (encuestas, revisiones) | Assaf y Al-Hejji (2006, 10.1016/j.ijproman.2005.11.010); Sambasivan y Soon (2007, 10.1016/j.ijproman.2006.11.007); Durdyev y Hosseini (2019, 10.1108/ijmpb-09-2018-0178) | Listas de causas, sin predicción por obra | SATO mide el evento en registros oficiales y lo predice por obra y fecha |
| ML sobre atributos de proyecto | Gondia et al. (2020, 10.1061/(asce)co.1943-7862.0001736); Yaseen et al. (2020, 10.3390/su12041514); Egwim et al. (2021, 10.1016/j.mlwa.2021.100166); Sanni-Anibire et al. (2022, 10.1080/15623599.2020.1768326) | Clasificadores con decenas o cientos de proyectos, a menudo con validación aleatoria | SATO: 17 100 contratos, validación temporal ciega y política anti-fuga explícita (Kaufman et al., 2012, 10.1145/2382577.2382579) |
| Texto de documentos de obra | Son y Lee (2019, 10.3390/en12101956); Jamal et al. (2026, 10.1061/9780784486986.002); revisión de Yuan (2026, 10.3389/fbuil.2026.1815172) | Minería de texto sobre informes diarios o pliegos en casos de estudio | SATO usa 2,4 M asientos fechados y firmados; la ablación A vs B mide el aporte del texto (+0,032 ROC-AUC, IC 95 % [0,019; 0,045]) |
| Alerta temprana en contratación pública | Gallego, Rivero y Martínez (2021, 10.1016/j.ijforecast.2020.06.006); Fazekas y Kocsis (2020, 10.1017/s0007123417000461); Decarolis et al. (2021, 10.1093/jleo/ewaa004) | Indicadores de riesgo y modelos de alerta con datos de compras (Colombia, UE, Italia) | SATO apunta a la **ejecución** de obra, no a la licitación, y en Perú |
| Perú | Montoya Villanueva et al. (2026, 10.1080/15623599.2026.2664477) | Factores críticos para adoptar BIM, ML y gemelos digitales en infraestructura pública peruana | Marco de adopción; SATO es una implementación operativa con datos abiertos |

**Brecha que cubre SATO.** Entre las referencias revisadas (verificadas por DOI, `docs/research/EVIDENCE_LOG.md` §E10, y
`docs/articulo/referencias_verificadas.json`) no se encontró un sistema que, con datos abiertos peruanos, prediga un hito normativo de atraso con validación temporal ciega, explique cada
estimación con la evidencia documental y la publique para verificación.

## 2. Recuperación aumentada para textos normativos

| Trabajo | Idea | Relación con SATO |
|---|---|---|
| RAG — Lewis et al. (2020), NeurIPS, arXiv:2005.11401 | El generador condiciona sobre pasajes recuperados | Modo «RAG» de la evaluación (línea base) |
| Self-RAG — Asai et al. (2024), ICLR, [arXiv:2310.11511](https://arxiv.org/abs/2310.11511) | El modelo decide cuándo recuperar y critica relevancia y soporte con fichas de reflexión entrenadas | SATO no entrena: usa el LLM como evaluador por *logits* de «Sí/No» |
| CRAG — Yan, Gu, Zhu y Ling (2024), [arXiv:2401.15884](https://arxiv.org/abs/2401.15884) | Evaluador liviano de la recuperación; acciones Correcta / Ambigua / Incorrecta; descomponer-recomponer; búsqueda web si la recuperación es incorrecta | SATO implementa las tres acciones y el refinado por tiras; **sustituye la búsqueda web por reformulación sobre el corpus oficial** (no se admite evidencia no oficial) y agrega abstención y verificación de citas |
| Magesh et al. (2025), *J. Empirical Legal Studies* 22:216, 10.1111/jels.12413 ([arXiv:2405.20362](https://arxiv.org/abs/2405.20362)) | Herramientas comerciales de investigación jurídica con RAG alucinan en más del 17 % de consultas | Motiva medir citas correctas y respuestas sin fundamento, y abstenerse cuando no hay soporte |
| BM25 (Robertson y Zaragoza, 2009) y fusión RRF (Cormack, Clarke y Büttcher, 2009, SIGIR) | Recuperación léxica y fusión por rangos | En el corpus peruano BM25 supera al denso (MRR@10 0,622 frente a 0,441); el híbrido mejora recall@10 (0,882) — `artifacts/rag/evaluacion_recuperacion.json` |
| Sentence-BERT multilingüe (Reimers y Gurevych, 2019 y 2020; 10.18653/v1/d19-1410, 10.18653/v1/2020.emnlp-main.365) | Embeddings densos | Componente denso del índice |
| OWASP Top 10 for LLM Applications (2025) | Inyección de instrucciones, desinformación, etc. | Amenazas modeladas y medidas en el asistente |

**Hallazgo propio.** En normativa en español con vocabulario técnico estable, la recuperación léxica con lematización supera a
un embedding multilingüe genérico; el valor del componente denso está en ampliar candidatos, y la precisión final la aporta el
evaluador del LLM. Este resultado es coherente con la literatura sobre dominios especializados, pero aquí se **midió** con 659
consultas del propio corpus y no se asume.

## 3. Explicabilidad y calibración

TreeSHAP (Lundberg et al., 2020, 10.1038/s42256-019-0138-9) para explicaciones exactas en árboles; calibración y lectura
literal de probabilidades (Niculescu-Mizil y Caruana, 2005, 10.1145/1102351.1102430; Brier, 1950); crítica a explicar cajas
negras en decisiones de alto impacto (Rudin, 2019, 10.1038/s42256-019-0048-x), que justifica la revisión humana obligatoria y
mostrar la evidencia original junto al factor.

## 4. Visión computacional

Se evaluó su utilidad y **no se integró**: (a) ninguna fuente oficial abierta usada publica fotografías o imágenes de obra con
fecha y georreferencia; (b) las normas consolidadas tienen capa de texto, por lo que no se requiere OCR; (c) el único documento
escaneado (D.S. 009-2025-EF original, 196 páginas sin texto) está cubierto por la versión consolidada con texto. Una línea
futura con valor real es el análisis de imágenes satelitales de libre acceso (p. ej. Sentinel-2) para verificar avance
físico de obras grandes georreferenciadas; requiere descargas y validación con inspecciones, y queda en la hoja de ruta.
