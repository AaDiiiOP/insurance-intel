"""v0.18.0 — hosted AI API adapter, proxy-aware client address, cookie mode.
No network: httpx.post is replaced by a fake."""
import httpx
import pytest
from starlette.requests import Request

import auth
import llm


class FakeResp:
    def __init__(self, status, data=None, headers=None, text=""):
        self.status_code, self._data, self.headers, self.text = status, data, headers or {}, text

    def json(self):
        return self._data


@pytest.fixture
def api_mode(monkeypatch):
    monkeypatch.setattr(llm, "USE_API", True)
    monkeypatch.setattr(llm, "AI_BASE_URL", "https://ai.example.test/v1")
    monkeypatch.setattr(llm, "AI_EMBED_BASE_URL", "https://ai.example.test/v1")
    monkeypatch.setattr(llm, "AI_API_KEY", "sk-synthetic-test-key")
    monkeypatch.setattr(llm, "AI_EMBED_API_KEY", "sk-synthetic-test-key")
    monkeypatch.setattr(llm, "OLLAMA_MODEL", "test-chat-model")
    monkeypatch.setattr(llm, "EMBED_MODEL", "test-embed-model")
    monkeypatch.setattr("time.sleep", lambda s: None)
    calls = []
    return calls


def test_generate_json_through_api(api_mode, monkeypatch):
    def fake_post(url, json=None, timeout=None, headers=None):
        api_mode.append((url, json, headers))
        return FakeResp(200, {"choices": [{"message": {"content": 'Sure:\n```json\n{"a": 1}\n```'}}]})
    monkeypatch.setattr(httpx, "post", fake_post)
    assert llm.generate_json("Return {\"a\": 1}") == {"a": 1}
    url, body, headers = api_mode[0]
    assert url == "https://ai.example.test/v1/chat/completions"
    assert body["model"] == "test-chat-model" and body["messages"][0]["role"] == "user"
    assert headers["Authorization"] == "Bearer sk-synthetic-test-key"
    assert llm.is_available() and llm.embedding_available()


def test_embeddings_batched_and_ordered(api_mode, monkeypatch):
    def fake_post(url, json=None, timeout=None, headers=None):
        api_mode.append(len(json["input"]))
        rows = [{"index": i, "embedding": [float(i), 1.0]} for i in range(len(json["input"]))]
        return FakeResp(200, {"data": list(reversed(rows))})
    monkeypatch.setattr(httpx, "post", fake_post)
    vecs = llm.embed([f"t{i}" for i in range(70)])
    assert len(vecs) == 70 and api_mode == [64, 6] and vecs[1] == [1.0, 1.0]


def test_rate_limit_is_retried_then_succeeds(api_mode, monkeypatch):
    seq = [FakeResp(429, headers={"retry-after": "1"}), FakeResp(503),
           FakeResp(200, {"choices": [{"message": {"content": "ok"}}]})]
    monkeypatch.setattr(httpx, "post", lambda *a, **k: seq.pop(0))
    assert llm.generate("hi") == "ok" and seq == []


def test_errors_are_clear_and_never_show_the_key(api_mode, monkeypatch):
    monkeypatch.setattr(httpx, "post", lambda *a, **k: FakeResp(401, text="invalid api key"))
    with pytest.raises(llm.LLMError) as e:
        llm.generate("hi")
    assert "401" in str(e.value) and "sk-synthetic-test-key" not in str(e.value)
    monkeypatch.setattr(llm, "AI_API_KEY", "")
    assert not llm.is_available()
    with pytest.raises(llm.LLMError, match="AI_API_KEY"):
        llm.generate("hi")


def test_ollama_mode_unchanged_by_default():
    # The test environment does not set AI_PROVIDER, so local Ollama stays the default.
    assert llm.AI_PROVIDER == "ollama" and llm.USE_API is False


def _req(headers, host="10.0.0.9"):
    scope = {"type": "http", "headers": [(k.encode(), v.encode()) for k, v in headers.items()],
             "client": (host, 1234), "method": "GET", "path": "/"}
    return Request(scope)


def test_client_ip_uses_proxy_header_only_when_configured(monkeypatch):
    r = _req({"x-forwarded-for": "203.0.113.7, 10.1.1.1"})
    monkeypatch.setattr(auth, "CLIENT_IP_HEADER", "")
    assert auth.client_ip(r) == "10.0.0.9"                 # default: direct address (header ignored)
    monkeypatch.setattr(auth, "CLIENT_IP_HEADER", "x-forwarded-for")
    assert auth.client_ip(r) == "203.0.113.7"              # behind the hosting proxy
    assert auth.client_ip(_req({})) == "10.0.0.9"          # header missing -> direct address


def test_cookie_samesite_default_is_lax():
    assert auth.COOKIE_SAMESITE == "lax"
