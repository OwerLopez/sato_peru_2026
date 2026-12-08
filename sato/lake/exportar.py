"""Exporta las tablas voluminosas de PostgreSQL a Parquet ordenado para el lakehouse.

    python -m sato.lake.exportar <carpeta_salida>

Cada tabla se ordena por la clave con que la consulta la API (obra, prediccion, CUI o codigo INFOBRAS) y se escribe con
grupos de filas pequenos y estadisticas por columna: DuckDB lee solo los grupos cuyo rango de clave contiene el valor
buscado. Los asientos se dividen en varios archivos (< 1,6 GB; GitHub admite hasta 2 GiB por archivo de un Release)
en limites de obra, y `manifest.json` registra el rango de claves, filas, bytes y SHA-256 de cada archivo.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import sys
import time
from pathlib import Path

import psycopg
import pyarrow as pa
import pyarrow.parquet as pq

log = logging.getLogger(__name__)

MAX_BYTES = 1_600_000_000
LOTE = 50_000
GRUPO_FILAS = 8_192

TABLAS = {
    "asiento": dict(
        sql="""select cuaderno_id::text cuaderno_id, id, nro_asiento, fecha, fecha_hora, rol, tipo, tipo_std, titulo,
                      descripcion, archivo_fuente
               from sato.asiento order by cuaderno_id, fecha desc, nro_asiento desc""",
        clave="cuaderno_id", dividir=True),
    "evidencia": dict(
        sql="""select ev.prediccion_id, ev.id, ev.feature, ev.fuente, ev.fecha, ev.referencia, ev.extracto, ev.asiento_id,
                      a.nro_asiento, a.tipo, a.rol, a.titulo, a.archivo_fuente
               from sato.evidencia ev left join sato.asiento a on a.id = ev.asiento_id
               order by ev.prediccion_id, ev.feature, ev.fecha desc""",
        clave="prediccion_id", dividir=False),
    "siaf_mensual": dict(sql="select cui, anio, mes, devengado::double precision devengado from sato.siaf_mensual order by cui, anio, mes",
                         clave="cui", dividir=False),
    "infobras_obra": dict(sql="select * from sato.infobras_obra order by codigo_infobras", clave="codigo_infobras", dividir=False),
}


# tipos de PostgreSQL (OID) -> Arrow: el esquema se fija desde la consulta, no se infiere de un lote (un lote con una
# columna enteramente nula produciria un tipo distinto al de los lotes siguientes)
TIPOS = {16: pa.bool_(), 20: pa.int64(), 21: pa.int16(), 23: pa.int32(), 25: pa.string(), 1043: pa.string(), 701: pa.float64(),
         700: pa.float32(), 1700: pa.float64(), 1082: pa.date32(), 1114: pa.timestamp("us"), 1184: pa.timestamp("us", tz="UTC")}


def _sha256(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for b in iter(lambda: f.read(1 << 22), b""):
            h.update(b)
    return h.hexdigest()


def _tabla(cur, nombre: str, cfg: dict, salida: Path) -> list[dict]:
    t0 = time.time()
    cur.execute(cfg["sql"])
    cols = [d.name for d in cur.description]
    esquema = pa.schema([(d.name, TIPOS.get(d.type_code, pa.string())) for d in cur.description])
    archivos, writer, ruta, parte, filas, desde, hasta, pendiente = [], None, None, 0, 0, None, None, []

    def cerrar():
        nonlocal writer
        if writer is None:
            return
        writer.close()
        archivos.append(dict(tabla=nombre, archivo=ruta.name, clave=cfg["clave"], desde=desde, hasta=hasta, filas=filas,
                             bytes=ruta.stat().st_size, sha256=_sha256(ruta)))
        log.info("%s: %s filas=%s %.0f MB", nombre, ruta.name, filas, ruta.stat().st_size / 1e6)
        writer = None

    def escribir(batch_rows):
        nonlocal writer, ruta, parte, filas, desde, hasta
        tabla = pa.Table.from_pylist([dict(zip(cols, r, strict=True)) for r in batch_rows], schema=esquema)
        if writer is None:
            parte += 1
            ruta = salida / (f"{nombre}_{parte:02d}.parquet" if cfg["dividir"] else f"{nombre}.parquet")
            writer = pq.ParquetWriter(ruta, esquema, compression="zstd", compression_level=9, write_statistics=True)
            filas, desde = 0, batch_rows[0][cols.index(cfg["clave"])]
        writer.write_table(tabla, row_group_size=GRUPO_FILAS)
        filas += len(batch_rows)
        hasta = batch_rows[-1][cols.index(cfg["clave"])]

    k = cols.index(cfg["clave"])
    while True:
        lote = cur.fetchmany(LOTE)
        if not lote:
            break
        lote = pendiente + lote
        # se corta en un limite de clave para que una obra no quede repartida entre dos archivos
        ult = lote[-1][k]
        corte = len(lote)
        while corte > 0 and lote[corte - 1][k] == ult:
            corte -= 1
        listo, pendiente = (lote[:corte], lote[corte:]) if corte else ([], lote)
        if listo:
            escribir(listo)
            if cfg["dividir"] and writer is not None and ruta.stat().st_size > MAX_BYTES:
                cerrar()
    if pendiente:
        escribir(pendiente)
    cerrar()
    log.info("%s listo en %.0f s", nombre, time.time() - t0)
    return archivos


def exportar(salida: Path, tablas: list[str] | None = None) -> Path:
    salida.mkdir(parents=True, exist_ok=True)
    url = os.environ["DATABASE_URL"].replace("postgresql+psycopg://", "postgresql://")
    man_path = salida / "manifest.json"
    man = json.loads(man_path.read_text(encoding="utf-8")) if man_path.exists() else {"archivos": []}
    with psycopg.connect(url) as con:
        for nombre in tablas or list(TABLAS):
            with con.cursor(name=f"exp_{nombre}") as cur:  # cursor del servidor: no carga la tabla en memoria
                cur.itersize = LOTE
                archivos = _tabla(cur, nombre, TABLAS[nombre], salida)
            man["archivos"] = [a for a in man["archivos"] if a["tabla"] != nombre] + archivos
        man["conteos"] = {n: sum(a["filas"] for a in man["archivos"] if a["tabla"] == n) for n in TABLAS}
        with con.cursor() as cur:
            cur.execute("select max(fecha_corte) from sato.corte_datos")
            man["corte_datos"] = str(cur.fetchone()[0])
            cur.execute("select count(distinct cui) from sato.siaf_mensual")
            man["inversiones_con_siaf"] = cur.fetchone()[0]
    man["generado"] = time.strftime("%Y-%m-%dT%H:%M:%S%z")
    man_path.write_text(json.dumps(man, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    return man_path


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    exportar(Path(sys.argv[1]), sys.argv[2:] or None)
