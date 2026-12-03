import type { DatasetKey, UploadSlotSpec, ViewId } from './types';

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB safety guard

export const DATA_EXTENSIONS = new Set(['.csv', '.json', '.geojson']);

export const DATASET_FILENAMES: Record<DatasetKey, string> = {
  tier1: 'tier1.csv',
  clean_grid: 'clean_grid.csv',
  ablation: 'ablation.csv',
  breaking_point: 'breaking_point.csv',
  exact_twin: 'exact_twin.csv',
  f_manifest: 'f_manifest.csv',
  g2_gate: 'g2_gate.csv',
  sensors_geojson: 'sensors_PA.geojson',
  corridor_stats: 'corridor_stats.json',
  partitions_compare: 'partitions_compare.json',
  partition_pa: 'partition_PA.json',
  exact_twin_price: 'exact_twin_price.json',
  gate_E_proof: 'gate_E_proof.json',
  local_gain: 'local_gain.json',
  three_options: 'three_options.json',
};

export interface ViewSpecMeta {
  id: ViewId;
  label: string;
  requiredKeys: DatasetKey[];
  /** Unlocks the view if at least one of these keys is loaded. */
  requiredAnyOf?: DatasetKey[];
  optionalKeys: DatasetKey[];
}

export const VIEW_SPECS: ViewSpecMeta[] = [
  {
    id: 'map-replay',
    label: 'Map & Replay',
    requiredKeys: ['sensors_geojson'],
    optionalKeys: ['corridor_stats', 'partitions_compare', 'partition_pa', 'tier1', 'exact_twin', 'local_gain'],
  },
  {
    id: 'matrix',
    label: 'Matrix',
    requiredKeys: [],
    requiredAnyOf: ['tier1', 'exact_twin', 'breaking_point', 'ablation'],
    optionalKeys: ['f_manifest'],
  },
  {
    id: 'tradeoffs',
    label: 'Trade-offs',
    requiredKeys: ['tier1', 'clean_grid'],
    optionalKeys: ['g2_gate', 'gate_E_proof', 'local_gain', 'three_options'],
  },
  {
    id: 'fault-lab',
    label: 'Integrity',
    requiredKeys: [],
    requiredAnyOf: Object.keys(DATASET_FILENAMES) as DatasetKey[],
    optionalKeys: [],
  },
];

export const CORE_REQUIRED_KEYS: DatasetKey[] = [
  'sensors_geojson',
  'tier1',
  'exact_twin',
  'clean_grid',
];

