"""Pruebas unitarias (caja blanca) del modelo de cartera INFOBRAS y de la publicacion del modelo de alerta.

Verifican las reglas que deciden la etiqueta, el historial sin fuga temporal, la particion temporal, el estado operativo,
la aditividad de TreeSHAP y los extractos de evidencia. No requieren datos descargados ni base de datos.
"""

import re

import numpy as np
import pandas as pd
import pytest

from sato.exante import dataset, serving, train
from sato.serving import release

T = pd.Timestamp


def _obra(inicio, plazo, fin_real=None, avance=None, paralizada=False, f_par=None, estado="En Ejecución"):
    return dict(fecha_de_inicio_de_obra=T(inicio), plazo_de_ejecucion_en_dias=plazo,
                fecha_de_finalizacion_real=T(fin_real) if fin_real else pd.NaT,
                fecha_de_registro_de_avance=T(avance) if avance else pd.NaT,
                existe_paralizacion="Si" if paralizada else "No", fecha_de_paralizacion=T(f_par) if f_par else pd.NaT,
                estado_de_ejecucion=estado)


# ---------------------------------------------------------------- etiqueta: retraso significativo al termino (30 %)

def test_etiqueta_fin_real_dentro_y_fuera_del_limite():
    # plazo 100 dias -> limite = inicio + 130 dias = 2020-05-10 para inicio 2020-01-01
    d = pd.DataFrame([_obra("2020-01-01", 100, fin_real="2020-05-10"),   # justo en el limite -> 0
                      _obra("2020-01-01", 100, fin_real="2020-05-11")])  # un dia despues -> 1
    y, known = dataset.label(d, 0.30)
    assert y.tolist() == [0, 1]
    assert known.iloc[0] == T("2020-05-10")  # y=0: se conoce al terminar
    assert known.iloc[1] == T("2020-05-10")  # y=1: se conoce al vencer el limite, no al terminar


def test_etiqueta_sin_fin_real_requiere_evidencia():
    d = pd.DataFrame([
        _obra("2020-01-01", 100, avance="2021-01-01"),                         # avance registrado despues del limite -> 1
        _obra("2020-01-01", 100, paralizada=True, f_par="2020-03-01"),         # paralizada antes del limite -> 1
        _obra("2020-01-01", 100, avance="2020-02-01"),                         # sin evidencia -> excluida (NaN)
        _obra("2020-01-01", 100, paralizada=True, f_par="2020-12-01"),         # paralizada despues del limite -> sin evidencia
    ])
    y, known = dataset.label(d, 0.30)
    assert y.iloc[0] == 1 and y.iloc[1] == 1
    assert np.isnan(y.iloc[2]) and np.isnan(y.iloc[3])
    assert pd.isna(known.iloc[2]) and pd.isna(known.iloc[3])


def test_etiqueta_positiva_solo_si_el_limite_vencio_en_la_ventana_observable():
    # limite despues de OBS_END: no se puede afirmar retraso aunque haya avance posterior
    ini = (dataset.OBS_END - pd.Timedelta(days=50)).strftime("%Y-%m-%d")
    d = pd.DataFrame([_obra(ini, 100, avance=(dataset.OBS_END + pd.Timedelta(days=200)).strftime("%Y-%m-%d"))])
    y, known = dataset.label(d, 0.30)
    assert np.isnan(y.iloc[0]) and pd.isna(known.iloc[0])


@pytest.mark.parametrize("umbral", dataset.UMBRALES)
def test_etiqueta_monotona_en_el_umbral(umbral):
    d = pd.DataFrame([_obra("2019-01-01", 200, fin_real=f) for f in ("2019-07-01", "2019-09-01", "2020-01-01", "2020-06-01")])
    y_bajo, _ = dataset.label(d, 0.10)
    y, _ = dataset.label(d, umbral)
    assert (y <= y_bajo).all()  # un umbral mas exigente nunca convierte un 0 en 1


# ---------------------------------------------------------------- historial as-of (sin fuga temporal)

def test_historial_usa_solo_resultados_conocidos_antes_del_inicio():
    d = pd.DataFrame({
        "ent": ["A", "A", "A"],
        "fecha_de_inicio_de_obra": [T("2018-01-01"), T("2019-01-01"), T("2019-02-01")],
        "_y": [1.0, 0.0, np.nan],
        # el resultado de la 1a obra se conoce el 2019-01-15: despues del inicio de la 2a, antes del de la 3a
        "_known": [T("2019-01-15"), T("2020-01-01"), pd.NaT],
        "sobreplazo": [0.5, np.nan, np.nan],
        "fecha_de_finalizacion_real": [T("2019-01-15"), pd.NaT, pd.NaT],
        "fin_prog": [T("2018-06-01"), T("2019-06-01"), T("2019-08-01")],
    })
    h = dataset._history(d, "ent", "hist_ent")
    assert h["hist_ent_obras_previas"].tolist() == [0, 1, 2]
    assert h["hist_ent_resultados_previos"].tolist() == [0, 0, 1]
    base = d["_y"].mean()
    prior = dataset.PRIOR_N
    assert h["hist_ent_tasa_retraso"].iloc[1] == pytest.approx(base)  # sin resultados previos: tasa base
    assert h["hist_ent_tasa_retraso"].iloc[2] == pytest.approx((1 + prior * base) / (1 + prior))
    assert h["hist_ent_sobreplazo_mediano"].iloc[2] == pytest.approx(0.5)
    # en curso al inicio de la 3a: la 1a ya termino (2019-01-15); la 2a sigue (fin programado 2019-06-01)
    assert h["hist_ent_en_curso"].tolist() == [0, 1, 1]


