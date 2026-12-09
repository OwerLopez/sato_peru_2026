"""Veredicto de una obra de la cartera nacional (INFOBRAS): un informe que reune todo lo que el sistema sabe de ella.

Une en un solo dictamen el riesgo vigente y sus razones, la fecha probable de termino y el costo del atraso, la historia
del riesgo mes a mes, las paralizaciones reportadas por la Contraloria, las fotos de avance (con deteccion de fotos
repetidas, el mismo metodo dHash que usa el navegador) y el historial de la entidad y del contratista.

El veredicto se arma con reglas explicitas a partir de esas senales (`componer`): no hay un segundo modelo escondido.
"""

from __future__ import annotations

import datetime as dt
import io
import time
from concurrent.futures import ThreadPoolExecutor, wait
from xml.sax.saxutils import escape

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import cm
from reportlab.platypus import BaseDocTemplate, Frame, KeepTogether, PageTemplate, Paragraph, Spacer, Table, TableStyle

from sato.api import db, lake
from sato.api.routes import cartera, impacto
from sato.api.routes.informe import (
    ANCHO,
    COLOR,
    FONDO,
    LINEA,
    MARCA,
    MARCA_900,
    SUAVE,
    SUAVE_NIVEL,
    _estilos,
    _fecha,
    _insignia,
    _Lienzo,
    _p,
    _pct,
    _seccion,
    _soles,
    _tabla,
    nombre_legible,
)
from sato.api.security import audit

router = APIRouter(tags=["informes"])

UMBRAL_REPETIDA = 6  # bits distintos de 64; igual que web/src/lib/recorte.ts
MAX_FOTOS_HUELLA = 24
PRESUPUESTO_FOTOS_S = 12.0
MESES = {"Ene": 1, "Feb": 2, "Mar": 3, "Abr": 4, "May": 5, "Jun": 6, "Jul": 7, "Ago": 8, "Set": 9, "Sep": 9, "Oct": 10, "Nov": 11, "Dic": 12}
_huellas: dict[str, str] = {}
_HUELLAS_MAX = 20_000


# ---------------------------------------------------------------------------------------------------------------------
# Fotos repetidas (huella perceptual dHash de 64 bits)
# ---------------------------------------------------------------------------------------------------------------------

def dhash(imagen) -> str:
    """Huella de 64 bits: compara cada pixel con su vecino derecho en una miniatura gris de 9 x 8."""
    g = imagen.convert("RGB").resize((9, 8)).getdata()
    gris = [0.299 * r + 0.587 * v + 0.114 * a for r, v, a in g]
    hexa = ""
    for y in range(8):
        byte = 0
        for x in range(8):
            byte = (byte << 1) | (1 if gris[y * 9 + x] > gris[y * 9 + x + 1] else 0)
        hexa += f"{byte:02x}"
    return hexa


def hamming(a: str, b: str) -> int:
    return bin(int(a, 16) ^ int(b, 16)).count("1")


def repetidas(fotos: list[dict]) -> list[list[str]]:
    """Grupos de meses distintos que reportaron la misma foto (cada foto con 'mes' y 'hash'); solo grupos de dos o mas meses."""
    con = [f for f in fotos if f.get("hash")]
    usados: set[int] = set()
    grupos = []
    for i, f in enumerate(con):
        if i in usados:
            continue
        grupo = [i] + [j for j in range(i + 1, len(con)) if j not in usados and hamming(f["hash"], con[j]["hash"]) <= UMBRAL_REPETIDA]
        usados.update(grupo)
        meses = list(dict.fromkeys(con[j]["mes"] for j in grupo))
        if len(meses) > 1:  # dos fotos iguales del mismo informe mensual no indican avance falso
            grupos.append(meses)
    return grupos


def _huella_url(url: str) -> str | None:
    if url in _huellas:
        return _huellas[url]
    from PIL import Image

    try:
        with httpx.Client(timeout=8, follow_redirects=True, headers={"User-Agent": "SATO-alerta-temprana (consulta publica)"}) as cli:
            r = cli.get(url)
            r.raise_for_status()
        h = dhash(Image.open(io.BytesIO(r.content)))
    except Exception:  # noqa: BLE001 - una foto ilegible o caida no invalida el resto
        return None
    if len(_huellas) >= _HUELLAS_MAX:
        _huellas.pop(next(iter(_huellas)))
    _huellas[url] = h
    return h


