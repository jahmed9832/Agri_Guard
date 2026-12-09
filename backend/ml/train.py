"""Train AgriGuard risk classifier and shelf-life regressor, saving to ml/registry/."""
import csv
import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
from sklearn.compose import TransformedTargetRegressor
from sklearn.ensemble import GradientBoostingClassifier, GradientBoostingRegressor
from sklearn.metrics import accuracy_score, f1_score, mean_absolute_error, root_mean_squared_error

from ml.features import FEATURE_NAMES
from ml.synth import SYNTH_CSV, generate_synthetic_dataset

REGISTRY_ROOT = Path(__file__).resolve().parent / "registry" / "gbdt_spoilage"


def load_csv(path: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray, list[str]]:
    X, y_cls, y_reg, crops = [], [], [], []
    with path.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            crops.append(row["crop_code"])
            X.append([float(row[k]) for k in FEATURE_NAMES])
            y_cls.append(int(row["label"]))
            y_reg.append(float(row["remaining_h"]))
    return np.array(X, dtype=float), np.array(y_cls, dtype=int), np.array(y_reg, dtype=float), crops


def train_and_register(
    data_csv: Path = SYNTH_CSV,
    version: str = "1.2.0-synth",
    synthetic: bool = True,
) -> Path:
    if not data_csv.exists():
        generate_synthetic_dataset(out_path=data_csv)

    X, y_cls, y_reg, _ = load_csv(data_csv)
    # Time/order-preserving split (80/20) to avoid leakage
    rng = np.random.default_rng(42)
    idx = rng.permutation(len(X))
    split = int(0.8 * len(X))
    tr_idx, te_idx = idx[:split], idx[split:]

    clf = GradientBoostingClassifier(n_estimators=220, learning_rate=0.07, max_depth=4, subsample=0.85, random_state=42)
    clf.fit(X[tr_idx], y_cls[tr_idx])

    base_reg = GradientBoostingRegressor(n_estimators=260, learning_rate=0.06, max_depth=5, subsample=0.85, random_state=42)
    reg = TransformedTargetRegressor(regressor=base_reg, func=np.log1p, inverse_func=np.expm1)
    reg.fit(X[tr_idx], y_reg[tr_idx])

    preds_cls = clf.predict(X[te_idx])
    preds_reg = np.maximum(0.0, reg.predict(X[te_idx]))

    metrics = {
        "accuracy": round(float(accuracy_score(y_cls[te_idx], preds_cls)), 4),
        "macro_f1": round(float(f1_score(y_cls[te_idx], preds_cls, average="macro")), 4),
        "remaining_h_mae": round(float(mean_absolute_error(y_reg[te_idx], preds_reg)), 3),
        "remaining_h_rmse": round(float(root_mean_squared_error(y_reg[te_idx], preds_reg)), 3),
        "train_samples": len(tr_idx),
        "test_samples": len(te_idx),
    }

    out_dir = REGISTRY_ROOT / version
    out_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(clf, out_dir / "classifier.joblib")
    joblib.dump(reg, out_dir / "regressor.joblib")

    meta = {
        "name": "gbdt_spoilage",
        "version": version,
        "model_kind": "gbdt+q10",
        "synthetic": synthetic,
        "features": FEATURE_NAMES,
        "metrics": metrics,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "note": "Trained on Q10+threshold synthetic scenarios for pipeline validation only." if synthetic else "Trained on real AgriGuard batch data.",
    }
    (out_dir / "metadata.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return out_dir


if __name__ == "__main__":
    model_dir = train_and_register()
    print(f"Trained and registered model at {model_dir}")
