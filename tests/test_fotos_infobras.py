"""Lectura de la galeria de avance de INFOBRAS: se extraen mes y ruta, y no se acepta un codigo que no sea numerico."""

import time

import httpx
import pytest
from fastapi import HTTPException

from sato.api.routes import cartera
from tests.conftest import requiere_servidor

HTML = """
<div class="carousel-item active">
    <div class="position-absolute" style="top:0">Mes avance: ENE 2018</div>
    <img class="d-block w-100" src="/InfobrasWeb/Archivo/ShowFile?filename=Img/imagen20180222094213.jpg&amp;contentType=image/jpg">
</div>
<div class="carousel-item ">
    <div class="position-absolute" style="top:0">Mes avance: SEP 2026</div>
    <img class="d-block w-100" src="/InfobrasWeb/Archivo/ShowFile?filename=4ee12517a5c146369705ec2f2c3eedba&amp;contentType=image/jpg">
</div>
<img src="/InfobrasWeb/Archivo/ShowFile?filename=../../web.config&amp;contentType=text/xml">
"""


@pytest.fixture(autouse=True)
def _portal_sin_pausa(monkeypatch):
    monkeypatch.setattr(cartera, "_portal_caido_hasta", 0.0)
    monkeypatch.delenv("SATO_INFOBRAS_PORTAL", raising=False)


def test_extrae_mes_y_ruta_de_cada_foto():
    fotos = cartera._FOTO.findall(HTML)
    assert fotos == [
        ("ENE 2018", "/InfobrasWeb/Archivo/ShowFile?filename=Img/imagen20180222094213.jpg"),
        ("SEP 2026", "/InfobrasWeb/Archivo/ShowFile?filename=4ee12517a5c146369705ec2f2c3eedba"),
    ]


@pytest.mark.parametrize("codigo", ["abc", "1; drop", "https:evil", "1234567890"])
def test_rechaza_codigos_no_numericos(codigo):
    with pytest.raises(HTTPException) as e:
        cartera.fotos(codigo)
    assert e.value.status_code == 422


def test_portal_caido_no_rompe_la_ficha(monkeypatch):

    def falla(_):
        raise httpx.ConnectError("sin red")

    monkeypatch.setattr(cartera, "_leer_portal", lambda c, _f=falla: (_f(c), None))
    cartera._fotos_cache.pop("999", None)
    r = cartera.fotos("999")
    assert r["fotos"] == [] and r["disponible"] is False and "999" not in cartera._fotos_cache


def test_portal_caido_devuelve_la_ultima_copia_guardada(monkeypatch):

    def falla(_):
        raise httpx.ConnectError("sin red")

    vieja = (0.0, {"fotos": [{"mes": "Ene 2026", "url": "u"}], "total": 1})
    monkeypatch.setattr(cartera, "_leer_portal", lambda c, _f=falla: (_f(c), None))
    monkeypatch.setattr(cartera, "_galeria_guardada", lambda c: vieja)
    cartera._fotos_cache.pop("998", None)
    r = cartera.fotos("998")
    assert r["disponible"] and r["desactualizada"] and r["total"] == 1


def test_copia_reciente_evita_consultar_el_portal(monkeypatch):

    def no_llamar(_):
        raise AssertionError("no debia consultar el portal")

    monkeypatch.setattr(cartera, "_leer_portal", lambda c, _f=no_llamar: (_f(c), None))
    monkeypatch.setattr(cartera, "_galeria_guardada", lambda c: (time.time() - 60, {"fotos": [], "total": 0}))
    cartera._fotos_cache.pop("997", None)
    r = cartera.fotos("997")
    assert r["disponible"] and not r["desactualizada"]


def test_lectura_nueva_se_guarda(monkeypatch):
    guardadas = {}
    monkeypatch.setattr(cartera, "_leer_portal", lambda c, _f=lambda c: [{"mes": "Feb 2026", "url": "a"}, {"mes": "Ene 2026", "url": "b"}]: (_f(c), None))
    monkeypatch.setattr(cartera, "_galeria_guardada", lambda c: None)
    monkeypatch.setattr(cartera, "_guardar_galeria", lambda c, f, t, fi=None: guardadas.update({c: (f, t)}))
    cartera._fotos_cache.pop("996", None)
    r = cartera.fotos("996")
    assert r["total"] == 2 and guardadas["996"][1] == 2


@requiere_servidor
def test_galeria_persiste_en_la_base():
    from sato.api import db

    if not db.one("select 1 x from information_schema.tables where table_schema = 'sato' and table_name = 'infobras_galeria'"):
        pytest.skip("migracion 006 no aplicada")
    try:
        cartera._guardar_galeria("000000001", [{"mes": "Ene 2026", "url": "u"}], 1)
        g = cartera._galeria_guardada("000000001")
        assert g and g[1]["total"] == 1 and g[1]["fotos"][0]["mes"] == "Ene 2026"
    finally:
        db.execute("delete from infobras_galeria where codigo_infobras = '000000001'")


def test_portal_caido_se_pausa_y_no_se_vuelve_a_esperar(monkeypatch):
    llamadas = []

    def falla(c):
        llamadas.append(c)
        raise httpx.ConnectTimeout("sin respuesta")

    monkeypatch.setattr(cartera, "_leer_portal", lambda c, _f=falla: (_f(c), None))
    monkeypatch.setattr(cartera, "_galeria_guardada", lambda c: None)
    for c in ("995", "994"):
        cartera._fotos_cache.pop(c, None)
        assert cartera.fotos(c)["disponible"] is False
    assert llamadas == ["995"]  # la segunda ficha no espera al portal caido


def test_sin_portal_sirve_la_copia_mensual_sin_consultarlo(monkeypatch):
    def no_llamar(c):
        raise AssertionError("no debe consultar el portal")

    monkeypatch.setenv("SATO_INFOBRAS_PORTAL", "0")
    monkeypatch.setattr(cartera, "_leer_portal", lambda c, _f=no_llamar: (_f(c), None))
    hace_20_dias = time.time() - 20 * 24 * 3600
    monkeypatch.setattr(cartera, "_galeria_guardada", lambda c: (hace_20_dias, {"fotos": [{"mes": "Nov 2026", "url": "u"}], "total": 1}))
    cartera._fotos_cache.pop("993", None)
    r = cartera.fotos("993")
    assert r["disponible"] and not r["desactualizada"] and r["total"] == 1
    monkeypatch.setattr(cartera, "_galeria_guardada", lambda c: None)
    cartera._fotos_cache.pop("992", None)
    assert cartera.fotos("992")["disponible"] is False
