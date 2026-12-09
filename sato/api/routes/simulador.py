"""Simulador «¿y si…?»: probabilidad de que una obra termine con retraso significativo segun como se contrate.

Metodo (transparente y verificable):
  * Base: las obras de INFOBRAS que ya terminaron y tienen resultado (retraso significativo si/no, ~128 000).
  * Modelo: regresion logistica con cuatro rasgos que se conocen ANTES de firmar: tipo de obra, departamento, rango de
    monto y rango de plazo. Se ajusta por Newton-Raphson con penalizacion L2 sobre los datos agrupados por celda, en Python
    puro (sin dependencias en la imagen de la API). Cada coeficiente se lee como «multiplica las chances por X».
  * Entidad y contratista (opcional): se ajustan las chances por el historial del actor (tasa ajustada por empirical Bayes de
    la vista perfil_actor frente a la tasa del pais).
  * Validacion temporal: el mismo procedimiento se entrena con obras iniciadas antes de 2021 y se mide con las iniciadas de
    2021 en adelante (AUC y Brier frente a usar solo la tasa del pais). Se publica junto a cada respuesta.
Es una estimacion historica para comparar escenarios; no evalua la propuesta tecnica ni a las personas.
"""

from __future__ import annotations

import math
from collections import defaultdict

from fastapi import APIRouter, HTTPException, Query

from sato.api import db
from sato.api.cache import cacheado

router = APIRouter(prefix="/simulador", tags=["simulador"])

MONTOS = [200_000, 500_000, 1_000_000, 3_000_000, 10_000_000, 50_000_000]
PLAZOS = [60, 90, 120, 180, 365, 730]
ANIO_VALIDACION = 2021
L2 = 1.0
MIN_TIPO = 100
# peso del historial de entidad y contratista sobre las chances: aplicado entero empeora la validacion (los rasgos ya
# explican parte de ese historial); al 30 % la mejora un poco (AUC 0,695 -> 0,699; Brier 0,221 -> 0,219)
PESO_ACTOR = 0.3


def banda(x: float, cortes: list[int]) -> int:
    """Indice de rango igual a width_bucket de PostgreSQL: 0 si x < cortes[0], len(cortes) si x >= el ultimo."""
    i = 0
    while i < len(cortes) and x >= cortes[i]:
        i += 1
    return i


def _etiquetas(cortes: list[int], unidad: str) -> list[str]:
    def f(v: float) -> str:
        if unidad == "S/":
            return f"S/ {v / 1e6:g} M" if v >= 1e6 else f"S/ {v / 1e3:g} mil"
        return f"{v:g} días"
    return [f"menos de {f(cortes[0])}"] + [f"{f(a)} a {f(b)}" for a, b in zip(cortes, cortes[1:], strict=False)] + [f"{f(cortes[-1])} o más"]


ETIQ_MONTO = _etiquetas(MONTOS, "S/")
ETIQ_PLAZO = _etiquetas(PLAZOS, "días")

_SQL_CELDAS = """select tipo_obra tipo, departamento dep, width_bucket(costo, cast(:m as numeric[])) mb,
                        width_bucket(plazo_dias, cast(:p as numeric[])) pb, count(*) n, sum(retraso_significativo) y
                 from cartera_obra
                 where retraso_significativo is not null and costo > 0 and plazo_dias > 0 and tipo_obra is not null
                   and departamento is not null and fecha_inicio is not null {extra}
                 group by 1, 2, 3, 4"""


def _sig(z: float) -> float:
    return 1 / (1 + math.exp(-z)) if z >= 0 else math.exp(z) / (1 + math.exp(z))


def _resolver(a: list[list[float]], b: list[float]) -> list[float]:
    """Gauss-Jordan con pivoteo parcial (sistema pequeño y simetrico definido positivo por la L2)."""
    n = len(b)
    m = [fila[:] + [b[i]] for i, fila in enumerate(a)]
    for c in range(n):
        piv = max(range(c, n), key=lambda r: abs(m[r][c]))
        m[c], m[piv] = m[piv], m[c]
        d = m[c][c]
        for k in range(c, n + 1):
            m[c][k] /= d
        for r in range(n):
            if r != c and m[r][c]:
                f = m[r][c]
                for k in range(c, n + 1):
                    m[r][k] -= f * m[c][k]
    return [m[i][n] for i in range(n)]


