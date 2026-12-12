from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field, model_validator


class ProfileBase(BaseModel):
    idx: int = Field(default=0, ge=0, le=31)
    code: str = Field(min_length=1, max_length=16)
    name: str = Field(min_length=1, max_length=40)
    category: str = Field(default="vegetable", max_length=24)
    ratio_warn: float = Field(gt=0.3, lt=1.3)
    ratio_crit: float = Field(gt=0.1, lt=1.2)
    temp_max: float = Field(gt=-30.0, lt=80.0)
    temp_min: float = Field(gt=-40.0, lt=70.0)
    hum_max: float = Field(ge=20.0, le=100.0)
    hum_min: float = Field(default=30.0, ge=0.0, le=95.0)
    shelf_ref_h: float = Field(ge=0.5, le=5000.0)
    q10: float = Field(ge=1.0, le=6.0)

    @model_validator(mode="after")
    def check_ranges(self) -> "ProfileBase":
        if self.ratio_crit >= self.ratio_warn:
            raise ValueError("ratio_crit must be strictly less than ratio_warn")
        if self.temp_min >= self.temp_max:
            raise ValueError("temp_min must be strictly less than temp_max")
        if self.hum_min >= self.hum_max:
            raise ValueError("hum_min must be strictly less than hum_max")
        return self


class ProfileOut(ProfileBase):
    id: int
    is_preset: bool

    model_config = {"from_attributes": True}


class TelemetryProfileIn(BaseModel):
    idx: int = 0
    code: str = "VEG"
    name: str = "LEAFY VEG"
    ratio_warn: float = 0.85
    ratio_crit: float = 0.65
    temp_max: float = 28.0
    temp_min: float = 1.0
    hum_max: float = 90.0
    shelf_ref_h: float = 48.0
    q10: float = 2.5


class TelemetrySensorsIn(BaseModel):
    temp_c: float | None = None
    hum_pct: float | None = None
    dew_c: float | None = None
    temp_base: float | None = None
    temp_band: float = 5.0
    hum_base: float | None = None
    storage_mode: bool = False
    target_days: int = 0
    vout: float = 0.0
    rs_kohm: float = 125.0
    rs_base: float = 125.47
    ratio: float = 1.0
    drop_per_min: float = 0.0
    nh3_ppm: float = 0.0
    warmup_s: int = 0
    gas_confidence: float = Field(default=1.0, ge=0.0, le=1.0)
    gas_monitoring: bool = True
    vbat_v: float | None = None
    battery_pct: int | None = None


class TelemetryShelfIn(BaseModel):
    consumed_pct: float = 0.0
    remaining_h: float = 48.0
    remaining_txt: str = "2d 0h"
    speed_x: float = 1.0
    batch_s: int = 0
    session_id: int | None = None
    est_good_h: float | None = None
    est_good_txt: str | None = None


class TelemetryAlertIn(BaseModel):
    level: int = Field(default=0, ge=0, le=2)
    text: str = ""
    sub: str = ""
    muted: bool = False
    reasons: list[str] = Field(default_factory=list)


class TelemetryControlIn(BaseModel):
    last_src: str = "MANUAL"
    locked: bool = False
    screen_on: bool = True
    page: int = 0
    calibrating: bool = False
    buzzer_en: bool = True


class TelemetryIn(BaseModel):
    type: str = "status"
    event: str = "tick"
    id: str
    name: str = "AgriGuard"
    fw: str = "4.0.0"
    seq: int = 0
    cfg_version: int = 1
    uptime_s: int = 0
    ts: int | None = None
    buffered: bool = False
    boot_reason: str = "POWERON"
    profile: TelemetryProfileIn = Field(default_factory=TelemetryProfileIn)
    sensors: TelemetrySensorsIn = Field(default_factory=TelemetrySensorsIn)
    shelf: TelemetryShelfIn = Field(default_factory=TelemetryShelfIn)
    alert: TelemetryAlertIn = Field(default_factory=TelemetryAlertIn)
    control: TelemetryControlIn = Field(default_factory=TelemetryControlIn)
    monitoring: dict[str, Any] = Field(default_factory=dict)
    net: dict[str, Any] = Field(default_factory=dict)


class ReasonOut(BaseModel):
    code: str
    weight: float
    detail: str


class DecisionOut(BaseModel):
    type: str = "decision"
    device_id: str
    ts: int
    seq_ref: int
    cfg_version: int = 1
    level: int = Field(ge=0, le=2)
    risk: float = Field(ge=0.0, le=1.0)
    remaining_h: float = Field(ge=0.0)
    confidence: float = Field(ge=0.0, le=1.0)
    msg: str = Field(max_length=14)
    msg2: str = Field(max_length=18)
    advice_en: str
    advice_bn: str
    reasons: list[ReasonOut] = Field(default_factory=list)
    model: str = "baseline-1.0"
    model_kind: str = "rule+q10"
    synthetic: bool = False


class UserRegisterIn(BaseModel):
    email: str = Field(min_length=4, max_length=120)
    name: str = Field(default="Farmer", max_length=80)
    password: str = Field(min_length=6, max_length=128)
    language: str = Field(default="bn", pattern="^(bn|en)$")


class UserLoginIn(BaseModel):
    email: str
    password: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: int
    name: str
    language: str


class DeviceClaimIn(BaseModel):
    device_id: str
    pairing_code: str | None = None
    name: str | None = None


class CommandCreateIn(BaseModel):
    cmd: str
    idx: int | None = None
    value: Any = None
    payload: dict[str, Any] = Field(default_factory=dict)
    source: str = "APP"


class CommandOut(BaseModel):
    cmd_id: str
    device_id: str
    state: str
    source: str
    created_at: datetime
    acked_at: datetime | None = None
    error: str | None = None

    model_config = {"from_attributes": True}


class BatchStartIn(BaseModel):
    crop_code: str = Field(min_length=1, max_length=16)


class BatchOutcomeIn(BaseModel):
    outcome: str = Field(pattern="^(good|spoiled|sold_early)$")
    outcome_note: str | None = None
    spoiled_at: datetime | None = None


class StorageModeIn(BaseModel):
    crop_code: str = Field(min_length=1, max_length=16)
    target_days: float = Field(gt=0.1, le=365.0)
    activate: bool = True
    band_c: float = Field(default=2.0, ge=0.5, le=10.0)


class SessionStartIn(BaseModel):
    crop_code: str = Field(min_length=1, max_length=16)
    target_days: float = Field(gt=0.1, le=365.0)
    require_calibration: bool = True
    band_c: float = Field(default=3.0, ge=0.5, le=10.0)
