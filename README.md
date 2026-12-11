# AgriGuard — Real-Time IoT & AI Cold-Chain Spoilage Monitoring System

**AgriGuard** is a full-stack, real-time cold-chain and post-harvest spoilage monitoring system designed for farmers, aggregators, and small traders in Bangladesh across four core commodity categories: **Vegetables (`VEG`)**, **Fruits (`FRUIT`)**, **Milk/Liquid (`MILK`)**, and **Grain (`GRAIN`)**.

It integrates **ESP32 edge hardware**, a **FastAPI + Multi-Sensor ML backend**, and a **bilingual (Bangla + English) Expo React Native mobile app** with sub-second WebSocket synchronization, offline store-and-forward resilience, and built-in research benchmarking.

> 📄 **Research Paper:** [AgriGuard_Research_Paper.pdf](docs/AgriGuard_Research_Paper.pdf) — *"AgriGuard: Sensing Spoilage Before It Shows. A Calibration-Aware, Offline-Resilient IoT and Physics-Informed Learning Framework for Post-Harvest Cold Chains"*

---

## 1. Core Purpose & Problem Statement

In developing agricultural supply chains, up to 20–35% of perishable produce is lost between harvest and retail due to unmonitored temperature excursions, excess humidity (condensation/mold), and delayed spoilage detection. Existing low-cost monitors either:
1. Trigger noisy false alarms on power-on or room-temperature variations,
2. Rely solely on temperature thresholds while ignoring spoilage VOC gases and humidity, or
3. Lose telemetry completely when cellular/Wi-Fi connectivity drops during rural transport.

**AgriGuard** solves these problems by combining **dynamic room-baseline calibration**, **physics-informed Q10 shelf-life modeling**, **multi-sensor ML fusion (Temperature + Humidity + Dew Point + MQ135 Gas Ratio & Drop Rate)**, and **offline-first edge alerting**.

---

## 2. Research Gaps Addressed

| Research Gap in Existing Literature / Systems | AgriGuard's Solution |
|---|---|
| **MQ135 3-minute heater warm-up blind spot** | **Quick-Start Provisional Mode:** Persists clean-air `R0` and `rsCalibratedRef` in NVS flash, streams readings in `<= 3 s`, tracks `gas_confidence` (`0.25 -> 1.0`), and enables provisional sudden gas-drop detection (`8–18 s`) without ever blocking temperature/humidity or sensor-fault alerts. |
| **Fixed-threshold false alarms at ambient room temp** | **Dynamic Room Baseline Calibration + Boot Grace:** Guided boot flow (`Crop Menu -> BTN2 Room Calibration`) captures ambient `tempBase` (capped by `effTempMax = min(p.tempMax, tempBase + band)`) and clean-air `R0`, suppresses boot transients for `8 s`, detects disconnected DHT11/MQ135 (`R_SENSOR`), and limits buzzer takeover to `5 s` per alert (`60 s` CRIT reminder). |
| **Slow moving-average gas lag & stuck alarms** | **Fast-Attack EMA (`2 Hz`) + Hysteresis:** Uses asymmetric EMA (`alpha = 0.65` on spike, `0.45` on recovery) with `3-tick (1.5 s)` escalation and `4-tick (2.0 s)` hysteresis recovery (`0.5 °C / 2% / 0.02` band) without permanently latching shelf-life consumption. |
| **Temp-only Arrhenius models ignore humidity & VOCs** | **Multi-Sensor Fusion Engine:** Combines Q10 thermal decay, humidity/chill multipliers, EWMA anomaly detection, and `GradientBoosting` / `RandomForest` models (`gbdt_spoilage-1.2.0-synth`) to predict **Remaining Shelf-Life (hours)** and **Spoilage Risk Score (0–100%)**. |
| **Data loss on rural highways / offline markets** | **Store-and-Forward + Local Direct Mode:** ESP32 uses `fsMutex`-protected `LittleFS` segment rotation (`/offline_buf.ndjson` + `/offline_buf_prev.ndjson`) with offset-streaming replay (`buffered: true`) and idempotent `(device_id, ts)` backend deduplication. Local AP (`AgriGuard-XXXX`, `192.168.4.1`) enables direct app control offline. |
| **Lack of labelled post-harvest spoilage datasets** | **Research Dataset & Benchmark Pipeline:** Built-in batch outcome labelling (`good`, `spoiled`, `sold_early`), `GET /api/v1/research/dataset.csv` export, and `GET /api/v1/model/benchmark` comparing Baseline vs. RF vs. Proposed GBDT. |

---

## 3. System Architecture

