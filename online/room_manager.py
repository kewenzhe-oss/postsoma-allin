import asyncio
import logging
import os
import secrets
from typing import Dict, Optional, Tuple

from online.game_session import GameSession


logger = logging.getLogger(__name__)


def _seconds_from_env(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None:
        return default
    try:
        value = float(raw)
    except (TypeError, ValueError):
        return default
    return value if value >= 0 else default


class RoomCapacityError(RuntimeError):
    """Raised when the server already holds the maximum number of rooms."""


class RoomManager:
    def __init__(
        self,
        room_ttl_seconds: Optional[float] = None,
        connection_grace_seconds: Optional[float] = None,
        game_over_retention_seconds: Optional[float] = None,
    ):
        self.rooms: Dict[str, GameSession] = {}
        self.room_ttl_seconds = (
            _seconds_from_env("ROOM_TTL_SECONDS", 1800.0)
            if room_ttl_seconds is None
            else max(0.0, float(room_ttl_seconds))
        )
        self.connection_grace_seconds = (
            _seconds_from_env("CONNECTION_GRACE_SECONDS", 30.0)
            if connection_grace_seconds is None
            else max(0.0, float(connection_grace_seconds))
        )
        self.game_over_retention_seconds = (
            _seconds_from_env("GAME_OVER_RETENTION_SECONDS", 900.0)
            if game_over_retention_seconds is None
            else max(0.0, float(game_over_retention_seconds))
        )
        self._expiry_tasks: Dict[str, asyncio.Task] = {}
        try:
            configured_max = int(os.getenv("MAX_ROOMS", "500"))
        except ValueError:
            configured_max = 500
        self.max_rooms = configured_max if configured_max > 0 else 500

    def create_room(self, mode: str, ai_config: Optional[Dict] = None) -> Tuple[str, GameSession]:
        if len(self.rooms) >= self.max_rooms:
            raise RoomCapacityError("MAX_ROOMS_REACHED")
        room_id = secrets.token_urlsafe(9)
        while room_id in self.rooms:
            room_id = secrets.token_urlsafe(9)
        session = GameSession(
            room_id=room_id,
            mode=mode,
            ai_config=ai_config,
            connection_grace_seconds=self.connection_grace_seconds,
            wait_for_connections=True,
        )
        session.on_room_close_requested = lambda reason, rid=room_id: self.request_room_close(rid, reason)
        session.on_game_over = lambda rid=room_id: self.mark_game_over(rid)
        session.on_activity = lambda rid=room_id: self.touch_room(rid)
        self.rooms[room_id] = session
        self._schedule_expiry(room_id, self.room_ttl_seconds, "room_ttl_expired")
        return room_id, session

    def get_room(self, room_id: str) -> Optional[GameSession]:
        return self.rooms.get(room_id)

    def touch_room(self, room_id: str):
        session = self.rooms.get(room_id)
        if not session or session.closed or session.adapter._game_over:
            return
        self._schedule_expiry(room_id, self.room_ttl_seconds, "room_ttl_expired")

    def mark_game_over(self, room_id: str):
        if room_id not in self.rooms:
            return
        self._schedule_expiry(room_id, self.game_over_retention_seconds, "game_over_retention_expired")

    def request_room_close(self, room_id: str, reason: str = "room_closed"):
        self.delete_room(room_id, reason=reason)

    def delete_room(self, room_id: str, reason: str = "room_deleted", close_code: int = 4000):
        self._cancel_expiry(room_id)
        session = self.rooms.pop(room_id, None)
        if session is not None:
            session.cleanup(reason=reason)

        try:
            from online.connection_manager import connection_manager

            connection_manager.drop_room(room_id, code=close_code, reason=reason)
        except Exception:
            logger.debug("No active connection manager cleanup for room %s", room_id, exc_info=True)

    def _schedule_expiry(self, room_id: str, delay: float, reason: str):
        self._cancel_expiry(room_id)
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        task = loop.create_task(self._expire_room_after(room_id, max(0.0, delay), reason))
        self._expiry_tasks[room_id] = task
        task.add_done_callback(lambda done, rid=room_id: self._discard_expiry_task(rid, done))

    def _discard_expiry_task(self, room_id: str, task: asyncio.Task):
        if self._expiry_tasks.get(room_id) is task:
            self._expiry_tasks.pop(room_id, None)

    def _cancel_expiry(self, room_id: str):
        task = self._expiry_tasks.pop(room_id, None)
        if task and not task.done():
            task.cancel()

    async def _expire_room_after(self, room_id: str, delay: float, reason: str):
        try:
            await asyncio.sleep(delay)
        except asyncio.CancelledError:
            return

        current_task = asyncio.current_task()
        if self._expiry_tasks.get(room_id) is current_task:
            self._expiry_tasks.pop(room_id, None)
        if room_id in self.rooms:
            self.delete_room(room_id, reason=reason)

    async def shutdown(self):
        for room_id in list(self.rooms):
            self._cancel_expiry(room_id)
            session = self.rooms.pop(room_id)
            session.cleanup(reason="server_shutdown")

        for task in list(self._expiry_tasks.values()):
            if not task.done():
                task.cancel()
        self._expiry_tasks.clear()

        try:
            from online.connection_manager import connection_manager

            await connection_manager.close_all(code=1001, reason="Server shutting down")
        except Exception:
            logger.debug("Connection cleanup during shutdown failed", exc_info=True)


# Global singleton
room_manager = RoomManager()
