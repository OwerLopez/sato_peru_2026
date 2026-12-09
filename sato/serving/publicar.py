"""Publica la carga local en produccion: Neon (PostgreSQL de Vercel) y el lakehouse en un Release de GitHub.

    python -m sato.serving.publicar --neon-env <archivo .env de Vercel> [--sin-lake] [--sin-neon]

1. Lakehouse: exporta asientos, evidencia, SIAF mensual y fichas INFOBRAS a Parquet en data/lake (lo usa tambien la API
   local) y los sube al Release `lake-<corte>`; imprime `SATO_LAKE_URL=<url>` para configurar Vercel.
2. Neon: respaldo completo (pg_dump) en data/respaldos, migraciones pendientes y reemplazo de las tablas de datos en UNA
   transaccion (TRUNCATE + COPY): si algo falla, Neon queda exactamente como estaba. Las tablas propias de produccion
   (usuarios, suscripciones, auditoria, revisiones, cache del asistente) no se tocan. Al final se comparan los conteos.

La URL de Neon se lee del archivo que deja `vercel env pull` (DATABASE_URL_UNPOOLED) y nunca se imprime.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

import psycopg

from sato.config import DATA, ROOT
from sato.serving.load_db import DATA_TABLES, MIGRATIONS, dsn

log = logging.getLogger(__name__)

# las cuatro tablas voluminosas viven en el lakehouse; mef_seguimiento no la usa la API
EN_LAKE = ("asiento", "evidencia", "siaf_mensual", "infobras_obra")
NO_PUBLICAR = (*EN_LAKE, "mef_seguimiento")
# en Neon estan vacias pero referencian a prediccion/obra: se vacian junto con las demas para que TRUNCATE no falle
VACIAR_EN_NEON = ("asiento", "evidencia")
EXTRA = ("infobras_galeria", "carga_datos")
VISTAS = ("obra_prediccion_vigente", "cartera_riesgo_vigente", "perfil_actor")
MIGRACIONES_BASE = ("001_schema.sql", "002_cartera_nacional.sql", "003_operacion.sql", "004_asistente_nube.sql", "005_perfiles_actor.sql")


def tablas_publicadas() -> list[str]:
    return [t for t in DATA_TABLES if t not in NO_PUBLICAR] + list(EXTRA)


def url_neon(archivo_env: Path) -> str:
    texto = archivo_env.read_text(encoding="utf-8")
    m = re.search(r'^DATABASE_URL_UNPOOLED="?([^"\r\n]+)', texto, re.M)
    if not m or not m.group(1).startswith("postgres"):
        raise SystemExit("El archivo de Vercel no trae DATABASE_URL_UNPOOLED")
    return m.group(1)


IMAGEN_PG = "postgres:18-alpine"  # misma version mayor que Neon


def _bin(nombre: str) -> str:
    ruta = shutil.which(nombre)
    if ruta:
        return ruta
    for v in ("17", "16"):
        p = Path(f"C:/Program Files/PostgreSQL/{v}/bin/{nombre}.exe")
        if p.exists():
            return str(p)
    raise SystemExit(f"No se encontro {nombre} (cliente de PostgreSQL)")


def _correr(args: list[str]) -> None:
    r = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        # el mensaje de psql/pg_dump no incluye la contrasena; se recorta por si acaso
        raise RuntimeError(f"{Path(args[0]).name} fallo: {r.stderr.strip()[-2000:]}")


def respaldo(neon: str) -> Path:
    destino = DATA / "respaldos" / f"neon_{dt.datetime.now():%Y%m%d_%H%M}.dump"
    destino.parent.mkdir(parents=True, exist_ok=True)
    opciones = ["-Fc", "-n", "sato", "--no-owner", "--no-privileges"]
    try:
        _correr([_bin("pg_dump"), *opciones, "-f", str(destino), neon])
    except RuntimeError as e:
        if "version" not in str(e).lower() and "versi" not in str(e).lower():
            raise
        # Neon corre una version mayor que el cliente local: pg_dump de esa version en Docker
        log.warning("pg_dump local es anterior al servidor de Neon; se usa %s en Docker", IMAGEN_PG)
        _correr(["docker", "run", "--rm", "-v", f"{destino.parent}:/respaldos", IMAGEN_PG, "pg_dump", *opciones,
                 "-f", f"/respaldos/{destino.name}", neon])
    log.info("respaldo de Neon: %s (%.0f MB)", destino, destino.stat().st_size / 1e6)
    return destino


def asegurar_admin(neon: str) -> None:
    """Crea o actualiza en Neon el administrador de SATO_ADMIN_EMAIL/SATO_ADMIN_PASSWORD (usuarios no se publican desde local)."""
    from sato.serving import load_db

    antes = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = neon
    try:
        load_db.ensure_admin()
    finally:
        if antes is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = antes


def migrar(neon: str) -> list[str]:
    aplicadas = []
    with psycopg.connect(neon, autocommit=False) as c:
        nueva = c.execute("select to_regclass('public.schema_migrations') is null").fetchone()[0]
        c.execute("create table if not exists public.schema_migrations (version text primary key, aplicado_en timestamptz default now())")
        if nueva:  # Neon se cargo con un volcado del esquema: 001 a 005 ya estan aplicadas
            for v in MIGRACIONES_BASE:
                c.execute("insert into public.schema_migrations(version) values (%s) on conflict do nothing", (v,))
        hechas = {r[0] for r in c.execute("select version from public.schema_migrations")}
        for f in sorted(MIGRATIONS.glob("*.sql")):
            if f.name not in hechas:
                log.info("Neon: aplicando migracion %s", f.name)
                c.execute(f.read_text(encoding="utf-8"))
                c.execute("insert into public.schema_migrations(version) values (%s)", (f.name,))
                aplicadas.append(f.name)
        c.commit()
    return aplicadas


def conteos(url: str, tablas: list[str]) -> dict[str, int]:
    with psycopg.connect(url) as c:
        return {t: c.execute(f"select count(*) from sato.{t}").fetchone()[0] for t in tablas}


def reemplazar(neon: str) -> dict[str, int]:
    tablas = tablas_publicadas()
    with tempfile.TemporaryDirectory() as tmp:
        datos = Path(tmp) / "datos.sql"
        args = [_bin("pg_dump"), "--data-only", "--no-owner", "--no-privileges", "-f", str(datos)]
        for t in tablas:
            args += ["-t", f"sato.{t}"]
        _correr([*args, dsn()])
        log.info("volcado local: %.0f MB", datos.stat().st_size / 1e6)
        antes = Path(tmp) / "antes.sql"
        antes.write_text("set statement_timeout = 0;\nset lock_timeout = '60s';\n"
                         f"truncate {', '.join(f'sato.{t}' for t in (*VACIAR_EN_NEON, *tablas))};\n", encoding="utf-8")
        despues = Path(tmp) / "despues.sql"
        despues.write_text("".join(f"refresh materialized view sato.{v};\n" for v in VISTAS) + "analyze;\n", encoding="utf-8")
        # -1: BEGIN antes del primer archivo y COMMIT despues del ultimo; ON_ERROR_STOP deshace todo ante cualquier error
        _correr([_bin("psql"), "-X", "-q", "-1", "-v", "ON_ERROR_STOP=1", "-f", str(antes), "-f", str(datos), "-f", str(despues), neon])
    local, remoto = conteos(dsn(), tablas), conteos(neon, tablas)
    distintas = {t: (local[t], remoto[t]) for t in tablas if local[t] != remoto[t]}
    if distintas:
        raise RuntimeError(f"Conteos distintos tras publicar (local, Neon): {distintas}")
    log.info("Neon actualizado: %s", remoto)
    return remoto


def lake() -> str:
    from sato.lake.exportar import exportar

    carpeta = DATA / "lake"
    man = json.loads(exportar(carpeta).read_text(encoding="utf-8"))
    corte = man["corte_datos"]
    tag = f"lake-{corte}"
    archivos = [str(carpeta / a["archivo"]) for a in man["archivos"]] + [str(carpeta / "manifest.json")]
    gh = shutil.which("gh") or "gh"
    existe = subprocess.run([gh, "release", "view", tag], capture_output=True, cwd=ROOT).returncode == 0
    if existe:
        _correr([gh, "release", "upload", tag, *archivos, "--clobber"])
    else:
        _correr([gh, "release", "create", tag, *archivos, "--title", f"Datos SATO — corte {corte} (lakehouse Parquet)",
                 "--notes", f"Asientos, evidencia, SIAF mensual y fichas INFOBRAS al corte {corte}. Ver manifest.json."])
    repo = subprocess.run([gh, "repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner"], capture_output=True,
                          text=True, cwd=ROOT).stdout.strip() or "OwerLopez/sato_peru_2026"
    url = f"https://github.com/{repo}/releases/download/{tag}"
    log.info("lakehouse publicado: %s", url)
    return url


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--neon-env", type=Path, help="archivo de `vercel env pull` con DATABASE_URL_UNPOOLED")
    ap.add_argument("--sin-lake", action="store_true")
    ap.add_argument("--sin-neon", action="store_true")
    a = ap.parse_args()
    if not a.sin_lake:
        print(f"SATO_LAKE_URL={lake()}", flush=True)
    if not a.sin_neon:
        if not a.neon_env:
            raise SystemExit("Falta --neon-env")
        neon = url_neon(a.neon_env)
        respaldo(neon)
        log.info("migraciones aplicadas en Neon: %s", migrar(neon) or "ninguna pendiente")
        reemplazar(neon)
        asegurar_admin(neon)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    main()
