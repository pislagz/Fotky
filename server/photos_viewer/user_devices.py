"""#551: a user's own signed-in devices, and renaming them.

A device is one session. The custom name lives on the session row and wins
over the name the web app works out from the stored User-Agent.
"""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from . import session_auth

router = APIRouter()

NAME_MAX = 60


class DeviceResponse(BaseModel):
    id: str
    device: str | None
    device_name: str | None
    created_at: str
    last_seen_at: str
    is_current: bool


class RenameRequest(BaseModel):
    # Empty or null clears the custom name.
    name: str | None = Field(default=None, max_length=200)


def set_device_name(
    db: sqlite3.Connection, session_row_id: int, raw: str | None
) -> str | None:
    """Trim, validate and store a custom name; empty clears it. Returns what was stored."""
    name = (raw or "").strip()
    if len(name) > NAME_MAX:
        raise HTTPException(
            status_code=422, detail=f"Use {NAME_MAX} characters or fewer."
        )
    db.execute(
        "UPDATE sessions SET device_name = ? WHERE id = ?",
        (name or None, session_row_id),
    )
    db.commit()
    return name or None


@router.get("/api/me/devices", response_model=list[DeviceResponse])
def list_devices(
    session: sqlite3.Row = Depends(session_auth.require_session),
    db: sqlite3.Connection = Depends(session_auth.get_db),
) -> list[DeviceResponse]:
    rows = db.execute(
        "SELECT * FROM sessions WHERE user_id = ? AND expires_at > datetime('now') "
        "ORDER BY last_seen_at DESC",
        (session["user_id"],),
    ).fetchall()
    return [
        DeviceResponse(
            id=row["public_id"],
            device=row["device"],
            device_name=row["device_name"],
            created_at=row["created_at"],
            last_seen_at=row["last_seen_at"],
            is_current=row["id"] == session["id"],
        )
        for row in rows
    ]


@router.put(
    "/api/me/devices/{device_id}/name",
    response_model=DeviceResponse,
    dependencies=[Depends(session_auth.reject_cross_site_requests)],
)
def rename_device(
    device_id: str,
    payload: RenameRequest,
    session: sqlite3.Row = Depends(session_auth.require_session),
    db: sqlite3.Connection = Depends(session_auth.get_db),
) -> DeviceResponse:
    # Someone else's device is the same 404 as one that does not exist.
    row = db.execute(
        "SELECT * FROM sessions WHERE public_id = ? AND user_id = ?",
        (device_id, session["user_id"]),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="not found")
    name = set_device_name(db, row["id"], payload.name)
    return DeviceResponse(
        id=row["public_id"],
        device=row["device"],
        device_name=name,
        created_at=row["created_at"],
        last_seen_at=row["last_seen_at"],
        is_current=row["id"] == session["id"],
    )
