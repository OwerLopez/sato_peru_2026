"""Staging de la ejecucion presupuestal SIAF (MEF, Consulta Amigable).

Fuente: https://datosabiertos.mef.gob.pe/dataset/presupuesto-y-ejecucion-de-gasto
Cada anio se publica como un zip con un CSV de 7-10 GB a nivel de
anio-mes x ejecutora x meta x fuente x clasificador de gasto.

Se agrega a nivel PROYECTO (TIPO_ACT_PROY = 2, PRODUCTO_PROYECTO = CUI) x
anio x mes, conservando los montos de las fases del gasto. El resultado
es pequenio y cubre todo el pais, lo que permite construir la serie
financiera mensual de cualquier inversion.

Semantica (verificada empiricamente, ver docs/research/EVIDENCE_LOG.md E6):
  * MES_EJE 1..12: devengado / girado / comprometido son FLUJOS del mes.
  * MES_EJE 0: contiene PIA y PIM del anio. El PIM es el valor VIGENTE a la
    fecha de generacion del archivo (anio en curso) o el final del anio
    (anios cerrados); NO esta fechado. Por tanto el PIM del anio en curso no
    puede usarse como feature en T < fin de anio (leakage). El PIA si, porque
    se conoce desde el 1 de enero.
"""

from __future__ import annotations

import hashlib
import logging
import shutil
import tempfile
import zipfile
from pathlib import Path

import duckdb

from sato.config import RAW, STAGING

log = logging.getLogger(__name__)

AMOUNTS = [
    "MONTO_PIA",
    "MONTO_PIM",
    "MONTO_CERTIFICADO",
    "MONTO_COMPROMETIDO_ANUAL",
    "MONTO_COMPROMETIDO",
    "MONTO_DEVENGADO",
    "MONTO_GIRADO",
]


def stage_year(zip_path: Path, out_dir: Path = STAGING / "siaf", keep_csv: bool = False) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    out = out_dir / (zip_path.stem.split("-")[0] + ".parquet")
    sello = out.with_suffix(".sha256")
    with zip_path.open("rb") as archivo:
        huella = hashlib.file_digest(archivo, "sha256").hexdigest()
    if out.exists() and sello.exists() and sello.read_text(encoding="ascii").strip() == huella:
        log.info("ya existe %s para el archivo oficial sin cambios", out)
        return out
    with tempfile.TemporaryDirectory(prefix=".siaf-", dir=out_dir) as tmp:
        tmp_dir = Path(tmp)
        with zipfile.ZipFile(zip_path) as z:
            csv = [m for m in z.infolist() if not m.is_dir() and m.filename.lower().endswith(".csv")]
            if len(csv) != 1:
                raise ValueError(f"{zip_path.name}: se esperaba un CSV oficial")
            csv_path = tmp_dir / Path(csv[0].filename).name
            log.info("descomprimiendo %s", csv_path.name)
            with z.open(csv[0]) as origen, csv_path.open("wb") as destino:
                shutil.copyfileobj(origen, destino, length=8 * 1024 * 1024)
        nuevo = tmp_dir / out.name
        _agregar(csv_path, nuevo, zip_path.stem.split("-")[0])
        nuevo.replace(out)
        temporal = tmp_dir / sello.name
        temporal.write_text(huella + "\n", encoding="ascii")
        temporal.replace(sello)
        if keep_csv:
            csv_path.replace(zip_path.parent / csv_path.name)
    return out


def _agregar(csv_path: Path, out: Path, anio: str) -> None:
    sums = ",\n".join(f"sum(try_cast({a} as double)) as {a.lower()}" for a in AMOUNTS)
    sql = f"""
    copy (
      select try_cast(ANO_EJE as int) as anio,
             try_cast(MES_EJE as int) as mes,
             PRODUCTO_PROYECTO as cui,
             any_value(PRODUCTO_PROYECTO_NOMBRE) as nombre_proyecto,
             string_agg(distinct DEPARTAMENTO_META_NOMBRE, '|') as departamentos_meta,
             string_agg(distinct NIVEL_GOBIERNO, '|') as niveles,
             string_agg(distinct SEC_EJEC, '|') as sec_ejec,
             string_agg(distinct FUNCION_NOMBRE, '|') as funciones,
             {sums}
      from read_csv('{csv_path.as_posix()}', header=true, all_varchar=true, parallel=true)
      where TIPO_ACT_PROY = '2'
      group by all
    ) to '{out.as_posix()}' (format parquet, compression zstd)
    """
    with duckdb.connect() as con:
        con.sql("set preserve_insertion_order=false")
        con.sql(sql)
        n, cuis, validas = con.execute(
            """select count(*), count(distinct cui),
                      count(*) filter (where anio = ? and mes between 0 and 12)
               from read_parquet(?)""", [int(anio), out.as_posix()]).fetchone()
    if not n or validas != n:
        raise ValueError(f"SIAF {anio}: no hay datos o existen períodos inválidos")
    log.info("SIAF %s -> %s filas, %s CUI", anio, n, cuis)


def stage_all(raw_dir: Path = RAW / "mef" / "siaf") -> list[Path]:
    return [stage_year(z) for z in sorted(raw_dir.glob("*.zip"))]


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    stage_all()
