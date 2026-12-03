export type DatasetKey =
  | 'tier1'
  | 'clean_grid'
  | 'ablation'
  | 'breaking_point'
  | 'exact_twin'
  | 'f_manifest'
  | 'g2_gate'
  | 'sensors_geojson'
  | 'corridor_stats'
  | 'partitions_compare'
  | 'partition_pa'
  | 'exact_twin_price'
  | 'gate_E_proof'
  | 'local_gain'
  | 'three_options';

export type ViewId =
  | 'map-replay'
  | 'matrix'
  | 'tradeoffs'
  | 'fault-lab';

export interface Tier1Row {
  run_id: string;
  aggregator: string;
  attack: string;
  ratio: number;
  intensity: number;
  seed: number;
  r_conv: number;
  mae: number | null;
  rmse: number | null;
  mean_magnitude: number | null;
  worst_client_mae: number | null;
  p90_client_mae: number | null;
  wall_s: number | null;
  invalid: 0 | 1;
  /** Extracted from clean_grid run_id regex /_n(\d{2})_/; null for non-clean_grid */
  noise_pct: number | null;
}

export interface BreakingPointRow {
  run_id: string;
  aggregator: string;
  attack: string;
  ratio: number;
  intensity: number;
  seed: number;
  mae: number | null;
  rmse: number | null;
  wall_s: number | null;
  clean_baseline: number | null;
  pct_of_clean: number | null;
  above_110pct: 0 | 1 | null;
  invalid: 0 | 1;
}

export interface ExactTwinRow {
  aggregator: string;
  attack: string;
  ratio: number;
  seed: number;
  arm: 'clean' | 'attack';
  mae: number | null;
  mae_train: number | null;
  f_used: number;
  attack_reached: 0 | 1;
  wall_s: number | null;
  n_clients: number;
  /** Deterministic composite traceability key for N5 provenance */
  row_key: string;
}

export interface FManifestRow {
  ratio: number;
  aggregator: string;
  n_clients: number;
  f_used: number;
  invalid: 0 | 1;
  invalid_reason: string;
}

export interface G2GateRow {
  run_id: string;
  aggregator: string;
  condition: string;
  seed: number;
  rounds: number;
  mae: number | null;
  rmse: number | null;
  mean_magnitude: number | null;
  worst_client_mae: number | null;
  p90_client_mae: number | null;
  fpr: number | null;
  fnr: number | null;
  wall_clock_s: number | null;
  converged_round: number | null;
}

export interface SensorProperties {
  id: string;
  fwy: string;
  client: string;
  lanes: number;
  id2?: number;
  mean_daytime_2019: number;
}

export interface SensorFeature {
  type: 'Feature';
  geometry: {
    type: 'Point';
    coordinates: [number, number];
  };
  properties: SensorProperties;
}

export interface SensorsGeoJSON {
  type: 'FeatureCollection';
  meta?: Record<string, unknown>;
  features: SensorFeature[];
}

export interface CorridorStat {
  Fwy: string;
  n: number;
  mean_daytime_2019: number;
  lat: number;
  lng: number;
}

export interface PartitionCompareEntry {
  clients: number;
  size_min: number;
  size_median: number;
  size_max: number;
  size_ratio_max_over_min: number;
  gini: number;
  largest_share_pct?: number;
  emd_real?: number;
  emd_random?: number;
  emd_ratio?: number;
  pairs?: number;
}

export type PartitionsCompareMap = Record<string, PartitionCompareEntry>;

export interface PartitionPAData {
  scheme: string;
  rules: string[];
  source: string;
  n_sensors: number;
  n_clients: number;
  size_min: number;
  size_median: number;
  size_max: number;
  absorb_log: Array<Record<string, unknown>>;
  merge_log: Array<Record<string, unknown>>;
  clients: Record<string, string[]>;
}

export interface LocalGainClient {
  client: string;
  n_rows: number;
  mae_global: number;
  mae_local: number;
  gain: number;
  mean_y?: number;
  sd_y?: number;
}

export interface LocalGainLog {
  n_clients: number;
  n_client_local_better: number;
  mean_gain: number;
  spearman_size_gain: { rho?: number; p?: number } | number;
  mean_gain_small_half: number;
  mean_gain_large_half: number;
  between_client_sd_of_mean?: number;
  within_client_sd_mean?: number;
  cv_client_size?: number;
  per_client: LocalGainClient[];
}

export interface GateEProofLog {
  source: string;
  n_rows: number;
  n_common_seeds: number;
  configs: Record<string, { n: number; mean: number; sd: number; median: number; min: number; max: number }>;
  fedavg_minus_local_only: { mean: number; sd: number; n_worse: number; n: number };
  fedavg_minus_centralized: { mean: number; sd: number; n_worse: number; n: number };
  wilcoxon_p_raw: number;
}

