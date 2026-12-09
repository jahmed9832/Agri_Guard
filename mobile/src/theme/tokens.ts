export const Brand = {
  green: '#16A34A',
  greenDark: '#15803D',
  greenSoft: '#DCFCE7',
  fresh: '#16A34A',
  watch: '#D97706',
  alert: '#DC2626',
  critical: '#B91C1C',
};

export const LightTheme = {
  dark: false,
  bg: '#F8FAFC',
  card: '#FFFFFF',
  cardAlt: '#F1F5F9',
  text: '#0F172A',
  textMuted: '#64748B',
  border: '#E2E8F0',
  freshBg: '#DCFCE7',
  watchBg: '#FEF3C7',
  alertBg: '#FEE2E2',
};

export const DarkTheme = {
  dark: true,
  bg: '#0B1120',
  card: '#111827',
  cardAlt: '#1E293B',
  text: '#F8FAFC',
  textMuted: '#94A3B8',
  border: '#1E293B',
  freshBg: '#052E16',
  watchBg: '#451A03',
  alertBg: '#450A0A',
};

export type AppTheme = typeof LightTheme;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
};

export const Radius = {
  sm: 8,
  md: 14,
  lg: 20,
  full: 999,
};
