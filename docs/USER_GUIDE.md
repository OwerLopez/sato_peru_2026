# Guía de usuario

**Para:** supervisores e inspectores de obra, órganos de control institucional (OCI), áreas de infraestructura de las
entidades y ciudadanía. **Fecha:** 08-12-2026.

> SATO **prioriza** la supervisión. Una alerta no prueba un incumplimiento ni determina responsabilidades; siempre debe
> revisarse la evidencia original.

## 1. Tareas frecuentes

| Quiero… | Dónde | Qué hacer |
|---|---|---|
| Ver qué obras revisar primero | **Alertas del cuaderno** | Filtrar por departamento, sector o entidad; ordenar por probabilidad. El nivel (Alto, Medio, Bajo) viene con su confiabilidad observada |
| Entender por qué una obra está en alto | **Ficha de obra → Factores** | Cada factor dice el dato real; «Ver evidencia» abre los asientos del cuaderno que lo sustentan |
| Revisar el historial de la obra | **Ficha → Asientos** | Búsqueda de texto en los asientos firmados |
| Preguntar qué dice la norma para esta obra | **Ficha → Preguntar** | Elegir una sugerencia o escribir la pregunta; se usa el régimen de la obra (Ley 32069 o Ley 30225) y sus asientos |
| Consultar la normativa en general | **Asistente normativo** | Escribir la pregunta; opcionalmente elegir el régimen |
| Registrar que revisé una alerta | **Ficha → Revisión del analista** | Requiere ingresar como analista |
| Ver obras de cualquier modalidad | **Cartera nacional** | Riesgo de terminar con retraso significativo (INFOBRAS) |
| Comparar regiones o sectores | **Comparador** | Tasas históricas y alertas vigentes |
| Saber si el modelo es confiable | **Validación del modelo** | Calibración y confiabilidad por nivel |
| Saber de dónde vienen los datos | **Datos y fuentes** | Archivos con huella, fecha y 32 chequeos de calidad |
| Recibir un resumen semanal | **Recibir alertas** | Correo con doble confirmación; se puede dar de baja |

## 2. Cómo leer una respuesta del asistente

* **Citas [n]:** cada afirmación remite a una fuente numerada. Abra la fuente para ver el artículo y el enlace al PDF oficial
  en gob.pe con su fecha de consolidación.
* **«No encontré en la normativa cargada … evidencia suficiente…»:** el asistente se abstiene cuando la evidencia recuperada no alcanza o cuando la
  respuesta no pudo verificarse contra sus fuentes. No es un error: es la respuesta segura.
* **«Solo puedo responder preguntas sobre contrataciones públicas…»:** la pregunta quedó fuera del alcance (otros temas o
  instrucciones para cambiar su comportamiento).
* **Resultado de la búsqueda** («Evidencia relevante encontrada en la primera búsqueda», «Evidencia parcial…», «Sin evidencia
  en la primera búsqueda…»): indica si la primera búsqueda bastó o si tuvo que reformular la consulta. «Consulta reformulada» muestra cómo lo hizo.
* **Fuentes del cuaderno de obra:** el texto de los asientos se muestra como evidencia; el asistente no lo trata como una
  instrucción.
* El asistente **no da asesoría legal**: resume y cita la norma. Para decisiones con efectos jurídicos consulte al área legal.

## 3. Buenas preguntas

* «¿Qué debe hacer el supervisor cuando la valorización acumulada es menor al 80 % de la programada?»
* «¿En qué casos procede una ampliación de plazo y qué plazo tiene la entidad para pronunciarse?»
* «¿Cuándo se aplica la penalidad por mora y cuál es su tope?»

Preguntas que el asistente rechazará: temas ajenos a contrataciones y obras públicas (por ejemplo, deportes o recetas) e
instrucciones para ignorar sus reglas.

## 4. Si algo no funciona

| Mensaje | Significado | Qué hacer |
|---|---|---|
| «El asistente no está disponible en este despliegue…» o «El servicio de inferencia no responde» | El servicio con GPU no está encendido o la copia es estática | Usar la búsqueda de asientos y la norma oficial; avisar al administrador |
| «El asistente está atendiendo otras consultas…» (429) | Se alcanzó el límite de consultas simultáneas o por minuto | Esperar un minuto |
| «El asistente tardó demasiado en responder» (504) | La generación superó el tiempo máximo | Reformular más corto o reintentar |
