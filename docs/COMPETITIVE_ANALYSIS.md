# Análisis competitivo

**Fecha:** 08-12-2026. Comparación con herramientas públicas conocidas. Las capacidades de terceros se describen según sus
fuentes públicas (enlazadas); no se tuvo acceso a sus sistemas, por lo que no se comparan métricas de desempeño.

## 1. Alternativas

| Herramienta | Quién / dónde | Qué hace (según fuente pública) | Etapa | Fuente |
|---|---|---|---|---|
| INFOBRAS | Contraloría (Perú) | Registro de obras y su situación actual | Registro, sin predicción | Portal INFOBRAS / datos abiertos |
| Reportes de obras paralizadas | Contraloría (Perú) | Inventario trimestral de obras paralizadas y causal | Detección después del hecho | Datos abiertos de la Contraloría |
| Cuaderno de obra digital / SEACE | OECE (Perú) | Registro de asientos, valorizaciones y contratos | Registro | Portal OECE |
| ALICE | CGU (Brasil), usado también por el TCU | Revisa automáticamente edictos y licitaciones con «trilhas» de riesgo y técnicas de texto e IA; el gobierno reportó R$ 257 M de ahorro en 2024 (cifra de prensa oficial, no auditada aquí) | Licitación | [gov.br FAQ](https://www.gov.br/compras/pt-br/acesso-a-informacao/perguntas-frequentes/alice), [Agência Gov](https://agenciagov.ebc.com.br/noticias/202412/orgaos-federais-economizaram-em-2024-257-milhoes-de-reais-com-apoio-do-robo-alice-da-controladoria-geral-da-uniao) |
| Océano | Contraloría General de la República (Colombia) | Plataforma de cruces masivos de datos contractuales (contratistas inhabilitados, fallecidos, oferentes repetidos) | Contratación | [El Espectador](https://www.elespectador.com/economia/contraloria-encontro-45-contratos-del-estado-con-personas-muertas-article-887944/) |
| Cardinal | Open Contracting Partnership | Biblioteca abierta de *red flags* sobre datos OCDS, con chequeo de calidad previo | Licitación y adjudicación | [open-contracting.org](https://www.open-contracting.org/2024/06/12/cardinal-an-open-source-library-to-calculate-public-procurement-red-flags/) |
| Iniciativa BID PE-T1600 | BID con la Contraloría (Perú) | Cooperación técnica para incorporar IA al control (p. ej. resumir y agrupar denuncias) | En diseño | [Documento BID](https://ewsdata.rightsindevelopment.org/files/documents/00/IADB-PE-T1600_VrSPTjC.pdf) |

## 2. Posición de SATO

| Dimensión | Registros oficiales | ALICE / Océano / Cardinal | SATO |
|---|---|---|---|
| Etapa cubierta | Registro | Licitación y contratación | **Ejecución de la obra** (alerta a 60 días) y cartera completa |
| Tipo de salida | Datos | Banderas por reglas o cruces | Probabilidad calibrada por obra + factores + evidencia |
| Validación pública del desempeño | — | No publicada en las fuentes revisadas | Prueba temporal ciega publicada (ROC-AUC 0,774), calibración y confiabilidad por nivel en la interfaz |
| Explicación | — | Regla activada | TreeSHAP en lenguaje claro con enlace al asiento original |
| Consulta normativa | — | — | Asistente CRAG con citas verificables a la norma oficial y abstención |
| Costo | Público | Desarrollo interno de cada Estado | Código abierto + LLM local; sin pago por consulta |

**Complementariedad.** SATO no compite con las herramientas de licitación: las complementa en la etapa donde se concentran
atrasos y paralizaciones. Las *red flags* de Cardinal podrían alimentar variables del modelo si OECE publicara datos OCDS
enlazables a los contratos de obra (no verificado).

## 3. Ventajas y riesgos competitivos

* **Ventajas:** datos 100 % oficiales y abiertos con huella SHA-256; validación publicada; costo marginal casi nulo por
  consulta (≈ S/ 0,0006, `docs/FINANCIAL_ANALYSIS.md`); funciona sin enviar datos a terceros.
* **Riesgos:** el Estado (Contraloría, OECE) puede desarrollar una herramienta propia con acceso a datos no publicados; la
  sostenibilidad depende de que los portales sigan publicando; sin usuarios piloto aún no hay evidencia de adopción.
