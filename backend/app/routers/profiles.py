import json
import math
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.db import get_db
from app.models import Command, CropProfile, Device, User
from app.schemas import ProfileBase, ProfileOut, StorageModeIn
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


def _compute_safe_temp(prof: CropProfile, target_days: float) -> dict:
    target_h = target_days * 24.0
    ratio = prof.shelf_ref_h / max(target_h, 0.1)
    raw_temp = 25.0 + 10.0 * (math.log(max(ratio, 1e-6)) / math.log(max(prof.q10, 1.01)))
    max_h_at_min = prof.shelf_ref_h / (prof.q10 ** ((prof.temp_min - 25.0) / 10.0))
    max_days_at_min = round(max_h_at_min / 24.0, 1)
    feasible = raw_temp >= prof.temp_min
    rec_temp = round(max(prof.temp_min, min(prof.temp_max, raw_temp)), 1)
    return {
        "crop_code": prof.code,
        "crop_name": prof.name,
        "target_days": target_days,
        "recommended_temp_c": rec_temp,
        "recommended_hum_max": prof.hum_max,
        "recommended_ratio_warn": prof.ratio_warn,
        "recommended_ratio_crit": prof.ratio_crit,
        "temp_min_c": prof.temp_min,
        "temp_max_c": prof.temp_max,
        "feasible": feasible,
        "max_safe_days_at_min_temp": max_days_at_min,
        "advice_en": (
            f"Keep {prof.name} at <= {rec_temp:.1f}C, Humidity < {prof.hum_max:.0f}%, Gas >= {prof.ratio_warn:.2f} for {target_days:g} days."
            if feasible
            else f"{prof.name} max safe storage at {prof.temp_min:.1f}C is ~{max_days_at_min} days."
        ),
        "advice_bn": (
            f"{prof.name} {target_days:g} দিন ভালো রাখতে তাপমাত্রা ≤ {rec_temp:.1f}°C, আর্দ্রতা < {prof.hum_max:.0f}% ও গ্যাস ≥ {prof.ratio_warn:.2f} রাখুন।"
            if feasible
            else f"{prof.name} সর্বনিম্ন {prof.temp_min:.1f}°C তাপমাত্রায় সর্বোচ্চ প্রায় {max_days_at_min} দিন ভালো থাকবে।"
        ),
    }


@router.get("/profiles/{code}/target-storage")
def target_storage_recommendation(
    code: str,
    days: float = Query(gt=0.1, le=365.0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prof = db.query(CropProfile).filter(CropProfile.code == code.upper()).first()
    if not prof:
        raise HTTPException(status_code=404, detail="Crop profile not found")
    return _compute_safe_temp(prof, days)


@router.post("/devices/{device_id}/storage-mode")
async def set_device_storage_mode(
    device_id: str,
    body: StorageModeIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    dev = db.get(Device, device_id)
    prof = db.query(CropProfile).filter(CropProfile.code == body.crop_code.upper()).first()
    if not dev or not prof:
        raise HTTPException(status_code=404, detail="Device or crop profile not found")

    rec = _compute_safe_temp(prof, body.target_days)
    dev.cfg_version += 1
    cmd_id = str(uuid.uuid4())
    payload = {
        "type": "command",
        "cmd_id": cmd_id,
        "cmd": "set_storage_mode",
        "enable": body.activate,
        "target_days": int(round(body.target_days)),
        "target_temp": rec["recommended_temp_c"],
        "hum_max": rec["recommended_hum_max"],
        "ratio_warn": rec["recommended_ratio_warn"],
        "ratio_crit": rec["recommended_ratio_crit"],
        "band_c": body.band_c,
    }
    cmd = Command(cmd_id=cmd_id, device_id=device_id, payload_json=json.dumps(payload), state="queued", source="APP")
    db.add(cmd)
    db.commit()

    if await ws_hub.send_to_device(device_id, payload):
        cmd.state = "sent"
        cmd.sent_at = datetime.now(timezone.utc)
        db.commit()

    return {"ok": True, "cmd_id": cmd_id, "cfg_version": dev.cfg_version, "recommendation": rec}