# ---------------------------------------------------------------- particion temporal

def test_particion_temporal_sin_solapamiento_ni_fuga():
    rng = np.random.default_rng(0)
    inicio = pd.to_datetime("2016-01-01") + pd.to_timedelta(rng.integers(0, 3300, 500), unit="D")
    known = inicio + pd.to_timedelta(rng.integers(30, 900, 500), unit="D")
    d = pd.DataFrame({"fecha_de_inicio_de_obra": inicio, "known": known})
    tr, va, tv, te = train.splits(d)
    assert not (tr & va).any() and not (tv & te).any()
    assert (d.loc[tv, "known"] < train.TEST_START).all()  # entrenamiento: resultado conocido antes de la prueba
    assert (d.loc[tr, "known"] < train.VALID_START).all()
    assert d.loc[te, "fecha_de_inicio_de_obra"].between(train.TEST_START, train.TEST_END).all()
    # franja de purga: obras iniciadas antes de la validacion cuyo resultado se conocio durante ella no se usan para
    # entrenar ni para validar (evita que el entrenamiento vea resultados del periodo de validacion)
    purga = tv & ~(tr | va)
    assert purga.any()
    assert (d.loc[purga, "fecha_de_inicio_de_obra"] < train.VALID_START).all()
    assert (d.loc[purga, "known"] >= train.VALID_START).all()


def test_normalizacion_de_texto():
    assert train.norm("Construcción  de PUENTE-123 ñandú") == "construccion  de puente     nandu"
    assert train.norm(None) == ""


# ---------------------------------------------------------------- estado operativo de la cartera

def test_estado_operativo():
    reciente = (serving.OBS_END - pd.DateOffset(months=2)).strftime("%Y-%m-%d")
    antiguo = (serving.OBS_END - pd.DateOffset(months=20)).strftime("%Y-%m-%d")
    hace_poco = (serving.OBS_END - pd.DateOffset(months=3)).strftime("%Y-%m-%d")
    d = pd.DataFrame([
        _obra("2020-01-01", 100, fin_real="2020-04-01", estado="Finalizada"),
        _obra("2020-01-01", 100, avance=reciente),                                  # limite vencido -> CONSUMADO
        _obra(hace_poco, 365, avance=reciente),                                     # en plazo -> ACTIVA
        _obra("2023-01-01", 365, avance=antiguo),                                   # sin registros recientes
        _obra(hace_poco, 365, avance=reciente, estado="Paralizada"),                # paralizada reciente -> ACTIVA
        _obra("2023-01-01", 365, avance=reciente, estado="Sin Ejecución"),
    ])
    assert serving.estado_operativo(d).tolist() == ["FINALIZADA", "CONSUMADO", "ACTIVA", "DESACTUALIZADA", "ACTIVA", "OTRO"]


# ---------------------------------------------------------------- TreeSHAP y evidencia del modelo publicado

def test_treeshap_es_aditivo_respecto_del_puntaje():
    lgb = pytest.importorskip("lightgbm")
    rng = np.random.default_rng(1)
    X = pd.DataFrame(rng.normal(size=(400, 4)), columns=list("abcd"))
    y = (X["a"] + 0.5 * X["b"] + rng.normal(scale=0.5, size=400) > 0).astype(int)
    m = lgb.LGBMClassifier(n_estimators=30, num_leaves=8, verbose=-1).fit(X, y)
    S = release._shap(m, X)
    assert S.shape == (400, 5)  # una columna por variable + valor base
    np.testing.assert_allclose(S.sum(axis=1), m.predict(X, raw_score=True), rtol=1e-6, atol=1e-6)
    assert np.abs(S[:, 0]).mean() > np.abs(S[:, 3]).mean()  # la variable informativa pesa mas que el ruido


def test_extractos_de_evidencia():
    assert release._snip("Asiento 12", "Se reporta atraso") == "Asiento 12: Se reporta atraso"
    assert release._snip(None, None) == ""
    largo = release._snip("T", "x" * 1000, n=50)
    assert len(largo) == 53 and largo.endswith("...")
    txt = "a" * 300 + " ATRASO en la partida " + "b" * 300
    s = release._snip_match(txt, re.compile("atraso", re.I), n=20)
    assert "ATRASO" in s and s.startswith("...") and s.endswith("...") and len(s) < 80
    assert release._snip_match("sin coincidencia", re.compile("zzz"), n=5) == "sin coinci"  # sin coincidencia: primeros 2n
