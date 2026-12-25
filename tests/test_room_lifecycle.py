import asyncio
import time

import pytest
from fastapi.testclient import TestClient

from online import connection_manager as connection_manager_module
from online import room_manager as room_manager_module
from online.app import app
from online.connection_manager import ConnectionManager
from online.game_session import GameSession
from online.room_manager import RoomManager, room_manager
from online.schemas import EngineEvent


class FakeWebSocket:
    def __init__(self):
        self.accepted = False
        self.sent = []
        self.close_calls = []

    async def accept(self):
        self.accepted = True

    async def send_json(self, payload):
        await asyncio.sleep(0)
        self.sent.append(payload)

    async def close(self, code=1000, reason=None):
        self.close_calls.append((code, reason))


def test_expired_room_reports_terminal_close_to_browser():
    with TestClient(app) as client:
        with client.websocket_connect('/ws/rooms/expired-fixture?token=fixture') as socket:
            assert socket.receive()['code'] == 4004


class FailingWebSocket(FakeWebSocket):
    def __init__(self):
        super().__init__()
        self.fail_enabled = False

    async def send_json(self, payload):
        if self.fail_enabled:
            raise RuntimeError("simulated send failure")
        await super().send_json(payload)


async def _wait_until(predicate, timeout=1.0):
    deadline = asyncio.get_running_loop().time() + timeout
    while not predicate():
        if asyncio.get_running_loop().time() >= deadline:
            raise AssertionError("Timed out waiting for condition")
        await asyncio.sleep(0.01)


def _install_isolated_manager(monkeypatch, manager):
    connection_manager = ConnectionManager()
    monkeypatch.setattr(connection_manager_module, "room_manager", manager)
    monkeypatch.setattr(connection_manager_module, "connection_manager", connection_manager)
    monkeypatch.setattr(room_manager_module, "room_manager", manager)
    return connection_manager


@pytest.mark.asyncio
async def test_reconnect_handoff_orders_replay_snapshot_live_and_isolates_old_socket(monkeypatch):
    manager = RoomManager(
        room_ttl_seconds=60,
        connection_grace_seconds=60,
        game_over_retention_seconds=60,
    )
    connection_manager = _install_isolated_manager(monkeypatch, manager)
    room_id, session = manager.create_room("hvsh")
    session.add_player("p1", "One", "token-1")
    session.add_player("p2", "Two", "token-2")

    ws1 = FakeWebSocket()
    await connection_manager.connect(ws1, room_id, "p1")
    await _wait_until(lambda: any(message["type"] == "state_sync" for message in ws1.sent))
    assert session.adapter.event_log() == []

    ws2 = FakeWebSocket()
    await connection_manager.connect(ws2, room_id, "p2")
    await _wait_until(lambda: any(message["type"] == "state_sync" for message in ws2.sent))
    await asyncio.sleep(0.02)

    replay_messages = [message for message in ws2.sent if message["type"] == "engine_event"]
    snapshot_index = next(i for i, message in enumerate(ws2.sent) if message["type"] == "state_sync")
    assert all(message["type"] == "engine_event" for message in ws2.sent[:snapshot_index])
    replay_seqs = [message["event"]["seq"] for message in replay_messages]
    assert replay_seqs == sorted(replay_seqs)
    assert len(replay_seqs) == len(set(replay_seqs))
    assert not any(
        message["type"] == "engine_event"
        and message["event"]["type"] == "private_hole_cards"
        and message["event"]["payload"].get("player_id") != "p2"
        for message in ws2.sent
    )

    old_count = len(ws1.sent)
    ws1_new = FakeWebSocket()
    await connection_manager.connect(ws1_new, room_id, "p1")
    await _wait_until(lambda: any(message["type"] == "state_sync" for message in ws1_new.sent))
    assert ws1.close_calls and ws1.close_calls[-1][0] == 4001
    await asyncio.sleep(0.02)

    new_snapshot_index = next(i for i, message in enumerate(ws1_new.sent) if message["type"] == "state_sync")
    assert all(message["type"] == "engine_event" for message in ws1_new.sent[:new_snapshot_index])
    replay_last_seq = max(
        (message["event"]["seq"] for message in ws1_new.sent[:new_snapshot_index]),
        default=0,
    )

    actor = session.adapter.current_turn_player_id()
    action = next(
        available
        for available in session.adapter.get_available_actions(actor)
        if available.action in ("CALL", "CHECK")
    )
    assert session.submit_action(actor, action.action, action.amount)
    await _wait_until(
        lambda: any(
            message["type"] == "engine_event"
            and message["event"]["type"] == "player_action_applied"
            and message["event"]["seq"] > replay_last_seq
            for message in ws1_new.sent
        )
    )
    assert len(ws1.sent) == old_count

    empty_target_seq = session.adapter._next_seq()
    empty_private_event = EngineEvent(
        seq=empty_target_seq,
        type="private_hole_cards",
        payload={"player_id": "", "cards": ["♠A", "♥K"]},
    )
    connection_manager._broadcast_event(room_id, empty_private_event)
    await asyncio.sleep(0.02)
    assert not any(
        message["type"] == "engine_event"
        and message["event"]["type"] == "private_hole_cards"
        and message["event"]["payload"].get("player_id") == ""
        for websocket in (ws1_new, ws2)
        for message in websocket.sent
    )

    await connection_manager.close_all()
    await manager.shutdown()


