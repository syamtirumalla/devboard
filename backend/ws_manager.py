from collections import defaultdict
from typing import Any

import anyio
from fastapi import WebSocket


class ProjectConnectionManager:
    """In-memory WebSocket connection registry keyed by project_id."""

    def __init__(self) -> None:
        self._rooms: dict[int, set[WebSocket]] = defaultdict(set)

    async def connect(self, project_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        self._rooms[project_id].add(websocket)

    def disconnect(self, project_id: int, websocket: WebSocket) -> None:
        room = self._rooms.get(project_id)
        if not room:
            return
        room.discard(websocket)
        if not room:
            self._rooms.pop(project_id, None)

    async def broadcast(self, project_id: int, payload: dict[str, Any]) -> None:
        room = list(self._rooms.get(project_id, ()))
        for ws in room:
            try:
                await ws.send_json(payload)
            except Exception:
                self.disconnect(project_id, ws)

    def broadcast_from_thread(self, project_id: int, payload: dict[str, Any]) -> None:
        """Schedule a room broadcast from a sync FastAPI route worker thread."""
        if not self._rooms.get(project_id):
            return
        anyio.from_thread.run(self.broadcast, project_id, payload)


manager = ProjectConnectionManager()