def huellas(fotos: list[dict], presupuesto: float = PRESUPUESTO_FOTOS_S) -> tuple[list[dict], bool]:
    """Agrega 'hash' a cada foto en paralelo; devuelve (fotos, completo). Las que ya traen huella (guardada por
    sato.services.galerias) no se descargan; lo que no llega a tiempo queda sin huella."""
    out = [dict(f) for f in fotos[:MAX_FOTOS_HUELLA]]
    faltan = [i for i, f in enumerate(out) if not f.get("hash")]
    if not faltan:
        return out, True
    ex = ThreadPoolExecutor(max_workers=6)
    futuros = {ex.submit(_huella_url, out[i]["url"]): i for i in faltan}
    hechos, pendientes = wait(futuros, timeout=presupuesto)
    ex.shutdown(wait=False, cancel_futures=True)
    for fut in hechos:
        out[futuros[fut]]["hash"] = fut.result()
    return out, not pendientes and all(f.get("hash") for f in out)


def mes_a_fecha(mes: str | None) -> dt.date | None:
    try:
        m, a = mes.split()
        return dt.date(int(a), MESES[m.title()[:3]], 1)
    except (AttributeError, ValueError, KeyError):
        return None


# ---------------------------------------------------------------------------------------------------------------------
# Datos y dictamen
# ---------------------------------------------------------------------------------------------------------------------

def _actor(tipo: str, clave: str | None) -> dict | None:
    if not clave:
        return None
    return db.one("""select tipo, clave, nombre, obras, con_resultado, tasa, tasa_ajustada, p0 tasa_nacional, clasificacion
                     from perfil_actor where tipo = :t and clave = :c""", t=tipo, c=clave)


def _dia(x) -> str:
    """dd/mm/aaaa de una fecha o de su texto ISO."""
    if isinstance(x, str):
        try:
            x = dt.date.fromisoformat(x[:10])
        except ValueError:
            return x
    return _fecha(x)


def _mes_anio(x) -> str:
    d = dt.date.fromisoformat(x[:10]) if isinstance(x, str) else x
    return f"{('enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre')[d.month - 1]} de {d.year}"


def _avance_txt(sit: dict) -> str:
    if sit.get("avance_fisico") is None:
        return ""
    cuando = f" ({_mes_anio(sit['mes_avance'] + '-01')})" if sit.get("mes_avance") else ""
    return f"{sit['avance_fisico']:.0f} % de avance físico{cuando}"


