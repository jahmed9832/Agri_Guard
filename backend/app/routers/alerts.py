from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.db import get_db
from app.models import Alert, User

router = APIRouter(prefix="/api/v1/alerts", tags=["alerts"])


@router.get("")
def list_alerts(
    device_id: str | None = None,
    active_only: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Alert)
    if device_id:
        q = q.filter(Alert.device_id == device_id)
    if active_only:
        q = q.filter(Alert.resolved_at.is_(None))
    rows = q.order_by(Alert.opened_at.desc()).limit(100).all()
    return [
        {
            "id": a.id,
            "device_id": a.device_id,
            "level": a.level,
            "msg": a.display_msg,
            "msg2": a.display_msg2,
            "advice_en": a.advice_en,
            "advice_bn": a.advice_bn,
            "opened_at": a.opened_at,
            "acked_at": a.acked_at,
            "resolved_at": a.resolved_at,
        }
        for a in rows
    ]


@router.post("/{alert_id}/ack")
def ack_alert(alert_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    a = db.get(Alert, alert_id)
    if not a:
        raise HTTPException(status_code=404, detail="Alert not found")
    a.acked_at = datetime.now(timezone.utc)
    a.ack_by = user.id
    db.commit()
    return {"ok": True, "id": a.id, "acked_at": a.acked_at}


@router.post("/{alert_id}/resolve")
def resolve_alert(alert_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    a = db.get(Alert, alert_id)
    if not a:
        raise HTTPException(status_code=404, detail="Alert not found")
    a.resolved_at = datetime.now(timezone.utc)
    db.commit()
    return {"ok": True, "id": a.id, "resolved_at": a.resolved_at}
