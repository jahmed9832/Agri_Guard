import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import i18n from '../i18n';
import {
  CommandRecord,
  CommandState,
  DecisionPayload,
  DeviceSummary,
  TelemetryData,
} from '../types/protocol';

const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://agriguard-api-g7aq.onrender.com';
export const DEFAULT_DEVICE_ID = 'CC-5253F8';

export const DEFAULT_DEVICE: DeviceSummary = {
  id: DEFAULT_DEVICE_ID,
  name: 'AgriGuard',
  fw: '4.0.0',
  online: false,
  last_seen: null,
  cfg_version: 1,
  active_profile_idx: 0,
};

export interface CriticalAlertModalData {
  deviceId: string;
  deviceName: string;
  msg: string;
  msg2: string;
  adviceEn: string;
  adviceBn: string;
}

interface AppState {
  token: string | null;
  userId: number | null;
  userName: string;
  language: 'bn' | 'en';
  darkMode: boolean;
  apiUrl: string;
  localMode: boolean;
  localIp: string;
  deviceKey: string;
  wsConnected: boolean;

  devices: DeviceSummary[];
  telemetryByDevice: Record<string, TelemetryData>;
  decisionByDevice: Record<string, DecisionPayload>;
  lastSeenByDevice: Record<string, number>;
  historyByDevice: Record<string, Array<{ ts: number; temp: number | null; hum: number | null; ratio: number }>>;
  commands: Record<string, CommandRecord>;
  criticalModal: CriticalAlertModalData | null;

  setAuth: (token: string | null, userId?: number | null, name?: string) => Promise<void>;
  hydrateToken: () => Promise<void>;
  setLanguage: (lang: 'bn' | 'en') => void;
  setDarkMode: (dark: boolean) => void;
  setApiUrl: (url: string) => void;
  setLocalMode: (enabled: boolean, ip?: string) => void;
  setDeviceKey: (key: string) => void;
  setWsConnected: (ok: boolean) => void;
  setDevices: (devs: DeviceSummary[]) => void;
  removeDevice: (deviceId: string) => void;

  ingestTelemetry: (deviceId: string, data: TelemetryData) => void;
  ingestDecision: (dec: DecisionPayload, allowPopup?: boolean) => void;
  setDeviceOnline: (deviceId: string, online: boolean) => void;

  upsertCommand: (cmd: CommandRecord) => void;
  updateCommandState: (cmdId: string, state: CommandState, error?: string | null) => void;

  setCriticalModal: (modal: CriticalAlertModalData | null) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      token: null,
      userId: null,
      userName: 'Farmer',
      language: 'en',
      darkMode: false,
      apiUrl: DEFAULT_API_URL,
      localMode: false,
      localIp: '192.168.4.1',
      deviceKey: 'agriguard_V1.0',
      wsConnected: false,

      devices: [DEFAULT_DEVICE],
      telemetryByDevice: {},
      decisionByDevice: {},
      lastSeenByDevice: {},
      historyByDevice: {},
      commands: {},
      criticalModal: null,

      setAuth: async (token, userId = null, name = 'Farmer') => {
        if (token) {
          await SecureStore.setItemAsync('agriguard_jwt', token).catch(() => {});
        } else {
          await SecureStore.deleteItemAsync('agriguard_jwt').catch(() => {});
        }
        set({ token, userId, userName: name });
      },

      hydrateToken: async () => {
        const stored = await SecureStore.getItemAsync('agriguard_jwt').catch(() => null);
        if (stored && !get().token) {
          set({ token: stored });
        }
      },

      setLanguage: (language) => {
        i18n.changeLanguage(language);
        set({ language });
      },

      setDarkMode: (darkMode) => set({ darkMode }),
      setApiUrl: (apiUrl) => set({ apiUrl: apiUrl.trim().replace(/\/+$/, '') }),
      setLocalMode: (localMode, ip) =>
        set((s) => ({ localMode, localIp: ip ? ip.trim() : s.localIp })),
      setDeviceKey: (deviceKey) => set({ deviceKey }),
      setWsConnected: (wsConnected) => set({ wsConnected }),
      setDevices: (devices) =>
        set({ devices: devices.length > 0 ? devices : [DEFAULT_DEVICE] }),

