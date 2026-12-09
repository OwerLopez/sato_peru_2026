"""Fecha de corte de los anexos de obras paralizadas de la Contraloria, con y sin el mes en el nombre."""

import pandas as pd
import pytest

from sato.staging.contraloria import corte_de


def _archivos(tmp_path, *nombres):
    for n in nombres:
        (tmp_path / n).write_bytes(b"x")
    return tmp_path


def test_anexo_con_fecha_en_el_nombre(tmp_path):
    d = _archivos(tmp_path, "7491799_7491799-anexo-n-02-reporte-obras-paralizadas-setiembre-2025.XLSX")
    assert corte_de(d / "7491799_7491799-anexo-n-02-reporte-obras-paralizadas-setiembre-2025.XLSX") == pd.Timestamp(2025, 9, 30)


@pytest.mark.parametrize("informe,esperado", [
    ("8489152_8489152-informe-de-obras-publicas-paralizadas-junio-2026f.PDF", pd.Timestamp(2026, 6, 30)),
    ("8855208_8855208-informe-de-obras-paralizadas-en-el-territorio-nacional-a-setiembre-de-2026.PDF", pd.Timestamp(2026, 9, 30)),
])
def test_anexo_sin_fecha_la_toma_del_informe_del_mismo_envio(tmp_path, informe, esperado):
    pref = informe.split("_", 1)[0]
    anexo = f"{pref}_{pref}-anexo-n-01-base-de-datos-con-la-lista-de-obras-publicas-paralizadas-en-el-territorio-nacional.XLSX"
    d = _archivos(tmp_path, anexo, informe, "9999999_9999999-informe-de-obras-paralizadas-a-marzo-2030.PDF")
    assert corte_de(d / anexo) == esperado


def test_sin_fecha_en_ningun_archivo_del_envio_falla_con_mensaje(tmp_path):
    anexo = "1234567_1234567-anexo-n-01-base-de-datos-con-la-lista.XLSX"
    d = _archivos(tmp_path, anexo)
    with pytest.raises(ValueError, match="fecha de corte"):
        corte_de(d / anexo)
