"""La descarga no detiene el reentrenamiento cuando una fuente retira un archivo ya descargado."""

import pytest
import requests

from sato.ingest import download


class _Resp:
    def __init__(self, status):
        self.status_code = status
        self.ok = status < 400
        self.headers = {}

    def raise_for_status(self):
        if not self.ok:
            raise requests.HTTPError(f"{self.status_code} Client Error", response=self)

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class _Sesion:
    def __init__(self, status):
        self.status = status
        self.llamadas = 0

    def head(self, *a, **k):
        return _Resp(self.status)

    def get(self, *a, **k):
        self.llamadas += 1
        return _Resp(self.status)


@pytest.fixture
def sin_espera(monkeypatch):
    monkeypatch.setattr(download.time, "sleep", lambda s: None)
    monkeypatch.setattr(download, "_descarga_conocida", lambda d, u: {})


def test_404_con_copia_local_la_reutiliza_sin_reintentar(tmp_path, monkeypatch, sin_espera):
    sesion = _Sesion(404)
    monkeypatch.setattr(download, "SESSION", sesion)
    destino = tmp_path / "CONOSCE_CONTRATOS2018_0.xlsx"
    destino.write_bytes(b"datos")
    assert download.fetch("https://x/a.xlsx", destino, "OECE-CONOSCE") == destino
    assert sesion.llamadas == 1
    assert destino.read_bytes() == b"datos"


def test_404_sin_copia_local_falla(tmp_path, monkeypatch, sin_espera):
    monkeypatch.setattr(download, "SESSION", _Sesion(404))
    with pytest.raises(RuntimeError, match="No se pudo descargar"):
        download.fetch("https://x/a.xlsx", tmp_path / "nuevo.xlsx", "OECE-CONOSCE")


def test_error_de_servidor_reintenta_antes_de_usar_la_copia(tmp_path, monkeypatch, sin_espera):
    sesion = _Sesion(503)
    monkeypatch.setattr(download, "SESSION", sesion)
    destino = tmp_path / "a.xlsx"
    destino.write_bytes(b"datos")
    assert download.fetch("https://x/a.xlsx", destino, "MEF", retries=3) == destino
    assert sesion.llamadas == 3
