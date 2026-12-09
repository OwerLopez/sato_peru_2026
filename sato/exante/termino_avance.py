"""Tiempo que le falta a una obra en ejecucion para terminar, segun su avance fisico reportado.

    python -m sato.exante.termino_avance [--comparar]

Pregunta: una obra reporta X % de avance fisico en un mes dado, ¿cuantos dias mas tardara en terminar?

Datos (todos abiertos):
  * Avance fisico mensual: el "estado situacional" que cada entidad registra en el Seguimiento de Inversiones del MEF
    (texto libre del tipo "el avance fisico se encuentra en 79.01 %"; se extrae el porcentaje con una expresion regular).
  * Fin real, inicio y plazo: el dato abierto de INFOBRAS (obras ya terminadas, una sola obra por CUI).
  Cada par (obra terminada, mes con avance reportado antes de su fin) es una observacion: avance, si el plazo original ya
  habia vencido en ese mes y los dias que realmente faltaban (fin real - fin del mes reportado).

Modelo: tabla de la distribucion empirica de (dias restantes / plazo) por banda de avance (0-25, 25-50, 50-75, 75-90,
90-97 y 97-100 %) y por plazo vencido o no. La mediana y los percentiles 10 y 90 dan la fecha probable y el rango del
80 %. Si se sabe que la obra seguia en ejecucion despues del mes del avance (p. ej. la ficha se consulto meses despues),
la distribucion se condiciona a las obras que tambien siguieron abiertas ese tiempo.

Por que asi (comparado con datos que el ajuste no vio, observaciones de 2022 a 2024; `--comparar` lo recalcula):
  * Proyectar el ritmo promedio (lineal) se equivoca en ambos extremos: con poco avance exagera lo que falta y con mucho
    avance lo subestima (el ultimo tramo, con pruebas, observaciones y recepcion, suele tomar meses).
  * La tabla por decimo de riesgo (sin avance) ignora cuanto falta de la obra.
  * Un modelo de boosting por cuantiles con las mismas variables no mejora a esta tabla en error ni en cobertura, y la
    tabla se puede auditar celda por celda.
Validacion: ajuste con observaciones hasta 2021, prueba con 2022 en adelante; se publican el error mediano en dias, la
cobertura del rango del 80 % y su ancho, en total y por banda.
"""

from __future__ import annotations

import argparse
import json
import logging
import re
from pathlib import Path
from typing import TYPE_CHECKING

import numpy as np

if TYPE_CHECKING:  # la API solo usa predecir(); pandas se carga al construir o validar la tabla
    import pandas as pd

from sato.config import ARTIFACTS, STAGING

log = logging.getLogger(__name__)

BANDAS = (0, 25, 50, 75, 90, 97, 100)
ANIO_PRUEBA = 2022
MIN_CELDA = 30
GRILLA = np.linspace(0, 1, 101)  # cuantiles guardados por celda (permiten condicionar sin los datos crudos)
OUT = ARTIFACTS / "cartera" / "termino_avance.json"
_AVANCE = re.compile(
    r"avance\s+f.{1,2}sico(?:\s+(?:acumulado|ejecutado|real|de\s+(?:la\s+)?(?:obra|ejecuci.{1,2}n)))*[^0-9%]{0,40}?"
    r"(\d{1,3}(?:[.,]\d{1,2})?)\s*%", re.I)  # el texto del MEF trae tildes danadas: "F�SICO"


def extraer_avance(texto: pd.Series) -> pd.Series:
    import pandas as pd

    v = pd.to_numeric(texto.str.extract(_AVANCE, expand=False).str.replace(",", "."), errors="coerce")
    return v.where(v.between(0, 100))


def observaciones(mef: pd.DataFrame | None = None) -> pd.DataFrame:
    """Avance fisico mensual por CUI (ultimo registro del mes), entre 0,5 y 99,5 %."""
    import pandas as pd

    if mef is None:
        mef = pd.read_parquet(STAGING / "mef_estado_situacional.parquet", columns=["cui", "descripcion", "periodo", "fecha_registro"])
    d = mef.assign(avance=extraer_avance(mef["descripcion"]))
    d = d[d["avance"].between(0.5, 99.5) & d["periodo"].between(201701, 210012)]
    d = d.assign(obs=pd.to_datetime(d["periodo"].astype(int).astype(str) + "01", format="%Y%m%d") + pd.offsets.MonthEnd(0))
    return d.sort_values("fecha_registro").groupby(["cui", "obs"], as_index=False)[["avance"]].last()


