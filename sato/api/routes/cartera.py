from __future__ import annotations

import datetime as dt
import json
import os
import re
import time
from typing import Literal

import httpx
from fastapi import APIRouter, HTTPException, Query

from sato.api import db, lake, situacion
from sato.api.cache import cacheado
from sato.api.situacion import leer_ficha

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
    sit = situacion_de(c, ib)
    return {"obra": c, "riesgos": riesgos, "explicaciones": expl, "siaf_mensual": siaf, "infobras": ib, "contraloria_paralizada": par,
            "situacion": sit,
            "enlaces": enlaces, "umbrales": card.get("umbrales") if card else None,
            "corte_observacion": card.get("obs_end") if card else None,
            "version_temporal": card.get("version_temporal") if card else None}


def situacion_de(c: dict, ib: dict | None) -> dict:
    """Situacion de hoy (en plazo, vencida, paralizada o terminada) con la ficha de INFOBRAS y el dato abierto."""
    return situacion.situacion(c, ib, ficha_guardada(c["codigo_infobras"]), dt.date.today())


# ---------------------------------------------------------------------------------------------------------------------
# Fotos de avance publicadas en INFOBRAS (Contraloria General de la Republica)
# ---------------------------------------------------------------------------------------------------------------------
# INFOBRAS no ofrece una API de fotos: la ficha publica de cada obra lista la "Galeria de avance de obras" (una imagen
# por informe mensual de la entidad). Se lee esa ficha bajo demanda, solo para el codigo pedido (digitos, sin URL libre:
# no hay SSRF), y se guarda en memoria un dia para no repetir la consulta al portal del Estado.
# Las imagenes no se copian: el navegador las pide directo a INFOBRAS (que las sirve con CORS abierto) y se cita la fuente.
#
# El portal no responde a servidores fuera del Peru (p. ej. Vercel): alli se usa SATO_INFOBRAS_PORTAL=0 y la API sirve la
# copia que el equipo local guarda cada mes (sato.services.galerias), sin esperar al portal. Si el portal falla, no se le
# vuelve a consultar durante 10 minutos (las fichas no esperan un tiempo de espera en cada visita).

INFOBRAS = "https://infobras.contraloria.gob.pe"
_FOTO = re.compile(
    r'Mes avance:\s*([A-Z]{3}\s+\d{4})\s*</div>\s*<img[^>]*src="(/InfobrasWeb/Archivo/ShowFile\?filename=[A-Za-z0-9_./-]+)&amp;contentType=image/(?:jpg|jpeg|png)"'
)
_fotos_cache: dict[str, tuple[float, dict]] = {}
_FOTOS_TTL = 24 * 3600
_FOTOS_MAX = 2000
_COPIA_TTL = 45 * 24 * 3600  # sin portal, la copia mensual del equipo local se considera vigente
_PAUSA_PORTAL = 600
_portal_caido_hasta = 0.0


def portal_habilitado() -> bool:
    return os.environ.get("SATO_INFOBRAS_PORTAL", "1") != "0"


def _leer_portal(codigo: str) -> tuple[list[dict], dict | None]:
    """Fotos de avance y estado oficial (estado, % de avance, fechas) de la ficha publica de una obra."""
    with httpx.Client(follow_redirects=True, timeout=12, headers={"User-Agent": "SATO-alerta-temprana (consulta publica)"}) as cli:
        # la ficha fija la obra en la sesion y redirige al resumen ejecutivo
        r = cli.get(f"{INFOBRAS}/InfobrasWeb/Mapa/Obra", params={"ObraId": codigo})
        r.raise_for_status()
    ficha = leer_ficha(r.text)
    if ficha:
        ficha["consultado"] = time.strftime("%Y-%m-%d")
    return _fotos_de(r.text), ficha


def _leer_fotos(codigo: str) -> list[dict]:
    return _leer_portal(codigo)[0]


def _fotos_de(pagina: str) -> list[dict]:
    vistos, fotos = set(), []
    for mes, ruta in _FOTO.findall(pagina):
        if ruta in vistos:
            continue
        vistos.add(ruta)
        fotos.append({"mes": mes.title(), "url": f"{INFOBRAS}{ruta}&contentType=image/jpg"})
    return fotos[::-1]  # la galeria va del informe mas antiguo al mas reciente


