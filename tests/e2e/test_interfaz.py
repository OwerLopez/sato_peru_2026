"""Pruebas de extremo a extremo (navegador real -> nginx -> API -> PostgreSQL con los datos oficiales cargados).

    SATO_E2E_URL=http://localhost:8080 pytest tests/e2e      (por defecto http://localhost:8080)

Usan Playwright con el navegador Edge o Chrome instalado en el equipo (channel msedge/chrome), sin descargar
navegadores. Se omiten si Playwright no esta instalado o si la plataforma no responde.
Verifican flujos reales de usuario, ausencia de errores de consola, estados de error, accesibilidad por teclado
y diseno sin desborde horizontal en pantallas de telefono.
"""

from __future__ import annotations

import os
import re
import urllib.request

import pytest

URL = os.environ.get("SATO_E2E_URL", "http://localhost:8080").rstrip("/")
pw = pytest.importorskip("playwright.sync_api")


def _arriba() -> bool:
    try:
        return urllib.request.urlopen(f"{URL}/api/ready", timeout=5).status == 200
    except Exception:  # noqa: BLE001
        return False


pytestmark = pytest.mark.skipif(not _arriba(), reason=f"la plataforma no responde en {URL}")
RUTAS = ["/", "/ingresar", "/panel", "/obras", "/cartera", "/comparador", "/laboratorio", "/fuentes", "/impacto", "/evaluar", "/asistente", "/sistema", "/guia", "/suscribirse", "/buscar?q=colegio"]
SIN_MENU = {"/", "/ingresar"}  # portada e ingreso no llevan el menú lateral


@pytest.fixture(scope="module")
def navegador():
    with pw.sync_playwright() as p:
        b = None
        for canal in ("msedge", "chrome", None):
            try:
                b = p.chromium.launch(channel=canal) if canal else p.chromium.launch()
                break
            except Exception:  # noqa: BLE001
                continue
        if b is None:
            pytest.skip("no hay un navegador Chromium disponible")
        yield b
        b.close()


@pytest.fixture
def pagina(navegador):
    ctx = navegador.new_context(viewport={"width": 1440, "height": 900}, locale="es-PE")
    pg = ctx.new_page()
    pg.errores = []  # type: ignore[attr-defined]
    # errores de la aplicación; las teselas de mapas de terceros que no existen (mar) no cuentan,
    # pero cualquier recurso propio que falle sí
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and pg.errores.append(m.text))  # type: ignore[attr-defined]
    pg.on("response", lambda r: r.status >= 400 and r.url.startswith(URL) and pg.errores.append(f"{r.status} {r.url}"))  # type: ignore[attr-defined]
    pg.on("pageerror", lambda e: pg.errores.append(str(e)))  # type: ignore[attr-defined]
    yield pg
    ctx.close()


def _ir(pg, ruta: str):
    pg.goto(URL + ruta, wait_until="networkidle")
    pg.wait_for_selector("main h1", timeout=15000)


@pytest.mark.parametrize("ruta", RUTAS)
def test_cada_pantalla_carga_sin_errores(pagina, ruta):
    _ir(pagina, ruta)
    assert pagina.locator("main h1").first.inner_text().strip()
    assert not pagina.locator("[role=alert]").count(), pagina.locator("[role=alert]").first.inner_text()
    assert pagina.errores == []  # type: ignore[attr-defined]


def test_panorama_muestra_datos_reales(pagina):
    # la cifra se compara con la API publica (datos cargados), no con un valor fijo
    _ir(pagina, "/panel")
    resumen = pagina.request.get(URL + "/api/v1/resumen").json()
    alto = resumen["cuaderno"]["alto"]
    assert f"{alto:,}" in pagina.locator("main").inner_text()


def test_busqueda_global_y_ficha_de_obra(pagina):
    _ir(pagina, "/panel")
    pagina.get_by_label("Buscar obras").fill("puente")
    pagina.keyboard.press("Enter")
    pagina.wait_for_url(re.compile(r"/buscar\?q=puente"))
    pagina.wait_for_selector("main a[href^='/obras/'], main a[href^='/cartera/']", timeout=15000)
    pagina.locator("main a[href^='/obras/'], main a[href^='/cartera/']").first.click()
    pagina.wait_for_url(re.compile(r"/(obras|cartera)/"))
    pagina.wait_for_selector("main h1")
    assert pagina.errores == []  # type: ignore[attr-defined]


