# Pendientes para dejar SATO al 100 % en producción

Estado al 8/12/2026. Rama `audit/transformacion-integral`; CI verde en cada push.

## Ya hecho
- Centro de control inmersivo, mapa 3D por departamento y paneles plegables.
- Fotos de INFOBRAS con su cita, recortadas en un Web Worker.
- Detector de fotos repetidas entre meses (dHash).
- Costo del atraso y fecha probable de término con rango del 80 % validado: 84,8 % de cobertura en 36 243 obras de 2023 y 2024.
- Informe ejecutivo por zona en PDF y Excel.
- Simulador «¿y si…?» antes de firmar. Validado en obras desde 2021: AUC 0,70; Brier 0,219 frente a 0,250 usando solo la tasa del país.
- Amauta analista: preguntas sobre las obras, respondidas con consultas fijas.
- Caché persistente de las galerías (migración 006).
- Pruebas: pytest, vitest y e2e.

## Pendiente (lo más importante primero)
1. **Predicción al día de las obras en ejecución.** Los modelos ya califican las 2 014 obras activas de INFOBRAS y las 4 698 con cuaderno digital, pero los datos tienen 99 días y hay deriva en 8 variables. Hace falta:
   - recargar los datos y reentrenar (bloqueado por B1, la descarga de datos de OECE/INFOBRAS);
   - programar esa recarga cada mes.

   Comandos (en esta PC, desde `implementacion`):
   ```powershell
   .\.venv\Scripts\python -m sato.pipeline all
   .\.venv\Scripts\python -m sato.serving.load_db
   ```
2. **Veredicto por obra de INFOBRAS.** Hoy el PDF por obra existe solo para las obras con cuaderno digital. Falta un informe por obra de la cartera que una riesgo, término probable, costo del atraso, fotos repetidas, entidad y contratista en una sola conclusión, con la ruta `/cartera/{codigo}/informe-pdf`.
3. **Avisos automáticos.** Enviar un correo a los suscriptores cuando una obra suba a riesgo alto tras cada recarga.
4. **Rendimiento.** El fragmento del mapa pesa 1 MB, que es casi todo MapLibre; ya se carga solo en `/panel`. Falta separarlo en su propio fragmento (`build.rolldownOptions.output.codeSplitting`) para aprovechar la caché del navegador.
5. **Fusionar y desplegar.** Abrir un PR de `audit/transformacion-integral` hacia `main`, fusionarlo y desplegar con `scripts/publicar.ps1`. En el servidor hay que aplicar la migración 006 (la aplica `load_db`).
6. **Pruebas con 5 personas** del centro de control inmersivo (punto 6 de la hoja de ruta).

## Verificación local
Desde `implementacion` y luego desde `web`:
```powershell
.\.venv\Scripts\python -m ruff check sato tests
.\.venv\Scripts\python -m pytest tests -q
cd web; npm test; npm run build
```
