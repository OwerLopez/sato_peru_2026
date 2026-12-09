"""Aviso inmediato a los suscriptores cuando una obra sube a riesgo alto tras una recarga.

    DATABASE_URL=... python -m sato.services.escalamiento [--base-url https://dominio]

Para cada obra evaluada en el ultimo corte (cuaderno de obra digital y cartera INFOBRAS en ejecucion) se compara su
nivel con el del corte anterior del mismo modelo. Las que pasan a ALTO (o entran directamente en ALTO) se avisan una
sola vez a cada suscripcion confirmada de su ambito; cada aviso queda en `aviso_escalamiento` (migracion 007) y el
correo en `envio_correo`. El resumen semanal (sato.services.digest) sigue listando todas las obras en riesgo alto.
"""

from __future__ import annotations

import argparse
import logging
from dataclasses import dataclass

import psycopg

from sato.services.mailer import enviar
from sato.serving.load_db import dsn

log = logging.getLogger(__name__)
MAX_POR_CORREO = 30

SQL_CARTERA = """
with ult as (select max(fecha_corte) f from sato.cartera_riesgo_vigente)
select c.codigo_infobras, c.nombre, c.departamento, c.provincia, v.score, v.fecha_corte,
       (select r.nivel from sato.cartera_riesgo r
         where r.codigo_infobras = v.codigo_infobras and r.tipo = v.modelo and r.fecha_corte < v.fecha_corte
         order by r.fecha_corte desc limit 1) previo
from sato.cartera_riesgo_vigente v join ult on v.fecha_corte = ult.f
join sato.cartera_obra c on c.codigo_infobras = v.codigo_infobras
where v.nivel = 'ALTO' and c.estado_operativo = 'ACTIVA'"""

SQL_CUADERNO = """
with m as (select id from sato.modelo where activo),
ult as (select max(p.fecha_corte) f from sato.prediccion p join m on m.id = p.modelo_id where p.tipo = 'vigente')
select o.cuaderno_id::text, o.denominacion, o.departamento, o.provincia, p.score, p.fecha_corte,
       (select q.nivel from sato.prediccion q
         where q.cuaderno_id = p.cuaderno_id and q.modelo_id = p.modelo_id and q.fecha_corte < p.fecha_corte
         order by q.fecha_corte desc limit 1) previo
from sato.prediccion p join m on m.id = p.modelo_id join ult on p.fecha_corte = ult.f
join sato.obra o on o.cuaderno_id = p.cuaderno_id
where p.tipo = 'vigente' and p.nivel = 'ALTO'"""


@dataclass(frozen=True)
class Escalada:
    fuente: str  # cuaderno | cartera
    clave: str
    nombre: str
    departamento: str | None
    provincia: str | None
    score: float
    fecha_corte: object
    previo: str | None  # nivel del corte anterior; None si la obra entra por primera vez


def escaladas(conn) -> list[Escalada]:
    """Obras en riesgo alto en el ultimo corte que no lo estaban en el corte anterior."""
    out = []
    for fuente, sql in (("cartera", SQL_CARTERA), ("cuaderno", SQL_CUADERNO)):
        for clave, nombre, dep, prov, score, corte, previo in conn.execute(sql).fetchall():
            if previo != "ALTO":
                out.append(Escalada(fuente, clave, nombre or "", dep, prov, float(score), corte, previo))
    out.sort(key=lambda e: -e.score)
    return out


def en_ambito(e: Escalada, dep: str | None, prov: str | None) -> bool:
    return (dep is None or e.departamento == dep) and (prov is None or e.provincia == prov)


def pendientes(escaladas_: list[Escalada], dep: str | None, prov: str | None, avisadas: set[tuple[str, str, object]]) -> list[Escalada]:
    """Escaladas del ambito de una suscripcion que aun no se le avisaron."""
    return [e for e in escaladas_ if en_ambito(e, dep, prov) and (e.fuente, e.clave, e.fecha_corte) not in avisadas]


def redactar(items: list[Escalada], ambito: str, base_url: str, token: str) -> tuple[str, str]:
    base = base_url.rstrip("/")
    n = len(items)
    asunto = f"SATO - {n} obra{'s' if n != 1 else ''} subi{'eron' if n != 1 else 'o'} a riesgo alto ({ambito})"
    lineas = [f"SATO - Aviso de riesgo alto ({ambito}).", "",
              f"Con los datos de la ultima recarga, {n} obra{'s' if n != 1 else ''} pas{'aron' if n != 1 else 'o'} a riesgo alto "
              "de terminar con retraso significativo:", ""]
    for e in items[:MAX_POR_CORREO]:
        antes = f"antes {e.previo.lower()}" if e.previo else "primera evaluacion"
        lugar = " / ".join(x for x in (e.provincia, e.departamento) if x)
        if e.fuente == "cartera":
            enlaces = f"{base}/cartera/{e.clave}  |  veredicto PDF: {base}/api/v1/cartera/{e.clave}/informe.pdf"
        else:
            enlaces = f"{base}/obras/{e.clave}  |  informe PDF: {base}/api/v1/obras/{e.clave}/informe-pdf"
        lineas += [f"  - {e.nombre[:110]} ({lugar})", f"    {100 * e.score:.0f} % ({antes}), corte {e.fecha_corte}", f"    {enlaces}"]
    if n > MAX_POR_CORREO:
        lineas.append(f"  ... y {n - MAX_POR_CORREO} mas en {base}/alertas")
    lineas += ["", "Estimaciones probabilisticas para priorizar la supervision; no determinan responsabilidades.",
               f"Darse de baja: {base}/api/v1/suscripciones/baja?token={token}"]
    return asunto, "\n".join(lineas)


def run(base_url: str = "http://localhost:8080", suscripcion_id: int | None = None) -> int:
    """Envia los avisos pendientes (a todas las suscripciones, o solo a una); devuelve cuantos correos se enviaron."""
    enviados = 0
    with psycopg.connect(dsn()) as conn:
        lista = escaladas(conn)
        log.info("escalamiento: %s obras subieron a riesgo alto en el ultimo corte", len(lista))
        subs = conn.execute("""select id, email, departamento, provincia, token from sato.suscripcion
                               where confirmada and activa and (%s::bigint is null or id = %s)""", (suscripcion_id, suscripcion_id)).fetchall()
        for sid, email, dep, prov, token in subs:
            avisadas = {(f, c, d) for f, c, d in conn.execute(
                "select fuente, clave, fecha_corte from sato.aviso_escalamiento where suscripcion_id = %s", (sid,)).fetchall()}
            items = pendientes(lista, dep, prov, avisadas)
            if not items:
                continue
            ambito = " / ".join(x for x in (dep, prov) if x) or "Todo el Peru"
            asunto, texto = redactar(items, ambito, base_url, token)
            modo = enviar(email, asunto, texto)
            with conn.cursor() as cur:
                cur.executemany("""insert into sato.aviso_escalamiento (suscripcion_id, fuente, clave, fecha_corte) values (%s, %s, %s, %s)
                                   on conflict do nothing""", [(sid, e.fuente, e.clave, e.fecha_corte) for e in items])
            conn.execute("insert into sato.envio_correo (suscripcion_id, modo, obras, destino) values (%s, %s, %s, %s)",
                         (sid, modo, len(items), email))
            conn.commit()  # cada suscriptor queda registrado aunque falle el siguiente envio
            enviados += 1
    log.info("escalamiento: %s correos enviados", enviados)
    return enviados


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://localhost:8080")
    run(ap.parse_args().base_url)
