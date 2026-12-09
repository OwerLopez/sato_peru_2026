"""Copia de las galerias de INFOBRAS: huellas solo para las obras de riesgo alto y reintentos ante el portal."""

import httpx
import pytest

from sato.services import galerias as G

FOTOS = [{"mes": f"M{i}", "url": f"u{i}"} for i in range(30)]


@pytest.fixture
def guardado(monkeypatch):
    g = {}
    monkeypatch.setattr(G.cartera, "_guardar_galeria", lambda c, f, t, fi=None: g.update(codigo=c, fotos=f, total=t))
    monkeypatch.setattr(G.time, "sleep", lambda s: None)
    return g


def test_obra_de_riesgo_alto_guarda_huellas_de_las_mas_recientes(monkeypatch, guardado):
    monkeypatch.setattr(G.cartera, "_leer_portal", lambda c, _f=lambda c: FOTOS: (_f(c), None))
    monkeypatch.setattr(G.veredicto, "_huella_url", lambda url: None if url == "u3" else "ab" * 8)
    assert G.una("1", con_huella=True) == G.HUELLAS_POR_OBRA - 1
    assert guardado["total"] == 30 and len(guardado["fotos"]) == 24
    assert "hash" not in guardado["fotos"][3]  # una foto ilegible no guarda una huella vacia
    assert all("hash" not in f for f in guardado["fotos"][G.HUELLAS_POR_OBRA:])


def test_obra_sin_riesgo_alto_no_descarga_imagenes(monkeypatch, guardado):
    monkeypatch.setattr(G.cartera, "_leer_portal", lambda c, _f=lambda c: FOTOS[:5]: (_f(c), None))
    monkeypatch.setattr(G.veredicto, "_huella_url", lambda url: pytest.fail("no debe descargar"))
    assert G.una("2", con_huella=False) == 0 and guardado["total"] == 5


def test_reintenta_el_portal_y_luego_falla(monkeypatch, guardado):
    llamadas = []

    def falla(c):
        llamadas.append(c)
        raise httpx.ConnectTimeout("sin respuesta")

    monkeypatch.setattr(G.cartera, "_leer_portal", lambda c, _f=falla: (_f(c), None))
    with pytest.raises(httpx.HTTPError):
        G.una("3", con_huella=False)
    assert len(llamadas) == 3 and not guardado
