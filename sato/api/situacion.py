"""Situacion actual de una obra de la cartera: en plazo, con el plazo vencido, paralizada o terminada.

La pregunta util cambia con la situacion. Mientras la obra esta dentro de su plazo, SATO estima el riesgo de que termine
con retraso. Cuando el plazo ya vencio y la obra sigue en ejecucion, el retraso dejo de ser un riesgo: es un hecho, y lo
que importa es cuanto lleva, cuanto falta y cuando terminaria. Si INFOBRAS ya la reporta terminada, no hay nada que
anticipar.

Fuentes, de la mas reciente a la mas antigua:
  1. La ficha publica de INFOBRAS (copia mensual del equipo local o consulta directa): estado, ultimo % de avance fisico
     y su mes, inicio y fin vigente (reprogramado si hubo ampliaciones).
  2. El dato abierto de INFOBRAS (tabla infobras_obra, con su fecha de consulta): fin reprogramado, avance y ampliaciones.
  3. La cartera (cartera_obra): fin programado original.
"""

from __future__ import annotations

import calendar
import datetime as dt
import html
import re

_MESES = {m: i for i, m in enumerate(("ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"), 1)}
_H = r'<h6[^>]*>\s*{}\s*</h6>\s*<h5[^>]*>\s*([^<]+?)\s*</h5>'
_ESTADO = re.compile(_H.format(r"Estado de ejecuci(?:&#243;|ó|�)n"), re.I)
_AVANCE = re.compile(_H.format(r"%\s*Avance f(?:&#237;|í|�)sico"), re.I)
_INICIO = re.compile(_H.format(r"Fecha de inicio"), re.I)
_FIN = re.compile(_H.format(r"Fecha de finalizaci(?:&#243;|ó|�)n") + r'(\s*<p[^>]*>[^<]*reprogramada)?', re.I)
_PCT_MES = re.compile(r"([\d.,]+)\s*%(?:\s*\(([A-Z]{3})\s+(\d{4})\))?", re.I)
_DMY = re.compile(r"(\d{2})/(\d{2})/(\d{4})")

DIAS_MES = 30.44
DIAS_CONTEO = 7


def _fecha(txt: str | None) -> dt.date | None:
    m = _DMY.search(txt or "")
    if not m:
        return None
    try:
        return dt.date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
    except ValueError:
        return None


def leer_ficha(pagina: str) -> dict | None:
    """Estado, avance y fechas de la ficha publica de INFOBRAS (resumen de la obra); None si la pagina no los trae."""
    estado = _ESTADO.search(pagina)
    if not estado:
        return None
    out: dict = {"estado": html.unescape(estado.group(1)).strip()}
    if m := _AVANCE.search(pagina):
        p = _PCT_MES.search(html.unescape(m.group(1)))
        if p:
            out["avance_fisico"] = float(p.group(1).replace(",", "."))
            if p.group(2) and p.group(2).upper() in _MESES:
                out["mes_avance"] = f"{int(p.group(3)):04d}-{_MESES[p.group(2).upper()]:02d}"
    if m := _INICIO.search(pagina):
        out["fecha_inicio"] = _iso(_fecha(m.group(1)))
    if m := _FIN.search(pagina):
        out["fecha_fin"] = _iso(_fecha(m.group(1)))
        out["fin_reprogramado"] = bool(m.group(2))
    return {k: v for k, v in out.items() if v is not None}


def _iso(d: dt.date | None) -> str | None:
    return d.isoformat() if d else None


def _d(v) -> dt.date | None:
    if v is None or isinstance(v, dt.date) and not isinstance(v, dt.datetime):
        return v
    if isinstance(v, dt.datetime):
        return v.date()
    try:
        return dt.date.fromisoformat(str(v)[:10])
    except ValueError:
        return None


def fin_de_mes(mes: str) -> dt.date:
    a, m = int(mes[:4]), int(mes[5:7])
    return dt.date(a, m, calendar.monthrange(a, m)[1])


def fase_de(estado: str | None) -> str:
    e = (estado or "").lower()
    if re.search(r"finaliz|culmin|liquid|conclu|terminad", e):
        return "TERMINADA"
    if "paraliz" in e:
        return "PARALIZADA"
    if re.search(r"ejecuci|proceso|activ", e):
        return "EN_EJECUCION"
    return "SIN_DATO"


