"""Costo del atraso y fecha probable de termino de las obras en ejecucion de la cartera INFOBRAS.

Metodo (transparente y verificable):
  1. Tabla de plazos. Para cada modelo de cartera (inicio, seguimiento) y cada decimo de probabilidad estimada, se toman
     las obras YA TERMINADAS cuya estimacion fue hecha por un modelo entrenado antes de que empezaran (validacion
     temporal de la cartera) y se mide su sobreplazo real = (fin real - fin programado) / plazo. De esa distribucion
     salen la mediana y el rango del 80 % (percentiles 10 y 90).
  2. Validacion. La tabla se arma con las obras estimadas hasta 2022 y se comprueba con las de 2023 y 2024, que no se
     usaron: se informa que proporcion de ellas cayo dentro del rango (cobertura observada frente al 80 % nominal).
  3. Fecha probable. fin programado + plazo x sobreplazo (mediana y rango). Si se sabe que la obra seguia en ejecucion a
     una fecha (ficha de INFOBRAS o corte de la cartera) posterior a su fin programado, el atraso ya transcurrido es un
     hecho: la distribucion se condiciona a las obras parecidas que siguieron abiertas al menos ese mismo atraso
     (sobreplazo > atraso ya transcurrido). Asi el rango nunca empieza en el pasado y se alarga a medida que la obra se
     demora, como ocurre en la realidad. Si hay menos de 50 obras parecidas con ese atraso, se usan las de todos los
     decimos de riesgo del mismo modelo, y si aun asi no alcanzan, las 50 de mayor atraso registrado (`base` = "cola").
     Este condicionamiento tambien se valida con 2023 y 2024 (atrasos ya transcurridos de 0, 50 % y 100 % del plazo).
  4. Costo del atraso. Costo social de oportunidad del dinero inmovilizado durante los dias de atraso esperados, con la
     tasa social de descuento del Sistema Nacional de Programacion Multianual y Gestion de Inversiones (8 % anual,
     Anexo 11 de la Directiva General de Invierte.pe): costo x ((1 + 0,08) ^ (dias / 365) - 1), con
     dias = plazo x E[max(sobreplazo, 0) | decimo de riesgo].
Con avance fisico: si la ficha de INFOBRAS trae el ultimo % de avance reportado y su mes, la fecha de termino sale del
modelo por avance (sato.exante.termino_avance): dias que realmente faltaban a obras terminadas que reportaron un avance
parecido, con o sin el plazo vencido, condicionado al tiempo que ya siguio abierta desde ese reporte. En la prueba con
anios no vistos (2022 a 2024) se equivoca en 112 dias (mediana) frente a 196 de la tabla por decimo de riesgo, con
cobertura del 84 % para el rango del 80 %; por eso tiene prioridad cuando hay avance. `metodo` dice cual se uso.
Limites: la tabla solo ve obras terminadas; las que siguen abiertas tras atrasos muy largos aun no entran, por lo que
el extremo superior puede quedarse corto. No es un costo contable: es un orden de magnitud para priorizar.
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Literal

import numpy as np
from fastapi import APIRouter, HTTPException, Query

from sato.api import db, situacion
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


MIN_CONDICIONAL = 50
PUNTOS_VALIDACION = (0.0, 0.5, 1.0)  # atraso ya transcurrido, como fraccion del plazo


def armar_tabla(filas: list[dict]) -> tuple[dict, dict]:
    """Tabla por modelo y decimo (mediana, rango del 80 %, atraso medio) y los sobreplazos ordenados de cada celda."""
    grupos: dict[tuple[str, int], list[float]] = {}
    for f in filas:
        grupos.setdefault((f["tipo"], f["bin"]), []).append(float(f["sobreplazo"]))
    tabla: dict[str, dict[int, dict]] = {}
    valores: dict = {}
    for (tipo, b), v in grupos.items():
        a = np.sort(np.asarray(v))
        q = np.quantile(a, [0.1, 0.5, 0.9])
        tabla.setdefault(tipo, {})[b] = {"n": len(a), "q10": float(q[0]), "q50": float(q[1]), "q90": float(q[2]),
                                         "atraso_medio": float(np.maximum(a, 0).mean())}
        valores[(tipo, b)] = a
    for tipo in tabla:
        valores[(tipo, None)] = np.sort(np.concatenate([a for (t, _), a in list(valores.items()) if t == tipo]))
    return tabla, valores


def condicional(valores: dict, tabla: dict, tipo: str, b: int, ya: float) -> tuple[dict, str] | None:
    """Mediana, rango y atraso medio de las obras parecidas que siguieron abiertas con un sobreplazo mayor a `ya`."""
    c = _celda(tabla, tipo, b)
    if not c:
        return None
    celda = next(k for k in (b, b - 1, b + 1, b - 2) if tabla[tipo].get(k) is c)
    for clave, etiqueta in (((tipo, celda), "similares"), ((tipo, None), "modelo")):
        a = valores.get(clave)
        if a is None:
            continue
        sub = a[np.searchsorted(a, ya, side="right"):]
        if len(sub) >= MIN_CONDICIONAL:
            base = etiqueta
            break
    else:
        a = valores[(tipo, None)]
        sub, base = a[-MIN_CONDICIONAL:], "cola"
    q = np.quantile(sub, [0.1, 0.5, 0.9])
    return {"n": len(sub), "q10": float(q[0]), "q50": float(q[1]), "q90": float(q[2]),
            "atraso_medio": float(np.maximum(sub, 0).mean())}, base


@cacheado
def tabla_plazos() -> dict:
    """Mediana, rango del 80 % y atraso medio esperado por modelo y decimo de riesgo, con su validacion temporal."""
    filas = db.rows(f"with b as ({_BASE}) select tipo, bin, sobreplazo, anio from b where anio <= :b", b=ANIO_CORTE_TABLA + 1)
    tabla, valores = armar_tabla([f for f in filas if f["anio"] < ANIO_CORTE_TABLA])
    # validacion con los anios siguientes, que la tabla no vio
    prueba = [f for f in filas if f["anio"] >= ANIO_CORTE_TABLA]
    dentro = total = 0
    err = []
    cond = {y: [0, 0] for y in PUNTOS_VALIDACION}
    for p in prueba:
        t = _celda(tabla, p["tipo"], p["bin"])
        if not t:
            continue
        sp = float(p["sobreplazo"])
        total += 1
        dentro += t["q10"] <= sp <= t["q90"]
        err.append(abs(sp - t["q50"]))
        for y in PUNTOS_VALIDACION:  # la obra seguia abierta con ese atraso: se estima su termino condicionado
            if sp > y:
                c, _ = condicional(valores, tabla, p["tipo"], p["bin"], y)
                cond[y][0] += 1
                cond[y][1] += c["q10"] <= sp <= c["q90"]
    err.sort()
    return {
        "tabla": tabla,
        "valores": valores,
        "validacion": {
            "obras": total,
            "cobertura": dentro / total if total else None,
            "cobertura_nominal": COBERTURA_NOMINAL,
            "error_mediano_plazo": err[len(err) // 2] if err else None,
            "anios": [ANIO_CORTE_TABLA, ANIO_CORTE_TABLA + 1],
            "condicionada": [{"atraso_transcurrido": y, "obras": n, "cobertura": d / n if n else None}
                             for y, (n, d) in cond.items()],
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


@cacheado
def tabla_avance() -> dict | None:
    """Modelo de termino por avance fisico publicado en la carga (configuracion 'termino_avance'); None si no esta."""
    try:
        return (db.one("select valor from configuracion where clave = 'termino_avance'") or {}).get("valor")
    except Exception:  # noqa: BLE001 - base anterior a la carga que lo publica
        return None


def estimar_por_avance(obra: dict, modelo: dict, avance: float, avance_al: date, activa_al: date | None) -> dict | None:
    """Fecha de termino desde el ultimo avance fisico reportado (ver sato.exante.termino_avance)."""
    from sato.exante.termino_avance import predecir

    plazo, fin = obra.get("plazo_dias"), obra.get("fin_programado")
    if not plazo or not fin or not 0 < avance < 100:
        return None
    ya = max(0, (activa_al - avance_al).days) if activa_al else 0
    p = predecir(modelo["tabla"], avance, avance_al > fin, int(plazo), ya)
    fechas = {k: avance_al + timedelta(days=p[k]) for k in ("q10", "q50", "q90")}
    dias_esperados = max(0, (avance_al + timedelta(days=p["media"]) - fin).days)
    return {
        "termino_probable": fechas["q50"],
        "termino_desde": fechas["q10"],
        "termino_hasta": fechas["q90"],
        "dias_atraso_mediana": max(0, (fechas["q50"] - fin).days),
        "dias_atraso_esperados": dias_esperados,
        "costo_atraso": costo_social(obra.get("costo"), dias_esperados),
        "obras_base": p["n"],
        "condicionado": ya > 0,
        "atraso_transcurrido_dias": max(0, ((activa_al or avance_al) - fin).days),
        "activa_al": activa_al,
        "base": "avance",
        "metodo": "avance",
        "avance_fisico": avance,
        "avance_al": avance_al,
        "faltan_dias": p["q50"] - ya,
    }


def avance_de(ficha: dict | None) -> tuple[float, date] | None:
    """Ultimo % de avance fisico de la ficha de INFOBRAS y el fin del mes al que corresponde."""
    if not ficha or ficha.get("avance_fisico") is None or not ficha.get("mes_avance"):
        return None
    if situacion.fase_de(ficha.get("estado")) not in ("EN_EJECUCION", "PARALIZADA"):
        return None
    return float(ficha["avance_fisico"]), situacion.fin_de_mes(ficha["mes_avance"])


def estimar_obra(f: dict, ficha: dict | None, tp: dict, corte: date | None, obs: date | None) -> dict | None:
    """Usa el avance fisico si la ficha lo trae (mas preciso); si no, la tabla por decimo de riesgo."""
    al = activa_al(ficha, obs)
    av, modelo = avance_de(ficha), tabla_avance()
    if av and modelo:
        e = estimar_por_avance(f, modelo, av[0], av[1], al)
        if e:
            return e
    e = estimar(f, tp["tabla"], corte, tp["valores"], al)
    return {**e, "metodo": "riesgo"} if e else None


def estimar(obra: dict, tabla: dict, corte: date | None, valores: dict | None = None, activa_al: date | None = None) -> dict | None:
    """Fecha probable de termino, dias de atraso y costo del atraso de una obra activa con riesgo vigente.

    Con `valores` y `activa_al` (fecha a la que se sabe que seguia en ejecucion) la estimacion se condiciona al atraso
    ya transcurrido; sin ellos se usa la tabla y el rango se lleva a `corte` si empezaba antes.
    """
    if obra.get("score") is None or not obra.get("plazo_dias") or not obra.get("fin_programado"):
        return None
    plazo, fin, b = int(obra["plazo_dias"]), obra["fin_programado"], min(9, int(obra["score"] * 10))
    c, base = _celda(tabla, obra["modelo"], b), "similares"
    if not c:
        return None
    ya = (activa_al - fin).days / plazo if activa_al else None
    if valores is not None and ya is not None and ya > c["q10"]:
        c, base = condicional(valores, tabla, obra["modelo"], b, ya)
    fechas = {k: fin + timedelta(days=round(plazo * c[k])) for k in ("q10", "q50", "q90")}
    piso = max((x for x in (corte, activa_al) if x), default=None)
    if piso:
        fechas = {k: max(v, piso) for k, v in fechas.items()}
    dias_esperados = plazo * c["atraso_medio"]
    return {
        "termino_probable": fechas["q50"],
        "termino_desde": fechas["q10"],
        "termino_hasta": fechas["q90"],
        "dias_atraso_mediana": max(0, round(plazo * c["q50"])),
        "dias_atraso_esperados": round(dias_esperados),
        "costo_atraso": costo_social(obra.get("costo"), dias_esperados),
        "obras_base": c["n"],
        "condicionado": bool(ya is not None and ya > 0),
        "atraso_transcurrido_dias": max(0, (activa_al - fin).days) if activa_al else 0,
        "activa_al": activa_al,
        "base": base,
    }


def _corte() -> date | None:
    return (db.one("select max(fecha_corte) f from cartera_riesgo") or {}).get("f")


def _obs_end() -> date | None:
    """Fecha de corte de la cartera: a esa fecha las obras ACTIVA seguian en ejecucion."""
    v = ((db.one("select valor from configuracion where clave = 'modelo_cartera'") or {}).get("valor") or {}).get("obs_end")
    try:
        return date.fromisoformat(str(v)[:10]) if v else None
    except ValueError:
        return None


def _ficha_de(f: dict) -> dict | None:
    return f.pop("ficha", None)


def activa_al(ficha: dict | None, obs_end: date | None) -> date | None:
    """Ultima fecha a la que se sabe que la obra seguia en ejecucion: copia de su ficha de INFOBRAS o corte de la cartera."""
    fechas = [obs_end] if obs_end else []
    if ficha and situacion.fase_de(ficha.get("estado")) in ("EN_EJECUCION", "PARALIZADA"):
        for k in ("consultado",):
            if ficha.get(k):
                fechas.append(date.fromisoformat(ficha[k][:10]))
        if ficha.get("mes_avance"):
            fechas.append(situacion.fin_de_mes(ficha["mes_avance"]))
    return max(fechas) if fechas else None


def terminada_segun_infobras(ficha: dict | None) -> bool:
    return bool(ficha) and situacion.fase_de(ficha.get("estado")) == "TERMINADA"


_SEL = """select c.codigo_infobras, c.nombre, c.departamento, c.provincia, c.tipo_obra, c.entidad, c.costo, c.plazo_dias,
                 c.fecha_inicio, c.fin_programado, lr.modelo, lr.score, lr.nivel, g.ficha
          from cartera_obra c join cartera_riesgo_vigente lr on lr.codigo_infobras = c.codigo_infobras
          left join infobras_galeria g on g.codigo_infobras = c.codigo_infobras
          where c.estado_operativo = 'ACTIVA'"""


@router.get("/impacto/metodo")
def metodo():
    t = tabla_plazos()
    return {"tasa_social": TASA_SOCIAL, "fuente_tasa": FUENTE_TASA, "validacion": t["validacion"],
            "tabla": {k: [{"decimo": b, **v} for b, v in sorted(x.items())] for k, x in t["tabla"].items()}}


@cacheado
def _todas(departamento: str | None) -> list[dict]:
    tp, corte, obs = tabla_plazos(), _corte(), _obs_end()
    filas = db.rows(_SEL + " and (cast(:dep as text) is null or c.departamento = :dep)", dep=departamento)
    out = []
    for f in filas:
        ficha = _ficha_de(f)
        if terminada_segun_infobras(ficha):  # INFOBRAS ya la reporta terminada: no hay atraso que anticipar
            continue
        e = estimar_obra(f, ficha, tp, corte, obs)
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
    ficha = _ficha_de(f)
    if terminada_segun_infobras(ficha):
        return {"disponible": False, "motivo": f"INFOBRAS la reporta como {ficha['estado'].lower()}."}
    t = tabla_plazos()
    e = estimar_obra(f, ficha, t, _corte(), _obs_end())
    if not e:
        return {"disponible": False, "motivo": "Faltan el plazo o la fecha de término programada."}
    out = {"disponible": True, **e, "fin_programado": f["fin_programado"], "plazo_dias": f["plazo_dias"],
           "tasa_social": TASA_SOCIAL, "fuente_tasa": FUENTE_TASA, "validacion": t["validacion"]}
    if e["metodo"] == "avance":
        out["validacion_avance"] = (tabla_avance() or {}).get("validacion")
    return out
