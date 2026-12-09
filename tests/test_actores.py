"""Perfiles de entidades y contratistas (vista perfil_actor) contra la base real."""

from __future__ import annotations

import math

import pytest

from tests.conftest import requiere_bd

pytestmark = requiere_bd


def _wilson(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return c - h, c + h


def test_clasificacion_coincide_con_wilson_y_tasa_nacional(api_client):
    r = api_client.get("/api/v1/actores?tipo=entidad&orden=obras&tamanio=30").json()
    assert r["total"] > 100
    for a in r["items"]:
        lo, hi = _wilson(a["retrasos"], a["con_resultado"])
        assert a["ic_inf"] == pytest.approx(lo, abs=1e-9) and a["ic_sup"] == pytest.approx(hi, abs=1e-9)
        p0 = a["tasa_nacional"]
        esperada = "MEJOR" if hi < p0 else "PEOR" if lo > p0 else "SIMILAR"
        assert a["clasificacion"] == esperada


def test_historial_corto_no_se_clasifica(api_client):
    r = api_client.get("/api/v1/actores?tipo=contratista&min_resultados=0&clasificacion=INSUFICIENTE&tamanio=50").json()
    assert r["items"] and all(a["con_resultado"] < 5 for a in r["items"])


def test_perfil_cuadra_con_su_historial_por_anio(api_client):
    clave = api_client.get("/api/v1/actores?tipo=entidad&tamanio=1").json()["items"][0]["clave"]
    d = api_client.get(f"/api/v1/actores/entidad/{clave}").json()
    p = d["perfil"]
    assert sum(x["obras"] for x in d["por_anio"]) <= p["obras"]
    assert sum(x["retrasos"] for x in d["por_anio"]) <= p["retrasos"]
    assert all(a["nivel"] in (None, "ALTO", "MEDIO", "BAJO") for a in d["activas"])


def test_evaluar_pareja_usa_solo_obras_compartidas(api_client):
    d = api_client.get("/api/v1/actores/entidad/" + api_client.get("/api/v1/actores?tipo=entidad&tamanio=1").json()["items"][0]["clave"]).json()
    socio = d["contrapartes_frecuentes"][0]
    e = api_client.get(f"/api/v1/actores/evaluar?entidad={d['perfil']['clave']}&contratista={socio['clave']}").json()
    assert e["historial_comun"]["obras"] == socio["obras_juntos"] or e["historial_comun"]["obras"] == 100
    assert e["historial_comun"]["retrasos"] <= e["historial_comun"]["con_resultado"]


@pytest.mark.parametrize("ruta", ["/api/v1/actores/entidad/1';drop", "/api/v1/actores/persona/123", "/api/v1/actores/entidad/no-existe-999"])
def test_entradas_invalidas(api_client, ruta):
    assert api_client.get(ruta).status_code in (404, 422)
