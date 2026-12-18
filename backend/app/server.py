import uvicorn


def main() -> None:
    """Entry point for `uv run server`: dev server with auto-reload."""
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, reload=True, reload_dirs=["app"])
