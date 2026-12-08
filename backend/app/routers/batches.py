import json
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.db import get_db
from app.models import Batch, Command, CropProfile, Device, User
from app.routers.profiles import _compute_safe_temp
from app.schemas import BatchOutcomeIn, BatchStartIn, SessionStartIn
from app.ws_hub import ws_hub

router = APIRouter(prefix="/api/v1/devices/{device_id}", tags=["batches"])


@router.get("/batches")
def list_batches(device_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.query(Batch).filter(Batch.device_id == device_id).order_by(Batch.started_at.desc()).limit(50).all()


@router.post("/batches")
def start_batch(device_id: str, body: BatchStartIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not db.get(Device, device_id):
        raise HTTPException(status_code=404, detail="Device not found")
    b = Batch(device_id=device_id, crop_code=body.crop_code.upper())
    db.add(b)
    db.commit()
    db.refresh(b)
    return b


@router.post("/session")
async def start_storage_session(
    device_id: str,
    body: SessionStartIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    dev = db.get(Device, device_id)
    prof = db.query(CropProfile).filter(CropProfile.code == body.crop_code.upper()).first()
    if not dev or not prof:
        raise HTTPException(status_code=404, detail="Device or crop profile not found")

    rec = _compute_safe_temp(prof, body.target_days)
    b = Batch(device_id=device_id, crop_code=prof.code, target_days=body.target_days)
    db.add(b)

    dev.cfg_version += 1
    cmd_id = str(uuid.uuid4())
    payload = {
        "type": "command",
        "cmd_id": cmd_id,
        "cmd": "start_session",
        "idx": prof.idx,
        "code": prof.code,
        "target_days": int(round(body.target_days)),
        "target_temp": rec["recommended_temp_c"],
        "band_c": body.band_c,
        "require_calibration": body.require_calibration,
    }
    cmd = Command(cmd_id=cmd_id, device_id=device_id, payload_json=json.dumps(payload), state="queued", source="APP")
    db.add(cmd)
    db.commit()
    db.refresh(b)

    if await ws_hub.send_to_device(device_id, payload):
        cmd.state = "sent"
        cmd.sent_at = datetime.now(timezone.utc)
        db.commit()

    return {
        "ok": True,
        "batch_id": b.id,
        "cmd_id": cmd_id,
        "cfg_version": dev.cfg_version,
        "prompt": "Hold BTN2 on device to calibrate current normal temperature and clean-air gas." if body.require_calibration else None,
        "recommendation": rec,
    }


@router.post("/batches/{batch_id}/outcome")
def record_outcome(
    device_id: str,
    batch_id: int,
    body: BatchOutcomeIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    b = db.get(Batch, batch_id)
    if not b or b.device_id != device_id:
        raise HTTPException(status_code=404, detail="Batch not found")
    b.ended_at = datetime.now(timezone.utc)
    b.outcome = body.outcome
    b.outcome_note = body.outcome_note
    b.spoiled_at = body.spoiled_at
    db.commit()
    db.refresh(b)
    return b
