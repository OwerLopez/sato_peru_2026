"""Lectura de las tablas voluminosas desde el lakehouse (Parquet + DuckDB) con respaldo en PostgreSQL.

Las cuatro tablas de mayor volumen (asientos del cuaderno de obra, evidencia de las alertas, ejecucion SIAF mensual y
fichas INFOBRAS) se publican como Parquet ordenado en un Release de GitHub (`sato.lake.exportar`). Con `SATO_LAKE_URL`
definido (URL base del Release o una carpeta local) la API las consulta con DuckDB: cada consulta filtra por la clave de
orden, de modo que DuckDB lee el pie del archivo y solo los grupos de filas cuyo rango contiene esa clave (peticiones
HTTP por rango, sin descargar el archivo). Sin `SATO_LAKE_URL` todas las funciones consultan PostgreSQL como antes, de
modo que el despliegue local con Docker no cambia.
"""

from __future__ import annotations

import datetime as dt
import json
import logging
import os
import threading
import unicodedata
from functools import lru_cache
from typing import Any

from sato.api import db
from sato.api.settings import get_settings

log = logging.getLogger(__name__)

TIPOS_EVENTO = ("APERTURA", "INICIO_PLAZO", "VALORIZACION_MENOR_80", "CALENDARIO_ACELERADO", "SUSPENSION_PLAZO",
                "RESOLUCION_CONTRATO", "CULMINACION", "RECEPCION", "CIERRE")
COLS_ASIENTO = "id, nro_asiento, fecha, fecha_hora, rol, tipo, tipo_std, titulo, descripcion, archivo_fuente"

_local = threading.local()
_lock = threading.Lock()


def activo() -> bool:
    return bool(get_settings().lake_url)


def _base() -> str:
    return get_settings().lake_url.rstrip("/")


def _remoto() -> bool:
    return _base().startswith(("http://", "https://"))


@lru_cache(maxsize=1)
def manifiesto() -> dict:
    base = _base()
    if _remoto():
        import httpx

        r = httpx.get(f"{base}/manifest.json", follow_redirects=True, timeout=20)
        r.raise_for_status()
        return r.json()
    with open(os.path.join(base, "manifest.json"), encoding="utf-8") as f:
        return json.load(f)


def _ruta(archivo: str) -> str:
    base = _base()
    return f"{base}/{archivo}" if _remoto() else os.path.join(base, archivo).replace("\\", "/")


def _archivos(tabla: str, clave: Any = None) -> list[str]:
    """Archivos de la tabla; con clave, solo los que la contienen segun el rango del manifiesto (asientos divididos)."""
    sel = []
    for a in manifiesto()["archivos"]:
        if a["tabla"] != tabla:
            continue
        if clave is not None and a.get("desde") is not None and not (str(a["desde"]) <= str(clave) <= str(a["hasta"])
                                                                     if isinstance(a["desde"], str) else a["desde"] <= clave <= a["hasta"]):
            continue
        sel.append(_ruta(a["archivo"]))
    return sel


def _con():
    """Una conexion DuckDB por hilo (las conexiones no se comparten entre hilos)."""
    c = getattr(_local, "con", None)
    if c is not None:
        return c
    import duckdb

    tmp = os.environ.get("SATO_LAKE_TMP", "/tmp" if os.name != "nt" else os.environ.get("TEMP", "."))
    cfg = {"home_directory": tmp, "extension_directory": os.path.join(tmp, "duckdb_ext").replace("\\", "/"),
           "threads": "4", "memory_limit": "512MB"}
    c = duckdb.connect(":memory:", config=cfg)
    if _remoto():
        with _lock:  # INSTALL descarga la extension oficial una sola vez por instancia
            c.execute("INSTALL httpfs; LOAD httpfs;")
        c.execute("SET enable_http_metadata_cache = true; SET http_timeout = 30000; SET http_retries = 2;")
    c.execute("SET enable_object_cache = true;")
    _local.con = c
    return c


def _sql(sql: str, params: list | None = None) -> list[dict]:
    cur = _con().cursor()
    try:
        res = cur.execute(sql, params or [])
        cols = [d[0] for d in res.description]
        return [dict(zip(cols, r, strict=True)) for r in res.fetchall()]
    finally:
        cur.close()


