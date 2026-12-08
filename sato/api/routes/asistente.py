"""Asistente de consulta fundamentada (RAG/CRAG) sobre la normativa oficial y el cuaderno de cada obra.

Dos proveedores del modelo de lenguaje (`SATO_LLM_PROVEEDOR`):

* `local`: la API reenvía la consulta al servicio de inferencia con GPU (`python -m sato.rag.servicio`, Qwen3-4B) configurado
  en `SATO_ASISTENTE_URL`.
* `gemini`: la API ejecuta el CRAG de `sato.rag.nube` con la API de Gemini (`GEMINI_API_KEY`); es el modo del despliegue
  serverless. Las respuestas se guardan en caché (la misma pregunta sobre los mismos datos no consume cuota otra vez) y cada IP
  tiene un máximo diario de consultas que protege la cuota gratuita compartida.

Si el proveedor no está configurado o no responde, la API devuelve 503 con un mensaje explícito y nunca fabrica una respuesta.
Cada consulta queda en la auditoría (sin el texto de la respuesta).
"""

from __future__ import annotations

import asyncio
import hashlib
import json
from functools import lru_cache
from typing import Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from sato.api import db
from sato.api.cache import version_datos
from sato.api.security import audit, client_ip
from sato.api.settings import get_settings

router = APIRouter(prefix="/asistente", tags=["asistente"])
# la GPU atiende una generación a la vez: más de dos consultas en espera se rechazan en lugar de acumular minutos de cola
_cupo = asyncio.Semaphore(2)
NO_DISPONIBLE = "El asistente no está disponible en este despliegue (falta configurar el proveedor del modelo de lenguaje)."


class Consulta(BaseModel):
    pregunta: str = Field(min_length=5, max_length=500)
    modo: Literal["crag", "rag"] = "crag"
    regimen: Literal["LEY_30225", "LEY_32069"] | None = None
    cuaderno_id: UUID | None = None


def _gemini() -> bool:
    return get_settings().llm_proveedor == "gemini"


def _evaluacion_publicada() -> dict:
    from sato.config import ARTIFACTS

    out = {}
    for nombre, archivo in (("evaluacion_recuperacion", "evaluacion_recuperacion"),
                            ("evaluacion_respuestas_prueba", "evaluacion_respuestas_prueba_nube")):
        p = ARTIFACTS / "rag" / f"{archivo}.json"
        if p.exists():
            out[nombre] = json.loads(p.read_text(encoding="utf-8"))
    return out


@router.get("/estado")
async def estado():
    """Disponibilidad del asistente, modelo en uso y resultados de la evaluación publicada."""
    s = get_settings()
    if _gemini():
        if not s.gemini_api_key:
            return {"disponible": False, "detalle": NO_DISPONIBLE}
        from sato.rag import nube

        return {"disponible": True, "proveedor": "gemini", "modelo": nube.descripcion_modelo(), "cuota_diaria_por_ip": s.asistente_cuota_dia,
                "evaluacion": await run_in_threadpool(_evaluacion_publicada)}
    if not s.asistente_url:
        return {"disponible": False, "detalle": NO_DISPONIBLE}
    try:
        async with httpx.AsyncClient(timeout=5) as c:
            sal = (await c.get(f"{s.asistente_url.rstrip('/')}/salud")).json()
            ev = (await c.get(f"{s.asistente_url.rstrip('/')}/evaluacion")).json()
    except (httpx.HTTPError, ValueError):
        return {"disponible": False, "detalle": "El servicio de inferencia no responde."}
    return {"disponible": True, "proveedor": "local", "modelo": sal, "evaluacion": ev}


# ------------------------------------------------------------------------------------------------ proveedor Gemini
@lru_cache(maxsize=1)
def _huella_corpus() -> str:
    from sato.rag.nube import CORPUS

    with CORPUS.open("rb") as archivo:
        return hashlib.file_digest(archivo, "sha256").hexdigest()


