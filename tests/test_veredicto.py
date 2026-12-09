"""Veredicto por obra de la cartera nacional: huella de fotos, reglas del dictamen y el PDF.

Las funciones puras se prueban siempre; las rutas, contra la base cargada (se omiten sin ella).
"""

from datetime import date
from io import BytesIO

from PIL import Image, ImageDraw

from sato.api.routes import veredicto as V
from tests.conftest import requiere_bd

HOY = date(2026, 12, 8)


def _img(desplazar: int = 0, invertir: bool = False) -> Image.Image:
    im = Image.new("RGB", (180, 160), "white")
    d = ImageDraw.Draw(im)
    for i in range(0, 180, 20):
        d.rectangle([i + desplazar, 0, i + 9 + desplazar, 160], fill="black" if (i // 20) % 2 else (120, 120, 120))
    d.ellipse([40, 40, 120, 120], fill=(200, 30, 30))
    return im.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if invertir else im


def test_dhash_coincide_con_el_navegador_y_tolera_recompresion():
    a = _img()
    h = V.dhash(a)
    assert len(h) == 16
    buf = BytesIO()
    a.save(buf, "JPEG", quality=40)
    assert V.hamming(h, V.dhash(Image.open(buf))) <= V.UMBRAL_REPETIDA  # la misma foto subida de nuevo
    assert V.hamming(h, V.dhash(_img(invertir=True))) > V.UMBRAL_REPETIDA  # otra imagen


def test_repetidas_agrupa_meses_con_la_misma_foto():
    fotos = [{"mes": "Abr 2026", "hash": "ffff0000ffff0000"}, {"mes": "Mar 2026", "hash": "0f0f0f0f0f0f0f0f"},
             {"mes": "Feb 2026", "hash": "ffff0000ffff0001"}, {"mes": "Ene 2026", "hash": None}]
    assert V.repetidas(fotos) == [["Abr 2026", "Feb 2026"]]
    assert V.repetidas([]) == []
    # dos fotos iguales dentro del mismo informe mensual no cuentan
    assert V.repetidas([{"mes": "Dic 2025", "hash": "00ff"}, {"mes": "Dic 2025", "hash": "00ff"}]) == []


def test_mes_a_fecha():
    assert V.mes_a_fecha("Set 2025") == date(2025, 9, 1)
    assert V.mes_a_fecha("DIC 2024") == date(2024, 12, 1)
    assert V.mes_a_fecha(None) is None
    assert V.mes_a_fecha("xx") is None


OBRA = {"estado_operativo": "ACTIVA", "fin_programado": date(2027, 6, 1)}
SIN_FOTOS = {"disponible": True, "total": 3, "ultimo_mes": "Nov 2026", "repetidas": []}


def test_riesgo_bajo_sin_senales_no_alarma():
    v = V.componer(OBRA, {"nivel": "BAJO"}, {"disponible": False}, [], [], SIN_FOTOS, HOY)
    assert v["tono"] == "BAJO" and not v["senales"]
    assert v["acciones"] == ["Seguir la obra en el próximo reporte mensual."]


def test_senales_oficiales_suben_el_veredicto_aunque_el_modelo_diga_bajo():
    obra = {**OBRA, "fin_programado": date(2026, 1, 1)}
    fotos = {**SIN_FOTOS, "repetidas": [["Abr 2026", "Feb 2026"]]}
    par = [{"fecha_corte": date(2026, 9, 30), "avance_fisico": 0.4, "causal": "Falta de expediente."}]
    v = V.componer(obra, {"nivel": "BAJO"}, {"disponible": False}, [], par, fotos, HOY)
    assert v["tono"] == "ALTO"
    textos = " ".join(s["texto"] for s in v["senales"])
    assert "paralizada" in textos and "venció" in textos and "fotos repetidas" in textos
    assert any("campo" in a for a in v["acciones"])
    assert len(v["acciones"]) == len(set(v["acciones"]))


def test_riesgo_alto_pide_cronograma_y_entidad_peor_suma():
    ent = {"tipo": "entidad", "clasificacion": "PEOR", "tasa": 0.6, "con_resultado": 40, "tasa_nacional": 0.35}
    v = V.componer(OBRA, {"nivel": "ALTO"}, {"disponible": False}, [ent], [], SIN_FOTOS, HOY)
    assert v["tono"] == "ALTO"
    assert v["acciones"][0].startswith("Pedir a la entidad el cronograma")
    assert any("promedio del país" in s["texto"] for s in v["senales"])


def test_contratista_mejor_atenua_y_no_cuenta_como_agravante():
    con = {"tipo": "contratista", "clasificacion": "MEJOR", "tasa": 0.1, "con_resultado": 30, "tasa_nacional": 0.35}
    v = V.componer(OBRA, {"nivel": "BAJO"}, {"disponible": False}, [con], [], SIN_FOTOS, HOY)
    assert v["tono"] == "BAJO"
    assert v["senales"][0]["agrava"] is False


def test_sin_fotos_recientes_es_senal():
    v = V.componer(OBRA, {"nivel": "BAJO"}, {"disponible": False}, [], [], {**SIN_FOTOS, "ultimo_mes": "Mar 2026"}, HOY)
    assert v["tono"] == "MEDIO"
    assert "cuatro meses" in v["senales"][0]["texto"]


def test_obra_terminada_resume_el_resultado_observado():
    v = V.componer({"estado_operativo": "CONSUMADO", "retraso_significativo": 1, "sobreplazo": 0.8}, None, {}, [], [], SIN_FOTOS, HOY)
    assert v["tono"] == "ALTO" and not v["activa"] and "80 %" in v["titular"]


def test_huellas_respeta_el_presupuesto(monkeypatch):
    import time

    monkeypatch.setattr(V, "_huella_url", lambda url: time.sleep(0.5) or "00")
    out, completo = V.huellas([{"mes": "Ene 2026", "url": "u"}], presupuesto=0.05)
    assert not completo and "hash" not in out[0]


@requiere_bd
def test_veredicto_pdf_de_una_obra_activa(api_client, monkeypatch):
    from sato.api import db

    monkeypatch.setattr(V, "huellas", lambda fotos, presupuesto=0: (fotos, True))  # sin red en las pruebas
    cod = db.one("""select c.codigo_infobras from cartera_obra c join cartera_riesgo_vigente r using (codigo_infobras)
                    where c.estado_operativo = 'ACTIVA' and r.nivel = 'ALTO' limit 1""")["codigo_infobras"]
    j = api_client.get(f"/api/v1/cartera/{cod}/veredicto", params={"fotos": False}).json()
    assert j["veredicto"]["tono"] in ("ALTO", "MEDIO", "BAJO") and j["veredicto"]["acciones"]
    r = api_client.get(f"/api/v1/cartera/{cod}/informe.pdf")
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf"
    assert r.content[:5] == b"%PDF-" and len(r.content) > 5000


@requiere_bd
def test_veredicto_valida_el_codigo(api_client):
    assert api_client.get("/api/v1/cartera/abc/informe.pdf").status_code == 422
    assert api_client.get("/api/v1/cartera/999999999/veredicto", params={"fotos": False}).status_code == 404


def test_huellas_reutiliza_las_guardadas(monkeypatch):
    pedidas = []
    monkeypatch.setattr(V, "_huella_url", lambda url: pedidas.append(url) or "ff00ff00ff00ff00")
    out, completo = V.huellas([{"mes": "Feb 2026", "url": "a", "hash": "0000000000000000"}, {"mes": "Ene 2026", "url": "b"}])
    assert completo and pedidas == ["b"]
    assert [f["hash"] for f in out] == ["0000000000000000", "ff00ff00ff00ff00"]
