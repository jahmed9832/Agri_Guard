from app.schemas import DecisionOut, ReasonOut, TelemetryIn

ADVICE_MAP = {
    "GAS_CRIT": (
        "SPOILING!",
        "Check cargo now",
        "High spoilage gas detected. Separate affected items and cool immediately.",
        "উচ্চ পচনশীল গ্যাস শনাক্ত হয়েছে। নষ্ট অংশ আলাদা করে দ্রুত ঠান্ডা করুন।",
    ),
    "SHELF_CRIT": (
        "LIFE ENDING",
        "Sell or use now",
        "Estimated shelf life is nearly exhausted. Sell, process, or consume immediately.",
        "সংরক্ষণের সময় প্রায় শেষ। দ্রুত বিক্রি বা ব্যবহার করুন।",
    ),
    "GAS_WARN": (
        "EARLY SPOILAGE",
        "Inspect cargo",
        "Early spoilage gases rising. Inspect batch and improve ventilation/cooling.",
        "প্রাথমিক পচনের গ্যাস বাড়ছে। পণ্য পরীক্ষা করুন এবং বাতাস বা ঠান্ডা বাড়ান।",
    ),
    "GAS_RISING_FAST": (
        "GAS RISING",
        "Inspect soon",
        "Gas ratio is dropping rapidly. Check for heat or early decay.",
        "গ্যাসের মান দ্রুত কমছে। তাপ বা পচন শুরু হয়েছে কিনা দেখুন।",
    ),
    "TEMP_HIGH": (
        "TOO HOT",
        "Cool the cargo",
        "Temperature exceeds crop limit. Move to shade, ice, or cold storage.",
        "তাপমাত্রা সীমার উপরে। পণ্য ছায়া বা ঠান্ডা সংরক্ষণাগারে সরান।",
    ),
    "TEMP_LOW": (
        "TOO COLD",
        "Chill damage risk",
        "Temperature below safe minimum. Risk of chilling injury.",
        "তাপমাত্রা নিরাপদ সীমার নিচে। ঠান্ডায় পণ্য নষ্ট হওয়ার ঝুঁকি আছে।",
    ),
    "HUMIDITY_HIGH": (
        "TOO HUMID",
        "Add ventilation",
        "Humidity exceeds crop limit. Increase airflow to prevent mold/rot.",
        "আর্দ্রতা সীমার বেশি। ছত্রাক ও পচন রোধে বাতাস চলাচল বাড়ান।",
    ),
    "SHELF_WARN": (
        "LIFE LOW",
        "Plan to sell soon",
        "Over 70% of estimated shelf life consumed. Prioritize sale.",
        "আনুমানিক সংরক্ষণ ক্ষমতার ৭০% শেষ। দ্রুত বিক্রির ব্যবস্থা নিন।",
    ),
    "DHT_ERROR": (
        "SENSOR ERROR",
        "Check wiring",
        "Temperature/humidity sensor error. Check GPIO 4 wiring.",
        "তাপমাত্রা ও আর্দ্রতা সেন্সরে ত্রুটি। সংযোগ পরীক্ষা করুন।",
    ),
    "ALL_GOOD": (
        "ALL GOOD",
        "Cargo is fresh",
        "Temperature, humidity, and gas levels are within safe crop limits.",
        "তাপমাত্রা, আর্দ্রতা ও গ্যাস নিরাপদ সীমার মধ্যে আছে।",
    ),
}


def _fmt_duration(hours: float) -> str:
    if hours >= 990.0:
        return ">40d"
    mins = int(round(hours * 60.0))
    if mins < 60:
        return f"{mins}m"
    if mins < 48 * 60:
        return f"{mins // 60}h {mins % 60:02d}m"
    return f"{mins // 1440}d {(mins % 1440) // 60}h"