def _clave_cache(c: Consulta) -> str:
    s = get_settings()
    ultimo = None
    if c.cuaderno_id:
        r = db.one("select ultimo_asiento from obra where cuaderno_id = :id", id=str(c.cuaderno_id))
        ultimo = str(r["ultimo_asiento"]) if r else None
    base = json.dumps([" ".join(c.pregunta.lower().split()), c.modo, c.regimen, str(c.cuaderno_id or ""), ultimo,
                       s.gemini_modelo, _huella_corpus(), version_datos() if c.cuaderno_id else None])
    return hashlib.sha256(base.encode()).hexdigest()


def _consumir_cupo(ip: str | None) -> int:
    """Suma una consulta al día de la IP y devuelve el total (la operación es atómica en PostgreSQL)."""
    r = db.execute("""insert into asistente_uso (ip, dia, n) values (cast(:ip as inet), (now() at time zone 'America/Lima')::date, 1)
                      on conflict (ip, dia) do update set n = asistente_uso.n + 1 returning n""", ip=ip or "0.0.0.0")
    return int(r["n"]) if r else 0


def _responder_gemini(c: Consulta, ip: str | None) -> dict:
    from sato.rag import gemini, nube

    clave = _clave_cache(c)
    hit = db.one("select respuesta from asistente_cache where clave = :k and creado > now() - interval '30 days'", k=clave)
    if hit:
        return {**hit["respuesta"], "cache": True}
    if _consumir_cupo(ip) > get_settings().asistente_cuota_dia:
        raise HTTPException(429, "Alcanzó el máximo diario de consultas al asistente. Vuelva a intentar mañana.", headers={"Retry-After": "3600"})
    try:
        out = nube.responder(c.pregunta, c.modo, c.regimen, str(c.cuaderno_id) if c.cuaderno_id else None)
    except LookupError:
        raise HTTPException(404, "Obra no encontrada") from None
    except gemini.GeminiError as e:
        if e.cuota:
            raise HTTPException(503, "El asistente alcanzó la cuota gratuita del proveedor por hoy. Intente más tarde.",
                                headers={"Retry-After": "3600"}) from None
        raise HTTPException(503, "El proveedor del modelo de lenguaje no respondió. Intente en unos minutos.") from None
    db.execute("insert into asistente_cache (clave, respuesta) values (:k, cast(:r as jsonb)) on conflict (clave) do nothing",
               k=clave, r=json.dumps(out, default=str))
    return {**out, "cache": False}


# ------------------------------------------------------------------------------------------------ proveedor local
async def _responder_local(c: Consulta) -> dict:
    s = get_settings()
    if not s.asistente_url:
        raise HTTPException(503, NO_DISPONIBLE)
    if _cupo.locked():
        raise HTTPException(429, "El asistente está atendiendo otras consultas. Intente en un minuto.", headers={"Retry-After": "60"})
    async with _cupo:
        try:
            async with httpx.AsyncClient(timeout=s.asistente_timeout) as cli:
                r = await cli.post(f"{s.asistente_url.rstrip('/')}/consultar", json=c.model_dump(mode="json"))
        except httpx.TimeoutException:
            raise HTTPException(504, "El asistente tardó demasiado en responder.") from None
        except httpx.HTTPError:
            raise HTTPException(503, "El servicio de inferencia no responde.") from None
    if r.status_code == 404:
        raise HTTPException(404, "Obra no encontrada")
    if r.status_code != 200:
        raise HTTPException(502, "El servicio de inferencia devolvió un error.")
    return r.json()


@router.post("/consultar")
async def consultar(c: Consulta, request: Request):
    if _gemini():
        if not get_settings().gemini_api_key:
            raise HTTPException(503, NO_DISPONIBLE)
        out = await run_in_threadpool(_responder_gemini, c, client_ip(request))
    else:
        out = await _responder_local(c)
    await asyncio.to_thread(audit, request, "ASISTENTE_CONSULTA", None, str(c.cuaderno_id) if c.cuaderno_id else None,
                            {"modo": c.modo, "accion": out.get("accion_crag"), "abstencion": out.get("abstencion"),
                             "latencia_s": out.get("latencia_s"), "cache": out.get("cache")})
    return out
