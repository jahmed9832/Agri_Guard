import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { useAppStore } from '../store/useAppStore';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export function useRealtimeSocket() {
  const token = useAppStore((s) => s.token);
  const apiUrl = useAppStore((s) => s.apiUrl);
  const localMode = useAppStore((s) => s.localMode);
  const localIp = useAppStore((s) => s.localIp);
  const ingestTelemetry = useAppStore((s) => s.ingestTelemetry);
  const ingestDecision = useAppStore((s) => s.ingestDecision);
  const setDeviceOnline = useAppStore((s) => s.setDeviceOnline);
  const updateCommandState = useAppStore((s) => s.updateCommandState);
  const setWsConnected = useAppStore((s) => s.setWsConnected);

  const retryRef = useRef(1000);
  const lastNotifyRef = useRef<Record<string, number>>({});

  useEffect(() => {
    Notifications.requestPermissionsAsync().catch(() => {});
  }, []);

  useEffect(() => {
    let closed = false;
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      let wsUrl = '';
      if (localMode) {
        wsUrl = `ws://${localIp}:81`;
      } else {
        if (!token) return;
        const base = apiUrl.replace(/^http/, 'ws');
        wsUrl = `${base}/ws/app?token=${encodeURIComponent(token)}`;
      }

      ws = new WebSocket(wsUrl);
      ws.onopen = () => {
        retryRef.current = 1000;
        setWsConnected(true);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'status' && msg.id) {
            ingestTelemetry(msg.id, msg);
          } else if (msg.type === 'telemetry' && msg.device_id) {
            ingestTelemetry(msg.device_id, msg.data);
          } else if (msg.type === 'decision' && msg.device_id) {
            ingestDecision(msg);
            const now = Date.now();
            const lastN = lastNotifyRef.current[msg.device_id] || 0;
            if (msg.level >= 1 && now - lastN > 15000) {
              lastNotifyRef.current[msg.device_id] = now;
              Haptics.notificationAsync(
                msg.level >= 2 ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Warning
              ).catch(() => {});
              const riskPct = Math.round((msg.risk || 0) * 100);
              const badge = msg.level >= 2 ? '🚨 CRITICAL' : '⚠️ WATCH';
              Notifications.scheduleNotificationAsync({
                content: {
                  title: `AgriGuard ${badge} • ${msg.msg} (${riskPct}%)`,
                  body: `${msg.advice_bn || msg.advice_en} (Est: ~${Math.round(msg.remaining_h || 0)}h left)`,
                  color: '#16A34A',
                },
                trigger: null,
              }).catch(() => {});
            }
          } else if (msg.type === 'device_online' && msg.device_id) {
            setDeviceOnline(msg.device_id, Boolean(msg.online));
          } else if (msg.type === 'command_update' && msg.cmd_id) {
            updateCommandState(msg.cmd_id, msg.state, msg.error ?? null);
          }
        } catch {}
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          const wait = retryRef.current;
          retryRef.current = Math.min(30000, retryRef.current * 2);
          timer = setTimeout(connect, wait);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      ws?.close();
      setWsConnected(false);
    };
  }, [token, apiUrl, localMode, localIp]);
}
