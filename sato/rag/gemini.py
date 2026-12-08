"""Cliente mínimo de la API de Gemini (REST `generateContent`) para el asistente desplegado en la nube.

Se usa `httpx` en lugar del SDK para mantener liviana la función serverless. Modelos 3.x con razonamiento mínimo
(`thinkingLevel=minimal`) y temperatura por defecto; modelos 2.5 con temperatura 0 y sin "thinking". La clave se lee de `GEMINI_API_KEY`; nunca se
registra ni se devuelve al cliente.
"""

from __future__ import annotations

import json
import logging
import time

import httpx

from sato.api.settings import get_settings

log = logging.getLogger(__name__)
URL = "https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent"


class GeminiError(RuntimeError):
    """Fallo del proveedor (cuota agotada, error del servicio o respuesta bloqueada)."""

    def __init__(self, mensaje: str, cuota: bool = False):
        super().__init__(mensaje)
        self.cuota = cuota


def disponible() -> bool:
    return bool(get_settings().gemini_api_key)


def _llamar(sistema: str, usuario: str, max_tokens: int, esquema: dict | None = None, intentos: int = 3) -> str:
    s = get_settings()
    cfg: dict = {"maxOutputTokens": max_tokens}
    if "2.5" in s.gemini_modelo:
        cfg["temperature"] = 0
        cfg["thinkingConfig"] = {"thinkingBudget": 0}
    else:  # familia 3.x: Google recomienda la temperatura por defecto y el nivel de razonamiento mínimo para chat
        cfg["thinkingConfig"] = {"thinkingLevel": "minimal"}
    if esquema:
        cfg["responseMimeType"] = "application/json"
        cfg["responseSchema"] = esquema
    cuerpo = {"systemInstruction": {"parts": [{"text": sistema}]},
              "contents": [{"role": "user", "parts": [{"text": usuario}]}],
              "generationConfig": cfg}
    espera = 1.0
    for i in range(intentos):
        try:
            r = httpx.post(URL.format(modelo=s.gemini_modelo), json=cuerpo, timeout=45,
                           headers={"x-goog-api-key": s.gemini_api_key, "Content-Type": "application/json"})
        except httpx.HTTPError as e:
            if i == intentos - 1:
                raise GeminiError(f"sin conexión con el proveedor ({type(e).__name__})") from None
            time.sleep(espera)
            espera *= 2
            continue
        if r.status_code == 200:
            d = r.json()
            cand = (d.get("candidates") or [{}])[0]
            partes = (cand.get("content") or {}).get("parts") or []
            texto = "".join(p.get("text", "") for p in partes if not p.get("thought"))
            if not texto:
                raise GeminiError(f"respuesta vacía (motivo: {cand.get('finishReason') or d.get('promptFeedback', {}).get('blockReason')})")
            return texto
        if r.status_code == 429:
            # cuota por minuto: un reintento breve; cuota diaria: no tiene sentido insistir
            if i == intentos - 1 or "PerDay" in r.text:
                raise GeminiError("cuota del proveedor agotada", cuota=True)
        elif r.status_code < 500:
            log.warning("Gemini %s: %s", r.status_code, r.text[:300])
            raise GeminiError(f"el proveedor rechazó la solicitud (HTTP {r.status_code})")
        if i == intentos - 1:
            raise GeminiError(f"el proveedor no respondió (HTTP {r.status_code})")
        time.sleep(espera)
        espera *= 2
    raise GeminiError("el proveedor no respondió")


def generar(sistema: str, usuario: str, max_tokens: int = 700) -> str:
    return _llamar(sistema, usuario, max_tokens).strip()


def json_estructurado(sistema: str, usuario: str, esquema: dict, max_tokens: int = 800) -> dict:
    t = _llamar(sistema, usuario, max_tokens, esquema)
    try:
        return json.loads(t)
    except json.JSONDecodeError:
        raise GeminiError("respuesta JSON inválida del proveedor") from None


def descripcion() -> dict:
    return {"modelo": get_settings().gemini_modelo, "proveedor": "Google Gemini API", "decodificacion": "temperatura 0" if "2.5" in get_settings().gemini_modelo else "razonamiento mínimo",
            "embeddings": None, "recuperacion": "BM25 con raíces en español"}
