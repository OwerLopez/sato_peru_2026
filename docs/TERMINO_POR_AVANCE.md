# Fecha de término de las obras en ejecución

## Qué cambia según la situación de la obra

| Situación (ficha de INFOBRAS) | Qué muestra SATO | Por qué |
|---|---|---|
| En ejecución, dentro del plazo vigente | Riesgo de terminar con retraso, avance físico y fecha probable de término | El atraso todavía se puede evitar: hay que priorizar |
| En ejecución con el plazo vigente vencido | **Atraso confirmado**: días de atraso hasta hoy, avance físico, cuándo terminaría y cuándo lo anticipó SATO | El retraso ya ocurrió; preguntar si ocurrirá no le sirve a nadie |
| Paralizada | Igual que la anterior, con el estado de paralización | |
| Finalizada, culminada, en liquidación o con 100 % de avance | Que INFOBRAS la reporta terminada; sale de las listas de obras en ejecución | No hay nada que anticipar |

La situación sale de `sato/api/situacion.py`. Usa, de la más reciente a la más antigua:
1. La ficha pública de INFOBRAS: estado, último % de avance y su mes, y fin vigente (reprogramado si hubo ampliaciones).
2. El dato abierto de INFOBRAS.
3. La cartera.

La ficha la copia cada mes `sato.services.galerias` junto con las fotos (migración 008, columna `infobras_galeria.ficha`). Si el fin vigente difiere del original en 7 días o menos, no se trata como una ampliación: es solo la forma de contar el plazo.

## Cuándo terminaría: modelo por avance físico

`sato/exante/termino_avance.py`, paso `cartera` del pipeline. El modelo se publica en `configuracion.termino_avance`.

**Datos.** El avance físico mensual sale del estado situacional del Seguimiento de Inversiones del MEF: un texto libre del que se extrae el porcentaje con una expresión regular, tolerante a tildes dañadas. El fin real, el inicio y el plazo salen de INFOBRAS, solo de obras terminadas con un único CUI. Cada par (obra terminada, mes con avance reportado antes de su fin) es una observación, con estos datos:
- el avance reportado;
- si el plazo original ya había vencido en ese mes;
- los días que realmente faltaban hasta terminar.

En total: 7 476 observaciones de 2 255 obras, de 2017 a 2025.

**Modelo.** Una tabla con la distribución empírica de *días restantes / plazo*, por banda de avance (0–25, 25–50, 50–75, 75–90, 90–97 y 97–100 %) y según el plazo esté vencido o no. La mediana da la fecha probable y los percentiles 10 y 90, el rango del 80 %. Si la obra siguió abierta después de su último reporte, solo se comparan las obras que también siguieron abiertas ese tiempo. Por eso el rango nunca empieza en el pasado.

La escala por plazo se eligió con una validación interna: con ajuste hasta 2020 y evaluación en 2021, β = 1 en *restante / plazo^β* dio el menor error.

**Validación.** Ajuste con observaciones hasta 2021, prueba con 983 observaciones de 2022 a 2024 que el ajuste no vio. Se reproduce con `python -m sato.exante.termino_avance --comparar`.

| Método | Error mediano | Cobertura del rango del 80 % | Ancho mediano del rango |
|---|---|---|---|
| **Tabla por avance (publicada)** | **112 días** | **84 %** | 785 días |
| Boosting por cuantiles (LightGBM, mismas variables) | 116 días | 80 % | 654 días |
| Tabla por decimo de riesgo, sin avance (método anterior) | 196 días | 86 % | 1 556 días |
| Ritmo lineal de avance | 169 días | — | — |

Por banda de avance, en la misma prueba:

| Avance | Tabla por avance | Boosting |
|---|---|---|
| 90–97 % | 80 días, cobertura 87 % | 94 días, 79 % |
| 97–100 % | 86 días, cobertura 95 % | 138 días, 76 % |

Se publica la tabla por tres razones:
- Tiene el menor error.
- Su cobertura está cerca del 80 % nominal.
- Se puede auditar celda por celda («las obras que reportaron 90–97 % con el plazo vencido tardaron…»).

El boosting no la mejora y es peor justo en el último tramo de la obra.

**Por qué no basta el ritmo promedio.** El ritmo lineal se equivoca en los dos extremos:
- Con poco avance exagera lo que falta: 2 782 días proyectados frente a 311 reales, en mediana, para 0–25 %.
- Con mucho avance lo subestima: 17 días proyectados frente a 124 reales para 97–100 %. Pruebas, levantamiento de observaciones y recepción suelen tomar meses.

**Sin avance reportado** se usa la tabla por decimo de riesgo (`sato/api/routes/impacto.py`). Si el plazo ya venció, esa tabla también se condiciona a las obras que siguieron abiertas con el mismo atraso. Esa estimación condicionada también se validó con 2023 y 2024: su cobertura es del 84 %, 84 % y 83 % cuando la obra ya lleva 0 %, 50 % y 100 % del plazo de atraso. La respuesta de `/cartera/{codigo}/termino` indica en `metodo` cuál se usó.

**Límites.** El avance lo reporta la entidad, no se mide en campo. Por eso el veredicto también compara las fotos entre meses: una foto repetida no demuestra avance. Las observaciones de 2023 en adelante son menos (los reportes del MEF con porcentaje escrito disminuyen); la tabla se reajusta en cada recarga.