```mermaid
flowchart LR
  ESP["ESP32 Edge Node\n(MQ135 + DHT11/22 + SH1106 OLED)"] -->|"WSS /ws/device (primary)\nor POST /api/v1/ingest (fallback)"| API["FastAPI Backend\n(SQLite / PostgreSQL)"]
  ESP -.->|"Offline: LittleFS Ring Buffer\n& Local AP 192.168.4.1:81"| APP
  API -->|"Real-time Decisions & Commands"| ESP
  API --> ML["Decision Engine\nQ10 Baseline + EWMA Anomaly + GBDT ML"]
  API <-->|"REST /api/v1 + WS /ws/app"| APP["AgriGuard Mobile App\n(Expo Go, Bangla + English)"]
```

---

## 4. Hardware Components & Pin Map

| Component | Pin / Interface | Purpose & Research Notes |
|---|---|---|
| **ESP32 Dev Module** | Dual-core MCU + Wi-Fi | Runs local Q10 + alert engine (Core 1) and async HTTP/WS sync (Core 0). |
| **MQ135 Gas Sensor** | `GPIO 34` (ADC1) | Detects NH3/VOC spoilage gases with T/H compensation & drift tracking. *(If powered at 5V, use a `10k + 20k` voltage divider on AO; never feed 5V directly to GPIO 34.)* |
| **DHT11 / DHT22** | `GPIO 4` | Abstracted via `SensorDriver` (`#define CLIMATE_SENSOR_TYPE DHT11` — switchable to `DHT22` in 1 line). |
| **1.3" OLED (SH1106)** | I2C (`SDA 21`, `SCL 22`) | Boot Crop Menu -> Calibration Prompt -> 2 clean pages (`HOME`, `DETAIL`) + auto `ALERT` screen. |
| **BTN1 (Nav / Select)** | `GPIO 25` | Short: Page / Dismiss Alert / Menu Next • Long: Select Crop Profile |
| **BTN2 (Calib / Mute)** | `GPIO 26` | Short: Confirm Crop / Mute Buzzer • Long: Calibrate Room Temp + Clean-Air Gas |
| **BTN3 (Display / Reset)** | `GPIO 27` | Short: OLED Display ON/OFF • Long: Reset Session Peaks |
| **Status LEDs & Buzzer** | `R:18, Y:17, G:19, BUZ:23` | Visual + audio alert patterns synced with OLED. |
| **Battery Monitor (Optional)** | `GPIO 35` (ADC1) | `100k + 100k` divider reports `vbat_v` and `battery_pct` when connected. |

---

## 5. Key Features by Layer

### A. ESP32 Firmware v4 ([ColdChain_Monitor.ino](firmware/ColdChain_Monitor/ColdChain_Monitor.ino))
- **Fast Boot & Crisp Logo (`<= 3 s`):** `36×36` Shield+Leaf OLED splash -> Crop Selection Menu (`menuSel`) -> Room T&Gas Calibration Prompt -> Live Monitor (`GAS OFF` shown until calibrated).
- **Fail-Safe Reliability:** `8 s` boot grace, `30 s` MQ135 + `8 s` DHT11 fault detection (`R_SENSOR`), `15 s` hardware task watchdog (`esp_task_wdt`), and Core 0 / Core 1 mutex-isolated `12-slot` TX + `4-slot` RX ring queues.
- **2 Hz Gas & Alert Loop:** Fast-attack EMA detects sudden gas spikes in `~1.5 s` and clears with `2.0 s` hysteresis; `5 s` auto-mute with `60 s` persistent CRIT reminder.
- **In-App Wi-Fi & Backend Provisioning:** Credentials saved in NVS flash (no hardcoded Wi-Fi secrets in source); dual-path provisioning via Local AP (`192.168.4.1`) or Render Cloud.

### B. FastAPI Backend & ML Engine ([backend/](backend/))
- **4 Crop Presets ([presets.py](backend/app/presets.py)):**
  - `VEG` (Vegetable): `1–28 °C`, `Hum < 90%`, `Ratio 0.85 / 0.65`, `ShelfRef 48 h`, `Q10 2.5`
  - `FRUIT` (Fruits): `8–26 °C`, `Hum < 82%`, `Ratio 0.88 / 0.68`, `ShelfRef 96 h`, `Q10 2.3`
  - `MILK` (Milk/Liquid): `1–10 °C`, `Hum < 80%`, `Ratio 0.90 / 0.72`, `ShelfRef 5 h`, `Q10 3.0`
  - `GRAIN` (Grain): `5–30 °C`, `Hum < 65%`, `Ratio 0.86 / 0.68`, `ShelfRef 720 h`, `Q10 1.8`
- **Target Storage Duration Calculator:** `GET /api/v1/profiles/{code}/target-storage?days=N` computes ideal Temperature, Humidity, and Gas limits via Q10 inversion; `POST /api/v1/devices/{id}/storage-mode` auto-calibrates the ESP32 to that ideal environment.
- **Alert Lifecycle & Command Queue:** Hysteresis + cooldown (`15 s`) + deduplication, plus `queued -> sent -> acked | failed | expired` command tracking.
- **Research Endpoints:** `GET /api/v1/model/benchmark` and `GET /api/v1/research/dataset.csv`.

