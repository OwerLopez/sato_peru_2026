"""Tokenización en español sin dependencias numéricas (la usan el índice local, el de la nube y la verificación de citas)."""

from __future__ import annotations

import re
import unicodedata
from functools import lru_cache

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


@lru_cache(maxsize=200_000)
def raiz(w: str) -> str:
    """Raíz Snowball de una palabra, memorizada: el vocabulario se repite mucho y el stemmer en Python puro es lento."""
    return _stemmer().stemWord(w)


def tokens(t: str) -> list[str]:
    return [raiz(w) for w in re.findall(r"[a-z0-9]+(?:\.[0-9]+)*", normalizar(t)) if w not in STOP and (len(w) > 1 or w.isdigit())]
