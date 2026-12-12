import asyncio
import json
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.alerts import process_alert_lifecycle
from app.config import settings
from app.decision.predictor import predictor
from app.models import Command, DecisionRecord, Device, Telemetry
from app.notify import notifier
from app.schemas import DecisionOut, TelemetryIn
from app.ws_hub import ws_hub


def _persist_ingest_sync(
    db: Session,
    device_id: str,
    payload: TelemetryIn,
    now: datetime,
    ts_unix: int,
    sample_dt: datetime,
) -> tuple[DecisionOut, list[dict], dict | None, str] | None:
    device = db.get(Device, device_id)
    if not device:
        return None
    if not payload.buffered and payload.seq > 0 and payload.seq == device.last_seq:
        decision = predictor.predict(payload, ts_unix)
        return decision, [], None, device.name
    if payload.buffered and payload.ts:
        dup = (
            db.query(Telemetry.id)
            .filter(Telemetry.device_id == device.id, Telemetry.ts == sample_dt)
            .first()
        )
        if dup:
            decision = predictor.predict(payload, ts_unix)
            return decision, [], None, device.name

    device.online = True
    device.last_seen = now
    device.fw = payload.fw
    device.name = payload.name or device.name
    device.active_profile_idx = payload.profile.idx
    if payload.seq > device.last_seq:
        device.last_seq = payload.seq

    row = Telemetry(
        device_id=device.id,
        ts=sample_dt,
        seq=payload.seq,
        buffered=payload.buffered,
        profile_idx=payload.profile.idx,
        profile_code=payload.profile.code,
        temp_c=payload.sensors.temp_c,
        hum_pct=payload.sensors.hum_pct,
        dew_c=payload.sensors.dew_c,
        rs_kohm=payload.sensors.rs_kohm,
        ratio=payload.sensors.ratio,
        nh3_ppm=payload.sensors.nh3_ppm,
        drop_per_min=payload.sensors.drop_per_min,
        gas_conf=payload.sensors.gas_confidence,
        shelf_consumed=payload.shelf.consumed_pct,
        remaining_h=payload.shelf.remaining_h,
        alert_level=payload.alert.level,
        raw_json=payload.model_dump_json(),
    )
    db.add(row)

    decision = predictor.predict(payload, ts_unix)
    dec_row = DecisionRecord(
        device_id=device.id,
        ts=sample_dt,
        seq_ref=decision.seq_ref,
        level=decision.level,
        risk=decision.risk,
        remaining_h=decision.remaining_h,
        confidence=decision.confidence,
        msg=decision.msg,
        msg2=decision.msg2,
        reasons_json=json.dumps([r.model_dump() for r in decision.reasons]),
        model=decision.model,
        synthetic=decision.synthetic,
    )
    db.add(dec_row)
    db.commit()

    mon_state = str((payload.monitoring or {}).get("state", "active") or "active")
    alert_evt = None
    if not payload.buffered and mon_state == "active":
        alert_evt = process_alert_lifecycle(db, decision, now_ts=float(ts_unix))

    ttl_cutoff = now - timedelta(seconds=settings.command_ttl_s)
    queued_cmds = (
        db.query(Command)
        .filter(Command.device_id == device.id, Command.state == "queued")
        .order_by(Command.created_at.asc())
        .limit(5)
        .all()
    )
    cmd_dicts: list[dict] = []
    dirty = False
    for c in queued_cmds:
        created = c.created_at.replace(tzinfo=timezone.utc) if c.created_at.tzinfo is None else c.created_at
        if created < ttl_cutoff:
            c.state = "expired"
            dirty = True
            continue
        c.state = "sent"
        c.sent_at = now
        cmd_dicts.append(json.loads(c.payload_json))
        dirty = True
    if dirty:
        db.commit()

    return decision, cmd_dicts, alert_evt, device.name


async def ingest_telemetry(
    db: Session,
    device: Device,
    payload: TelemetryIn,
    broadcast_live: bool = True,
) -> tuple[DecisionOut, list[dict]]:
    now = datetime.now(timezone.utc)
    ts_unix = payload.ts if payload.ts and payload.ts > 1700000000 else int(now.timestamp())
    sample_dt = datetime.fromtimestamp(ts_unix, tz=timezone.utc)

    res = await asyncio.to_thread(_persist_ingest_sync, db, device.id, payload, now, ts_unix, sample_dt)
    if res is None:
        return predictor.predict(payload, ts_unix), []
    decision, cmd_dicts, alert_evt, dev_name = res

    if alert_evt and alert_evt["action"] in ("opened", "updated"):
        await notifier.dispatch(
            title=f"{dev_name}: {decision.msg}",
            body=decision.advice_en,
            level=decision.level,
            data=alert_evt,
        )

    if broadcast_live:
        await ws_hub.broadcast_app(
            device.id,
            {"type": "telemetry", "device_id": device.id, "data": payload.model_dump()},
            throttle_1hz=True,
        )
        await ws_hub.broadcast_app(device.id, decision.model_dump())
        for c in cmd_dicts:
            if c.get("cmd_id"):
                await ws_hub.broadcast_app(
                    device.id,
                    {"type": "command_update", "device_id": device.id, "cmd_id": c["cmd_id"], "state": "sent"},
                )
        if alert_evt:
            await ws_hub.broadcast_app(device.id, alert_evt)

    return decision, cmd_dicts
