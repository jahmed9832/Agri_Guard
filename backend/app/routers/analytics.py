from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.db import get_db
from app.models import CropProfile, DecisionRecord, Telemetry, User

router = APIRouter(prefix="/api/v1/devices/{device_id}/analytics", tags=["analytics"])


@router.get("")
def get_analytics(
    device_id: str,
    hours: int = Query(default=24, ge=1, le=720),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    since = datetime.now(timezone.utc) - timedelta(hours=hours)
    rows = (
        db.query(Telemetry)
        .filter(Telemetry.device_id == device_id, Telemetry.ts >= since)
        .order_by(Telemetry.ts.asc())
        .all()
    )
    if not rows:
        return {
            "samples": 0,
            "time_in_range_pct": 100.0,
            "minutes_above_temp_max": 0.0,
            "excursions": [],
            "predicted_remaining_h": None,
            "loss_risk_score": 0.0,
        }

    prof = db.query(CropProfile).filter(CropProfile.code == rows[-1].profile_code).first()
    t_max = prof.temp_max if prof else 28.0
    t_min = prof.temp_min if prof else 1.0
    h_max = prof.hum_max if prof else 90.0
    r_warn = prof.ratio_warn if prof else 0.85

    in_range = 0
    above_t_max = 0
    excursions: list[dict] = []
    for r in rows:
        t_ok = r.temp_c is not None and (t_min <= r.temp_c <= t_max)
        h_ok = r.hum_pct is not None and (r.hum_pct < h_max)
        g_ok = r.ratio >= r_warn
        if t_ok and h_ok and g_ok:
            in_range += 1
        if r.temp_c is not None and r.temp_c > t_max:
            above_t_max += 1
            if len(excursions) < 20:
                excursions.append({"ts": r.ts.isoformat(), "type": "TEMP_HIGH", "value": r.temp_c})

    last_dec = (
        db.query(DecisionRecord)
        .filter(DecisionRecord.device_id == device_id)
        .order_by(DecisionRecord.ts.desc())
        .first()
    )

    return {
        "samples": len(rows),
        "time_in_range_pct": round((in_range / len(rows)) * 100.0, 1),
        "minutes_above_temp_max": round((above_t_max * 2.0) / 60.0, 1),
        "excursions": excursions,
        "predicted_remaining_h": last_dec.remaining_h if last_dec else rows[-1].remaining_h,
        "loss_risk_score": last_dec.risk if last_dec else 0.0,
    }
