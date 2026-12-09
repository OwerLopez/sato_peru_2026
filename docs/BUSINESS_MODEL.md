# Modelo de negocio

**Estado:** propuesta fundamentada, **sin validación comercial**. No hay clientes, ventas, cartas de intención ni encuestas.
Todo precio de venta es una hipótesis por validar; las cifras de mercado provienen de los datos oficiales cargados en SATO
(corte 31-08-2026) y de normas verificadas. Fecha: 08-12-2026.

## 1. Problema por el que alguien pagaría

| Quién | Dolor verificable | Evidencia |
|---|---|---|
| Entidad contratante (municipalidad, gobierno regional, ministerio) | Se entera del atraso cuando la valorización ya cayó bajo el 80 % y la norma obliga a un calendario acelerado (RLGCP art. 207; RLCE art. 203). Revisar a mano cientos de asientos por obra no escala. | 6 237 obras con cuaderno digital en ejecución al 31-08-2026; mediana de 115 asientos por obra, percentil 99 de 1 005 (base SATO) |
| Órgano de Control Institucional y Contraloría | Debe priorizar qué obras visitar con recursos limitados; el control preventivo se aplica a obras ya paralizadas | 2 262 obras paralizadas al 30-06-2026 (reporte de Contraloría cargado en SATO) |
| Supervisor de obra | Debe sustentar cada anotación con el artículo aplicable según el régimen del contrato (Ley 30225 o Ley 32069) | Conviven dos regímenes: 8 581 cuadernos ya usan el "cuaderno de incidencias" de la Ley 32069 |
| Ciudadanía y prensa | Los datos son abiertos pero están en portales distintos sin identificadores comunes | Enlace cuaderno→CUI construido por SATO con 99,1 % de precisión |

## 2. Propuesta de valor

1. **Lista priorizada** de obras por probabilidad de atraso formal a 60 días, con confiabilidad observada por nivel
   (nivel alto: 17,6 % registra el evento, 3,1 veces el promedio).
2. **Explicación verificable**: cada factor enlaza al asiento, mes del SIAF o registro del MEF que lo sustenta.
3. **Asistente normativo local (CRAG)**: responde qué exige la norma para la situación concreta de la obra, citando el
   artículo del régimen que corresponde y los asientos; se abstiene si no hay evidencia. Corre en un equipo propio, sin costo
   por consulta y sin enviar datos a terceros.
4. **Costo bajo**: un servidor y una GPU de consumo; sin licencias de software (todo el stack es de código abierto).

## 3. Segmentos y tamaño de mercado

Cifras de la base cargada en SATO (fuentes oficiales OECE, MEF, Contraloría):

| Concepto | Valor | Uso |
|---|---:|---|
| Entidades con obras en INFOBRAS (cualquier modalidad) | 2 464 | TAM en número de entidades |
| Entidades con obras en ejecución en INFOBRAS | 2 196 | |
| Entidades que alguna vez registraron un cuaderno de obra digital | 1 822 | |
| Entidades con obras con cuaderno digital en ejecución al 31-08-2026 | **1 417** | **SAM**: donde hoy funcionan la alerta y el asistente sobre asientos |
| — gobiernos locales | 1 210 | |
| — gobiernos regionales | 88 | |
| — gobierno nacional | 100 | |
| Monto contratado de esas obras | S/ 28 728 millones | Escala del riesgo supervisado |
| Obras de nivel ALTO en el corte vigente | 190 (S/ 1 848 millones) | |

## 4. Modelo de ingresos (hipótesis)

Restricción de diseño: la **Ley 32069, art. 34.1** define como contratos menores los de monto igual o inferior a 8 UIT, que
no requieren procedimiento de selección (sí registro en el RNP y supervisión del OECE). Con la UIT 2026 de S/ 5 500
(D.S. 301-2025-EF), el tope es **S/ 44 000** por contrato. Todos los planes institucionales se diseñan por debajo de ese tope
para que una entidad pueda contratarlos en semanas, no en meses.

| Plan | Cliente | Incluye | Precio anual propuesto | Base del precio |
|---|---|---|---:|---|
| Público | Ciudadanía, prensa, academia | Panorama, fichas, validación (copia de solo lectura) | S/ 0 | Misión y visibilidad; ya publicado en GitHub Pages |
| Entidad local | Municipalidad provincial o distrital | Alertas y fichas de sus obras, asistente sobre sus cuadernos, informes PDF, resumen semanal | S/ 4 800 | 0,87 UIT; < 1 % del monto de una sola obra típica |
| Regional / sectorial | Gobierno regional, programa o ministerio | Todo lo anterior para su cartera, comparador territorial, usuarios ilimitados | S/ 18 000 | 3,3 UIT |
| Control | OCI o gerencia regional de control | Cartera de su ámbito, priorización para visitas, exportación de evidencias | S/ 36 000 | 6,5 UIT, bajo el tope de 8 UIT |
| API | Supervisoras, aseguradoras que emiten fianzas, analistas | Puntajes y explicaciones por obra vía API | S/ 1 500 / mes | Hipótesis; requiere convenio de uso de datos |

Ingresos complementarios: implementación y capacitación (por evento), integración con sistemas de la entidad, informes de
investigación aplicada con universidades.

**Lo que no se vende:** acusaciones, rankings de funcionarios o contratistas, ni "certificación" de obras. Las estimaciones
priorizan la supervisión; no determinan responsabilidades.

## 5. Canales

1. Piloto gratuito y acotado con una entidad de Arequipa (región del equipo) para medir uso real.
2. Presentación a la gerencia regional de control y a OCI de municipalidades provinciales.
3. Registro en el RNP para poder cotizar contratos menores.
4. Concursos e incubadoras (ver `docs/HACKATHON_PITCH.md` cuando exista) para financiar el piloto.

## 6. Ventaja y riesgos del modelo

| Ventaja | Por qué es difícil de copiar |
|---|---|
| Integración de cinco fuentes oficiales con enlace calibrado | Meses de trabajo de resolución de entidades, validado (99,1 %) |
| Etiqueta normativa reproducible (regla del 80 %) | Definida en la norma y anotada por el propio supervisor |
| Validación temporal ciega y confiabilidad por nivel publicada | Pocas herramientas publican su desempeño real |
| IA local sin costo por consulta | No depende de tarifas de proveedores de modelos |

| Riesgo | Tratamiento |
|---|---|
| Ciclo de venta pública lento y rotación de autoridades | Precio bajo el tope de contratos menores; plan público gratuito como vitrina |
| El Estado construye su propia herramienta | Posicionarse como proveedor de analítica y del asistente; código abierto según la licencia que elija el equipo |
| Cambios en la publicación de datos abiertos | Manifiesto con SHA-256, compuerta de integridad y avisos de deriva ya implementados |
| Percepción de "vigilancia" por parte de contratistas | Lenguaje no acusatorio, evidencia verificable, revisión humana obligatoria |

## 7. Validaciones pendientes (externas)

* Entrevistas con al menos 5 usuarios (supervisores, OCI, gerentes de infraestructura) sobre frecuencia de uso, decisión que
  mejora y disposición a pagar.
* Carta de interés de una entidad para un piloto.
* Revisión legal de la licencia de los datos reutilizados y de la publicación de nombres de entidades y contratistas.
