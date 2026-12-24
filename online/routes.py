import asyncio
import json
import os
import secrets
import time
from collections import deque
import httpx
from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from online.ws_schemas import (
    CreateRoomRequest, CreateRoomResponse, JoinRoomRequest, JoinRoomResponse, 
    WSPlayerAction, TestConnectionRequest, TestConnectionResponse
)
from online.room_manager import room_manager, RoomCapacityError
from online.connection_manager import connection_manager
from online.ai_providers import (
    PROVIDER_ALLOWLIST, ProviderConfigError, outbound_semaphore, provider_client,
    provider_headers, resolve_provider_endpoint, validate_host_ip_safety,
)
from online.poker_ai_engine import build_connection_test_payload, extract_provider_text

router = APIRouter()

MAX_WS_MESSAGE_BYTES = 8192
WS_RATE_LIMIT = (30, 5.0)  # messages per seconds window


class SlidingWindowLimiter:
    """Small in-memory per-key limiter; state is process-local like the rooms."""

    def __init__(self):
        self._hits: dict[str, deque] = {}
        self._last_prune = 0.0

    def reset(self):
        self._hits.clear()
        self._last_prune = 0.0

    @staticmethod
    def _trim(hits: deque, now: float, window: float):
        while hits and now - hits[0] > window:
            hits.popleft()

    def _prune_empty_keys(self, now: float):
        if now - self._last_prune < 30.0:
            return
        self._last_prune = now
        for key, hits in list(self._hits.items()):
            self._trim(hits, now, 60.0)
            if not hits:
                self._hits.pop(key, None)

    def allow(self, key: str, limit: int, window: float) -> bool:
        now = time.monotonic()
        hits = self._hits.setdefault(key, deque())
        self._trim(hits, now, window)
        if len(hits) >= limit:
            if not hits:
                self._hits.pop(key, None)
            return False
        hits.append(now)
        self._prune_empty_keys(now)
        return True


http_limiter = SlidingWindowLimiter()
HTTP_LIMITS = {"create_room": 60, "join_room": 120, "test_connection": 30}


def _enforce_rate_limit(request: Request, bucket: str):
    if os.getenv("RATE_LIMIT_ENABLED", "1") == "0":
        return
    client = _client_identity(request)
    if not http_limiter.allow(f"{bucket}:{client}", HTTP_LIMITS[bucket], 60.0):
        raise HTTPException(status_code=429, detail="Too many requests. Please retry shortly.")


def _client_identity(request: Request) -> str:
    """Use proxy headers only when deployment explicitly marks the proxy trusted."""
    if os.getenv("TRUST_PROXY_HEADERS", "0") == "1":
        forwarded = request.headers.get("x-forwarded-for", "")
        candidate = forwarded.split(",", 1)[0].strip()
        if not candidate:
            candidate = request.headers.get("x-real-ip", "").strip()
        if 0 < len(candidate) <= 64:
            return candidate
    return request.client.host if request.client else "unknown"


async def _test_provider(endpoint: str, protocol: str, api_key: str, model: str) -> tuple[bool, str, str | None]:
    if protocol == "gemini":
        payload = {
            "contents": [{"parts": [{"text": "Reply with OK only."}]}],
            "generationConfig": {"maxOutputTokens": 128},
        }
    else:
        payload = build_connection_test_payload(model)

    async def request_provider():
        await validate_host_ip_safety(endpoint)
        async with outbound_semaphore():
            async with provider_client(httpx.Timeout(15.0, connect=8.0)) as client:
                return await client.post(endpoint, headers=provider_headers(protocol, api_key), json=payload)

    try:
        response = await asyncio.wait_for(request_provider(), timeout=15.0)
        if response.status_code == 200:
            try:
                data = response.json()
                extract_provider_text(protocol, data)
            except (ValueError, TypeError):
                return False, "Provider returned an invalid response envelope", "INVALID_RESPONSE"
            return True, "Connection verified", None
        return False, f"Provider returned {response.status_code}", f"HTTP_{response.status_code}"
    except (asyncio.TimeoutError, httpx.TimeoutException):
        return False, "Connection timed out after 15 seconds", "TIMEOUT"
    except ProviderConfigError as exc:
        return False, str(exc), exc.code
    except (httpx.RequestError, ValueError):
        return False, "Connection failed due to network error", "NETWORK_ERROR"


@router.post("/api/ai/test-connection", response_model=TestConnectionResponse)
async def test_ai_connection(req: TestConnectionRequest, request: Request):
    _enforce_rate_limit(request, "test_connection")
    provider_key = req.provider_name.strip().lower()
    if provider_key not in PROVIDER_ALLOWLIST:
        return TestConnectionResponse(
            ok=False,
            message="Unsupported AI provider.",
            error_code="UNSUPPORTED_PROVIDER"
        )

    # "custom" provider REQUIRES a base_url
    if provider_key == "custom" and not req.base_url:
        return TestConnectionResponse(
            ok=False,
            message="Custom provider requires a base_url.",
            error_code="MISSING_BASE_URL"
        )

    if not req.api_key.strip():
        return TestConnectionResponse(ok=False, message="An API key is required.", error_code="CONFIG_ERROR")

    try:
        endpoint, protocol = resolve_provider_endpoint(provider_key, req.model, req.base_url)
    except ProviderConfigError as e:
        return TestConnectionResponse(ok=False, message=str(e), error_code=e.code)
    except ValueError as e:
        return TestConnectionResponse(ok=False, message=str(e), error_code="CONFIG_ERROR")

    ok, message, error_code = await _test_provider(endpoint, protocol, req.api_key, req.model)

    return TestConnectionResponse(ok=ok, model=req.model if ok else None, message=message, error_code=error_code)


