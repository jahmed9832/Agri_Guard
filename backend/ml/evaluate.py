"""Evaluate registered AgriGuard model per crop category and print confusion matrix."""
import json
from pathlib import Path

import joblib
import numpy as np
from sklearn.metrics import classification_report, confusion_matrix, mean_absolute_error

from ml.synth import SYNTH_CSV, generate_synthetic_dataset
from ml.train import REGISTRY_ROOT, load_csv


def evaluate_model(version: str = "1.1.0-synth", data_csv: Path = SYNTH_CSV) -> dict:
    if not data_csv.exists():
        generate_synthetic_dataset(out_path=data_csv)
    model_dir = REGISTRY_ROOT / version
    clf = joblib.load(model_dir / "classifier.joblib")
    reg = joblib.load(model_dir / "regressor.joblib")

    X, y_cls, y_reg, crops = load_csv(data_csv)
    rng = np.random.default_rng(42)
    idx = rng.permutation(len(X))
    te_idx = idx[int(0.8 * len(X)):]

    X_te, y_te, r_te = X[te_idx], y_cls[te_idx], y_reg[te_idx]
    crops_te = [crops[i] for i in te_idx]

    preds = clf.predict(X_te)
    reg_preds = np.maximum(0.0, reg.predict(X_te))

    cm = confusion_matrix(y_te, preds, labels=[0, 1, 2]).tolist()
    report = classification_report(y_te, preds, labels=[0, 1, 2], output_dict=True, zero_division=0)

    per_crop: dict[str, dict] = {}
    for code in sorted(set(crops_te)):
        mask = np.array([c == code for c in crops_te])
        acc = float(np.mean(preds[mask] == y_te[mask]))
        mae = float(mean_absolute_error(r_te[mask], reg_preds[mask]))
        per_crop[code] = {"samples": int(mask.sum()), "accuracy": round(acc, 4), "remaining_h_mae": round(mae, 3)}

    return {"confusion_matrix": cm, "classification_report": report, "per_crop": per_crop}


if __name__ == "__main__":
    res = evaluate_model()
    print(json.dumps(res, indent=2))
