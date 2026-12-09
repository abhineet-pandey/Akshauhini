import json
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from akshauhini.cli import main
from akshauhini.local_sessions import _clip
from akshauhini.protocol import Event
from akshauhini.redact import redact, redact_text, sensitive_key
from akshauhini.server import create_app
from akshauhini.store import EventStore

ANTHROPIC = "sk-ant-api03-" + "a1B2c3D4e5F6g7H8i9J0" * 2
OPENAI = "sk-proj-" + "Z9y8X7w6V5u4T3s2R1q0" * 2
GITHUB = "ghp_" + "aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789"
# Test values are assembled from pieces so no complete key-shaped string is stored in the repository.
JWT = "eyJ" + "hbGciOiJIUzI1NiJ9." + "eyJ" + "zdWIiOiJmYWtlIn0." + "fakeSignatureFAKE0123456789"


@pytest.mark.parametrize("text, kind", [
    (f"key {ANTHROPIC} end", "anthropic_key"),
    (f"OPENAI_API_KEY={OPENAI}", "openai_key"),
    ("aws " + "AKIA" + "FAKE0EXAMPLE0KEY", "aws_access_key"),
    (f"push with {GITHUB}", "github_token"),
    ("slack " + "xoxb" + "-1234567890-fakefakefake", "slack_token"),
    ("google " + "AIza" + "FAKE" + "x" * 31, "google_api_key"),
    ("stripe " + "sk_" + "test_" + "FAKE0123456789fake", "stripe_key"),
    ("hf " + "hf_" + "FAKEfakeFAKEfakeFAKEfakeFAKEfake", "huggingface_token"),
    (f"session {JWT}", "jwt"),
    ("-----BEGIN OPENSSH " + "PRIVATE KEY-----\nb3BlbnNzaC1rZXk\n-----END OPENSSH " + "PRIVATE KEY-----", "private_key"),
    ("curl -H 'Authorization: Bearer abcdefghijklmnop.qrstuv'", "bearer"),
    ("Authorization: Basic dXNlcjpwYXNzd29yZA==", "authorization"),
    ("postgres://admin:hunter2pass@db.local:5432/app", "url_password"),
    ('db_password = "correct-horse-battery"', "assignment"),
    ("DATABASE_SECRET: s3cr3t-value-here", "assignment"),
])
def test_known_secret_formats_are_redacted(text, kind):
    cleaned = redact_text(text)
    assert f"[REDACTED:{kind}]" in cleaned
    for secret in (ANTHROPIC, OPENAI, GITHUB, JWT, "hunter2pass", "correct-horse", "s3cr3t", "dXNlcjpw", "b3BlbnNzaC1rZXk"):
        assert secret not in cleaned


@pytest.mark.parametrize("text", [
    "max_tokens=1000 and input_tokens: 512",
    "token_type: bearer_access_value",
    "The basic implementation of tokenization is simple.",
    "password: required",
    "See https://example.com/docs?page=2 and mail user@example.com",
    "Use the sk-short flag and ask-ant-colony",
    "Bearer token",
    "commit 5b85975e2a1f and uuid 228c7934-7eb5-4180-883b-f81f7ba68826",
])
def test_ordinary_text_is_left_alone(text):
    assert redact_text(text) == text


