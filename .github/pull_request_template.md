## Qué cambia y por qué

## Cómo se verificó
- [ ] `python -m pytest` y `ruff check sato tests`
- [ ] `npm --prefix web run lint`, `npm --prefix web test` y `npm --prefix web run build` (si cambia la web)
- [ ] Las cifras nuevas en la documentación salen de un archivo de `artifacts/` o de una consulta reproducible

## Riesgos
- [ ] Sin secretos ni datos personales en el cambio
- [ ] Sin datos simulados presentados como reales
