from __future__ import annotations

import datetime as dt
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query

from sato.api import db, lake
from sato.api.cache import cacheado

router = APIRouter(prefix="/obras", tags=["obras"])

# ultima prediccion del modelo activo de cada obra (vista materializada que se refresca en cada carga)
LATEST = " left join obra_prediccion_vigente lp on lp.cuaderno_id = o.cuaderno_id "


@router.get("")
def listar(
    departamento: str | None = None,
    provincia: str | None = None,
    sector: str | None = None,
    estado: Literal["EN_EJECUCION", "CULMINADA", "RESUELTA", "INACTIVA"] | None = None,
    nivel: Literal["ALTO", "MEDIO", "BAJO"] | None = None,
    solo_vigentes: bool = False,
    q: str | None = Query(None, max_length=120),
    orden: Literal["riesgo", "reciente", "nombre"] = "riesgo",
    pagina: int = Query(1, ge=1),
    tamanio: int = Query(25, ge=1, le=100),
):
    order = {"riesgo": "lp.score desc nulls last", "reciente": "o.ultimo_asiento desc nulls last", "nombre": "o.denominacion"}[orden]
    where = """where (cast(:dep as text) is null or o.departamento = :dep) and (cast(:prov as text) is null or o.provincia = :prov)
      and (cast(:sector as text) is null or o.sector = :sector)
      and (cast(:estado as text) is null or o.estado_observado = :estado)
      and (cast(:nivel as text) is null or lp.nivel = :nivel)
      and (not :solo or lp.tipo = 'vigente')
      and (cast(:q as text) is null or o.denominacion ilike :qq escape '!' or o.cui = :q or e.nombre ilike :qq escape '!')"""
    q = q.strip() if q and q.strip() else None
    p = dict(dep=departamento, prov=provincia, sector=sector, estado=estado, nivel=nivel, solo=solo_vigentes, q=q, qq=db.patron(q))
    total = db.one(f"select count(*) n from obra o left join entidad e on e.ruc = o.entidad_ruc {LATEST} {where}", **p)["n"]
    items = db.rows(
        f"""select o.cuaderno_id, o.denominacion, o.departamento, o.provincia, o.distrito, o.sector, o.cui, o.estado_observado,
                   o.latitud, o.longitud, o.primer_asiento, o.ultimo_asiento, o.n_asientos, o.fecha_atraso,
                   e.nombre entidad, lp.prediccion_id, lp.fecha_corte, lp.score, lp.nivel, lp.alerta, lp.percentil, lp.tipo tipo_prediccion
            from obra o left join entidad e on e.ruc = o.entidad_ruc {LATEST} {where}
            order by {order}, o.cuaderno_id limit :lim offset :off""",
        **p, lim=tamanio, off=(pagina - 1) * tamanio,
    )
    corte = db.one("""select max(p.fecha_corte) fecha_corte, m.horizonte_dias from modelo m
                     join prediccion p on p.modelo_id = m.id and p.tipo = 'vigente'
                     where m.activo group by m.horizonte_dias""") or {}
    return {"total": total, "pagina": pagina, "tamanio": tamanio, "items": items,
            "fecha_corte": corte.get("fecha_corte"), "horizonte_dias": corte.get("horizonte_dias")}


@router.get("/mapa")
@cacheado
def mapa(departamento: str | None = None, solo_vigentes: bool = True,
         nivel: Literal["ALTO", "MEDIO", "BAJO"] | None = None):
    """Obras con coordenadas y su ultimo nivel de riesgo (para el mapa). Por defecto solo obras activas evaluadas hoy."""
    return db.rows(
        f"""select o.cuaderno_id, o.denominacion, o.departamento, o.provincia, o.sector, o.estado_observado, o.latitud, o.longitud,
                   lp.score, lp.nivel, lp.alerta, lp.tipo tipo_prediccion
            from obra o {LATEST}
            where o.latitud between -18.6 and 0.1 and o.longitud between -81.5 and -68.5
              and (cast(:dep as text) is null or o.departamento = :dep) and (not :vig or lp.tipo = 'vigente')
              and (cast(:nivel as text) is null or lp.nivel = :nivel)""",
        dep=departamento, vig=solo_vigentes, nivel=nivel,
    )


