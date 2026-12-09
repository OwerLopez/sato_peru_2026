# Seguridad

## Reportar una vulnerabilidad

Use el reporte privado de vulnerabilidades de GitHub (pestaña **Security → Report a vulnerability** del repositorio). No abra
un issue público ni publique detalles hasta que exista una corrección. Incluya la ruta afectada, los pasos para reproducir y
el impacto. Se confirma la recepción y se informa el plan de corrección.

Solo se autorizan pruebas contra una instalación propia (ver `README.md` §11). No se autoriza probar contra despliegues de
terceros ni contra los portales oficiales de los que SATO descarga datos.

## Controles implementados y cómo se verifican

| Control | Verificación automática |
|---|---|
| Consultas parametrizadas, búsqueda literal | `tests/test_seguridad.py` (inyección SQL y de cabeceras) |
| JWT con emisor, `nbf`, `exp`; rol leído de la base | `tests/test_seguridad.py` (token alterado, vencido, escalamiento de rol) |
| Bloqueo por fuerza bruta y respuestas uniformes | `tests/test_seguridad.py` (bloqueo, enumeración de cuentas) |
| Cabeceras de seguridad, CSP, CORS restringido, `no-store` en rutas privadas | `tests/test_seguridad.py`, `tests/e2e/test_despliegue.py` |
| Límites de tasa (nginx y API), `statement_timeout`, cuerpo ≤ 1 MB | `tests/e2e/test_despliegue.py`, `docs/articulo/evaluacion/pruebas_seguridad.py` |
| Asistente: texto de asientos tratado como no confiable, delimitado y neutralizado; enrutador de alcance; sin herramientas ni escritura; respuestas sin citas verificables se descartan | `tests/test_rag.py`; preguntas de inyección en `sato/rag/preguntas_fuera_de_alcance.json` y su tasa de abstención en `artifacts/rag/` |
| Asistente sin servicio de inferencia: 503 explícito, nunca una respuesta simulada | `tests/test_rag.py` |
| Dependencias sin vulnerabilidades conocidas | CI: `pip-audit`, `npm audit --audit-level=high` |
| Secretos fuera del repositorio | CI: gitleaks sobre todo el historial; `.env` excluido por `.gitignore` |
| Inventario de componentes | CI: SBOM CycloneDX de Python y de la web como artefactos |
| Acciones de CI inmutables | Acciones fijadas por SHA de commit; permisos de solo lectura |

## Datos personales (Ley N.° 29733 y su reglamento)

SATO trata pocos datos personales; ninguno proviene de los datos abiertos de obras más allá de los nombres de entidades y
empresas que esas fuentes ya publican.

| Dato | Finalidad | Base | Conservación |
|---|---|---|---|
| Correo de suscriptores | Enviar el resumen semanal del ámbito elegido | Consentimiento con doble confirmación | Hasta la baja (enlace en cada correo, no vence) |
| Correo, nombre y contraseña (bcrypt) de analistas | Autenticación y revisión de alertas | Relación con la institución usuaria | Mientras la cuenta esté activa |
| IP y acción en `auditoria` | Seguridad y trazabilidad | Interés legítimo de seguridad | **Pendiente definir plazo** |
| Preguntas al asistente | No se almacenan; la auditoría guarda modo, acción, abstención y latencia, sin el texto | — | Igual que `auditoria` |

Pendientes antes de un despliegue institucional: política de privacidad publicada, plazo de retención de `auditoria` y de
suscripciones no confirmadas, inscripción del banco de datos ante la Autoridad Nacional de Protección de Datos Personales si
corresponde, y evaluación por un especialista legal. Este documento no constituye una evaluación de cumplimiento.