export const UPLOAD_SLOTS: UploadSlotSpec[] = [
  {
    id: 'sensors_geojson',
    targetSlot: 'sensors_geojson',
    acceptKeys: ['sensors_geojson'],
    title: 'Network Sensors Map',
    description: 'Point coordinates & client groups (.geojson)',
    acceptedFormat: '.geojson',
    requiredForViews: ['map-replay'],
    optionalForViews: [],
  },
  {
    id: 'corridor_meta',
    targetSlot: 'corridor_stats',
    acceptKeys: ['corridor_stats', 'partition_pa', 'partitions_compare'],
    title: 'Corridor & Partition Stats',
    description: 'Optional road corridor stats or partition layout (.json)',
    acceptedFormat: '.json',
    requiredForViews: [],
    optionalForViews: ['map-replay'],
  },
  {
    id: 'main_runs',
    targetSlot: 'tier1',
    acceptKeys: ['tier1'],
    title: 'Main Experiment Runs',
    description: 'Per-seed benchmark runs with aggregator, attack, ratio & error metrics (.csv)',
    acceptedFormat: '.csv',
    requiredForViews: ['tradeoffs'],
    anyOfGroupForViews: { matrix: 'matrix-core' },
    optionalForViews: [],
  },
  {
    id: 'paired_runs',
    targetSlot: 'exact_twin',
    acceptKeys: ['exact_twin'],
    title: 'Paired Clean vs. Attack Runs',
    description: 'Matched clean/attack arms with train error, test error & attack_reached (.csv)',
    acceptedFormat: '.csv',
    requiredForViews: [],
    anyOfGroupForViews: { matrix: 'matrix-core' },
    optionalForViews: [],
  },
  {
    id: 'noise_grid',
    targetSlot: 'clean_grid',
    acceptKeys: ['clean_grid'],
    title: 'Natural Noise Grid',
    description: 'Clean runs sweeping update noise levels (.csv)',
    acceptedFormat: '.csv',
    requiredForViews: ['tradeoffs'],
    optionalForViews: [],
  },
  {
    id: 'breaking_sweep',
    targetSlot: 'breaking_point',
    acceptKeys: ['breaking_point'],
    title: 'Breaking-Point Ratio Sweep',
    description: 'Runs sweeping attacker ratios against a clean baseline (.csv)',
    acceptedFormat: '.csv',
    requiredForViews: [],
    anyOfGroupForViews: { matrix: 'matrix-core' },
    optionalForViews: [],
  },
  {
    id: 'ablation_grid',
    targetSlot: 'ablation',
    acceptKeys: ['ablation'],
    title: 'Factor Ablation Grid',
    description: 'Runs varying attack ratio & intensity factors (.csv)',
    acceptedFormat: '.csv',
    requiredForViews: [],
    anyOfGroupForViews: { matrix: 'matrix-core' },
    optionalForViews: [],
  },
  {
    id: 'attacker_manifest',
    targetSlot: 'f_manifest',
    acceptKeys: ['f_manifest'],
    title: 'Attacker Limit Manifest',
    description: 'Expected attacker counts (f_used) and theoretical bounds per ratio (.csv)',
    acceptedFormat: '.csv',
    requiredForViews: [],
    optionalForViews: ['matrix'],
  },
  {
    id: 'g2_analysis',
    targetSlot: 'g2_gate',
    acceptKeys: ['g2_gate', 'gate_E_proof', 'local_gain', 'three_options', 'exact_twin_price'],
    title: 'Holdout Gate & Proof Logs',
    description: 'Optional statistical comparisons & local-gain summaries (.csv / .json)',
    acceptedFormat: '.csv / .json',
    requiredForViews: [],
    optionalForViews: ['tradeoffs'],
  },
  {
    id: 'custom_any',
    targetSlot: 'custom',
    acceptKeys: [],
    title: 'Any Custom CSV or JSON',
    description: 'Upload any experiment table or summary file (any filename) for Integrity checks & Paper Claim verification',
    acceptedFormat: '.csv / .json',
    requiredForViews: [],
    optionalForViews: ['fault-lab'],
  },
];

export function getSlotTitleByKey(key: DatasetKey): string {
  const slot = UPLOAD_SLOTS.find(
    (s) => s.targetSlot === key || s.acceptKeys.includes(key)
  );
  return slot?.title ?? DATASET_FILENAMES[key];
}

/**
 * 22 categorical colors strictly outside the [340deg, 20deg] crimson hue band
 * so red remains exclusively reserved for malicious Clients and failed Gates.
 */
export const CLIENT_COLORS_22: string[] = [
  '#0EA5E9', // Sky Blue
  '#14B8A6', // Teal
  '#3B82F6', // Cobalt
  '#10B981', // Emerald
  '#6366F1', // Indigo
  '#06B6D4', // Cyan
  '#84CC16', // Lime
  '#8B5CF6', // Violet
  '#F59E0B', // Amber Gold
  '#22C55E', // Green
  '#A855F7', // Purple
  '#0284C7', // Deep Sky
  '#0D9488', // Deep Teal
  '#EAB308', // Yellow Gold
  '#2563EB', // Royal Blue
  '#65A30D', // Olive Lime
  '#7C3AED', // Deep Violet
  '#D97706', // Ochre
  '#0891B2', // Dark Cyan
  '#4F46E5', // Deep Indigo
  '#16A34A', // Forest Green
  '#64748B', // Cool Slate
];

