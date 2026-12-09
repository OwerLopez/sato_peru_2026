"""Informe ejecutivo de una zona (todo el pais o un departamento) en PDF y en Excel.

Reune en un solo documento lo que muestra el centro de control: cifras de la zona, obras a revisar primero (alerta a
60 dias), obras con mayor costo esperado del atraso y su fecha probable de termino, donde se concentran las alertas,
entidades que suelen terminar con retraso, y el metodo con su validacion. Mismo sistema visual que el informe por obra.
"""

from __future__ import annotations

import datetime as dt
import io
import re
from xml.sax.saxutils import escape

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from reportlab.graphics.shapes import Drawing, Rect, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import cm
from reportlab.platypus import BaseDocTemplate, Frame, KeepTogether, PageTemplate, Paragraph, Spacer, Table, TableStyle

from sato.api import db
from sato.api.routes import impacto, radar
from sato.api.routes.informe import (
    ANCHO,
    COLOR,
    FONDO,
    LINEA,
    MARCA,
    MARCA_900,
    SUAVE,
    _estilos,
    _fecha,
    _Lienzo,
    _p,
    _pct,
    _seccion,
    _tabla,
    nombre_legible,
)
from sato.api.security import audit

router = APIRouter(tags=["informes"])

NIVEL_TXT = {"ALTO": "Alto", "MEDIO": "Medio", "BAJO": "Bajo"}


def _zona(departamento: str | None) -> str | None:
    if departamento is None:
        return None
    d = departamento.strip().upper()
    if not re.fullmatch(r"[A-ZÁÉÍÓÚÑ ]{3,40}", d):
        raise HTTPException(422, "departamento invalido")
    if not db.one("select 1 from cartera_obra where departamento = :d limit 1", d=d):
        raise HTTPException(404, "No hay obras registradas en ese departamento")
    return d


def _dia(x) -> str:
    """Fecha dd/mm/aaaa tambien cuando llega como texto ISO."""
    if isinstance(x, str):
        try:
            x = dt.date.fromisoformat(x[:10])
        except ValueError:
            return x
    return _fecha(x)


def _millones(x) -> str:
    return "-" if x is None else f"S/ {float(x) / 1e6:,.1f} millones"


def datos_zona(departamento: str | None) -> dict:
    """Todo lo que lleva el informe, con las mismas consultas que la interfaz."""
    res = radar.resumen(departamento=departamento)
    alertas = radar.radar_cuaderno(departamento=departamento, provincia=None, sector=None, nivel=None, limite=1000)["items"]
    costo = sorted(impacto._todas(departamento), key=lambda f: f["costo_atraso"] or 0, reverse=True)
    entidades = db.rows(
        """select nombre, departamento, obras, activas, activas_riesgo_alto, con_resultado, tasa, p0 tasa_nacional, clasificacion
           from perfil_actor where tipo = 'entidad' and clasificacion = 'PEOR'
             and (cast(:dep as text) is null or departamento = :dep)
           order by activas_riesgo_alto desc, tasa_ajustada desc limit 200""",
        dep=departamento,
    )
    return {"zona": departamento, "resumen": res, "alertas": alertas, "costo": costo, "entidades": entidades,
            "metodo": impacto.tabla_plazos()["validacion"], "emitido": dt.datetime.now()}


# ---------------------------------------------------------------------------------------------------------------------
# PDF
# ---------------------------------------------------------------------------------------------------------------------

def _barras(filas: list[dict], ancho: float) -> Drawing:
    """Barras horizontales de obras en riesgo alto por lugar (las 10 primeras)."""
    filas = [f for f in filas if f["alto"]][:10]
    alto_fila = 14
    d = Drawing(ancho, max(alto_fila * len(filas), 20))
    mx = max((f["alto"] for f in filas), default=1)
    eti = 4.2 * cm
    for i, f in enumerate(filas):
        y = d.height - (i + 1) * alto_fila + 3
        d.add(String(0, y + 1, nombre_legible(f["ambito"])[:28], fontName="Helvetica", fontSize=7.4, fillColor=MARCA_900))
        w = (ancho - eti - 1.2 * cm) * f["alto"] / mx
        d.add(Rect(eti, y, w, 8, fillColor=COLOR["ALTO"], strokeColor=None))
        d.add(String(eti + w + 4, y + 1, f"{f['alto']:,}", fontName="Helvetica-Bold", fontSize=7.4, fillColor=MARCA_900))
    return d


