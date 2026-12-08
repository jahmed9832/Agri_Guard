"""Generate clearly-labelled SYNTHETIC training data for AgriGuard pipeline testing.

Covers vegetables, fruits, grain, milk/liquid, fish, tomato, mango across normal,
heat-spike, chill, high-humidity, gas-spoilage, and door-open spike scenarios.
"""
import csv
from pathlib import Path

import numpy as np

from app.presets import STANDARD_PRESETS
from ml.features import FEATURE_NAMES, build_feature_row

SYNTH_CSV = Path(__file__).resolve().parent / "synthetic_samples.csv"


def generate_synthetic_dataset(samples_per_crop: int = 400, seed: int = 42, out_path: Path = SYNTH_CSV) -> Path:
    rng = np.random.default_rng(seed)
    rows: list[list] = []

    for preset in STANDARD_PRESETS:
        if preset["code"] == "CUSTOM":
            continue
        t_min, t_max = preset["temp_min"], preset["temp_max"]
        h_max = preset["hum_max"]
        r_warn, r_crit = preset["ratio_warn"], preset["ratio_crit"]
        shelf_ref_h, q10 = preset["shelf_ref_h"], preset["q10"]
        cat = preset["category"]

        for i in range(samples_per_crop):
            scenario = i % 5
            gas_conf = float(rng.uniform(0.55, 1.0))
            consumed = float(rng.uniform(0.0, 0.75))
            drop = float(rng.uniform(-0.01, 0.03))

            if scenario == 0:  # Normal safe range
                temp = float(rng.uniform(t_min + 1.0, t_max - 1.5))
                hum = float(rng.uniform(max(30.0, preset["hum_min"]), h_max - 5.0))
                ratio = float(rng.uniform(r_warn + 0.03, 1.05))
            elif scenario == 1:  # Heat / chill excursion
                if rng.random() < 0.8:
                    temp = float(rng.uniform(t_max + 0.8, t_max + 12.0))
                else:
                    temp = float(rng.uniform(t_min - 6.0, t_min - 0.5))
                hum = float(rng.uniform(45.0, h_max + 6.0))
                ratio = float(rng.uniform(r_warn - 0.02, 1.02))
            elif scenario == 2:  # High humidity (mold / moisture risk)
                temp = float(rng.uniform(t_min + 1.0, t_max + 2.0))
                hum = float(rng.uniform(h_max + 1.0, min(99.0, h_max + 18.0)))
                ratio = float(rng.uniform(r_warn - 0.03, 1.00))
            elif scenario == 3:  # Gas spoilage (early or critical)
                temp = float(rng.uniform(t_min + 2.0, t_max + 6.0))
                hum = float(rng.uniform(55.0, h_max + 5.0))
                ratio = float(rng.uniform(0.45, r_warn - 0.01))
                drop = float(rng.uniform(0.03, 0.16))
                consumed = float(rng.uniform(0.35, 0.95))
            else:  # Combined climate + gas or shelf end
                temp = float(rng.uniform(t_max + 1.0, t_max + 10.0))
                hum = float(rng.uniform(h_max, 98.0))
                ratio = float(rng.uniform(0.42, r_crit + 0.10))
                drop = float(rng.uniform(0.05, 0.20))
                consumed = float(rng.uniform(0.60, 0.98))

            nh3 = float(np.clip(102.2 * ((max(ratio, 0.25) * 3.6) ** -2.473), 0.0, 999.0))

            # Ground-truth Q10 + threshold label
            gas_frac = float(np.clip((r_warn - ratio) / max(r_warn - r_crit, 0.05), 0.0, 1.0))
            f = q10 ** ((temp - 25.0) / 10.0)
            if hum >= h_max:
                f *= 1.25
            if temp < t_min:
                f *= 1.20
            f *= 1.0 + 2.0 * gas_frac
            rate = f / max(shelf_ref_h, 0.5)
            eff_consumed = max(consumed, gas_frac * 0.9)
            rem_h = float(min(9999.0, (1.0 - eff_consumed) / max(rate, 1e-5)))

            gas_any = ratio < r_warn
            climate_bad = (temp > t_max) or (hum >= h_max)
            if ratio < r_crit or eff_consumed >= 0.90 or (gas_any and climate_bad):
                label = 2
            elif gas_any or (temp > t_max) or (temp < t_min) or (hum >= h_max) or (drop > 0.08 and ratio < 0.95) or eff_consumed >= 0.70:
                label = 1
            else:
                label = 0

            feat = build_feature_row(
                temp, hum, ratio, drop, nh3, gas_conf, eff_consumed,
                t_max, t_min, h_max, r_warn, q10, shelf_ref_h, cat,
            )
            rows.append([preset["code"], *feat, label, round(rem_h, 3), True])

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["crop_code", *FEATURE_NAMES, "label", "remaining_h", "synthetic"])
        w.writerows(rows)
    return out_path


if __name__ == "__main__":
    p = generate_synthetic_dataset()
    print(f"Generated synthetic dataset at {p}")
