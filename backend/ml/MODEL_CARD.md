# AgriGuard Spoilage & Risk Model Card

## Model Overview
- **Name:** `gbdt_spoilage` (`1.0.0-synth`) + deterministic `baseline-1.0` (`rule+q10`)
- **Synthetic Flag:** `synthetic = true` (current shipped model is trained on synthetic Q10 + threshold scenarios for pipeline verification only).
- **Tasks:**
  1. 3-class risk classification (`0 = FRESH`, `1 = WARN`, `2 = CRITICAL`)
  2. Remaining shelf-life regression (`remaining_h`)

## Crop Coverage
Standard profiles included for Bangladesh cold-chain & storage:
- **Vegetables:** `VEG` (Leafy Veg), `TOMATO`
- **Fruits:** `FRUIT` (Mixed Fruits), `MANGO`
- **Grain:** `GRAIN` (Grain / Rice / Pulses)
- **Milk / Liquid:** `MILK` (Milk / Dairy / Liquid)
- **Fish:** `FISH`

## Known Limitations (Honest Constraints)
1. **Not validated for food-safety decisions:** Do not use as the sole determinant for human consumption safety.
2. **Sensor accuracy:** DHT11 has +-2 C and +-5 %RH tolerance. MQ135 is cross-sensitive to temperature, humidity, alcohol, CO2, and NH3/VOCs.
3. **Synthetic training data:** Real-world accuracy requires labelled batch outcomes collected via `POST /api/v1/devices/{id}/batches/{batch_id}/outcome` and retraining via `ml/train.py`.
4. **Safety invariant:** The predictor's safety merge guarantees that an ML model can never downgrade a deterministic `CRITICAL` (`level = 2`) alert.
