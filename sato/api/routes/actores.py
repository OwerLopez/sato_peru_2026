"""Perfiles de entidades contratantes y de contratistas, y evaluación de una pareja entidad-contratista.

Todo sale del historial oficial de INFOBRAS (vista `perfil_actor`, migración 005). La clasificación compara el intervalo de
Wilson al 95 % de la tasa de retraso significativo del actor con la tasa nacional; no hay pesos ni puntajes inventados.
"""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, HTTPException, Query

from sato.api import db
from sato.api.cache import cacheado

router = APIRouter(prefix="/actores", tags=["actores"])

Tipo = Literal["entidad", "contratista"]
CAMPOS = """tipo, clave, nombre, nombres_distintos, departamento, departamentos, obras, activas, activas_riesgo_alto, con_resultado,
            retrasos, tasa, tasa_ajustada, ic_inf, ic_sup, p0 tasa_nacional, sobreplazo_mediano, paralizadas, monto_total,
            primer_inicio, ultimo_inicio, clasificacion"""
# columna de cartera_obra que identifica al actor
COLUMNA = {"entidad": "codigo_entidad", "contratista": "ruc_ejecucion"}


def _clave_valida(clave: str) -> str:
    clave = clave.strip()
    if not clave or len(clave) > 20 or not clave.replace("-", "").isalnum():
        raise HTTPException(422, "Identificador de actor inválido")
    return clave


@router.get("/resumen")
@cacheado
def resumen(tipo: Tipo = "entidad", departamento: str | None = None):
    filas = db.rows("""select clasificacion, count(*) n, sum(obras) obras from perfil_actor
                       where tipo = :t and (cast(:dep as text) is null or departamento = :dep) group by clasificacion""",
                    t=tipo, dep=departamento)
    nac = db.one("select max(p0) p0 from perfil_actor")
    return {"tipo": tipo, "tasa_nacional": nac["p0"] if nac else None,
            "por_clasificacion": {f["clasificacion"]: {"actores": f["n"], "obras": f["obras"]} for f in filas}}


@router.get("")
def listar(tipo: Tipo = "entidad", q: str | None = Query(None, max_length=120), departamento: str | None = None,
           clasificacion: Literal["MEJOR", "SIMILAR", "PEOR", "INSUFICIENTE"] | None = None,
           min_resultados: int = Query(5, ge=0, le=500), con_activas: bool = False,
           orden: Literal["obras", "peor", "mejor", "monto", "activas_alto"] = "obras",
           pagina: int = Query(1, ge=1), tamanio: int = Query(20, ge=1, le=100)):
    q = q.strip() if q and q.strip() else None
    where = """where tipo = :t and (cast(:dep as text) is null or departamento = :dep)
               and (cast(:cl as text) is null or clasificacion = :cl) and con_resultado >= :minr
               and (not :act or activas > 0)
               and (cast(:q as text) is null or nombre ilike :qq escape '!' or clave = :q)"""
    p = dict(t=tipo, dep=departamento, cl=clasificacion, minr=min_resultados, act=con_activas, q=q, qq=db.patron(q))
    orden_sql = {"obras": "obras desc", "peor": "tasa_ajustada desc", "mejor": "tasa_ajustada asc",
                 "monto": "monto_total desc nulls last", "activas_alto": "activas_riesgo_alto desc, activas desc"}[orden]
    total = db.one(f"select count(*) n from perfil_actor {where}", **p)["n"]
    items = db.rows(f"select {CAMPOS} from perfil_actor {where} order by {orden_sql}, clave limit :lim offset :off",
                    **p, lim=tamanio, off=(pagina - 1) * tamanio)
    return {"total": total, "pagina": pagina, "items": items}


def _perfil(tipo: str, clave: str) -> dict | None:
    return db.one(f"select {CAMPOS} from perfil_actor where tipo = :t and clave = :c", t=tipo, c=clave)


