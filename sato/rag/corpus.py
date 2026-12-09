"""Corpus normativo: adquisición desde gob.pe, extracción de texto y segmentación por artículo.

    python -m sato.rag.corpus            # descarga (si falta), extrae y segmenta -> data/rag/normativa_fragmentos.parquet

Cada fragmento conserva la norma, el artículo, el epígrafe, el numeral, la URL oficial, la versión consolidada y el SHA-256 del
PDF del que proviene, de modo que cada cita del asistente se puede verificar contra el documento publicado.

Solo se usan textos consolidados oficiales con capa de texto. El PDF original del DS 009-2025-EF publicado en gob.pe es una
imagen escaneada (0 caracteres extraíbles en 196 páginas); se usa la versión consolidada que publica OECE, que incluye ese
reglamento con sus modificaciones hasta el 09-01-2026. Por eso no se aplica OCR.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import pandas as pd

from sato.config import DATA, RAW
from sato.rag.comun import LEY_30225, LEY_32069

log = logging.getLogger(__name__)
RAW_NORMATIVA = RAW / "normativa"
RAG = DATA / "rag"
FRAGMENTOS = RAG / "normativa_fragmentos.parquet"



@dataclass(frozen=True)
class Norma:
    id: str
    titulo: str
    corto: str
    regimen: str
    version: str  # fecha de la última modificación incluida en el texto consolidado
    url: str
    archivo: str


NORMAS = [
    Norma("RLGCP", "Reglamento de la Ley N.° 32069, Ley General de Contrataciones Públicas (D.S. N.° 009-2025-EF)",
          "Reglamento de la Ley 32069", LEY_32069, "2026-01-09",
          "https://cdn.www.gob.pe/uploads/document/file/7594705/"
          "6444155-reglamento-de-la-ley-general-de-contrataciones-publicas-con-modificaciones-posteriores-hasta-el-09-01-2026.pdf",
          "Reglamento_Ley32069_actualizado_2026-01-09.pdf"),
    Norma("LGCP", "Ley N.° 32069, Ley General de Contrataciones Públicas", "Ley 32069", LEY_32069, "2026-07-19",
          "https://cdn.www.gob.pe/uploads/document/file/9295551/"
          "6444155-ley-general-de-contrataciones-publicas-con-modificaciones-posteriores-hasta-el-19-07-2026.pdf",
          "Ley32069_actualizada_2026-07-19.pdf"),
    Norma("RLCE", "Reglamento de la Ley N.° 30225, Ley de Contrataciones del Estado (D.S. N.° 344-2018-EF)",
          "Reglamento de la Ley 30225", LEY_30225, "2023-04-25",
          "https://cdn.www.gob.pe/uploads/document/file/4484790/"
          "Reglamento%20de%20la%20Ley%20de%20Contrataciones%20del%20Estado%20con%20modificaciones%20posteriores%20hasta%2025.04.2023.pdf",
          "RLCE_DS344-2018-EF_mod2023.pdf"),
]
POR_ID = {n.id: n for n in NORMAS}

# Encabezado de artículo al inicio de línea: "Artículo 207. Monitoreo y control de obras"
RX_ART = re.compile(r"^[ \t]*Art[íi]culo\s+(\d{1,3})(?:-([A-Z]))?\s*\.\s*(.*)$", re.M)
# Numeral interno "207.1." al inicio de línea
RX_NUMERAL = re.compile(r"^[ \t]*(\d{1,3}\.\d{1,2})\.?\s", re.M)
RX_PAGINA = re.compile(r"(?:P[áa]gina\s+)?\d{1,3}\s+de\s+\d{1,3}")
RX_DISPOSICIONES =re.compile(r"^[ \t]*DISPOSICIONES\s+COMPLEMENTARIAS", re.M)
MAX_PALABRAS = 260  # tamaño máximo de un fragmento (cabe holgado en la ventana del modelo de embeddings y del LLM)


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def descargar() -> None:
    """Descarga las normas que falten (idempotente; queda en data/raw/manifest.jsonl con SHA-256)."""
    from sato.ingest.download import fetch

    for n in NORMAS:
        fetch(n.url, RAW_NORMATIVA / n.archivo, source=f"NORMATIVA-{n.id}")


def extraer_texto(pdf: Path) -> str:
    import pymupdf

    with pymupdf.open(pdf) as d:
        texto = "\n".join(p.get_text() for p in d)
    texto = unicodedata.normalize("NFC", texto)
    texto = texto.replace(" ", " ").replace("­", "")
    texto = re.sub(r"(\w)-\n(\w)", r"\1\2", texto)  # palabras partidas al final de línea
    texto = re.sub(r"[ \t]+\n", "\n", texto)
    # encabezados y pies repetidos en cada página ("Reglamento de la Ley ... Página 113 de 249")
    lineas = texto.split("\n")
    conteo = Counter(ln.strip() for ln in lineas if ln.strip())
    repetidas = {ln for ln, c in conteo.items() if c >= 20 and len(ln) < 140 and not RX_NUMERAL.match(ln)}
    lineas = [ln for ln in lineas if ln.strip() not in repetidas and not RX_PAGINA.fullmatch(ln.strip())]
    return "\n".join(lineas)


def _cuerpo(matches: list[re.Match]) -> list[re.Match]:
    """Encabezados del articulado propiamente dicho.

    El texto incluye el decreto que aprueba la norma (con sus propios "Artículo 1.", "Artículo 2.") y notas de modificación que
    citan artículos. Se toma la secuencia creciente más larga que empieza en un artículo 1 y se descartan los encabezados que
    rompen el orden (citas dentro del texto).
    """
    mejor: list[re.Match] = []
    for i, m in enumerate(matches):
        if int(m.group(1)) != 1:
            continue
        sec, ultimo = [m], 1
        for m2 in matches[i + 1:]:
            n = int(m2.group(1))
            if ultimo <= n <= ultimo + 3 and (n > ultimo or m2.group(2)):
                sec.append(m2)
                ultimo = n
        if len(sec) > len(mejor):
            mejor = sec
    return mejor


def _ventanas(texto: str) -> list[tuple[str | None, str]]:
    """Divide un artículo largo por numerales (207.1, 207.2...) y agrupa hasta MAX_PALABRAS por fragmento."""
    partes: list[tuple[str | None, str]] = []
    cortes = [m.start() for m in RX_NUMERAL.finditer(texto)]
    bloques: list[tuple[str | None, str]]
    if not cortes:
        bloques = [(None, texto)]
    else:
        bloques = [(None, texto[: cortes[0]])] if texto[: cortes[0]].strip() else []
        for a, b in zip(cortes, cortes[1:] + [len(texto)], strict=True):
            m = RX_NUMERAL.match(texto, a)
            bloques.append((m.group(1) if m else None, texto[a:b]))
    actual_num, actual, n = None, [], 0
    for num, b in bloques:
        palabras = b.split()
        if n and n + len(palabras) > MAX_PALABRAS:
            partes.append((actual_num, " ".join(actual)))
            actual_num, actual, n = None, [], 0
        # un bloque individual más largo que el máximo se corta en ventanas con solapamiento
        while len(palabras) > MAX_PALABRAS:
            partes.append((num, " ".join(palabras[:MAX_PALABRAS])))
            palabras = palabras[MAX_PALABRAS - 40:]
        actual_num = actual_num or num
        actual += palabras
        n += len(palabras)
    if actual:
        partes.append((actual_num, " ".join(actual)))
    return partes


def segmentar(texto: str, norma: Norma, sha: str) -> pd.DataFrame:
    matches = list(RX_ART.finditer(texto))
    cuerpo = _cuerpo(matches)
    if not cuerpo:
        raise ValueError(f"{norma.id}: no se encontró el articulado")
    fin_disp = RX_DISPOSICIONES.search(texto, cuerpo[-1].end())
    filas = []
    for i, m in enumerate(cuerpo):
        fin = cuerpo[i + 1].start() if i + 1 < len(cuerpo) else (fin_disp.start() if fin_disp else len(texto))
        articulo = m.group(1) + (f"-{m.group(2)}" if m.group(2) else "")
        epigrafe = " ".join(m.group(3).split()).rstrip(".")
        cuerpo_txt = texto[m.end():fin]
        # el epígrafe puede continuar en la línea siguiente cuando es largo
        sig = cuerpo_txt.lstrip("\n").split("\n", 1)
        if epigrafe and sig and sig[0].strip() and not RX_NUMERAL.match(sig[0]) and len(sig[0].split()) <= 8 and sig[0].strip()[0].islower():
            epigrafe = f"{epigrafe} {sig[0].strip()}".rstrip(".")
            cuerpo_txt = sig[1] if len(sig) > 1 else ""
        for j, (numeral, contenido) in enumerate(_ventanas(cuerpo_txt)):
            contenido = " ".join(contenido.split())
            if len(contenido) < 15:
                continue
            filas.append(dict(
                id=f"{norma.id}-{articulo}-{j}", norma=norma.id, norma_titulo=norma.titulo, norma_corta=norma.corto,
                regimen=norma.regimen, version=norma.version, url=norma.url, sha256_pdf=sha, articulo=articulo,
                epigrafe=epigrafe, numeral=numeral, parte=j, texto=contenido,
            ))
    if fin_disp:
        disp = " ".join(texto[fin_disp.start():].split())
        palabras = disp.split()
        for j in range(0, len(palabras), MAX_PALABRAS - 40):
            filas.append(dict(
                id=f"{norma.id}-DC-{j // (MAX_PALABRAS - 40)}", norma=norma.id, norma_titulo=norma.titulo, norma_corta=norma.corto,
                regimen=norma.regimen, version=norma.version, url=norma.url, sha256_pdf=sha, articulo="DC",
                epigrafe="Disposiciones complementarias", numeral=None, parte=j // (MAX_PALABRAS - 40),
                texto=" ".join(palabras[j:j + MAX_PALABRAS]),
            ))
    return pd.DataFrame(filas)


def construir(origen: Path | None = None) -> pd.DataFrame:
    """Extrae y segmenta todas las normas. `origen` permite usar una carpeta con los PDF ya descargados."""
    origen = origen or RAW_NORMATIVA
    RAG.mkdir(parents=True, exist_ok=True)
    tablas, calidad = [], {}
    for n in NORMAS:
        pdf = origen / n.archivo
        if not pdf.exists():
            raise FileNotFoundError(f"falta {pdf}: ejecutar sato.rag.corpus.descargar()")
        sha = sha256(pdf)
        texto = extraer_texto(pdf)
        df = segmentar(texto, n, sha)
        arts = df.loc[df.articulo != "DC", "articulo"]
        nums = sorted({int(a.split("-")[0]) for a in arts})
        calidad[n.id] = dict(caracteres=len(texto), fragmentos=len(df), articulos=int(arts.nunique()),
                             ultimo_articulo=nums[-1] if nums else None,
                             articulos_faltantes=[k for k in range(1, (nums[-1] if nums else 0) + 1) if k not in set(nums)],
                             sin_epigrafe=int((df.epigrafe == "").sum()), sha256_pdf=sha, version=n.version, url=n.url)
        tablas.append(df)
        log.info("%s: %s artículos, %s fragmentos", n.id, calidad[n.id]["articulos"], len(df))
    out = pd.concat(tablas, ignore_index=True)
    if out["id"].duplicated().any():
        raise ValueError(f"identificadores duplicados: {out.loc[out['id'].duplicated(), 'id'].tolist()[:5]}")
    out.to_parquet(FRAGMENTOS, index=False)
    exportar_ligero(out)
    (RAG / "normativa_calidad.json").write_text(json.dumps(calidad, ensure_ascii=False, indent=1), encoding="utf-8")
    return out


LIGERO = Path(__file__).with_name("normativa_fragmentos.json.gz")
COLS_LIGERO = ["id", "norma", "norma_corta", "regimen", "version", "url", "sha256_pdf", "articulo", "epigrafe", "numeral", "texto"]


def exportar_ligero(df: pd.DataFrame | None = None) -> Path:
    """Copia del corpus en JSON comprimido dentro del paquete: el asistente de la nube la lee sin pandas ni pyarrow."""
    import gzip

    df = pd.read_parquet(FRAGMENTOS) if df is None else df
    filas = df[COLS_LIGERO].astype(object).where(df[COLS_LIGERO].notna(), None).to_dict("records")
    with gzip.GzipFile(LIGERO, "wb", mtime=0) as f:  # mtime fijo: el archivo es reproducible byte a byte
        f.write(json.dumps(filas, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    return LIGERO


if __name__ == "__main__":
    import sys

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    if "--sin-descarga" not in sys.argv:
        descargar()
    construir(Path(sys.argv[sys.argv.index("--origen") + 1]) if "--origen" in sys.argv else None)
