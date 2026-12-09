"""Lectura de la galeria de avance de INFOBRAS: se extraen mes y ruta, y no se acepta un codigo que no sea numerico."""

import pytest
from fastapi import HTTPException

from sato.api.routes import cartera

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
    import httpx

    def falla(_):
        raise httpx.ConnectError("sin red")

    monkeypatch.setattr(cartera, "_leer_fotos", falla)
    cartera._fotos_cache.pop("999", None)
    r = cartera.fotos("999")
    assert r["fotos"] == [] and r["disponible"] is False and "999" not in cartera._fotos_cache
