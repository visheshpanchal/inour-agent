import json

import pytest


def parse_sse(body: str) -> list[tuple[str, str]]:
    """Turn an SSE body into a list of (event, data) pairs."""
    events = []
    for block in body.replace("\r\n", "\n").strip().split("\n\n"):
        event, data = "message", ""
        for line in block.split("\n"):
            if line.startswith("event:"):
                event = line[6:].strip()
            elif line.startswith("data:"):
                data += line[5:].strip()
        events.append((event, data))
    return events


def test_health(client):
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_chat_streams_tokens_then_done(auth_client, fake_model):
    client = auth_client
    payload = {"messages": [{"role": "user", "content": "hi"}]}
    with client.stream("POST", "/api/v1/chat", json=payload) as r:
        assert r.status_code == 200
        assert r.headers["content-type"].startswith("text/event-stream")
        events = parse_sse("".join(r.iter_text()))

    tokens = [json.loads(d)["text"] for e, d in events if e == "token"]
    assert "".join(tokens) == "Hello world !"
    assert events[-1] == ("done", "{}")


def test_chat_with_stubbed_stream(auth_client, monkeypatch):
    client = auth_client

    async def fake_stream(messages, *, user_id):
        assert messages[-1].content == "question"
        assert user_id  # the logged-in user's id, for Langfuse traces
        for chunk in ["a", 'b "quoted"', "\nc"]:
            yield chunk

    monkeypatch.setattr("app.api.routes.stream_reply", fake_stream)
    payload = {
        "messages": [
            {"role": "user", "content": "first"},
            {"role": "assistant", "content": "answer"},
            {"role": "user", "content": "question"},
        ]
    }
    with client.stream("POST", "/api/v1/chat", json=payload) as r:
        events = parse_sse("".join(r.iter_text()))

    assert events == [
        ("token", json.dumps({"text": "a"})),
        ("token", json.dumps({"text": 'b "quoted"'})),
        ("token", json.dumps({"text": "\nc"})),
        ("done", "{}"),
    ]


@pytest.mark.parametrize(
    "payload",
    [
        {"messages": []},
        {},
        {"messages": [{"role": "robot", "content": "hi"}]},
        {"messages": [{"role": "user"}]},
        {"messages": "hi"},
    ],
)
def test_chat_rejects_invalid_payload(auth_client, payload):
    assert auth_client.post("/api/v1/chat", json=payload).status_code == 422


def test_chat_requires_login(db_client):
    payload = {"messages": [{"role": "user", "content": "hi"}]}
    assert db_client.post("/api/v1/chat", json=payload).status_code == 401


def test_chat_get_not_allowed(client):
    assert client.get("/api/v1/chat").status_code == 405


def test_cors_allows_configured_origin(client):
    r = client.options(
        "/api/v1/chat",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_cors_rejects_unknown_origin(client):
    r = client.options(
        "/api/v1/chat",
        headers={"Origin": "http://evil.test", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in r.headers
