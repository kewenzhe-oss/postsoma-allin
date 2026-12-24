import asyncio
import ipaddress
import os
import socket
from urllib.parse import quote, urlsplit, urlunsplit

import httpx


class ProviderConfigError(ValueError):
    """ValueError carrying a machine-readable code for API consumers."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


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

# Approved BYOK override hosts. Unknown hosts still require an explicit
# deployment-level BYOK_ALLOWED_HOSTS entry.
DEFAULT_BYOK_ALLOWED_HOSTS = frozenset({
    "api.gptsapi.net",
    "api.mistral.ai",
})


def resolve_endpoint(provider_info: dict, model: str, base_url: str | None) -> tuple[str, str]:
    protocol = provider_info.get('protocol', 'openai')
    endpoint = base_url or provider_info.get('base_url')
    if not endpoint:
        raise ProviderConfigError('MISSING_BASE_URL', 'An endpoint is required for this provider.')

    try:
        parsed = urlsplit(endpoint)
        host = parsed.hostname
        port = parsed.port
    except ValueError:
        raise ProviderConfigError('INVALID_ENDPOINT', 'Invalid provider endpoint.') from None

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
        raise ProviderConfigError(
            'HTTPS_REQUIRED', 'Use an HTTPS endpoint without embedded credentials or fragments.'
        )

    if any(segment in ('..', '.') for segment in parsed.path.split('/')):
        raise ProviderConfigError('INVALID_ENDPOINT', 'Invalid provider endpoint.')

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
        raise ProviderConfigError('UNSUPPORTED_PROVIDER', 'Unsupported AI provider.')
    if not model.strip():
        raise ProviderConfigError('CONFIG_ERROR', 'A model name is required.')

    endpoint, protocol = resolve_endpoint(provider, model, base_url)
    if not base_url:
        return endpoint, protocol

    host = urlsplit(endpoint).hostname
    official = provider.get('base_url')
    if official and host == urlsplit(official).hostname:
        return endpoint, protocol

    # Overrides must be trusted deployments explicitly configured by the operator.
    approved_hosts = set(DEFAULT_BYOK_ALLOWED_HOSTS)
    approved_hosts.update(
        name.strip().lower()
        for name in os.getenv('BYOK_ALLOWED_HOSTS', '').split(',')
        if name.strip()
    )
    if host not in approved_hosts or '.' not in host or host.endswith(('.local', '.localhost')):
        raise ProviderConfigError('ENDPOINT_NOT_ALLOWED', 'This endpoint is not enabled for this provider.')
    try:
        ipaddress.ip_address(host)
    except ValueError:
        return endpoint, protocol
    raise ProviderConfigError('ENDPOINT_NOT_ALLOWED', 'Use an approved hostname for the provider endpoint.')


def is_public_ip(address: str) -> bool:
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    # is_global covers shared carrier-grade NAT, site-local, documentation,
    # benchmarking, multicast, reserved, and other non-routable ranges.
    return ip.is_global and not getattr(ip, 'is_site_local', False)


async def validate_host_ip_safety(endpoint: str) -> None:
    """Reject endpoints whose host resolves to a non-public address (DNS rebinding guard).

    Official provider hosts are skipped; only operator-approved overrides are resolved.
    """
    host = urlsplit(endpoint).hostname
    if not host:
        raise ProviderConfigError('INVALID_ENDPOINT', 'Invalid provider endpoint.')
    official_hosts = {
        urlsplit(info['base_url']).hostname
        for info in PROVIDER_ALLOWLIST.values() if info.get('base_url')
    }
    if host in official_hosts:
        return
    loop = asyncio.get_running_loop()
    try:
        infos = await loop.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    except OSError:
        raise ProviderConfigError('NETWORK_ERROR', 'Could not resolve provider host.') from None
    for info in infos:
        if not is_public_ip(info[4][0]):
            raise ProviderConfigError('ENDPOINT_NOT_ALLOWED', 'Endpoint resolves to a non-public address.')


def _positive_int_env(name: str, default: int) -> int:
    try:
        value = int(os.getenv(name, ''))
    except ValueError:
        return default
    return value if value > 0 else default


_outbound_semaphore: asyncio.Semaphore | None = None
_shared_client: httpx.AsyncClient | None = None


def outbound_semaphore() -> asyncio.Semaphore:
    global _outbound_semaphore
    if _outbound_semaphore is None:
        _outbound_semaphore = asyncio.Semaphore(_positive_int_env('MAX_CONCURRENT_AI_REQUESTS', 20))
    return _outbound_semaphore


class _SharedClientHandle:
    """Async context manager that reuses the pooled client and never closes it."""

    def __init__(self, client: httpx.AsyncClient, timeout: httpx.Timeout):
        self._client = client
        self._timeout = timeout

    async def __aenter__(self):
        return _TimeoutClient(self._client, self._timeout)

    async def __aexit__(self, *exc):
        return False


class _TimeoutClient:
    def __init__(self, client: httpx.AsyncClient, timeout: httpx.Timeout):
        self._client = client
        self._timeout = timeout

    async def post(self, url, **kwargs):
        kwargs.setdefault('timeout', self._timeout)
        return await self._client.post(url, **kwargs)


def init_provider_client() -> None:
    global _shared_client
    if _shared_client is None:
        _shared_client = httpx.AsyncClient(
            follow_redirects=False,
            trust_env=False,
            limits=httpx.Limits(max_connections=100, max_keepalive_connections=20),
        )


async def close_provider_client() -> None:
    global _shared_client, _outbound_semaphore
    client, _shared_client = _shared_client, None
    _outbound_semaphore = None
    if client is not None:
        await client.aclose()


def provider_client(timeout: httpx.Timeout):
    if _shared_client is not None:
        return _SharedClientHandle(_shared_client, timeout)
    return httpx.AsyncClient(timeout=timeout, follow_redirects=False, trust_env=False)


def provider_headers(protocol: str, api_key: str) -> dict[str, str]:
    if protocol == 'gemini':
        return {'x-goog-api-key': api_key}
    return {'Authorization': f'Bearer {api_key}'}
