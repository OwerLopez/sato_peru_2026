"""Respuestas fundamentadas: RAG convencional y CRAG (Corrective Retrieval Augmented Generation).

RAG (Lewis et al., NeurIPS 2020): recuperar los k fragmentos más parecidos y generar con ellos.

CRAG (Yan et al., arXiv:2401.15884; Findings of AACL 2026), adaptado a un dominio cerrado y sin búsqueda web:
  1. Recuperación híbrida de candidatos (normativa del régimen de la obra y, si se indica una obra, sus asientos).
  2. Evaluador de recuperación: el LLM local puntúa cada candidato con P(«Sí») a "¿ayuda a responder?".
  3. Acción según el mejor puntaje:
       CORRECTA   (máx ≥ ALTO): se conservan los candidatos con puntaje ≥ BAJO;
       AMBIGUA    (BAJO ≤ máx < ALTO): se reescribe la consulta con terminología normativa y se combinan ambos resultados;
       INCORRECTA (máx < BAJO): se reescribe y se vuelve a recuperar; si sigue sin evidencia, se ABSTIENE.
     El CRAG original recurre a la web en el caso incorrecto; aquí no, porque la respuesta debe apoyarse solo en fuentes
     oficiales verificables.
  4. Refinamiento: los fragmentos conservados se dividen en tiras y se descartan las tiras irrelevantes.
  5. Generación con citas [n] y verificación posterior: una respuesta sin citas o con citas a fuentes inexistentes se
     reemplaza por la abstención.

Seguridad (OWASP Top 10 for LLM Applications, LLM01/LLM06): los asientos los escriben contratistas y supervisores, así que son
texto no confiable. Se delimitan como datos, se neutralizan los delimitadores y se instruye al modelo a ignorar órdenes dentro
de ellos. El asistente no tiene herramientas ni acceso de escritura: lo peor que una inyección puede lograr es una respuesta,
que igual pasa por la verificación de citas.
"""

from __future__ import annotations

import logging
import re
import time
from functools import lru_cache

import numpy as np
import pandas as pd

from sato.rag import llm
from sato.rag.comun import (  # noqa: F401  (se reexportan: la API pública de crag no cambia)
    ABSTENCION,
    ALCANCE,
    ALTO,
    BAJO,
    FUERA_DE_ALCANCE,
    K_CANDIDATOS,
    K_CONTEXTO,
    K_RAG,
    LEY_30225,
    LEY_32069,
    MAX_PREGUNTA,
    NO_HAY,
    SISTEMA,
    _bloque,
    _db,
    _limpiar,
    _prompt,
    contexto_obra,
    fuente_explicacion,
    verificar,
)
from sato.rag.indice import Indice, indice_normativa

log = logging.getLogger(__name__)
def asientos_obra(cuaderno_id: str, limite: int = 2000) -> pd.DataFrame:
    from sato.api import lake

    r = lake.asientos_recientes(cuaderno_id, limite)
    df = pd.DataFrame(r)
    if df.empty:
        return df
    df["texto"] = (df["titulo"].fillna("") + ". " + df["descripcion"].fillna("")).str.slice(0, 3000)
    return df


# ----------------------------------------------------------------------------------------- recuperación
def _mascara(regimen: str | None) -> np.ndarray | None:
    if not regimen:
        return None
    return (indice_normativa().docs.regimen == regimen).to_numpy()


def _fuente_norma(f: pd.Series) -> dict:
    return dict(tipo="NORMA", id=f["id"], norma=f["norma"], norma_corta=f["norma_corta"], articulo=f["articulo"],
                epigrafe=f["epigrafe"], numeral=f.get("numeral"), url=f["url"], version=f["version"], texto=f["texto"],
                puntaje_recuperacion=float(f["puntaje"]))


def _fuente_asiento(f: pd.Series) -> dict:
    return dict(tipo="ASIENTO", id=f"A{f['id']}", asiento_id=int(f["id"]), nro_asiento=None if pd.isna(f["nro_asiento"]) else int(f["nro_asiento"]),
                fecha=str(f["fecha"]), rol=f["rol"], tipo_asiento=f["tipo"], texto=f["texto"], puntaje_recuperacion=float(f["puntaje"]),
                norma=None, articulo=None)