def _fuente(tabla: str, clave: Any = None) -> str | None:
    archivos = _archivos(tabla, clave)
    if not archivos:
        return None
    lista = ", ".join("'" + a.replace("'", "''") + "'" for a in archivos)
    return f"read_parquet([{lista}])"


def normalizar(t: str) -> str:
    """Minusculas sin tildes: la busqueda en el lake no distingue acentos, como la configuracion es_unaccent de PostgreSQL."""
    return "".join(ch for ch in unicodedata.normalize("NFD", t.lower()) if unicodedata.category(ch) != "Mn")


def _terminos(q: str) -> list[str]:
    return [w for w in normalizar(q).split() if len(w) > 1][:8]


# --------------------------------------------------------------------------------------------- asientos
def asientos(cuaderno_id: str, tipo: str | None, q: str | None, desde: dt.date | None, hasta: dt.date | None,
             lim: int, off: int) -> tuple[int, list[dict]]:
    if not activo():
        p = dict(id=cuaderno_id, tipo=tipo, q=q, desde=desde, hasta=hasta)
        where = """where cuaderno_id = :id and (cast(:tipo as text) is null or tipo_std = :tipo)
          and (cast(:desde as date) is null or fecha >= :desde) and (cast(:hasta as date) is null or fecha <= :hasta)
          and (cast(:q as text) is null or tsv @@ websearch_to_tsquery('sato.es_unaccent', :q))"""
        total = (db.one(f"select count(*) n from asiento {where}", **p) or {"n": 0})["n"]
        items = db.rows(f"select {COLS_ASIENTO} from asiento {where} order by fecha desc, nro_asiento desc limit :lim offset :off",
                        **p, lim=lim, off=off)
        return total, items
    src = _fuente("asiento", cuaderno_id)
    if not src:
        return 0, []
    conds: list[str] = ["cuaderno_id = ?"]
    params: list[Any] = [cuaderno_id]
    if tipo:
        conds.append("tipo_std = ?")
        params.append(tipo)
    if desde:
        conds.append("fecha >= ?")
        params.append(desde)
    if hasta:
        conds.append("fecha <= ?")
        params.append(hasta)
    for w in _terminos(q or ""):
        # todos los terminos deben aparecer (AND), sin distinguir tildes ni mayusculas
        conds.append("strip_accents(lower(coalesce(titulo, '') || ' ' || coalesce(descripcion, ''))) like ?")
        params.append(f"%{w}%")
    where = " and ".join(conds)
    total = _sql(f"select count(*) n from {src} where {where}", params)[0]["n"]
    items = _sql(f"select {COLS_ASIENTO} from {src} where {where} order by fecha desc, nro_asiento desc limit ? offset ?",
                 params + [lim, off])
    return total, items


def asientos_recientes(cuaderno_id: str, limite: int) -> list[dict]:
    """Asientos mas recientes de una obra (contexto del asistente)."""
    if not activo():
        return db.rows("""select id, nro_asiento, fecha, rol, tipo, titulo, descripcion from asiento
                          where cuaderno_id = cast(:c as uuid) order by fecha desc, nro_asiento desc limit :n""", c=cuaderno_id, n=limite)
    src = _fuente("asiento", cuaderno_id)
    if not src:
        return []
    return _sql(f"""select id, nro_asiento, fecha, rol, tipo, titulo, descripcion from {src} where cuaderno_id = ?
                    order by fecha desc, nro_asiento desc limit ?""", [cuaderno_id, limite])


def tiene_apertura(cuaderno_id: str) -> bool:
    """El cuaderno tiene asiento de apertura (regimen de la Ley 32069)."""
    if not activo():
        return bool((db.one("select exists(select 1 from asiento where cuaderno_id = cast(:c as uuid) and tipo = 'Apertura del cuaderno') x",
                           c=cuaderno_id) or {}).get("x"))
    src = _fuente("asiento", cuaderno_id)
    return bool(src) and bool(_sql(f"select 1 x from {src} where cuaderno_id = ? and tipo = 'Apertura del cuaderno' limit 1",
                                   [cuaderno_id]))


