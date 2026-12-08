# Cómo contribuir

## Reglas del proyecto

1. **Solo datos oficiales.** Ninguna pantalla, métrica ni respuesta puede alimentarse de datos inventados. Los datos de
   prueba solo existen dentro de `tests/` y se declaran como tales.
2. **Sin fuga temporal.** Toda variable del modelo usa solo información con fecha ≤ al corte (`docs/methodology/LEAKAGE_POLICY.md`).
   Una variable nueva necesita su prueba en `tests/test_no_leakage.py`.
3. **Nada se simula.** Si un servicio no está disponible (base, asistente, correo), la interfaz lo dice; no muestra un valor
   por defecto que parezca real.
4. **Cifras trazables.** Cada número publicado en documentos o en la interfaz debe salir de un archivo de `artifacts/`, de la
   base o de una fuente citada.

## Flujo

1. Crear una rama desde `main` (`feat/…`, `fix/…`, `docs/…`).
2. Commits pequeños con mensaje en modo imperativo (`feat(api): …`, `fix(web): …`).
3. Antes de abrir el PR:

```bash
ruff check sato tests research docs
python -m pytest
cd web && npm run lint && npm test && npm run build
```

4. El PR describe qué cambia, cómo se verificó y qué queda pendiente. Lo revisa una persona distinta del autor.
5. Las decisiones de diseño que cambian el comportamiento se registran en `docs/DECISIONS.md` con su evidencia.

## Entorno

* Python 3.12 (`requirements-dev.txt`; para embeddings y el asistente, además `requirements-nlp.txt` y PyTorch con CUDA).
* Node 22 para `web/`.
* PostgreSQL 16 con los datos cargados para las pruebas de integración (`SATO_DATABASE_URL`); sin base, esas pruebas se omiten.
