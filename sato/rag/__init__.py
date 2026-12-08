"""Consulta fundamentada (RAG y CRAG) sobre la normativa oficial de contrataciones y el cuaderno de obra.

Módulos:
  corpus      adquisición, extracción y segmentación por artículo de la normativa oficial (con procedencia)
  indice      recuperación híbrida BM25 + embeddings densos con fusión por rango recíproco
  llm         modelo de lenguaje local (GPU) y evaluador de relevancia
  crag        flujo RAG y CRAG con evaluador de recuperación, corrección, abstención y verificación de citas
  evaluacion  experimentos reproducibles de recuperación y de respuesta
  servicio    servicio HTTP de inferencia que consume la API
"""
