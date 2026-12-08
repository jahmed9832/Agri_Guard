import time

from app.decision.anomaly import reset_anomaly_trackers
from app.decision.baseline import compute_baseline_decision
from app.decision.predictor import Predictor
from app.presets import STANDARD_PRESETS
from app.schemas import TelemetryIn, TelemetryProfileIn, TelemetrySensorsIn, TelemetryShelfIn


def make_telemetry(
    crop_code: str,
    temp_c: float | None,
    hum_pct: float | None,
    ratio: float,
    drop: float = 0.0,
    gas_conf: float = 1.0,
    consumed_pct: float = 5.0,
    temp_base: float | None = None,
    temp_band: float = 3.0,
) -> TelemetryIn:
    p = next(x for x in STANDARD_PRESETS if x["code"] == crop_code)
    return TelemetryIn(
        id="CC-TEST01",
        seq=1,
        sensors=TelemetrySensorsIn(
            temp_c=temp_c,
            hum_pct=hum_pct,
            temp_base=temp_base,
            temp_band=temp_band,
            ratio=ratio,
            drop_per_min=drop,
            gas_confidence=gas_conf,
        ),
        profile=TelemetryProfileIn(
            idx=p["idx"],
            code=p["code"],
            name=p["name"],
            ratio_warn=p["ratio_warn"],
            ratio_crit=p["ratio_crit"],
            temp_max=p["temp_max"],
            temp_min=p["temp_min"],
            hum_max=p["hum_max"],
            shelf_ref_h=p["shelf_ref_h"],
            q10=p["q10"],
        ),
        shelf=TelemetryShelfIn(consumed_pct=consumed_pct, remaining_h=p["shelf_ref_h"]),
    )


def test_crops_normal_vs_risk():
    ts = int(time.time())
    # 1. Vegetables: normal vs heat + gas
    veg_ok = compute_baseline_decision(make_telemetry("VEG", 20.0, 75.0, 0.96), ts)
    assert veg_ok.level == 0 and veg_ok.msg == "ALL GOOD"

    veg_hot = compute_baseline_decision(make_telemetry("VEG", 33.0, 75.0, 0.95), ts)
    assert veg_hot.level == 1 and veg_hot.msg == "TOO HOT"

    # 2. Fruits: chill risk & gas crit
    fruit_chill = compute_baseline_decision(make_telemetry("FRUIT", 4.0, 70.0, 0.97), ts)
    assert fruit_chill.level == 1 and fruit_chill.msg == "TOO COLD"

    fruit_crit = compute_baseline_decision(make_telemetry("FRUIT", 29.0, 88.0, 0.60), ts)
    assert fruit_crit.level == 2 and fruit_crit.msg == "SPOILING!"

    # 3. Grain: high humidity mold risk (>65%)
    grain_ok = compute_baseline_decision(make_telemetry("GRAIN", 22.0, 50.0, 0.97), ts)
    assert grain_ok.level == 0

    grain_humid = compute_baseline_decision(make_telemetry("GRAIN", 22.0, 78.0, 0.97), ts)
    assert grain_humid.level == 1 and grain_humid.msg == "TOO HUMID"

    # 4. Milk / Liquid: strict temp_max = 10C
    milk_ok = compute_baseline_decision(make_telemetry("MILK", 5.0, 65.0, 0.98), ts)
    assert milk_ok.level == 0

    milk_hot = compute_baseline_decision(make_telemetry("MILK", 16.0, 65.0, 0.85), ts)
    assert milk_hot.level == 2  # gas_warn + temp_high -> CRIT


def test_provisional_quickstart_and_dht_error():
    ts = int(time.time())
    # Provisional mode (gas_conf=0.30) ignores mild ratio warn but keeps temp alert
    prov = compute_baseline_decision(make_telemetry("VEG", 31.0, 70.0, 0.80, gas_conf=0.30), ts)
    assert prov.level == 1
    assert all(r.code != "GAS_WARN" for r in prov.reasons)

    # DHT sensor failure
    dht_err = compute_baseline_decision(make_telemetry("VEG", None, None, 0.95), ts)
    assert dht_err.level == 1
    assert dht_err.msg == "SENSOR ERROR"


def test_predictor_safety_merge_and_fallback():
    reset_anomaly_trackers()
    pred = Predictor()
    ts = int(time.time())
    # Even with ML loaded, baseline CRIT must never be downgraded
    crit_t = make_telemetry("MILK", 18.0, 85.0, 0.55)
    dec = pred.predict(crit_t, ts)
    assert dec.level == 2

    # Fallback to baseline if invalid model spec requested
    ok = pred.load_active_model("nonexistent/0.0.0")
    assert ok is False
    assert pred.model_name == "baseline-1.0"


def test_calibrated_temp_baseline_and_shelf_msg():
    ts = int(time.time())
    # Calibrated at 26.0C (+/-3.0C): 27.5C is ALL GOOD with "Good ~..." msg2
    ok_dec = compute_baseline_decision(make_telemetry("MILK", 27.5, 65.0, 0.98, temp_base=26.0, temp_band=3.0), ts)
    assert ok_dec.level == 0
    assert ok_dec.msg == "ALL GOOD"
    assert ok_dec.msg2.startswith("Good ~")

    # Rising +4.0C above calibrated 26.0C -> TOO HOT
    hot_dec = compute_baseline_decision(make_telemetry("MILK", 30.0, 65.0, 0.98, temp_base=26.0, temp_band=3.0), ts)
    assert hot_dec.level == 1
    assert hot_dec.msg == "TOO HOT"

    # Dropping -4.0C below calibrated 26.0C -> TOO COLD
    cold_dec = compute_baseline_decision(make_telemetry("MILK", 22.0, 65.0, 0.98, temp_base=26.0, temp_band=3.0), ts)
    assert cold_dec.level == 1
    assert cold_dec.msg == "TOO COLD"
