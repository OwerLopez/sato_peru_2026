"""Punto de entrada de la API en Vercel (función Python): expone la misma aplicación FastAPI que el despliegue con Docker.

Vercel reescribe /api/* hacia esta función y conserva la ruta original, así que las rutas de FastAPI no cambian.
"""

import os

# el sistema de archivos de la función es de solo lectura salvo /tmp
os.environ.setdefault("SATO_DATA", "/tmp/sato-data")
os.environ.setdefault("SATO_LAKE_TMP", "/tmp")

from sato.api.main import app  # noqa: E402

__all__ = ["app"]
