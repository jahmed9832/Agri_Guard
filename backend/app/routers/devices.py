import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import get_current_user, hash_device_key
from app.config import settings
from app.db import get_db
from app.models import Alert, Batch, Command, DecisionRecord, Device, Telemetry, User
from app.schemas import DeviceClaimIn

router = APIRouter(prefix="/api/v1/devices", tags=["devices"])


@router.get("")
def list_devices(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(seconds=20)
    devices = db.query(Device).filter((Device.owner_id == user.id) | (Device.owner_id.is_(None))).all()
    res = []
    for d in devices:
        ls = d.last_seen.replace(tzinfo=timezone.utc) if d.last_seen and d.last_seen.tzinfo is None else d.last_seen
        is_live = bool(d.online and ls and ls >= cutoff)
        res.append(
            {
                "id": d.id,
                "name": d.name,
                "fw": d.fw,
                "online": is_live,
                "last_seen": d.last_seen,
                "cfg_version": d.cfg_version,
                "active_profile_idx": d.active_profile_idx,
            }
        )
    return res


@router.post("/claim")
def claim_device(body: DeviceClaimIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    dev = db.get(Device, body.device_id)
    if not dev:
        dev = Device(
            id=body.device_id,
            owner_id=user.id,
            name=body.name or f"AgriGuard-{body.device_id[-4:]}",
            key_hash=hash_device_key(settings.device_default_key),
        )
        db.add(dev)
    else:
        if dev.owner_id is not None and dev.owner_id != user.id:
            raise HTTPException(status_code=403, detail="Device already claimed")
        dev.owner_id = user.id
        if body.name:
            dev.name = body.name
    db.commit()
    return {"ok": True, "device_id": dev.id, "name": dev.name}


@router.post("/{device_id}/pairing-code")
def create_pairing_code(device_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    dev = db.get(Device, device_id)
    if not dev:
        raise HTTPException(status_code=404, detail="Device not found")
    code = secrets.token_hex(3).upper()
    dev.pairing_code = code
    db.commit()
    return {"device_id": device_id, "pairing_code": code, "qr_payload": f"agriguard://pair?id={device_id}&code={code}"}


@router.get("/{device_id}/latest")
def get_latest(device_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    dev = db.get(Device, device_id)
    if not dev:
        raise HTTPException(status_code=404, detail="Device not found")
    tel = db.query(Telemetry).filter(Telemetry.device_id == device_id).order_by(Telemetry.ts.desc()).first()
    dec = db.query(DecisionRecord).filter(DecisionRecord.device_id == device_id).order_by(DecisionRecord.ts.desc()).first()
    return {
        "device": {"id": dev.id, "name": dev.name, "online": dev.online, "last_seen": dev.last_seen, "fw": dev.fw},
        "telemetry": {
            "ts": tel.ts,
            "temp_c": tel.temp_c,
            "hum_pct": tel.hum_pct,
            "ratio": tel.ratio,
            "nh3_ppm": tel.nh3_ppm,
            "gas_conf": tel.gas_conf,
            "shelf_consumed": tel.shelf_consumed,
            "remaining_h": tel.remaining_h,
            "profile_code": tel.profile_code,
        }
        if tel
        else None,
        "decision": {
            "level": dec.level,
            "risk": dec.risk,
            "remaining_h": dec.remaining_h,
            "msg": dec.msg,
            "msg2": dec.msg2,
            "model": dec.model,
            "synthetic": dec.synthetic,
        }
        if dec
        else None,
    }


@router.delete("/{device_id}")
def delete_device(device_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    dev = db.get(Device, device_id)
    if not dev:
        raise HTTPException(status_code=404, detail="Device not found")
    db.query(Telemetry).filter(Telemetry.device_id == device_id).delete(synchronize_session=False)
    db.query(DecisionRecord).filter(DecisionRecord.device_id == device_id).delete(synchronize_session=False)
    db.query(Alert).filter(Alert.device_id == device_id).delete(synchronize_session=False)
    db.query(Command).filter(Command.device_id == device_id).delete(synchronize_session=False)
    db.query(Batch).filter(Batch.device_id == device_id).delete(synchronize_session=False)
    db.delete(dev)
    db.commit()
    return {"ok": True, "deleted": device_id}