def ritmo(avance: float | None, inicio: dt.date | None, al: dt.date | None) -> dict | None:
    """Proyeccion lineal: si siguiera avanzando al ritmo promedio que lleva, cuando llegaria al 100 %."""
    if avance is None or not inicio or not al or not 0 < avance < 100:
        return None
    meses = (al - inicio).days / DIAS_MES
    if meses < 2:
        return None
    por_mes = avance / meses
    faltan = (100 - avance) / por_mes
    return {"avance_mensual": round(por_mes, 2), "meses_restantes": round(faltan, 1),
            "termino": al + dt.timedelta(days=round(faltan * DIAS_MES))}


def situacion(obra: dict, ib: dict | None, ficha: dict | None, hoy: dt.date) -> dict:
    """Situacion de la obra hoy, con la fecha de cada dato. `ficha` incluye `consultado` (fecha de la copia)."""
    ib = ib or {}
    ficha = ficha or {}
    consultado = _d(ficha.get("consultado"))
    estado, estado_al, fuente = ficha.get("estado"), consultado, "ficha"
    if not estado and ib.get("estado_ejecucion"):
        estado, estado_al, fuente = ib["estado_ejecucion"], _d(ib.get("fecha_consulta")), "datos_abiertos"
    if not estado:
        estado, estado_al, fuente = obra.get("estado_ejecucion"), None, "cartera"
    fin_original = _d(obra.get("fin_programado"))
    fin_vigente = _d(ficha.get("fecha_fin")) or _d(ib.get("fecha_fin_reprogramada")) or fin_original
    if ficha.get("avance_fisico") is not None:
        avance, mes = ficha["avance_fisico"], ficha.get("mes_avance")
        avance_al = fin_de_mes(mes) if mes else consultado
    else:
        avance, mes, avance_al = ib.get("avance_fisico_real"), None, _d(ib.get("fecha_consulta"))
    inicio = _d(ficha.get("fecha_inicio")) or _d(obra.get("fecha_inicio"))
    fase = fase_de(estado)
    if fase == "SIN_DATO" and obra.get("estado_operativo") == "ACTIVA":
        fase = "EN_EJECUCION"
    vencida = fase in ("EN_EJECUCION", "PARALIZADA") and fin_vigente is not None and fin_vigente < hoy
    if avance is not None and avance >= 100 and fase == "EN_EJECUCION":
        fase = "TERMINADA"  # 100 % de avance reportado: ejecucion fisica concluida aunque falte el cierre
        vencida = False
    out = {
        "fase": "VENCIDA" if vencida and fase == "EN_EJECUCION" else fase,
        "estado": estado,
        "estado_al": _iso(estado_al),
        "fuente": fuente,
        "fin_original": _iso(fin_original),
        "fin_vigente": _iso(fin_vigente),
        # 1 o 2 dias de diferencia son solo la forma de contar el plazo (inicio + plazo o dia inclusive), no una ampliacion
        "reprogramado": bool(fin_vigente and fin_original and abs((fin_vigente - fin_original).days) > DIAS_CONTEO),
        "ampliaciones": ib.get("n_modificaciones_plazo"),
        "dias_ampliados": ib.get("dias_modificacion_plazo"),
        "dias_vencida": (hoy - fin_vigente).days if vencida and fin_vigente else 0,
        "dias_desde_original": (hoy - fin_original).days if vencida and fin_original else 0,
        "avance_fisico": avance,
        "mes_avance": mes,
        "avance_al": _iso(avance_al),
        "al_ritmo_actual": None,
        "hoy": hoy.isoformat(),
    }
    if out["fase"] in ("EN_EJECUCION", "VENCIDA"):
        r = ritmo(avance, inicio, avance_al)
        if r:
            out["al_ritmo_actual"] = {**r, "termino": r["termino"].isoformat()}
    # hasta cuando se sabe con certeza que seguia en ejecucion (condiciona la estimacion de termino)
    out["activa_al"] = _iso(max((x for x in (estado_al, avance_al) if x), default=None)) if out["fase"] in ("EN_EJECUCION", "VENCIDA", "PARALIZADA") else None
    return out
