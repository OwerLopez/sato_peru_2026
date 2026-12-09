"""Servicio local de inferencia del asistente (se ejecuta en el equipo con GPU; la API lo consume por HTTP).

    python -m sato.rag.servicio            # escucha en 127.0.0.1:8001

Se separa de la API porque necesita PyTorch, el modelo de lenguaje y la GPU, mientras la imagen de la API se mantiene liviana.
Si el servicio no está levantado, la API responde 503 con un mensaje explícito: nunca simula una respuesta.
Solo escucha en la interfaz local; la API es el único cliente previsto y aplica autenticación de origen, límites y registro.
"""

from __future__ import annotations

import json
import logging
import os
from contextlib import asynccontextmanager
from typing import Literal
from uuid import UUID

from fastapi import FastAPI, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from sato.config import ARTIFACTS

log = logging.getLogger("sato.rag.servicio")


class Consulta(BaseModel):
    pregunta: str = Field(min_length=5, max_length=500)
    modo: Literal["crag", "rag"] = "crag"
    regimen: Literal["LEY_30225", "LEY_32069"] | None = None
    cuaderno_id: UUID | None = None


@asynccontextmanager
async def _vida(app: FastAPI):
    from sato.rag import llm
    from sato.rag.indice import indice_normativa

    indice_normativa()  # carga y calienta el índice y los modelos una sola vez
    llm.cargar()
    log.info("asistente listo")
    yield


app = FastAPI(title="SATO asistente (inferencia local)", lifespan=_vida, docs_url=None, redoc_url=None)


@app.get("/salud")
def salud():
    from sato.rag import crag

    return {"status": "ok", **crag.descripcion_modelo()}


@app.get("/evaluacion")
def evaluacion():
    out = {}
    for nombre in ("evaluacion_recuperacion", "evaluacion_respuestas_prueba"):
        p = ARTIFACTS / "rag" / f"{nombre}.json"
        if p.exists():
            out[nombre] = json.loads(p.read_text(encoding="utf-8"))
    return out


@app.post("/consultar")
async def consultar(c: Consulta):
    from sato.rag import crag

    try:
        return await run_in_threadpool(crag.responder, c.pregunta, c.modo, c.regimen, str(c.cuaderno_id) if c.cuaderno_id else None)
    except LookupError:
        raise HTTPException(404, "Obra no encontrada") from None


if __name__ == "__main__":
    import uvicorn

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    uvicorn.run(app, host=os.environ.get("SATO_ASISTENTE_HOST", "127.0.0.1"), port=int(os.environ.get("SATO_ASISTENTE_PORT", "8001")))