def _galeria_guardada(codigo: str) -> tuple[float, dict] | None:
    """Ultima copia de la galeria en la base (migracion 006); None si no hay o si la base no responde."""
    try:
        r = db.one("""select fotos, total, extract(epoch from consultado_en) t from infobras_galeria where codigo_infobras = :c""", c=codigo)
    except Exception:  # noqa: BLE001 - la base es una cache: sin ella se consulta el portal
        return None
    return (float(r["t"]), {"fotos": r["fotos"], "total": r["total"]}) if r else None


def _guardar_galeria(codigo: str, fotos: list[dict], total: int, ficha: dict | None = None) -> None:
    try:
        db.execute("""insert into infobras_galeria (codigo_infobras, fotos, total, consultado_en, ficha)
                      values (:c, cast(:f as jsonb), :t, now(), cast(:fi as jsonb))
                      on conflict (codigo_infobras) do update set fotos = excluded.fotos, total = excluded.total,
                      consultado_en = now(), ficha = coalesce(excluded.ficha, infobras_galeria.ficha)""",
                   c=codigo, f=json.dumps(fotos), t=total, fi=json.dumps(ficha) if ficha else None)
    except Exception:  # noqa: BLE001
        try:  # base sin la migracion 008: se guarda la galeria sin la ficha
            db.execute("""insert into infobras_galeria (codigo_infobras, fotos, total, consultado_en) values (:c, cast(:f as jsonb), :t, now())
                          on conflict (codigo_infobras) do update set fotos = excluded.fotos, total = excluded.total, consultado_en = now()""",
                       c=codigo, f=json.dumps(fotos), t=total)
        except Exception:  # noqa: BLE001
            pass


def ficha_guardada(codigo: str) -> dict | None:
    """Estado oficial de la obra segun la ultima copia de su ficha de INFOBRAS (migracion 008); None si no hay."""
    try:
        r = db.one("select ficha from infobras_galeria where codigo_infobras = :c and ficha is not null", c=codigo)
    except Exception:  # noqa: BLE001
        return None
    return r["ficha"] if r else None


def _respuesta(codigo: str, fotos: list[dict], total: int, consultado: float, desactualizada: bool = False) -> dict:
    return {"fotos": fotos, "total": total, "ficha": f"{INFOBRAS}/InfobrasWeb/Mapa/Obra?ObraId={codigo}", "disponible": True,
            "consultado": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(consultado)), "desactualizada": desactualizada,
            "fuente": "Contraloria General de la Republica - INFOBRAS, galeria de avance de obras"}


@router.get("/{codigo}/fotos")
def fotos(codigo: str):
    """Fotos de avance que la entidad reporto a INFOBRAS, de la mas reciente a la mas antigua (maximo 24).

    Tres niveles: memoria del proceso, copia en la base (24 h) y el portal. Si el portal no responde se devuelve la
    ultima copia guardada, marcada como desactualizada; si no hay ninguna, disponible = False (y no se guarda nada).
    """
    if not codigo.isdigit() or len(codigo) > 9:
        raise HTTPException(422, "codigo invalido")
    global _portal_caido_hasta
    ahora = time.time()
    hit = _fotos_cache.get(codigo)
    if hit and ahora - hit[0] < _FOTOS_TTL:
        return hit[1]
    guardada = _galeria_guardada(codigo)
    con_portal = portal_habilitado()
    if guardada and ahora - guardada[0] < (_FOTOS_TTL if con_portal else _COPIA_TTL):
        out = _respuesta(codigo, guardada[1]["fotos"], guardada[1]["total"], guardada[0])
    else:
        try:
            if not con_portal or ahora < _portal_caido_hasta:
                raise httpx.ConnectError("portal de INFOBRAS no disponible desde este servidor")
            lista, ficha = _leer_portal(codigo)
        except httpx.HTTPError:
            if con_portal and ahora >= _portal_caido_hasta:
                _portal_caido_hasta = ahora + _PAUSA_PORTAL
            if guardada:
                return _respuesta(codigo, guardada[1]["fotos"], guardada[1]["total"], guardada[0], desactualizada=True)
            # el portal no respondio: se informa sin fotos y no se guarda, para reintentar en la proxima visita
            return {"fotos": [], "total": 0, "ficha": f"{INFOBRAS}/InfobrasWeb/Mapa/Obra?ObraId={codigo}", "disponible": False}
        out = _respuesta(codigo, lista[:24], len(lista), ahora)
        _guardar_galeria(codigo, out["fotos"], out["total"], ficha)
    if len(_fotos_cache) >= _FOTOS_MAX:
        _fotos_cache.pop(next(iter(_fotos_cache)))
    _fotos_cache[codigo] = (ahora, out)
    return out