def compute_baseline_decision(
    telemetry: TelemetryIn,
    ts_unix: int,
    anomalies: list[dict] | None = None,
) -> DecisionOut:
    p = telemetry.profile
    s = telemetry.sensors
    sh = telemetry.shelf
    mon = telemetry.monitoring or {}
    mon_state = str(mon.get("state", "active") or "active")

    gas_active = bool(getattr(s, "gas_monitoring", True)) and (mon_state == "active") and (s.warmup_s == 0)
    is_provisional = (not gas_active) or (s.gas_confidence < 0.45)
    ratio_span = max(p.ratio_warn - p.ratio_crit, 0.05)
    gas_frac = 0.0 if is_provisional else max(0.0, min(1.0, (p.ratio_warn - s.ratio) / ratio_span))

    temp = s.temp_c if s.temp_c is not None else 25.0
    q10_factor = p.q10 ** ((temp - 25.0) / 10.0)
    if s.hum_pct is not None and s.hum_pct >= p.hum_max:
        q10_factor *= 1.25
    if temp < p.temp_min:
        q10_factor *= 1.20
    q10_factor *= 1.0 + 2.0 * gas_frac
    rate_per_h = q10_factor / max(p.shelf_ref_h, 0.5)

    consumed = max(0.0, min(1.0, sh.consumed_pct / 100.0))
    remaining_h = round(min(9999.0, (1.0 - consumed) / max(rate_per_h, 1e-5)), 2)

    if mon_state != "active":
        msg = "WARMING UP" if mon_state == "warmup" else ("CALIBRATING" if mon_state == "calibrating" else "AWAITING CAL")
        return DecisionOut(
            device_id=telemetry.id,
            ts=ts_unix,
            seq_ref=telemetry.seq,
            level=0,
            risk=0.0,
            remaining_h=remaining_h,
            confidence=0.5,
            msg=msg,
            msg2="Hold BTN2 or Calibrate in App",
            advice_en="Calibrate room baseline first to activate spoilage alerts.",
            advice_bn="অ্যালার্ট চালু করতে প্রথমে রুমের স্বাভাবিক তাপমাত্রা ও গ্যাস ক্যালিব্রেট করুন।",
            reasons=[],
            cfg_version=telemetry.cfg_version,
        )

    reasons: list[ReasonOut] = []
    if gas_active and not is_provisional:
        if s.ratio < p.ratio_crit:
            reasons.append(ReasonOut(code="GAS_CRIT", weight=0.95, detail=f"Gas ratio {s.ratio:.2f} < crit {p.ratio_crit:.2f}"))
        elif s.ratio < p.ratio_warn:
            reasons.append(ReasonOut(code="GAS_WARN", weight=0.65, detail=f"Gas ratio {s.ratio:.2f} < warn {p.ratio_warn:.2f}"))
        if s.drop_per_min > 0.12 and s.ratio < 0.92:
            reasons.append(ReasonOut(code="GAS_RISING_FAST", weight=0.55, detail=f"Drop {s.drop_per_min:.3f}/min"))

    if s.temp_c is None or s.hum_pct is None:
        reasons.append(ReasonOut(code="DHT_ERROR", weight=0.60, detail="DHT sensor reading unavailable"))
    else:
        if s.temp_base is not None:
            warn_band = s.temp_band if s.temp_band > 0 else 5.0
            delta_t = abs(s.temp_c - s.temp_base)
            if delta_t >= warn_band * 2.0:
                reasons.append(ReasonOut(code="TEMP_HIGH" if s.temp_c > s.temp_base else "TEMP_LOW", weight=0.90, detail=f"{s.temp_c:.1f}C vs normal {s.temp_base:.1f}C (±{warn_band*2:.0f}C)"))
            elif delta_t >= warn_band:
                reasons.append(ReasonOut(code="TEMP_HIGH" if s.temp_c > s.temp_base else "TEMP_LOW", weight=0.60, detail=f"{s.temp_c:.1f}C vs normal {s.temp_base:.1f}C (±{warn_band:.0f}C)"))
        else:
            eff_max = p.temp_max
            eff_min = p.temp_min
            if s.temp_c > eff_max:
                over = s.temp_c - eff_max
                reasons.append(ReasonOut(code="TEMP_HIGH", weight=min(0.9, 0.5 + over * 0.08), detail=f"{s.temp_c:.1f}C > {eff_max:.1f}C limit"))
            elif s.temp_c < eff_min:
                reasons.append(ReasonOut(code="TEMP_LOW", weight=0.55, detail=f"{s.temp_c:.1f}C < {eff_min:.1f}C limit"))

        hum_warn = (s.hum_base + 15.0) if s.hum_base is not None else p.hum_max
        if s.hum_pct >= hum_warn:
            reasons.append(ReasonOut(code="HUMIDITY_HIGH", weight=0.50, detail=f"{s.hum_pct:.0f}% >= {hum_warn:.0f}% max"))

    if consumed * 100.0 >= 90.0:
        reasons.append(ReasonOut(code="SHELF_CRIT", weight=0.90, detail=f"Shelf consumed {consumed*100:.0f}%"))
    elif consumed * 100.0 >= 70.0:
        reasons.append(ReasonOut(code="SHELF_WARN", weight=0.45, detail=f"Shelf consumed {consumed*100:.0f}%"))

    if anomalies:
        existing_codes = {r.code for r in reasons}
        for a in anomalies:
            if a["code"] not in existing_codes:
                reasons.append(ReasonOut(code=a["code"], weight=a["weight"], detail=a["detail"]))

    codes = {r.code for r in reasons}
    gas_any = bool(codes & {"GAS_WARN", "GAS_CRIT"})
    climate_bad = bool(codes & {"TEMP_HIGH", "HUMIDITY_HIGH"})

    if "GAS_CRIT" in codes or "SHELF_CRIT" in codes or (gas_any and climate_bad):
        level = 2
    elif codes - {"DOOR_OPEN_SPIKE", "SENSOR_ANOMALY"}:
        level = 1
    else:
        level = 0

    risk = min(1.0, max([r.weight for r in reasons], default=0.05) if level > 0 else max(0.02, min(0.25, consumed * 0.3 + gas_frac * 0.2)))

    top_code = "ALL_GOOD"
    for priority in ("GAS_CRIT", "SHELF_CRIT", "GAS_WARN", "GAS_RISING_FAST", "TEMP_HIGH", "TEMP_LOW", "HUMIDITY_HIGH", "SHELF_WARN", "DHT_ERROR"):
        if priority in codes:
            top_code = priority
            break

    msg, msg2, adv_en, adv_bn = ADVICE_MAP[top_code]
    if top_code == "ALL_GOOD":
        dur_txt = _fmt_duration(remaining_h)
        msg2 = f"Max ~{dur_txt}"[:18]
        if s.target_days > 0 and remaining_h < s.target_days * 24.0:
            adv_en = f"At {temp:.1f}C, {p.name} lasts max ~{dur_txt} (less than {s.target_days}d target). Cool further."
            adv_bn = f"বর্তমান {temp:.1f}°C তাপমাত্রায় {p.name} সর্বোচ্চ প্রায় {dur_txt} ভালো থাকবে ({s.target_days} দিনের চেয়ে কম)।"
        else:
            adv_en = f"At {temp:.1f}C, {p.name} will stay fresh for max ~{dur_txt}."
            adv_bn = f"বর্তমান {temp:.1f}°C তাপমাত্রায় {p.name} সর্বোচ্চ প্রায় {dur_txt} ভালো থাকবে।"
    conf = round(0.5 * s.gas_confidence + 0.5 * (1.0 if s.temp_c is not None else 0.4), 2)

    return DecisionOut(
        device_id=telemetry.id,
        ts=ts_unix,
        seq_ref=telemetry.seq,
        cfg_version=telemetry.cfg_version,
        level=level,
        risk=round(risk, 3),
        remaining_h=remaining_h,
        confidence=conf,
        msg=msg[:14],
        msg2=msg2[:18],
        advice_en=adv_en,
        advice_bn=adv_bn,
        reasons=reasons,
        model="baseline-1.0",
        model_kind="rule+q10",
        synthetic=False,
    )
