import asyncio
import logging
from dataclasses import asdict, dataclass
from typing import Any, Dict, Optional

from fastapi import WebSocket

from online.room_manager import room_manager
from online.schemas import EngineEvent


logger = logging.getLogger(__name__)
# Live (non-replay) messages beyond this backlog mean the client cannot keep up.
MAX_OUTBOX_BACKLOG = 1000
MAX_REPLAY_EVENTS = 400
_STATE_SYNC_EVENT_TYPES = {
    "hand_started",
    "player_action_applied",
    "hand_finished",
    "community_cards_dealt",
    "game_over",
}


@dataclass
class ConnectionState:
    room_id: str
    player_id: str
    websocket: WebSocket
    generation: int
    outbox: asyncio.Queue
    sender_task: Optional[asyncio.Task] = None
    last_event_seq: int = 0
    ready: bool = False
    closed: bool = False


class ConnectionManager:
    def __init__(self):
        self._connections: Dict[str, Dict[str, ConnectionState]] = {}
        self._generation = 0

    @property
    def active_connections(self) -> Dict[str, Dict[str, WebSocket]]:
        return {
            room_id: {
                player_id: connection.websocket
                for player_id, connection in connections.items()
                if not connection.closed
            }
            for room_id, connections in self._connections.items()
        }

    @staticmethod
    def _valid_player_id(player_id: Any) -> bool:
        return isinstance(player_id, str) and bool(player_id.strip())

    async def connect(self, websocket: WebSocket, room_id: str, player_id: str) -> Optional[ConnectionState]:
        await websocket.accept()
        if not self._valid_player_id(player_id):
            await self._safe_close(websocket, code=4003, reason="Invalid player")
            return None

        session = room_manager.get_room(room_id)
        if not session or getattr(session, "closed", False):
            await self._safe_close(websocket, code=4004, reason="Room not found")
            return None

        room_connections = self._connections.setdefault(room_id, {})
        old_connection = room_connections.get(player_id)

        self._generation += 1
        connection = ConnectionState(
            room_id=room_id,
            player_id=player_id,
            websocket=websocket,
            generation=self._generation,
            outbox=asyncio.Queue(),
        )
        room_connections[player_id] = connection

        if not session.on_event_generated:
            session.on_event_generated = lambda event, rid=room_id: self._broadcast_event(rid, event)

        try:
            # Register the socket before presence changes. While not ready, live
            # broadcasts skip it so replay and snapshot stay ahead of new events.
            session.set_presence(player_id, True)
            self._enqueue_replay(connection, session)
            snapshot = self._build_state_sync(session, player_id)
            if snapshot is None:
                raise ValueError("Unable to build state sync for player")
        except Exception:
            logger.exception("Failed to prepare connection handoff for room %s player %s", room_id, player_id)
            self._remove_connection(connection)
            if old_connection is not None and not old_connection.closed:
                room_connections[player_id] = old_connection
                self._connections[room_id] = room_connections
            elif not session.closed:
                session.set_presence(player_id, False)
            await self._safe_close(websocket, code=1011, reason="Connection setup failed")
            return None

        connection.outbox.put_nowait(snapshot)
        connection.ready = True
        connection.sender_task = asyncio.create_task(self._sender_loop(connection))

        # Presence changed; tell the other sockets without duplicating this
        # socket's fresh handoff snapshot.
        self._enqueue_state_sync(room_id, exclude_player_id=player_id)

        if old_connection is not None and old_connection is not connection:
            await self._retire_connection(
                old_connection,
                code=4001,
                reason="Replaced by newer connection",
            )

        return connection

    def disconnect(
        self,
        room_id: str,
        player_id: str,
        websocket: Optional[WebSocket] = None,
        connection: Optional[ConnectionState] = None,
    ) -> bool:
        current = self._connections.get(room_id, {}).get(player_id)
        if current is None:
            return False
        if connection is not None and current is not connection:
            return False
        if websocket is not None and current.websocket is not websocket:
            return False

        self._remove_connection(current)
        if current.sender_task and not current.sender_task.done():
            current.sender_task.cancel()
        return True

    def is_current(
        self,
        room_id: str,
        player_id: str,
        connection: Optional[ConnectionState] = None,
        websocket: Optional[WebSocket] = None,
    ) -> bool:
        current = self._connections.get(room_id, {}).get(player_id)
        if current is None or current.closed:
            return False
        if connection is not None:
            return current is connection
        if websocket is not None:
            return current.websocket is websocket
        return True

    async def send_to(self, connection: ConnectionState, payload: Dict[str, Any]) -> bool:
        if connection is None or connection.closed or not connection.ready:
            return False
        if not self._is_current(connection):
            return False
        return self._offer(connection, payload)

    def _offer(self, connection: ConnectionState, payload: Dict[str, Any]) -> bool:
        """Queue a live message; evict consumers whose backlog is unbounded."""
        if connection.closed:
            return False
        if connection.outbox.qsize() >= MAX_OUTBOX_BACKLOG:
            logger.warning("Evicting slow consumer in room %s player %s", connection.room_id, connection.player_id)
            self._evict_slow_consumer(connection)
            return False
        connection.outbox.put_nowait(payload)
        return True

    def _evict_slow_consumer(self, connection: ConnectionState):
        connection.closed = True
        if connection.sender_task and not connection.sender_task.done():
            connection.sender_task.cancel()
        self._schedule_close(connection.websocket, code=1008, reason="Slow consumer")
        if self._remove_connection(connection):
            session = room_manager.get_room(connection.room_id)
            if session and not getattr(session, "closed", False):
                session.set_presence(connection.player_id, False)
                # The remaining player's available actions and opponent status
                # changed when this seat became absent.
                self._enqueue_state_sync(connection.room_id)

    async def broadcast_state(self, room_id: str):
        self._enqueue_state_sync(room_id)

    def _enqueue_state_sync(self, room_id: str, exclude_player_id: Optional[str] = None):
        session = room_manager.get_room(room_id)
        if not session or getattr(session, "closed", False):
            return
        for connection in list(self._connections.get(room_id, {}).values()):
            if connection.closed or not connection.ready or connection.player_id == exclude_player_id:
                continue
            snapshot = self._build_state_sync(session, connection.player_id)
            if snapshot is not None:
                self._offer(connection, snapshot)

    def _broadcast_event(self, room_id: str, event: EngineEvent):
        # Engine events are dispatched synchronously on the event loop, so
        # enqueueing here keeps every socket strictly FIFO without extra tasks.
        try:
            session = room_manager.get_room(room_id)
            if not session or getattr(session, "closed", False):
                return

            event_seq = getattr(event, "seq", 0)
            delivered: list[ConnectionState] = []
            for connection in list(self._connections.get(room_id, {}).values()):
                if connection.closed or not connection.ready:
                    continue
                if event_seq and event_seq <= connection.last_event_seq:
                    continue
                if event_seq:
                    connection.last_event_seq = event_seq
                if self._is_event_visible(event, connection.player_id):
                    if not self._offer(connection, {"type": "engine_event", "event": asdict(event)}):
                        continue
                delivered.append(connection)

            if event.type in _STATE_SYNC_EVENT_TYPES:
                for connection in delivered:
                    snapshot = self._build_state_sync(session, connection.player_id)
                    if snapshot is not None:
                        self._offer(connection, snapshot)
        except Exception:
            logger.exception("Error broadcasting event %s in room %s", getattr(event, "type", "?"), room_id)

    async def _sender_loop(self, connection: ConnectionState):
        try:
            while not connection.closed:
                message = await connection.outbox.get()
                if connection.closed:
                    break
                await connection.websocket.send_json(message)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.debug("Error sending to room %s player %s: %s", connection.room_id, connection.player_id, exc)
            await self._safe_close(connection.websocket, code=1011, reason="Connection send failed")
        finally:
            if self._remove_connection(connection):
                session = room_manager.get_room(connection.room_id)
                if session and not getattr(session, "closed", False):
                    session.set_presence(connection.player_id, False)
                    self._enqueue_state_sync(connection.room_id)

    def _enqueue_replay(self, connection: ConnectionState, session):
        events = session.adapter.event_log()
        if events:
            connection.last_event_seq = max(
                connection.last_event_seq,
                max(event.seq for event in events),
            )
        for event in events[-MAX_REPLAY_EVENTS:]:
            if event.type == "ai_unavailable":
                continue
            if not self._is_event_visible(event, connection.player_id):
                continue
            self._offer(connection, {"type": "engine_event", "event": asdict(event)})

    def _build_state_sync(self, session, player_id: str) -> Optional[Dict[str, Any]]:
        if not self._valid_player_id(player_id) or getattr(session, "closed", False):
            return None
        try:
            private_state = session.adapter.get_private_state(player_id)
            available_actions = session.adapter.get_available_actions(player_id)
        except (KeyError, ValueError):
            return None

        return {
            "type": "state_sync",
            "payload": {
                "state": asdict(private_state),
                "available_actions": [] if session.absent_players else [asdict(action) for action in available_actions],
                "absent_players": dict(session.absent_players),
            },
        }

    def _is_event_visible(self, event: EngineEvent, player_id: str) -> bool:
        if event.type != "private_hole_cards":
            return True
        if not self._valid_player_id(player_id):
            return False
        target_id = event.payload.get("player_id") if isinstance(event.payload, dict) else None
        return self._valid_player_id(target_id) and target_id == player_id

    def _is_current(self, connection: ConnectionState) -> bool:
        return (
            not connection.closed
            and self._connections.get(connection.room_id, {}).get(connection.player_id) is connection
        )

    def _remove_connection(self, connection: ConnectionState) -> bool:
        connection.closed = True
        room_connections = self._connections.get(connection.room_id)
        if not room_connections or room_connections.get(connection.player_id) is not connection:
            return False
        del room_connections[connection.player_id]
        if not room_connections:
            self._connections.pop(connection.room_id, None)
        return True

    async def _retire_connection(self, connection: ConnectionState, code: int, reason: str):
        connection.closed = True
        sender_task = connection.sender_task
        if sender_task and not sender_task.done():
            sender_task.cancel()
        await self._safe_close(connection.websocket, code=code, reason=reason)
        if sender_task and not sender_task.done():
            await asyncio.gather(sender_task, return_exceptions=True)

    def drop_room(self, room_id: str, code: int = 4000, reason: str = "Room closed"):
        connections = list(self._connections.pop(room_id, {}).values())
        for connection in connections:
            connection.closed = True
            if connection.sender_task and not connection.sender_task.done():
                connection.sender_task.cancel()
            self._schedule_close(connection.websocket, code=code, reason=reason)

    def _schedule_close(self, websocket: WebSocket, code: int, reason: str):
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        loop.create_task(self._safe_close(websocket, code=code, reason=reason))

    async def close_room(self, room_id: str, code: int = 4000, reason: str = "Room closed"):
        connections = list(self._connections.pop(room_id, {}).values())
        sender_tasks = []
        for connection in connections:
            connection.closed = True
            if connection.sender_task and not connection.sender_task.done():
                connection.sender_task.cancel()
                sender_tasks.append(connection.sender_task)
            await self._safe_close(connection.websocket, code=code, reason=reason)
        if sender_tasks:
            await asyncio.gather(*sender_tasks, return_exceptions=True)

    async def close_all(self, code: int = 1001, reason: str = "Server shutting down"):
        while self._connections:
            room_id = next(iter(self._connections))
            await self.close_room(room_id, code=code, reason=reason)

    @staticmethod
    async def _safe_close(websocket: WebSocket, code: int, reason: str):
        try:
            await websocket.close(code=code, reason=reason)
        except Exception:
            pass


connection_manager = ConnectionManager()
