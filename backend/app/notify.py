import logging
from typing import Protocol

from app.config import settings

logger = logging.getLogger("agriguard.notify")


class NotificationAdapter(Protocol):
    async def send(self, title: str, body: str, level: int, data: dict) -> None: ...


class ExpoPushAdapter:
    async def send(self, title: str, body: str, level: int, data: dict) -> None:
        if not settings.expo_push_enabled:
            return
        logger.info("ExpoPush queued", extra={"title": title, "level": level, "data": data})


class TelegramStubAdapter:
    async def send(self, title: str, body: str, level: int, data: dict) -> None:
        logger.debug("Telegram stub", extra={"title": title, "level": level})


class SmsStubAdapter:
    async def send(self, title: str, body: str, level: int, data: dict) -> None:
        logger.debug("SMS stub", extra={"title": title, "level": level})


class Notifier:
    def __init__(self) -> None:
        self.adapters: list[NotificationAdapter] = [
            ExpoPushAdapter(),
            TelegramStubAdapter(),
            SmsStubAdapter(),
        ]

    @staticmethod
    def in_quiet_hours(hour_utc: int, start_h: int | None, end_h: int | None) -> bool:
        if start_h is None or end_h is None:
            return False
        if start_h <= end_h:
            return start_h <= hour_utc < end_h
        return hour_utc >= start_h or hour_utc < end_h

    async def dispatch(
        self,
        title: str,
        body: str,
        level: int,
        data: dict,
        hour_utc: int = 12,
        quiet_start: int | None = None,
        quiet_end: int | None = None,
    ) -> bool:
        # Critical alerts always bypass quiet hours
        if level < 2 and self.in_quiet_hours(hour_utc, quiet_start, quiet_end):
            return False
        for adapter in self.adapters:
            await adapter.send(title, body, level, data)
        return True


notifier = Notifier()
