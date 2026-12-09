"""Situacion de hoy de una obra (en plazo, vencida, terminada) y termino segun el avance fisico."""

import datetime as dt

import numpy as np
import pandas as pd
import pytest

from sato.api import situacion as S
from sato.api.routes import impacto
from sato.exante import termino_avance as T

# fragmento real de la ficha publica de INFOBRAS (obra 506388, diciembre de 2026)
FICHA = """
<h6 class="text-uppercase heading-text">Estado de ejecuci&#243;n</h6>
<h5 class="text-uppercase font-text">En Ejecuci&#243;n</h5>
<h6 class="text-uppercase heading-text">% Avance f&#237;sico</h6>
<h5 class="font-text">69.23 % (SEP 2026)</h5>
<h6 class="text-uppercase heading-text">Fecha de inicio</h6>
<h5 class="font-text">09/07/2025</h5>
<h6 class="text-uppercase heading-text">Fecha de finalizaci&#243;n</h6>
<h5 class="font-text">19/05/2026</h5>
    <p class="info-tooltip-text mb-0">Fecha de finalizaci&#243;n reprogramada.</p>
"""
OBRA = {"codigo_infobras": "506388", "fecha_inicio": dt.date(2025, 7, 9), "fin_programado": dt.date(2026, 2, 4), "plazo_dias": 210,
        "estado_operativo": "ACTIVA", "estado_ejecucion": "En Ejecución"}
HOY = dt.date(2026, 12, 9)


def test_lee_la_ficha_de_infobras():
    f = S.leer_ficha(FICHA)
    assert f == {"estado": "En Ejecución", "avance_fisico": 69.23, "mes_avance": "2026-09", "fecha_inicio": "2025-07-09",
                 "fecha_fin": "2026-05-19", "fin_reprogramado": True}
    assert S.leer_ficha("<html>sin ficha</html>") is None


def test_plazo_vencido_es_un_hecho_no_un_riesgo():
    s = S.situacion(OBRA, None, {**S.leer_ficha(FICHA), "consultado": "2026-12-09"}, HOY)
    assert s["fase"] == "VENCIDA"
    assert s["fin_vigente"] == "2026-05-19" and s["reprogramado"]
    assert s["dias_vencida"] == (HOY - dt.date(2026, 5, 19)).days
    assert s["avance_fisico"] == 69.23 and s["avance_al"] == "2026-09-30"
    assert s["activa_al"] == "2026-12-09"


def test_dentro_del_plazo_sigue_en_ejecucion():
    ficha = {"estado": "En Ejecución", "fecha_fin": "2027-02-07", "consultado": "2026-12-09"}
    assert S.situacion(OBRA, None, ficha, HOY)["fase"] == "EN_EJECUCION"


@pytest.mark.parametrize("estado", ["Finalizada", "Culminada", "En liquidación"])
def test_terminada_segun_infobras(estado):
    s = S.situacion(OBRA, None, {"estado": estado, "consultado": "2026-12-09"}, HOY)
    assert s["fase"] == "TERMINADA" and s["dias_vencida"] == 0 and s["activa_al"] is None


def test_cien_por_ciento_de_avance_es_terminada():
    assert S.situacion(OBRA, None, {"estado": "En Ejecución", "avance_fisico": 100.0, "mes_avance": "2026-11"}, HOY)["fase"] == "TERMINADA"


def test_uno_o_dos_dias_de_diferencia_no_es_una_ampliacion():
    s = S.situacion(OBRA, None, {"estado": "En Ejecución", "fecha_fin": "2026-02-06"}, HOY)
    assert not s["reprogramado"]


def test_sin_ficha_usa_el_dato_abierto():
    ib = {"estado_ejecucion": "En Ejecución", "fecha_consulta": dt.date(2026, 9, 25), "fecha_fin_reprogramada": dt.date(2026, 4, 5),
          "avance_fisico_real": 33.65, "n_modificaciones_plazo": 1}
    s = S.situacion(OBRA, ib, None, HOY)
    assert s["fuente"] == "datos_abiertos" and s["fin_vigente"] == "2026-04-05" and s["ampliaciones"] == 1


# --------------------------------------------------------------------------------------------------- termino por avance

def test_extrae_el_avance_del_texto_del_mef():
    t = pd.Series(["El avance f�sico se encuentra en 79.01%, se pronostica cumplir", "AVANCE FÍSICO ACUMULADO 98,38 %",
                   "Obra recepcionada", "avance fisico de 987%"])
    assert T.extraer_avance(t).tolist()[:2] == [79.01, 98.38]
    assert T.extraer_avance(t)[2:].isna().all()  # sin porcentaje o fuera de rango


def _tabla():
    rng = np.random.default_rng(0)
    filas = []
    for b in range(6):
        for v in (0, 1):
            r = rng.lognormal(np.log(0.6 - 0.08 * b), 0.8, 400)  # a mas avance, menos falta
            filas.append(pd.DataFrame({"banda": b, "vencida": bool(v), "r": r, "cui": [f"{b}{v}{i}" for i in range(400)]}))
    return T.ajustar(pd.concat(filas))


def test_mas_avance_menos_tiempo_restante():
    t = _tabla()
    p = [T.predecir(t, a, True, 300)["q50"] for a in (10, 40, 60, 80, 95, 99)]
    assert p == sorted(p, reverse=True)


def test_condicionar_a_seguir_abierta_alarga_y_nunca_termina_antes():
    t = _tabla()
    sin, con = T.predecir(t, 90, True, 300), T.predecir(t, 90, True, 300, ya_dias=200)
    assert con["q10"] >= 200 and con["q50"] > sin["q50"]
    assert con["q10"] <= con["q50"] <= con["q90"]


def test_estimar_por_avance_no_empieza_en_el_pasado():
    modelo = {"tabla": _tabla()}
    obra = {"plazo_dias": 420, "fin_programado": dt.date(2026, 7, 4), "costo": 25e6}
    e = impacto.estimar_por_avance(obra, modelo, 96.31, dt.date(2026, 10, 31), HOY)
    assert e["metodo"] == "avance" and e["termino_desde"] >= HOY
    assert e["termino_desde"] <= e["termino_probable"] <= e["termino_hasta"]
    assert e["costo_atraso"] > 0 and e["faltan_dias"] >= 0