def test_sensitive_fields_are_replaced_and_counters_kept():
    data = {"api_key": "abc12345", "input_tokens": 42, "output_tokens": 7, "token_count": 3, "tokenType": "jwt",
            "headers": {"Authorization": "Bearer x", "Content-Type": "application/json", "X-Api-Key": "k"},
            "password_required": True, "max_tokens": 1000, "clientSecret": "c", "token": "t",
            "messages": [{"role": "user", "content": f"use {ANTHROPIC}"}], "empty_password": ""}
    cleaned = redact(data)
    assert cleaned["api_key"] == cleaned["clientSecret"] == cleaned["token"] == "[REDACTED:field]"
    assert cleaned["headers"] == {"Authorization": "[REDACTED:field]", "Content-Type": "application/json", "X-Api-Key": "[REDACTED:field]"}
    assert (cleaned["input_tokens"], cleaned["output_tokens"], cleaned["token_count"], cleaned["max_tokens"]) == (42, 7, 3, 1000)
    assert cleaned["tokenType"] == "jwt" and cleaned["password_required"] is True and cleaned["empty_password"] == ""
    assert cleaned["messages"][0]["content"] == "use [REDACTED:anthropic_key]"
    assert data["api_key"] == "abc12345"  # the caller's data is not modified
    assert not sensitive_key("tokens") and not sensitive_key("author") and not sensitive_key("key")


def test_extra_keys_and_switch(monkeypatch):
    monkeypatch.setenv("AKSHAUHINI_REDACT_KEYS", "customer_ssn, Internal-Code")
    assert redact({"customer_ssn": "123-45-6789", "internalCode": "x"}) == {"customer_ssn": "[REDACTED:field]", "internalCode": "[REDACTED:field]"}
    monkeypatch.setenv("AKSHAUHINI_REDACT", "0")
    from akshauhini.redact import redact_data
    assert redact_data({"api_key": "kept"}) == {"api_key": "kept"}


def _event(id, **data):
    return Event(event_id=id, run_id="run", type="llm.completed", agent_id="a", timestamp=datetime(2026, 1, 1, tzinfo=timezone.utc), data=data)


def test_store_never_writes_secrets_and_retries_stay_idempotent(tmp_path):
    path = tmp_path / "office.sqlite"
    store = EventStore(str(path))
    first = _event("e1", prompt=f"call with {ANTHROPIC}", api_key="abc12345", input_tokens=10)
    assert store.append([first])[0]["data"] == {"prompt": "call with [REDACTED:anthropic_key]", "api_key": "[REDACTED:field]", "input_tokens": 10}
    assert store.append([first]) == []  # the same event sent again is a duplicate, not a conflict
    store.close()
    assert ANTHROPIC.encode() not in path.read_bytes() and b"abc12345" not in path.read_bytes()


def test_http_and_otlp_ingest_are_redacted(tmp_path):
    with TestClient(create_app(str(tmp_path / "db.sqlite"))) as client:
        sent = _event("h1", output=f"token is {GITHUB}").model_dump(mode="json")
        assert client.post("/api/events", json=[sent]).status_code == 200
        span = {"traceId": "t1", "spanId": "s1", "name": f"call {OPENAI}", "startTimeUnixNano": "1", "endTimeUnixNano": "2",
                "attributes": [{"key": "akshauhini.agent.id", "value": {"stringValue": "a"}},
                               {"key": "akshauhini.operation", "value": {"stringValue": "llm"}},
                               {"key": "akshauhini.run.id", "value": {"stringValue": "run"}}]}
        assert client.post("/v1/traces", json={"resourceSpans": [{"scopeSpans": [{"spans": [span]}]}]}).status_code == 200
        stored = json.dumps(client.get("/api/runs/run/events").json())
        assert GITHUB not in stored and OPENAI not in stored
        assert "[REDACTED:github_token]" in stored and "[REDACTED:openai_key]" in stored


