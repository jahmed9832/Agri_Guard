import asyncio
import json
import time
from collections import defaultdict

from fastapi import WebSocket


class WsHub:
    def __init__(self) -> None:
        self.device_sockets: dict[str, WebSocket] = {}
        self.app_sockets: dict[WebSocket, set[str] | None] = {}
        self._last_app_push: dict[str, float] = defaultdict(float)
        self._lock = asyncio.Lock()

    async def register_device(self, device_id: str, ws: WebSocket) -> None:
        async with self._lock:
            self.device_sockets[device_id] = ws

    async def unregister_device(self, device_id: str, ws: WebSocket | None = None) -> bool:
        async with self._lock:
            cur = self.device_sockets.get(device_id)
            if ws is not None and cur is not ws:
                return False
            self.device_sockets.pop(device_id, None)
            return True

    async def register_app(self, ws: WebSocket, device_ids: set[str] | None = None) -> None:
        async with self._lock:
            self.app_sockets[ws] = device_ids

    async def unregister_app(self, ws: WebSocket) -> None:
        async with self._lock:
            self.app_sockets.pop(ws, None)

    async def send_to_device(self, device_id: str, payload: dict) -> bool:
        ws = self.device_sockets.get(device_id)
        if not ws:
            return False
        try:
            await ws.send_text(json.dumps(payload))
            return True
        except Exception:
            await self.unregister_device(device_id)
            return False

    async def broadcast_app(self, device_id: str, payload: dict, throttle_1hz: bool = False) -> None:
        if throttle_1hz:
            now = time.monotonic()
            if now - self._last_app_push[device_id] < 0.95:
                return
            self._last_app_push[device_id] = now

        msg = json.dumps(payload)
        dead: list[WebSocket] = []
        for ws, sub in list(self.app_sockets.items()):
            if sub is not None and device_id not in sub:
                continue
            try:
                await ws.send_text(msg)
            except Exception:
                dead.append(ws)
        for ws in dead:
            await self.unregister_app(ws)


ws_hub = WsHub()
