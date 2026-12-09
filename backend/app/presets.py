from sqlalchemy.orm import Session

from app.models import CropProfile

STANDARD_PRESETS: list[dict] = [
    {
        "idx": 0,
        "code": "VEG",
        "name": "VEGETABLE",
        "category": "vegetable",
        "ratio_warn": 0.85,
        "ratio_crit": 0.65,
        "temp_max": 28.0,
        "temp_min": 1.0,
        "hum_max": 90.0,
        "hum_min": 50.0,
        "shelf_ref_h": 48.0,
        "q10": 2.5,
    },
    {
        "idx": 1,
        "code": "FRUIT",
        "name": "FRUITS",
        "category": "fruit",
        "ratio_warn": 0.88,
        "ratio_crit": 0.68,
        "temp_max": 26.0,
        "temp_min": 8.0,
        "hum_max": 82.0,
        "hum_min": 45.0,
        "shelf_ref_h": 96.0,
        "q10": 2.3,
    },
    {
        "idx": 2,
        "code": "MILK",
        "name": "MILK/LIQUID",
        "category": "liquid",
        "ratio_warn": 0.90,
        "ratio_crit": 0.72,
        "temp_max": 10.0,
        "temp_min": 1.0,
        "hum_max": 80.0,
        "hum_min": 30.0,
        "shelf_ref_h": 5.0,
        "q10": 3.0,
    },
    {
        "idx": 3,
        "code": "GRAIN",
        "name": "GRAIN",
        "category": "grain",
        "ratio_warn": 0.86,
        "ratio_crit": 0.68,
        "temp_max": 30.0,
        "temp_min": 5.0,
        "hum_max": 65.0,
        "hum_min": 20.0,
        "shelf_ref_h": 720.0,
        "q10": 1.8,
    },
]


def seed_presets(db: Session) -> None:
    allowed = {p["code"] for p in STANDARD_PRESETS}
    existing = {p.code: p for p in db.query(CropProfile).filter(CropProfile.is_preset.is_(True)).all()}
    if set(existing.keys()) == allowed:
        return
    db.query(CropProfile).filter(CropProfile.is_preset.is_(True), ~CropProfile.code.in_(allowed)).delete(
        synchronize_session=False
    )
    for item in STANDARD_PRESETS:
        if item["code"] not in existing:
            db.add(CropProfile(**item, is_preset=True, owner_id=None))
        else:
            p = existing[item["code"]]
            p.idx = item["idx"]
            p.name = item["name"]
    db.commit()
