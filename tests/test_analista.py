"""Amauta analista: interpretacion de preguntas (reglas) y respuestas con consultas fijas."""

import pytest

from sato.api.routes import analista as a
from tests.conftest import requiere_bd

DEPS = ["AREQUIPA", "CUSCO", "LA LIBERTAD", "LIMA", "MADRE DE DIOS", "PIURA", "LAMBAYEQUE", "JUNIN", "SAN MARTIN"]


@pytest.fixture(autouse=True)
def _deps(monkeypatch):
    monkeypatch.setattr(a, "departamentos", lambda: DEPS)


@pytest.mark.parametrize("pregunta,intencion,deps,tipo,nivel", [
    ("¿Cuántas obras en riesgo alto hay en Arequipa?", "conteo", ["AREQUIPA"], None, "ALTO"),
    ("¿Qué colegios en Cusco tienen más riesgo?", "lista", ["CUSCO"], "Educación/Cultura", "ALTO"),
    ("¿Cuánto dinero está en riesgo en Madre de Dios?", "dinero", ["MADRE DE DIOS"], None, None),
    ("¿Qué entidades de Lima se atrasan más?", "entidades", ["LIMA"], None, None),
    ("Compara Piura y Lambayeque", "comparar", ["LAMBAYEQUE", "PIURA"], None, None),
    ("¿Qué tipo de obra se atrasa más en Junín?", "tipos", ["JUNIN"], None, None),
    ("obras de agua en la libertad", "lista", ["LA LIBERTAD"], "Vivienda Construcción Y Saneamiento", None),
    ("¿Qué contratistas de San Martín se atrasan más?", "contratistas", ["SAN MARTIN"], None, None),
    ("¿Cuándo terminaría la obra 151408?", "obra", [], None, None),
    ("hola, ¿qué tal?", None, [], None, None),
])
def test_interpretar(pregunta, intencion, deps, tipo, nivel):
    f = a.interpretar(pregunta)
    assert f["intencion"] == intencion
    assert sorted(f["departamentos"]) == sorted(deps)
    assert f["tipo_obra"] == tipo
    assert f["nivel"] == nivel


def test_no_confunde_palabras_dentro_de_otras():
    # «terminaria» contiene «mina» y «colegio» termina en «o »: no deben activar tipo de obra ni comparacion
    assert a.interpretar("¿Cuándo terminaría la obra 123456?")["tipo_obra"] is None
    assert a.interpretar("colegios en Cusco")["intencion"] == "lista"


def test_paralizadas():
    f = a.interpretar("¿Qué obras están paralizadas en Piura?")
    assert f["paralizada"] and f["intencion"] == "lista"


def test_no_entendida_sugiere_preguntas():
    r = a.responder("hola")
    assert r["entendida"] is False and r["sugerencias"]


@requiere_bd
@pytest.mark.parametrize("pregunta", a.SUGERENCIAS)
def test_responde_las_sugerencias(api_client, pregunta, monkeypatch):
    monkeypatch.undo()
    r = api_client.get("/api/v1/analista", params={"pregunta": pregunta})
    assert r.status_code == 200
    d = r.json()
    assert d["entendida"] and d["respuesta"]
    if d["tabla"]:
        claves = {c["clave"] for c in d["tabla"]["columnas"]}
        assert all(claves <= set(f) for f in d["tabla"]["filas"])


@requiere_bd
def test_entrada_maliciosa_no_rompe(api_client, monkeypatch):
    monkeypatch.undo()
    for p in ["'; drop table cartera_obra; --", "<script>alert(1)</script> obras en Lima", "x" * 301]:
        r = api_client.get("/api/v1/analista", params={"pregunta": p})
        assert r.status_code in (200, 422)
