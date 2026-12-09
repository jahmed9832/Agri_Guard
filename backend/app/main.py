import json
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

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


@app.get("/healthz")
def healthz():
    return {"status": "ok", "model": predictor.model_name, "synthetic": predictor.synthetic}


@app.get("/api/v1/model/info")
def model_info():
    return predictor.info()


@app.post("/api/v1/model/reload")
def model_reload(model_spec: str | None = None, user: User = Depends(get_current_user)):
    ok = predictor.load_active_model(model_spec)
    return {"ok": ok, **predictor.info()}


@app.websocket("/ws/device")
async def ws_device(
    ws: WebSocket,
    id: str = Query(...),
    key: str | None = Query(default=None),
):
    hdr_key = ws.headers.get("x-device-key") or key
    with SessionLocal() as db:
        try:
            authenticate_device(db, id, hdr_key)
        except Exception:
            await ws.close(code=4001)
            return

    await ws.accept()
    await ws_hub.register_device(id, ws)
    await ws_hub.broadcast_app(id, {"type": "device_online", "device_id": id, "online": True})

    try:
        while True:
            raw = await ws.receive_text()
            data = json.loads(raw)
            msg_type = data.get("type", "status")

            if msg_type == "ack":
                cmd_id = data.get("cmd_id")
                if cmd_id:
                    with SessionLocal() as db:
                        cmd = db.get(Command, cmd_id)
                        if cmd:
                            cmd.state = "acked" if data.get("ok", True) else "failed"
                            cmd.acked_at = datetime.now(timezone.utc)
                            cmd.error = data.get("error")
                            db.commit()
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
        pass
    finally:
        await ws_hub.unregister_device(id)
        with SessionLocal() as db:
            dev = db.get(Device, id)
            if dev:
                dev.online = False
                db.commit()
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