      removeDevice: (deviceId) =>
        set((s) => {
          const next = s.devices.filter((d) => d.id !== deviceId);
          return { devices: next.length > 0 ? next : [DEFAULT_DEVICE] };
        }),

      ingestTelemetry: (deviceId, data) => {
        if (!deviceId || !data) return;
        set((s) => {
          const prevHist = s.historyByDevice[deviceId] || [];
          const rawTemp = data.sensors?.temp_c;
          const rawHum = data.sensors?.hum_pct;
          const rawRatio = data.sensors?.ratio;
          const point = {
            ts: Date.now(),
            temp: typeof rawTemp === 'number' && Number.isFinite(rawTemp) ? rawTemp : null,
            hum: typeof rawHum === 'number' && Number.isFinite(rawHum) ? rawHum : null,
            ratio: typeof rawRatio === 'number' && Number.isFinite(rawRatio) ? rawRatio : 1.0,
          };
          const nextHist = [...prevHist.slice(-59), point];
          const telLevel = data.alert?.level ?? 0;
          const nextModal = telLevel < 2 && s.criticalModal?.deviceId === deviceId ? null : s.criticalModal;
          return {
            telemetryByDevice: { ...s.telemetryByDevice, [deviceId]: data },
            lastSeenByDevice: { ...s.lastSeenByDevice, [deviceId]: Date.now() },
            historyByDevice: { ...s.historyByDevice, [deviceId]: nextHist },
            criticalModal: nextModal,
          };
        });
      },

      ingestDecision: (dec, allowPopup = true) =>
        set((s) => {
          const dev = s.devices.find((d) => d.id === dec.device_id);
          const prevLevel = s.decisionByDevice[dec.device_id]?.level ?? 0;
          let nextModal = s.criticalModal;
          if (dec.level === 2 && allowPopup && prevLevel < 2) {
            nextModal = {
              deviceId: dec.device_id,
              deviceName: dev?.name || dec.device_id,
              msg: dec.msg,
              msg2: dec.msg2,
              adviceEn: dec.advice_en,
              adviceBn: dec.advice_bn,
            };
          } else if (dec.level < 2 && s.criticalModal?.deviceId === dec.device_id) {
            nextModal = null;
          }
          return {
            decisionByDevice: { ...s.decisionByDevice, [dec.device_id]: dec },
            criticalModal: nextModal,
          };
        }),

      setDeviceOnline: (deviceId, online) =>
        set((s) => ({
          devices: s.devices.map((d) => (d.id === deviceId ? { ...d, online } : d)),
        })),

      upsertCommand: (cmd) =>
        set((s) => ({
          commands: { ...s.commands, [cmd.cmd_id]: cmd },
        })),

      updateCommandState: (cmdId, state, error = null) =>
        set((s) => {
          const existing = s.commands[cmdId];
          if (!existing) return s;
          return {
            commands: {
              ...s.commands,
              [cmdId]: {
                ...existing,
                state,
                error,
                acked_at: state === 'acked' ? new Date().toISOString() : existing.acked_at,
              },
            },
          };
        }),

      setCriticalModal: (criticalModal) => set({ criticalModal }),
    }),
    {
      name: 'agriguard-storage',
      version: 3,
      migrate: (persisted: any, version: number) => {
        if (version < 2 && persisted && typeof persisted.apiUrl === 'string' && persisted.apiUrl.includes('192.168.0.190')) {
          persisted.apiUrl = DEFAULT_API_URL;
        }
        if (version < 3 && persisted && Array.isArray(persisted.devices)) {
          persisted.devices = persisted.devices.map((d: any) =>
            d?.id === 'CC-20FB3F' ? { ...d, id: DEFAULT_DEVICE_ID } : d
          );
        }
        return persisted;
      },
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        language: s.language,
        darkMode: s.darkMode,
        apiUrl: s.apiUrl,
        localIp: s.localIp,
        deviceKey: s.deviceKey,
        devices: s.devices,
        userId: s.userId,
        userName: s.userName,
      }),
    }
  )
);