@router.get("/evaluar")
def evaluar(entidad: str, contratista: str):
    """Ambos perfiles y el historial que comparten. No es una predicción: es el registro de lo que ya ocurrió."""
    e, k = _clave_valida(entidad), _clave_valida(contratista)
    pe, pk = _perfil("entidad", e), _perfil("contratista", k)
    if not pe or not pk:
        raise HTTPException(404, "No se encontró la entidad o la contratista")
    total = db.one("""select count(*) obras, count(retraso_significativo) con_resultado,
                              coalesce(sum(retraso_significativo), 0) retrasos
                       from cartera_obra where codigo_entidad = :e and ruc_ejecucion = :k""", e=e, k=k)
    comunes = db.rows("""select c.codigo_infobras, c.nombre, c.departamento, c.estado_operativo, c.fecha_inicio, c.fin_real,
                                c.sobreplazo, c.retraso_significativo, c.costo, lr.nivel, lr.score
                         from cartera_obra c left join cartera_riesgo_vigente lr on lr.codigo_infobras = c.codigo_infobras
                         where c.codigo_entidad = :e and c.ruc_ejecucion = :k order by c.fecha_inicio desc nulls last, c.codigo_infobras limit 100""",
                      e=e, k=k)
    return {"entidad": pe, "contratista": pk, "obras_en_comun": comunes, "historial_comun": total}


@router.get("/{tipo}/{clave}")
def detalle(tipo: Tipo, clave: str):
    clave = _clave_valida(clave)
    p = _perfil(tipo, clave)
    if not p:
        raise HTTPException(404, "Actor no encontrado")
    col = COLUMNA[tipo]
    filtro = f"c.{col} = :c" + (" and coalesce(c.modalidad, '') <> 'Administración directa'" if tipo == "contratista" else "")
    por_anio = db.rows(f"""select extract(year from c.fecha_inicio)::int anio, count(*) obras, count(c.retraso_significativo) con_resultado,
                                  coalesce(sum(c.retraso_significativo), 0) retrasos
                           from cartera_obra c where {filtro} and c.fecha_inicio is not null group by 1 order by 1""", c=clave)
    por_tipo = db.rows(f"""select coalesce(c.tipo_obra, 'Sin tipo') tipo_obra, count(*) obras, count(c.retraso_significativo) con_resultado,
                                  coalesce(sum(c.retraso_significativo), 0) retrasos
                           from cartera_obra c where {filtro} group by 1 order by 2 desc limit 8""", c=clave)
    activas = db.rows(f"""select c.codigo_infobras, c.nombre, c.departamento, c.provincia, c.costo, c.fecha_inicio, c.fin_programado,
                                 lr.nivel, lr.score
                          from cartera_obra c left join cartera_riesgo_vigente lr on lr.codigo_infobras = c.codigo_infobras
                          where {filtro} and c.estado_operativo = 'ACTIVA' order by lr.score desc nulls last limit 50""", c=clave)
    recientes = db.rows(f"""select c.codigo_infobras, c.nombre, c.departamento, c.estado_operativo, c.fecha_inicio, c.fin_real,
                                   c.sobreplazo, c.retraso_significativo, c.costo
                            from cartera_obra c where {filtro} and c.estado_operativo <> 'ACTIVA'
                            order by c.fecha_inicio desc nulls last limit 25""", c=clave)
    contraparte = "ruc_ejecucion" if tipo == "entidad" else "codigo_entidad"
    tipo_contra = "contratista" if tipo == "entidad" else "entidad"
    frecuentes = db.rows(f"""select pa.clave, pa.nombre, pa.clasificacion, count(*) obras_juntos
                             from cartera_obra c join perfil_actor pa on pa.tipo = :tc and pa.clave = c.{contraparte}
                             where {filtro} group by pa.clave, pa.nombre, pa.clasificacion order by 4 desc limit 8""",
                         c=clave, tc=tipo_contra)
    return {"perfil": p, "por_anio": por_anio, "por_tipo_obra": por_tipo, "activas": activas, "recientes": recientes,
            "contrapartes_frecuentes": frecuentes}
