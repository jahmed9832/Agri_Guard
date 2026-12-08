# AgriGuard Protocol Contract (v4.0)

Single source of truth for communication between **ESP32 Firmware v4**, **FastAPI Backend**, and **Mobile App / Simulator**.

---

## 1. Transports

| Link | Primary | Fallback | Auth |
|---|---|---|---|
| **Device -> Backend** | Outbound WebSocket `ws(s)://<host>/ws/device?id=<device_id>` | `POST /api/v1/ingest` (returns `{"commands":[...]}`) | Header `X-Device-Key: <key>` (or `?key=<key>`) |
| **App -> Backend** | REST `/api/v1/*` + WebSocket `/ws/app?token=<jwt>` | Local-direct mode | `Authorization: Bearer <jwt>` |
| **App -> Device (Local)** | AP `AgriGuard-XXXX` (`192.168.4.1`), REST + WS `:81` | — | `X-Device-Key` header or `"key"` field |

- Device WebSocket reconnects with exponential backoff (`1s -> 30s`) and sends heartbeat ping every `15s`.
- Telemetry interval: every `2s` (configurable `1–10s`) + immediately on any alert, profile, or control event.

---

## 2. Telemetry (Device -> Backend)

`type: "status"` JSON payload:

```json
{
  "type": "status",
  "event": "tick",
  "id": "CC-A1B2C3",
  "name": "AgriGuard-01",
  "fw": "4.0.0",
  "seq": 1234,
  "cfg_version": 3,
  "uptime_s": 420,
  "ts": 1760000000,
  "buffered": false,
  "boot_reason": "POWERON",
  "profile": {
    "idx": 0,
    "code": "VEG",
    "name": "LEAFY VEG",
    "ratio_warn": 0.85,
    "ratio_crit": 0.65,
    "temp_max": 28.0,
    "temp_min": 1.0,
    "hum_max": 90.0,
    "shelf_ref_h": 48.0,
    "q10": 2.5
  },
  "sensors": {
    "temp_c": 26.4,
    "hum_pct": 74.0,
    "dew_c": 21.4,
    "vout": 0.842,
    "rs_kohm": 112.4,
    "rs_base": 125.47,
    "ratio": 0.896,
    "drop_per_min": 0.012,
    "nh3_ppm": 6.2,
    "warmup_s": 0,
    "gas_confidence": 0.92
  },
  "shelf": {
    "consumed_pct": 14.2,
    "remaining_h": 38.5,
    "remaining_txt": "1d 14h",
    "speed_x": 1.15,
    "batch_s": 18000
  },
  "alert": {
    "level": 0,
    "text": "SAFE: OPTIMAL STATE",
    "muted": false,
    "reasons": []
  },
  "control": {
    "last_src": "MANUAL",
    "locked": false,
    "screen_on": true,
    "page": 0,
    "calibrating": false,
    "buzzer_en": true
  },
  "net": {
    "wifi": true,
    "rssi": -58,
    "ip": "192.168.1.42",
    "ap_ip": "192.168.4.1",
    "backend": 1,
    "app_clients": 0
  }
}
```

### Alert Levels & Reason Codes
- `level`: `0` (`FRESH`), `1` (`WARN` / `WATCH`), `2` (`CRIT` / `CRITICAL`).
- `reasons`: `GAS_CRIT`, `GAS_WARN`, `GAS_RISING_FAST`, `TEMP_HIGH`, `TEMP_LOW`, `HUMIDITY_HIGH`, `SHELF_CRIT`, `SHELF_WARN`, `DHT_ERROR`, `SENSOR_ANOMALY`, `DOOR_OPEN_SPIKE`.

---

## 3. Decision (Backend -> Device & App)

```json
{
  "type": "decision",
  "device_id": "CC-A1B2C3",
  "ts": 1760000000,
  "seq_ref": 1234,
  "cfg_version": 3,
  "level": 1,
  "risk": 0.48,
  "remaining_h": 18.5,
  "confidence": 0.87,
  "msg": "TOO HOT",
  "msg2": "Cool the cargo",
  "advice_en": "Temperature 30.2C exceeds 28.0C limit for LEAFY VEG. Move to shade or ice.",
  "advice_bn": "তাপমাত্রা ৩০.২°C পাতাযুক্ত সবজির সীমা ২৮.০°C ছাড়িয়েছে। ঠান্ডা জায়গায় সরান।",
  "reasons": [
    { "code": "TEMP_HIGH", "weight": 0.7, "detail": "30.2C > 28.0C max" }
  ],
  "model": "baseline-1.0",
  "model_kind": "rule+q10",
  "synthetic": false
}
```

- `msg`: max 14 ASCII chars, uppercase (OLED display).
- `msg2`: max 18 ASCII chars, plain ASCII (OLED display).
- Device ignores decisions older than `15s` or mismatched `cfg_version`, and a cloud decision can never lower a local `CRITICAL` (`level == 2`).

---

## 4. Commands (Backend / App -> Device) & Acks

Every command carries `"cmd_id"` (UUID string) when sent via backend:

```json
{
  "type": "command",
  "cmd_id": "550e8400-e29b-41d4-a716-446655440000",
  "cmd": "set_profile",
  "idx": 2
}
```

Supported `cmd` values:
`set_profile`, `set_profile_config`, `reset_profiles`, `get_profiles`, `mute`, `calibrate`, `new_batch`, `reset_peaks`, `lock`, `screen`, `page`, `test_alarm`, `set_settings`, `set_wifi`, `set_backend`, `reboot`.

Device replies with `ack`:
```json
{
  "type": "ack",
  "cmd_id": "550e8400-e29b-41d4-a716-446655440000",
  "ok": true,
  "error": null,
  "cfg_version": 4
}
```

Command queue states in backend: `queued -> sent -> acked | failed | expired` (TTL `60s`).

---

## 5. Config Sync

Device includes `"cfg_version"` in telemetry and `hello`. If the backend holds a newer `cfg_version`, it pushes:
```json
{
  "type": "config_sync",
  "cfg_version": 4,
  "profile": { ... },
  "settings": { ... }
}
```
