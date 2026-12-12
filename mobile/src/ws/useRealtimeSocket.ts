import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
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
  const lastAlertRef = useRef<Record<string, { level: number; msg: string }>>({});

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
            if (msg.alert) {
              ingestDecision({
                type: 'decision',
                device_id: msg.id,
                ts: msg.ts || Math.floor(Date.now() / 1000),
                seq_ref: msg.seq || 0,
                level: msg.alert.level ?? 0,
                risk: msg.alert.level >= 2 ? 0.85 : msg.alert.level === 1 ? 0.45 : 0.05,
                remaining_h: msg.shelf?.remaining_h ?? 48,
                confidence: msg.sensors?.gas_confidence ?? 0.9,
                msg: msg.alert.text || 'ALL GOOD',
                msg2: msg.alert.sub || '',
                advice_en: msg.alert.sub || '',
                advice_bn: msg.alert.sub || '',
                reasons: [],
                model: 'edge-local',
                model_kind: 'edge',
                synthetic: false,
              });
            }
          } else if (msg.type === 'telemetry' && msg.device_id) {
            ingestTelemetry(msg.device_id, msg.data);
          } else if (msg.type === 'decision' && msg.device_id) {
            ingestDecision(msg);
            const prev = lastAlertRef.current[msg.device_id] || { level: 0, msg: '' };
            if (msg.level >= 1) {
              if (prev.level === 0 || msg.level > prev.level) {
                lastAlertRef.current[msg.device_id] = { level: msg.level, msg: msg.msg || '' };
                Haptics.notificationAsync(
                  msg.level >= 2 ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Warning
                ).catch(() => {});
                const riskPct = Math.round((msg.risk || 0) * 100);
                const badge = msg.level >= 2 ? '🚨 CRITICAL' : '⚠️ WATCH';
                const lang = useAppStore.getState().language;
                const advice = lang === 'bn' ? (msg.advice_bn || msg.advice_en) : (msg.advice_en || msg.advice_bn);
                Notifications.scheduleNotificationAsync({
                  content: {
                    title: `AgriGuard ${badge} • ${msg.msg} (${riskPct}%)`,
                    body: `${advice} (Est: ~${Math.round(msg.remaining_h || 0)}h left)`,
                    color: '#16A34A',
                  },
                  trigger: null,
                }).catch(() => {});
              }
            } else {
              lastAlertRef.current[msg.device_id] = { level: 0, msg: '' };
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
          retryRef.current = Math.min(5000, retryRef.current * 2);
          timer = setTimeout(connect, wait);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !closed) {
        retryRef.current = 1000;
        if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
          if (timer) clearTimeout(timer);
          connect();
        }
      }
    });

    return () => {
      closed = true;
      sub.remove();
      if (timer) clearTimeout(timer);
      ws?.close();
      setWsConnected(false);
    };
  }, [token, apiUrl, localMode, localIp]);
}