export const SEMANTIC_COLORS = {
  maliciousDark: '#EF4444',
  maliciousLight: '#DC2626',
  blockedDark: '#F59E0B',
  blockedLight: '#D97706',
  passDark: '#10B981',
  passLight: '#059669',
  missingSlate: '#64748B',
} as const;

export function getClientColor(clientName: string, sortedClientNames: string[]): string {
  const idx = sortedClientNames.indexOf(clientName);
  if (idx >= 0) {
    return CLIENT_COLORS_22[idx % CLIENT_COLORS_22.length];
  }
  let hash = 0;
  for (let i = 0; i < clientName.length; i += 1) {
    hash = (hash * 31 + clientName.charCodeAt(i)) >>> 0;
  }
  return CLIENT_COLORS_22[hash % CLIENT_COLORS_22.length];
}

/**
 * Exact integer theoretical Byzantine Ceiling (never the asymptotic approximation).
 */
export function getByzantineCeiling(aggregator: string, nClients: number): number | null {
  if (aggregator === 'bulyan') {
    return Math.floor((nClients - 3) / 4);
  }
  if (aggregator === 'krum' || aggregator === 'multi_krum') {
    return Math.floor((nClients - 3) / 2);
  }
  return null;
}

export function getExpectedF(ratio: number, nClients: number): number {
  return Math.ceil(ratio * nClients);
}

export interface AuditDefectEntry {
  id: string;
  date: string;
  defect: string;
  detectedBy: string;
  resolution: string;
  status: 'fixed' | 'open' | 'retracted';
}

export const PROJECT_AUDIT_DEFECTS: AuditDefectEntry[] = [
  {
    id: 'DEF-01',
    date: '2026-11-26',
    defect: 'evaluate() scored MAE on the training split instead of an independent holdout',
    detectedBy: 'Reading fl.py:96',
    resolution: 'Fixed in V4-01 via temporal 70/30 train/test split',
    status: 'fixed',
  },
  {
    id: 'DEF-02',
    date: '2026-11-28',
    defect: 'clean_grid.intensity collapsed to a single constant value (0.0)',
    detectedBy: 'Distinct value count per column (R1)',
    resolution: 'Open in V3 artifact; noise % is encoded in run_id (_n00_ to _n50_)',
    status: 'open',
  },
  {
    id: 'DEF-03',
    date: '2026-11-28',
    defect: '324 rows with MAE > 100 remained marked invalid = 0',
    detectedBy: 'Threshold audit filter',
    resolution: 'Open in V3 artifact; flagged explicitly in Matrix review',
    status: 'open',
  },
  {
    id: 'DEF-04',
    date: '2026-11-28',
    defect: 'f = 4 hardcoded in aggregators.py instead of adaptive f = ceil(ratio * n_clients)',
    detectedBy: 'Call-site inspection of aggregate()',
    resolution: 'Fixed in V4-02; f_used recorded per row',
    status: 'fixed',
  },
  {
    id: 'DEF-05',
    date: '2026-11-28',
    defect: 'r_conv = 110 copied from PROTOCOL rather than measured',
    detectedBy: 'n_distinct(r_conv) == 1 check (R1)',
    resolution: 'Fixed in V4-04 (measured r_conv = 1 for ridge regression)',
    status: 'fixed',
  },
  {
    id: 'DEF-06',
    date: '2026-11-28',
    defect: 'breaking_point.csv omitted median aggregator required by Hypothesis H1',
    detectedBy: 'Design vs. artifact diff',
    resolution: 'Open until V4-06 main grid execution completes',
    status: 'open',
  },
  {
    id: 'DEF-07',
    date: '2026-11-30',
    defect: 'krum produced only 19 distinct MAE outputs across 140 tier1.csv rows',
    detectedBy: 'Distinct value count & cross-attack collapse check (R8)',
    resolution: 'Fixed in V4-03 by adding explicit attack_reached column',
    status: 'fixed',
  },
  {
    id: 'DEF-08',
    date: '2026-11-30',
    defect: 'Docstring in fl.py:88 claimed unit fix shifted MAE from 16.715 to 14.607',
    detectedBy: 'F2_test_unit_claim.py algebraic check & R7 provenance audit',
    resolution: 'Retracted fabricated number (all 3 formulas produce 16.7150)',
    status: 'retracted',
  },
  {
    id: 'DEF-09',
    date: '2026-11-30',
    defect: 'Bulyan ceiling used asymptotic 1/4 - 3/(4n) instead of integer floor((n - 3) / 4)',
    detectedBy: 'Exact bound check at n = 50 (0.2350 vs 0.2200)',
    resolution: 'Fixed in F3_three_options.py and enforced in R4',
    status: 'fixed',
  },
  {
    id: 'DEF-10',
    date: '2026-11-30',
    defect: 'Initial 93-paper corpus covered only 2/16 proposal citations',
    detectedBy: 'A13_conservation_check.py',
    resolution: 'Fixed by expanding topic corpus to 375 papers (16/16 citations)',
    status: 'fixed',
  },
];