@router.get("/{cuaderno_id}")
def detalle(cuaderno_id: UUID):
    o = db.one(
        f"""select o.*, e.nombre entidad, e.ruc entidad_ruc, c.nombre contratista,
                   i.nombre inversion_nombre, i.funcion, i.nivel_gobierno, i.tipo_inversion, i.monto_viable, i.estado estado_inversion,
                   lp.prediccion_id, lp.fecha_corte, lp.score, lp.nivel, lp.alerta, lp.percentil, lp.tipo tipo_prediccion
            from obra o left join entidad e on e.ruc = o.entidad_ruc left join contratista c on c.ruc = o.contratista_ruc
            left join inversion i on i.cui = o.cui {LATEST}
            where o.cuaderno_id = :id""",
        id=str(cuaderno_id),
    )
    if not o:
        raise HTTPException(404, "Obra no encontrada")
    ib = lake.infobras(o.get("codigo_infobras"))
    par = db.rows("select fecha_corte, avance_fisico, causal from contraloria_paralizada where cui = :cui or codigo_infobras = :ib order by fecha_corte",
                  cui=o.get("cui"), ib=o.get("codigo_infobras"))
    enlaces = []
    if o.get("cui"):
        enlaces.append({"fuente": "MEF - Seguimiento de inversiones (SSI)", "url": f"https://ofi5.mef.gob.pe/ssi/Ssi/Index?codigo={o['cui']}&tipo=2"})
    if o.get("codigo_infobras"):
        enlaces.append({"fuente": "INFOBRAS - Contraloria", "url": f"https://infobras.contraloria.gob.pe/InfobrasWeb/Mapa/Sumario?ObraId={o['codigo_infobras']}"})
    if o.get("url_contrato_seace"):
        enlaces.append({"fuente": "SEACE - Contrato", "url": o["url_contrato_seace"]})
    horizonte = (db.one("select horizonte_dias from modelo where activo") or {}).get("horizonte_dias")
    return {"horizonte_dias": horizonte, "obra": o, "infobras": ib, "contraloria_paralizada": par, "enlaces": enlaces}


@router.get("/{cuaderno_id}/riesgo")
def riesgo(cuaderno_id: UUID):
    """Evolucion temporal: predicciones (backtest as-of y vigente), actividad del cuaderno y ejecucion SIAF."""
    oid = str(cuaderno_id)
    obra_ = db.one("select cui from obra where cuaderno_id = :id", id=oid)
    if not obra_:
        raise HTTPException(404, "Obra no encontrada")
    preds = db.rows(
        """select p.id prediccion_id, p.fecha_corte, p.tipo, p.score, p.nivel, p.alerta, p.y_observado
           from prediccion p join modelo m on m.id = p.modelo_id and m.activo where p.cuaderno_id = :id order by p.fecha_corte""",
        id=oid,
    )
    actividad = lake.actividad_mensual(oid)
    siaf = lake.siaf(obra_["cui"], 2023)
    eventos = lake.eventos(oid)
    return {"predicciones": preds, "actividad_mensual": actividad, "siaf_mensual": siaf, "eventos": eventos}


@router.get("/{cuaderno_id}/asientos")
def asientos(
    cuaderno_id: UUID,
    tipo: str | None = Query(None, max_length=40),
    q: str | None = Query(None, max_length=200),
    desde: dt.date | None = None,
    hasta: dt.date | None = None,
    pagina: int = Query(1, ge=1),
    tamanio: int = Query(20, ge=1, le=100),
):
    total, items = lake.asientos(str(cuaderno_id), tipo, q, desde, hasta, tamanio, (pagina - 1) * tamanio)
    return {"total": total, "pagina": pagina, "items": items}
