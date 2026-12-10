export interface CropProfile {
  id: number;
  idx: number;
  code: string;
  name: string;
  category: string;
  ratio_warn: number;
  ratio_crit: number;
  temp_max: number;
  temp_min: number;
  hum_max: number;
  hum_min: number;
  shelf_ref_h: number;
  q10: number;
  is_preset: boolean;
}

export interface TelemetryData {
  id: string;
  name: string;
  fw: string;
  seq: number;
  cfg_version: number;
  ts?: number;
  profile: {
    idx: number;
    code: string;
    name: string;
    ratio_warn: number;
    ratio_crit: number;
    temp_max: number;
    temp_min: number;
    hum_max: number;
    shelf_ref_h: number;
    q10: number;
  };
  sensors: {
    temp_c: number | null;
    hum_pct: number | null;
    dew_c: number | null;
    temp_base?: number | null;
    hum_base?: number | null;
    temp_band?: number;
    storage_mode?: boolean;
    target_days?: number;
    ratio: number;
    drop_per_min: number;
    nh3_ppm: number;
    warmup_s: number;
    gas_confidence: number;
    vbat_v?: number | null;
    battery_pct?: number | null;
  };
  shelf: {
    consumed_pct: number;
    remaining_h: number;
    remaining_txt: string;
    speed_x: number;
    batch_s: number;
    session_id?: number;
    est_good_h?: number;
    est_good_txt?: string;
  };
  monitoring?: {
    state?: 'warmup' | 'await_cal' | 'calibrating' | 'active';
    gas_warmup_left_s?: number;
  };
  alert: {
    level: 0 | 1 | 2;
    text: string;
    sub?: string;
    muted: boolean;
    reasons: string[];
  };
  control: {
    last_src: string;
    locked: boolean;
    screen_on: boolean;
    page: number;
    calibrating: boolean;
    buzzer_en: boolean;
  };
}

export interface DecisionPayload {
  type: 'decision';
  device_id: string;
  ts: number;
  seq_ref: number;
  level: 0 | 1 | 2;
  risk: number;
  remaining_h: number;
  confidence: number;
  msg: string;
  msg2: string;
  advice_en: string;
  advice_bn: string;
  reasons: Array<{ code: string; weight: number; detail: string }>;
  model: string;
  model_kind: string;
  synthetic: boolean;
}

export interface DeviceSummary {
  id: string;
  name: string;
  fw: string;
  online: boolean;
  last_seen: string | null;
  cfg_version: number;
  active_profile_idx: number;
}

export interface AlertItem {
  id: number;
  device_id: string;
  level: number;
  msg: string;
  msg2: string;
  advice_en: string;
  advice_bn: string;
  opened_at: string;
  acked_at: string | null;
  resolved_at: string | null;
}

export type CommandState = 'queued' | 'sent' | 'acked' | 'failed' | 'expired';

export interface CommandRecord {
  cmd_id: string;
  device_id: string;
  cmd?: string;
  state: CommandState;
  source: string;
  created_at: string;
  acked_at?: string | null;
  error?: string | null;
}

export interface StorageRecommendation {
  crop_code: string;
  crop_name: string;
  target_days: number;
  recommended_temp_c: number;
  recommended_hum_max: number;
  recommended_ratio_warn: number;
  recommended_ratio_crit: number;
  temp_min_c: number;
  temp_max_c: number;
  feasible: boolean;
  max_safe_days_at_min_temp: number;
  advice_en: string;
  advice_bn: string;
}

export interface AnalyticsSummary {
  samples: number;
  time_in_range_pct: number;
  minutes_above_temp_max: number;
  excursions: Array<{ ts: string; type: string; value: number }>;
  predicted_remaining_h: number | null;
  loss_risk_score: number;
}

export interface BatchRecord {
  id: number;
  device_id: string;
  crop_code: string;
  target_days: number | null;
  started_at: string;
  ended_at: string | null;
  outcome: 'good' | 'spoiled' | 'sold_early' | null;
  outcome_note: string | null;
}
