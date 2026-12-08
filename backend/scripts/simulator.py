"""AgriGuard Device Simulator (no hardware needed).

Emulates ESP32 Firmware v4 over /ws/device with scenarios:
normal, heat_spike, gas_spoilage, door_spike, sensor_fail, offline_replay.
"""
import argparse
import asyncio
import json
import time

import websockets

from app.presets import STANDARD_PRESETS


def build_status(
    device_id: str,
    seq: int,
    profile: dict,
    temp_c: float | None,
    hum_pct: float | None,
    ratio: float,
    drop_per_min: float = 0.0,
    gas_conf: float = 1.0,
    consumed_pct: float = 5.0,
    buffered: bool = False,
) -> dict:
    return {
        "type": "status",
        "event": "tick",
        "id": device_id,
        "name": f"Sim-{device_id[-4:]}",
        "fw": "4.0.0",
        "seq": seq,
        "cfg_version": 1,
        "uptime_s": seq * 2,
        "ts": int(time.time()),
        "buffered": buffered,
        "boot_reason": "POWERON",
        "profile": {
            "idx": profile["idx"],
            "code": profile["code"],
            "name": profile["name"],
            "ratio_warn": profile["ratio_warn"],
            "ratio_crit": profile["ratio_crit"],
            "temp_max": profile["temp_max"],
            "temp_min": profile["temp_min"],
            "hum_max": profile["hum_max"],
            "shelf_ref_h": profile["shelf_ref_h"],
            "q10": profile["q10"],
        },
        "sensors": {
            "temp_c": temp_c,
            "hum_pct": hum_pct,
            "dew_c": 18.0 if temp_c is not None else None,
            "vout": 0.85,
            "rs_kohm": round(125.0 * ratio, 2),
            "rs_base": 125.0,
            "ratio": round(ratio, 3),
            "drop_per_min": round(drop_per_min, 4),
            "nh3_ppm": round(max(1.0, 102.2 * ((max(ratio, 0.25) * 3.6) ** -2.473)), 1),
            "warmup_s": 0,
            "gas_confidence": gas_conf,
        },
        "shelf": {
            "consumed_pct": consumed_pct,
            "remaining_h": round(profile["shelf_ref_h"] * (1.0 - consumed_pct / 100.0), 2),
            "remaining_txt": "1d 12h",
            "speed_x": 1.0,
            "batch_s": seq * 2,
        },
        "alert": {"level": 0, "text": "ALL GOOD", "sub": "Cargo is fresh", "muted": False, "reasons": []},
        "control": {"last_src": "MANUAL", "locked": False, "screen_on": True, "page": 0, "calibrating": False, "buzzer_en": True},
        "net": {"wifi": True, "rssi": -55, "ip": "127.0.0.1", "ap_ip": "192.168.4.1", "backend": 1, "app_clients": 0},
    }


async def run_simulator(url: str, device_id: str, key: str, crop: str, scenario: str, steps: int) -> None:
    profile = next((p for p in STANDARD_PRESETS if p["code"] == crop.upper()), STANDARD_PRESETS[0])
    ws_url = f"{url.rstrip('/')}/ws/device?id={device_id}&key={key}"
    async with websockets.connect(ws_url) as ws:
        print(f"Connected {device_id} ({profile['code']}) scenario={scenario}")
        for seq in range(1, steps + 1):
            temp = (profile["temp_min"] + profile["temp_max"]) / 2.0
            hum = profile["hum_max"] - 10.0
            ratio = 0.98
            drop = 0.0
            buffered = False

            if scenario == "heat_spike" and seq >= 3:
                temp = profile["temp_max"] + 5.5
            elif scenario == "gas_spoilage":
                ratio = max(0.50, 0.96 - seq * 0.04)
                drop = 0.09
            elif scenario == "door_spike" and seq in (3, 4):
                ratio = 0.78
                drop = 0.16
            elif scenario == "sensor_fail" and seq >= 3:
                temp, hum = None, None
            elif scenario == "offline_replay" and seq <= 3:
                buffered = True

            msg = build_status(device_id, seq, profile, temp, hum, ratio, drop_per_min=drop, buffered=buffered)
            await ws.send(json.dumps(msg))
            reply = json.loads(await ws.recv())
            if reply.get("type") == "command":
                await ws.send(json.dumps({"type": "ack", "cmd_id": reply["cmd_id"], "ok": True, "error": None, "cfg_version": 1}))
                print(f"[seq={seq}] acked cmd {reply.get('cmd')}")
            else:
                print(f"[seq={seq}] decision level={reply.get('level')} risk={reply.get('risk')} msg={reply.get('msg')} ({reply.get('model')})")
            await asyncio.sleep(0.2 if buffered else 1.0)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="ws://127.0.0.1:8000")
    ap.add_argument("--id", default="CC-SIM001")
    ap.add_argument("--key", default="change-me-123")
    ap.add_argument("--crop", default="VEG")
    ap.add_argument("--scenario", default="heat_spike", choices=["normal", "heat_spike", "gas_spoilage", "door_spike", "sensor_fail", "offline_replay"])
    ap.add_argument("--steps", type=int, default=8)
    args = ap.parse_args()
    asyncio.run(run_simulator(args.url, args.id, args.key, args.crop, args.scenario, args.steps))
