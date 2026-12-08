# AgriGuard Research Notes

## 1. Shelf-Life Model (Q10)
$$\text{rate}(t) = \frac{Q_{10}^{(T - 25)/10}}{\text{shelfRefH}} \times f_{\text{hum}} \times f_{\text{chill}} \times (1 + 2 \cdot f_{\text{gas}})$$

- `f_hum = 1.25` when `hum_pct >= hum_max`
- `f_chill = 1.20` when `temp_c < temp_min`
- `f_gas = clamp((ratio_warn - ratio) / (ratio_warn - ratio_crit), 0, 1)`

## 2. Sensor Limitations
- **DHT11:** ±2 °C, ±5 %RH. Firmware v4 abstracts `SensorDriver` so SHT31 or DHT22 can be swapped with a single class.
- **MQ135:** Sensitive to NH3, alcohol, CO2, smoke, and temperature/humidity drift. Always calibrate in clean air (`SW1` long press) and keep `MQ_VCC = 5.0` with a `10k + 20k` voltage divider on GPIO 34 if powered from 5V.

## 3. Retraining from Real Batches
1. Collect batch telemetry and record ground-truth outcomes (`good`, `spoiled`, `sold_early`) via `POST /api/v1/devices/{id}/batches/{batch_id}/outcome`.
2. Export dataset and run `python -m ml.train` with `synthetic=False` to register a real-data model version.
