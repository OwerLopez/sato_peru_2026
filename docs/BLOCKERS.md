# Bloqueos y decisiones pendientes

**Fecha:** 08-12-2026. Lo que no se pudo completar sin autorización, recursos o actores externos. Ninguno impide usar el
sistema actual; limitan su actualidad, su validación externa o su comercialización.

| # | Bloqueo | Por qué no se hizo | Qué se necesita | Impacto |
|---|---|---|---|---|
| B1 | **Datos posteriores al corte** (asientos de septiembre a noviembre de 2026, SIAF 2026 actualizado, INFOBRAS) | Requiere descargar varios GB de portales oficiales; la consigna exige autorización para descargas | Autorización del responsable; luego `python -m sato.pipeline all` | Las alertas vigentes son del corte 31-08-2026 |
| B2 | **Reentrenamiento por deriva** (8 variables con PSI > 0,25) | Depende de B1 y de una decisión humana documentada (no se reentrena automáticamente) | B1 + revisar el desempeño realizado | Riesgo de degradación del modelo |
| B3 | **Versión más reciente del Reglamento de la Ley 32069** | El consolidado usado es del 09-01-2026; buscar y descargar uno posterior requiere autorización | Autorización; `python -m sato.pipeline normativa` | El asistente podría omitir modificaciones posteriores |
| B4 | **Licencia del software** | Decisión de los autores (afecta la venta y el uso público) | Elegir licencia (p. ej. Apache-2.0, AGPL-3.0 o propietaria con núcleo abierto) | No se puede ofrecer comercialmente con claridad |
| B5 | **Publicar la rama y ejecutar CI en GitHub** | Publicar en el repositorio remoto requiere autorización | Autorización para `git push` y revisar el resultado de CI | El flujo de CI endurecido no se ha ejecutado de forma remota |
| B6 | **Validación con usuarios reales** (supervisores, OCI, entidades) | Requiere acceso a personas e instituciones | Piloto con 2–3 entidades y prueba de usabilidad | Sin evidencia de adopción ni de impacto |
| B7 | **Validación jurídica del asistente** | Las respuestas citan la norma oficial, pero ningún abogado revisó una muestra | Revisión de ≥ 50 respuestas por un especialista en contrataciones | La métrica de corrección es automática (artículo citado), no un juicio experto |
| B8 | **Despliegue público con dominio** | Requiere contratar VM y dominio (gasto) | Autorización y presupuesto (≈ S/ 8 600/año, `docs/FINANCIAL_ANALYSIS.md`) | Solo hay copia estática y despliegue local |
| B9 | **Servidor con GPU para el asistente en producción** | Gasto y decisión de arquitectura | Elegir: GPU propia de la institución, servidor con GPU alquilado o desactivar el asistente en la versión pública | En la copia pública el asistente aparece como no disponible |
| B10 | **Registro de banco de datos personales ante la ANPD** (Ley 29733) | Trámite de los titulares | Presentarlo antes de operar suscripciones en producción | Requisito legal para el servicio de correo |
