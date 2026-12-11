from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session

from app.auth import authenticate_device, get_current_user
from app.db import get_db
from app.ingest import ingest_telemetry
from app.models import Telemetry, User
from app.schemas import TelemetryIn
from app.ws_hub import ws_hub

router = APIRouter(tags=["telemetry"])


@router.post("/api/v1/ingest")
async def http_ingest(
    body: TelemetryIn,
    x_device_key: str | None = Header(default=None, alias="X-Device-Key"),
    db: Session = Depends(get_db),
):
    device = authenticate_device(db, body.id, x_device_key)
    decision, commands = await ingest_telemetry(db, device, body)
    return {
        "ok": True,
        "app_online": len(ws_hub.app_sockets) > 0,
        "decision": decision.model_dump(),
        "commands": commands,
    }


@router.get("/api/v1/devices/{device_id}/telemetry")
def get_telemetry(
    device_id: str,
    hours: int = Query(default=6, ge=1, le=720),
    limit: int = Query(default=500, ge=1, le=2000),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    since = datetime.now(timezone.utc) - timedelta(hours=hours)
    rows = (
        db.query(Telemetry)
        .filter(Telemetry.device_id == device_id, Telemetry.ts >= since)
        .order_by(Telemetry.ts.asc())
        .limit(limit)
        .all()
    )
    return [
        {
            "ts": r.ts.isoformat(),
            "temp_c": r.temp_c,
            "hum_pct": r.hum_pct,
            "ratio": r.ratio,
            "nh3_ppm": r.nh3_ppm,
            "gas_conf": r.gas_conf,
            "shelf_consumed": r.shelf_consumed,
            "remaining_h": r.remaining_h,
            "alert_level": r.alert_level,
            "profile_code": r.profile_code,
        }
        for r in rows
    ]


@router.get("/api/v1/devices/{device_id}/export.csv")
def export_csv(device_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Telemetry).filter(Telemetry.device_id == device_id).order_by(Telemetry.ts.asc()).limit(5000).all()
    if not rows:
        raise HTTPException(status_code=404, detail="No telemetry found")
    lines = ["ts,profile,temp_c,hum_pct,ratio,nh3_ppm,gas_conf,shelf_consumed,remaining_h,alert_level"]
    for r in rows:
        lines.append(
            f"{r.ts.isoformat()},{r.profile_code},{r.temp_c},{r.hum_pct},{r.ratio},{r.nh3_ppm},{r.gas_conf},{r.shelf_consumed},{r.remaining_h},{r.alert_level}"
        )
    return PlainTextResponse("\n".join(lines), media_type="text/csv")
