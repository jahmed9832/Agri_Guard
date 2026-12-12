import asyncio
import json
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse

from app.auth import authenticate_device, decode_token, get_current_user
from app.config import settings
from app.db import Base, SessionLocal, engine
from app.decision.predictor import predictor
from app.ingest import ingest_telemetry
from app.models import Command, Device, User
from app.presets import seed_presets
from app.routers import alerts, analytics, auth, batches, commands, devices, profiles, telemetry
from app.schemas import TelemetryIn
from app.ws_hub import ws_hub

logging.basicConfig(
    level=logging.INFO,
    format='{"ts":"%(asctime)s","level":"%(levelname)s","logger":"%(name)s","msg":"%(message)s"}',
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_presets(db)
    yield


app = FastAPI(title="AgriGuard API", version="1.0.0", lifespan=lifespan)

origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(devices.router)
app.include_router(telemetry.router)
app.include_router(commands.router)
app.include_router(alerts.router)
app.include_router(profiles.router)
app.include_router(analytics.router)
app.include_router(batches.router)


@app.get("/")
def root():
    return {
        "service": "AgriGuard API",
        "status": "ok",
        "model": predictor.model_name,
        "docs": "/docs",
        "health": "/healthz",
    }


@app.get("/healthz")
async def healthz():
    return {"status": "ok", "model": predictor.model_name, "synthetic": predictor.synthetic}


@app.get("/api/v1/model/info")
def model_info():
    return predictor.info()


@app.get("/api/v1/model/benchmark")
def model_benchmark():
    from pathlib import Path
    reg_root = Path(__file__).resolve().parents[1] / "ml" / "registry" / "gbdt_spoilage"
    files = sorted(reg_root.rglob("benchmark.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    if not files:
        return {"available": False}
    return {"available": True, **json.loads(files[0].read_text(encoding="utf-8"))}


@app.get("/api/v1/research/dataset.csv")
def export_research_dataset():
    from app.models import Batch, Telemetry
    with SessionLocal() as db:
        rows = db.query(Telemetry).order_by(Telemetry.ts.asc()).limit(10000).all()
        batches = {b.device_id: b for b in db.query(Batch).order_by(Batch.started_at.desc()).all()}
    lines = ["ts,device_id,profile,temp_c,hum_pct,dew_c,rs_kohm,ratio,drop_per_min,nh3_ppm,gas_conf,remaining_h,alert_level,batch_outcome"]
    for r in rows:
        b = batches.get(r.device_id)
        outcome = b.outcome if b and b.outcome else ""
        lines.append(
            f"{r.ts.isoformat()},{r.device_id},{r.profile_code},{r.temp_c},{r.hum_pct},{r.dew_c},{r.rs_kohm},{r.ratio},{r.drop_per_min},{r.nh3_ppm},{r.gas_conf},{r.remaining_h},{r.alert_level},{outcome}"
        )
    return PlainTextResponse("\n".join(lines), media_type="text/csv")


@app.post("/api/v1/model/reload")
def model_reload(model_spec: str | None = None, user: User = Depends(get_current_user)):
    ok = predictor.load_active_model(model_spec)
    return {"ok": ok, **predictor.info()}


def _auth_device_sync(dev_id: str, hdr_key: str | None) -> bool:
    with SessionLocal() as db:
        try:
            authenticate_device(db, dev_id, hdr_key)
            return True
        except Exception:
            return False


def _ack_cmd_sync(cmd_id: str, ok: bool, err: str | None) -> None:
    with SessionLocal() as db:
        cmd = db.get(Command, cmd_id)
        if cmd:
            cmd.state = "acked" if ok else "failed"
            cmd.acked_at = datetime.now(timezone.utc)
            cmd.error = err
            db.commit()


def _set_device_offline_sync(dev_id: str) -> None:
    with SessionLocal() as db:
        dev = db.get(Device, dev_id)
        if dev:
            dev.online = False
            db.commit()


@app.websocket("/ws/device")
async def ws_device(
    ws: WebSocket,
    id: str = Query(...),
    key: str | None = Query(default=None),
):
    hdr_key = ws.headers.get("x-device-key") or key
    if not await asyncio.to_thread(_auth_device_sync, id, hdr_key):
        await ws.close(code=4001)
        return

    await ws.accept()
    await ws_hub.register_device(id, ws)
    await ws_hub.broadcast_app(id, {"type": "device_online", "device_id": id, "online": True})

    try:
        while True:
            raw = await ws.receive_text()
            try:
                data = json.loads(raw)
                msg_type = data.get("type", "status")

                if msg_type == "ack":
                    cmd_id = data.get("cmd_id")
                    if cmd_id:
                        await asyncio.to_thread(_ack_cmd_sync, cmd_id, bool(data.get("ok", True)), data.get("error"))
                        await ws_hub.broadcast_app(
                            id,
                            {
                                "type": "command_update",
                                "device_id": id,
                                "cmd_id": cmd_id,
                                "state": "acked" if data.get("ok", True) else "failed",
                                "error": data.get("error"),
                            },
                        )
                elif msg_type == "status":
                    payload = TelemetryIn.model_validate(data)
                    with SessionLocal() as db:
                        dev = db.get(Device, id)
                        decision, queued = await ingest_telemetry(db, dev, payload)
                    await ws.send_text(decision.model_dump_json())
                    for c in queued:
                        await ws.send_text(json.dumps(c))
            except WebSocketDisconnect:
                raise
            except Exception as exc:
                logging.getLogger("agriguard.ws").warning("ws_device msg error for %s: %s", id, exc)
    except WebSocketDisconnect:
        pass
    finally:
        if await ws_hub.unregister_device(id, ws):
            await asyncio.to_thread(_set_device_offline_sync, id)
            await ws_hub.broadcast_app(id, {"type": "device_online", "device_id": id, "online": False})


@app.websocket("/ws/app")
async def ws_app(
    ws: WebSocket,
    token: str | None = Query(default=None),
    device_id: str | None = Query(default=None),
):
    if token:
        payload = decode_token(token)
        if not payload or "sub" not in payload:
            await ws.close(code=4001)
            return
    await ws.accept()
    sub = {device_id} if device_id else None
    await ws_hub.register_app(ws, sub)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        await ws_hub.unregister_app(ws)