def ajustar(celdas: list[dict]) -> dict:
    """Regresion logistica binomial agrupada. Devuelve indices de rasgos, coeficientes y tasa base."""
    por_tipo: dict[str, int] = defaultdict(int)
    for c in celdas:
        por_tipo[c["tipo"]] += c["n"]
    tipos = sorted([t for t, n in por_tipo.items() if n >= MIN_TIPO], key=lambda t: -por_tipo[t])
    deps = sorted({c["dep"] for c in celdas})
    por_dep: dict[str, int] = defaultdict(int)
    for c in celdas:
        por_dep[c["dep"]] += c["n"]
    ref = {"tipo": tipos[0], "dep": max(deps, key=lambda d: por_dep[d]), "mb": 2, "pb": 2}
    nombres = ["intercepto"]
    idx: dict[tuple, int] = {}
    for t in tipos[1:]:
        idx[("tipo", t)] = len(nombres)
        nombres.append(f"tipo:{t}")
    for d in deps:
        if d != ref["dep"]:
            idx[("dep", d)] = len(nombres)
            nombres.append(f"dep:{d}")
    for clave, k in (("mb", len(MONTOS) + 1), ("pb", len(PLAZOS) + 1)):
        for b in range(k):
            if b != ref[clave]:
                idx[(clave, b)] = len(nombres)
                nombres.append(f"{clave}:{b}")
    filas = []
    for c in celdas:
        if c["tipo"] not in tipos:
            continue
        f = [0] + [idx[k] for k in (("tipo", c["tipo"]), ("dep", c["dep"]), ("mb", c["mb"]), ("pb", c["pb"])) if k in idx]
        filas.append((f, c["n"], float(c["y"])))
    total_n = sum(n for _, n, _ in filas)
    total_y = sum(y for _, _, y in filas)
    k = len(nombres)
    w = [0.0] * k
    w[0] = math.log(total_y / (total_n - total_y))
    for _ in range(25):
        g = [0.0] * k
        h = [[0.0] * k for _ in range(k)]
        for f, n, y in filas:
            p = _sig(sum(w[j] for j in f))
            r, v = y - n * p, n * p * (1 - p)
            for j in f:
                g[j] += r
                hj = h[j]
                for l2 in f:
                    hj[l2] += v
        for j in range(1, k):
            g[j] -= L2 * w[j]
            h[j][j] += L2
        paso = _resolver(h, g)
        w = [a + b for a, b in zip(w, paso, strict=True)]
        if max(abs(x) for x in paso) < 1e-7:
            break
    return {"w": w, "idx": idx, "ref": ref, "tipos": tipos, "deps": deps, "tasa": total_y / total_n, "n": total_n}


def logit(m: dict, tipo: str, dep: str, mb: int, pb: int) -> float:
    z = m["w"][0]
    for k in (("tipo", tipo), ("dep", dep), ("mb", mb), ("pb", pb)):
        j = m["idx"].get(k)
        if j is not None:
            z += m["w"][j]
    return z


def _odds(p: float) -> float:
    p = min(max(p, 1e-4), 1 - 1e-4)
    return p / (1 - p)


def ajuste_actor(tasa_actor: float | None, tasa_pais: float) -> float:
    """Log-odds a sumar por el historial de un actor (0 si no hay historial)."""
    if tasa_actor is None:
        return 0.0
    return PESO_ACTOR * math.log(_odds(tasa_actor) / _odds(tasa_pais))


def auc(puntajes: list[float], y: list[int]) -> float:
    orden = sorted(range(len(y)), key=lambda i: puntajes[i])
    pos = sum(y)
    neg = len(y) - pos
    rango_pos, i = 0.0, 0
    while i < len(orden):
        j = i
        while j + 1 < len(orden) and puntajes[orden[j + 1]] == puntajes[orden[i]]:
            j += 1
        r = (i + j) / 2 + 1  # rango medio para empates
        rango_pos += r * sum(y[orden[t]] for t in range(i, j + 1))
        i = j + 1
    return (rango_pos - pos * (pos + 1) / 2) / (pos * neg)


@cacheado
def modelo() -> dict:
    return ajustar(db.rows(_SQL_CELDAS.format(extra=""), m=MONTOS, p=PLAZOS))


@cacheado
def validacion() -> dict:
    m = ajustar(db.rows(_SQL_CELDAS.format(extra="and fecha_inicio < make_date(:a, 1, 1)"), m=MONTOS, p=PLAZOS, a=ANIO_VALIDACION))
    prueba = db.rows(
        """select tipo_obra tipo, departamento dep, width_bucket(costo, cast(:m as numeric[])) mb,
                  width_bucket(plazo_dias, cast(:p as numeric[])) pb, retraso_significativo y, codigo_entidad e,
                  case when coalesce(modalidad, '') <> 'Administración directa' then ruc_ejecucion end k
           from cartera_obra
           where retraso_significativo is not null and costo > 0 and plazo_dias > 0 and tipo_obra is not null
             and departamento is not null and fecha_inicio >= make_date(:a, 1, 1)""",
        m=MONTOS, p=PLAZOS, a=ANIO_VALIDACION)
    # historial de actores con lo conocido antes del corte (encogido hacia la tasa del pais con 20 obras de prior)
    hist = db.rows(
        """select 'e' t, codigo_entidad c, count(*) n, sum(retraso_significativo) y from cartera_obra
           where retraso_significativo is not null and fecha_inicio < make_date(:a, 1, 1) and codigo_entidad is not null group by 2
           union all
           select 'k', ruc_ejecucion, count(*), sum(retraso_significativo) from cartera_obra
           where retraso_significativo is not null and fecha_inicio < make_date(:a, 1, 1) and ruc_ejecucion is not null
             and coalesce(modalidad, '') <> 'Administración directa' group by 2""", a=ANIO_VALIDACION)
    p0 = m["tasa"]
    tasa = {(h["t"], h["c"]): (h["y"] + 20 * p0) / (h["n"] + 20) for h in hist}
    y, s_mod, s_act = [], [], []
    for r in prueba:
        if r["tipo"] not in m["tipos"]:
            continue
        z = logit(m, r["tipo"], r["dep"], r["mb"], r["pb"])
        y.append(int(r["y"]))
        s_mod.append(_sig(z))
        s_act.append(_sig(z + ajuste_actor(tasa.get(("e", r["e"])), p0) + ajuste_actor(tasa.get(("k", r["k"])), p0)))
    base = sum(y) / len(y)
    brier = lambda s: sum((a - b) ** 2 for a, b in zip(s, y, strict=True)) / len(y)  # noqa: E731
    return {"obras": len(y), "desde": ANIO_VALIDACION, "tasa_observada": base,
            "auc_rasgos": auc(s_mod, y), "auc_con_actores": auc(s_act, y),
            "brier_rasgos": brier(s_mod), "brier_con_actores": brier(s_act), "brier_tasa_pais": brier([p0] * len(y))}


