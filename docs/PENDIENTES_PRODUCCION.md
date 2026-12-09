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
- Veredicto por obra de INFOBRAS (`/cartera/{codigo}/veredicto` y `/cartera/{codigo}/informe.pdf`). Une el riesgo y sus razones, el término probable, el costo del atraso, las paralizaciones, las fotos repetidas (comparadas en el servidor) y la entidad y el contratista, con acciones recomendadas. Se muestra en la ficha de la obra.
- Avisos inmediatos por correo a los suscriptores de cada zona cuando una obra sube a riesgo alto tras una recarga (migración 007; no se repiten).
- MapLibre en su propio fragmento: la página de inicio ya no lo descarga.
- La descarga no se detiene si una fuente retira un archivo: usa la copia local y lo deja en el registro.
- Pruebas: pytest, vitest y e2e.

## Pendiente
1. **Recarga mensual.** Cada mes, en esta PC, desde `implementacion`:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scriptseentrenar.ps1
   powershell -ExecutionPolicy Bypass -File .\scripts\publicar_produccion.ps1
   ```
   Si un paso falla, `reentrenar.ps1 -Pasos <paso>,<siguientes>` retoma sin volver a descargar. La grilla experimental (`experiments`) se recalcula solo cuando se quiera revalidar los modelos: el modelo publicado usa los hiperparámetros ya validados. Los embeddings sí hacen falta, porque el modelo usa el texto de los asientos nuevos.
2. **Pruebas con 5 personas** del centro de control inmersivo (punto 6 de la hoja de ruta).

## Verificación local
Desde `implementacion` y luego desde `web`:
```powershell
.\.venv\Scripts\python -m ruff check sato tests
.\.venv\Scripts\python -m pytest tests -q
cd web; npm test; npm run build
```
