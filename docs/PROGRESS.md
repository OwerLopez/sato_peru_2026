# Registro de avance de la transformación

Registro persistente para continuar entre sesiones sin repetir trabajo. Cada entrada dice qué se hizo, con qué evidencia y
qué queda. Rama: `audit/transformacion-integral` (local, sin publicar).

## 08-12-2026 — Fase 0: preservación y diagnóstico

* Repositorio contenedor y submódulo clonados con todas las ramas (`main`, `gh-pages`, 3 de Dependabot) y rama de trabajo creada
  en ambos.
* Entorno detectado y documentado en `docs/AUDIT_INITIAL.md` §2.
* Base PostgreSQL real levantada desde el volumen existente `sato-aqp_pgdata` (contenedor `sato-aqp-db-1`): 17 100 obras con
  cuaderno, modelo activo `atraso-H60-B_full-2026-08-31`.
* Ejecutado: pytest (156/156), cobertura (44 %), frontend (lint, 18/18, build), ruff, pip-audit, npm audit, radon, escaneo de
  secretos.
* **Línea base: 72,1 / 100** (producto funcional con madurez intermedia). Detalle y brechas en `docs/AUDIT_INITIAL.md`.

### Cómo reproducir el entorno de esta sesión

```powershell
docker start sato-aqp-db-1
```

Variables usadas por las pruebas (valores reales en el `.env` local, fuera de git): `SATO_DATABASE_URL`, `DATABASE_URL` y
`SATO_DATA` apuntando a la carpeta con los datos descargados (15 GB).

## Siguiente

1. Asistente de consulta fundamentada (RAG + CRAG) con modelos locales — brecha 1.
2. Actualización de datos y reentrenamiento — brecha 2.
3. Modelo de negocio y análisis financiero — brecha 3.
4. Higiene de producto y CI — brecha 4.
