import asyncio
import json

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect, status
from sqlalchemy.orm import Session

from database import get_db
from deps import authenticate_token, get_project_membership
from ws_manager import manager

router = APIRouter(tags=["ws"])


@router.websocket("/ws/projects/{project_id}")
async def project_websocket(
    websocket: WebSocket,
    project_id: int,
    db: Session = Depends(get_db),
):
    await websocket.accept()

    token: str | None = None
    auth_header = websocket.headers.get("authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        token = auth_header.split(" ", 1)[1].strip()
    else:
        try:
            raw_auth = await asyncio.wait_for(websocket.receive_text(), timeout=5.0)
            payload = json.loads(raw_auth)
            if isinstance(payload, dict) and payload.get("type") == "auth":
                raw_token = payload.get("token")
                if isinstance(raw_token, str):
                    token = raw_token.strip()
        except (TimeoutError, WebSocketDisconnect, json.JSONDecodeError, ValueError):
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return

    if not token:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    try:
        user = authenticate_token(token, db)
        get_project_membership(project_id, db, user)
    except HTTPException:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    manager.add(project_id, websocket)
    await websocket.send_json({"type": "auth_ok", "project_id": project_id})
    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        manager.disconnect(project_id, websocket)
