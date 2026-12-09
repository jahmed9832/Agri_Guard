"""Evaluate Baseline (Arrhenius Q10 temp-only) vs Proposed (Multi-Sensor GBDT + RF) for IEEE/Scopus paper."""
import json
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    r2_score,
    root_mean_squared_error,
)

from ml.features import FEATURE_NAMES
from ml.synth import SYNTH_CSV, generate_synthetic_dataset
from ml.train import REGISTRY_ROOT, load_csv


def _false_alarm_rate(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    # Treat class 0 as SAFE, classes 1/2 as ALERT
    neg_mask = y_true == 0
    if not np.any(neg_mask):
        return 0.0
    fp = np.sum((y_pred[neg_mask] > 0))
    return round(float(fp / np.sum(neg_mask)), 4)


def evaluate_model(version: str = "1.2.0-synth", data_csv: Path = SYNTH_CSV) -> dict:
    if not data_csv.exists():
        generate_synthetic_dataset(out_path=data_csv)
    model_dir = REGISTRY_ROOT / version
    clf = joblib.load(model_dir / "classifier.joblib")
    reg = joblib.load(model_dir / "regressor.joblib")

    X, y_cls, y_reg, crops = load_csv(data_csv)
    rng = np.random.default_rng(42)
    idx = rng.permutation(len(X))
    split = int(0.8 * len(X))
    tr_idx, te_idx = idx[:split], idx[split:]

    X_tr, y_cls_tr, y_reg_tr = X[tr_idx], y_cls[tr_idx], y_reg[tr_idx]
    X_te, y_te, r_te = X[te_idx], y_cls[te_idx], y_reg[te_idx]
    crops_te = [crops[i] for i in te_idx]

    # 1. Proposed GBDT Model
    preds = clf.predict(X_te)
    reg_preds = np.maximum(0.0, reg.predict(X_te))

    # 2. Random Forest Comparison Model
    rf_clf = RandomForestClassifier(n_estimators=100, random_state=42).fit(X_tr, y_cls_tr)
    rf_reg = RandomForestRegressor(n_estimators=100, random_state=42).fit(X_tr, y_reg_tr)
    rf_preds = rf_clf.predict(X_te)
    rf_reg_preds = np.maximum(0.0, rf_reg.predict(X_te))

    # 3. Baseline (Arrhenius Q10 temperature-only, no humidity/gas fusion)
    f_idx = {name: i for i, name in enumerate(FEATURE_NAMES)}
    base_cls = []
    base_reg = []
    for row in X_te:
        t = row[f_idx["temp_c"]]
        t_exc = row[f_idx["temp_excess"]]
        t_chill = row[f_idx["temp_chill"]]
        q10 = row[f_idx["q10"]]
        shelf_h = row[f_idx["shelf_ref_h"]]
        cons = row[f_idx["consumed_frac"]]
        rate = (q10 ** ((t - 25.0) / 10.0)) / max(shelf_h, 0.5)
        base_reg.append(min(9999.0, (1.0 - cons) / max(rate, 1e-5)))
        if t_exc > 5.0 or cons >= 0.90:
            base_cls.append(2)
        elif t_exc > 0.0 or t_chill > 0.0 or cons >= 0.70:
            base_cls.append(1)
        else:
            base_cls.append(0)
    base_cls_arr = np.array(base_cls, dtype=int)
    base_reg_arr = np.array(base_reg, dtype=float)

    cm = confusion_matrix(y_te, preds, labels=[0, 1, 2]).tolist()
    report = classification_report(y_te, preds, labels=[0, 1, 2], output_dict=True, zero_division=0)

    per_crop: dict[str, dict] = {}
    for code in sorted(set(crops_te)):
        mask = np.array([c == code for c in crops_te])
        per_crop[code] = {
            "samples": int(mask.sum()),
            "accuracy": round(float(np.mean(preds[mask] == y_te[mask])), 4),
            "remaining_h_mae": round(float(mean_absolute_error(r_te[mask], reg_preds[mask])), 3),
            "remaining_h_rmse": round(float(root_mean_squared_error(r_te[mask], reg_preds[mask])), 3),
        }

    benchmark = {
        "baseline_arrhenius_temp_only": {
            "accuracy": round(float(accuracy_score(y_te, base_cls_arr)), 4),
            "macro_f1": round(float(f1_score(y_te, base_cls_arr, average="macro")), 4),
            "false_alarm_rate": _false_alarm_rate(y_te, base_cls_arr),
            "mae_h": round(float(mean_absolute_error(r_te, base_reg_arr)), 3),
            "rmse_h": round(float(root_mean_squared_error(r_te, base_reg_arr)), 3),
            "r2": round(float(r2_score(r_te, base_reg_arr)), 4),
        },
        "random_forest_fusion": {
            "accuracy": round(float(accuracy_score(y_te, rf_preds)), 4),
            "macro_f1": round(float(f1_score(y_te, rf_preds, average="macro")), 4),
            "false_alarm_rate": _false_alarm_rate(y_te, rf_preds),
            "mae_h": round(float(mean_absolute_error(r_te, rf_reg_preds)), 3),
            "rmse_h": round(float(root_mean_squared_error(r_te, rf_reg_preds)), 3),
            "r2": round(float(r2_score(r_te, rf_reg_preds)), 4),
        },
        "proposed_gbdt_fusion": {
            "accuracy": round(float(accuracy_score(y_te, preds)), 4),
            "macro_f1": round(float(f1_score(y_te, preds, average="macro")), 4),
            "false_alarm_rate": _false_alarm_rate(y_te, preds),
            "mae_h": round(float(mean_absolute_error(r_te, reg_preds)), 3),
            "rmse_h": round(float(root_mean_squared_error(r_te, reg_preds)), 3),
            "r2": round(float(r2_score(r_te, reg_preds)), 4),
        },
    }

    # Save benchmark snapshot alongside model metadata
    bench_path = model_dir / "benchmark.json"
    bench_path.write_text(json.dumps({"benchmark": benchmark, "per_crop": per_crop, "confusion_matrix": cm}, indent=2), encoding="utf-8")

    return {
        "benchmark": benchmark,
        "confusion_matrix": cm,
        "classification_report": report,
        "per_crop": per_crop,
    }


if __name__ == "__main__":
    res = evaluate_model()
    print(json.dumps(res["benchmark"], indent=2))
