"""Publicacion en produccion: que tablas se reemplazan en Neon y como se lee su URL (sin conectarse)."""

import pytest

from sato.serving import publicar
from sato.serving.load_db import DATA_TABLES


def test_tablas_publicadas_excluyen_lake_y_no_tocan_las_de_operacion():
    t = publicar.tablas_publicadas()
    assert not set(publicar.NO_PUBLICAR) & set(t)
    assert {"infobras_galeria", "carga_datos"} <= set(t)
    # usuarios, suscripciones y auditoria viven solo en produccion: nunca se vacian
    assert not {"usuario", "suscripcion", "auditoria", "envio_correo", "aviso_escalamiento", "revision_alerta"} & set(t)
    assert len(t) == len(set(t))
    assert all(x in DATA_TABLES or x in publicar.EXTRA for x in t)


def test_url_neon_se_lee_del_archivo_de_vercel(tmp_path):
    f = tmp_path / ".env"
    f.write_text('DATABASE_URL="postgres://a:b@pooler/x"\nDATABASE_URL_UNPOOLED="postgresql://a:b@host/x?sslmode=require"\n', encoding="utf-8")
    assert publicar.url_neon(f) == "postgresql://a:b@host/x?sslmode=require"


def test_url_neon_ausente_detiene_sin_mostrar_el_archivo(tmp_path):
    f = tmp_path / ".env"
    f.write_text('DATABASE_URL="postgres://secreto"\n', encoding="utf-8")
    with pytest.raises(SystemExit) as e:
        publicar.url_neon(f)
    assert "secreto" not in str(e.value)
