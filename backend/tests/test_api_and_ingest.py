import os
import tempfile

# Use an isolated temporary SQLite database for tests
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["AGRIGUARD_DATABASE_URL"] = f"sqlite:///{_tmp_db.name}"

from fastapi.testclient import TestClient  # noqa: E402

from app.alerts import reset_alert_trackers  # noqa: E402
from app.main import app  # noqa: E402


def test_health_and_auth_and_ingest_lifecycle():
    reset_alert_trackers()
    with TestClient(app) as client:
        r = client.get("/healthz")
        assert r.status_code == 200
        assert r.json()["status"] == "ok"

        # Register & login
        reg = client.post(
            "/api/v1/auth/register",
            json={"email": "farmer@agriguard.bd", "name": "Karim", "password": "secret123", "language": "bn"},
        )
        assert reg.status_code == 201
        token = reg.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # Check presets include VEG, FRUIT, GRAIN, MILK, FISH
        profs = client.get("/api/v1/profiles", headers=headers)
        assert profs.status_code == 200
        codes = {p["code"] for p in profs.json()}
        assert {"VEG", "FRUIT", "GRAIN", "MILK", "FISH"}.issubset(codes)

        # Claim device
        claim = client.post("/api/v1/devices/claim", json={"device_id": "CC-TEST99", "name": "Truck-01"}, headers=headers)
        assert claim.status_code == 200

        # Ingest 4 hot samples to trigger alert escalation (ESCALATE_S=3)
        for seq in range(1, 5):
            ing = client.post(
                "/api/v1/ingest",
                headers={"X-Device-Key": "change-me-123"},
                json={
                    "id": "CC-TEST99",
                    "seq": seq,
                    "profile": {"idx": 3, "code": "MILK", "name": "MILK/LIQUID", "ratio_warn": 0.90, "ratio_crit": 0.72, "temp_max": 10.0, "temp_min": 1.0, "hum_max": 80.0, "shelf_ref_h": 5.0, "q10": 3.0},
                    "sensors": {"temp_c": 18.0, "hum_pct": 70.0, "ratio": 0.85, "gas_confidence": 1.0},
                },
            )
            assert ing.status_code == 200
            assert ing.json()["decision"]["level"] == 2

        # Verify alert opened and can be acked
        alerts = client.get("/api/v1/alerts?device_id=CC-TEST99&active_only=true", headers=headers)
        assert alerts.status_code == 200
        assert len(alerts.json()) == 1
        alert_id = alerts.json()[0]["id"]
        ack = client.post(f"/api/v1/alerts/{alert_id}/ack", headers=headers)
        assert ack.status_code == 200

        # Queue a command & check state
        cmd = client.post("/api/v1/devices/CC-TEST99/commands", json={"cmd": "mute", "value": True}, headers=headers)
        assert cmd.status_code == 200
        assert cmd.json()["state"] == "queued"

        # Analytics & CSV export
        ana = client.get("/api/v1/devices/CC-TEST99/analytics", headers=headers)
        assert ana.status_code == 200
        assert ana.json()["samples"] >= 4

        csv_res = client.get("/api/v1/devices/CC-TEST99/export.csv", headers=headers)
        assert csv_res.status_code == 200
        assert "MILK" in csv_res.text

        # Target storage recommendation & mode activation
        rec = client.get("/api/v1/profiles/VEG/target-storage?days=4", headers=headers)
        assert rec.status_code == 200
        assert rec.json()["feasible"] is True
        assert rec.json()["recommended_temp_c"] < 25.0

        sm = client.post(
            "/api/v1/devices/CC-TEST99/storage-mode",
            json={"crop_code": "VEG", "target_days": 4, "activate": True},
            headers=headers,
        )
        assert sm.status_code == 200
        assert sm.json()["ok"] is True

        ses = client.post(
            "/api/v1/devices/CC-TEST99/session",
            json={"crop_code": "FRUIT", "target_days": 5, "require_calibration": True},
            headers=headers,
        )
        assert ses.status_code == 200
        assert ses.json()["ok"] is True
        assert "BTN2" in ses.json()["prompt"]


def test_websocket_device_and_app_flow():
    reset_alert_trackers()
    with TestClient(app) as client:
        login = client.post("/api/v1/auth/login", json={"email": "farmer@agriguard.bd", "password": "secret123"})
        token = login.json()["access_token"]

        with client.websocket_connect(f"/ws/app?token={token}&device_id=CC-WS01") as app_ws:
            with client.websocket_connect("/ws/device?id=CC-WS01&key=change-me-123") as dev_ws:
                online_evt = app_ws.receive_json()
                assert online_evt["type"] == "device_online" and online_evt["online"] is True

                dev_ws.send_json({
                    "type": "status",
                    "id": "CC-WS01",
                    "seq": 10,
                    "profile": {"idx": 2, "code": "GRAIN", "name": "GRAIN/PULSE", "ratio_warn": 0.86, "ratio_crit": 0.68, "temp_max": 30.0, "temp_min": 5.0, "hum_max": 65.0, "shelf_ref_h": 720.0, "q10": 1.8},
                    "sensors": {"temp_c": 26.0, "hum_pct": 80.0, "ratio": 0.96, "gas_confidence": 1.0},
                })
                dec = dev_ws.receive_json()
                assert dec["type"] == "decision"
                assert dec["level"] == 1
                assert dec["msg"] == "TOO HUMID"
