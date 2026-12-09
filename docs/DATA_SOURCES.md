# Fuentes de datos

**Fecha:** 08-12-2026. Todas las fuentes son **oficiales y abiertas**; no hay datos sintéticos ni simulados en el producto.
Cada archivo descargado queda en `data/raw/manifest.jsonl` con fuente, URL, ruta, bytes, SHA-256, `Last-Modified` declarado
por el servidor y fecha de descarga (`sato/ingest/download.py`). Catálogo de URLs: `sato/ingest/sources.py`.

## 1. Datos de obras (modelo de alerta y cartera)

Resumen del manifiesto vigente (descarga del 25-09-2026, hora de Lima):

| Fuente (manifiesto) | Institución | Archivos | Tamaño | Descubrimiento de URLs | Licencia / acceso |
|---|---|---|---|---|---|
| `OECE` | OECE — cuaderno de obra digital (asientos, cuadernos), valorizaciones, penalidades | 44 | 2 979 MB | API pública de Confluence de la wiki de datos abiertos de OECE (enlazada desde datosabiertos.gob.pe) | Datos abiertos |
| `OECE-CONOSCE` | OECE — contratos CONOSCE 2018–2026 | 10 | 84 MB | Plantilla de URL por año | Datos abiertos |
| `MEF` | MEF — Invierte.pe (inversiones, cierre, desactivadas, estado situacional, Formato 12-B, ET, procesos) y diccionarios | 15 | 2 334 MB | `fs.datosabiertos.mef.gob.pe/datastorefiles` | Datos abiertos |
| `MEF-SIAF` | MEF — gasto devengado mensual por año | 7 | 4 398 MB | Zip anual (`AAAA-Gasto[-Mensual].zip`) | Datos abiertos |
| `INFOBRAS` | Contraloría — cartera de obras | 1 | 57 MB | Página DataSets de INFOBRAS | Datos abiertos |
| `CONTRALORIA` | Contraloría — reportes de obras paralizadas | 57 | 75 MB | Colección en gob.pe | Datos abiertos |

**Cortes:** cuaderno de obra digital hasta 31-08-2026; INFOBRAS con registros hasta 31-03-2026; paralizadas a 30-06-2026.

## 2. Normativa (asistente RAG/CRAG)

Textos consolidados publicados en gob.pe. La versión y la huella se registran en `data/rag/normativa_calidad.json` y
`sato/rag/corpus.py`. Huellas verificadas el 08-12-2026 contra los archivos locales:

| Id | Norma | Versión consolidada | Artículos / fragmentos | SHA-256 |
|---|---|---|---|---|
| LGCP | Ley 32069, Ley General de Contrataciones Públicas | hasta 19-07-2026 | 100 / 187 | `f14ffa37…d133f7` |
| RLGCP | Reglamento de la Ley 32069 (D.S. 009-2025-EF y modificatorias) | hasta 09-01-2026 | 389 / 711 | `0ebe95b3…d99830` |
| RLCE | Reglamento de la Ley 30225 (D.S. 344-2018-EF y modificatorias) | hasta 25-04-2023 | 270 / 639 | `9b6aa01c…5216d8` |

URLs completas en `sato/rag/corpus.py` (`NORMAS`). Se aplica el régimen correcto a cada obra: si el cuaderno tiene el asiento
de apertura del régimen nuevo se usa la Ley 32069 y su reglamento; si no, el RLCE.

**Calidad del corpus:** 0 artículos faltantes en las tres normas (secuencia 1…N completa), 0 fragmentos sin epígrafe,
0 encabezados o pies de página filtrados al texto (se eliminan las líneas repetidas ≥ 20 veces y «Página N de M»).

**Pendiente de actualización:** el RLGCP consolidado usado es del 09-01-2026; si gob.pe publicó una versión posterior debe
descargarse y reconstruirse el corpus (`python -m sato.pipeline normativa`). Esa descarga requiere la autorización del
responsable del proyecto.

## 3. Parámetros económicos (análisis financiero)

| Dato | Valor | Fuente |
|---|---|---|
| UIT 2026 | S/ 5 500 | D.S. 301-2025-EF (El Peruano / SUNAT) |
| Tope de contratación menor | 8 UIT = S/ 44 000 | Ley 32069, art. 34.1 (texto consolidado) |
| Tipo de cambio | S/ 3,478 por US$; S/ 3,924 por € (04-12-2026) | BCRP, series diarias |

## 4. Lo que no se usa y por qué

* **Imágenes de obra:** ninguna fuente oficial abierta usada publica fotografías fechadas; no se integró visión
  computacional (ver `docs/RESEARCH_STATE_OF_ART.md` §4).
* **Fuentes no oficiales** (prensa, redes): excluidas de los modelos y del asistente.
