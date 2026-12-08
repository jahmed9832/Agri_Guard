from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.db import get_db
from app.models import Batch, Device, User
from app.schemas import BatchOutcomeIn, BatchStartIn

router = APIRouter(prefix="/api/v1/devices/{device_id}/batches", tags=["batches"])


@router.get("")
def list_batches(device_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.query(Batch).filter(Batch.device_id == device_id).order_by(Batch.started_at.desc()).limit(50).all()


@router.post("")
def start_batch(device_id: str, body: BatchStartIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not db.get(Device, device_id):
        raise HTTPException(status_code=404, detail="Device not found")
    b = Batch(device_id=device_id, crop_code=body.crop_code.upper())
    db.add(b)
    db.commit()
    db.refresh(b)
    return b


@router.post("/{batch_id}/outcome")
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
