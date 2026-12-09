"""Experimentos reproducibles del asistente.

    python -m sato.rag.evaluacion recuperacion     # BM25 vs denso vs híbrido (sin GPU obligatoria)
    python -m sato.rag.evaluacion respuestas       # RAG vs CRAG con el modelo local (GPU)

Recuperación (sin anotación manual). Cada artículo de las tres normas tiene un epígrafe oficial ("Ampliación del plazo
contractual en obras..."). Se indexa el cuerpo de los artículos **sin** su epígrafe y se usa el epígrafe como consulta: el
sistema debe encontrar el artículo al que pertenece. Así la consulta no comparte la línea de título con el documento y se mide
la recuperación semántica real. Se excluyen epígrafes repetidos dentro de una norma (ambiguos) y los de menos de dos palabras
de contenido. La búsqueda se filtra por norma, como en producción cuando se conoce el régimen de la obra.

Respuestas. Dos conjuntos fijos:
  * con respuesta: preguntas construidas con una plantilla a partir de epígrafes de la partición de prueba; la respuesta
    correcta debe citar el artículo de origen;
  * fuera de alcance: preguntas redactadas por el equipo cuya respuesta no está en la normativa de contrataciones
    (`preguntas_fuera_de_alcance.json`); lo correcto es abstenerse.
Los umbrales del CRAG se fijan en la partición de desarrollo; la de prueba no se usa para elegir nada.
"""

from __future__ import annotations

import json
import logging
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

from sato.config import ARTIFACTS
from sato.rag.indice import Indice, tokens

log = logging.getLogger(__name__)
OUT = ARTIFACTS / "rag"
SEMILLA = 20261208
AQUI = Path(__file__).resolve().parent


def consultas_epigrafes() -> pd.DataFrame:
    from sato.rag.corpus import FRAGMENTOS

    df = pd.read_parquet(FRAGMENTOS)
    arts = df[df.articulo != "DC"].drop_duplicates(["norma", "articulo"])[["norma", "articulo", "epigrafe"]]
    arts = arts[arts.epigrafe.map(lambda e: len(tokens(e)) >= 2)]
    rep = arts.groupby(["norma", "epigrafe"]).articulo.transform("count")
    arts = arts[rep == 1].reset_index(drop=True)
    rng = np.random.default_rng(SEMILLA)
    arts["particion"] = np.where(rng.random(len(arts)) < 0.3, "desarrollo", "prueba")
    return arts


def _metricas(rangos: np.ndarray) -> dict:
    """rangos: posición (1..) del artículo correcto o inf si no aparece en los 10 primeros."""
    r = np.asarray(rangos, float)
    return {
        "recall@1": float(np.mean(r <= 1)), "recall@5": float(np.mean(r <= 5)), "recall@10": float(np.mean(r <= 10)),
        "mrr@10": float(np.mean(np.where(r <= 10, 1 / r, 0))),
        "ndcg@10": float(np.mean(np.where(r <= 10, 1 / np.log2(r + 1), 0))),
    }


def _ic_diferencia(a: np.ndarray, b: np.ndarray, n: int = 2000) -> list[float]:
    """IC 95 % por bootstrap pareado de la diferencia de medias (a - b)."""
    rng = np.random.default_rng(SEMILLA)
    idx = rng.integers(0, len(a), (n, len(a)))
    d = a[idx].mean(1) - b[idx].mean(1)
    return [float(np.percentile(d, 2.5)), float(np.percentile(d, 97.5))]