def recuperar(consulta: str, k: int, regimen: str | None, idx_asientos: Indice | None) -> list[dict]:
    fuentes = [_fuente_norma(f) for _, f in indice_normativa().buscar(consulta, k=k, mascara=_mascara(regimen)).iterrows()]
    if idx_asientos is not None:
        fuentes += [_fuente_asiento(f) for _, f in idx_asientos.buscar(consulta, k=max(3, k // 2)).iterrows()]
    return fuentes


def reescribir(pregunta: str) -> str:
    r = llm.generar([
        {"role": "system", "content": "Reformulas preguntas para buscarlas en la normativa peruana de contrataciones públicas "
                                      "(Ley 32069, su reglamento y el reglamento de la Ley 30225). Devuelve solo la consulta reformulada, "
                                      "en una línea de máximo 25 palabras, con los términos técnicos que usaría la norma."},
        {"role": "user", "content": pregunta},
    ], max_tokens=60)
    return _limpiar(r.splitlines()[0] if r else pregunta, 300)


def _tiras(texto: str, palabras: int = 70) -> list[str]:
    oraciones = re.split(r"(?<=[.;:])\s+(?=[A-ZÁÉÍÓÚÑ0-9(])", texto)
    tiras, actual = [], ""
    for o in oraciones:
        if actual and len((actual + " " + o).split()) > palabras:
            tiras.append(actual)
            actual = o
        else:
            actual = f"{actual} {o}".strip()
    if actual:
        tiras.append(actual)
    return tiras


def refinar(pregunta: str, fuentes: list[dict]) -> list[dict]:
    """Descomponer-recomponer: conserva de cada fuente solo las tiras relevantes (las cortas se conservan completas)."""
    largas = [(i, t) for i, f in enumerate(fuentes) if len(f["texto"].split()) > 120 for t in _tiras(f["texto"])]
    if not largas:
        return fuentes
    s = llm.relevancia(pregunta, [t for _, t in largas])
    conservar: dict[int, list[str]] = {}
    for (i, t), p in zip(largas, s, strict=True):
        if p >= BAJO:
            conservar.setdefault(i, []).append(t)
    out = []
    for i, f in enumerate(fuentes):
        if len(f["texto"].split()) <= 120:
            out.append(f)
        elif i in conservar:
            out.append({**f, "texto": " … ".join(conservar[i]), "refinado": True})
        else:
            out.append({**f, "refinado": True})  # ninguna tira pasó: se conserva completa (el fragmento sí fue relevante)
    return out


def descripcion_modelo() -> dict:
    return {**llm.descripcion(), "embeddings": "paraphrase-multilingual-MiniLM-L12-v2", "umbral_alto": ALTO, "umbral_bajo": BAJO}


@lru_cache(maxsize=64)
def _indice_asientos(cuaderno_id: str, ultimo: str) -> Indice | None:
    df = asientos_obra(cuaderno_id)
    return Indice(df, df["texto"].tolist()) if not df.empty else None


def responder(pregunta: str, modo: str = "crag", regimen: str | None = None, cuaderno_id: str | None = None) -> dict:
    t0 = time.perf_counter()
    pregunta = _limpiar(pregunta, MAX_PREGUNTA)
    obra = contexto_obra(cuaderno_id) if cuaderno_id else None
    if cuaderno_id and obra is None:
        raise LookupError("obra no encontrada")
    regimen = obra["regimen"] if obra else regimen
    idx_a = _indice_asientos(cuaderno_id, str(obra["ultimo_asiento"])) if obra else None
    accion, reescrita, evaluadas = None, None, []
    explicacion = fuente_explicacion(obra) if obra else None

    if modo == "crag" and (p_alcance := llm.en_alcance(pregunta)) < ALCANCE:
        return dict(pregunta=pregunta, modo=modo, respuesta=FUERA_DE_ALCANCE, abstencion=True, citas=[], fuentes=[],
                    candidatos_evaluados=0, accion_crag="FUERA_DE_ALCANCE", consulta_reescrita=None, regimen=regimen,
                    verificacion=dict(citas_validas=[], citas_invalidas=0, soporte_lexico=0.0, prob_alcance=round(p_alcance, 4)),
                    obra={k: obra[k] for k in ("id", "denominacion", "regimen")} if obra else None,
                    latencia_s=round(time.perf_counter() - t0, 2))

    if modo == "rag":
        fuentes = recuperar(pregunta, K_RAG, regimen, idx_a)
    else:
        cand = recuperar(pregunta, K_CANDIDATOS, regimen, idx_a)
        s = llm.relevancia(pregunta, [f["texto"] for f in cand])
        for f, p in zip(cand, s, strict=True):
            f["relevancia"] = round(float(p), 4)
        evaluadas = list(cand)
        mejor = max(s) if s else 0.0
        if mejor >= ALTO:
            accion = "CORRECTA"
            fuentes = [f for f in cand if f["relevancia"] >= BAJO]
        else:
            accion = "AMBIGUA" if mejor >= BAJO else "INCORRECTA"
            reescrita = reescribir(pregunta)
            extra = [f for f in recuperar(reescrita, K_CANDIDATOS, regimen, idx_a) if f["id"] not in {c["id"] for c in cand}]
            s2 = llm.relevancia(pregunta, [f["texto"] for f in extra])
            for f, p in zip(extra, s2, strict=True):
                f["relevancia"] = round(float(p), 4)
            evaluadas += extra
            fuentes = [f for f in cand + extra if f["relevancia"] >= BAJO]
        fuentes = sorted(fuentes, key=lambda f: -f["relevancia"])[:K_CONTEXTO]
        if fuentes:
            fuentes = refinar(pregunta, fuentes)
    if explicacion and fuentes:
        fuentes = [explicacion] + fuentes

    abst_txt = ABSTENCION.format(obra=" ni en el cuaderno de esta obra" if obra else "")
    if not fuentes:
        texto, abstencion, verif = abst_txt, True, dict(citas_validas=[], citas_invalidas=0, soporte_lexico=0.0)
    else:
        texto = llm.generar(_prompt(pregunta, fuentes, obra))
        verif = verificar(texto, fuentes)
        abstencion = NO_HAY in texto
        if abstencion:
            texto = abst_txt
        elif modo == "crag" and (not verif["citas_validas"] or verif["citas_invalidas"]):
            # política CRAG: no se entrega una respuesta que no se pueda verificar contra sus fuentes
            accion = f"{accion}+SIN_CITAS_VERIFICABLES"
            texto, abstencion = abst_txt, True
    citas = [] if abstencion else [{"n": n, **{k: v for k, v in fuentes[n - 1].items() if k != "texto"}} for n in verif["citas_validas"]]
    return dict(
        pregunta=pregunta, modo=modo, respuesta=texto, abstencion=abstencion, citas=citas,
        fuentes=[{k: v for k, v in f.items()} for f in fuentes], candidatos_evaluados=len(evaluadas),
        accion_crag=accion, consulta_reescrita=reescrita, regimen=regimen, verificacion=verif,
        obra={k: obra[k] for k in ("id", "denominacion", "regimen")} if obra else None,
        latencia_s=round(time.perf_counter() - t0, 2),
    )
