from __future__ import annotations

import re
import time
from typing import Literal

import httpx
from fastapi import APIRouter, HTTPException, Query

from sato.api import db, lake
from sato.api.cache import cacheado

router = APIRouter(prefix="/cartera", tags=["cartera"])

# riesgo vigente de cada obra de la cartera (vista materializada que se refresca en cada carga)
LAST = " left join cartera_riesgo_vigente lr on lr.codigo_infobras = c.codigo_infobras "


@router.get("")
def listar(departamento: str | None = None, provincia: str | None = None, tipo_obra: str | None = None, modalidad: str | None = None,
           estado: Literal["ACTIVA", "CONSUMADO", "FINALIZADA", "DESACTUALIZADA"] | None = None, nivel: Literal["ALTO", "MEDIO", "BAJO"] | None = None,
           q: str | None = Query(None, max_length=120), orden: Literal["riesgo", "monto", "reciente"] = "riesgo",
           pagina: int = Query(1, ge=1), tamanio: int = Query(25, ge=1, le=100)):
    where = """where (cast(:dep as text) is null or c.departamento = :dep) and (cast(:prov as text) is null or c.provincia = :prov)
      and (cast(:tipo as text) is null or c.tipo_obra = :tipo) and (cast(:mod as text) is null or c.modalidad = :mod)
      and (cast(:est as text) is null or c.estado_operativo = :est) and (cast(:nivel as text) is null or lr.nivel = :nivel)
      and (cast(:q as text) is null or c.nombre ilike :qq escape '!' or c.cui = :q or c.codigo_infobras = :q or c.entidad ilike :qq escape '!')"""
    q = q.strip() if q and q.strip() else None
    p = dict(dep=departamento, prov=provincia, tipo=tipo_obra, mod=modalidad, est=estado, nivel=nivel, q=q, qq=db.patron(q))
    order = {"riesgo": "lr.score desc nulls last", "monto": "c.costo desc nulls last", "reciente": "c.fecha_inicio desc nulls last"}[orden]
    total = db.one(f"select count(*) n from cartera_obra c {LAST} {where}", **p)["n"]
    items = db.rows(f"""select c.codigo_infobras, c.nombre, c.departamento, c.provincia, c.distrito, c.tipo_obra, c.modalidad, c.costo,
                               c.estado_operativo, c.fecha_inicio, c.fin_programado, c.fin_real, c.sobreplazo, c.retraso_significativo, c.entidad,
                               c.cuaderno_id, lr.modelo, lr.fecha_corte, lr.score, lr.nivel
                        from cartera_obra c {LAST} {where} order by {order}, c.codigo_infobras limit :lim offset :off""",
                    **p, lim=tamanio, off=(pagina - 1) * tamanio)
    card = (db.one("select valor from configuracion where clave = 'modelo_cartera'") or {}).get("valor") or {}
    return {"total": total, "pagina": pagina, "items": items, "corte_observacion": card.get("obs_end"),
            "version_temporal": card.get("version_temporal")}


@router.get("/mapa")
@cacheado
def mapa(departamento: str | None = None, estado: Literal["ACTIVA", "CONSUMADO"] = "ACTIVA",
         nivel: Literal["ALTO", "MEDIO", "BAJO"] | None = None):
    return db.rows(f"""select c.codigo_infobras, c.nombre, c.departamento, c.provincia, c.tipo_obra, c.costo, c.latitud, c.longitud,
                              lr.score, lr.nivel, lr.modelo
                       from cartera_obra c {LAST}
                       where c.estado_operativo = :est and c.latitud between -18.6 and 0.1 and c.longitud between -81.5 and -68.5
                         and (cast(:dep as text) is null or c.departamento = :dep)
                         and (cast(:nivel as text) is null or lr.nivel = :nivel)""",
                   est=estado, dep=departamento, nivel=nivel)