@pytest.mark.asyncio
async def test_presence_sync_and_4001_isolation_across_two_fake_sockets(monkeypatch):
    manager = RoomManager(
        room_ttl_seconds=60,
        connection_grace_seconds=60,
        game_over_retention_seconds=60,
    )
    connection_manager = _install_isolated_manager(monkeypatch, manager)
    room_id, session = manager.create_room("hvsh")
    session.add_player("p1", "One", "token-1")
    session.add_player("p2", "Two", "token-2")

    ws2 = FakeWebSocket()
    await connection_manager.connect(ws2, room_id, "p2")
    await _wait_until(lambda: any(message["type"] == "state_sync" for message in ws2.sent))

    ws1 = FailingWebSocket()
    await connection_manager.connect(ws1, room_id, "p1")
    await _wait_until(lambda: any(message["type"] == "state_sync" for message in ws1.sent))

    ws1.fail_enabled = True
    await connection_manager.broadcast_state(room_id)
    await _wait_until(
        lambda: any(
            message["type"] == "state_sync"
            and message["payload"]["absent_players"].get("p1") == "disconnected"
            for message in ws2.sent
        )
    )
    assert ws1.close_calls and ws1.close_calls[-1][0] == 1011
    assert session.players_connected["p1"] is False
    assert session.absent_players["p1"] == "disconnected"

    ws1_reconnected = FakeWebSocket()
    await connection_manager.connect(ws1_reconnected, room_id, "p1")
    await _wait_until(lambda: any(message["type"] == "state_sync" for message in ws1_reconnected.sent))
    await _wait_until(
        lambda: any(
            message["type"] == "state_sync"
            and message["payload"]["absent_players"] == {}
            for message in ws2.sent[-5:]
        )
    )
    assert session.players_connected["p1"] is True
    assert session.absent_players == {}

    ws1_replacement = FakeWebSocket()
    replacement_connection = await connection_manager.connect(ws1_replacement, room_id, "p1")
    await _wait_until(lambda: any(message["type"] == "state_sync" for message in ws1_replacement.sent))
    assert ws1_reconnected.close_calls and ws1_reconnected.close_calls[-1][0] == 4001
    assert connection_manager.is_current(room_id, "p1", connection=replacement_connection)
    assert connection_manager.disconnect(room_id, "p1", websocket=ws1_reconnected) is False
    assert session.players_connected["p1"] is True
    assert session.absent_players == {}

    ws2_connection = connection_manager._connections[room_id]["p2"]
    assert connection_manager.disconnect(room_id, "p2", connection=ws2_connection)
    session.set_presence("p2", False)
    await connection_manager.broadcast_state(room_id)
    await _wait_until(
        lambda: any(
            message["type"] == "state_sync"
            and message["payload"]["absent_players"].get("p2") == "disconnected"
            for message in ws1_replacement.sent
        )
    )

    ws2_reconnected = FakeWebSocket()
    await connection_manager.connect(ws2_reconnected, room_id, "p2")
    await _wait_until(lambda: any(message["type"] == "state_sync" for message in ws2_reconnected.sent))
    await _wait_until(
        lambda: any(
            message["type"] == "state_sync"
            and message["payload"]["absent_players"] == {}
            for message in ws1_replacement.sent[-5:]
        )
    )

    actor = session.adapter.current_turn_player_id()
    action = next(
        available
        for available in session.adapter.get_available_actions(actor)
        if available.action in ("CALL", "CHECK")
    )
    assert session.submit_action(actor, action.action, action.amount)
    await _wait_until(
        lambda: any(
            message["type"] == "engine_event"
            and message["event"]["type"] == "player_action_applied"
            for message in ws1_replacement.sent
        )
    )

    await connection_manager.close_all()
    await manager.shutdown()


