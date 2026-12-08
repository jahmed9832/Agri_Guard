import json
from dataclasses import dataclass, field
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.config import settings
from app.models import Alert
from app.schemas import DecisionOut


@dataclass
class AlertTracker:
    level: int = 0
    esc_count: int = 0
    clear_count: int = 0
    last_opened_ts: float = 0.0
    active_alert_id: int | None = None
    warn_since_ts: float | None = None
    reason_set: set[str] = field(default_factory=set)


_trackers: dict[str, AlertTracker] = {}


def reset_alert_trackers() -> None:
    _trackers.clear()


def process_alert_lifecycle(db: Session, decision: DecisionOut, now_ts: float | None = None) -> dict | None:
    now_ts = now_ts or datetime.now(timezone.utc).timestamp()
    tr = _trackers.setdefault(decision.device_id, AlertTracker())
    raw_level = decision.level
    event_payload: dict | None = None

    if raw_level > tr.level:
        tr.clear_count = 0
        tr.esc_count += 1
        if tr.esc_count >= settings.alert_escalate_s:
            tr.esc_count = 0
            tr.level = raw_level
            if tr.level == 1:
                tr.warn_since_ts = now_ts
            event_payload = _open_or_update_alert(db, tr, decision, now_ts)
    elif raw_level < tr.level:
        tr.esc_count = 0
        tr.clear_count += 1
        if tr.clear_count >= settings.alert_clear_s:
            tr.clear_count = 0
            tr.level = raw_level
            if tr.level == 0:
                tr.warn_since_ts = None
                event_payload = _resolve_active_alert(db, tr)
            else:
                event_payload = _open_or_update_alert(db, tr, decision, now_ts)
    else:
        tr.esc_count = 0
        tr.clear_count = 0
        # Escalate unacked WARN -> CRIT after 15 minutes
        if tr.level == 1 and tr.warn_since_ts and (now_ts - tr.warn_since_ts) > 900:
            tr.level = 2
            tr.warn_since_ts = None
            decision.level = 2
            event_payload = _open_or_update_alert(db, tr, decision, now_ts)

    return event_payload


def _open_or_update_alert(db: Session, tr: AlertTracker, decision: DecisionOut, now_ts: float) -> dict | None:
    reasons = [r.model_dump() for r in decision.reasons]
    reason_codes = {r.code for r in decision.reasons}

    if tr.active_alert_id is not None:
        alert = db.get(Alert, tr.active_alert_id)
        if alert and alert.resolved_at is None:
            if alert.level == decision.level and reason_codes == tr.reason_set:
                return None  # dedupe identical active alert
            alert.level = decision.level
            alert.reasons_json = json.dumps(reasons)
            alert.display_msg = decision.msg
            alert.display_msg2 = decision.msg2
            alert.advice_en = decision.advice_en
            alert.advice_bn = decision.advice_bn
            db.commit()
            tr.reason_set = reason_codes
            return {"type": "alert", "action": "updated", "alert_id": alert.id, "device_id": decision.device_id, "level": alert.level, "msg": alert.display_msg}

    if (now_ts - tr.last_opened_ts) < settings.alert_cooldown_s and tr.level < 2:
        return None

    alert = Alert(
        device_id=decision.device_id,
        level=decision.level,
        reasons_json=json.dumps(reasons),
        display_msg=decision.msg,
        display_msg2=decision.msg2,
        advice_en=decision.advice_en,
        advice_bn=decision.advice_bn,
    )
    db.add(alert)
    db.commit()
    db.refresh(alert)
    tr.active_alert_id = alert.id
    tr.last_opened_ts = now_ts
    tr.reason_set = reason_codes
    return {
        "type": "alert",
        "action": "opened",
        "alert_id": alert.id,
        "device_id": decision.device_id,
        "level": alert.level,
        "msg": alert.display_msg,
        "msg2": alert.display_msg2,
        "advice_en": alert.advice_en,
        "advice_bn": alert.advice_bn,
    }


def _resolve_active_alert(db: Session, tr: AlertTracker) -> dict | None:
    if tr.active_alert_id is None:
        return None
    alert = db.get(Alert, tr.active_alert_id)
    tr.active_alert_id = None
    tr.reason_set.clear()
    if alert and alert.resolved_at is None:
        alert.resolved_at = datetime.now(timezone.utc)
        db.commit()
        return {"type": "alert", "action": "resolved", "alert_id": alert.id, "device_id": alert.device_id, "level": 0}
    return None
