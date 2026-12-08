# Fichas de modelo

Formato basado en *Model Cards for Model Reporting* (Mitchell et al., 2019). Las cifras provienen de los artefactos indicados;
la versión legible por máquina está en `artifacts/release/modelo_card.json` y `artifacts/cartera/cartera_card.json`.

---

## 1. Alerta de atraso formal a 60 días (cuaderno de obra digital)

| Campo | Valor |
|---|---|
| Versión | `atraso-H60-B_full-2026-08-31` (SHA-256 del artefacto `f6e5688c…ca3e48`) |
| Algoritmo | LightGBM (`num_leaves` 15, `min_child_samples` 20, 124 árboles), explicaciones TreeSHAP |
| Variables | 112 (conjunto B: estructuradas del cuaderno, SIAF, Invierte.pe + texto de los asientos: léxico, LSA, Sentence-BERT) |
| Evento | Primer asiento que registra la valorización acumulada < 80 % de la programada (RLCE art. 203 / RLGCP art. 207) en los próximos 60 días |
| Unidad | Obra-mes, solo con información disponible a la fecha de corte |
| Entrenamiento | Cortes 30-06-2024 a 31-05-2025 (15 529 filas, 1 031 positivas); validación 31-08 a 31-10-2025; modelo final hasta 30-06-2026 (46 066 filas, 11 076 obras) |
| Prueba ciega nacional | Cortes 31-12-2025 a 30-06-2026: 16 756 filas, 842 positivas (prevalencia 5,0 %) |

**Desempeño en la prueba ciega nacional**

| Métrica | Valor |
|---|---|
| ROC-AUC | 0,774 |
| PR-AUC | 0,158 (frente a 0,050 de un clasificador aleatorio) |
| Brier | 0,045 |
| Precisión en el 10 % de mayor riesgo | 17,9 % (3,6× la prevalencia); *recall* 35,6 % |
| Obras con atraso alertadas antes del hecho | 414 de 534 (77,5 %), anticipación mediana 48,5 días |
| Nivel alto en operación (*backtest* nacional) | 10,2 % de las obras marcadas; 17,6 % registró el atraso; *recall* 32,1 % |

**Uso previsto:** ordenar la supervisión y el control de obras con cuaderno digital. **Usos no previstos:** sancionar,
calificar a contratistas o funcionarios, decidir pagos o resoluciones de contrato; usar la probabilidad como prueba.
**Limitaciones:** señal moderada (8 de cada 10 alertas de nivel alto no registran el evento en 60 días); cubre solo contratos con
cuaderno digital (desde junio de 2024); deriva detectada en 8 variables (PSI > 0,25) en el corte vigente.
**Consideraciones éticas:** el modelo no usa nombres de personas; los factores se expresan como hechos verificables con enlace a
la fuente; la revisión humana queda registrada.

---

## 2. Riesgo de la cartera nacional INFOBRAS

| Campo | Valor |
|---|---|
| Modelos | `inicio` (al iniciar la obra) y `seguimiento` (mensual con SIAF), LightGBM; reentrenamiento anual sin información posterior |
| Evento | Terminar después de la fecha programada + 30 % del plazo original (con evidencia explícita para obras sin fin real) |
| Datos | INFOBRAS (registros hasta 31-03-2026), Invierte.pe, SIAF |
| Prueba ciega `inicio` | Obras iniciadas 01-01-2022 a 30-06-2024: 26 025 (prevalencia 52,4 %) |
| Prueba ciega `seguimiento` | Cortes desde 31-01-2024: 25 063 (prevalencia 64,9 %) |

| Modelo (prueba nacional) | ROC-AUC | PR-AUC | Brier |
|---|---|---|---|
| Regla de referencia | 0,658 | 0,690 | 0,230 |
| Regresión logística | 0,718 | 0,742 | 0,215 |
| Random forest | 0,741 | 0,767 | 0,207 |
| **LightGBM `inicio` (publicado)** | 0,733 | 0,759 | 0,209 |
| XGBoost | 0,701 | 0,729 | 0,242 |
| LightGBM solo ex-ante, cortes de seguimiento | 0,723 | 0,831 | 0,198 |
| **LightGBM `seguimiento` (publicado)** | 0,753 | 0,855 | 0,191 |