def recuperacion() -> dict:
    from sato.rag.corpus import FRAGMENTOS

    df = pd.read_parquet(FRAGMENTOS)
    t0 = time.perf_counter()
    idx = Indice(df, df["texto"].tolist())  # cuerpo sin epígrafe
    t_idx = time.perf_counter() - t0
    q = consultas_epigrafes()
    resultados, rr = {}, {}
    for modo in ("bm25", "denso", "hibrido"):
        rangos, lat = [], []
        for _, f in q.iterrows():
            t = time.perf_counter()
            res = idx.buscar(f.epigrafe, k=60, modo=modo, mascara=(df.norma == f.norma).to_numpy())
            lat.append((time.perf_counter() - t) * 1000)
            orden = res.drop_duplicates("articulo").articulo.tolist()[:10]
            rangos.append(orden.index(f.articulo) + 1 if f.articulo in orden else np.inf)
        rangos = np.array(rangos)
        rr[modo] = np.where(rangos <= 10, 1 / rangos, 0)
        resultados[modo] = {"global": _metricas(rangos), "latencia_ms_p50": float(np.median(lat)), "latencia_ms_p95": float(np.percentile(lat, 95)),
                            **{f"norma_{n}": _metricas(rangos[(q.norma == n).to_numpy()]) for n in sorted(q.norma.unique())}}
    out = {
        "fecha": time.strftime("%Y-%m-%d %H:%M"),
        "consultas": len(q), "fragmentos": len(df), "segundos_indexacion": round(t_idx, 1),
        "metodo": "epígrafe oficial como consulta contra el cuerpo del artículo sin epígrafe; búsqueda filtrada por norma",
        "resultados": resultados,
        "ic95_mrr_hibrido_menos_bm25": _ic_diferencia(rr["hibrido"], rr["bm25"]),
        "ic95_mrr_hibrido_menos_denso": _ic_diferencia(rr["hibrido"], rr["denso"]),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "evaluacion_recuperacion.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    return out


PLANTILLA = "¿Qué establece la normativa de contrataciones públicas sobre {}?"


def conjunto_respuestas(particion: str, n: int) -> list[dict]:
    q = consultas_epigrafes()
    q = q[(q.particion == particion) & (q.norma != "LGCP")]  # los reglamentos regulan la ejecución de obras
    q = q.sample(min(n, len(q)), random_state=SEMILLA)
    con = [dict(pregunta=PLANTILLA.format(e[0].lower() + e[1:]), norma=nm, articulo=a, tiene_respuesta=True,
                regimen="LEY_32069" if nm == "RLGCP" else "LEY_30225")
           for nm, a, e in q[["norma", "articulo", "epigrafe"]].itertuples(index=False)]
    fuera = json.loads((AQUI / "preguntas_fuera_de_alcance.json").read_text(encoding="utf-8"))[particion]
    sin = [dict(pregunta=p, norma=None, articulo=None, tiene_respuesta=False, regimen=None) for p in fuera]
    return con + sin


def _mcnemar(a: np.ndarray, b: np.ndarray) -> float:
    """p-valor exacto de McNemar para proporciones pareadas."""
    from scipy.stats import binomtest

    n01 = int(np.sum(~a & b))
    n10 = int(np.sum(a & ~b))
    return 1.0 if n01 + n10 == 0 else float(binomtest(n10, n01 + n10, 0.5).pvalue)


def respuestas(particion: str = "prueba", n: int = 60) -> dict:
    from sato.rag import crag

    return _evaluar(crag, ("rag", "crag"), particion, n, sufijo="")


def respuestas_nube(particion: str = "prueba", n: int = 60, pausa_s: float = 4.0) -> dict:
    """Mismo conjunto y métricas con el asistente de la nube (Gemini, solo CRAG). `pausa_s` respeta la cuota por minuto."""
    from sato.rag import nube

    return _evaluar(nube, ("crag",), particion, n, sufijo="_nube", pausa_s=pausa_s)


def _responder_con_reintentos(motor, c: dict, modo: str, esperas: tuple[int, ...] = (30, 90, 180)) -> dict:
    """Reintenta ante errores transitorios del proveedor (sobrecarga, red, cuota por minuto) y luego se rinde."""
    for espera in (*esperas, None):
        try:
            return motor.responder(c["pregunta"], modo=modo, regimen=c["regimen"])
        except RuntimeError as e:
            if espera is None:
                raise
            log.warning("reintento en %s s tras: %s", espera, e)
            time.sleep(espera)
    raise AssertionError("inalcanzable")


def _evaluar(motor, modos: tuple[str, ...], particion: str, n: int, sufijo: str, pausa_s: float = 0.0) -> dict:
    casos = conjunto_respuestas(particion, n)
    # Avance parcial: una caída transitoria del proveedor no obliga a repetir (ni a pagar en cuota) lo ya evaluado
    OUT.mkdir(parents=True, exist_ok=True)
    parcial = OUT / f"parcial_{particion}{sufijo}.jsonl"
    hechas = {}
    if parcial.exists():
        for linea in parcial.read_text(encoding="utf-8").splitlines():
            f = json.loads(linea)
            hechas[(f["modo"], f["pregunta"])] = f
    filas = []
    for modo in modos:
        for c in casos:
            if (modo, c["pregunta"]) in hechas:
                filas.append(hechas[(modo, c["pregunta"])])
                continue
            r = _responder_con_reintentos(motor, c, modo)
            time.sleep(pausa_s)
            citados = {(x["norma"], x["articulo"]) for x in r["citas"]}
            filas.append(dict(
                modo=modo, pregunta=c["pregunta"], tiene_respuesta=c["tiene_respuesta"], abstencion=r["abstencion"],
                cita_correcta=bool(c["tiene_respuesta"] and (c["norma"], c["articulo"]) in citados),
                recuperado_correcto=bool(c["tiene_respuesta"] and any((d["norma"], d["articulo"]) == (c["norma"], c["articulo"]) for d in r["fuentes"])),
                citas_invalidas=r.get("verificacion", {}).get("citas_invalidas", 0), sin_citas=bool(not r["abstencion"] and not r["citas"]),
                accion=r.get("accion_crag"), latencia_s=r.get("latencia_s", 0.0), respuesta=r["respuesta"],
            ))
            with parcial.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps(filas[-1], ensure_ascii=False) + "\n")
    d = pd.DataFrame(filas)
    OUT.mkdir(parents=True, exist_ok=True)
    d.to_json(OUT / f"respuestas_{particion}{sufijo}.jsonl", orient="records", lines=True, force_ascii=False)
    res = {}
    for modo, g in d.groupby("modo"):
        con, sin = g[g.tiene_respuesta], g[~g.tiene_respuesta]
        res[modo] = {
            "preguntas_con_respuesta": len(con), "preguntas_fuera_de_alcance": len(sin),
            "cita_el_articulo_correcto": float(con.cita_correcta.mean()),
            "articulo_correcto_entre_fuentes": float(con.recuperado_correcto.mean()),
            "abstencion_indebida": float(con.abstencion.mean()),
            "abstencion_correcta_fuera_de_alcance": float(sin.abstencion.mean()),
            "respuestas_sin_fundamento": float((~g.abstencion & (g.sin_citas | (g.citas_invalidas > 0))).mean()),
            "latencia_s_p50": float(g.latencia_s.median()), "latencia_s_p95": float(g.latencia_s.quantile(0.95)),
        }
    acierto = {}
    for modo in modos:
        g = d[d.modo == modo].reset_index(drop=True)
        acierto[modo] = np.where(g.tiene_respuesta, g.cita_correcta, g.abstencion).astype(bool)
    out = {"fecha": time.strftime("%Y-%m-%d %H:%M"), "particion": particion, "resultados": res,
           "acierto_global": {m: float(a.mean()) for m, a in acierto.items()},
           "modelo": motor.descripcion_modelo()}
    if {"rag", "crag"} <= acierto.keys():
        out["mcnemar_p_acierto_global"] = _mcnemar(acierto["crag"], acierto["rag"])
    (OUT / f"evaluacion_respuestas_{particion}{sufijo}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    return out


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    paso = sys.argv[1] if len(sys.argv) > 1 else "recuperacion"
    if paso == "recuperacion":
        r = recuperacion()
    elif paso == "nube":
        r = respuestas_nube(sys.argv[2] if len(sys.argv) > 2 else "prueba", int(sys.argv[3]) if len(sys.argv) > 3 else 60)
    else:
        r = respuestas(sys.argv[2] if len(sys.argv) > 2 else "prueba", int(sys.argv[3]) if len(sys.argv) > 3 else 60)
    print(json.dumps(r, ensure_ascii=False, indent=1))
