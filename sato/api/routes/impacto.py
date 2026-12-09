"""Costo del atraso y fecha probable de termino de las obras en ejecucion de la cartera INFOBRAS.

Metodo (transparente y verificable):
  1. Tabla de plazos. Para cada modelo de cartera (inicio, seguimiento) y cada decimo de probabilidad estimada, se toman
     las obras YA TERMINADAS cuya estimacion fue hecha por un modelo entrenado antes de que empezaran (validacion
     temporal de la cartera) y se mide su sobreplazo real = (fin real - fin programado) / plazo. De esa distribucion
     salen la mediana y el rango del 80 % (percentiles 10 y 90).
  2. Validacion. La tabla se arma con las obras estimadas hasta 2022 y se comprueba con las de 2023 y 2024, que no se
     usaron: se informa que proporcion de ellas cayo dentro del rango (cobertura observada frente al 80 % nominal).
  3. Fecha probable. fin programado + plazo x sobreplazo (mediana y rango). Si el extremo inferior ya paso, se lleva a
     la fecha de corte de los datos: la obra sigue en ejecucion, no puede terminar antes.
  4. Costo del atraso. Costo social de oportunidad del dinero inmovilizado durante los dias de atraso esperados, con la
     tasa social de descuento del Sistema Nacional de Programacion Multianual y Gestion de Inversiones (8 % anual,
     Anexo 11 de la Directiva General de Invierte.pe): costo x ((1 + 0,08) ^ (dias / 365) - 1), con
     dias = plazo x E[max(sobreplazo, 0) | decimo de riesgo].
Limites: la tabla solo ve obras terminadas; las que siguen abiertas tras atrasos muy largos aun no entran, por lo que
el extremo superior puede quedarse corto. No es un costo contable: es un orden de magnitud para priorizar.
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, HTTPException, Query

from sato.api import db
from sato.api.cache import cacheado

router = APIRouter(tags=["impacto"])

TASA_SOCIAL = 0.08
FUENTE_TASA = "Tasa social de descuento de 8 % anual, Anexo 11 de la Directiva General de Invierte.pe (MEF)"
ANIO_CORTE_TABLA = 2023  # estimaciones hasta 2022 arman la tabla; 2023-2024 la validan
COBERTURA_NOMINAL = 0.8

_BASE = """select r.tipo, least(9, floor(r.score * 10))::int bin, c.sobreplazo,
                  extract(year from r.modelo_origen::date)::int anio
           from cartera_riesgo r join cartera_obra c using (codigo_infobras)
           where c.estado_operativo = 'FINALIZADA' and c.sobreplazo is not null and c.plazo_dias > 0"""


@cacheado
def tabla_plazos() -> dict:
    """Mediana, rango del 80 % y atraso medio esperado por modelo y decimo de riesgo, con su validacion temporal."""
    filas = db.rows(
        f"""with b as ({_BASE})
            select tipo, bin, count(*) n,
                   percentile_cont(array[0.1, 0.5, 0.9]) within group (order by sobreplazo) q,
                   avg(greatest(sobreplazo, 0)) atraso_medio
            from b where anio < :corte group by 1, 2""",
        corte=ANIO_CORTE_TABLA,
    )
    tabla: dict[str, dict[int, dict]] = {}
    for f in filas:
        tabla.setdefault(f["tipo"], {})[f["bin"]] = {"n": f["n"], "q10": f["q"][0], "q50": f["q"][1], "q90": f["q"][2],
                                                     "atraso_medio": float(f["atraso_medio"])}
    # validacion con los anios siguientes, que la tabla no vio
    prueba = db.rows(
        f"""with b as ({_BASE}) select tipo, bin, sobreplazo from b where anio between :a and :b""",
        a=ANIO_CORTE_TABLA, b=ANIO_CORTE_TABLA + 1,
    )
    dentro = total = 0
    err = []
    for p in prueba:
        t = _celda(tabla, p["tipo"], p["bin"])
        if not t:
            continue
        total += 1
        dentro += t["q10"] <= p["sobreplazo"] <= t["q90"]
        err.append(abs(p["sobreplazo"] - t["q50"]))
    err.sort()
    return {
        "tabla": tabla,
        "validacion": {
            "obras": total,
            "cobertura": dentro / total if total else None,
            "cobertura_nominal": COBERTURA_NOMINAL,
            "error_mediano_plazo": err[len(err) // 2] if err else None,
            "anios": [ANIO_CORTE_TABLA, ANIO_CORTE_TABLA + 1],
        },
    }


def _celda(tabla: dict, tipo: str, b: int) -> dict | None:
    """Celda de la tabla; si un decimo tiene pocas obras (< 200) se usa el vecino mas poblado hacia el centro."""
    t = tabla.get(tipo) or {}
    for k in (b, b - 1, b + 1, b - 2):
        c = t.get(k)
        if c and c["n"] >= 200:
            return c
    return None


def costo_social(costo: float | None, dias: float) -> float | None:
    if not costo or costo <= 0 or dias <= 0:
        return 0.0 if costo else None
    return float(costo) * ((1 + TASA_SOCIAL) ** (dias / 365) - 1)


def estimar(obra: dict, tabla: dict, corte: date | None) -> dict | None:
    """Fecha probable de termino, dias de atraso y costo del atraso de una obra activa con riesgo vigente."""
    if obra.get("score") is None or not obra.get("plazo_dias") or not obra.get("fin_programado"):
        return None
    c = _celda(tabla, obra["modelo"], min(9, int(obra["score"] * 10)))
    if not c:
        return None
    plazo, fin = int(obra["plazo_dias"]), obra["fin_programado"]
    fechas = {k: fin + timedelta(days=round(plazo * c[k])) for k in ("q10", "q50", "q90")}
    if corte:
        fechas = {k: max(v, corte) for k, v in fechas.items()}
    dias_esperados = plazo * c["atraso_medio"]
    return {
        "termino_probable": fechas["q50"],
        "termino_desde": fechas["q10"],
        "termino_hasta": fechas["q90"],
        "dias_atraso_mediana": max(0, round(plazo * c["q50"])),
        "dias_atraso_esperados": round(dias_esperados),
        "costo_atraso": costo_social(obra.get("costo"), dias_esperados),
        "obras_base": c["n"],
    }


def _corte() -> date | None:
    return (db.one("select max(fecha_corte) f from cartera_riesgo") or {}).get("f")


_SEL = """select c.codigo_infobras, c.nombre, c.departamento, c.provincia, c.tipo_obra, c.entidad, c.costo, c.plazo_dias,
                 c.fecha_inicio, c.fin_programado, lr.modelo, lr.score, lr.nivel
          from cartera_obra c join cartera_riesgo_vigente lr on lr.codigo_infobras = c.codigo_infobras
          where c.estado_operativo = 'ACTIVA'"""


@router.get("/impacto/metodo")
def metodo():
    t = tabla_plazos()
    return {"tasa_social": TASA_SOCIAL, "fuente_tasa": FUENTE_TASA, "validacion": t["validacion"],
            "tabla": {k: [{"decimo": b, **v} for b, v in sorted(x.items())] for k, x in t["tabla"].items()}}


@cacheado
def _todas(departamento: str | None) -> list[dict]:
    t, corte = tabla_plazos()["tabla"], _corte()
    filas = db.rows(_SEL + " and (cast(:dep as text) is null or c.departamento = :dep)", dep=departamento)
    out = []
    for f in filas:
        e = estimar(f, t, corte)
        if e:
            out.append({**f, **e})
    return out


@router.get("/impacto/cartera")
def impacto_cartera(departamento: str | None = None, nivel: Literal["ALTO", "MEDIO", "BAJO"] | None = None,
                    orden: Literal["costo", "dias", "riesgo"] = "costo", limite: int = Query(20, ge=1, le=500)):
    """Obras en ejecucion ordenadas por el costo esperado de su atraso (o por dias o por riesgo)."""
    filas = [f for f in _todas(departamento) if not nivel or f["nivel"] == nivel]
    clave = {"costo": lambda f: f["costo_atraso"] or 0, "dias": lambda f: f["dias_atraso_esperados"], "riesgo": lambda f: f["score"]}[orden]
    filas.sort(key=clave, reverse=True)
    return {"items": filas[:limite], "total": len(filas), "tasa_social": TASA_SOCIAL}


@router.get("/impacto/resumen")
def impacto_resumen(departamento: str | None = None):
    filas = _todas(departamento)
    alto = [f for f in filas if f["nivel"] == "ALTO"]
    return {
        "obras": len(filas),
        "costo_atraso_total": sum(f["costo_atraso"] or 0 for f in filas),
        "costo_atraso_alto": sum(f["costo_atraso"] or 0 for f in alto),
        "dias_atraso_esperados_mediana": sorted(f["dias_atraso_esperados"] for f in filas)[len(filas) // 2] if filas else None,
        "tasa_social": TASA_SOCIAL,
        "fuente_tasa": FUENTE_TASA,
        "validacion": tabla_plazos()["validacion"],
    }


@router.get("/cartera/{codigo}/termino")
def termino(codigo: str):
    """Fecha probable de termino y costo del atraso de una obra de la cartera en ejecucion."""
    if not codigo.isdigit() or len(codigo) > 9:
        raise HTTPException(422, "codigo invalido")
    f = db.one(_SEL + " and c.codigo_infobras = :c", c=codigo)
    if not f:
        return {"disponible": False, "motivo": "La obra no está en ejecución o no tiene una estimación vigente."}
    t = tabla_plazos()
    e = estimar(f, t["tabla"], _corte())
    if not e:
        return {"disponible": False, "motivo": "Faltan el plazo o la fecha de término programada."}
    return {"disponible": True, **e, "fin_programado": f["fin_programado"], "plazo_dias": f["plazo_dias"],
            "tasa_social": TASA_SOCIAL, "fuente_tasa": FUENTE_TASA, "validacion": t["validacion"]}
