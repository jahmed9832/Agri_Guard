import { useAppStore } from '../store/useAppStore';
import {
  AlertItem,
  AnalyticsSummary,
  BatchRecord,
  CommandRecord,
  CropProfile,
  DeviceSummary,
  StorageRecommendation,
} from '../types/protocol';

async function apiFetch<T>(path: string, init: RequestInit = {}, retryAuth = true): Promise<T> {
  const { apiUrl, token, setAuth } = useAppStore.getState();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 45000);
  try {
    const res = await fetch(`${apiUrl}${path}`, { ...init, headers, signal: controller.signal });
    if (res.status === 401 && retryAuth && !path.includes('/auth/')) {
      clearTimeout(timeoutId);
      // Auto-refresh guest session against current backend (e.g. after switching local -> Render)
      const guestRes = await fetch(`${apiUrl}/api/v1/auth/guest`, { method: 'POST' });
      if (guestRes.ok) {
        const g = await guestRes.json();
        await setAuth(g.access_token, g.user_id, g.name);
        return apiFetch<T>(path, init, false);
      }
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let msg = `HTTP ${res.status}`;
      try {
        const j = JSON.parse(text);
        if (j.detail) msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail);
      } catch {}
      throw new Error(msg);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timeoutId);
  }
}

export const api = {
  healthz: () => apiFetch<{ status: string; model: string; synthetic: boolean }>('/healthz'),

  login: (email: string, password: string) =>
    apiFetch<{ access_token: string; user_id: number; name: string; language: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (email: string, name: string, password: string, language: 'bn' | 'en') =>
    apiFetch<{ access_token: string; user_id: number; name: string; language: string }>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, name, password, language }),
    }),

  guestSession: () =>
    apiFetch<{ access_token: string; user_id: number; name: string; language: string }>('/api/v1/auth/guest', {
      method: 'POST',
    }),

  listDevices: () => apiFetch<DeviceSummary[]>('/api/v1/devices'),

  claimDevice: (device_id: string, name?: string) =>
    apiFetch<{ ok: boolean; device_id: string; name: string }>('/api/v1/devices/claim', {
      method: 'POST',
      body: JSON.stringify({ device_id, name }),
    }),

  deleteDevice: (deviceId: string) =>
    apiFetch<{ ok: boolean; deleted: string }>(`/api/v1/devices/${deviceId}`, {
      method: 'DELETE',
    }),

  getLatest: (deviceId: string) => apiFetch<any>(`/api/v1/devices/${deviceId}/latest`),

  getTelemetry: (deviceId: string, hours = 6) =>
    apiFetch<Array<any>>(`/api/v1/devices/${deviceId}/telemetry?hours=${hours}`),

  getAnalytics: (deviceId: string, hours = 24) =>
    apiFetch<AnalyticsSummary>(`/api/v1/devices/${deviceId}/analytics?hours=${hours}`),

  listProfiles: () => apiFetch<CropProfile[]>('/api/v1/profiles'),

  createProfile: (payload: Omit<CropProfile, 'id' | 'is_preset'>) =>
    apiFetch<CropProfile>('/api/v1/profiles', { method: 'POST', body: JSON.stringify(payload) }),

  applyProfile: (deviceId: string, profileId: number) =>
    apiFetch<{ ok: boolean; cmd_id: string; cfg_version: number }>(
      `/api/v1/devices/${deviceId}/apply-profile/${profileId}`,
      { method: 'POST' }
    ),

  getTargetStorage: (cropCode: string, days: number) =>
    apiFetch<StorageRecommendation>(`/api/v1/profiles/${cropCode}/target-storage?days=${days}`),

  startSession: (deviceId: string, crop_code: string, target_days: number, require_calibration = true) =>
    apiFetch<{
      ok: boolean;
      batch_id: number;
      cmd_id: string;
      prompt: string | null;
      recommendation: StorageRecommendation;
    }>(`/api/v1/devices/${deviceId}/session`, {
      method: 'POST',
      body: JSON.stringify({ crop_code, target_days, require_calibration }),
    }),

  startStorageMode: (deviceId: string, crop_code: string, target_days: number, activate = true) =>
    apiFetch<{ ok: boolean; cmd_id: string; recommendation: StorageRecommendation }>(
      `/api/v1/devices/${deviceId}/storage-mode`,
      {
        method: 'POST',
        body: JSON.stringify({ crop_code, target_days, activate }),
      }
    ),

  sendCommand: (deviceId: string, cmd: string, payload: Record<string, any> = {}) =>
    apiFetch<CommandRecord>(`/api/v1/devices/${deviceId}/commands`, {
      method: 'POST',
      body: JSON.stringify({ cmd, payload }),
    }),

  listCommands: (deviceId: string) => apiFetch<CommandRecord[]>(`/api/v1/devices/${deviceId}/commands`),

  listAlerts: (deviceId?: string, activeOnly = false) => {
    const q = new URLSearchParams();
    if (deviceId) q.set('device_id', deviceId);
    if (activeOnly) q.set('active_only', 'true');
    return apiFetch<AlertItem[]>(`/api/v1/alerts?${q.toString()}`);
  },

  ackAlert: (alertId: number) => apiFetch<{ ok: boolean }>(`/api/v1/alerts/${alertId}/ack`, { method: 'POST' }),
  resolveAlert: (alertId: number) => apiFetch<{ ok: boolean }>(`/api/v1/alerts/${alertId}/resolve`, { method: 'POST' }),

  listBatches: (deviceId: string) => apiFetch<BatchRecord[]>(`/api/v1/devices/${deviceId}/batches`),
  recordBatchOutcome: (deviceId: string, batchId: number, outcome: 'good' | 'spoiled' | 'sold_early', note?: string) =>
    apiFetch<BatchRecord>(`/api/v1/devices/${deviceId}/batches/${batchId}/outcome`, {
      method: 'POST',
      body: JSON.stringify({ outcome, outcome_note: note }),
    }),

  modelInfo: () => apiFetch<{ model: string; model_kind: string; synthetic: boolean; metadata: any }>('/api/v1/model/info'),
  modelBenchmark: () => apiFetch<{ available: boolean; benchmark?: any; per_crop?: any }>('/api/v1/model/benchmark'),

  // Local-direct mode (ESP32 AP 192.168.4.1 or LAN IP)
  localGetStatus: async (ip = '192.168.4.1') => {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 2200);
    try {
      const res = await fetch(`http://${ip}/api/status`, {
        method: 'GET',
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Local HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(tid);
    }
  },

  localSendCmd: async (ip: string, key: string, cmdObj: Record<string, any>) => {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(`http://${ip}/api/cmd`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Device-Key': key },
        body: JSON.stringify(cmdObj),
        signal: controller.signal,
      });
      const text = await res.text().catch(() => '');
      if (!res.ok) throw new Error(text || `Local HTTP ${res.status}`);
      try {
        return JSON.parse(text);
      } catch {
        return { ok: true };
      }
    } finally {
      clearTimeout(tid);
    }
  },

  // Smart Wi-Fi provisioning: tries Local AP (192.168.4.1 / localIp) first, then Cloud backend
  sendWifiToDevice: async (
    deviceId: string,
    ssid: string,
    pass: string,
    backendUrl: string,
    localIp = '192.168.4.1',
    key = 'agriguard_V1.0'
  ): Promise<'local' | 'cloud'> => {
    const cleanSsid = ssid.trim();
    if (!cleanSsid) throw new Error('Wi-Fi SSID দিন');
    const targets = localIp && localIp !== '192.168.4.1' ? ['192.168.4.1', localIp] : ['192.168.4.1'];
    let lastLocalErr: any = null;
    for (const ip of targets) {
      try {
        // Send backend URL first, then Wi-Fi credentials so AP stays responsive
        await api.localSendCmd(ip, key, { cmd: 'set_backend', url: backendUrl, interval: 2 }).catch(() => {});
        await api.localSendCmd(ip, key, { cmd: 'set_wifi', ssid: cleanSsid, pass });
        return 'local';
      } catch (err) {
        lastLocalErr = err;
      }
    }
    try {
      const { token, setAuth } = useAppStore.getState();
      if (!token) {
        const guest = await api.guestSession();
        await setAuth(guest.access_token, guest.user_id, guest.name);
      }
      await api.sendCommand(deviceId, 'set_backend', { url: backendUrl, interval: 2 }).catch(() => {});
      await api.sendCommand(deviceId, 'set_wifi', { ssid: cleanSsid, pass });
      return 'cloud';
    } catch {
      const reason = lastLocalErr?.message || 'ESP32 AP (192.168.4.1) unreachable';
      throw new Error(`${reason}. Make sure phone is connected to AgriGuard-XXXX hotspot (pass: agriguard123) and mobile data is off.`);
    }
  },
};
