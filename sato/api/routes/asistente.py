"""Asistente de consulta fundamentada (RAG/CRAG) sobre la normativa oficial y el cuaderno de cada obra.

La API no ejecuta el modelo: reenvía la consulta al servicio local de inferencia (`python -m sato.rag.servicio`, con GPU)
configurado en `SATO_ASISTENTE_URL`. Si no está configurado o no responde, devuelve 503 con un mensaje explícito; nunca
fabrica una respuesta. Cada consulta queda en la auditoría (sin el texto de la respuesta).
"""

from __future__ import annotations

import asyncio
from typing import Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from sato.api.security import audit
from sato.api.settings import get_settings

router = APIRouter(prefix="/asistente", tags=["asistente"])
# la GPU atiende una generación a la vez: más de dos consultas en espera se rechazan en lugar de acumular minutos de cola
_cupo = asyncio.Semaphore(2)
NO_DISPONIBLE = "El asistente no está disponible en este despliegue (requiere el servicio local de inferencia con GPU)."


class Consulta(BaseModel):
    pregunta: str = Field(min_length=5, max_length=500)
    modo: Literal["crag", "rag"] = "crag"
    regimen: Literal["LEY_30225", "LEY_32069"] | None = None
    cuaderno_id: UUID | None = None


def _url() -> str:
    url = get_settings().asistente_url
    if not url:
        raise HTTPException(503, NO_DISPONIBLE)
    return url.rstrip("/")


@router.get("/estado")
async def estado():
    """Disponibilidad del servicio, modelo en uso y resultados de la evaluación publicada."""
    url = get_settings().asistente_url
    if not url:
        return {"disponible": False, "detalle": NO_DISPONIBLE}
    try:
        async with httpx.AsyncClient(timeout=5) as c:
            s = (await c.get(f"{url.rstrip('/')}/salud")).json()
            ev = (await c.get(f"{url.rstrip('/')}/evaluacion")).json()
    except (httpx.HTTPError, ValueError):
        return {"disponible": False, "detalle": "El servicio de inferencia no responde."}
    return {"disponible": True, "modelo": s, "evaluacion": ev}


@router.post("/consultar")
async def consultar(c: Consulta, request: Request):
    url = _url()
    if _cupo.locked():
        raise HTTPException(429, "El asistente está atendiendo otras consultas. Intente en un minuto.", headers={"Retry-After": "60"})
    async with _cupo:
        try:
            async with httpx.AsyncClient(timeout=get_settings().asistente_timeout) as cli:
                r = await cli.post(f"{url}/consultar", json=c.model_dump(mode="json"))
        except httpx.TimeoutException:
            raise HTTPException(504, "El asistente tardó demasiado en responder.") from None
        except httpx.HTTPError:
            raise HTTPException(503, "El servicio de inferencia no responde.") from None
    if r.status_code == 404:
        raise HTTPException(404, "Obra no encontrada")
    if r.status_code != 200:
        raise HTTPException(502, "El servicio de inferencia devolvió un error.")
    out = r.json()
    await asyncio.to_thread(audit, request, "ASISTENTE_CONSULTA", None, str(c.cuaderno_id) if c.cuaderno_id else None,
                            {"modo": c.modo, "accion": out.get("accion_crag"), "abstencion": out.get("abstencion"), "latencia_s": out.get("latencia_s")})
    return out