def test_questions_and_answers_are_redacted_and_retry_safe(tmp_path):
    with TestClient(create_app(str(tmp_path / "db.sqlite"))) as client:
        client.post("/api/apps/connect", json={"app_id": "app", "name": "App", "run_id": "r", "agents": [{"agent_id": "a"}]})
        url = "/api/runs/r/agents/a/questions"
        q = client.post(url, json={"question": f"is {ANTHROPIC} still valid?"}).json()
        assert ANTHROPIC not in q["question"]
        claimed = client.post(url + "/claim").json()[0]
        reply = {"delivery_token": claimed["delivery_token"], "answer": "I used password=Sup3rS3cretValue",
                 "findings": [{"source_id": "env", "title": "env", "excerpt": f"GITHUB_TOKEN={GITHUB}"}],
                 "progress": {"state": "working", "summary": f"rotated {OPENAI}"}}
        answered = client.post(f"{url}/{q['id']}/answer", json=reply)
        assert answered.status_code == 200
        assert client.post(f"{url}/{q['id']}/answer", json=reply).status_code == 200  # retrying the same answer is fine
        everything = json.dumps(client.get(url).json()) + json.dumps(client.get("/api/runs/r/events").json())
        for secret in (ANTHROPIC, OPENAI, GITHUB, "Sup3rS3cretValue"):
            assert secret not in everything


def test_redact_command_cleans_an_existing_database(tmp_path, monkeypatch, capsys):
    path = str(tmp_path / "old.sqlite")
    monkeypatch.setenv("AKSHAUHINI_REDACT", "0")  # simulate data recorded before redaction existed
    store = EventStore(path)
    store.append([_event("old", prompt=f"key {ANTHROPIC}", api_key="abc12345"), _event("clean", prompt="hello")])
    store.close()
    monkeypatch.delenv("AKSHAUHINI_REDACT")
    assert main(["redact", "--db", path]) == 0
    assert "1 events" in capsys.readouterr().out
    store = EventStore(path)
    events = {e["event_id"]: e for e in store.events("run")}
    store.close()
    assert events["old"]["data"] == {"prompt": "key [REDACTED:anthropic_key]", "api_key": "[REDACTED:field]"}
    assert events["clean"]["data"] == {"prompt": "hello"} and events["old"]["seq"] < events["clean"]["seq"]
    assert main(["redact", "--db", path]) == 0
    assert "No secrets found" in capsys.readouterr().out


def test_local_transcripts_are_redacted_before_display():
    assert _clip(f"export ANTHROPIC_API_KEY={ANTHROPIC}") == "export ANTHROPIC_API_KEY=[REDACTED:anthropic_key]"
    long = f"{ANTHROPIC} " + "x" * 5000
    clipped = _clip(long)
    assert ANTHROPIC not in clipped and clipped.endswith("chars]")


def test_redact_command_cleans_old_answers_and_progress(tmp_path, monkeypatch):
    path = str(tmp_path / "old.sqlite")
    monkeypatch.setenv("AKSHAUHINI_REDACT", "0")
    with TestClient(create_app(path)) as client:
        client.post("/api/apps/connect", json={"app_id": "app", "name": "App", "run_id": "r", "agents": [{"agent_id": "a"}]})
        url = "/api/runs/r/agents/a/questions"
        q = client.post(url, json={"question": "status?"}).json()
        token = client.post(url + "/claim").json()[0]["delivery_token"]
        client.post(f"{url}/{q['id']}/answer", json={"delivery_token": token, "answer": f"used {GITHUB}",
                                                     "progress": {"state": "working", "summary": f"key {OPENAI}"}})
    monkeypatch.delenv("AKSHAUHINI_REDACT")
    assert main(["redact", "--db", path]) == 0
    with TestClient(create_app(path)) as client:
        stored = json.dumps(client.get("/api/runs/r/agents/a/questions").json()) + json.dumps(client.get("/api/runs/r/events").json())
        history = client.get("/api/runs/r/agents/a/questions").json()[0]
    assert GITHUB not in stored and OPENAI not in stored
    assert history["findings"] == [] and history["progress"]["state"] == "working"


def test_sdk_redacts_a_key_cut_at_the_content_limit():
    from akshauhini.sdk import CONTENT_LIMIT, _clip as sdk_clip
    text = "x" * (CONTENT_LIMIT - 15) + " " + ANTHROPIC + " tail"
    clipped = sdk_clip(text)
    assert "sk-ant" not in clipped and "a1B2c3" not in clipped