@pytest.mark.asyncio
async def test_short_disconnect_pauses_and_resumes_remaining_turn_time():
    session = GameSession(
        "pause-room",
        "hvsh",
        connection_grace_seconds=1.0,
        wait_for_connections=True,
    )
    session.turn_timeout_seconds = 0.5
    session.add_player("p1", "One")
    session.add_player("p2", "Two")
    session.set_presence("p1", True)
    session.set_presence("p2", True)

    current_turn = session.adapter.current_turn_player_id()
    assert current_turn == "p1"
    assert session.turn_timer_task is not None

    await asyncio.sleep(0.05)
    session.set_presence(current_turn, False)
    remaining = session._turn_remaining_seconds
    assert 0 < remaining < session.turn_timeout_seconds
    assert session._paused_turn_player_id == current_turn

    await asyncio.sleep(0.08)
    assert session.adapter.current_turn_player_id() == current_turn

    session.set_presence(current_turn, True)
    assert session.turn_timer_task is not None
    assert not session.turn_timer_task.done()
    assert session._turn_remaining_seconds == pytest.approx(remaining, abs=0.02)
    session.cleanup(reason="test_cleanup")


@pytest.mark.asyncio
async def test_connection_grace_expires_and_clears_credentials():
    session = GameSession(
        "grace-room",
        "human_vs_ai",
        {"provider_name": "openai", "model": "model-name", "api_key": "secret"},
        connection_grace_seconds=0.05,
        wait_for_connections=True,
    )
    session.add_player("hero", "Hero", "hero-token")
    session.add_player("ai_seat", "AI")
    session.set_presence("hero", True)
    session.set_presence("hero", False)

    await asyncio.sleep(0.1)
    assert session.closed
    assert session.closed_reason == "connection_timeout"
    assert session.tokens == {}
    assert session.ai_config is None
    assert session.turn_timer_task is None


@pytest.mark.asyncio
async def test_room_ttl_and_game_over_retention_cleanup(monkeypatch):
    manager = RoomManager(
        room_ttl_seconds=0.06,
        connection_grace_seconds=1.0,
        game_over_retention_seconds=0.12,
    )
    connection_manager = _install_isolated_manager(monkeypatch, manager)

    room_id, session = manager.create_room("hvsh")
    session.add_player("p1", "One", "token-1")
    session.add_player("p2", "Two", "token-2")
    session.ai_config = {"api_key": "secret"}
    pending_task = asyncio.create_task(asyncio.sleep(10))
    session.turn_timer_task = pending_task

    await asyncio.sleep(0.1)
    assert room_id not in manager.rooms
    assert session.closed
    assert session.tokens == {}
    assert session.ai_config is None
    await asyncio.sleep(0)
    assert pending_task.done()

    retained_room_id, retained_session = manager.create_room("hvsh")
    retained_session.add_player("p1", "One")
    retained_session.add_player("p2", "Two")
    retained_session._end_game()

    await asyncio.sleep(0.08)
    assert retained_room_id in manager.rooms
    await asyncio.sleep(0.08)
    assert retained_room_id not in manager.rooms
    assert retained_session.closed
    assert retained_session.closed_reason == "game_over_retention_expired"

    await connection_manager.close_all()
    await manager.shutdown()