@router.get("/{codigo}")
def detalle(codigo: str):
    if len(codigo) > 20:
        raise HTTPException(422, "codigo invalido")
    c = db.one("select * from cartera_obra where codigo_infobras = :c", c=codigo)
    if not c:
        raise HTTPException(404, "Obra no encontrada")
    riesgos = db.rows("select id riesgo_id, tipo, fecha_corte, score, nivel, y_observado, modelo_origen from cartera_riesgo where codigo_infobras = :c order by tipo, fecha_corte", c=codigo)
    expl = {}
    for tipo in ("inicio", "seguimiento"):
        last = [r for r in riesgos if r["tipo"] == tipo]
        if last:
            expl[tipo] = db.rows("select rango, feature, grupo, valor, shap, descripcion from cartera_explicacion where riesgo_id = :r order by rango",
                                 r=last[-1]["riesgo_id"])
    siaf = lake.siaf(c["cui"], 2017)
    ib = lake.infobras(codigo)
    par = db.rows("select fecha_corte, avance_fisico, causal from contraloria_paralizada where codigo_infobras = :c or (cui = :cui and :cui is not null) order by fecha_corte",
                  c=codigo, cui=c["cui"])
    card = (db.one("select valor from configuracion where clave = 'modelo_cartera'") or {}).get("valor")
    enlaces = [{"fuente": "INFOBRAS - Contraloria", "url": f"https://infobras.contraloria.gob.pe/InfobrasWeb/Mapa/Sumario?ObraId={codigo}"}]
    if c["cui"]:
        enlaces.append({"fuente": "MEF - Seguimiento de inversiones (SSI)", "url": f"https://ofi5.mef.gob.pe/ssi/Ssi/Index?codigo={c['cui']}&tipo=2"})
    return {"obra": c, "riesgos": riesgos, "explicaciones": expl, "siaf_mensual": siaf, "infobras": ib, "contraloria_paralizada": par,
            "enlaces": enlaces, "umbrales": card.get("umbrales") if card else None,
            "corte_observacion": card.get("obs_end") if card else None,
            "version_temporal": card.get("version_temporal") if card else None}


# ---------------------------------------------------------------------------------------------------------------------
# Fotos de avance publicadas en INFOBRAS (Contraloria General de la Republica)
# ---------------------------------------------------------------------------------------------------------------------
# INFOBRAS no ofrece una API de fotos: la ficha publica de cada obra lista la "Galeria de avance de obras" (una imagen
# por informe mensual de la entidad). Se lee esa ficha bajo demanda, solo para el codigo pedido (digitos, sin URL libre:
# no hay SSRF), y se guarda en memoria un dia para no repetir la consulta al portal del Estado.
# Las imagenes no se copian: el navegador las pide directo a INFOBRAS (que las sirve con CORS abierto) y se cita la fuente.

INFOBRAS = "https://infobras.contraloria.gob.pe"
_FOTO = re.compile(
    r'Mes avance:\s*([A-Z]{3}\s+\d{4})\s*</div>\s*<img[^>]*src="(/InfobrasWeb/Archivo/ShowFile\?filename=[A-Za-z0-9_./-]+)&amp;contentType=image/(?:jpg|jpeg|png)"'
)
_fotos_cache: dict[str, tuple[float, dict]] = {}
_FOTOS_TTL = 24 * 3600
_FOTOS_MAX = 2000


def _leer_fotos(codigo: str) -> list[dict]:
    with httpx.Client(follow_redirects=True, timeout=20, headers={"User-Agent": "SATO-alerta-temprana (consulta publica)"}) as cli:
        # la ficha fija la obra en la sesion y redirige al resumen ejecutivo
        r = cli.get(f"{INFOBRAS}/InfobrasWeb/Mapa/Obra", params={"ObraId": codigo})
        r.raise_for_status()
    vistos, fotos = set(), []
    for mes, ruta in _FOTO.findall(r.text):
        if ruta in vistos:
            continue
        vistos.add(ruta)
        fotos.append({"mes": mes.title(), "url": f"{INFOBRAS}{ruta}&contentType=image/jpg"})
    return fotos[::-1]  # la galeria va del informe mas antiguo al mas reciente


@router.get("/{codigo}/fotos")
def fotos(codigo: str):
    """Fotos de avance que la entidad reporto a INFOBRAS, de la mas reciente a la mas antigua (maximo 24)."""
    if not codigo.isdigit() or len(codigo) > 9:
        raise HTTPException(422, "codigo invalido")
    ahora = time.time()
    hit = _fotos_cache.get(codigo)
    if hit and ahora - hit[0] < _FOTOS_TTL:
        return hit[1]
    ficha = f"{INFOBRAS}/InfobrasWeb/Mapa/Obra?ObraId={codigo}"
    try:
        lista = _leer_fotos(codigo)
    except httpx.HTTPError:
        # el portal no respondio: se informa sin fotos y no se guarda, para reintentar en la proxima visita
        return {"fotos": [], "total": 0, "ficha": ficha, "disponible": False}
    out = {"fotos": lista[:24], "total": len(lista), "ficha": ficha, "disponible": True,
           "fuente": "Contraloria General de la Republica - INFOBRAS, galeria de avance de obras"}
    if len(_fotos_cache) >= _FOTOS_MAX:
        _fotos_cache.pop(next(iter(_fotos_cache)))
    _fotos_cache[codigo] = (ahora, out)
    return out
