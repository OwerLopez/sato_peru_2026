# Arquitectura de IA de SATO

SATO usa tres capas de IA. Cada una tiene una tarea acotada y una evaluación propia.

| Capa | Tarea | Técnica | Dónde se ejecuta | Evaluación |
|---|---|---|---|---|
| 1. Alerta a 60 días | Probabilidad de que una obra registre el atraso formal (valorización < 80 % o calendario acelerado) en los próximos 60 días | LightGBM sobre 112 variables as-of del cuaderno de obra, SIAF, INFOBRAS y SEACE | Pipeline local (CPU); las predicciones se cargan en la base | `MODEL_CARDS.md`: ROC-AUC 0,774 y PR-AUC 0,158, con prevalencia del 5,0 % |
| 2. Riesgo de la cartera | Riesgo de no iniciar o de terminar con retraso significativo (INFOBRAS) | LightGBM (modelos `inicio` y `seguimiento`) | Pipeline local | `MODEL_CARDS.md` |
| 3. Asistente normativo | Responder preguntas sobre la ejecución y el control de obras con cita del artículo | RAG/CRAG sobre la normativa oficial y los asientos de la obra | Local con GPU (Qwen3-4B) o en la nube (Gemini) | `AI_EVALUATION.md` |

La explicabilidad de las capas 1 y 2 viene de TreeSHAP, traducido a lenguaje llano (`sato/serving/lenguaje.py`). Cada factor enlaza con el asiento, el registro SIAF o la ficha INFOBRAS que lo sustenta (tabla `evidencia`).

## Asistente: flujo CRAG

```mermaid
flowchart TD
    P[Pregunta + obra opcional] --> R[Recuperación: normativa del régimen de la obra + asientos de la obra]
    R --> J{Juez: ¿en alcance?}
    J -- no --> FA[Fuera de alcance: no se genera nada]
    J -- sí --> E{Relevancia máxima}
    E -- ≥ 0,7 CORRECTA --> F[Fuentes con relevancia ≥ 0,3]
    E -- < 0,7 AMBIGUA o INCORRECTA --> W[Reformular la consulta y volver a recuperar] --> F
    F -- vacío --> AB[Abstención]
    F --> G[Generación con fuentes numeradas y delimitadas como datos]
    G --> V{Verificación: citas existentes y presentes}
    V -- no --> AB
    V -- sí --> OK[Respuesta con citas enlazadas al documento oficial]
```

| Paso | Local (`sato/rag/crag.py`) | Nube (`sato/rag/nube.py`) |
|---|---|---|
| Recuperación | BM25 + MiniLM denso, fusión RRF | BM25 en Python puro (el mejor método por MRR) |
| Alcance y relevancia | P(«Sí») de los logits del modelo, un paso por candidato | Un llamado JSON con esquema que devuelve alcance, relevancias y consulta reformulada |
| Refinamiento | Tiras de ~70 palabras filtradas por relevancia | Recorte a 2 200 caracteres por fuente |
| Generación | Qwen3-4B-Instruct-2507 en NF4, *greedy* | Gemini 3.5 Flash-Lite con razonamiento mínimo |
| Verificación de citas | Compartida (`sato/rag/comun.py`) | Compartida |
| Costo por consulta | 0 (GPU propia) | Dentro de la capa gratuita, con caché y cuota por IP |

## Controles de seguridad (OWASP Top 10 for LLM Applications)

- **LLM01, inyección de instrucciones.** Los asientos los escriben contratistas y supervisores: son texto no confiable.
  - Se delimitan como datos y se neutralizan los delimitadores.
  - El enrutador de alcance rechaza las instrucciones directas.
  - Verificado: CRAG rechazó la inyección de la evaluación; RAG la obedeció.
- **LLM02 y LLM06, divulgación y exceso de agencia.** El asistente no tiene herramientas ni acceso de escritura, y solo lee datos públicos.
  - La interfaz avisa si la pregunta se envía a un proveedor externo (Gemini).
- **LLM09, desinformación.**
  - Una respuesta sin citas verificables se reemplaza por la abstención.
  - Cada cita enlaza al PDF oficial con su versión.
  - La interfaz indica que es orientación técnica y no una opinión legal.
- **LLM10, consumo ilimitado.**
  - nginx limita a 6 consultas por minuto por IP en Docker.
  - La API aplica una cuota diaria por IP con el proveedor Gemini.
  - Las respuestas se guardan en caché.
  - El texto de la pregunta se limita a 500 caracteres.

## Quipu, la interfaz conversacional

Quipu es la mascota del sistema: una supervisora de obra con casco y cuaderno de obra (`web/src/components/Mascota.tsx`). El nombre evoca el quipu andino, un sistema de registro, como el cuaderno de obra que SATO lee asiento por asiento.

- Flota en todas las pantallas y abre el asistente en un panel de conversación.
- En la ficha de una obra, la consulta incluye esa obra: su régimen legal, sus asientos y la estimación de riesgo con sus factores.
- Es accesible: botón con nombre, diálogo no modal, cierre con Escape, foco gestionado, `aria-live` en las respuestas y animaciones desactivadas con `prefers-reduced-motion`.

## Visión por computador

No se incorporó. Los asientos del cuaderno de obra digital son texto estructurado, y las fotos de avance no se publican como datos abiertos en un volumen utilizable. Sin datos oficiales, un módulo de visión sería una demostración, no una capacidad del sistema. Se retomará solo si aparece una fuente oficial de imágenes.