def panel(obs: pd.DataFrame, obras: pd.DataFrame) -> pd.DataFrame:
    """Une el avance mensual con las obras terminadas: dias que realmente faltaban desde cada mes reportado."""
    import pandas as pd

    o = obras.rename(columns={"codigo_unico_de_inversion": "cui", "fecha_de_inicio_de_obra": "inicio", "plazo_de_ejecucion_en_dias": "plazo",
                              "fecha_de_finalizacion_real": "fin_real"})[["cui", "inicio", "plazo", "fin_prog", "fin_real"]]
    o = o[o["fin_real"].notna() & (o["plazo"] > 0) & o["cui"].notna()]
    o = o.assign(cui=o["cui"].astype(str))
    o = o[~o["cui"].duplicated(keep=False)]  # un CUI con varias obras no permite saber a cual se refiere el avance
    x = obs.assign(cui=obs["cui"].astype(str)).merge(o, on="cui")
    x = x[(x["obs"] > x["inicio"] + pd.Timedelta(days=30)) & (x["obs"] < x["fin_real"])].copy()
    x["restante"] = (x["fin_real"] - x["obs"]).dt.days
    x["r"] = x["restante"] / x["plazo"]
    x["vencida"] = x["obs"] > x["fin_prog"]
    x["banda"] = banda(x["avance"])
    x["anio"] = x["obs"].dt.year
    x["lineal"] = (100 - x["avance"]) / x["avance"] * (x["obs"] - x["inicio"]).dt.days
    return x


def banda(avance) -> np.ndarray:
    return np.clip(np.searchsorted(BANDAS, np.asarray(avance, dtype=float), side="left") - 1, 0, len(BANDAS) - 2)


def ajustar(x: pd.DataFrame) -> dict:
    """Cuantiles de (dias restantes / plazo) por banda y plazo vencido; con pocas obras, solo por banda o en total."""
    celdas = {}
    for (b, v), g in x.groupby(["banda", "vencida"]):
        if len(g) >= MIN_CELDA:
            celdas[f"{b}|{int(v)}"] = _celda(g)
    for b, g in x.groupby("banda"):
        celdas[f"{b}|*"] = _celda(g)
    celdas["*"] = _celda(x)
    return celdas


def _celda(g: pd.DataFrame) -> dict:
    return {"n": len(g), "obras": int(g["cui"].nunique()), "q": np.quantile(g["r"], GRILLA).round(5).tolist(),
            "media": round(float(g["r"].mean()), 5)}


def celda(tabla: dict, avance: float, vencida: bool) -> dict:
    b = int(banda([avance])[0])
    return tabla.get(f"{b}|{int(vencida)}") or tabla.get(f"{b}|*") or tabla["*"]


def cuantiles(c: dict, ya: float = 0.0, ps=(0.1, 0.5, 0.9)) -> tuple[list[float], float]:
    """Cuantiles (y media) de r condicionados a r > ya, interpolando la grilla de cuantiles guardada."""
    q = np.asarray(c["q"])
    p0 = float(np.interp(ya, q, GRILLA)) if ya > q[0] else 0.0
    if p0 >= 0.99:  # mas alla de casi todo lo observado: se usa el ultimo 1 % de la distribucion
        p0 = 0.99
    out = [float(np.interp(p0 + p * (1 - p0), GRILLA, q)) for p in ps]
    grid = np.linspace(p0, 1, 50)
    return [max(v, ya) for v in out], float(np.interp(grid, GRILLA, q).mean())


def predecir(tabla: dict, avance: float, vencida: bool, plazo: int, ya_dias: int = 0) -> dict:
    """Dias que faltan desde el mes del avance: mediana, rango del 80 % y media (condicionados a seguir abierta ya_dias)."""
    c = celda(tabla, avance, vencida)
    (q10, q50, q90), media = cuantiles(c, max(0, ya_dias) / plazo)
    return {"q10": round(plazo * q10), "q50": round(plazo * q50), "q90": round(plazo * q90), "media": round(plazo * media), "n": c["n"]}


def validar(tr: pd.DataFrame, te: pd.DataFrame) -> dict:
    t = ajustar(tr)
    p = np.array([[*predecir(t, a, v, pl).values()][:3] for a, v, pl in zip(te["avance"], te["vencida"], te["plazo"], strict=True)], float)
    real = te["restante"].to_numpy()

    def met(q10, q50, q90, m=slice(None)):
        return {"observaciones": int(np.size(real[m])), "error_mediano_dias": round(float(np.median(np.abs(q50[m] - real[m])))),
                "cobertura": round(float(((real[m] >= q10[m]) & (real[m] <= q90[m])).mean()), 3),
                "ancho_mediano_dias": round(float(np.median(q90[m] - q10[m])))}

    lin = te["lineal"].to_numpy()
    out = {"tabla": met(p[:, 0], p[:, 1], p[:, 2]), "ritmo_lineal": met(lin, lin, lin), "por_banda": []}
    bt = te["banda"].to_numpy()
    for b in range(len(BANDAS) - 1):
        m = bt == b
        if m.sum():
            out["por_banda"].append({"banda": f"{BANDAS[b]}-{BANDAS[b + 1]} %", **met(p[:, 0], p[:, 1], p[:, 2], m),
                                     "error_lineal_dias": round(float(np.median(np.abs(lin[m] - real[m]))))})
    return out


