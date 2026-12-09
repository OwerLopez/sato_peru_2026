"""Costo del atraso, fecha probable de termino e informe ejecutivo por zona.

Las funciones puras se prueban siempre; las rutas, contra la base cargada (se omiten sin ella).
"""

from datetime import date, timedelta
from io import BytesIO

import pytest

from sato.api.routes import impacto
from tests.conftest import requiere_bd

TABLA = {"seguimiento": {b: {"n": 500, "q10": -0.1 + b / 100, "q50": 0.2 + b / 10, "q90": 1.5 + b / 5, "atraso_medio": 0.3 + b / 10}
                         for b in range(10)}}


def test_costo_social_con_tasa_de_invierte_pe():
    # un anio de atraso sobre S/ 100 millones cuesta el 8 % de oportunidad
    assert impacto.costo_social(100e6, 365) == pytest.approx(8e6)
    assert impacto.costo_social(100e6, 0) == 0.0
    assert impacto.costo_social(None, 100) is None
    assert impacto.costo_social(100e6, 730) == pytest.approx(100e6 * (1.08**2 - 1))


def test_estimar_ordena_el_rango_y_no_termina_antes_del_corte():
    fin = date(2026, 1, 1)
    corte = date(2026, 6, 1)
    obra = {"modelo": "seguimiento", "score": 0.85, "plazo_dias": 400, "fin_programado": fin, "costo": 50e6}
    e = impacto.estimar(obra, TABLA, corte)
    assert e["termino_desde"] <= e["termino_probable"] <= e["termino_hasta"]
    assert e["termino_desde"] >= corte  # la obra sigue abierta: no puede haber terminado antes del corte
    c = TABLA["seguimiento"][8]
    assert e["termino_probable"] == max(corte, fin + timedelta(days=round(400 * c["q50"])))
    assert e["dias_atraso_esperados"] == round(400 * c["atraso_medio"])
    assert e["costo_atraso"] == pytest.approx(impacto.costo_social(50e6, 400 * c["atraso_medio"]))


def test_mas_riesgo_mas_atraso_esperado():
    base = {"modelo": "seguimiento", "plazo_dias": 300, "fin_programado": date(2027, 1, 1), "costo": 10e6}
    bajo = impacto.estimar({**base, "score": 0.15}, TABLA, None)
    alto = impacto.estimar({**base, "score": 0.85}, TABLA, None)
    assert alto["costo_atraso"] > bajo["costo_atraso"]
    assert alto["termino_probable"] > bajo["termino_probable"]


def test_celda_con_pocas_obras_usa_la_vecina():
    t = {"inicio": {9: {"n": 15}, 8: {"n": 2410, "q50": 1}}}
    assert impacto._celda(t, "inicio", 9)["n"] == 2410
    assert impacto._celda(t, "otro", 3) is None


@pytest.mark.parametrize("obra", [
    {"modelo": "seguimiento", "score": None, "plazo_dias": 100, "fin_programado": date(2026, 1, 1)},
    {"modelo": "seguimiento", "score": 0.5, "plazo_dias": 0, "fin_programado": date(2026, 1, 1)},
    {"modelo": "seguimiento", "score": 0.5, "plazo_dias": 100, "fin_programado": None},
])
def test_sin_datos_suficientes_no_se_estima(obra):
    assert impacto.estimar(obra, TABLA, None) is None


@requiere_bd
def test_validacion_temporal_del_rango(api_client):
    r = api_client.get("/api/v1/impacto/metodo").json()
    v = r["validacion"]
    assert v["obras"] > 1000
    # el rango nominal es del 80 %: lo observado en anios no vistos debe quedar cerca
    assert 0.7 <= v["cobertura"] <= 0.92
    assert r["tasa_social"] == 0.08


@requiere_bd
def test_cartera_ordenada_por_costo(api_client):
    r = api_client.get("/api/v1/impacto/cartera", params={"limite": 30}).json()
    costos = [x["costo_atraso"] or 0 for x in r["items"]]
    assert costos == sorted(costos, reverse=True)
    assert r["total"] >= len(r["items"]) > 0
    for x in r["items"]:
        assert x["termino_desde"] <= x["termino_probable"] <= x["termino_hasta"]


@requiere_bd
def test_termino_de_una_obra(api_client):
    cod = api_client.get("/api/v1/impacto/cartera", params={"limite": 1}).json()["items"][0]["codigo_infobras"]
    r = api_client.get(f"/api/v1/cartera/{cod}/termino").json()
    assert r["disponible"] and r["costo_atraso"] > 0
    assert api_client.get("/api/v1/cartera/abc/termino").status_code == 422
    assert api_client.get("/api/v1/cartera/1/termino").json()["disponible"] is False


@requiere_bd
@pytest.mark.parametrize("dep", [None, "AREQUIPA"])
def test_informe_zona_pdf_y_excel(api_client, dep):
    from openpyxl import load_workbook

    p = {"departamento": dep} if dep else {}
    pdf = api_client.get("/api/v1/informe/zona.pdf", params=p)
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    assert "attachment" in pdf.headers["content-disposition"]
    x = api_client.get("/api/v1/informe/zona.xlsx", params=p)
    assert x.status_code == 200
    wb = load_workbook(BytesIO(x.content))
    assert {"Resumen", "Alertas 60 días", "Costo del atraso", "Lugares", "Entidades", "Método"} <= set(wb.sheetnames)
    assert wb["Costo del atraso"].max_row > 1


@requiere_bd
@pytest.mark.parametrize("dep,codigo", [("NARNIA", 404), ("<script>", 422), ("A" * 80, 422)])
def test_informe_zona_rechaza_departamentos_invalidos(api_client, dep, codigo):
    assert api_client.get("/api/v1/informe/zona.pdf", params={"departamento": dep}).status_code == codigo
