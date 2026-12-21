import asyncio
import uuid
import httpx
from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from online.ws_schemas import (
    CreateRoomRequest, CreateRoomResponse, JoinRoomRequest, JoinRoomResponse, 
    WSPlayerAction, TestConnectionRequest, TestConnectionResponse
)
from online.room_manager import room_manager
from online.connection_manager import connection_manager
from online.ai_providers import (
    PROVIDER_ALLOWLIST, provider_client, provider_headers, resolve_provider_endpoint,
)

router = APIRouter()


async def _test_provider(endpoint: str, protocol: str, api_key: str, model: str) -> tuple[bool, str, str | None]:
    if protocol == "gemini":
        payload = {
            "contents": [{"parts": [{"text": "Reply with OK only."}]}],
            "generationConfig": {"maxOutputTokens": 128},
        }
    else:
        payload = {
            "model": model,
            "messages": [{"role": "user", "content": "Reply with OK only."}],
            "max_tokens": 5,
        }

    try:
        async with provider_client(httpx.Timeout(15.0, connect=8.0)) as client:
            response = await asyncio.wait_for(
                client.post(endpoint, headers=provider_headers(protocol, api_key), json=payload),
                timeout=15.0,
            )
        if response.status_code == 200:
            return True, "Connection verified", None
        return False, f"Provider returned {response.status_code}", f"HTTP_{response.status_code}"
    except (asyncio.TimeoutError, httpx.TimeoutException):
        return False, "Connection timed out after 15 seconds", "TIMEOUT"
    except (httpx.RequestError, ValueError):
        return False, "Connection failed due to network error", "NETWORK_ERROR"


@router.post("/api/ai/test-connection", response_model=TestConnectionResponse)
async def test_ai_connection(req: TestConnectionRequest):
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
    except ValueError as e:
        return TestConnectionResponse(ok=False, message=str(e), error_code="CONFIG_ERROR")

    ok, message, error_code = await _test_provider(endpoint, protocol, req.api_key, req.model)

    return TestConnectionResponse(ok=ok, model=req.model if ok else None, message=message, error_code=error_code)


@router.post("/api/rooms", response_model=CreateRoomResponse)
async def create_room(req: CreateRoomRequest):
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
            resolve_provider_endpoint(provider_name, model, req.ai_config.base_url)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None

        ai_config_dict = req.ai_config.model_dump()
        ai_config_dict["provider_name"] = provider_name
        ai_config_dict["model"] = model
        ai_config_dict["api_key"] = api_key
    elif req.ai_config is not None:
        raise HTTPException(status_code=422, detail="AI configuration is only used in AI rooms.")

    room_id, session = room_manager.create_room(mode=req.mode, ai_config=ai_config_dict)
    player_id = str(uuid.uuid4())[:8]
    player_token = str(uuid.uuid4())
    session.add_player(player_id, req.display_name, player_token)

    if req.mode == "human_vs_ai":
        ai_name = provider_name.capitalize() + " AI"
        session.add_player("ai_seat", ai_name, "")

    return CreateRoomResponse(room_id=room_id, player_id=player_id, player_token=player_token)

@router.post("/api/rooms/{room_id}/join", response_model=JoinRoomResponse)
async def join_room(room_id: str, req: JoinRoomRequest):
    session = room_manager.get_room(room_id)
    if not session:
        raise HTTPException(status_code=404, detail="Room not found")
        
    if len(session.adapter.seats) >= 2:
        raise HTTPException(status_code=400, detail="Room is full")
        
    player_id = str(uuid.uuid4())[:8]
    player_token = str(uuid.uuid4())
    session.add_player(player_id, req.display_name, player_token)
    room_manager.touch_room(room_id)

    return JoinRoomResponse(player_id=player_id, player_token=player_token)

@router.websocket("/ws/rooms/{room_id}")
async def websocket_endpoint(websocket: WebSocket, room_id: str, token: str = ""):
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

    try:
        while True:
            if not connection_manager.is_current(room_id, player_id, connection=connection):
                break
            try:
                data = await websocket.receive_json()
            except WebSocketDisconnect:
                break
            except (ValueError, TypeError, KeyError, RuntimeError):
                if not await connection_manager.send_to(
                    connection,
                    {"type": "error", "error_code": "INVALID_MESSAGE", "message": "Invalid message format"},
                ):
                    break
                continue

            if not connection_manager.is_current(room_id, player_id, connection=connection):
                break
            if not isinstance(data, dict):
                if not await connection_manager.send_to(
                    connection,
                    {"type": "error", "error_code": "INVALID_MESSAGE", "message": "Invalid message format"},
                ):
                    break
                continue

            message_type = data.get("type")
            if message_type == "leave_room":
                session.set_presence(player_id, False, left=True)
                break
            if message_type == "start_next_hand":
                session.trigger_next_hand()
                continue
            if message_type == "retry_match_review":
                session.retry_match_review()
                continue

            # Expecting WSPlayerAction shape: {"action": "CALL", "amount": 10}
            try:
                action_req = WSPlayerAction(**data)
            except (TypeError, ValueError):
                if not await connection_manager.send_to(
                    connection,
                    {"type": "error", "error_code": "INVALID_MESSAGE", "message": "Invalid message format"},
                ):
                    break
                continue

            success = session.submit_action(player_id, action_req.action, action_req.amount)
            if not success:
                if not await connection_manager.send_to(
                    connection,
                    {"type": "error", "error_code": "ACTION_REJECTED", "message": "Action rejected"},
                ):
                    break

    except WebSocketDisconnect:
        pass
    finally:
        removed = connection_manager.disconnect(room_id, player_id, connection=connection)
        if removed and room_manager.get_room(room_id) is session and not getattr(session, "closed", False):
            session.set_presence(player_id, False)
            await connection_manager.broadcast_state(room_id)
