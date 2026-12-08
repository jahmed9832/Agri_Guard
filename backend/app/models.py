from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(80), default="Farmer")
    password_hash: Mapped[str] = mapped_column(String(255))
    language: Mapped[str] = mapped_column(String(8), default="bn")
    quiet_start_h: Mapped[int | None] = mapped_column(Integer, nullable=True)
    quiet_end_h: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Device(Base):
    __tablename__ = "devices"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(64), default="AgriGuard")
    key_hash: Mapped[str] = mapped_column(String(255))
    cfg_version: Mapped[int] = mapped_column(Integer, default=1)
    fw: Mapped[str] = mapped_column(String(24), default="4.0.0")
    online: Mapped[bool] = mapped_column(Boolean, default=False)
    last_seen: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    pairing_code: Mapped[str | None] = mapped_column(String(16), nullable=True, index=True)
    active_profile_idx: Mapped[int] = mapped_column(Integer, default=0)
    last_seq: Mapped[int] = mapped_column(Integer, default=0)


class CropProfile(Base):
    __tablename__ = "profiles"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    idx: Mapped[int] = mapped_column(Integer, default=0)
    code: Mapped[str] = mapped_column(String(16), index=True)
    name: Mapped[str] = mapped_column(String(40))
    category: Mapped[str] = mapped_column(String(24), default="vegetable")
    ratio_warn: Mapped[float] = mapped_column(Float)
    ratio_crit: Mapped[float] = mapped_column(Float)
    temp_max: Mapped[float] = mapped_column(Float)
    temp_min: Mapped[float] = mapped_column(Float)
    hum_max: Mapped[float] = mapped_column(Float)
    hum_min: Mapped[float] = mapped_column(Float, default=30.0)
    shelf_ref_h: Mapped[float] = mapped_column(Float)
    q10: Mapped[float] = mapped_column(Float)
    is_preset: Mapped[bool] = mapped_column(Boolean, default=True)


class Telemetry(Base):
    __tablename__ = "telemetry"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id"), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    seq: Mapped[int] = mapped_column(Integer, default=0)
    buffered: Mapped[bool] = mapped_column(Boolean, default=False)
    profile_idx: Mapped[int] = mapped_column(Integer, default=0)
    profile_code: Mapped[str] = mapped_column(String(16), default="VEG")
    temp_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    hum_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    dew_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    rs_kohm: Mapped[float] = mapped_column(Float, default=125.0)
    ratio: Mapped[float] = mapped_column(Float, default=1.0)
    nh3_ppm: Mapped[float] = mapped_column(Float, default=0.0)
    drop_per_min: Mapped[float] = mapped_column(Float, default=0.0)
    gas_conf: Mapped[float] = mapped_column(Float, default=1.0)
    shelf_consumed: Mapped[float] = mapped_column(Float, default=0.0)
    remaining_h: Mapped[float] = mapped_column(Float, default=48.0)
    alert_level: Mapped[int] = mapped_column(Integer, default=0)
    raw_json: Mapped[str] = mapped_column(Text, default="{}")

    __table_args__ = (Index("ix_telemetry_device_ts", "device_id", "ts"),)


class DecisionRecord(Base):
    __tablename__ = "decisions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id"), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    seq_ref: Mapped[int] = mapped_column(Integer, default=0)
    level: Mapped[int] = mapped_column(Integer, default=0)
    risk: Mapped[float] = mapped_column(Float, default=0.0)
    remaining_h: Mapped[float] = mapped_column(Float, default=48.0)
    confidence: Mapped[float] = mapped_column(Float, default=1.0)
    msg: Mapped[str] = mapped_column(String(16))
    msg2: Mapped[str] = mapped_column(String(24))
    reasons_json: Mapped[str] = mapped_column(Text, default="[]")
    model: Mapped[str] = mapped_column(String(48), default="baseline-1.0")
    synthetic: Mapped[bool] = mapped_column(Boolean, default=False)


class Alert(Base):
    __tablename__ = "alerts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id"), index=True)
    level: Mapped[int] = mapped_column(Integer, default=1)
    reasons_json: Mapped[str] = mapped_column(Text, default="[]")
    display_msg: Mapped[str] = mapped_column(String(16), default="ALERT")
    display_msg2: Mapped[str] = mapped_column(String(24), default="")
    advice_en: Mapped[str] = mapped_column(Text, default="")
    advice_bn: Mapped[str] = mapped_column(Text, default="")
    opened_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    acked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ack_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)


class Command(Base):
    __tablename__ = "commands"
    cmd_id: Mapped[str] = mapped_column(String(40), primary_key=True)
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id"), index=True)
    payload_json: Mapped[str] = mapped_column(Text)
    state: Mapped[str] = mapped_column(String(16), default="queued", index=True)
    source: Mapped[str] = mapped_column(String(16), default="APP")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    acked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    error: Mapped[str | None] = mapped_column(String(128), nullable=True)


class Batch(Base):
    __tablename__ = "batches"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id"), index=True)
    crop_code: Mapped[str] = mapped_column(String(16))
    target_days: Mapped[float | None] = mapped_column(Float, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    outcome: Mapped[str | None] = mapped_column(String(24), nullable=True)  # good | spoiled | sold_early
    outcome_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    spoiled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class PushToken(Base):
    __tablename__ = "push_tokens"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    token: Mapped[str] = mapped_column(String(255), unique=True)
    platform: Mapped[str] = mapped_column(String(16), default="expo")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