def actividad_mensual(cuaderno_id: str) -> list[dict]:
    agg = """count(*) total,
             count(*) filter (where tipo_std = 'AMPLIACION_PLAZO') ampliaciones,
             count(*) filter (where tipo_std = 'SUSPENSION_PLAZO') suspensiones,
             count(*) filter (where tipo_std = 'ADICIONALES') adicionales,
             count(*) filter (where tipo_std in ('VALORIZACION_MENOR_80','CALENDARIO_ACELERADO')) atraso_normativo"""
    if not activo():
        return db.rows(f"select date_trunc('month', fecha)::date mes, {agg} from asiento where cuaderno_id = :id group by 1 order by 1",
                       id=cuaderno_id)
    src = _fuente("asiento", cuaderno_id)
    if not src:
        return []
    return _sql(f"""select cast(date_trunc('month', fecha) as date) mes, {agg} from {src}
                    where cuaderno_id = ? and fecha is not null group by 1 order by 1""", [cuaderno_id])


def eventos(cuaderno_id: str) -> list[dict]:
    tipos = ", ".join(f"'{t}'" for t in TIPOS_EVENTO)
    if not activo():
        return db.rows(f"""select fecha, tipo, tipo_std, nro_asiento, titulo from asiento where cuaderno_id = :id
                           and tipo_std in ({tipos}) order by fecha, nro_asiento""", id=cuaderno_id)
    src = _fuente("asiento", cuaderno_id)
    if not src:
        return []
    return _sql(f"""select fecha, tipo, tipo_std, nro_asiento, titulo from {src} where cuaderno_id = ? and tipo_std in ({tipos})
                    order by fecha, nro_asiento""", [cuaderno_id])


# --------------------------------------------------------------------------------------------- evidencia, SIAF, INFOBRAS
def evidencia(prediccion_id: int) -> list[dict]:
    """Evidencia trazable de una prediccion, con el asiento que la sustenta (ya unido en el Parquet)."""
    if not activo():
        return db.rows("""select ev.feature, ev.fuente, ev.fecha, ev.referencia, ev.extracto, ev.asiento_id,
                                 a.nro_asiento, a.tipo, a.rol, a.titulo, a.archivo_fuente
                          from evidencia ev left join asiento a on a.id = ev.asiento_id where ev.prediccion_id = :id
                          order by ev.feature, ev.fecha desc""", id=prediccion_id)
    src = _fuente("evidencia")
    if not src:
        return []
    return _sql(f"""select feature, fuente, fecha, referencia, extracto, asiento_id, nro_asiento, tipo, rol, titulo, archivo_fuente
                    from {src} where prediccion_id = ? order by feature, fecha desc""", [prediccion_id])


def siaf(cui: str | None, desde_anio: int) -> list[dict]:
    if not cui:
        return []
    if not activo():
        return db.rows("select make_date(anio, mes, 1) mes, devengado from siaf_mensual where cui = :cui and anio >= :a order by 1",
                       cui=cui, a=desde_anio)
    src = _fuente("siaf_mensual")
    if not src:
        return []
    return _sql(f"select make_date(anio, mes, 1) mes, devengado from {src} where cui = ? and anio >= ? order by 1", [str(cui), desde_anio])


def infobras(codigo: str | None) -> dict | None:
    if not codigo:
        return None
    if not activo():
        return db.one("select * from infobras_obra where codigo_infobras = :c", c=codigo)
    src = _fuente("infobras_obra")
    if not src:
        return None
    r = _sql(f"select * from {src} where codigo_infobras = ? limit 1", [str(codigo)])
    return r[0] if r else None


def conteos() -> dict:
    """Filas de las tablas del lake (del manifiesto: no hace falta recorrer los archivos)."""
    if not activo():
        return db.one("select (select count(*) from asiento) asiento, (select count(distinct cui) from siaf_mensual) inversiones_con_siaf") or {}
    m = manifiesto()
    return {**m["conteos"], "inversiones_con_siaf": m.get("inversiones_con_siaf")}


def estado() -> dict:
    if not activo():
        return {"modo": "postgresql"}
    m = manifiesto()
    return {"modo": "lakehouse", "corte_datos": m.get("corte_datos"), "generado": m.get("generado"),
            "archivos": len(m["archivos"]), "bytes": sum(a["bytes"] for a in m["archivos"])}
