"""Recuperación híbrida: BM25 (léxico, con raíces en español) + embeddings densos multilingües, fusionados por rango recíproco.

* BM25 (Robertson y Zaragoza, 2009) capta términos exactos del dominio: "valorización", "ampliación de plazo", números de
  artículo.
* El modelo denso `paraphrase-multilingual-MiniLM-L12-v2` (el mismo que ya usa el pipeline para los asientos) capta
  paráfrasis: "la obra va lenta" ~ "retraso injustificado". Su ventana es de 128 piezas, por eso cada fragmento se representa
  con varias subventanas y su similitud es la máxima entre ellas.
* La fusión por rango recíproco (RRF, Cormack, Clarke y Büttcher, SIGIR 2009) combina ambas listas sin calibrar puntajes.

El índice de la normativa se guarda en data/rag/; el de los asientos de una obra se arma al consultar (mediana de 115 asientos
por obra, percentil 99 de 1 005), porque cambia con cada carga mensual.
"""

from __future__ import annotations

import logging
import re
import unicodedata
from dataclasses import dataclass, field
from functools import lru_cache

import numpy as np
import pandas as pd
from scipy import sparse

log = logging.getLogger(__name__)
MODELO_DENSO = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
RRF_K = 60
SUB_PALABRAS, SUB_PASO = 80, 60

STOP = set("""a al algo algunas algunos ante antes como con contra cual cuales cuando de del desde donde dos e el ella ellas
ellos en entre era es esa esas ese eso esos esta estas este esto estos fue fueron ha han hasta hay la las le les lo los mas me mi
muy ni no nos o otra otras otro otros para pero por que quien se sea segun ser si sin sobre su sus tambien te tiene tienen todo
todos tu un una uno unos y ya cual cuales que como donde cuando debe deben puede pueden dicho dicha dichos dichas cada caso
mismo misma toda todas""".split())


@lru_cache(maxsize=1)
def _stemmer():
    import snowballstemmer

    return snowballstemmer.stemmer("spanish")


def normalizar(t: str) -> str:
    t = unicodedata.normalize("NFKD", t.lower())
    return "".join(c for c in t if not unicodedata.combining(c))


def tokens(t: str) -> list[str]:
    pal = [w for w in re.findall(r"[a-z0-9]+(?:\.[0-9]+)*", normalizar(t)) if w not in STOP and (len(w) > 1 or w.isdigit())]
    return _stemmer().stemWords(pal)


class BM25:
    def __init__(self, textos: list[str], k1: float = 1.2, b: float = 0.75):
        self.k1, self.b = k1, b
        vocab: dict[str, int] = {}
        filas, cols, vals = [], [], []
        largos = np.zeros(len(textos))
        for i, t in enumerate(textos):
            tk = tokens(t)
            largos[i] = len(tk)
            cuenta: dict[int, int] = {}
            for w in tk:
                j = vocab.setdefault(w, len(vocab))
                cuenta[j] = cuenta.get(j, 0) + 1
            for j, c in cuenta.items():
                filas.append(i)
                cols.append(j)
                vals.append(c)
        self.vocab = vocab
        tf = sparse.csr_matrix((vals, (filas, cols)), shape=(len(textos), len(vocab)), dtype=np.float32)
        df = np.bincount(tf.indices, minlength=len(vocab))
        n = len(textos)
        self.idf = np.log(1 + (n - df + 0.5) / (df + 0.5)).astype(np.float32)
        avg = largos.mean() if n else 1.0
        # matriz de pesos BM25 precalculada: puntaje = suma de pesos de los términos de la consulta
        tf = tf.tocoo()
        denom = tf.data + k1 * (1 - b + b * largos[tf.row] / avg)
        w = tf.data * (k1 + 1) / denom * self.idf[tf.col]
        self.W = sparse.csc_matrix((w, (tf.row, tf.col)), shape=tf.shape)

    def puntuar(self, consulta: str) -> np.ndarray:
        idx = [self.vocab[w] for w in set(tokens(consulta)) if w in self.vocab]
        if not idx:
            return np.zeros(self.W.shape[0], dtype=np.float32)
        return np.asarray(self.W[:, idx].sum(axis=1)).ravel()