### C. Evaluation Metrics (Baseline vs. Proposed — `1.2.0-synth`)
Evaluated on `8,000` synthetic multi-crop samples (`2,000` per crop, 80/20 split, clearly marked `synthetic: true` in [metadata.json](backend/ml/registry/gbdt_spoilage/1.2.0-synth/metadata.json) & [MODEL_CARD.md](backend/ml/MODEL_CARD.md)):

| Model | Accuracy | Macro-F1 | False Alarm Rate | MAE (h) | RMSE (h) | $R^2$ |
|---|---:|---:|---:|---:|---:|---:|
| **Baseline (Arrhenius Temp-Only)** | `64.19%` | `0.6277` | `0.0000` | `26.232` | `72.425` | `0.9277` |
| **Random Forest Fusion** | `99.94%` | `0.9995` | `0.0000` | `8.982` | `27.582` | `0.9895` |
| **Proposed GBDT Multi-Sensor Fusion** | **`99.88%`** | **`0.9990`** | **`0.0000`** | **`5.224`** | **`15.205`** | **`0.9968`** |

### D. Mobile App ([mobile/](mobile/))
- **Custom SVG Logo & Animated Splash Screen** with zero-login guest auto-connect (`/api/v1/auth/guest`) and auto-paired `CC-20FB3F` device.
- **Full-Screen Live Home Dashboard:** `ShelfRing`, Risk %, Temperature, Humidity, Dew Point, Gas Ratio, Live `ThresholdChart`, and Quick Actions (`Calibrate`, `Mute`, `Connect / Wi-Fi`).
- **Device Detail Tabs:** `Live`, `Analysis` (`1h/6h/24h/7d` charts + `"Why this decision?"` + CSV export), `Control` (Ideal Storage Mode + Threshold Sliders + Wi-Fi/Backend URL switcher), and `Alerts`.
- **Bilingual & Responsive:** Defaults to **English** with pure **Bangla** toggle (keeping `AgriGuard` brand header), Dark/Light themes, `KeyboardAvoidingView`, and `SafeAreaInsets` support for Android APKs.

---

## 6. Repository Structure

```
Agri_Guard/
├── README.md
├── render.yaml                         # 1-click Render cloud deployment blueprint
├── docker-compose.yml                  # PostgreSQL + FastAPI backend
├── firmware/ColdChain_Monitor/
│   └── ColdChain_Monitor.ino           # ESP32 Firmware v4.0.0
├── backend/
│   ├── app/                            # FastAPI, WebSocket hub, decision engine, routers
│   ├── ml/                             # synth.py, train.py, evaluate.py, registry/, MODEL_CARD.md
│   ├── scripts/simulator.py            # Hardware-free device emulator
│   └── tests/                          # pytest suite
├── mobile/                             # Expo Router TypeScript app (Expo Go ready)
└── docs/                               # PROTOCOL.md, ARCHITECTURE.md, AgriGuard_Research_Paper.pdf
```

---

## 7. Quick Start (Windows PowerShell)

### 1. Backend & Tests
```powershell
cd d:\AGRI_GUARD\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Run ML pipeline & tests
python -m ml.synth
python -m ml.train
python -m ml.evaluate
pytest -v

# Start server on LAN
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 2. Mobile App (Expo Go)
```powershell
cd d:\AGRI_GUARD\mobile
npx expo start
```
Scan the QR code in **Expo Go** (phone & PC on same Wi-Fi, or use `npx expo start --tunnel`).

### 3. Hardware-Free Device Simulator
```powershell
cd d:\AGRI_GUARD\backend
.\.venv\Scripts\Activate.ps1
python -m scripts.simulator --crop MILK --scenario heat_spike --steps 6
```

### 4. Cloud Deployment (Render + Supabase PostgreSQL)
Live API: `https://agriguard-api-g7aq.onrender.com` (Blueprint `render.yaml` trains `gbdt_spoilage-1.2.0-synth` during build and connects to Supabase PostgreSQL via `AGRIGUARD_DATABASE_URL`).

---

## 8. Limitations & Future Work
1. **Synthetic Pre-training:** Current ML weights (`1.2.0-synth`) are trained on synthetic Q10 scenarios and are **not validated for food-safety decisions** until retrained on real lab/field batch outcomes (`ml/train.py`).
2. **Sensor Tolerance:** DHT11 has `±2 °C / ±5 %RH` accuracy; upgrading to DHT22 or SHT31 with a 3D-printed thermally isolated MQ135 baffle chamber is recommended for field trials.
3. **Production Push Notifications:** Remote Android push notifications require an EAS development/production build (local notifications + WebSocket alerts work inside Expo Go).