def componer(o: dict, vigente: dict | None, termino: dict, actores: list[dict], paralizaciones: list[dict],
             fotos: dict, hoy: dt.date, sit: dict | None = None) -> dict:
    """Dictamen con reglas explicitas: nivel del modelo + senales de los datos oficiales -> titular, senales y acciones.

    `sit` (situacion de hoy, ver sato.api.situacion) cambia la pregunta: con el plazo vigente vencido el retraso ya es un
    hecho y el dictamen habla de cuanto lleva y cuando terminaria; si INFOBRAS la reporta terminada, no hay que anticipar.
    """
    senales: list[dict] = []
    acciones: list[str] = []
    sit = sit or {}

    def senal(texto: str, agrava: bool = True):
        senales.append({"texto": texto, "agrava": agrava})

    activa = o.get("estado_operativo") == "ACTIVA"
    if activa and sit.get("fase") == "TERMINADA":
        al = f" al {_dia(sit['estado_al'])}" if sit.get("estado_al") else ""
        avance = f" con {_avance_txt(sit)}" if sit.get("avance_fisico") is not None else ""
        if vigente:
            senal(f"SATO estimó un riesgo {vigente['nivel'].lower()} de terminar con retraso mientras estaba en ejecución.", False)
        fin = sit.get("fin_vigente")
        return {"titular": f"INFOBRAS la reporta {(sit.get('estado') or 'terminada').lower()}{al}{avance}", "tono": "BAJO",
                "senales": senales, "acciones": ["Verificar en la liquidación si terminó dentro de su plazo vigente"
                                                 + (f" ({_dia(fin)})." if fin else ".")], "activa": False}
    if not activa:
        obs = o.get("retraso_significativo")
        sp = o.get("sobreplazo")
        if obs is None:
            titular, tono = "Obra cerrada: aún no se puede saber si terminó a tiempo", "BAJO"
        elif obs:
            titular, tono = f"Obra terminada con retraso significativo ({_pct(sp, 0)} sobre su plazo)", "ALTO"
        else:
            titular, tono = "Obra terminada dentro de un margen razonable de su plazo", "BAJO"
        return {"titular": titular, "tono": tono, "senales": senales, "acciones": acciones, "activa": False}

    if paralizaciones:
        u = paralizaciones[-1]
        causal = f": {u['causal'].strip().rstrip('.').lower()}" if u.get("causal") else ""
        senal(f"La Contraloría la reportó paralizada al {_fecha(u['fecha_corte'])}{causal}.")
        acciones.append("Revisar el informe de control de la Contraloría y si la causal de paralización ya se resolvió.")

    vencida = sit.get("fase") == "VENCIDA"
    if sit:
        fin_v = sit.get("fin_vigente")
        if vencida:
            ampl = f", ya reprogramado desde el {_dia(sit['fin_original'])}" if sit.get("reprogramado") else ""
            al = f"; al {_dia(sit['estado_al'])} seguía en ejecución" if sit.get("estado_al") else "; sigue en ejecución"
            avance = f" con {_avance_txt(sit)}" if sit.get("avance_fisico") is not None else ""
            senal(f"Su plazo vigente venció el {_dia(fin_v)}{ampl} (hace {sit['dias_vencida']:,} días){al}{avance}.")
            acciones.append("Exigir a la entidad un cronograma de recuperación con fecha de término comprometida y "
                            "evaluar la penalidad por mora si el atraso no tiene ampliación aprobada.")
    else:
        fin = o.get("fin_programado")
        if fin and fin < hoy:
            vencida = True
            senal(f"Su plazo programado venció el {_fecha(fin)} ({(hoy - fin).days:,} días) y sigue en ejecución.")
            acciones.append("Confirmar si hay ampliaciones de plazo aprobadas; si no las hay, evaluar la penalidad por mora.")

    if termino.get("disponible"):
        dias = termino.get("dias_atraso_esperados") or 0
        rango = f" (rango del 80 %: {_dia(termino['termino_desde'])} a {_dia(termino['termino_hasta'])})"
        fin_v = sit.get("fin_vigente") if sit else None
        if termino.get("metodo") == "avance":
            parecidas = "con el plazo ya vencido " if dt.date.fromisoformat(str(termino["avance_al"])[:10]) > o["fin_programado"] else ""
            tarde = (dt.date.fromisoformat(str(termino["termino_probable"])[:10]) - dt.date.fromisoformat(fin_v)).days if fin_v else 0
            al = dt.date.fromisoformat(str(termino["avance_al"])[:10])
            meses = max(1, round((dt.date.fromisoformat(str(termino["termino_probable"])[:10]) - al).days / 30.44))
            senal(f"De las obras ya terminadas que reportaron un avance parecido ({termino['avance_fisico']:.0f} %) {parecidas}, la mitad "
                  f"tardó más de {meses} {'mes' if meses == 1 else 'meses'} en terminar desde ese reporte: fecha probable "
                  f"{_dia(termino['termino_probable'])}{rango}.".replace(" ,", ","), vencida or tarde > 30)
            if not vencida and tarde > 30:
                acciones.append("Pedir a la entidad cómo recuperará el ritmo de avance para cumplir su plazo vigente.")
        elif termino.get("condicionado"):
            senal(f"Obras parecidas que seguían abiertas con este mismo atraso terminaron hacia el "
                  f"{_dia(termino['termino_probable'])}{rango}.")
        elif dias > 0:
            senal(f"Obras parecidas se atrasan en promedio {dias:,} días; terminaría hacia el {_dia(termino['termino_probable'])}.", dias >= 30)

    grupos = fotos.get("repetidas") or []
    if grupos:
        meses = sum(len(g) for g in grupos)
        ejemplo = ", ".join(grupos[0])
        senal(f"La entidad reportó fotos repetidas en {meses} informes mensuales distintos (la misma foto en {ejemplo}).")
        acciones.append("Verificar el avance en campo: una foto repetida no demuestra avance de la obra.")
    ultima = mes_a_fecha(fotos.get("ultimo_mes"))
    if fotos.get("disponible") and fotos.get("total", 0) == 0:
        senal("La entidad no ha publicado fotos de avance en INFOBRAS.")
        acciones.append("Pedir a la entidad que registre en INFOBRAS el avance mensual con fotos.")
    elif ultima and (hoy - ultima).days > 120:
        senal(f"La última foto de avance publicada es de {fotos['ultimo_mes']}: más de cuatro meses sin reportar.")
        acciones.append("Pedir a la entidad que registre en INFOBRAS el avance mensual con fotos.")

    for a in actores:
        quien = "La entidad" if a["tipo"] == "entidad" else "El contratista"
        if a.get("clasificacion") == "PEOR":
            senal(f"{quien} termina sus obras con retraso más seguido que el promedio del país "
                  f"({_pct(a['tasa'], 0)} de {a['con_resultado']:,} obras frente a {_pct(a['tasa_nacional'], 0)}).")
            if a["tipo"] == "entidad":
                acciones.append("Pedir a la entidad las causas de los atrasos de sus obras anteriores y cómo las evita en esta.")
        elif a.get("clasificacion") == "MEJOR":
            senal(f"{quien} termina sus obras con retraso menos seguido que el promedio del país "
                  f"({_pct(a['tasa'], 0)} de {a['con_resultado']:,} obras).", agrava=False)

    agravantes = sum(s["agrava"] for s in senales)
    nivel = (vigente or {}).get("nivel")
    if vencida and sit:
        avance = f" y va en {sit['avance_fisico']:.0f} % de avance" if sit.get("avance_fisico") is not None else ""
        titular, tono = f"Atraso confirmado: su plazo venció hace {sit['dias_vencida']:,} días{avance}", "ALTO"
    elif nivel == "ALTO" or (nivel == "MEDIO" and agravantes >= 2) or agravantes >= 3:
        titular, tono = "Revisar ahora: es probable que esta obra termine con un retraso significativo", "ALTO"
        acciones.insert(0, "Pedir a la entidad el cronograma vigente y la última valorización, y contrastarlos con el avance real.")
    elif nivel == "MEDIO" or agravantes >= 1:
        titular, tono = "Vigilar de cerca: hay señales de atraso que conviene seguir cada mes", "MEDIO"
    elif nivel == "BAJO":
        titular, tono = "Sin señales de alerta por ahora", "BAJO"
    else:
        titular, tono = "Sin estimación de riesgo vigente: se revisa con las señales disponibles", "MEDIO" if agravantes else "BAJO"
    if not acciones:
        acciones.append("Seguir la obra en el próximo reporte mensual.")
    return {"titular": titular, "tono": tono, "senales": senales, "acciones": list(dict.fromkeys(acciones)), "activa": True}


