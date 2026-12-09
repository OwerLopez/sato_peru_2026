"""Aviso inmediato de obras que suben a riesgo alto: seleccion por ambito, no repeticion y redaccion del correo."""

import datetime as dt
import uuid

import pytest

from sato.services import escalamiento as E
from tests.conftest import requiere_bd

CORTE = dt.date(2026, 11, 30)


def _e(clave, dep="AREQUIPA", prov="CAYLLOMA", previo: str | None = "MEDIO", fuente="cartera", score=0.9):
    return E.Escalada(fuente, clave, f"Obra {clave}", dep, prov, score, CORTE, previo)


def test_pendientes_filtra_por_ambito_y_no_repite():
    lista = [_e("1"), _e("2", prov="AREQUIPA"), _e("3", dep="CUSCO", prov="CUSCO")]
    assert [e.clave for e in E.pendientes(lista, None, None, set())] == ["1", "2", "3"]
    assert [e.clave for e in E.pendientes(lista, "AREQUIPA", None, set())] == ["1", "2"]
    assert [e.clave for e in E.pendientes(lista, "AREQUIPA", "CAYLLOMA", set())] == ["1"]
    assert E.pendientes(lista, "AREQUIPA", "CAYLLOMA", {("cartera", "1", CORTE)}) == []
    # el mismo codigo en otro corte es un aviso nuevo
    assert E.pendientes(lista, "AREQUIPA", "CAYLLOMA", {("cartera", "1", dt.date(2026, 10, 31))})


def test_redactar_enlaza_ficha_y_veredicto_y_limita_el_largo():
    asunto, texto = E.redactar([_e("151408"), _e("abc", fuente="cuaderno", previo=None)], "AREQUIPA", "https://sato.pe/", "tok")
    assert asunto == "SATO - 2 obras subieron a riesgo alto (AREQUIPA)"
    assert "https://sato.pe/api/v1/cartera/151408/informe.pdf" in texto
    assert "https://sato.pe/obras/abc" in texto and "primera evaluacion" in texto and "antes medio" in texto
    assert texto.rstrip().endswith("baja?token=tok")
    _, largo = E.redactar([_e(str(i)) for i in range(E.MAX_POR_CORREO + 5)], "X", "http://h", "t")
    assert "... y 5 mas" in largo
    asunto1, _ = E.redactar([_e("1")], "X", "http://h", "t")
    assert asunto1.startswith("SATO - 1 obra subio")


@requiere_bd
def test_run_avisa_una_sola_vez(monkeypatch):
    import psycopg

    from sato.serving.load_db import dsn, migrate

    with psycopg.connect(dsn()) as conn:
        migrate(conn)
        conn.commit()
        lista = E.escaladas(conn)
    assert all(e.previo != "ALTO" for e in lista)
    if not lista:
        pytest.skip("el ultimo corte no tiene obras que hayan subido a riesgo alto")
    objetivo = lista[0]
    enviados = []
    monkeypatch.setattr(E, "enviar", lambda d, a, t: enviados.append((d, a, t)) or "archivo")
    email = f"prueba-{uuid.uuid4().hex[:8]}@ejemplo.pe"
    with psycopg.connect(dsn()) as conn:
        sid = conn.execute("""insert into sato.suscripcion (email, departamento, provincia, token, confirmada, activa)
                              values (%s, %s, %s, %s, true, true) returning id""",
                           (email, objetivo.departamento, objetivo.provincia, uuid.uuid4().hex)).fetchone()[0]
        conn.commit()
    try:
        E.run("http://h", suscripcion_id=sid)
        mios = [x for x in enviados if x[0] == email]
        assert len(mios) == 1 and objetivo.nombre[:60] in mios[0][2]
        enviados.clear()
        E.run("http://h", suscripcion_id=sid)
        assert not [x for x in enviados if x[0] == email]  # la segunda corrida no repite
    finally:
        with psycopg.connect(dsn()) as conn:
            conn.execute("delete from sato.suscripcion where id = %s", (sid,))
            conn.commit()
