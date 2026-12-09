"""Lakehouse de SATO: tablas grandes y de solo lectura publicadas como Parquet (GitHub Releases) y consultadas con DuckDB.

La base operativa (PostgreSQL / Neon) guarda lo "caliente" y lo que se escribe; los datos voluminosos de origen oficial
(asientos completos del cuaderno de obra, evidencia, SIAF mensual, fichas INFOBRAS) se leen por rangos HTTP desde
archivos Parquet ordenados por su clave de consulta, sin copiar el archivo completo.
"""
