from sqlalchemy.orm import Session

from app.models import CropProfile

STANDARD_PRESETS: list[dict] = [
    {
        "idx": 0,
        "code": "VEG",
        "name": "LEAFY VEG",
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
        "code": "GRAIN",
        "name": "GRAIN/PULSE",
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
    {
        "idx": 3,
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
        "idx": 4,
        "code": "FISH",
        "name": "FISH",
        "category": "fish",
        "ratio_warn": 0.90,
        "ratio_crit": 0.72,
        "temp_max": 6.0,
        "temp_min": -3.0,
        "hum_max": 95.0,
        "hum_min": 50.0,
        "shelf_ref_h": 10.0,
        "q10": 3.0,
    },
    {
        "idx": 5,
        "code": "TOMATO",
        "name": "TOMATO",
        "category": "vegetable",
        "ratio_warn": 0.88,
        "ratio_crit": 0.68,
        "temp_max": 28.0,
        "temp_min": 10.0,
        "hum_max": 90.0,
        "hum_min": 45.0,
        "shelf_ref_h": 168.0,
        "q10": 2.2,
    },
    {
        "idx": 6,
        "code": "MANGO",
        "name": "MANGO",
        "category": "fruit",
        "ratio_warn": 0.87,
        "ratio_crit": 0.67,
        "temp_max": 28.0,
        "temp_min": 10.0,
        "hum_max": 88.0,
        "hum_min": 45.0,
        "shelf_ref_h": 120.0,
        "q10": 2.3,
    },
    {
        "idx": 7,
        "code": "CUSTOM",
        "name": "CUSTOM",
        "category": "vegetable",
        "ratio_warn": 0.85,
        "ratio_crit": 0.65,
        "temp_max": 28.0,
        "temp_min": 0.0,
        "hum_max": 90.0,
        "hum_min": 30.0,
        "shelf_ref_h": 48.0,
        "q10": 2.5,
    },
]


def seed_presets(db: Session) -> None:
    existing = {p.code: p for p in db.query(CropProfile).filter(CropProfile.is_preset.is_(True)).all()}
    changed = False
    for item in STANDARD_PRESETS:
        if item["code"] not in existing:
            db.add(CropProfile(**item, is_preset=True, owner_id=None))
            changed = True
    if changed:
        db.commit()
