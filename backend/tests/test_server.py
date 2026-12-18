from app import server


def test_main_runs_uvicorn_with_reload(monkeypatch):
    calls = []
    monkeypatch.setattr(server.uvicorn, "run", lambda *a, **kw: calls.append((a, kw)))
    server.main()
    assert calls == [
        (
            ("app.main:app",),
            {"host": "127.0.0.1", "port": 8000, "reload": True, "reload_dirs": ["app"]},
        )
    ]
