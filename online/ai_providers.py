import asyncio
import ipaddress
import json
import os
import socket
from urllib.parse import quote, urlsplit, urlunsplit

import httpcore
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


_FAKE_IP_PROXY_NETWORK = ipaddress.ip_network('198.18.0.0/15')


def is_public_ip(address: str) -> bool:
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    # is_global covers shared carrier-grade NAT, site-local, documentation,
    # benchmarking, multicast, reserved, and other non-routable ranges.
    return ip.is_global and not getattr(ip, 'is_site_local', False)


def _is_allowed_resolved_ip(address: str) -> bool:
    if is_public_ip(address):
        return True
    if os.getenv('BYOK_ALLOW_FAKE_IP_PROXY', '0') == '1':
        try:
            ip = ipaddress.ip_address(address)
        except ValueError:
            return False
        return ip.version == 4 and ip in _FAKE_IP_PROXY_NETWORK
    return False


def _official_provider_hosts() -> frozenset[str]:
    return frozenset(
        urlsplit(info['base_url']).hostname
        for info in PROVIDER_ALLOWLIST.values()
        if info.get('base_url') and urlsplit(info['base_url']).hostname
    )


async def validate_host_ip_safety(endpoint: str) -> None:
    """Reject endpoints whose host resolves to a non-public address (DNS rebinding guard).

    Official provider hosts are skipped; only operator-approved overrides are resolved.
    """
    host = urlsplit(endpoint).hostname
    if not host:
        raise ProviderConfigError('INVALID_ENDPOINT', 'Invalid provider endpoint.')
    if host in _official_provider_hosts():
        return
    loop = asyncio.get_running_loop()
    try:
        infos = await loop.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    except OSError:
        raise ProviderConfigError('NETWORK_ERROR', 'Could not resolve provider host.') from None
    if not infos:
        raise ProviderConfigError('NETWORK_ERROR', 'Could not resolve provider host.')
    for info in infos:
        if not _is_allowed_resolved_ip(info[4][0]):
            raise ProviderConfigError('ENDPOINT_NOT_ALLOWED', 'Endpoint resolves to a non-public address.')


class SafePublicNetworkBackend(httpcore.AsyncNetworkBackend):
    """Pin resolved public IPs at connect time to prevent DNS-rebinding TOCTOU.

    httpcore passes the original hostname separately to start_tls(server_hostname=...),
    so TLS SNI and certificate hostname verification remain intact.
    """

    def __init__(self, inner: httpcore.AsyncNetworkBackend | None = None):
        self._inner = inner or httpcore.AnyIOBackend()

    async def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: float | None = None,
        local_address: str | None = None,
        socket_options=None,
    ):
        normalized = (host or '').strip().lower()
        if normalized in _official_provider_hosts():
            return await self._inner.connect_tcp(
                host, port, timeout=timeout, local_address=local_address, socket_options=socket_options
            )
        loop = asyncio.get_running_loop()
        try:
            infos = await loop.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        except OSError:
            raise ProviderConfigError('NETWORK_ERROR', 'Could not resolve provider host.') from None
        if not infos:
            raise ProviderConfigError('NETWORK_ERROR', 'Could not resolve provider host.')
        verified_ips: list[str] = []
        for info in infos:
            addr = info[4][0]
            if not _is_allowed_resolved_ip(addr):
                raise ProviderConfigError('ENDPOINT_NOT_ALLOWED', 'Endpoint resolves to a non-public address.')
            if addr not in verified_ips:
                verified_ips.append(addr)
        last_error: Exception | None = None
        for ip in verified_ips:
            try:
                return await self._inner.connect_tcp(
                    ip, port, timeout=timeout, local_address=local_address, socket_options=socket_options
                )
            except OSError as exc:
                last_error = exc
        if last_error is not None:
            raise last_error
        raise ProviderConfigError('NETWORK_ERROR', 'Could not resolve provider host.')

    async def connect_unix_socket(self, path: str, timeout: float | None = None, socket_options=None):
        raise ProviderConfigError('ENDPOINT_NOT_ALLOWED', 'Unix sockets are not allowed for provider requests.')

    async def sleep(self, seconds: float) -> None:
        await self._inner.sleep(seconds)


