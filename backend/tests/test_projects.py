"""Project CRUD, scoped to the signed-in user."""

import uuid

from tests.conftest import NEW_USER

URL = "/api/v1/projects"


def create(client, **body):
    r = client.post(URL, json={"name": "Math", **body})
    assert r.status_code == 201, r.text
    return r.json()


def test_requires_login(db_client):
    assert db_client.get(URL).status_code == 401
    assert db_client.post(URL, json={"name": "x"}).status_code == 401


def test_create_and_list(auth_client):
    first = create(auth_client, name="  Math  ", description="algebra")
    assert first["name"] == "Math"
    assert first["description"] == "algebra"
    assert first["agent_ids"] == []
    second = create(auth_client, name="Physics")

    r = auth_client.get(URL)
    assert r.status_code == 200
    assert [p["id"] for p in r.json()] == [second["id"], first["id"]]  # newest first


def test_list_includes_agent_ids(auth_client):
    project = create(auth_client)
    agent = auth_client.post(
        "/api/v1/agents", json={"project_id": project["id"], "agent_key": "tutor"}
    ).json()
    [listed] = auth_client.get(URL).json()
    assert listed["agent_ids"] == [agent["id"]]
    assert auth_client.get(f"{URL}/{project['id']}").json()["agent_ids"] == [agent["id"]]


def test_create_rejects_blank_name(auth_client):
    assert auth_client.post(URL, json={"name": "   "}).status_code == 422
    assert auth_client.post(URL, json={"name": "x" * 101}).status_code == 422


def test_get_update(auth_client):
    project = create(auth_client)
    r = auth_client.patch(f"{URL}/{project['id']}", json={"name": " Algebra "})
    assert r.status_code == 200
    assert r.json()["name"] == "Algebra"
    assert r.json()["description"] == ""

    r = auth_client.patch(f"{URL}/{project['id']}", json={"description": "linear"})
    assert r.json()["name"] == "Algebra" and r.json()["description"] == "linear"

    assert auth_client.patch(f"{URL}/{project['id']}", json={"name": ""}).status_code == 422
    assert auth_client.get(f"{URL}/{project['id']}").json()["description"] == "linear"


def test_delete_removes_project_and_its_agents(auth_client):
    project = create(auth_client)
    other = create(auth_client, name="Other")
    for pid in (project["id"], other["id"]):
        auth_client.post("/api/v1/agents", json={"project_id": pid, "agent_key": "tutor"})

    assert auth_client.delete(f"{URL}/{project['id']}").status_code == 204
    assert auth_client.get(f"{URL}/{project['id']}").status_code == 404
    remaining = auth_client.get("/api/v1/agents").json()
    assert [a["project_id"] for a in remaining] == [other["id"]]


def test_unknown_project_is_404(auth_client):
    missing = uuid.uuid4()
    assert auth_client.get(f"{URL}/{missing}").status_code == 404
    assert auth_client.patch(f"{URL}/{missing}", json={"name": "x"}).status_code == 404
    assert auth_client.delete(f"{URL}/{missing}").status_code == 404


def test_other_users_projects_are_invisible(auth_client):
    project = create(auth_client)
    auth_client.post("/api/v1/auth/logout")
    auth_client.post("/api/v1/auth/register", json={**NEW_USER, "email": "bob@example.com"})

    assert auth_client.get(URL).json() == []
    assert auth_client.get(f"{URL}/{project['id']}").status_code == 404
    assert auth_client.delete(f"{URL}/{project['id']}").status_code == 404
