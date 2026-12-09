# AgriGuard

Real-time cold-chain and food-spoilage monitoring system for farmers and small traders in Bangladesh (**Vegetables, Fruits, Grain, Milk/Liquid, Fish**).

## Structure
- `firmware/ColdChain_Monitor/ColdChain_Monitor.ino` — ESP32 Firmware v4.0.0
- `backend/` — FastAPI backend, Q10 + Anomaly + GBDT ML decision engine, WebSocket hub, device simulator, pytest suite
- `docs/` — [PROTOCOL.md](docs/PROTOCOL.md), [ARCHITECTURE.md](docs/ARCHITECTURE.md), [RESEARCH_NOTES.md](docs/RESEARCH_NOTES.md)

## Quick Start (Windows PowerShell)

### 1. Backend Setup & ML Training
```powershell
cd d:\AGRI_GUARD\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Generate synthetic crop dataset & train GBDT model
python -m ml.synth
python -m ml.train
python -m ml.evaluate

# Run all tests
pytest -v
```

### 2. Run Backend Server
```powershell
cd d:\AGRI_GUARD\backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
OpenAPI docs: `http://127.0.0.1:8000/docs` | Health: `http://127.0.0.1:8000/healthz`

### 3. Run Device Simulator (No Hardware Required)
```powershell
cd d:\AGRI_GUARD\backend
.\.venv\Scripts\Activate.ps1
python -m scripts.simulator --crop MILK --scenario heat_spike --steps 6
python -m scripts.simulator --crop GRAIN --scenario gas_spoilage --steps 8
```

### 4. Mobile App ("AgriGuard" - Expo Go)
```powershell
cd d:\AGRI_GUARD\mobile
npx expo start
```
- Scan the QR code with **Expo Go** on your phone (must be on the same Wi-Fi as your PC).
- If your router blocks LAN traffic, use: `npx expo start --tunnel`.
- In the app's **Settings** tab, set **Backend Server URL** to `http://<YOUR_PC_IPv4>:8000` (or set `EXPO_PUBLIC_API_URL` in `mobile/.env`).

### 5. ESP32 Firmware v4
Open `firmware/ColdChain_Monitor/ColdChain_Monitor.ino` in Arduino IDE (`ESP32 Dev Module`), install libraries:
- `U8g2` (>= 2.35), `DHT sensor library` (>= 1.4.6), `Adafruit Unified Sensor`, `ArduinoJson` (>= 7.0.0), `WebSockets` by Markus Sattler (>= 2.4.1).
