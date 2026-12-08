import json
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.db import get_db
from app.models import Command, CropProfile, Device, User
from app.schemas import ProfileBase, ProfileOut
from app.ws_hub import ws_hub

router = APIRouter(prefix="/api/v1", tags=["profiles"])


@router.get("/profiles", response_model=list[ProfileOut])
def list_profiles(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return (
        db.query(CropProfile)
        .filter((CropProfile.is_preset.is_(True)) | (CropProfile.owner_id == user.id))
        .order_by(CropProfile.idx.asc())
        .all()
    )


@router.post("/profiles", response_model=ProfileOut)
def create_profile(body: ProfileBase, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = CropProfile(**body.model_dump(), owner_id=user.id, is_preset=False)
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


@router.post("/devices/{device_id}/apply-profile/{profile_id}")
async def apply_profile(
    device_id: str,
    profile_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    dev = db.get(Device, device_id)
    prof = db.get(CropProfile, profile_id)
    if not dev or not prof:
        raise HTTPException(status_code=404, detail="Device or profile not found")

    dev.cfg_version += 1
    cmd_id = str(uuid.uuid4())
    payload = {
        "type": "command",
        "cmd_id": cmd_id,
        "cmd": "set_profile_config",
        "idx": prof.idx,
        "code": prof.code,
        "name": prof.name,
        "ratio_warn": prof.ratio_warn,
        "ratio_crit": prof.ratio_crit,
        "temp_max": prof.temp_max,
        "temp_min": prof.temp_min,
        "hum_max": prof.hum_max,
        "shelf_ref_h": prof.shelf_ref_h,
        "q10": prof.q10,
    }
    cmd = Command(cmd_id=cmd_id, device_id=device_id, payload_json=json.dumps(payload), state="queued", source="APP")
    db.add(cmd)
    db.commit()

    if await ws_hub.send_to_device(device_id, payload):
        cmd.state = "sent"
        cmd.sent_at = datetime.now(timezone.utc)
        db.commit()

    return {"ok": True, "cmd_id": cmd_id, "cfg_version": dev.cfg_version}