def test_ficha_con_pestanas_y_evidencia(pagina):
    obra = pagina.request.get(URL + "/api/v1/obras?solo_vigentes=true&nivel=ALTO&tamanio=1").json()["items"][0]
    _ir(pagina, f"/obras/{obra['cuaderno_id']}")
    pestanas = pagina.get_by_role("tab")
    assert pestanas.count() >= 4
    for i in range(pestanas.count()):
        pestanas.nth(i).click()
        assert pagina.get_by_role("tabpanel").is_visible()
    pestanas.first.click()
    ver = pagina.get_by_role("button", name=re.compile("Ver evidencia"))
    if ver.count():
        ver.first.click()
        dialogo = pagina.get_by_role("dialog")
        assert dialogo.is_visible()
        pagina.keyboard.press("Escape")
        assert dialogo.count() == 0 or not dialogo.is_visible()
    assert pagina.errores == []  # type: ignore[attr-defined]


def test_filtros_se_guardan_en_la_url(pagina):
    _ir(pagina, "/obras?nivel=ALTO")
    pagina.wait_for_selector("main table tbody tr")
    badges = pagina.locator("main table tbody tr").all_inner_texts()
    assert badges and all("Alto" in b for b in badges)
    pagina.reload(wait_until="networkidle")
    assert "nivel=ALTO" in pagina.url


def test_error_de_la_api_muestra_mensaje_y_reintento(pagina):
    pagina.route("**/api/v1/sistema/estado", lambda r: r.fulfill(status=503, body='{"detail":"x"}', content_type="application/json"))
    pagina.goto(URL + "/sistema", wait_until="networkidle")
    alerta = pagina.get_by_role("alert")
    alerta.wait_for(timeout=15000)
    assert "no está disponible" in alerta.inner_text()
    pagina.unroute("**/api/v1/sistema/estado")
    alerta.get_by_role("button", name="Reintentar").click()
    pagina.wait_for_selector("main h1", timeout=15000)
    assert "Estado del sistema" in pagina.locator("main h1").inner_text()


def test_ruta_inexistente(pagina):
    pagina.goto(URL + "/no-existe", wait_until="networkidle")
    assert pagina.get_by_text("Esta página no existe").is_visible()


def test_enlace_para_saltar_al_contenido(pagina):
    _ir(pagina, "/panel")
    pagina.keyboard.press("Tab")
    enlace = pagina.get_by_role("link", name="Saltar al contenido principal")
    assert enlace.is_visible()
    enlace.press("Enter")
    assert pagina.evaluate("document.activeElement.id") == "contenido"


def test_controles_con_nombre_accesible(pagina):
    for ruta in ("/", "/ingresar", "/panel", "/obras", "/sistema"):
        _ir(pagina, ruta)
        sin_nombre = pagina.evaluate("""() => [...document.querySelectorAll('button, a[href], input, select')]
            .filter(e => e.checkVisibility() && (!e.closest("details:not([open])") || e.closest("summary")))
            .filter(e => !(e.getAttribute('aria-label') || e.innerText.trim() || e.getAttribute('title') || (e.labels && e.labels.length)
                           || e.getAttribute('aria-labelledby') || e.getAttribute('placeholder')))
            .map(e => e.outerHTML.slice(0, 120))""")
        assert sin_nombre == [], (ruta, sin_nombre)


@pytest.mark.parametrize("ruta", [*RUTAS, "ficha-obra", "ficha-cartera"])
def test_telefono_sin_desborde_horizontal(navegador, ruta):
    ctx = navegador.new_context(viewport={"width": 375, "height": 812}, is_mobile=True, has_touch=True, locale="es-PE")
    pg = ctx.new_page()
    if ruta == "ficha-obra":
        ruta = "/obras/" + pg.request.get(URL + "/api/v1/obras?solo_vigentes=true&tamanio=1").json()["items"][0]["cuaderno_id"]
    elif ruta == "ficha-cartera":
        ruta = "/cartera/" + pg.request.get(URL + "/api/v1/cartera?estado=ACTIVA&tamanio=1").json()["items"][0]["codigo_infobras"]
    try:
        pg.goto(URL + ruta, wait_until="networkidle")
        pg.wait_for_selector("main h1")
        assert pg.evaluate("document.documentElement.scrollWidth") <= 375 + 1
        if ruta in SIN_MENU:
            return
        pg.get_by_role("button", name="Abrir menú").click()
        dialogo = pg.get_by_role("dialog")
        grupo = dialogo.get_by_role("button", name=re.compile("C.mo funciona"))
        if grupo.get_attribute("aria-expanded") == "false":
            grupo.click()
        pw.expect(dialogo.get_by_role("link", name="Estado del sistema")).to_be_visible()
    finally:
        ctx.close()



