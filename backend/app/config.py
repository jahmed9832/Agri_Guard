from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="AGRIGUARD_", env_file=".env", extra="ignore")

    env: str = "dev"
    database_url: str = "sqlite:///./agriguard.db"
    jwt_secret: str = "dev-change-this-secret-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expire_min: int = 1440
    device_default_key: str = "agriguard_V1.0"
    cors_origins: str = "*"
    expo_push_enabled: bool = False
    ml_active_model: str = ""
    rate_limit_per_min: int = 120
    command_ttl_s: int = 60
    alert_escalate_s: int = 3
    alert_clear_s: int = 8
    alert_cooldown_s: int = 60


settings = Settings()