Tasa de retraso observada por nivel (`inicio`, prueba): alto 78,3 %, medio 54,4 %, bajo 32,7 %.

**Limitaciones:** INFOBRAS publica solo la situación actual; sus datos abiertos llegan a marzo de 2026; el random forest obtuvo
un ROC-AUC algo mayor que LightGBM en la prueba (0,741 frente a 0,733). El sistema publica LightGBM, que tiene TreeSHAP exacto
y se usa en ambos modelos; esa elección **no está documentada como decisión** en `docs/DECISIONS.md` y debe registrarse o
revisarse en el reentrenamiento.

---

## 3. Asistente normativo (RAG/CRAG)

| Campo | Valor |
|---|---|
| Modelo de lenguaje | `Qwen/Qwen3-4B-Instruct-2507` (Apache-2.0 según la etiqueta de su repositorio en Hugging Face; verificar el archivo LICENSE antes de un uso comercial), cuantizado a 4 bits NF4 con doble cuantización, cómputo bf16, decodificación determinista |
| Embeddings | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` (subventanas de 80 palabras, máximo por fragmento) |
| Recuperación | BM25 con lematización Snowball en español + denso, fusión RRF (k = 60), filtrada por régimen |
| Roles del LLM | Enrutador de alcance, evaluador de relevancia (P(Sí) por *logits*), reformulador, refinador por tiras, generador con citas |
| Corpus | Ley 32069 (19-07-2026), su reglamento (09-01-2026) y el RLCE (25-04-2023): 1 537 fragmentos de 759 artículos |
| Sin entrenamiento propio | No se ajustó ningún peso; solo umbrales en la partición de desarrollo |

**Desempeño:** ver `docs/AI_EVALUATION.md` (recuperación con 659 consultas; RAG frente a CRAG en prueba ciega).

**Uso previsto:** localizar y resumir lo que dice la normativa oficial de contrataciones sobre una situación de obra, con citas
verificables. **Usos no previstos:** asesoría legal, opiniones sobre responsabilidades, interpretación de casos litigiosos,
cualquier tema fuera de contratación y obra pública. **Limitaciones:** la corrección se midió de forma automática (artículo
citado), no por especialistas; el corpus puede quedar desactualizado frente a nuevas modificaciones; latencia de decenas de
segundos en una GPU de consumo.


## Reevaluación temporal de la cartera al inicio

El 8 de diciembre de 2026 se reevaluó LightGBM sobre el último corte efectivo de INFOBRAS (31 de marzo de 2026).
La metodología v2 fecha las etiquetas según la evidencia y limita a los resultados previos al inicio tanto el perfil
de cada actor como la tasa nacional de referencia. El resultado corresponde al componente **al inicio**, con
partición retrospectiva. El modelo de seguimiento con SIAF y el modelo de alerta del cuaderno requieren sus
propias validaciones antes de publicar resultados nuevos.

| Prueba nacional de cartera, 2022–junio de 2024 | Resultado |
|---|---:|
| Obras evaluadas con etiqueta | 25 949 |
| Prevalencia de retraso significativo | 52,3 % |
| ROC-AUC e IC 95 % por entidad | 0,705 [0,677–0,724] |
| Precisión promedio e IC 95 % por entidad | 0,730 [0,685–0,765] |
| Brier | 0,231 |
| Precisión y recall al umbral fijado en validación | 63,3 % y 74,3 % |

El Brier de referencia para una predicción constante igual a la prevalencia del conjunto retrospectivo es 0,249.
El archivo [de la reevaluación](../artifacts/exante/validacion_temporal_v2_2026-12-08.json) conserva parámetros, huella del
dataset, matrices de confusión y los intervalos. La comparación con la tarjeta anterior requiere un conjunto y una
política de etiquetas comunes. La versión pública conserva la publicación histórica y distingue las estimaciones
pendientes de reevaluación de cartera.