export interface ThreeOptionsLog {
  t_per_run_s: number;
  data: Record<string, number>;
  options: Record<string, { name: string; runs: number; hours: number; risk: string; cost: string; fate_of_existing: string }>;
  bulyan_bound_integer: Record<string, number>;
  bulyan_bound_asymptotic_WRONG: Record<string, number>;
}

export interface ExactTwinPriceLog {
  aggregators: string[];
  attacks: string[];
  ratios: number[];
  n_seeds: number;
  mean_price: Record<string, Record<string, Record<string, number>>>;
  sd_price: Record<string, Record<string, Record<string, number>>>;
  n_pairs: Record<string, Record<string, Record<string, number>>>;
  config: Record<string, unknown>;
  generated_at: string;
}

export interface FileManifestEntry {
  key: DatasetKey;
  fileName: string;
  rowCount: number;
  sha256: string;
  loadMs: number;
  loadedAt: string;
}

export interface SchemaValidationError {
  fileName: string;
  rowNumber: number | null;
  columnName: string | null;
  message: string;
  suggestedSlot?: DatasetKey;
  suggestedSlotTitle?: string;
}

export interface PendingSlotMistake {
  file: File;
  fromSlot: UploadTargetSlot;
  suggestedSlot: DatasetKey;
  suggestedSlotTitle: string;
  message: string;
}

export interface CustomCsvDataset {
  id: string;
  fileName: string;
  columns: string[];
  rows: Array<Record<string, string | number | null>>;
  numericColumns: string[];
  rowCount: number;
  sha256: string;
  loadMs: number;
  loadedAt: string;
}

export interface CustomJsonDataset {
  id: string;
  fileName: string;
  data: unknown;
  entryCount: number;
  sha256: string;
  loadMs: number;
  loadedAt: string;
}

export type UploadTargetSlot = DatasetKey | 'custom';

export interface UploadSlotSpec {
  id: string;
  targetSlot: UploadTargetSlot;
  acceptKeys: DatasetKey[];
  title: string;
  description: string;
  acceptedFormat: string;
  requiredForViews: ViewId[];
  anyOfGroupForViews?: Partial<Record<ViewId, string>>;
  optionalForViews: ViewId[];
}

export interface BenchDataStore {
  tier1: Tier1Row[] | null;
  clean_grid: Tier1Row[] | null;
  ablation: Tier1Row[] | null;
  breaking_point: BreakingPointRow[] | null;
  exact_twin: ExactTwinRow[] | null;
  f_manifest: FManifestRow[] | null;
  g2_gate: G2GateRow[] | null;
  sensors_geojson: SensorsGeoJSON | null;
  corridor_stats: CorridorStat[] | null;
  partitions_compare: PartitionsCompareMap | null;
  partition_pa: PartitionPAData | null;
  exact_twin_price: ExactTwinPriceLog | null;
  gate_E_proof: GateEProofLog | null;
  local_gain: LocalGainLog | null;
  three_options: ThreeOptionsLog | null;
  manifest: Partial<Record<DatasetKey, FileManifestEntry>>;
  customCsvs: CustomCsvDataset[];
  customJsons: CustomJsonDataset[];
}

export interface ViewReadiness {
  viewId: ViewId;
  label: string;
  ready: boolean;
  requiredKeys: DatasetKey[];
  optionalKeys: DatasetKey[];
  missingRequiredFiles: string[];
  /** Individual filenames when any one of them satisfies readiness */
  missingAnyOfFiles: string[];
  missingOptionalFiles: string[];
  loadedCount: number;
}

export interface IngestInput {
  name: string;
  content: string | ArrayBuffer;
  sizeBytes: number;
}

export interface IngestResult {
  store: BenchDataStore;
  errors: SchemaValidationError[];
  skippedNonDataCount: number;
  ignoredAuxiliaryFiles: string[];
  loadedKeys: DatasetKey[];
  replacedKeys: DatasetKey[];
  loadedCustomIds: string[];
  replacedCustomIds: string[];
  totalMs: number;
}

export type GateId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'SCHEMA';

export interface GateFinding {
  id: GateId;
  status: 'pass' | 'fail' | 'idle';
  summary: string;
  affectedCount: number;
  sampleRefs: string[];
}

export type FaultId =
  | 'F5.1'
  | 'F5.2'
  | 'F5.3'
  | 'F5.4'
  | 'F5.5'
  | 'F5.6'
  | 'F5.7'
  | 'F5.8';

export interface FaultScenarioMeta {
  id: FaultId;
  title: string;
  description: string;
  targetGate: GateId;
}

export interface ProseNumberToken {
  raw: string;
  start: number;
  end: number;
  normalizedValue: number;
  matched: boolean;
  sourceFile: string | null;
  provenanceRef: string | null;
  matchKind: 'metric' | 'metadata' | null;
}

export interface ProseAuditResult {
  tokens: ProseNumberToken[];
  matchedCount: number;
  untraceableCount: number;
  finding: GateFinding;
}

export type ThemeMode = 'dark' | 'light';
export type MapMode = 'online' | 'offline';
export type CartoBasemapStyle = 'auto' | 'voyager';
