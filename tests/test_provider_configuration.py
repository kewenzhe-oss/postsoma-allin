import logging
import sys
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


@pytest.mark.parametrize('base_url', [
    'https://api.gptsapi.net/v1',
    'https://api.mistral.ai/v1',
])
def test_requested_byok_override_hosts_are_approved(monkeypatch, base_url):
    monkeypatch.delenv('BYOK_ALLOWED_HOSTS', raising=False)
    endpoint, protocol = resolve_provider_endpoint('custom', 'model-name', base_url)
    assert endpoint == f'{base_url}/chat/completions'
    assert protocol == 'openai'


def test_lifespan_refuses_multi_worker_memory_topology(monkeypatch):
    monkeypatch.setenv('WEB_CONCURRENCY', '2')
    with pytest.raises(RuntimeError, match='exactly one worker'):
        with TestClient(app):
            pass


@pytest.mark.parametrize('arguments', [
    ['uvicorn', 'online.app:app', '--workers', '2'],
    ['uvicorn', 'online.app:app', '--workers=2'],
])
def test_lifespan_refuses_uvicorn_cli_workers(monkeypatch, arguments):
    monkeypatch.delenv('WEB_CONCURRENCY', raising=False)
    monkeypatch.setattr(sys, 'argv', arguments)
    with pytest.raises(RuntimeError, match='exactly one worker'):
        with TestClient(app):
            pass


def test_lifespan_rejects_missing_uvicorn_worker_value(monkeypatch):
    monkeypatch.delenv('WEB_CONCURRENCY', raising=False)
    monkeypatch.setattr(sys, 'argv', ['uvicorn', 'online.app:app', '--workers'])
    with pytest.raises(RuntimeError, match='--workers must be an integer'):
        with TestClient(app):
            pass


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


def test_create_ai_room_validates_dns_before_retaining_key(monkeypatch):
    monkeypatch.setenv('BYOK_ALLOWED_HOSTS', 'provider.example')
    monkeypatch.setattr(
        routes,
        'validate_host_ip_safety',
        AsyncMock(side_effect=routes.ProviderConfigError(
            'ENDPOINT_NOT_ALLOWED', 'Endpoint resolves to a non-public address.'
        )),
    )
    before = len(routes.room_manager.rooms)
    fixture_key = 'fixture-' + 'key'
    with TestClient(app) as client:
        response = client.post('/api/rooms', json={
            'mode': 'human_vs_ai',
            'display_name': 'Hero',
            'ai_config': {
                'provider_name': 'custom',
                'model': 'model-name',
                'base_url': 'https://provider.example/v1',
                'api_key': fixture_key,
            },
        })
    assert response.status_code == 422
    assert len(routes.room_manager.rooms) == before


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


def test_reasoning_models_use_supported_completion_token_payload():
    payload = poker_ai_engine.build_openai_payload('o3-mini', 'prompt', 4000)
    assert payload['max_completion_tokens'] == 4000
    assert 'max_tokens' not in payload
    assert 'temperature' not in payload

    compatible = poker_ai_engine.build_openai_payload('deepseek-chat', 'prompt', 400)
    assert compatible['max_tokens'] == 400
    assert compatible['temperature'] == 0.8


def test_connection_test_budget_accounts_for_reasoning_models():
    reasoning = poker_ai_engine.build_connection_test_payload('gpt-6.2-sol')
    assert reasoning['max_completion_tokens'] == 1024
    assert 'max_tokens' not in reasoning
    assert 'temperature' not in reasoning

    standard = poker_ai_engine.build_connection_test_payload('gpt-4o-mini')
    assert standard['max_tokens'] == 64
    assert standard['temperature'] == 0.8


def test_provider_text_validation_rejects_http_200_error_envelopes():
    with pytest.raises(ValueError, match='assistant text'):
        poker_ai_engine.extract_provider_text('openai', {'error': {'message': 'bad key'}})
    with pytest.raises(ValueError, match='assistant text'):
        poker_ai_engine.extract_provider_text('gemini', {'candidates': []})


@pytest.mark.asyncio
async def test_connection_test_rejects_structured_error_with_http_200(monkeypatch):
    def response_for(_request):
        return httpx.Response(200, json={'error': {'message': 'provider error'}})

    monkeypatch.setattr(routes, 'validate_host_ip_safety', AsyncMock())
    monkeypatch.setattr(
        routes,
        'provider_client',
        lambda _timeout: httpx.AsyncClient(transport=httpx.MockTransport(response_for)),
    )

    ok, _message, code = await routes._test_provider(
        'https://api.openai.com/v1/chat/completions',
        'openai',
        'test-key',
        'gpt-4o-mini',
    )
    assert not ok
    assert code == 'INVALID_RESPONSE'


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
