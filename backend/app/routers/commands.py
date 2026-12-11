import json
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.auth import authenticate_device, get_current_user
from app.config import settings
from app.db import get_db
from app.models import Command, Device, User
from app.schemas import CommandCreateIn, CommandOut
from app.ws_hub import ws_hub

router = APIRouter(prefix="/api/v1/devices/{device_id}/commands", tags=["commands"])


@router.post("", response_model=CommandOut)
async def send_command(
    device_id: str,
    body: CommandCreateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    dev = db.get(Device, device_id)
    if not dev:
        raise HTTPException(status_code=404, detail="Device not found")

    cmd_id = str(uuid.uuid4())
    payload = {"type": "command", "cmd_id": cmd_id, "cmd": body.cmd, **body.payload}
    if body.idx is not None:
        payload["idx"] = body.idx
    if body.value is not None:
        payload["value"] = body.value

    cmd = Command(
        cmd_id=cmd_id,
        device_id=device_id,
        payload_json=json.dumps(payload),
        state="queued",
        source=body.source,
    )
    db.add(cmd)
    db.commit()
    db.refresh(cmd)

    sent = await ws_hub.send_to_device(device_id, payload)
    if sent:
        cmd.state = "sent"
        cmd.sent_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(cmd)
        await ws_hub.broadcast_app(device_id, {"type": "command_update", "cmd_id": cmd_id, "state": "sent"})

    return cmd


@router.get("", response_model=list[CommandOut])
def list_commands(
    device_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    ttl_cutoff = now - timedelta(seconds=settings.command_ttl_s)
    rows = (
        db.query(Command)
        .filter(Command.device_id == device_id)
        .order_by(Command.created_at.desc())
        .limit(50)
        .all()
    )
    changed = False
    for r in rows:
        created = r.created_at.replace(tzinfo=timezone.utc) if r.created_at.tzinfo is None else r.created_at
        if r.state in ("queued", "sent") and created < ttl_cutoff:
            r.state = "expired"
            changed = True
    if changed:
        db.commit()
    return rows


@router.post("/{cmd_id}/ack")
async def ack_command_http(
    device_id: str,
    cmd_id: str,
    body: dict,
    x_device_key: str | None = Header(default=None, alias="X-Device-Key"),
    db: Session = Depends(get_db),
):
    authenticate_device(db, device_id, x_device_key)
    cmd = db.get(Command, cmd_id)
    if not cmd or cmd.device_id != device_id:
        raise HTTPException(status_code=404, detail="Command not found")
    ok = bool(body.get("ok", True))
    cmd.state = "acked" if ok else "failed"
    cmd.acked_at = datetime.now(timezone.utc)
    cmd.error = body.get("error")
    db.commit()
    await ws_hub.broadcast_app(
        device_id,
        {
            "type": "command_update",
            "device_id": device_id,
            "cmd_id": cmd_id,
            "state": cmd.state,
            "error": cmd.error,
        },
    )
    return {"ok": True, "state": cmd.state}
