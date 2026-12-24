import logging
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi.testclient import TestClient

from online.ai_providers import resolve_provider_endpoint
from online.app import app, room_access_log_filter
from online import poker_ai_engine, routes


def test_builtin_origins_work_with_default_configuration(monkeypatch):
    monkeypatch.delenv('BYOK_ALLOWED_HOSTS', raising=False)
    for provider in ('openai', 'deepseek', 'openrouter', 'qwen', 'gemini'):
        endpoint, protocol = resolve_provider_endpoint(provider, 'model-name', None)
        assert endpoint.startswith('https://')
        assert protocol == ('gemini' if provider == 'gemini' else 'openai')


def test_connection_test_requires_approved_custom_origin(monkeypatch):
    monkeypatch.delenv('BYOK_ALLOWED_HOSTS', raising=False)
    call = AsyncMock()
    monkeypatch.setattr(routes, '_test_provider', call)
    with TestClient(app) as client:
        response = client.post('/api/ai/test-connection', json={
            'provider_name': 'custom',
            'model': 'model-name',
            'base_url': 'https://provider.example/v1',
            'api_key': 'test-key',
        })
    assert response.json()['error_code'] == 'ENDPOINT_NOT_ALLOWED'
    call.assert_not_awaited()


@pytest.mark.parametrize('path', ['/api/ai/test-connection', '/api/rooms'])
def test_validation_errors_return_field_details_without_request_values(path):
    payload = {'provider_name': 'openai', 'api_key': 'fixture-private-value'}
    if path == '/api/rooms':
        payload = {'mode': 'human_vs_ai', 'ai_config': payload}
    with TestClient(app) as client:
        response = client.post(path, json=payload)
    assert response.status_code == 422
    assert 'fixture-private-value' not in response.text
    assert any(error['loc'][-1] == 'model' for error in response.json()['detail'])


def test_room_access_logging_omits_websocket_query():
    record = logging.LogRecord("uvicorn.error", logging.INFO, "", 1,
                               'WebSocket %s [accepted]', ('/ws/rooms/test-room?token=test-token',), None)
    assert room_access_log_filter.filter(record)
    assert record.getMessage() == 'WebSocket /ws/rooms/test-room [accepted]'


@pytest.mark.asyncio
async def test_gemini_empty_response_uses_header_and_has_no_raw_output(monkeypatch, tmp_path, caplog):
    requests = []

    def response_for(request):
        requests.append(request)
        return httpx.Response(200, json={'candidates': [], 'fixture': 'private-response'})

    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(poker_ai_engine, 'provider_client',
                        lambda timeout: httpx.AsyncClient(transport=httpx.MockTransport(response_for)))
    endpoint, _ = resolve_provider_endpoint('gemini', 'model-name', None)

    with pytest.raises(ValueError, match='no readable text'):
        await poker_ai_engine._call_gemini(endpoint, 'test-key', 'prompt')

    assert requests[0].headers['x-goog-api-key'] == 'test-key'
    assert not requests[0].url.query
    assert not list(tmp_path.iterdir())
    assert 'private-response' not in caplog.text
