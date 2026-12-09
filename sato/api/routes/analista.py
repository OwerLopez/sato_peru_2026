"""Amauta analista: preguntas en lenguaje natural sobre las obras, respondidas con consultas fijas y parametrizadas.

No genera SQL a partir del texto ni usa un modelo de lenguaje: interpreta la pregunta con reglas (lugar, tipo de obra,
nivel de riesgo, obras paralizadas, codigo de obra) y elige una de nueve consultas conocidas. Asi cada cifra es
reproducible y la respuesta dice exactamente que se calculo y con que filtros. Si no entiende, lo dice y sugiere
preguntas que si sabe responder.
"""

from __future__ import annotations

import re
import unicodedata

from fastapi import APIRouter, Query

from sato.api import db
from sato.api.cache import cacheado
from sato.api.routes import impacto
from sato.api.routes.informe import nombre_legible

router = APIRouter(prefix="/analista", tags=["analista"])

FUENTE = "Contraloría General de la República (INFOBRAS) y estimaciones de SATO"

# palabra clave (sin tildes) -> tipo_obra de INFOBRAS
TIPOS = {
    "Educación/Cultura": ("colegio", "escuela", "educa", "aula", "institucion educativa", "cultura", "universidad", "inicial"),
    "Transportes Y Comunicaciones": ("carretera", "camino", "via ", "vias", "vial", "pista", "puente", "trocha", "transporte", "pavimen", "vecinal"),
    "Vivienda Construcción Y Saneamiento": ("agua", "saneamiento", "desague", "alcantarill", "vivienda", "potable"),
    "Salud": ("salud", "hospital", "posta", "centro de salud", "clinica"),
    "Agricultura": ("riego", "canal", "agricola", "agricultura", "represa"),
    "Energía Y Minas": ("electri", "energia", " luz ", " minas ", "minero"),
    "Orden Público/Defensa Y Seguridad": ("comisaria", "seguridad", "policia", "defensa"),
    "Otras Infraestructuras": ("losa", "deport", "estadio", "parque", "mercado", "local comunal", "plaza"),
}
SUGERENCIAS = [
    "¿Cuántas obras en riesgo alto hay en Arequipa?",
    "¿Qué colegios en Cusco tienen más riesgo?",
    "¿Cuánto dinero está en riesgo en Puno?",
    "¿Qué entidades de Lima se atrasan más?",
    "Compara Piura y Lambayeque",
    "¿Qué tipo de obra se atrasa más en Junín?",
    "¿Qué obras están paralizadas en Áncash?",
]