export const GLOSSARY_HINTS: Record<string, { title: string; definition: string }> = {
  Sensor: {
    title: 'Sensor',
    definition:
      'A single California PeMS Caltrans District 11 traffic loop detector (716 in San Diego County) measuring vehicle flow along a freeway Corridor.',
  },
  Corridor: {
    title: 'Corridor',
    definition:
      'A directional freeway stretch (fwy, such as I5-N or I8-E; 26 total in the benchmark) grouping co-located Sensors before Partition merging.',
  },
  Client: {
    title: 'Client',
    definition:
      'A federated learning participant formed by grouping Sensors under a Partition (22 non-IID freeway Clients in the default P-A layout, 1 to 95 Sensors each).',
  },
  Partition: {
    title: 'Partition',
    definition:
      'The scheme mapping 716 physical Sensors into discrete Clients: P-A follows natural freeway Corridors (22 Clients), whereas P-B and P-C vary spatial group counts (k = 8, 16, 32).',
  },
  'Byzantine Ceiling': {
    title: 'Byzantine Ceiling',
    definition:
      'Strict integer maximum compromised Clients tolerated for n_clients: floor((n - 3) / 4) for bulyan (4/22 = 18.18%) and floor((n - 3) / 2) for krum (9/22 = 40.91%).',
  },
  attack_reached: {
    title: 'Blocked Attack (attack_reached = 0)',
    definition:
      'Indicates the Aggregator filter excluded all malicious Clients prior to aggregation, returning the honest-only baseline. Never interpret this as model robustness.',
  },
  f_used: {
    title: 'f_used',
    definition:
      'Integer count of assumed malicious Clients passed to the Aggregator, computed as ceil(ratio * n_clients).',
  },
  'Exact-Twin': {
    title: 'Exact-Twin Pair',
    definition:
      'Two V4 Runs with identical (aggregator, attack, ratio, seed) and f_used, differing only in arm (clean vs. attack), isolating Defense Price from seed variance.',
  },
  'Defense Price': {
    title: 'Defense Price',
    definition:
      'The MAE penalty paid by honest Clients for enabling a Byzantine-robust Aggregator, measured between clean and attack arms or against local_only.',
  },
  'Gate G2': {
    title: 'Gate G2 Failure',
    definition:
      'Pre-registered check requiring fedavg_weighted to beat local_only (Wilcoxon p < 0.05). It failed across 10/10 seeds (p = 0.000977), motivating Option C.',
  },
  'Two-Axis Trade-off': {
    title: 'Two-Axis Trade-off',
    definition:
      'Aggregators strong against Byzantine attacks (krum, bulyan) degrade worst under natural update noise (+145% to +180%), while bucketing/fedavg reverse positions.',
  },
  null: {
    title: 'Missing Measurement (null)',
    definition:
      'Absent numeric values (such as out-of-bound bulyan runs or pending V4-06 grids) are always rendered as null, never 0.',
  },
  'Holdout Split': {
    title: 'Independent Test Holdout',
    definition:
      'Evaluating a trained model on unseen held-out test samples rather than its own training split. Evaluating on training data makes accuracy look artificially better than real deployment.',
  },
};
