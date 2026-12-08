# AgriGuard Architecture

```mermaid
flowchart LR
  ESP["ESP32 Firmware v4 (MQ135 + DHT11 + OLED)"] -->|"WS /ws/device (primary) or HTTP POST /api/v1/ingest"| API["FastAPI Backend"]
  API -->|"Decision + Commands"| ESP
  API --> DB["SQLite / PostgreSQL"]
  API --> ML["Decision Engine: Q10 Baseline + Anomaly + GBDT ML"]
  API <-->|"REST /api/v1 + WS /ws/app"| APP["Mobile App / Dashboard"]
  SIM["Device Simulator (simulator.py)"] -->|"WS /ws/device"| API
```

## Key Design Decisions
- **Offline Safety:** ESP32 runs the Q10 + threshold engine locally. Cloud decisions can raise or add reasons, never silence a local `CRITICAL`.
- **Fast Start:** Firmware v4 reads sensors at boot and enters a 30s provisional gas mode (`gas_confidence` 0.25 -> 1.0) instead of blocking for 180s.
- **Pluggable ML:** `Predictor` always runs `baseline-1.0` (`rule+q10`) and optionally overlays `gbdt_spoilage` from `ml/registry/`.
