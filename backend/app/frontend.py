"""Serve the built frontend (client/dist) from the API's origin in deployment."""
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse

# Vite fingerprints everything under assets/, so those files never change.
IMMUTABLE = {"Cache-Control": "public, max-age=31536000, immutable"}
REVALIDATE = {"Cache-Control": "no-cache"}


def mount_frontend(app: FastAPI, directory: str | Path) -> None:
    """Add a final catch-all route: real files as-is, any other path gets index.html.

    Register it after every other route. Client-side routes such as
    /p/{id}/journal then load the app, while unknown /api paths stay JSON 404s.
    """
    root = Path(directory).resolve()
    index = root / "index.html"
    if not index.is_file():
        raise RuntimeError(f"No index.html in the frontend directory {root}.")

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str) -> FileResponse:
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "Not found.")
        candidate = (root / path).resolve()
        if path and candidate.is_relative_to(root) and candidate.is_file():
            headers = IMMUTABLE if candidate.parent == root / "assets" else REVALIDATE
            return FileResponse(candidate, headers=headers)
        return FileResponse(index, headers=REVALIDATE)
