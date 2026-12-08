import math
from dataclasses import dataclass, field


@dataclass
class EwmaState:
    mean: float = 0.0
    var: float = 0.0
    count: int = 0
    last_val: float = 0.0
    flat_count: int = 0

    def update(self, val: float, alpha: float = 0.2) -> tuple[float, bool]:
        if self.count == 0:
            self.mean = val
            self.var = 0.01
            self.last_val = val
            self.count = 1
            return 0.0, False

        diff = val - self.mean
        self.mean = alpha * val + (1.0 - alpha) * self.mean
        self.var = (1.0 - alpha) * self.var + alpha * (diff * diff)
        std = math.sqrt(max(self.var, 1e-4))
        z = abs(diff) / std

        if abs(val - self.last_val) < 1e-4:
            self.flat_count += 1
        else:
            self.flat_count = 0
        self.last_val = val
        self.count += 1
        return z, self.flat_count >= 30


@dataclass
class DeviceAnomalyTracker:
    ratio: EwmaState = field(default_factory=EwmaState)
    temp: EwmaState = field(default_factory=EwmaState)
    spike_ticks: int = 0


_anomaly_trackers: dict[str, DeviceAnomalyTracker] = {}


def reset_anomaly_trackers() -> None:
    _anomaly_trackers.clear()


def detect_anomalies(
    device_id: str,
    temp_c: float | None,
    hum_pct: float | None,
    ratio: float,
    drop_per_min: float,
) -> list[dict]:
    tr = _anomaly_trackers.setdefault(device_id, DeviceAnomalyTracker())
    anomalies: list[dict] = []

    if temp_c is None or hum_pct is None:
        anomalies.append({"code": "DHT_ERROR", "weight": 0.6, "detail": "DHT sensor reading unavailable"})
    else:
        if temp_c < -35.0 or temp_c > 75.0 or hum_pct < 0.0 or hum_pct > 100.0:
            anomalies.append({"code": "SENSOR_ANOMALY", "weight": 0.7, "detail": f"Out-of-range T={temp_c}C H={hum_pct}%"})
        else:
            z_t, flat_t = tr.temp.update(temp_c)
            if z_t > 4.5 and tr.temp.count > 10:
                anomalies.append({"code": "SENSOR_ANOMALY", "weight": 0.4, "detail": f"Sudden temp jump z={z_t:.1f}"})
            if flat_t:
                anomalies.append({"code": "SENSOR_ANOMALY", "weight": 0.3, "detail": "Temp sensor flatline"})

    z_r, _ = tr.ratio.update(ratio)
    # Short sharp drop that recovers quickly = door-open / hand-contamination spike
    if drop_per_min > 0.12 and z_r > 3.5 and tr.ratio.count > 8:
        tr.spike_ticks += 1
        if tr.spike_ticks <= 3:
            anomalies.append({"code": "DOOR_OPEN_SPIKE", "weight": 0.2, "detail": "Short gas spike; monitoring recovery"})
    else:
        tr.spike_ticks = 0

    return anomalies
