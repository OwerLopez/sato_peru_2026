"""Simulador «¿y si…?»: la regresion logistica en Python puro recupera efectos conocidos y la ruta valida sus entradas."""

import math
import random

import pytest

from sato.api.routes import simulador as s
from tests.conftest import requiere_bd


def test_banda_igual_a_width_bucket():
    assert s.banda(30, s.PLAZOS) == 0
    assert s.banda(100, s.PLAZOS) == 2
    assert s.banda(60, s.PLAZOS) == 1  # width_bucket cuenta el corte en el rango superior
    assert s.banda(10_000, s.PLAZOS) == len(s.PLAZOS)
    assert len(s.ETIQ_MONTO) == len(s.MONTOS) + 1 and len(s.ETIQ_PLAZO) == len(s.PLAZOS) + 1


def test_auc_con_empates_y_casos_extremos():
    assert s.auc([0.1, 0.2, 0.8, 0.9], [0, 0, 1, 1]) == 1.0
    assert s.auc([0.9, 0.8, 0.2, 0.1], [0, 0, 1, 1]) == 0.0
    assert s.auc([0.5, 0.5, 0.5, 0.5], [0, 1, 0, 1]) == 0.5


def test_resolver_sistema_lineal():
    x = s._resolver([[4.0, 1.0], [1.0, 3.0]], [1.0, 2.0])
    assert x == pytest.approx([1 / 11, 7 / 11])


def test_ajuste_recupera_efectos_simulados():
    # datos sinteticos con efectos conocidos: el monto alto duplica las chances (log 2) y el tipo B las reduce a la mitad
    rnd = random.Random(7)
    celdas = []
    for tipo, et in (("A", 0.0), ("B", -math.log(2))):
        for dep in ("LIMA", "CUSCO"):
            for mb in range(len(s.MONTOS) + 1):
                for pb in range(len(s.PLAZOS) + 1):
                    z = -0.2 + et + (math.log(2) if mb >= 4 else 0)
                    n = 400
                    y = sum(rnd.random() < 1 / (1 + math.exp(-z)) for _ in range(n))
                    celdas.append({"tipo": tipo, "dep": dep, "mb": mb, "pb": pb, "n": n, "y": y})
    m = s.ajustar(celdas)
    efecto_tipo = m["w"][m["idx"][("tipo", "B")]]
    assert efecto_tipo == pytest.approx(-math.log(2), abs=0.08)
    # el rango de referencia de monto es 2 (sin efecto); el 5 tiene el efecto log 2
    assert m["w"][m["idx"][("mb", 5)]] == pytest.approx(math.log(2), abs=0.1)
    assert abs(m["w"][m["idx"][("mb", 0)]]) < 0.1


def test_ajuste_actor_atenuado_y_neutro_sin_historial():
    assert s.ajuste_actor(None, 0.5) == 0.0
    assert s.ajuste_actor(0.5, 0.5) == pytest.approx(0.0)
    assert s.ajuste_actor(0.75, 0.5) == pytest.approx(s.PESO_ACTOR * math.log(3))


@requiere_bd
def test_opciones_y_validacion(api_client):
    r = api_client.get("/api/v1/simulador/opciones").json()
    assert len(r["tipos"]) >= 5 and "LIMA" in r["departamentos"]
    v = r["validacion"]
    assert v["obras"] > 10_000
    assert v["auc_rasgos"] > 0.6  # mejor que el azar en anios no vistos
    assert v["brier_rasgos"] < v["brier_tasa_pais"]


@requiere_bd
def test_simular_escenarios(api_client):
    tipo = api_client.get("/api/v1/simulador/opciones").json()["tipos"][0]
    r = api_client.get("/api/v1/simulador", params={"tipo_obra": tipo, "departamento": "cusco", "monto": 2.5e6, "plazo_dias": 200})
    assert r.status_code == 200
    d = r.json()
    assert 0 < d["probabilidad"] < 1
    assert len(d["escenarios_plazo"]) == len(s.PLAZOS) + 1
    actual = next(e for e in d["escenarios_plazo"] if e["banda"] == d["banda_plazo"])
    assert actual["probabilidad"] == pytest.approx(d["probabilidad"])


@requiere_bd
@pytest.mark.parametrize("params", [
    {"tipo_obra": "Naves espaciales", "departamento": "LIMA", "monto": 1e6, "plazo_dias": 90},
    {"tipo_obra": None, "departamento": "NARNIA", "monto": 1e6, "plazo_dias": 90},
    {"tipo_obra": None, "departamento": "LIMA", "monto": -5, "plazo_dias": 90},
    {"tipo_obra": None, "departamento": "LIMA", "monto": 1e6, "plazo_dias": 90, "entidad": "1; drop table"},
])
def test_simular_rechaza_entradas_invalidas(api_client, params):
    tipo = api_client.get("/api/v1/simulador/opciones").json()["tipos"][0]
    p = {k: (tipo if k == "tipo_obra" and v is None else v) for k, v in params.items()}
    assert api_client.get("/api/v1/simulador", params=p).status_code == 422
