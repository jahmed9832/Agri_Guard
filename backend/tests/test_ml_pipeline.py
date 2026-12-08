import json
from pathlib import Path

from app.decision.predictor import Predictor
from ml.evaluate import evaluate_model
from ml.synth import generate_synthetic_dataset
from ml.train import train_and_register
from tests.test_decision import make_telemetry


def test_synthetic_training_and_evaluation(tmp_path: Path):
    csv_path = tmp_path / "synth.csv"
    generate_synthetic_dataset(samples_per_crop=120, seed=7, out_path=csv_path)
    assert csv_path.exists()

    model_dir = train_and_register(data_csv=csv_path, version="test-synth", synthetic=True)
    meta = json.loads((model_dir / "metadata.json").read_text(encoding="utf-8"))
    assert meta["synthetic"] is True
    assert meta["metrics"]["accuracy"] >= 0.88

    ev = evaluate_model(version="test-synth", data_csv=csv_path)
    assert "GRAIN" in ev["per_crop"]
    assert "MILK" in ev["per_crop"]
    assert "VEG" in ev["per_crop"]
    assert "FRUIT" in ev["per_crop"]

    pred = Predictor()
    assert pred.load_active_model("gbdt_spoilage/test-synth") is True
    assert pred.synthetic is True
    dec = pred.predict(make_telemetry("GRAIN", 25.0, 50.0, 0.98), 1760000000)
    assert dec.synthetic is True
    assert dec.level == 0