def datos_obra(codigo: str, revisar_fotos: bool = True) -> dict:
    o = db.one("select * from cartera_obra where codigo_infobras = :c", c=codigo)
    if not o:
        raise HTTPException(404, "Obra no encontrada")
    riesgos = db.rows("""select id, tipo, fecha_corte, score, nivel from cartera_riesgo where codigo_infobras = :c
                         order by fecha_corte, tipo""", c=codigo)
    seg = [r for r in riesgos if r["tipo"] == "seguimiento"]
    serie = seg or [r for r in riesgos if r["tipo"] == "inicio"]
    vigente = serie[-1] if serie else None
    razones = db.rows("""select rango, descripcion, valor, shap from cartera_explicacion where riesgo_id = :r
                         order by rango limit 6""", r=vigente["id"]) if vigente else []
    termino = impacto.termino(codigo) if o.get("estado_operativo") == "ACTIVA" else {"disponible": False}
    try:
        sit = cartera.situacion_de(o, lake.infobras(codigo))
    except Exception:  # noqa: BLE001 - sin lakehouse se usa solo la ficha guardada y la cartera
        sit = cartera.situacion_de(o, None)
    actores = [a for a in (_actor("entidad", o.get("codigo_entidad")), _actor("contratista", o.get("ruc_ejecucion"))) if a]
    paralizaciones = db.rows("""select fecha_corte, avance_fisico, causal from contraloria_paralizada
                                where codigo_infobras = :c or (cui = :cui and :cui is not null) order by fecha_corte""",
                             c=codigo, cui=o.get("cui"))
    try:
        g = cartera.fotos(codigo)
    except Exception:  # noqa: BLE001 - sin galeria el informe se emite igual y lo dice
        g = {"disponible": False, "fotos": [], "total": 0}
    fotos = {"disponible": g.get("disponible", False), "total": g.get("total", 0), "desactualizada": g.get("desactualizada", False),
             "ultimo_mes": g["fotos"][0]["mes"] if g.get("fotos") else None, "revisadas": 0, "completo": True, "repetidas": []}
    if revisar_fotos and g.get("fotos"):
        if cartera.portal_habilitado():
            con, completo = huellas(g["fotos"])
        else:  # sin acceso al portal: solo las huellas guardadas por el equipo local
            con = g["fotos"][:MAX_FOTOS_HUELLA]
            completo = all(f.get("hash") for f in con)
        fotos.update(revisadas=sum(1 for f in con if f.get("hash")), completo=completo, repetidas=repetidas(con))
    card = (db.one("select valor from configuracion where clave = 'modelo_cartera'") or {}).get("valor") or {}
    hoy = dt.date.today()
    return {"obra": o, "vigente": vigente, "serie": serie[-12:], "razones": razones, "termino": termino, "actores": actores,
            "paralizaciones": paralizaciones, "fotos": fotos, "umbrales": card.get("umbrales"),
            "situacion": sit, "veredicto": componer(o, vigente, termino, actores, paralizaciones, fotos, hoy, sit),
            "emitido": dt.datetime.now(), "codigo": codigo}


