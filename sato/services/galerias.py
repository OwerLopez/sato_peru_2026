"""Copia mensual de las galerias de avance de INFOBRAS para las obras en ejecucion, con la huella de sus fotos.

    SATO_DATABASE_URL=... python -m sato.services.galerias [--hilos 8] [--limite N]

El portal de la Contraloria no responde a servidores fuera del Peru (Vercel), asi que el equipo local guarda en
`infobras_galeria` (migracion 006) la lista de fotos de cada obra activa y, para las obras en riesgo alto, la huella
dHash de sus fotos mas recientes. La API de produccion (SATO_INFOBRAS_PORTAL=0) sirve esa copia y el veredicto compara
las huellas guardadas sin descargar imagenes. Se ejecuta tras cada recarga; una obra que falla se reintenta en la
siguiente corrida y no detiene a las demas.
"""

from __future__ import annotations

import argparse
import logging
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import httpx

from sato.api import db
from sato.api.routes import cartera, veredicto

log = logging.getLogger(__name__)
HUELLAS_POR_OBRA = 12  # fotos mas recientes con huella (bastan para ver si se repiten entre meses)
NIVELES_CON_HUELLA = ("ALTO",)


def obras_activas(limite: int | None = None) -> list[dict]:
    return db.rows("""select c.codigo_infobras codigo, v.nivel from cartera_obra c
                      join cartera_riesgo_vigente v using (codigo_infobras)
                      where c.estado_operativo = 'ACTIVA' order by v.score desc limit :n""", n=limite or 1_000_000)


def una(codigo: str, con_huella: bool, intentos: int = 3) -> int:
    """Lee y guarda la galeria y el estado oficial de una obra; devuelve cuantas fotos quedaron con huella."""
    for i in range(intentos):
        try:
            lista, ficha = cartera._leer_portal(codigo)
            break
        except httpx.HTTPError:
            if i + 1 == intentos:
                raise
            time.sleep(2 ** i * 3)
    fotos = lista[:24]
    if con_huella and fotos:
        recientes, _ = veredicto.huellas(fotos[:HUELLAS_POR_OBRA], presupuesto=60)
        fotos = [{k: v for k, v in f.items() if k != "hash" or v} for f in recientes] + fotos[HUELLAS_POR_OBRA:]
    cartera._guardar_galeria(codigo, fotos, len(lista), ficha)
    return sum(1 for f in fotos if f.get("hash"))


def run(hilos: int = 8, limite: int | None = None) -> dict:
    obras = obras_activas(limite)
    log.info("galerias: %s obras en ejecucion", len(obras))
    ok = fallas = huellas = 0
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=hilos) as ex:
        futuros = {ex.submit(una, o["codigo"], o["nivel"] in NIVELES_CON_HUELLA): o["codigo"] for o in obras}
        for n, fut in enumerate(as_completed(futuros), 1):
            try:
                huellas += fut.result()
                ok += 1
            except Exception as e:  # noqa: BLE001 - una obra caida no detiene a las demas
                fallas += 1
                log.warning("galeria %s no disponible: %s", futuros[fut], e)
            if n % 100 == 0:
                log.info("galerias: %s/%s (%.0f s)", n, len(obras), time.time() - t0)
    res = {"obras": len(obras), "ok": ok, "fallas": fallas, "fotos_con_huella": huellas}
    log.info("galerias: %s", res)
    if obras and fallas > len(obras) / 2:
        raise RuntimeError(f"Mas de la mitad de las galerias fallaron ({fallas}/{len(obras)}): el portal de INFOBRAS no responde")
    return res


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    ap = argparse.ArgumentParser()
    ap.add_argument("--hilos", type=int, default=8)
    ap.add_argument("--limite", type=int)
    a = ap.parse_args()
    run(a.hilos, a.limite)
