import ipaddress
import os
from urllib.parse import quote, urlsplit, urlunsplit

import httpx


PROVIDER_ALLOWLIST = {
    "openai": {
        "base_url": "https://api.openai.com/v1/chat/completions",
        "protocol": "openai"
    },
    "deepseek": {
        "base_url": "https://api.deepseek.com/chat/completions",
        "protocol": "openai"
    },
    "openrouter": {
        "base_url": "https://openrouter.ai/api/v1/chat/completions",
        "protocol": "openai"
    },
    "qwen": {
        "base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
        "protocol": "openai"
    },
    "gemini": {
        # Gemini uses its own REST endpoint; model is filled in at runtime
        "base_url": "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        "protocol": "gemini"
    },
    # Generic "custom" provider: caller must supply a base_url
    "custom": {
        "base_url": None,
        "protocol": "openai"
    }
}


def resolve_endpoint(provider_info: dict, model: str, base_url: str | None) -> tuple[str, str]:
    protocol = provider_info.get('protocol', 'openai')
    endpoint = base_url or provider_info.get('base_url')
    if not endpoint:
        raise ValueError('An endpoint is required for this provider.')

    try:
        parsed = urlsplit(endpoint)
        host = parsed.hostname
        port = parsed.port
    except ValueError:
        raise ValueError('Invalid provider endpoint.') from None

    if (
        parsed.scheme != 'https'
        or not host
        or port not in (None, 443)
        or parsed.username is not None
        or parsed.netloc.lower() not in {host, f'{host}:443'}
        or parsed.fragment
        or '\\' in endpoint
        or any(ord(char) <= 32 or ord(char) == 127 for char in endpoint)
    ):
        raise ValueError('Use an HTTPS endpoint without embedded credentials or fragments.')

    path = parsed.path.rstrip('/')
    if protocol == 'openai' and not path.endswith('/chat/completions'):
        path += '/chat/completions' if path.endswith('/v1') else '/v1/chat/completions'
    elif protocol == 'gemini' and not path.endswith(':generateContent'):
        version = '' if path.endswith(('/v1beta', '/v1')) else '/v1beta'
        path += f'{version}/models/{{model}}:generateContent'
    path = path.replace('{model}', quote(model, safe=''))
    return urlunsplit(('https', host, path, parsed.query, '')), protocol


def resolve_provider_endpoint(provider_name: str, model: str, base_url: str | None) -> tuple[str, str]:
    provider = PROVIDER_ALLOWLIST.get(provider_name)
    if provider is None:
        raise ValueError('Unsupported AI provider.')
    if not model.strip():
        raise ValueError('A model name is required.')

    endpoint, protocol = resolve_endpoint(provider, model, base_url)
    if not base_url:
        return endpoint, protocol

    host = urlsplit(endpoint).hostname
    official = provider.get('base_url')
    if official and host == urlsplit(official).hostname:
        return endpoint, protocol

    # Overrides must be trusted deployments explicitly configured by the operator.
    approved_hosts = {name.strip().lower() for name in os.getenv('BYOK_ALLOWED_HOSTS', '').split(',')}
    if host not in approved_hosts or '.' not in host or host.endswith(('.local', '.localhost')):
        raise ValueError('This endpoint is not enabled for this provider.')
    try:
        ipaddress.ip_address(host)
    except ValueError:
        return endpoint, protocol
    raise ValueError('Use an approved hostname for the provider endpoint.')


def provider_client(timeout: httpx.Timeout) -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=timeout, follow_redirects=False, trust_env=False)


def provider_headers(protocol: str, api_key: str) -> dict[str, str]:
    if protocol == 'gemini':
        return {'x-goog-api-key': api_key}
    return {'Authorization': f'Bearer {api_key}'}