def construir_pdf(z: dict) -> bytes:
    st = _estilos()
    r = z["resumen"]
    nombre_zona = nombre_legible(z["zona"]) if z["zona"] else "Todo el Perú"
    E: list = []
    E.append(_p("INFORME EJECUTIVO DE ALERTA TEMPRANA", st["sobre"]))
    E.append(Paragraph(escape(nombre_zona), st["titulo"]))
    E.append(_p(f"Datos al {_dia(r['fecha_corte_cuaderno'])} (cuaderno de obra digital) y al {_dia(r['fecha_corte_cartera'])} (Contraloría, INFOBRAS).", st["obra"]))
    E.append(Spacer(1, 10))

    total_costo = sum(f["costo_atraso"] or 0 for f in z["costo"])
    kpis = [
        ("Obras vigiladas", f"{r['consolidado']['obras']:,}", "cuaderno digital e INFOBRAS"),
        ("En riesgo alto", f"{r['consolidado']['alto']:,}", "revisar primero"),
        ("Monto en riesgo alto", _millones(r["consolidado"]["monto_alto"]), f"de {_millones(r['consolidado']['monto'])}"),
        ("Costo esperado de los atrasos", _millones(total_costo), "dinero detenido, tasa social 8 %"),
    ]
    celdas = [[Paragraph(f"<font size=7 color='#4b5a6d'><b>{escape(t.upper())}</b></font><br/><font size=13><b>{escape(v)}</b></font><br/>"
                         f"<font size=7 color='#4b5a6d'>{escape(x)}</font>", st["cuerpo"]) for t, v, x in kpis]]
    k = Table(celdas, colWidths=[ANCHO / 4] * 4)
    k.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), FONDO), ("LINEBEFORE", (1, 0), (-1, 0), 0.6, LINEA),
                           ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 8), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    E += [k, Spacer(1, 14)]

    # 01 alertas a 60 dias
    altas = [a for a in z["alertas"] if a["nivel"] == "ALTO"][:12]
    E.append(_seccion(1, "Obras a revisar primero: podrían atrasarse en los próximos 60 días", st))
    E.append(Spacer(1, 6))
    if altas:
        filas = [[_p(h, st["cab_tabla"]) for h in ("Obra", "Lugar", "Entidad", "Prob.")]]
        filas += [[_p(nombre_legible(a["nombre"])[:110], st["celda"]), _p(nombre_legible(a["provincia"]), st["celda"]),
                   _p(nombre_legible(a["entidad"])[:50], st["celda"]), _p(_pct(a["score"], 0), st["der"])] for a in altas]
        E.append(_tabla(filas, [ANCHO * 0.47, ANCHO * 0.15, ANCHO * 0.28, ANCHO * 0.1], alinear_der=(3,)))
    else:
        E.append(_p("No hay obras con cuaderno digital en riesgo alto en esta zona.", st["cuerpo"]))
    E.append(Spacer(1, 14))

    # 02 costo del atraso
    E.append(_seccion(2, "Dónde se pierde más dinero: costo esperado del atraso y fecha probable de término", st))
    E.append(Spacer(1, 6))
    filas = [[_p(h, st["cab_tabla"]) for h in ("Obra", "Riesgo", "Terminaría (rango del 80 %)", "Costo del atraso")]]
    for f in z["costo"][:12]:
        filas.append([_p(nombre_legible(f["nombre"])[:100] + f" · {nombre_legible(f['provincia'])}", st["celda"]),
                      _p(NIVEL_TXT.get(f["nivel"], f["nivel"]), st["celda"]),
                      _p(f"{_dia(f['termino_probable'])} ({_dia(f['termino_desde'])} a {_dia(f['termino_hasta'])})", st["celda"]),
                      _p(_millones(f["costo_atraso"]), st["der"])])
    E.append(_tabla(filas, [ANCHO * 0.45, ANCHO * 0.1, ANCHO * 0.27, ANCHO * 0.18], alinear_der=(3,)))
    E.append(Spacer(1, 14))

    # 03 donde se concentran
    unidad = "provincia" if z["zona"] else "departamento"
    E.append(KeepTogether([_seccion(3, f"Dónde se concentran las obras en riesgo alto (por {unidad})", st), Spacer(1, 8),
                           _barras(r["distribucion"], ANCHO)]))
    E.append(Spacer(1, 14))

    # 04 entidades
    E.append(_seccion(4, "Entidades que terminan sus obras con retraso más seguido que el promedio del país", st))
    E.append(Spacer(1, 6))
    if z["entidades"]:
        filas = [[_p(h, st["cab_tabla"]) for h in ("Entidad", "Obras", "En riesgo alto hoy", "Con retraso", "Promedio país")]]
        filas += [[_p(nombre_legible(e["nombre"])[:70], st["celda"]), _p(f"{e['obras']:,}", st["der"]), _p(f"{e['activas_riesgo_alto']:,}", st["der"]),
                   _p(_pct(e["tasa"], 0), st["der"]), _p(_pct(e["tasa_nacional"], 0), st["der"])] for e in z["entidades"][:10]]
        E.append(_tabla(filas, [ANCHO * 0.48, ANCHO * 0.1, ANCHO * 0.16, ANCHO * 0.13, ANCHO * 0.13], alinear_der=(1, 2, 3, 4)))
    else:
        E.append(_p("Ninguna entidad de esta zona está claramente por encima del promedio del país.", st["cuerpo"]))
    E.append(Spacer(1, 14))

    # 05 metodo
    v = z["metodo"]
    E.append(_seccion(5, "Cómo se calcula y qué tan confiable es", st))
    E.append(Spacer(1, 6))
    for t in (
        "Alerta a 60 días: probabilidad de que la obra incurra en la causal de atraso del 80 % (RLCE art. 203 / RLGCP art. 207), "
        "estimada cada mes con el cuaderno de obra digital y validada con meses que el modelo no conocía.",
        "Fecha probable de término: se toman las obras ya terminadas con un riesgo parecido y se mide cuánto se pasaron de su plazo; "
        "el rango va del 10 % que menos se atrasó al 10 % que más se atrasó. "
        + (f"Comprobado con {v['obras']:,} obras de {v['anios'][0]} y {v['anios'][1]} que el cálculo no usó: "
           f"{_pct(v['cobertura'], 0)} terminó dentro del rango (objetivo: {_pct(v['cobertura_nominal'], 0)})." if v.get("cobertura") else ""),
        f"Costo del atraso: costo de oportunidad del dinero de la obra detenido durante los días de atraso esperados, con la {impacto.FUENTE_TASA}. "
        "Sirve para priorizar; no es un gasto contable.",
        "Límites: las estimaciones no determinan responsabilidades ni reemplazan la visita a la obra. Las obras que siguen abiertas tras atrasos "
        "muy largos aún no forman parte de la base, por lo que el extremo superior del rango puede quedarse corto.",
    ):
        E.append(Paragraph(escape(t), st["cuerpo"]))
        E.append(Spacer(1, 4))
    E.append(Spacer(1, 8))
    E.append(_p("Fuentes: OECE (cuaderno de obra digital, SEACE), Contraloría General de la República (INFOBRAS), MEF (SIAF, Invierte.pe).", st["chico"]))

    emitido = z["emitido"]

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
        c.drawString(3.3 * cm, A4[1] - 0.95 * cm, f"Informe ejecutivo · {nombre_zona}")
        c.drawRightString(A4[0] - 1.8 * cm, A4[1] - 0.95 * cm, f"Emitido el {emitido:%d/%m/%Y %H:%M}")
        c.setStrokeColor(LINEA)
        c.line(1.8 * cm, 1.45 * cm, A4[0] - 1.8 * cm, 1.45 * cm)
        c.setFont("Helvetica", 6.8)
        c.setFillColor(SUAVE)
        c.drawString(1.8 * cm, 1.05 * cm, "Documento técnico elaborado con datos abiertos oficiales. No es un documento oficial ni determina responsabilidades.")
        c.restoreState()

    buf = io.BytesIO()
    doc = BaseDocTemplate(buf, pagesize=A4, leftMargin=1.8 * cm, rightMargin=1.8 * cm, topMargin=2.2 * cm, bottomMargin=1.9 * cm,
                          title=f"Informe ejecutivo de alerta temprana · {nombre_zona}", author="SATO", creator="SATO")
    marco = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    doc.addPageTemplates([PageTemplate(id="p", frames=[marco], onPage=pagina)])
    doc.build(E, canvasmaker=_Lienzo)
    return buf.getvalue()