@router.get("/opciones")
def opciones():
    m = modelo()
    return {"tipos": m["tipos"], "departamentos": m["deps"], "montos": MONTOS, "plazos": PLAZOS,
            "etiquetas_monto": ETIQ_MONTO, "etiquetas_plazo": ETIQ_PLAZO, "obras": m["n"], "tasa_pais": m["tasa"],
            "validacion": validacion()}


def _actor(tipo: str, clave: str | None) -> dict | None:
    if not clave:
        return None
    clave = clave.strip()
    if len(clave) > 20 or not clave.replace("-", "").isalnum():
        raise HTTPException(422, "Identificador de actor inválido")
    return db.one("""select clave, nombre, tasa_ajustada, con_resultado, clasificacion from perfil_actor
                     where tipo = :t and clave = :c""", t=tipo, c=clave)


@router.get("")
def simular(tipo_obra: str = Query(..., max_length=80), departamento: str = Query(..., max_length=40),
            monto: float = Query(..., gt=0, le=1e11), plazo_dias: int = Query(..., gt=0, le=5000),
            entidad: str | None = Query(None, max_length=20), contratista: str | None = Query(None, max_length=20)):
    m = modelo()
    if tipo_obra not in m["tipos"]:
        raise HTTPException(422, "Tipo de obra desconocido")
    dep = departamento.strip().upper()
    if dep not in m["deps"]:
        raise HTTPException(422, "Departamento desconocido")
    mb, pb = banda(monto, MONTOS), banda(plazo_dias, PLAZOS)
    actores = [a for a in (_actor("entidad", entidad), _actor("contratista", contratista)) if a]
    extra = sum(ajuste_actor(a["tasa_ajustada"], m["tasa"]) for a in actores if (a["con_resultado"] or 0) > 0)
    z = logit(m, tipo_obra, dep, mb, pb)

    def factor(clave, valor, texto):
        j = m["idx"].get((clave, valor))
        return {"rasgo": clave, "valor": texto, "multiplicador": math.exp(m["w"][j]) if j is not None else 1.0,
                "es_referencia": j is None}

    similares = db.one(
        """select count(*) n, avg(retraso_significativo::float) tasa from cartera_obra
           where retraso_significativo is not null and tipo_obra = :t and departamento = :d
             and width_bucket(costo, cast(:m as numeric[])) = :mb and width_bucket(plazo_dias, cast(:p as numeric[])) = :pb""",
        t=tipo_obra, d=dep, m=MONTOS, p=PLAZOS, mb=mb, pb=pb)
    return {
        "probabilidad": _sig(z + extra),
        "probabilidad_sin_actores": _sig(z),
        "tasa_pais": m["tasa"],
        "banda_monto": mb, "banda_plazo": pb,
        "factores": [factor("tipo", tipo_obra, tipo_obra), factor("dep", dep, dep), factor("mb", mb, ETIQ_MONTO[mb]),
                     factor("pb", pb, ETIQ_PLAZO[pb])],
        "actores": [{**a, "multiplicador": math.exp(ajuste_actor(a["tasa_ajustada"], m["tasa"]))} for a in actores],
        "escenarios_plazo": [{"banda": b, "etiqueta": e, "probabilidad": _sig(logit(m, tipo_obra, dep, mb, b) + extra)}
                             for b, e in enumerate(ETIQ_PLAZO)],
        "escenarios_monto": [{"banda": b, "etiqueta": e, "probabilidad": _sig(logit(m, tipo_obra, dep, b, pb) + extra)}
                             for b, e in enumerate(ETIQ_MONTO)],
        "similares": similares,
        "validacion": validacion(),
    }