@lru_cache(maxsize=1)
def modelo_denso():
    import torch
    from sentence_transformers import SentenceTransformer

    return SentenceTransformer(MODELO_DENSO, device="cuda" if torch.cuda.is_available() else "cpu")


def subventanas(t: str) -> list[str]:
    p = t.split()
    if len(p) <= SUB_PALABRAS:
        return [t]
    return [" ".join(p[i:i + SUB_PALABRAS]) for i in range(0, len(p) - SUB_PALABRAS + SUB_PASO, SUB_PASO)]


def embeber(textos: list[str], batch: int = 128) -> np.ndarray:
    return np.asarray(modelo_denso().encode(textos, batch_size=batch, normalize_embeddings=True, show_progress_bar=False), dtype=np.float32)


@dataclass
class Indice:
    docs: pd.DataFrame
    textos: list[str]
    bm25: BM25 = field(init=False)
    E: np.ndarray = field(init=False)  # embeddings de subventanas
    dueno: np.ndarray = field(init=False)  # fragmento al que pertenece cada subventana

    def __post_init__(self):
        self.bm25 = BM25(self.textos)
        subs, dueno = [], []
        for i, t in enumerate(self.textos):
            for s in subventanas(t):
                subs.append(s)
                dueno.append(i)
        self.dueno = np.array(dueno)
        self.E = embeber(subs) if subs else np.zeros((0, 384), dtype=np.float32)

    def denso(self, consulta: str) -> np.ndarray:
        q = embeber([consulta])[0]
        sim = self.E @ q
        out = np.full(len(self.textos), -1.0, dtype=np.float32)
        np.maximum.at(out, self.dueno, sim)
        return out

    def buscar(self, consulta: str, k: int = 8, modo: str = "hibrido", mascara: np.ndarray | None = None) -> pd.DataFrame:
        """Devuelve los k fragmentos más relevantes con sus puntajes por método. `mascara` filtra por metadatos."""
        n = len(self.textos)
        ok = np.ones(n, bool) if mascara is None else mascara
        res = pd.DataFrame(index=range(n))
        if modo in ("bm25", "hibrido"):
            s = self.bm25.puntuar(consulta)
            s[~ok] = -np.inf
            res["bm25"] = s
            res["rango_bm25"] = pd.Series(-s).rank(method="first").to_numpy()
        if modo in ("denso", "hibrido"):
            s = self.denso(consulta)
            s[~ok] = -np.inf
            res["denso"] = s
            res["rango_denso"] = pd.Series(-s).rank(method="first").to_numpy()
        if modo == "hibrido":
            res["puntaje"] = 1 / (RRF_K + res["rango_bm25"]) + 1 / (RRF_K + res["rango_denso"])
        else:
            res["puntaje"] = res[modo]
        res = res[ok].nlargest(k, "puntaje")
        return self.docs.iloc[res.index].assign(**{c: res[c].to_numpy() for c in res.columns}).reset_index(drop=True)


def texto_indexable(df: pd.DataFrame, con_epigrafe: bool = True) -> list[str]:
    """Texto que se indexa de cada fragmento: el contexto (norma, artículo, epígrafe) mejora la recuperación."""
    if not con_epigrafe:
        return df["texto"].tolist()
    return (df["norma_corta"] + ", artículo " + df["articulo"] + ". " + df["epigrafe"] + ". " + df["texto"]).tolist()


@lru_cache(maxsize=1)
def indice_normativa() -> Indice:
    from sato.rag.corpus import FRAGMENTOS

    df = pd.read_parquet(FRAGMENTOS)
    log.info("índice normativo: %s fragmentos", len(df))
    return Indice(df, texto_indexable(df))