def test_panorama_a_320_px_y_ambito_movil(navegador):
    ctx = navegador.new_context(viewport={"width": 320, "height": 868}, is_mobile=True, has_touch=True, locale="es-PE")
    try:
        pg = ctx.new_page()
        _ir(pg, "/panel")
        assert pg.evaluate("document.documentElement.scrollWidth") <= 320
        boton = pg.get_by_role("button", name="Cambiar la zona del país")
        boton.tap()
        pg.get_by_role("combobox", name="Zona del país que se muestra").select_option("AREQUIPA")
        pw.expect(pg.locator("section[aria-labelledby=titulo-panorama]")).to_contain_text("Arequipa")
        assert boton.get_attribute("aria-expanded") == "false"
        assert pg.evaluate("document.documentElement.scrollWidth") <= 320
    finally:
        ctx.close()


def test_selector_contratacion_restaura_foco(pagina):
    _ir(pagina, "/evaluar")
    actor = pagina.request.get(URL + "/api/v1/actores?tamanio=1").json()["items"][0]
    clave = actor["clave"]
    entrada = pagina.locator("main input[role=combobox]").first
    entrada.fill(clave)
    pagina.get_by_role("option").filter(has_text=clave).first.wait_for(timeout=15000)
    entrada.press("Escape")
    entrada.press("Enter")
    assert "entidad=" not in pagina.url
    entrada.press("ArrowDown")
    entrada.press("Enter")
    pagina.wait_for_url(re.compile(r"[?&]entidad="))
    cambiar = pagina.get_by_role("button", name="Cambiar entidad")
    pw.expect(cambiar).to_be_focused()
    cambiar.click()
    pw.expect(entrada).to_be_focused()



def test_centro_de_control_paneles_desplegables(navegador):
    ctx = navegador.new_context(viewport={"width": 1440, "height": 900}, locale="es-PE")
    try:
        pg = ctx.new_page()
        _ir(pg, "/panel?ambito=AREQUIPA")
        pw.expect(pg.get_by_role("heading", name=re.compile("podrían atrasarse"))).to_be_visible()
        izquierdo = pg.get_by_role("complementary", name="Resumen")
        izquierdo.get_by_text("Qué ver en el mapa").click()
        derecho = pg.get_by_role("complementary", name="Análisis")
        izquierdo.get_by_role("button", name=re.compile("Contraloría")).click()
        pw.expect(izquierdo.get_by_role("button", name=re.compile("Contraloría"))).to_have_attribute("aria-pressed", "true")
        cerrar = derecho.get_by_role("button", name="Cerrar el panel análisis")
        cerrar.click()
        pw.expect(derecho.get_by_role("button", name="Abrir el panel análisis")).to_have_attribute("aria-expanded", "false")
        derecho.get_by_role("button", name="Abrir el panel análisis").click()
        pw.expect(derecho.get_by_role("button", name="Cerrar el panel análisis")).to_have_attribute("aria-expanded", "true")
        detalle = pg.get_by_role("button", name=re.compile("Detalle por provincia"))
        expandido = detalle.get_attribute("aria-expanded")
        detalle.click()
        assert detalle.get_attribute("aria-expanded") != expandido
    finally:
        ctx.close()


def test_portada_lleva_al_ingreso_y_al_centro_de_control(pagina):
    _ir(pagina, "/")
    pw.expect(pagina.get_by_role("heading", level=1)).to_contain_text("antes de que pase")
    # la galería muestra fotos reales con su crédito
    pagina.locator("#arequipa").scroll_into_view_if_needed()
    pw.expect(pagina.locator("#arequipa figure img").first).to_be_visible()
    assert pagina.locator("#arequipa figcaption a[href*='commons.wikimedia.org']").count() >= 5
    pagina.get_by_role("link", name=re.compile("Entrar a SATO")).first.click()
    pagina.wait_for_url(re.compile(r"/ingresar$"))
    pagina.get_by_role("link", name=re.compile("Entrar sin cuenta")).click()
    pagina.wait_for_url(re.compile(r"/panel$"))
    pw.expect(pagina.get_by_role("heading", name=re.compile("podrían atrasarse"))).to_be_visible()
    assert pagina.errores == []  # type: ignore[attr-defined]


