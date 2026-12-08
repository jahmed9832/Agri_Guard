import json
from pathlib import Path
from typing import Any

import joblib
import numpy as np

from app.config import settings
from app.decision.anomaly import detect_anomalies
from app.decision.baseline import compute_baseline_decision
from app.schemas import DecisionOut, ReasonOut, TelemetryIn

REGISTRY_DIR = Path(__file__).resolve().parents[2] / "ml" / "registry"

CATEGORY_MAP = {
    "VEG": "vegetable",
    "TOMATO": "vegetable",
    "FRUIT": "fruit",
    "MANGO": "fruit",
    "BANANA": "fruit",
    "GRAIN": "grain",
    "MILK": "liquid",
    "FISH": "fish",
    "CUSTOM": "vegetable",
}


def extract_feature_vector(t: TelemetryIn) -> list[float]:
    p = t.profile
    s = t.sensors
    temp = s.temp_c if s.temp_c is not None else 25.0
    hum = s.hum_pct if s.hum_pct is not None else 60.0
    temp_excess = max(0.0, temp - p.temp_max)
    temp_chill = max(0.0, p.temp_min - temp)
    hum_excess = max(0.0, hum - p.hum_max)
    ratio_deficit = max(0.0, p.ratio_warn - s.ratio)
    cat = CATEGORY_MAP.get(p.code.upper(), "vegetable")
    return [
        temp,
        hum,
        s.ratio,
        s.drop_per_min,
        s.nh3_ppm,
        s.gas_confidence,
        t.shelf.consumed_pct / 100.0,
        temp_excess,
        temp_chill,
        hum_excess,
        ratio_deficit,
        p.q10,
        p.shelf_ref_h,
        1.0 if cat == "vegetable" else 0.0,
        1.0 if cat == "fruit" else 0.0,
        1.0 if cat == "grain" else 0.0,
        1.0 if cat == "liquid" else 0.0,
        1.0 if cat == "fish" else 0.0,
    ]


class Predictor:
    def __init__(self) -> None:
        self.model_name: str = "baseline-1.0"
        self.model_kind: str = "rule+q10"
        self.synthetic: bool = False
        self.clf: Any = None
        self.reg: Any = None
        self.meta: dict = {}
        self.load_active_model()

    def load_active_model(self, model_spec: str | None = None) -> bool:
        spec = model_spec if model_spec is not None else settings.ml_active_model
        if not spec:
            # Auto-load latest synthetic/trained model if present in registry
            latest = self._find_latest_model()
            if not latest:
                self.reset_to_baseline()
                return True
            model_dir = latest
        else:
            model_dir = REGISTRY_DIR / spec

        try:
            meta = json.loads((model_dir / "metadata.json").read_text(encoding="utf-8"))
            clf = joblib.load(model_dir / "classifier.joblib")
            reg = joblib.load(model_dir / "regressor.joblib")
            self.clf = clf
            self.reg = reg
            self.meta = meta
            self.model_name = f"{meta.get('name', 'gbdt')}-{meta.get('version', '1.0')}"
            self.model_kind = meta.get("model_kind", "gbdt+q10")
            self.synthetic = bool(meta.get("synthetic", False))
            return True
        except Exception:
            self.reset_to_baseline()
            return False

    def reset_to_baseline(self) -> None:
        self.clf = None
        self.reg = None
        self.meta = {}
        self.model_name = "baseline-1.0"
        self.model_kind = "rule+q10"
        self.synthetic = False

    def _find_latest_model(self) -> Path | None:
        if not REGISTRY_DIR.exists():
            return None
        candidates = sorted(
            [p.parent for p in REGISTRY_DIR.rglob("metadata.json")],
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        return candidates[0] if candidates else None

    def info(self) -> dict:
        return {
            "model": self.model_name,
            "model_kind": self.model_kind,
            "synthetic": self.synthetic,
            "ml_loaded": self.clf is not None,
            "metadata": self.meta,
        }

    def predict(self, telemetry: TelemetryIn, ts_unix: int) -> DecisionOut:
        anomalies = detect_anomalies(
            telemetry.id,
            telemetry.sensors.temp_c,
            telemetry.sensors.hum_pct,
            telemetry.sensors.ratio,
            telemetry.sensors.drop_per_min,
        )
        base = compute_baseline_decision(telemetry, ts_unix, anomalies=anomalies)

        if self.clf is None or self.reg is None:
            return base

        try:
            feats = np.array([extract_feature_vector(telemetry)], dtype=float)
            probs = self.clf.predict_proba(feats)[0]
            ml_level = int(np.argmax(probs))
            ml_risk = float(np.clip(probs[1] * 0.5 + (probs[2] if len(probs) > 2 else 0.0), 0.0, 1.0))
            ml_rem_h = float(max(0.0, self.reg.predict(feats)[0]))

            # Safety merge: never lower a baseline CRIT
            final_level = base.level
            if base.level == 2:
                final_level = 2
            elif ml_level > base.level:
                final_level = ml_level
                base.reasons.append(ReasonOut(code="ML_RISK_ELEVATED", weight=round(ml_risk, 2), detail=f"ML risk={ml_risk:.2f}"))

            base.level = final_level
            base.risk = round(max(base.risk, ml_risk), 3)
            base.remaining_h = round(0.5 * base.remaining_h + 0.5 * ml_rem_h, 2)
            base.model = self.model_name
            base.model_kind = self.model_kind
            base.synthetic = self.synthetic
            return base
        except Exception:
            return base


predictor = Predictor()