def _positive_int_env(name: str, default: int) -> int:
    try:
        value = int(os.getenv(name, ''))
    except ValueError:
        return default
    return value if value > 0 else default


_outbound_semaphores: dict[str, asyncio.Semaphore] = {}
_shared_client: httpx.AsyncClient | None = None


def _lane_limit(lane: str) -> int:
    total = _positive_int_env('MAX_CONCURRENT_AI_REQUESTS', 20)
    live = max(1, int(total * 0.7))
    review = max(1, int(total * 0.2))
    test = max(2, total - live - review)
    return {'live': live, 'review': review, 'test': test}.get(lane, live)


def outbound_semaphore(lane: str = 'live') -> asyncio.Semaphore:
    key = lane if lane in ('live', 'review', 'test') else 'live'
    sem = _outbound_semaphores.get(key)
    if sem is None:
        sem = asyncio.Semaphore(_lane_limit(key))
        _outbound_semaphores[key] = sem
    return sem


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

    def stream(self, method, url, **kwargs):
        kwargs.setdefault('timeout', self._timeout)
        return self._client.stream(method, url, **kwargs)


def _build_safe_transport(limits: httpx.Limits) -> httpx.AsyncHTTPTransport:
    transport = httpx.AsyncHTTPTransport(limits=limits)
    pool = getattr(transport, '_pool', None)
    if pool is not None and hasattr(pool, '_network_backend'):
        pool._network_backend = SafePublicNetworkBackend(pool._network_backend)
    return transport


async def post_json_bounded(
    client,
    url: str,
    *,
    headers: dict[str, str],
    json_payload: dict,
    max_bytes: int = 262_144,
) -> tuple[int, dict]:
    """POST JSON and decode the response body while enforcing a hard decoded byte cap."""
    stream_fn = getattr(client, 'stream', None)
    if callable(stream_fn):
        async with stream_fn('POST', url, headers=headers, json=json_payload) as response:
            status_code = response.status_code
            chunks: list[bytes] = []
            total = 0
            async for chunk in response.aiter_bytes():
                total += len(chunk)
                if total > max_bytes:
                    raise ProviderConfigError('RESPONSE_TOO_LARGE', 'Provider response exceeded size limit.')
                chunks.append(chunk)
            raw = b''.join(chunks)
            if status_code >= 400:
                return status_code, {}
            return status_code, json.loads(raw)

    response = await client.post(url, headers=headers, json=json_payload)
    content = getattr(response, 'content', None)
    if isinstance(content, (bytes, bytearray)) and len(content) > max_bytes:
        raise ProviderConfigError('RESPONSE_TOO_LARGE', 'Provider response exceeded size limit.')
    status_code = getattr(response, 'status_code', 200)
    if status_code >= 400:
        return status_code, {}
    return status_code, response.json()


def init_provider_client() -> None:
    global _shared_client
    if _shared_client is None:
        limits = httpx.Limits(max_connections=100, max_keepalive_connections=20)
        _shared_client = httpx.AsyncClient(
            follow_redirects=False,
            trust_env=False,
            limits=limits,
            transport=_build_safe_transport(limits),
        )


async def close_provider_client() -> None:
    global _shared_client
    client, _shared_client = _shared_client, None
    _outbound_semaphores.clear()
    if client is not None:
        await client.aclose()


def provider_client(timeout: httpx.Timeout):
    if _shared_client is not None:
        return _SharedClientHandle(_shared_client, timeout)
    limits = httpx.Limits(max_connections=10, max_keepalive_connections=5)
    return httpx.AsyncClient(
        timeout=timeout,
        follow_redirects=False,
        trust_env=False,
        limits=limits,
        transport=_build_safe_transport(limits),
    )


def provider_headers(protocol: str, api_key: str) -> dict[str, str]:
    if protocol == 'gemini':
        return {'x-goog-api-key': api_key}
    return {'Authorization': f'Bearer {api_key}'}