# ---------------------------------------------------------------------------------------------------------------------
# Excel
# ---------------------------------------------------------------------------------------------------------------------

def construir_xlsx(z: dict) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    cab = Font(bold=True, color="FFFFFF")
    relleno = PatternFill("solid", fgColor="0A1C30")
    r = z["resumen"]
    nombre_zona = nombre_legible(z["zona"]) if z["zona"] else "Todo el Perú"

    def hoja(titulo: str, columnas: list[tuple[str, int, str | None]], filas: list[list]):
        ws = wb.create_sheet(titulo)
        ws.append([c[0] for c in columnas])
        for i, (_, ancho, _) in enumerate(columnas, 1):
            ws.column_dimensions[get_column_letter(i)].width = ancho
            celda = ws.cell(row=1, column=i)
            celda.font, celda.fill = cab, relleno
            celda.alignment = Alignment(vertical="center", wrap_text=True)
        for f in filas:
            ws.append(f)
        for i, (_, _, fmt) in enumerate(columnas, 1):
            if fmt:
                for (c,) in ws.iter_rows(min_row=2, min_col=i, max_col=i):
                    c.number_format = fmt
        ws.freeze_panes = "A2"
        if filas:
            ws.auto_filter.ref = ws.dimensions
        return ws

    ws = wb.active
    ws.title = "Resumen"
    ws["A1"] = f"SATO · Informe ejecutivo · {nombre_zona}"
    ws["A1"].font = Font(bold=True, size=14)
    ws["A2"] = f"Emitido el {z['emitido']:%d/%m/%Y %H:%M}. Datos al {_dia(r['fecha_corte_cuaderno'])} (cuaderno digital) y al {_dia(r['fecha_corte_cartera'])} (INFOBRAS)."
    filas = [
        ("Obras vigiladas", r["consolidado"]["obras"], "#,##0"),
        ("Obras en riesgo alto", r["consolidado"]["alto"], "#,##0"),
        ("Monto total (S/)", float(r["consolidado"]["monto"] or 0), "#,##0"),
        ("Monto en riesgo alto (S/)", float(r["consolidado"]["monto_alto"] or 0), "#,##0"),
        ("Costo esperado de los atrasos (S/)", sum(f["costo_atraso"] or 0 for f in z["costo"]), "#,##0"),
        ("Cobertura validada del rango de término", z["metodo"].get("cobertura"), "0.0%"),
    ]
    for i, (t, v, fmt) in enumerate(filas, 4):
        ws.cell(row=i, column=1, value=t).font = Font(bold=True)
        ws.cell(row=i, column=2, value=v).number_format = fmt
    ws.column_dimensions["A"].width = 42
    ws.column_dimensions["B"].width = 22

    hoja("Alertas 60 días", [("Obra", 70, None), ("Departamento", 16, None), ("Provincia", 18, None), ("Entidad", 40, None),
                              ("Probabilidad", 13, "0.0%"), ("Nivel", 9, None), ("Monto (S/)", 16, "#,##0"), ("Cuaderno", 38, None)],
         [[a["nombre"], a["departamento"], a["provincia"], a["entidad"], a["score"], a["nivel"], float(a["monto"]) if a["monto"] else None,
           str(a["cuaderno_id"])] for a in z["alertas"]])
    hoja("Costo del atraso", [("Código INFOBRAS", 15, None), ("Obra", 70, None), ("Departamento", 16, None), ("Provincia", 18, None),
                               ("Entidad", 40, None), ("Riesgo", 9, None), ("Probabilidad", 13, "0.0%"), ("Costo (S/)", 16, "#,##0"),
                               ("Fin programado", 14, "dd/mm/yyyy"), ("Término probable", 15, "dd/mm/yyyy"), ("Término desde", 14, "dd/mm/yyyy"),
                               ("Término hasta", 14, "dd/mm/yyyy"), ("Días de atraso esperados", 14, "#,##0"), ("Costo del atraso (S/)", 18, "#,##0")],
         [[f["codigo_infobras"], f["nombre"], f["departamento"], f["provincia"], f["entidad"], f["nivel"], f["score"],
           float(f["costo"]) if f["costo"] else None, f["fin_programado"], f["termino_probable"], f["termino_desde"], f["termino_hasta"],
           f["dias_atraso_esperados"], f["costo_atraso"]] for f in z["costo"]])
    hoja("Lugares", [("Provincia" if z["zona"] else "Departamento", 24, None), ("Obras evaluadas", 15, "#,##0"), ("En riesgo alto", 14, "#,##0")],
         [[d["ambito"], d["evaluadas"], d["alto"]] for d in r["distribucion"]])
    hoja("Entidades", [("Entidad", 60, None), ("Departamento", 16, None), ("Obras", 10, "#,##0"), ("Activas", 10, "#,##0"),
                        ("En riesgo alto hoy", 14, "#,##0"), ("Con resultado", 13, "#,##0"), ("Con retraso", 12, "0.0%"), ("Promedio país", 13, "0.0%")],
         [[e["nombre"], e["departamento"], e["obras"], e["activas"], e["activas_riesgo_alto"], e["con_resultado"], e["tasa"], e["tasa_nacional"]]
          for e in z["entidades"]])
    m = wb.create_sheet("Método")
    for t in (
        "Alerta a 60 días: probabilidad de incurrir en la causal de atraso del 80 % en los próximos 60 días (cuaderno de obra digital).",
        "Término probable: mediana del sobreplazo de obras terminadas con riesgo parecido; rango = percentiles 10 y 90.",
        f"Validación del rango: {z['metodo'].get('obras')} obras de {z['metodo']['anios'][0]}-{z['metodo']['anios'][1]}; cobertura {z['metodo'].get('cobertura')}.",
        f"Costo del atraso: costo x ((1 + 8 %)^(días/365) - 1). {impacto.FUENTE_TASA}.",
        "Fuentes: OECE, Contraloría (INFOBRAS), MEF. Documento técnico; no determina responsabilidades.",
    ):
        m.append([t])
    m.column_dimensions["A"].width = 140
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _nombre_archivo(zona: str | None, ext: str) -> str:
    base = (zona or "peru").lower().replace(" ", "-")
    return f"sato_informe_{base}_{dt.date.today():%Y%m%d}.{ext}"


@router.get("/informe/zona.pdf")
def informe_zona_pdf(request: Request, departamento: str | None = None):
    z = datos_zona(_zona(departamento))
    pdf = construir_pdf(z)
    audit(request, "INFORME_ZONA_PDF", None, f"zona:{z['zona'] or 'PERU'}")
    return StreamingResponse(io.BytesIO(pdf), media_type="application/pdf",
                             headers={"Content-Disposition": f'attachment; filename="{_nombre_archivo(z["zona"], "pdf")}"'})


@router.get("/informe/zona.xlsx")
def informe_zona_xlsx(request: Request, departamento: str | None = None):
    z = datos_zona(_zona(departamento))
    x = construir_xlsx(z)
    audit(request, "INFORME_ZONA_XLSX", None, f"zona:{z['zona'] or 'PERU'}")
    return StreamingResponse(io.BytesIO(x), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="{_nombre_archivo(z["zona"], "xlsx")}"'})