@pytest.mark.asyncio
async def test_explicit_leave_ends_room(monkeypatch):
    manager = RoomManager(
        room_ttl_seconds=60,
        connection_grace_seconds=60,
        game_over_retention_seconds=60,
    )
    connection_manager = _install_isolated_manager(monkeypatch, manager)
    room_id, session = manager.create_room("hvsh")
    session.add_player("p1", "One", "token-1")
    session.add_player("p2", "Two", "token-2")

    session.set_presence("p1", False, left=True)
    assert room_id not in manager.rooms
    assert session.closed
    assert session.closed_reason == "player_left"
    assert session.tokens == {}
    await connection_manager.close_all()


def test_websocket_invalid_formats_keep_connection_alive_and_explicit_leave_ends_room():
    with TestClient(app) as client:
        first = client.post("/api/rooms", json={"mode": "hvsh", "display_name": "One"}).json()
        room_id = first["room_id"]
        second = client.post(f"/api/rooms/{room_id}/join", json={"display_name": "Two"}).json()
        session = room_manager.get_room(room_id)
        assert session.adapter.event_log() == []

        try:
            with client.websocket_connect(f"/ws/rooms/{room_id}?token={first['player_token']}") as ws1:
                assert session.adapter.event_log() == []
                with client.websocket_connect(f"/ws/rooms/{room_id}?token={second['player_token']}") as ws2:
                    def receive_until(ws, predicate):
                        for _ in range(100):
                            message = ws.receive_json()
                            if predicate(message):
                                return message
                        raise AssertionError("Expected websocket message was not delivered")

                    receive_until(ws1, lambda message: message["type"] == "state_sync")
                    receive_until(ws2, lambda message: message["type"] == "state_sync")
                    assert any(event.type == "hand_started" for event in session.adapter.event_log())

                    ws1.send_text("{not-json")
                    assert receive_until(ws1, lambda message: message["type"] == "error")["message"] == "Invalid message format"
                    ws1.send_json({"action": 123})
                    assert receive_until(ws1, lambda message: message["type"] == "error")["message"] == "Invalid message format"

                    ws1.send_json({"action": "CALL"})
                    receive_until(
                        ws1,
                        lambda message: message["type"] == "engine_event"
                        and message["event"]["type"] == "player_action_applied",
                    )

                disconnected_sync = receive_until(
                    ws1,
                    lambda message: message["type"] == "state_sync"
                    and message["payload"]["absent_players"].get(second["player_id"]) == "disconnected",
                )
                assert disconnected_sync["payload"]["available_actions"] == []

                ws1.send_json({"type": "leave_room"})
                deadline = time.time() + 1.0
                while room_manager.get_room(room_id) is not None and time.time() < deadline:
                    time.sleep(0.01)
                assert room_manager.get_room(room_id) is None
        finally:
            room_manager.delete_room(room_id)


def test_create_room_validates_ai_configuration_statically():
    with TestClient(app) as client:
        missing_config = client.post(
            "/api/rooms",
            json={"mode": "human_vs_ai", "display_name": "One"},
        )
        assert missing_config.status_code == 422

        missing_model = client.post(
            "/api/rooms",
            json={
                "mode": "human_vs_ai",
                "display_name": "One",
                "ai_config": {"provider_name": "openai", "model": " ", "api_key": "secret"},
            },
        )
        assert missing_model.status_code == 422
        assert missing_model.json()["detail"] == "A model name is required."

        missing_key = client.post(
            "/api/rooms",
            json={
                "mode": "human_vs_ai",
                "display_name": "One",
                "ai_config": {"provider_name": "openai", "model": "model-name", "api_key": " "},
            },
        )
        assert missing_key.status_code == 422
        assert missing_key.json()["detail"] == "An API key is required."

        unapproved_custom = client.post(
            "/api/rooms",
            json={
                "mode": "human_vs_ai",
                "display_name": "One",
                "ai_config": {
                    "provider_name": "custom",
                    "model": "model-name",
                    "api_key": "secret",
                    "base_url": "https://provider.example/v1",
                },
            },
        )
        assert unapproved_custom.status_code == 422
        assert "secret" not in unapproved_custom.text

        valid = client.post(
            "/api/rooms",
            json={
                "mode": "human_vs_ai",
                "display_name": "One",
                "ai_config": {
                    "provider_name": "openai",
                    "model": "model-name",
                    "api_key": "secret",
                },
            },
        )
        assert valid.status_code == 200
        room_manager.delete_room(valid.json()["room_id"])