# ---------------------------------------------------------------------------------------------------------------------
# PDF
# ---------------------------------------------------------------------------------------------------------------------

def _kpi_plazo(o: dict, sit: dict) -> tuple[str, str, str]:
    """Plazo vigente (con ampliaciones) y, si lo hay, el ultimo avance fisico reportado o los dias de atraso."""
    fin = sit.get("fin_vigente") or o.get("fin_programado")
    detalle = nombre_legible(sit.get("estado") or o.get("estado_ejecucion")) or ""
    if sit.get("avance_fisico") is not None:
        detalle = f"{sit['avance_fisico']:.1f} % de avance".replace(".", ",")
    if sit.get("fase") == "VENCIDA":
        detalle = f"vencido hace {sit['dias_vencida']:,} días; " + detalle
    return ("Plazo vigente" if sit.get("reprogramado") else "Término programado", _dia(fin), detalle)


def construir_pdf(d: dict) -> bytes:
    st = _estilos()
    o, v, vig = d["obra"], d["veredicto"], d["vigente"]
    E: list = []
    E.append(_p("VEREDICTO DE OBRA · CARTERA NACIONAL", st["sobre"]))
    E.append(Paragraph(escape(nombre_legible(o["nombre"])[:240]), st["titulo"]))
    lugar = " · ".join(nombre_legible(x) for x in (o.get("distrito"), o.get("provincia"), o.get("departamento")) if x)
    E.append(_p(f"{lugar}. Código INFOBRAS {d['codigo']}" + (f", CUI {o['cui']}" if o.get("cui") else "") + ".", st["obra"]))
    E.append(Spacer(1, 10))

    # recuadro del veredicto
    tono = v["tono"]
    cuerpo = [_insignia(vig["nivel"] if vig else tono), Spacer(1, 6),
              Paragraph(f"<font size=12.5><b>{escape(v['titular'])}</b></font>", st["cuerpo"])]
    if vig:
        cuerpo.append(Spacer(1, 4))
        cuerpo.append(_p(f"Probabilidad estimada de retraso significativo: {_pct(vig['score'], 0)} (riesgo {vig['nivel'].lower()}), "
                         f"estimada al {_fecha(vig['fecha_corte'])}.", st["cuerpo"]))
    caja = Table([[cuerpo]], colWidths=[ANCHO])
    caja.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), SUAVE_NIVEL[tono]), ("LINEBEFORE", (0, 0), (0, 0), 3, COLOR[tono]),
                              ("LEFTPADDING", (0, 0), (-1, -1), 12), ("TOPPADDING", (0, 0), (-1, -1), 10), ("BOTTOMPADDING", (0, 0), (-1, -1), 10)]))
    E += [caja, Spacer(1, 10)]

    kpis = [("Monto", _soles(o.get("costo")), nombre_legible(o.get("modalidad")) or ""),
            ("Inicio", _fecha(o.get("fecha_inicio")), f"plazo de {o['plazo_dias']:,} días" if o.get("plazo_dias") else ""),
            _kpi_plazo(o, d.get("situacion") or {}),
            ("Término probable", _fecha(d["termino"].get("termino_probable")) if d["termino"].get("disponible") else "—",
             f"costo del atraso {_soles(d['termino'].get('costo_atraso'))}" if d["termino"].get("disponible") else "sin estimación")]
    celdas = [[Paragraph(f"<font size=7 color='#4b5a6d'><b>{escape(t.upper())}</b></font><br/><font size=11.5><b>{escape(str(x))}</b></font><br/>"
                         f"<font size=7 color='#4b5a6d'>{escape(str(s))}</font>", st["cuerpo"]) for t, x, s in kpis]]
    k = Table(celdas, colWidths=[ANCHO / 4] * 4)
    k.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), FONDO), ("LINEBEFORE", (1, 0), (-1, 0), 0.6, LINEA),
                           ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 7), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    E += [k, Spacer(1, 14)]

    n = 0

    def seccion(t):
        nonlocal n
        n += 1
        return _seccion(n, t, st)

    # señales y acciones
    E.append(seccion("Por qué: señales de los datos oficiales"))
    E.append(Spacer(1, 6))
    if v["senales"]:
        for s in v["senales"]:
            marca = "<font color='#b42318'><b>▲</b></font>" if s["agrava"] else "<font color='#067647'><b>▼</b></font>"
            E.append(Paragraph(f"{marca}&nbsp;&nbsp;{escape(s['texto'])}", st["cuerpo"]))
            E.append(Spacer(1, 3))
    else:
        E.append(_p("No hay señales adicionales de atraso en los datos de la Contraloría, el MEF y OECE.", st["cuerpo"]))
    if v["activa"]:
        E.append(Spacer(1, 8))
        E.append(Paragraph("<b>Qué hacer</b>", st["cuerpo"]))
        E.append(Spacer(1, 2))
        for i, a in enumerate(v["acciones"], 1):
            E.append(_p(f"{i}. {a}", st["cuerpo"]))
    E.append(Spacer(1, 14))

    # razones del modelo
    if d["razones"]:
        E.append(seccion("Qué pesa más en la estimación del modelo"))
        E.append(Spacer(1, 6))
        filas = [[_p(h, st["cab_tabla"]) for h in ("Rasgo de la obra", "Efecto")]]
        filas += [[_p(r["descripcion"] or r["valor"] or "", st["celda"]), _p("sube el riesgo" if (r["shap"] or 0) > 0 else "lo baja", st["celda"])]
                  for r in d["razones"]]
        E.append(_tabla(filas, [ANCHO * 0.8, ANCHO * 0.2]))
        E.append(Spacer(1, 14))

    # historia del riesgo
    if len(d["serie"]) > 1:
        E.append(seccion("Cómo ha cambiado el riesgo mes a mes"))
        E.append(Spacer(1, 6))
        filas = [[_p(h, st["cab_tabla"]) for h in ("Corte", "Probabilidad", "Nivel")]]
        filas += [[_p(_fecha(r["fecha_corte"]), st["celda"]), _p(_pct(r["score"], 0), st["der"]), _p(r["nivel"].title(), st["celda"])]
                  for r in reversed(d["serie"])]
        E.append(_tabla(filas, [ANCHO * 0.4, ANCHO * 0.3, ANCHO * 0.3], alinear_der=(1,)))
        E.append(Spacer(1, 14))

    # fotos
    f = d["fotos"]
    E.append(seccion("Fotos de avance publicadas en INFOBRAS"))
    E.append(Spacer(1, 6))
    if not f["disponible"]:
        txt = "No se pudo consultar la galería de INFOBRAS al emitir el informe."
    elif f["total"] == 0:
        txt = "La entidad no ha publicado fotos de avance."
    else:
        txt = f"{f['total']:,} fotos publicadas; la más reciente es de {f['ultimo_mes']}. "
        if f["revisadas"]:
            txt += (f"Se compararon {f['revisadas']} fotos entre sí: " + (
                f"{len(f['repetidas'])} grupo(s) de meses con la misma foto ({'; '.join(', '.join(g) for g in f['repetidas'])})."
                if f["repetidas"] else "no hay fotos repetidas entre meses."))
            if not f["completo"]:
                txt += " Las demás fotos no se compararon."
        if f["desactualizada"]:
            txt += " La galería es la última copia guardada: el portal no respondió."
    E.append(_p(txt, st["cuerpo"]))
    E.append(Spacer(1, 14))

    # actores
    E.append(seccion("Historial de la entidad y del contratista"))
    E.append(Spacer(1, 6))
    if d["actores"]:
        CLASE = {"PEOR": "peor que el promedio", "MEJOR": "mejor que el promedio", "SIMILAR": "similar al promedio", "INSUFICIENTE": "pocas obras para comparar"}
        filas = [[_p(h, st["cab_tabla"]) for h in ("Actor", "Obras", "Con retraso", "Promedio país", "Comparación")]]
        filas += [[_p(f"{'Entidad' if a['tipo'] == 'entidad' else 'Contratista'}: {nombre_legible(a['nombre'])[:70]}", st["celda"]),
                   _p(f"{a['obras']:,}", st["der"]), _p(_pct(a["tasa"], 0) if a["tasa"] is not None else "—", st["der"]),
                   _p(_pct(a["tasa_nacional"], 0), st["der"]), _p(CLASE.get(a["clasificacion"], ""), st["celda"])] for a in d["actores"]]
        E.append(_tabla(filas, [ANCHO * 0.42, ANCHO * 0.1, ANCHO * 0.14, ANCHO * 0.14, ANCHO * 0.2], alinear_der=(1, 2, 3)))
    else:
        E.append(_p("No hay historial suficiente de la entidad ni del contratista en INFOBRAS.", st["cuerpo"]))
    if d["paralizaciones"]:
        E.append(Spacer(1, 10))
        filas = [[_p(h, st["cab_tabla"]) for h in ("Reporte de paralización", "Avance físico", "Causal")]]
        filas += [[_p(_fecha(p["fecha_corte"]), st["celda"]), _p(_pct(p["avance_fisico"], 0) if p["avance_fisico"] is not None else "—", st["der"]),
                   _p((p["causal"] or "")[:160], st["celda"])] for p in d["paralizaciones"][-6:]]
        E.append(_tabla(filas, [ANCHO * 0.2, ANCHO * 0.15, ANCHO * 0.65], alinear_der=(1,)))
    E.append(Spacer(1, 14))

    # metodo
    E.append(KeepTogether([seccion("Cómo se llega al veredicto"), Spacer(1, 6), *[
        x for t in (
            "Probabilidad de retraso significativo: modelo entrenado con el historial de obras públicas de INFOBRAS (obras que terminaron más de "
            "30 % por encima de su plazo), validado con años que el modelo no conocía. Se recalcula con cada carga de datos.",
            "Fecha probable de término y costo del atraso: atraso observado en obras ya terminadas con un riesgo parecido; el costo es el valor del "
            f"dinero de la obra detenido durante el atraso esperado; {impacto.FUENTE_TASA[0].lower() + impacto.FUENTE_TASA[1:]}. Sirve para priorizar; no es un gasto contable.",
            "Fotos repetidas: se compara la huella visual (dHash de 64 bits) de cada foto mensual; dos fotos con 6 bits distintos o menos se "
            "consideran la misma imagen.",
            "El veredicto combina la probabilidad del modelo con las señales listadas mediante reglas fijas y públicas. No determina "
            "responsabilidades ni reemplaza la visita a la obra.",
        ) for x in (Paragraph(escape(t), st["cuerpo"]), Spacer(1, 4))]]))
    E.append(Spacer(1, 6))
    E.append(_p("Fuentes: Contraloría General de la República (INFOBRAS, reportes de obras paralizadas), MEF (SIAF), OECE (perfil de actores).", st["chico"]))

    emitido = d["emitido"]

    def pagina(c, doc):
        c.saveState()
        c.setFillColor(MARCA_900)
        c.rect(0, A4[1] - 1.5 * cm, A4[0], 1.5 * cm, fill=1, stroke=0)
        c.setFillColor(MARCA)
        c.rect(0, A4[1] - 1.58 * cm, A4[0], 0.08 * cm, fill=1, stroke=0)
        c.setFillColor(colors.white)
        c.setFont("Helvetica-Bold", 13)
        c.drawString(1.8 * cm, A4[1] - 0.95 * cm, "SATO")
        c.setFont("Helvetica", 7.6)
        c.drawString(3.3 * cm, A4[1] - 0.95 * cm, f"Veredicto de obra · INFOBRAS {d['codigo']}")
        c.drawRightString(A4[0] - 1.8 * cm, A4[1] - 0.95 * cm, f"Emitido el {emitido:%d/%m/%Y %H:%M}")
        c.setStrokeColor(LINEA)
        c.line(1.8 * cm, 1.45 * cm, A4[0] - 1.8 * cm, 1.45 * cm)
        c.setFont("Helvetica", 6.8)
        c.setFillColor(SUAVE)
        c.drawString(1.8 * cm, 1.05 * cm, "Documento técnico elaborado con datos abiertos oficiales. No es un documento oficial ni determina responsabilidades.")
        c.restoreState()

    buf = io.BytesIO()
    doc = BaseDocTemplate(buf, pagesize=A4, leftMargin=1.8 * cm, rightMargin=1.8 * cm, topMargin=2.2 * cm, bottomMargin=1.9 * cm,
                          title=f"Veredicto de obra · INFOBRAS {d['codigo']}", author="SATO", creator="SATO")
    marco = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    doc.addPageTemplates([PageTemplate(id="p", frames=[marco], onPage=pagina)])
    doc.build(E, canvasmaker=_Lienzo)
    return buf.getvalue()


def _validar(codigo: str) -> str:
    if not codigo.isdigit() or len(codigo) > 9:
        raise HTTPException(422, "codigo invalido")
    return codigo


@router.get("/cartera/{codigo}/veredicto")
def veredicto(codigo: str, fotos: bool = True):
    """Veredicto en JSON (lo mismo que el PDF), para mostrarlo en la ficha de la obra."""
    d = datos_obra(_validar(codigo), revisar_fotos=fotos)
    return {k: d[k] for k in ("veredicto", "vigente", "termino", "actores", "paralizaciones", "fotos", "situacion")}


@router.get("/cartera/{codigo}/informe.pdf")
def veredicto_pdf(codigo: str, request: Request):
    t0 = time.time()
    d = datos_obra(_validar(codigo))
    pdf = construir_pdf(d)
    audit(request, "VEREDICTO_OBRA_PDF", None, f"infobras:{codigo} {time.time() - t0:.1f}s")
    return StreamingResponse(io.BytesIO(pdf), media_type="application/pdf",
                             headers={"Content-Disposition": f'attachment; filename="SATO_veredicto_{codigo}.pdf"'})