def normal(s: str) -> str:
    s = unicodedata.normalize("NFKD", s.lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    return " " + re.sub(r"[^a-z0-9ñ ]+", " ", s) + " "


@cacheado
def departamentos() -> list[str]:
    return [r["d"] for r in db.rows("select distinct departamento d from cartera_obra where departamento is not null order by 1")]


def interpretar(pregunta: str) -> dict:
    """Filtros e intencion a partir del texto. Funcion pura salvo la lista de departamentos."""
    t = normal(pregunta)
    deps = []
    for d in sorted(departamentos(), key=len, reverse=True):  # «madre de dios» antes que «dios»
        nd = normal(d).strip()
        if nd and f" {nd} " in t and not any(nd in normal(x) for x in deps):
            deps.append(d)
    tipo = next((k for k, pal in TIPOS.items() if any(p in t for p in pal)), None)
    nivel = "ALTO" if re.search(r"riesgo alto|alto riesgo|mas riesgo|mayor riesgo|peligro|criticas?", t) else \
        "MEDIO" if re.search(r"riesgo medio", t) else "BAJO" if re.search(r"riesgo bajo|bajo riesgo", t) else None
    codigo = re.search(r"\b(\d{5,8})\b", t)
    paralizada = bool(re.search(r"paraliz", t))
    if codigo:
        intencion = "obra"
    elif len(deps) >= 2:
        intencion = "comparar"
    elif re.search(r"contratista|empresa|constructora|consorcio", t):
        intencion = "contratistas"
    elif re.search(r"entidad|municipalidad|municipio|gobierno regional|alcald|quien|quienes", t):
        intencion = "entidades"
    elif re.search(r"tipo de obra|tipos de obra|que obras se atrasan mas|que se atrasa mas|sector", t):
        intencion = "tipos"
    elif re.search(r"costo del atraso|se pierde|perdida|cuesta el atraso", t):
        intencion = "impacto"
    elif re.search(r"cuanto dinero|cuanta plata|cuanto se invierte|monto|soles|millones|presupuesto|inversion|cuanto cuesta", t):
        intencion = "dinero"
    elif re.search(r"cuantas|cuantos|numero de|cantidad", t):
        intencion = "conteo"
    elif paralizada or tipo or nivel or deps or re.search(r"obras?|cuales|lista|mas riesgo|revisar", t):
        intencion = "lista"
    else:
        intencion = None
    return {"intencion": intencion, "departamentos": deps, "tipo_obra": tipo, "nivel": nivel, "paralizada": paralizada,
            "codigo": codigo.group(1) if codigo else None, "orden_costo": bool(re.search(r"dinero|costo|plata|caro|monto|millones", t))}


_FILTRO = """c.estado_operativo = 'ACTIVA'
             and (cast(:dep as text) is null or c.departamento = :dep)
             and (cast(:tipo as text) is null or c.tipo_obra = :tipo)
             and (cast(:nivel as text) is null or lr.nivel = :nivel)
             and (not :par or c.estado_ejecucion = 'Paralizada')"""


def _p(f: dict, dep: str | None = None) -> dict:
    return {"dep": dep if dep is not None else (f["departamentos"][0] if f["departamentos"] else None),
            "tipo": f["tipo_obra"], "nivel": f["nivel"], "par": f["paralizada"]}


def _donde(f: dict, dep: str | None = None) -> str:
    d = dep or (f["departamentos"][0] if f["departamentos"] else None)
    return f"en {lugar(d)}" if d else "en todo el Perú"


def _que(f: dict) -> str:
    partes = ["obras en ejecución"]
    if f["paralizada"]:
        partes = ["obras paralizadas"]
    if f["tipo_obra"]:
        partes.append(f"de {f['tipo_obra'].lower()}")
    if f["nivel"]:
        partes.append(f"en riesgo {f['nivel'].lower()}")
    return " ".join(partes)


def _chips(f: dict) -> list[dict]:
    c = [{"etiqueta": "Lugar", "valor": ", ".join(lugar(d) for d in f["departamentos"]) or "Todo el Perú"}]
    if f["tipo_obra"]:
        c.append({"etiqueta": "Tipo de obra", "valor": f["tipo_obra"]})
    if f["nivel"]:
        c.append({"etiqueta": "Riesgo", "valor": f["nivel"].title()})
    if f["paralizada"]:
        c.append({"etiqueta": "Estado", "valor": "Paralizada"})
    return c


COL_OBRA = [{"clave": "nombre", "titulo": "Obra", "tipo": "obra"}, {"clave": "provincia", "titulo": "Provincia", "tipo": "lugar"},
            {"clave": "score", "titulo": "Prob. de atraso", "tipo": "pct"}, {"clave": "costo", "titulo": "Costo", "tipo": "soles"}]


def _mill(x) -> str:
    return f"S/ {float(x or 0) / 1e6:,.1f} millones"


ACENTOS = {"ANCASH": "Áncash", "APURIMAC": "Apurímac", "HUANUCO": "Huánuco", "JUNIN": "Junín", "SAN MARTIN": "San Martín"}


def lugar(d: str) -> str:
    return ACENTOS.get(d, d.title())


def cap(s: str) -> str:
    return s[:1].upper() + s[1:]


def responder(pregunta: str) -> dict:
    f = interpretar(pregunta)
    base = {"pregunta": pregunta, "filtros": _chips(f), "fuente": FUENTE, "intencion": f["intencion"], "enlaces": [], "tabla": None}
    i = f["intencion"]
    if i is None:
        return {**base, "entendida": False, "sugerencias": SUGERENCIAS,
                "respuesta": "No reconocí una pregunta sobre las obras. Pruebe con un lugar, un tipo de obra o un nivel de riesgo."}

    if i == "obra":
        o = db.one("""select c.codigo_infobras, c.nombre, c.departamento, c.provincia, c.entidad, c.estado_operativo, c.estado_ejecucion,
                             c.costo, c.fin_programado, lr.nivel, lr.score
                      from cartera_obra c left join cartera_riesgo_vigente lr on lr.codigo_infobras = c.codigo_infobras
                      where c.codigo_infobras = :c""", c=f["codigo"])
        if not o:
            return {**base, "entendida": True, "respuesta": f"No hay una obra con el código INFOBRAS {f['codigo']}."}
        t = impacto.termino(f["codigo"])
        base["filtros"] = [{"etiqueta": "Código INFOBRAS", "valor": f["codigo"]}]
        txt = (f"{nombre_legible(o['nombre'])[:160]} ({(o['provincia'] or '').title()}, {lugar(o['departamento'] or '')}), "
               f"a cargo de {nombre_legible(o['entidad'])}.")
        if o["score"] is not None:
            txt += f" Probabilidad estimada de terminar con retraso: {round(100 * o['score'])} % (riesgo {o['nivel'].lower()})."
        if t.get("disponible"):
            txt += (f" Lo más probable es que termine el {t['termino_probable']:%d/%m/%Y} (debía terminar el {t['fin_programado']:%d/%m/%Y});"
                    f" el costo esperado de su atraso es {_mill(t['costo_atraso'])}.")
        return {**base, "entendida": True, "respuesta": txt, "enlaces": [{"texto": "Ver la ficha de la obra", "a": f"/cartera/{f['codigo']}"}]}

    if i == "comparar":
        filas = []
        for d in f["departamentos"][:4]:
            r = db.one(f"""select count(*) obras, count(*) filter (where lr.nivel = 'ALTO') alto,
                                  coalesce(sum(c.costo) filter (where lr.nivel = 'ALTO'), 0) monto_alto
                           from cartera_obra c left join cartera_riesgo_vigente lr on lr.codigo_infobras = c.codigo_infobras
                           where {_FILTRO}""", **_p(f, d))
            costo = sum(x["costo_atraso"] or 0 for x in impacto._todas(d)
                        if (not f["tipo_obra"] or x["tipo_obra"] == f["tipo_obra"]) and (not f["nivel"] or x["nivel"] == f["nivel"]))
            filas.append({"departamento": lugar(d), "obras": r["obras"], "alto": r["alto"],
                          "pct_alto": r["alto"] / r["obras"] if r["obras"] else None, "monto_alto": float(r["monto_alto"]), "costo_atraso": costo})
        peor = max(filas, key=lambda x: x["pct_alto"] or 0)
        return {**base, "entendida": True,
                "respuesta": f"De los lugares comparados, {peor['departamento']} tiene la mayor proporción de {_que(f)} en riesgo alto "
                             f"({round(100 * (peor['pct_alto'] or 0))} %).",
                "tabla": {"columnas": [{"clave": "departamento", "titulo": "Departamento", "tipo": "texto"},
                                       {"clave": "obras", "titulo": "Obras", "tipo": "num"}, {"clave": "alto", "titulo": "Riesgo alto", "tipo": "num"},
                                       {"clave": "pct_alto", "titulo": "% en riesgo alto", "tipo": "pct"},
                                       {"clave": "monto_alto", "titulo": "Monto en riesgo alto", "tipo": "soles"},
                                       {"clave": "costo_atraso", "titulo": "Costo del atraso", "tipo": "soles"}], "filas": filas}}

    if i in ("entidades", "contratistas"):
        tipo = "entidad" if i == "entidades" else "contratista"
        dep = f["departamentos"][0] if f["departamentos"] else None
        filas = db.rows("""select clave, nombre, obras, activas_riesgo_alto, con_resultado, tasa, p0 tasa_pais from perfil_actor
                           where tipo = :t and clasificacion = 'PEOR' and (cast(:dep as text) is null or departamento = :dep)
                           order by activas_riesgo_alto desc, tasa_ajustada desc limit 10""", t=tipo, dep=dep)
        nombre = "entidades" if tipo == "entidad" else "contratistas"
        txt = (f"Estas {nombre} {_donde(f)} terminan sus obras con retraso más seguido que el promedio del país "
               f"({round(100 * filas[0]['tasa_pais'])} %), ordenadas por cuántas obras en riesgo alto tienen hoy.") if filas else \
              f"Ninguna {nombre[:-1]} {_donde(f)} está claramente por encima del promedio del país."
        for x in filas:
            x["enlace"] = f"/actores/{tipo}/{x['clave']}"
        return {**base, "entendida": True, "respuesta": txt,
                "tabla": {"columnas": [{"clave": "nombre", "titulo": nombre.capitalize()[:-1], "tipo": "enlace"},
                                       {"clave": "obras", "titulo": "Obras", "tipo": "num"},
                                       {"clave": "activas_riesgo_alto", "titulo": "En riesgo alto hoy", "tipo": "num"},
                                       {"clave": "tasa", "titulo": "Terminan con retraso", "tipo": "pct"}], "filas": filas},
                "enlaces": [{"texto": f"Ver todas las {nombre}", "a": f"/actores?tipo={tipo}"}]}

    if i == "tipos":
        dep = f["departamentos"][0] if f["departamentos"] else None
        filas = db.rows("""select tipo_obra, count(*) obras, avg(retraso_significativo::float) tasa, percentile_cont(0.5) within group
                                  (order by sobreplazo) filter (where retraso_significativo = 1) sobreplazo
                           from cartera_obra where retraso_significativo is not null and tipo_obra is not null
                             and (cast(:dep as text) is null or departamento = :dep)
                           group by 1 having count(*) >= 30 order by 3 desc""", dep=dep)
        if not filas:
            return {**base, "entendida": True, "respuesta": f"No hay suficientes obras terminadas {_donde(f)} para comparar tipos."}
        a = filas[0]
        return {**base, "entendida": True,
                "respuesta": f"{cap(_donde(f))}, las obras de {a['tipo_obra'].lower()} son las que más terminan con retraso significativo: "
                             f"{round(100 * a['tasa'])} % de {a['obras']:,} ya terminadas.",
                "tabla": {"columnas": [{"clave": "tipo_obra", "titulo": "Tipo de obra", "tipo": "texto"},
                                       {"clave": "obras", "titulo": "Obras terminadas", "tipo": "num"},
                                       {"clave": "tasa", "titulo": "Con retraso significativo", "tipo": "pct"},
                                       {"clave": "sobreplazo", "titulo": "Cuánto se pasan (mediana)", "tipo": "pct"}], "filas": filas}}

    if i in ("dinero", "impacto"):
        r = db.one(f"""select count(*) obras, coalesce(sum(c.costo), 0) monto,
                              coalesce(sum(c.costo) filter (where lr.nivel = 'ALTO'), 0) monto_alto, count(*) filter (where lr.nivel = 'ALTO') alto
                       from cartera_obra c left join cartera_riesgo_vigente lr on lr.codigo_infobras = c.codigo_infobras where {_FILTRO}""", **_p(f))
        dep = f["departamentos"][0] if f["departamentos"] else None
        todas = [x for x in impacto._todas(dep) if (not f["tipo_obra"] or x["tipo_obra"] == f["tipo_obra"])
                 and (not f["nivel"] or x["nivel"] == f["nivel"])]
        costo = sum(x["costo_atraso"] or 0 for x in todas)
        top = sorted(todas, key=lambda x: x["costo_atraso"] or 0, reverse=True)[:8]
        txt = (f"{cap(_donde(f))} hay {r['obras']:,} {_que(f)} por {_mill(r['monto'])}; {r['alto']:,} están en riesgo alto, "
               f"por {_mill(r['monto_alto'])}. Si se atrasan como obras parecidas, el costo esperado del atraso es {_mill(costo)}.")
        return {**base, "entendida": True, "respuesta": txt,
                "tabla": {"columnas": COL_OBRA[:2] + [{"clave": "termino_probable", "titulo": "Terminaría", "tipo": "fecha"},
                                                     {"clave": "costo_atraso", "titulo": "Costo del atraso", "tipo": "soles"}], "filas": top},
                "enlaces": [{"texto": "Ver el costo del atraso", "a": "/impacto"}]}

    if i == "conteo":
        r = db.one(f"""select count(*) n, count(*) filter (where lr.nivel = 'ALTO') alto
                       from cartera_obra c left join cartera_riesgo_vigente lr on lr.codigo_infobras = c.codigo_infobras where {_FILTRO}""", **_p(f))
        txt = f"{cap(_donde(f))} hay {r['n']:,} {_que(f)}"
        if not f["nivel"] and r["n"]:
            txt += f"; {r['alto']:,} ({round(100 * r['alto'] / r['n'])} %) están en riesgo alto de atrasarse"
        return {**base, "entendida": True, "respuesta": txt + ".",
                "enlaces": [{"texto": "Ver la lista", "a": "/cartera" + (f"?nivel={f['nivel']}" if f["nivel"] else "")}]}

    # lista
    orden = "c.costo desc nulls last" if f["orden_costo"] else "lr.score desc nulls last"
    filas = db.rows(f"""select c.codigo_infobras, c.nombre, c.provincia, c.departamento, c.costo, lr.score, lr.nivel
                        from cartera_obra c left join cartera_riesgo_vigente lr on lr.codigo_infobras = c.codigo_infobras
                        where {_FILTRO} order by {orden} limit 10""", **_p(f))
    total = db.one(f"""select count(*) n from cartera_obra c left join cartera_riesgo_vigente lr on lr.codigo_infobras = c.codigo_infobras
                       where {_FILTRO}""", **_p(f))["n"]
    for x in filas:
        x["enlace"] = f"/cartera/{x['codigo_infobras']}"
    txt = (f"{cap(_donde(f))} hay {total:,} {_que(f)}. Estas son las {len(filas)} "
           f"{'de mayor monto' if f['orden_costo'] else 'con mayor probabilidad de atrasarse'}.") if filas else \
          f"No encontré {_que(f)} {_donde(f)}."
    return {**base, "entendida": True, "respuesta": txt, "tabla": {"columnas": COL_OBRA, "filas": filas} if filas else None,
            "enlaces": [{"texto": "Ver todas en la lista", "a": "/cartera"}]}


@router.get("")
def analista(pregunta: str = Query(..., min_length=3, max_length=300)):
    return responder(pregunta)