@router.post("/api/rooms", response_model=CreateRoomResponse)
async def create_room(req: CreateRoomRequest, request: Request):
    _enforce_rate_limit(request, "create_room")
    ai_config_dict = None
    if req.mode == "human_vs_ai":
        if req.ai_config is None:
            raise HTTPException(status_code=422, detail="AI configuration is required for human_vs_ai mode.")
        provider_name = req.ai_config.provider_name.strip().lower()
        model = req.ai_config.model.strip()
        api_key = req.ai_config.api_key.strip()
        if not model:
            raise HTTPException(status_code=422, detail="A model name is required.")
        if not api_key:
            raise HTTPException(status_code=422, detail="An API key is required.")
        try:
            endpoint, _ = resolve_provider_endpoint(provider_name, model, req.ai_config.base_url)
            await validate_host_ip_safety(endpoint)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None

        ai_config_dict = req.ai_config.model_dump()
        ai_config_dict["provider_name"] = provider_name
        ai_config_dict["model"] = model
        ai_config_dict["api_key"] = api_key
    elif req.ai_config is not None:
        raise HTTPException(status_code=422, detail="AI configuration is only used in AI rooms.")

    try:
        room_id, session = room_manager.create_room(mode=req.mode, ai_config=ai_config_dict)
    except RoomCapacityError:
        raise HTTPException(status_code=503, detail="The server is at room capacity. Please retry later.") from None
    player_id = secrets.token_hex(4)
    player_token = secrets.token_urlsafe(32)
    session.add_player(player_id, req.display_name, player_token)

    if req.mode == "human_vs_ai":
        ai_name = provider_name.capitalize() + " AI"
        session.add_player("ai_seat", ai_name, "")

    return CreateRoomResponse(room_id=room_id, player_id=player_id, player_token=player_token)

@router.post("/api/rooms/{room_id}/join", response_model=JoinRoomResponse)
async def join_room(room_id: str, req: JoinRoomRequest, request: Request):
    _enforce_rate_limit(request, "join_room")
    session = room_manager.get_room(room_id)
    if not session:
        raise HTTPException(status_code=404, detail="Room not found")
        
    if len(session.adapter.seats) >= 2:
        raise HTTPException(status_code=400, detail="Room is full")
        
    player_id = secrets.token_hex(4)
    player_token = secrets.token_urlsafe(32)
    session.add_player(player_id, req.display_name, player_token)
    room_manager.touch_room(room_id)

    return JoinRoomResponse(player_id=player_id, player_token=player_token)

@router.websocket("/ws/rooms/{room_id}")
async def websocket_endpoint(websocket: WebSocket, room_id: str, token: str = ""):
    from online.app import is_origin_allowed

    if not is_origin_allowed(websocket.headers.get("origin")):
        await websocket.accept()
        await websocket.close(code=4003, reason="Origin not allowed")
        return

    session = room_manager.get_room(room_id)
    if not session or getattr(session, "closed", False):
        await websocket.accept()
        await websocket.close(code=4004, reason="Room not found")
        return

    player_id = session.tokens.get(token)
    if not player_id or not str(player_id).strip():
        await websocket.accept()
        await websocket.close(code=4003, reason="Invalid token")
        return

    connection = await connection_manager.connect(websocket, room_id, player_id)
    if connection is None:
        return
    room_manager.touch_room(room_id)

    async def reject(error_code: str, message: str) -> bool:
        return await connection_manager.send_to(
            connection, {"type": "error", "error_code": error_code, "message": message}
        )

    recent_messages: deque = deque()
    limit, window = WS_RATE_LIMIT

    try:
        while True:
            if not connection_manager.is_current(room_id, player_id, connection=connection):
                break
            try:
                raw = await websocket.receive_text()
            except (WebSocketDisconnect, RuntimeError):
                # RuntimeError means Starlette already saw a disconnect; looping again would spin.
                break

            now = time.monotonic()
            while recent_messages and now - recent_messages[0] > window:
                recent_messages.popleft()
            if len(recent_messages) >= limit:
                if not await reject("RATE_LIMITED", "Too many messages"):
                    break
                continue
            recent_messages.append(now)

            if not connection_manager.is_current(room_id, player_id, connection=connection):
                break
            if len(raw.encode("utf-8")) > MAX_WS_MESSAGE_BYTES:
                if not await reject("INVALID_MESSAGE", "Invalid message format"):
                    break
                continue
            try:
                data = json.loads(raw)
            except (ValueError, RecursionError):
                data = None
            if not isinstance(data, dict):
                if not await reject("INVALID_MESSAGE", "Invalid message format"):
                    break
                continue

            message_type = data.get("type")
            if message_type == "ping":
                if not await connection_manager.send_to(connection, {"type": "pong"}):
                    break
                continue
            if message_type == "leave_room":
                session.set_presence(player_id, False, left=True)
                break
            if message_type == "start_next_hand":
                session.trigger_next_hand()
                continue
            if message_type == "retry_match_review":
                session.retry_match_review()
                continue
            if message_type == "retry_ai_turn":
                session.retry_ai_turn(player_id)
                continue

            # Expecting WSPlayerAction shape: {"action": "CALL", "amount": 10}
            try:
                action_req = WSPlayerAction(**data)
            except (TypeError, ValueError):
                if not await reject("INVALID_MESSAGE", "Invalid message format"):
                    break
                continue

            success = session.submit_action(player_id, action_req.action, action_req.amount)
            if not success:
                if not await reject("ACTION_REJECTED", "Action rejected"):
                    break

    except WebSocketDisconnect:
        pass
    finally:
        removed = connection_manager.disconnect(room_id, player_id, connection=connection)
        if removed and room_manager.get_room(room_id) is session and not getattr(session, "closed", False):
            session.set_presence(player_id, False)
            await connection_manager.broadcast_state(room_id)