def build(out: Path = OUT) -> dict:
    from sato.exante import dataset

    x = panel(observaciones(), dataset._base())
    tr, te = x[x["anio"] < ANIO_PRUEBA], x[x["anio"] >= ANIO_PRUEBA]
    if len(tr) < 1000 or len(te) < 200:
        raise RuntimeError(f"Muy pocas observaciones de avance para el modelo de termino ({len(tr)} ajuste, {len(te)} prueba)")
    res = {
        "metodo": "cuantiles empiricos de dias restantes / plazo por banda de avance fisico y plazo vencido",
        "bandas": list(BANDAS),
        "fuentes": ["MEF - Seguimiento de inversiones, estado situacional (avance fisico mensual)", "Contraloria - INFOBRAS (fin real, inicio, plazo)"],
        "observaciones": len(x), "obras": int(x["cui"].nunique()),
        "periodo": [str(x["obs"].min().date()), str(x["obs"].max().date())],
        "validacion": {"ajuste_hasta": ANIO_PRUEBA - 1, "prueba_desde": ANIO_PRUEBA, **validar(tr, te)},
        "tabla": ajustar(x),  # la tabla publicada usa todas las observaciones; la validacion, solo las anteriores
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    v = res["validacion"]
    log.info("termino por avance: %s observaciones de %s obras; prueba %s: error mediano %s d (lineal %s d), cobertura %s",
             res["observaciones"], res["obras"], v["tabla"]["observaciones"], v["tabla"]["error_mediano_dias"],
             v["ritmo_lineal"]["error_mediano_dias"], v["tabla"]["cobertura"])
    return res


def comparar(x: pd.DataFrame | None = None) -> pd.DataFrame:
    """Compara en la prueba la tabla por avance, el ritmo lineal, boosting por cuantiles y la tabla por decimo de riesgo."""
    import lightgbm as lgb
    import pandas as pd

    from sato.api import db
    from sato.api.routes import impacto
    from sato.exante import dataset

    if x is None:
        x = panel(observaciones(), dataset._base())
    tr, te = x[x["anio"] < ANIO_PRUEBA], x[x["anio"] >= ANIO_PRUEBA].copy()
    real = te["restante"].to_numpy()
    filas = []

    def fila(nombre, q10, q50, q90, m=None):
        m = np.ones(len(real), bool) if m is None else m
        filas.append({"metodo": nombre, "observaciones": int(m.sum()), "error_mediano_dias": float(np.median(np.abs(q50[m] - real[m]))),
                      "cobertura_80": float(((real[m] >= q10[m]) & (real[m] <= q90[m])).mean()), "ancho_mediano_dias": float(np.median(q90[m] - q10[m]))})

    t = ajustar(tr)
    p = np.array([[*predecir(t, a, v, pl).values()][:3] for a, v, pl in zip(te["avance"], te["vencida"], te["plazo"], strict=True)], float)
    fila("tabla por avance (publicada)", p[:, 0], p[:, 1], p[:, 2])
    lin = te["lineal"].to_numpy()
    fila("ritmo lineal", lin, lin, lin)

    def feats(d):
        return pd.DataFrame({"avance": d["avance"], "transcurrido": (d["obs"] - d["inicio"]).dt.days / d["plazo"], "log_plazo": np.log(d["plazo"]),
                             "vencida": d["vencida"].astype(int), "atraso": ((d["obs"] - d["fin_prog"]).dt.days / d["plazo"]).clip(lower=0)})
    qs = {}
    for a in (0.1, 0.5, 0.9):
        mdl = lgb.LGBMRegressor(objective="quantile", alpha=a, n_estimators=300, learning_rate=0.03, num_leaves=15, min_child_samples=40, verbose=-1)
        mdl.fit(feats(tr), np.log1p(tr["restante"]))
        qs[a] = np.expm1(mdl.predict(feats(te)))
    fila("boosting por cuantiles", qs[0.1], qs[0.5], qs[0.9])

    # tabla por decimo de riesgo (sin avance), condicionada al atraso ya transcurrido, ajustada con estimaciones hasta 2022
    rows = db.rows(f"with b as ({impacto._BASE}) select * from b where anio < {impacto.ANIO_CORTE_TABLA}")
    tabla, valores = impacto.armar_tabla(rows)
    sc = {r["cui"]: r["score"] for r in db.rows("""select c.cui, r.score from cartera_riesgo r join cartera_obra c using (codigo_infobras)
                                                   where r.tipo = 'inicio'""")}
    q = np.full((len(te), 3), np.nan)
    for i, f in enumerate(te.itertuples()):
        s = sc.get(f.cui)
        if s is None:
            continue
        b = min(9, int(s * 10))
        c0 = impacto._celda(tabla, "inicio", b)
        ya = (f.obs - f.fin_prog).days / f.plazo
        c = impacto.condicional(valores, tabla, "inicio", b, ya)[0] if c0 and ya > c0["q10"] else c0
        if c:
            q[i] = [max(0, (f.fin_prog + pd.Timedelta(days=round(f.plazo * c[k])) - f.obs).days) for k in ("q10", "q50", "q90")]
    m = ~np.isnan(q[:, 1])
    fila("decimo de riesgo, sin avance", q[:, 0], q[:, 1], q[:, 2], m)
    fila("tabla por avance (mismas obs.)", p[:, 0], p[:, 1], p[:, 2], m)
    return pd.DataFrame(filas)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("--comparar", action="store_true")
    if ap.parse_args().comparar:
        print(comparar().round(3).to_string(index=False))
    else:
        build()