def test_ruta_login_antigua_redirige_al_ingreso(pagina):
    pagina.goto(URL + "/login", wait_until="networkidle")
    assert pagina.url.endswith("/ingresar")


def test_centro_de_control_a_pantalla_completa(navegador):
    # en escritorio el mapa ocupa todo el ancho: sin barra lateral fija; el menú se abre como cajón
    ctx = navegador.new_context(viewport={"width": 1440, "height": 900}, locale="es-PE")
    try:
        pg = ctx.new_page()
        _ir(pg, "/panel")
        lateral = pg.locator("aside").filter(has=pg.get_by_role("link", name="Estado del sistema"))
        assert lateral.count() == 0 or not lateral.first.is_visible()
        pg.get_by_role("button", name="Abrir menú").click()
        pw.expect(pg.get_by_role("dialog").get_by_role("link", name=re.compile("Alertas de atraso"))).to_be_visible()
        pg.keyboard.press("Escape")
        # en las demás páginas la barra lateral sigue fija
        _ir(pg, "/obras")
        pw.expect(pg.locator("aside").get_by_role("link", name=re.compile("Alertas de atraso")).first).to_be_visible()
    finally:
        ctx.close()


def test_centro_de_control_resume_cada_seccion_y_resalta_la_zona(navegador):
    ctx = navegador.new_context(viewport={"width": 1440, "height": 900}, locale="es-PE")
    try:
        pg = ctx.new_page()
        _ir(pg, "/panel?ambito=AREQUIPA")
        izq = pg.get_by_role("complementary", name="Resumen")
        der = pg.get_by_role("complementary", name="Análisis")
        # la obra en foco lleva a su ficha
        pw.expect(izq.get_by_role("link", name=re.compile("Abrir la ficha"))).to_be_visible(timeout=15000)
        for panel, titulo in ((izq, "Obras de la Contraloría"), (izq, "Quién construye"), (der, "Obras que más se atrasan"), (der, "¿Acierta el sistema?"), (der, "Datos al día")):
            panel.get_by_text(titulo, exact=True).click()
        pw.expect(der.get_by_role("link", name=re.compile("Cómo se comprobó"))).to_be_visible()
        # volver a todo el país desde el mapa
        pg.get_by_role("button", name=re.compile("Todo el Perú")).click()
        pw.expect(izq).to_contain_text("Todo el Perú")
    finally:
        ctx.close()


def test_pregunta_rapida_abre_el_asistente(pagina):
    _ir(pagina, "/panel")
    der = pagina.get_by_role("complementary", name="Análisis")
    der.get_by_text("Preguntar a Amauta", exact=True).click()
    der.get_by_label("Pregunta sobre las obras o la ley de contrataciones").fill("¿Qué penalidad hay por atraso?")
    der.get_by_role("button", name="Preguntar a Amauta").click()
    pagina.wait_for_url(re.compile(r"/asistente\?pregunta="))
    pw.expect(pagina.locator("main h1")).to_contain_text("Amauta")


def test_pregunta_de_datos_va_al_analista(pagina):
    _ir(pagina, "/asistente?pregunta=" + "¿Cuántas obras en riesgo alto hay en Arequipa?")
    resp = pagina.locator("article").filter(has_text="Arequipa")
    pw.expect(resp.first).to_contain_text("obras en ejecución", timeout=20000)
    pw.expect(resp.first.get_by_text("Lugar:")).to_be_visible()


def test_costo_del_atraso_lista_y_descarga(pagina):
    _ir(pagina, "/impacto")
    pw.expect(pagina.locator("main h1")).to_contain_text("Costo del atraso")
    pw.expect(pagina.locator("table tbody tr").first).to_be_visible(timeout=20000)
    pdf = pagina.get_by_role("link", name="Informe PDF")
    assert "/informe/zona.pdf" in (pdf.get_attribute("href") or "")
    pagina.get_by_role("button", name="Días de atraso").click()
    pw.expect(pagina.get_by_role("button", name="Días de atraso")).to_have_attribute("aria-pressed", "true")


def test_simulador_reacciona_al_plazo(pagina):
    _ir(pagina, "/evaluar")
    sim = pagina.locator("section").filter(has=pagina.get_by_role("heading", name=re.compile("Y si")))
    cifra = sim.get_by_text(re.compile(r"^\d+\s?%$")).first
    pw.expect(cifra).to_be_visible(timeout=20000)
    antes = cifra.inner_text()
    sim.get_by_role("slider").nth(1).fill("990")
    pw.expect(cifra).not_to_have_text(antes, timeout=10000)
