import { DATASET_FILENAMES } from './constants';
import type {
  BenchDataStore,
  DatasetKey,
  GateFinding,
  GateId,
  ProseAuditResult,
  ProseNumberToken,
  SchemaValidationError,
} from './types';

export interface GateRuleDescription {
  title: string;
  what: string;
  why: string;
}

export const GATE_DESCRIPTIONS: Record<GateId, GateRuleDescription> = {
  SCHEMA: {
    title: 'File Format & Columns',
    what: 'Checks that uploaded CSV and JSON files parse cleanly and include every expected column.',
    why: 'Missing or renamed columns can silently drop rows or misread numbers in downstream charts.',
  },
  R1: {
    title: 'Values Actually Vary Across Runs',
    what: 'Checks columns that should change (test error, noise level, rounds) are not stuck on one constant value.',
    why: 'A frozen column usually means an experiment setting was hardcoded or never wired up.',
  },
  R2: {
    title: 'No Duplicate Runs',
    what: 'Checks that no setup and random seed repeats the same key or identical outputs to 6 decimals.',
    why: 'Duplicate rows inflate sample counts and skew averages in summary tables.',
  },
  R3: {
    title: 'Attacker Count Matches Ratio',
    what: 'Checks that the recorded attacker count matches the expected share of clients rounded up to a whole client.',
    why: 'If a fixed attacker count was used instead of scaling with ratio, defense comparisons are invalid.',
  },
  R4: {
    title: 'Theoretical Limit (Bulyan)',
    what: 'Checks that runs exceeding Bulyan’s theoretical tolerance threshold for the experiment’s client count are flagged invalid.',
    why: 'Above that bound, theoretical guarantees fail; counting them as valid distorts breaking points.',
  },
  R5: {
    title: 'Independent Test Holdout',
    what: 'Checks clean runs so training error stays below held-out test error (attack runs exempted).',
    why: 'Scoring a model on its own training split makes accuracy look better than unseen deployment.',
  },
  R6: {
    title: 'Clean Baseline Consistency',
    what: 'Checks runs labeled clean or no-attack never record an attack as reaching aggregation.',
    why: 'If a baseline run claims an attack landed, run labels or logging flags were mixed up.',
  },
  R7: {
    title: 'Paper Numbers Match Data',
    what: 'Reads numbers from your pasted draft prose and checks whether each appears in loaded files.',
    why: 'Catches typos, stale draft numbers, or copy-paste slips before submission.',
  },
  R8: {
    title: 'Seed & Attack Variance',
    what: 'Checks different seeds and attacks yield distinct errors instead of collapsing to one number.',
    why: 'Identical outputs across attacks usually mean attackers were blocked at the door before training.',
  },
};

const PROVENANCE_CACHE = new WeakMap<BenchDataStore, Map<string, ProvenanceBucket>>();

const DEFAULT_N_CLIENTS = 22;
const CROSS_ATTACK_THRESHOLD = 8;
const INTRA_CELL_MIN_SEEDS = 10;
const INTRA_CELL_MIN_DISTINCT = 8;
const MAX_SAMPLE_REFS = 16;

const R1_CUSTOM_EXCLUDED_COLS = new Set([
  'seed',
  'invalid',
  'n_clients',
  'f_used',
  'attack_reached',
  'arm',
  'ratio',
  'rounds',
  'epochs',
  'k',
  'year',
  'partition',
]);

const METADATA_FIELD_NAMES = new Set([
  'seed',
  'seeds',
  'lanes',
  'invalid',
  'rowcount',
  'featurecount',
  'n_clients',
  'f_used',
  'attack_reached',
  'above_110pct',
  'noise_pct',
  'rounds',
  'r_conv',
  'converged_round',
  'n_seeds',
  'n_common_seeds',
  'n_pairs',
  'n_rows',
  'n_sensors',
  'n_client_local_better',
  'clients',
  'n_worse',
  'id',
  'id2',
  'size_min',
  'size_median',
  'size_max',
  'pairs',
  'n',
]);

const METRIC_FIELD_NAMES = new Set([
  'mae',
  'rmse',
  'mae_train',
  'mean_magnitude',
  'worst_client_mae',
  'p90_client_mae',
  'wall_s',
  'wall_clock_s',
  'ratio',
  'intensity',
  'clean_baseline',
  'pct_of_clean',
  'fpr',
  'fnr',
  'gain',
  'mae_global',
  'mae_local',
  'mean_gain',
  'mean_gain_small_half',
  'mean_gain_large_half',
  'wilcoxon_p_raw',
  'mean_price',
  'sd_price',
  'gini',
  'emd_real',
  'emd_random',
  'emd_ratio',
  'mean_daytime_2019',
  'between_client_sd_of_mean',
  'within_client_sd_mean',
  'cv_client_size',
  'mean',
  'sd',
  'median',
  'min',
  'max',
  'rho',
  'p',
  'lat',
  'lng',
  'score',
  'accuracy',
  'loss',
  'f1',
  'p_value',
  't_per_run_s',
  'hours',
  'runs',
]);

type MatchKind = 'metric' | 'metadata';

interface ProvenanceEntry {
  sourceFile: string;
  provenanceRef: string;
  matchKind: MatchKind;
}

interface ProvenanceBucket {
  metrics: ProvenanceEntry[];
  metadata: ProvenanceEntry[];
}

/** Exact integer Byzantine tolerance threshold per Aggregator (`floor((n-3)/4)` for bulyan, `floor((n-3)/2)` for krum/multi_krum). */
export function getByzantineCeiling(aggregator: string, nClients: number): number | null {
  if (!Number.isFinite(nClients) || nClients < 0) return null;
  const normalized = aggregator.trim().toLowerCase();
  if (normalized === 'bulyan') return Math.max(0, Math.floor((nClients - 3) / 4));
  if (normalized === 'krum' || normalized === 'multi_krum') {
    return Math.max(0, Math.floor((nClients - 3) / 2));
  }
  return null;
}

/** Integer `f_used` required for an adversarial ratio against `nClients`. */
export function getExpectedF(ratio: number, nClients: number): number {
  if (!Number.isFinite(ratio) || !Number.isFinite(nClients) || ratio <= 0 || nClients <= 0) {
    return 0;
  }
  return Math.ceil(Number((ratio * nClients).toFixed(12)));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function parseBinaryFlag(value: unknown): 0 | 1 {
  if (value === 1 || value === true) return 1;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === '1' || normalized === 'true') return 1;
  }
  return 0;
}

function hasAnyDataset(store: BenchDataStore): boolean {
  const keys = Object.keys(DATASET_FILENAMES) as DatasetKey[];
  return (
    keys.some((k) => store[k] !== null) ||
    store.customCsvs.length > 0 ||
    store.customJsons.length > 0
  );
}

function getFileNameForKey(store: BenchDataStore, key: DatasetKey, fallback: string): string {
  return store.manifest[key]?.fileName ?? fallback;
}

function toFixed6(value: number): string {
  return value.toFixed(6);
}

function pushRunRef(refs: string[], ref: string) {
  if (refs.length < MAX_SAMPLE_REFS && !refs.includes(ref)) {
    refs.push(ref);
  }
}

function addRefToFileMap(byFile: Map<string, string[]>, file: string, ref: string) {
  let list = byFile.get(file);
  if (!list) {
    list = [];
    byFile.set(file, list);
  }
  if (!list.includes(ref)) {
    list.push(ref);
  }
}

/** Allocates sample ref slots round-robin across failing files so no single file crowds out others. */
function collectFairSampleRefs(
  byFile: Map<string, string[]>,
  limit = MAX_SAMPLE_REFS
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const queues = [...byFile.values()];
  const indices = new Array<number>(queues.length).fill(0);

  while (result.length < limit) {
    let progressed = false;
    for (let q = 0; q < queues.length && result.length < limit; q++) {
      const list = queues[q];
      while (indices[q] < list.length) {
        const candidate = list[indices[q]++];
        if (!seen.has(candidate)) {
          seen.add(candidate);
          result.push(candidate);
          progressed = true;
          break;
        }
      }
    }
    if (!progressed) break;
  }

  return result;
}

function formatFileScope(files: string[]): string {
  if (files.length === 0) return '';
  if (files.length === 1) return ` in ${files[0]}`;
  return ` across ${files.length} files (${files.join(', ')})`;
}

function evaluateSchemaGate(
  store: BenchDataStore,
  schemaErrors: SchemaValidationError[]
): GateFinding {
  if (schemaErrors.length > 0) {
    const refsByFile = new Map<string, string[]>();
    for (const err of schemaErrors) {
      const ref = err.columnName ? `${err.fileName}:${err.columnName}` : err.fileName;
      addRefToFileMap(refsByFile, err.fileName, ref);
    }
    const uniqueFiles = [...refsByFile.keys()];
    const first = schemaErrors[0];
    const baseSummary = `${first.fileName}${first.columnName ? ` (${first.columnName})` : ''}: ${first.message}`;
    const extra =
      schemaErrors.length > 1
        ? ` (+${schemaErrors.length - 1} more across ${uniqueFiles.length} file${uniqueFiles.length === 1 ? '' : 's'})`
        : '';
    return {
      id: 'SCHEMA',
      status: 'fail',
      summary: `${baseSummary}${extra}`,
      affectedCount: schemaErrors.length,
      sampleRefs: collectFairSampleRefs(refsByFile),
    };
  }
  if (!hasAnyDataset(store)) {
    return {
      id: 'SCHEMA',
      status: 'idle',
      summary: 'Awaiting benchmark files',
      affectedCount: 0,
      sampleRefs: [],
    };
  }
  return {
    id: 'SCHEMA',
    status: 'pass',
    summary: 'All loaded CSV/JSON/GeoJSON schemas verified',
    affectedCount: 0,
    sampleRefs: [],
  };
}

function evaluateR1(store: BenchDataStore): GateFinding {
  const v3Tables: Array<{
    key: 'tier1' | 'clean_grid' | 'ablation' | 'breaking_point';
    file: string;
  }> = [
    { key: 'tier1', file: getFileNameForKey(store, 'tier1', 'tier1.csv') },
    { key: 'clean_grid', file: getFileNameForKey(store, 'clean_grid', 'clean_grid.csv') },
    { key: 'ablation', file: getFileNameForKey(store, 'ablation', 'ablation.csv') },
    { key: 'breaking_point', file: getFileNameForKey(store, 'breaking_point', 'breaking_point.csv') },
  ];

  const anyLoaded =
    v3Tables.some((t) => store[t.key] !== null) ||
    store.exact_twin !== null ||
    store.g2_gate !== null ||
    store.customCsvs.length > 0;

  if (!anyLoaded) {
    return {
      id: 'R1',
      status: 'idle',
      summary: 'Load any CSV table to check that measurement columns vary across runs',
      affectedCount: 0,
      sampleRefs: [],
    };
  }

  const findings: string[] = [];
  const findingsByFile = new Map<string, string[]>();
  const refsByFile = new Map<string, string[]>();
  const affectedRowsByFile = new Map<string, number>();

  const recordFileAffected = (file: string, rowCount: number) => {
    const prev = affectedRowsByFile.get(file) ?? 0;
    if (rowCount > prev) {
      affectedRowsByFile.set(file, rowCount);
    }
  };

  const addFinding = (file: string, message: string, ref: string) => {
    findings.push(message);
    addRefToFileMap(findingsByFile, file, message);
    addRefToFileMap(refsByFile, file, ref);
  };

  // 1) Check 10-seed cells where MAE collapsed to a single constant value
  const checkCellCollapse = (
    file: string,
    rows: Array<{
      aggregator: string;
      attack: string;
      ratio: number;
      mae: number | null;
      intensity?: number;
      noise_pct?: number | null;
    }>
  ) => {
    const cells = new Map<
      string,
      { aggregator: string; attack: string; ratio: number; values: number[] }
    >();
    for (const row of rows) {
      if (!isFiniteNumber(row.mae)) continue;
      const intensity = row.intensity ?? '';
      const noise = row.noise_pct ?? '';
      const cellKey = `${row.aggregator}|${row.attack}|${row.ratio}|${intensity}|${noise}`;
      const bucket = cells.get(cellKey);
      if (bucket) bucket.values.push(row.mae);
      else {
        cells.set(cellKey, {
          aggregator: row.aggregator,
          attack: row.attack,
          ratio: row.ratio,
          values: [row.mae],
        });
      }
    }

    let cellAffectedInFile = 0;
    for (const [cellKey, entry] of cells.entries()) {
      if (entry.values.length < INTRA_CELL_MIN_SEEDS) continue;
      if (new Set(entry.values.map(toFixed6)).size === 1) {
        const val = entry.values[0];
        cellAffectedInFile += entry.values.length;
        addFinding(
          file,
          `Column "mae" stayed frozen at ${val} across all ${entry.values.length} runs in ${file} (${entry.aggregator}, ${entry.attack}, ratio ${entry.ratio}).`,
          `${file}:${cellKey}=${val}`
        );
      }
    }
    if (cellAffectedInFile > 0) {
      recordFileAffected(file, cellAffectedInFile);
    }
  };

  for (const table of v3Tables) {
    const rows = store[table.key];
    if (!rows || rows.length === 0) continue;
    checkCellCollapse(table.file, rows);
  }

  // 2) Check dataset-level columns expected to vary
  const checkColumn = (file: string, colName: string, values: Array<number | null>) => {
    const valid = values.filter((v): v is number => isFiniteNumber(v));
    if (valid.length < 2) return;
    if (new Set(valid.map(toFixed6)).size === 1) {
      recordFileAffected(file, valid.length);
      addFinding(
        file,
        `Column "${colName}" stayed constant at ${valid[0]} across all ${valid.length} rows in ${file}.`,
        `${file}:${colName}=${valid[0]}`
      );
    }
  };

  for (const table of v3Tables) {
    const rows = store[table.key];
    if (!rows) continue;
    checkColumn(table.file, 'mae', rows.map((r) => r.mae));
    checkColumn(table.file, 'rmse', rows.map((r) => r.rmse));
    const hasAttackRuns = rows.some((r) => {
      const atk = r.attack.trim().toLowerCase();
      return (atk !== 'none' && atk !== 'clean') || (isFiniteNumber(r.ratio) && r.ratio > 0);
    });
    if (hasAttackRuns) {
      checkColumn(table.file, 'intensity', rows.map((r) => r.intensity));
    }
    if (table.key !== 'breaking_point') {
      const typed = rows as Array<{ r_conv: number }>;
      checkColumn(table.file, 'r_conv', typed.map((r) => r.r_conv));
    }
  }

  if (store.exact_twin) {
    const etFile = getFileNameForKey(store, 'exact_twin', 'exact_twin.csv');
    checkColumn(etFile, 'mae', store.exact_twin.map((r) => r.mae));
    checkColumn(etFile, 'mae_train', store.exact_twin.map((r) => r.mae_train));
    checkColumn(etFile, 'wall_s', store.exact_twin.map((r) => r.wall_s));
  }

  if (store.g2_gate) {
    const g2File = getFileNameForKey(store, 'g2_gate', 'g2_gate.csv');
    checkColumn(g2File, 'mae', store.g2_gate.map((r) => r.mae));
  }

  for (const custom of store.customCsvs) {
    if (
      custom.columns.includes('aggregator') &&
      custom.columns.includes('attack') &&
      custom.columns.includes('ratio') &&
      custom.columns.includes('mae')
    ) {
      const cellRows = custom.rows
        .filter(
          (r) =>
            typeof r.aggregator === 'string' &&
            typeof r.attack === 'string' &&
            isFiniteNumber(r.ratio)
        )
        .map((r) => ({
          aggregator: String(r.aggregator),
          attack: String(r.attack),
          ratio: Number(r.ratio),
          mae: isFiniteNumber(r.mae) ? r.mae : null,
          intensity: isFiniteNumber(r.intensity) ? r.intensity : undefined,
          noise_pct: isFiniteNumber(r.noise_pct) ? r.noise_pct : undefined,
        }));
      checkCellCollapse(custom.fileName, cellRows);
    }

    const hasAttackCol = custom.columns.includes('attack');
    const hasRatioCol = custom.columns.includes('ratio');
    const hasActiveAttackCustom =
      !hasAttackCol && !hasRatioCol
        ? true
        : custom.rows.some((r) => {
            const atk = typeof r.attack === 'string' ? r.attack.trim().toLowerCase() : '';
            const hasNonCleanAttack =
              hasAttackCol && atk !== '' && atk !== 'none' && atk !== 'clean';
            const hasPositiveRatio = hasRatioCol && isFiniteNumber(r.ratio) && r.ratio > 0;
            return hasNonCleanAttack || hasPositiveRatio;
          });

    for (const col of custom.numericColumns) {
      const lowerCol = col.toLowerCase();
      if (R1_CUSTOM_EXCLUDED_COLS.has(lowerCol)) continue;
      if (lowerCol === 'intensity' && !hasActiveAttackCustom) continue;
      checkColumn(
        custom.fileName,
        col,
        custom.rows.map((r) => (isFiniteNumber(r[col]) ? r[col] : null))
      );
    }
  }

  if (findings.length > 0) {
    const fileList = [...findingsByFile.keys()];
    let affected = 0;
    for (const count of affectedRowsByFile.values()) {
      affected += count;
    }
    const summary =
      findings.length === 1
        ? findings[0]
        : fileList.length === 1
          ? `${findings.length} constant-value findings in ${fileList[0]} — e.g., ${findings[0]}`
          : `${findings.length} constant-value findings across ${fileList.length} files (${fileList.join(', ')}) — e.g., ${findings[0]}`;
    return {
      id: 'R1',
      status: 'fail',
      summary,
      affectedCount: affected,
      sampleRefs: collectFairSampleRefs(refsByFile),
    };
  }

  return {
    id: 'R1',
    status: 'pass',
    summary: 'All measurement columns show expected variation across runs',
    affectedCount: 0,
    sampleRefs: [],
  };
}

function evaluateR2(store: BenchDataStore): GateFinding {
  const anyLoaded =
    store.tier1 !== null ||
    store.clean_grid !== null ||
    store.ablation !== null ||
    store.breaking_point !== null ||
    store.exact_twin !== null ||
    store.f_manifest !== null ||
    store.g2_gate !== null ||
    store.customCsvs.length > 0;

  if (!anyLoaded) {
    return {
      id: 'R2',
      status: 'idle',
      summary: 'Load any CSV file to check for duplicate runs or repeated rows',
      affectedCount: 0,
      sampleRefs: [],
    };
  }

  let duplicateCount = 0;
  const refsByFile = new Map<string, string[]>();

  const scanDuplicates = (file: string, keys: string[], signatures?: Array<string | null>) => {
    const seenKeys = new Set<string>();
    const seenSigs = new Set<string>();
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const sig = signatures?.[i] ?? null;
      if (seenKeys.has(k)) {
        duplicateCount++;
        addRefToFileMap(refsByFile, file, `${file}:${k}`);
      } else {
        seenKeys.add(k);
        if (sig !== null && seenSigs.has(sig)) {
          duplicateCount++;
          addRefToFileMap(refsByFile, file, `${file}:6dec:${sig}`);
        } else if (sig !== null) {
          seenSigs.add(sig);
        }
      }
    }
  };

  if (store.tier1) {
    const f = getFileNameForKey(store, 'tier1', 'tier1.csv');
    scanDuplicates(
      f,
      store.tier1.map((r) => `${r.aggregator}|${r.attack}|${r.ratio}|${r.seed}`),
      store.tier1.map((r) =>
        isFiniteNumber(r.mae) && isFiniteNumber(r.rmse) && isFiniteNumber(r.wall_s)
          ? `${r.aggregator}|${r.attack}|${r.ratio}|${toFixed6(r.mae)}|${toFixed6(r.rmse)}|${toFixed6(r.wall_s)}`
          : null
      )
    );
  }
  if (store.clean_grid) {
    const f = getFileNameForKey(store, 'clean_grid', 'clean_grid.csv');
    scanDuplicates(
      f,
      store.clean_grid.map(
        (r) => `${r.aggregator}|${r.attack}|${r.ratio}|${r.noise_pct ?? ''}|${r.seed}`
      ),
      store.clean_grid.map((r) =>
        isFiniteNumber(r.mae) && isFiniteNumber(r.rmse) && isFiniteNumber(r.wall_s)
          ? `${r.aggregator}|${r.attack}|${r.ratio}|${r.noise_pct ?? ''}|${toFixed6(r.mae)}|${toFixed6(r.rmse)}|${toFixed6(r.wall_s)}`
          : null
      )
    );
  }
  if (store.ablation) {
    const f = getFileNameForKey(store, 'ablation', 'ablation.csv');
    scanDuplicates(
      f,
      store.ablation.map(
        (r) => `${r.aggregator}|${r.attack}|${r.ratio}|${r.intensity}|${r.seed}`
      ),
      store.ablation.map((r) =>
        isFiniteNumber(r.mae) && isFiniteNumber(r.rmse) && isFiniteNumber(r.wall_s)
          ? `${r.aggregator}|${r.attack}|${r.ratio}|${r.intensity}|${toFixed6(r.mae)}|${toFixed6(r.rmse)}|${toFixed6(r.wall_s)}`
          : null
      )
    );
  }
  if (store.breaking_point) {
    const f = getFileNameForKey(store, 'breaking_point', 'breaking_point.csv');
    scanDuplicates(
      f,
      store.breaking_point.map((r) => `${r.aggregator}|${r.attack}|${r.ratio}|${r.seed}`),
      store.breaking_point.map((r) =>
        isFiniteNumber(r.mae) && isFiniteNumber(r.rmse) && isFiniteNumber(r.wall_s)
          ? `${r.aggregator}|${r.attack}|${r.ratio}|${toFixed6(r.mae)}|${toFixed6(r.rmse)}|${toFixed6(r.wall_s)}`
          : null
      )
    );
  }
  if (store.exact_twin) {
    const f = getFileNameForKey(store, 'exact_twin', 'exact_twin.csv');
    scanDuplicates(
      f,
      store.exact_twin.map((r) => `${r.aggregator}|${r.attack}|${r.ratio}|${r.seed}|${r.arm}`)
    );
  }
  if (store.f_manifest) {
    const f = getFileNameForKey(store, 'f_manifest', 'f_manifest.csv');
    scanDuplicates(
      f,
      store.f_manifest.map((r) => `${r.aggregator}|${r.ratio}`)
    );
  }
  if (store.g2_gate) {
    const f = getFileNameForKey(store, 'g2_gate', 'g2_gate.csv');
    scanDuplicates(
      f,
      store.g2_gate.map((r) => `${r.aggregator}|${r.condition}|${r.seed}`),
      store.g2_gate.map((r) =>
        isFiniteNumber(r.mae) && isFiniteNumber(r.rmse) && isFiniteNumber(r.wall_clock_s)
          ? `${r.aggregator}|${r.condition}|${toFixed6(r.mae)}|${toFixed6(r.rmse)}|${toFixed6(r.wall_clock_s)}`
          : null
      )
    );
  }

  for (const custom of store.customCsvs) {
    const hasComposite = ['aggregator', 'attack', 'ratio', 'seed'].every((c) =>
      custom.columns.includes(c)
    );
    if (hasComposite) {
      const axisCols = ['aggregator', 'attack', 'ratio', 'intensity', 'noise_pct', 'arm', 'seed'].filter(
        (c) => custom.columns.includes(c)
      );
      const keys = custom.rows.map((r) => axisCols.map((c) => String(r[c] ?? '')).join('|'));
      const hasSigCols =
        custom.columns.includes('mae') &&
        custom.columns.includes('rmse') &&
        custom.columns.includes('wall_s');
      const sigs = hasSigCols
        ? custom.rows.map((r) =>
            isFiniteNumber(r.mae) && isFiniteNumber(r.rmse) && isFiniteNumber(r.wall_s)
              ? `${r.aggregator}|${r.attack}|${r.ratio}|${toFixed6(r.mae)}|${toFixed6(r.rmse)}|${toFixed6(r.wall_s)}`
              : null
          )
        : undefined;
      scanDuplicates(custom.fileName, keys, sigs);
    } else if (custom.columns.includes('run_id')) {
      scanDuplicates(
        custom.fileName,
        custom.rows.map((r, i) => String(r.run_id ?? `row_${i + 1}`))
      );
    } else {
      scanDuplicates(
        custom.fileName,
        custom.rows.map((r) => custom.columns.map((c) => String(r[c] ?? 'null')).join('\u0001'))
      );
    }
  }

  if (duplicateCount > 0) {
    const failingFiles = [...refsByFile.keys()];
    return {
      id: 'R2',
      status: 'fail',
      summary: `Found ${duplicateCount} duplicate row${duplicateCount === 1 ? '' : 's'} or repeated run key${duplicateCount === 1 ? '' : 's'}${formatFileScope(failingFiles)}.`,
      affectedCount: duplicateCount,
      sampleRefs: collectFairSampleRefs(refsByFile),
    };
  }

  return {
    id: 'R2',
    status: 'pass',
    summary: 'No duplicate runs or identical rows found.',
    affectedCount: 0,
    sampleRefs: [],
  };
}

function evaluateR3(store: BenchDataStore): GateFinding {
  const customR3 = store.customCsvs.filter((c) =>
    ['ratio', 'n_clients', 'f_used'].every((col) => c.columns.includes(col))
  );

  if (!store.exact_twin && !store.f_manifest && customR3.length === 0) {
    return {
      id: 'R3',
      status: 'idle',
      summary: 'Runs on any table containing ratio, client count, and attacker count columns.',
      affectedCount: 0,
      sampleRefs: [],
    };
  }

  let mismatches = 0;
  const refsByFile = new Map<string, string[]>();

  const checkR3Row = (
    file: string,
    refPrefix: string,
    ratio: number,
    nClients: number,
    fUsed: number,
    formatMismatchRef: (expected: number) => string
  ) => {
    if (!Number.isFinite(ratio) || ratio < 0 || ratio > 1) {
      mismatches++;
      addRefToFileMap(refsByFile, file, `${refPrefix} (invalid ratio ${ratio})`);
      return;
    }
    if (!Number.isFinite(nClients) || nClients <= 0) {
      mismatches++;
      addRefToFileMap(refsByFile, file, `${refPrefix} (invalid n_clients ${nClients})`);
      return;
    }
    if (!Number.isFinite(fUsed)) {
      mismatches++;
      addRefToFileMap(refsByFile, file, `${refPrefix} (invalid f_used ${fUsed})`);
      return;
    }
    const expected = getExpectedF(ratio, nClients);
    if (fUsed !== expected) {
      mismatches++;
      addRefToFileMap(refsByFile, file, formatMismatchRef(expected));
    }
  };

  if (store.exact_twin) {
    const etFile = getFileNameForKey(store, 'exact_twin', 'exact_twin.csv');
    for (const row of store.exact_twin) {
      checkR3Row(
        etFile,
        row.row_key,
        row.ratio,
        row.n_clients,
        row.f_used,
        (expected) => `${row.row_key} (got ${row.f_used}, expected ${expected})`
      );
    }
  }

  if (store.f_manifest) {
    const fFile = getFileNameForKey(store, 'f_manifest', 'f_manifest.csv');
    for (const row of store.f_manifest) {
      const refPrefix = `${fFile}:${row.aggregator}@${row.ratio}`;
      checkR3Row(
        fFile,
        refPrefix,
        row.ratio,
        row.n_clients,
        row.f_used,
        (expected) => `${refPrefix} (${row.f_used} != ${expected})`
      );
    }
  }

  for (const custom of customR3) {
    for (let i = 0; i < custom.rows.length; i++) {
      const row = custom.rows[i];
      if (
        typeof row.ratio !== 'number' ||
        typeof row.n_clients !== 'number' ||
        typeof row.f_used !== 'number'
      ) {
        continue;
      }
      const refPrefix = `${custom.fileName}:row ${i + 1}`;
      checkR3Row(
        custom.fileName,
        refPrefix,
        row.ratio,
        row.n_clients,
        row.f_used,
        (expected) => `${refPrefix} (got ${row.f_used}, expected ${expected})`
      );
    }
  }

  if (mismatches > 0) {
    const failingFiles = [...refsByFile.keys()];
    return {
      id: 'R3',
      status: 'fail',
      summary: `Attacker count (f_used) does not match the rounded-up share of clients on ${mismatches} row${mismatches === 1 ? '' : 's'}${formatFileScope(failingFiles)}.`,
      affectedCount: mismatches,
      sampleRefs: collectFairSampleRefs(refsByFile),
    };
  }

  return {
    id: 'R3',
    status: 'pass',
    summary: 'Recorded attacker counts match the client ratio on every row.',
    affectedCount: 0,
    sampleRefs: [],
  };
}

function evaluateR4(store: BenchDataStore): GateFinding {
  const customR4 = store.customCsvs.filter((c) =>
    ['aggregator', 'ratio', 'invalid'].every((col) => c.columns.includes(col))
  );

  if (!store.breaking_point && !store.f_manifest && !store.ablation && customR4.length === 0) {
    return {
      id: 'R4',
      status: 'idle',
      summary: 'Runs on any table with aggregator, ratio, and invalid columns (checks Bulyan tolerance limits).',
      affectedCount: 0,
      sampleRefs: [],
    };
  }

  let unflagged = 0;
  const refsByFile = new Map<string, string[]>();
  const failingLimits: string[] = [];

  const checkRow = (
    file: string,
    ref: string,
    aggregator: string,
    ratio: number,
    nClients: number,
    invalid: 0 | 1
  ) => {
    const normAgg = aggregator.trim().toLowerCase();
    if (normAgg !== 'bulyan') return;
    if (!Number.isFinite(ratio) || ratio < 0 || !Number.isFinite(nClients) || nClients <= 0) {
      return;
    }
    const ceiling = getByzantineCeiling(normAgg, nClients);
    if (ceiling === null) return;
    if (getExpectedF(ratio, nClients) > ceiling && invalid === 0) {
      unflagged++;
      const limitLabel = `${ceiling}/${nClients} = ${((ceiling / nClients) * 100).toFixed(1)}%`;
      if (!failingLimits.includes(limitLabel)) {
        failingLimits.push(limitLabel);
      }
      addRefToFileMap(refsByFile, file, ref);
    }
  };

  if (store.breaking_point) {
    const bpFile = getFileNameForKey(store, 'breaking_point', 'breaking_point.csv');
    for (const row of store.breaking_point) {
      checkRow(bpFile, row.run_id, row.aggregator, row.ratio, DEFAULT_N_CLIENTS, row.invalid);
    }
  }

  if (store.f_manifest) {
    const fFile = getFileNameForKey(store, 'f_manifest', 'f_manifest.csv');
    for (const row of store.f_manifest) {
      checkRow(
        fFile,
        `${fFile}:${row.aggregator}@${row.ratio}`,
        row.aggregator,
        row.ratio,
        row.n_clients,
        row.invalid
      );
    }
  }

  if (store.ablation) {
    const abFile = getFileNameForKey(store, 'ablation', 'ablation.csv');
    for (const row of store.ablation) {
      checkRow(abFile, row.run_id, row.aggregator, row.ratio, DEFAULT_N_CLIENTS, row.invalid);
    }
  }

  for (const custom of customR4) {
    const hasNClients = custom.columns.includes('n_clients');
    for (let i = 0; i < custom.rows.length; i++) {
      const row = custom.rows[i];
      if (typeof row.aggregator !== 'string' || !isFiniteNumber(row.ratio)) continue;
      const nClients =
        hasNClients && isFiniteNumber(row.n_clients) && row.n_clients > 0
          ? row.n_clients
          : DEFAULT_N_CLIENTS;
      const invalid: 0 | 1 = parseBinaryFlag(row.invalid);
      const ref =
        typeof row.run_id === 'string' && row.run_id
          ? row.run_id
          : `${custom.fileName}:row ${i + 1}`;
      checkRow(custom.fileName, ref, row.aggregator, row.ratio, nClients, invalid);
    }
  }

  if (unflagged > 0) {
    const limitSummary = failingLimits.join(', ');
    const failingFiles = [...refsByFile.keys()];
    return {
      id: 'R4',
      status: 'fail',
      summary: `${unflagged} out-of-bound bulyan run${unflagged === 1 ? '' : 's'} exceeded the safety limit (${limitSummary})${formatFileScope(failingFiles)} without being marked invalid.`,
      affectedCount: unflagged,
      sampleRefs: collectFairSampleRefs(refsByFile),
    };
  }

  return {
    id: 'R4',
    status: 'pass',
    summary: 'All out-of-bound bulyan runs are properly marked invalid.',
    affectedCount: 0,
    sampleRefs: [],
  };
}

function evaluateR5(store: BenchDataStore): GateFinding {
  const customR5 = store.customCsvs.filter(
    (c) => c.columns.includes('mae') && c.columns.includes('mae_train')
  );

  if (!store.exact_twin && customR5.length === 0) {
    return {
      id: 'R5',
      status: 'idle',
      summary: 'Runs on any table containing both training error (mae_train) and test error (mae) columns.',
      affectedCount: 0,
      sampleRefs: [],
    };
  }

  let violations = 0;
  const refsByFile = new Map<string, string[]>();

  if (store.exact_twin) {
    const etFile = getFileNameForKey(store, 'exact_twin', 'exact_twin.csv');
    for (const row of store.exact_twin) {
      if (!isFiniteNumber(row.mae) || !isFiniteNumber(row.mae_train)) continue;
      const arm = row.arm.trim().toLowerCase();
      const cleanOverfit = arm === 'clean' && row.mae_train >= row.mae;
      const exactLeak = row.mae_train === row.mae;
      if (cleanOverfit || exactLeak) {
        violations++;
        addRefToFileMap(refsByFile, etFile, row.row_key);
      }
    }
  }

  for (const custom of customR5) {
    const hasArm = custom.columns.includes('arm');
    const hasAttack = custom.columns.includes('attack');
    for (let i = 0; i < custom.rows.length; i++) {
      const row = custom.rows[i];
      if (!isFiniteNumber(row.mae) || !isFiniteNumber(row.mae_train)) continue;
      const arm = typeof row.arm === 'string' ? row.arm.trim().toLowerCase() : '';
      const attack = typeof row.attack === 'string' ? row.attack.trim().toLowerCase() : '';
      const isClean = hasArm
        ? arm === 'clean'
        : hasAttack
          ? attack === 'none' || attack === 'clean' || attack === 'benign'
          : true;
      const cleanOverfit = isClean && row.mae_train >= row.mae;
      const exactLeak = row.mae_train === row.mae;
      if (cleanOverfit || exactLeak) {
        violations++;
        addRefToFileMap(refsByFile, custom.fileName, `${custom.fileName}:row ${i + 1}`);
      }
    }
  }

  if (violations > 0) {
    const failingFiles = [...refsByFile.keys()];
    return {
      id: 'R5',
      status: 'fail',
      summary: `${violations} row${violations === 1 ? '' : 's'}${formatFileScope(failingFiles)} showed training error matching or exceeding held-out test error.`,
      affectedCount: violations,
      sampleRefs: collectFairSampleRefs(refsByFile),
    };
  }

  return {
    id: 'R5',
    status: 'pass',
    summary: 'Training error stays below held-out test error on all clean runs.',
    affectedCount: 0,
    sampleRefs: [],
  };
}

function evaluateR6(store: BenchDataStore): GateFinding {
  const customR6 = store.customCsvs.filter(
    (c) =>
      c.columns.includes('attack_reached') &&
      (c.columns.includes('arm') || c.columns.includes('attack'))
  );

  if (!store.exact_twin && customR6.length === 0) {
    return {
      id: 'R6',
      status: 'idle',
      summary: 'Runs on any table with attack_reached and clean/attack arm labels.',
      affectedCount: 0,
      sampleRefs: [],
    };
  }

  let violations = 0;
  const refsByFile = new Map<string, string[]>();

  if (store.exact_twin) {
    const etFile = getFileNameForKey(store, 'exact_twin', 'exact_twin.csv');
    for (const row of store.exact_twin) {
      const arm = row.arm.trim().toLowerCase();
      const attack = row.attack.trim().toLowerCase();
      const isClean =
        arm === 'clean' || attack === 'none' || attack === 'clean' || attack === 'benign';
      if (row.attack_reached === 1 && isClean) {
        violations++;
        addRefToFileMap(refsByFile, etFile, row.row_key);
      }
    }
  }

  for (const custom of customR6) {
    for (let i = 0; i < custom.rows.length; i++) {
      const row = custom.rows[i];
      const arm = typeof row.arm === 'string' ? row.arm.trim().toLowerCase() : '';
      const attack = typeof row.attack === 'string' ? row.attack.trim().toLowerCase() : '';
      const isClean =
        arm === 'clean' || attack === 'none' || attack === 'clean' || attack === 'benign';
      if (parseBinaryFlag(row.attack_reached) === 1 && isClean) {
        violations++;
        addRefToFileMap(refsByFile, custom.fileName, `${custom.fileName}:row ${i + 1}`);
      }
    }
  }

  if (violations > 0) {
    const failingFiles = [...refsByFile.keys()];
    return {
      id: 'R6',
      status: 'fail',
      summary: `${violations} clean baseline row${violations === 1 ? '' : 's'}${formatFileScope(failingFiles)} recorded an attack as reaching aggregation.`,
      affectedCount: violations,
      sampleRefs: collectFairSampleRefs(refsByFile),
    };
  }

  return {
    id: 'R6',
    status: 'pass',
    summary: 'Zero baseline contamination across all clean runs.',
    affectedCount: 0,
    sampleRefs: [],
  };
}

function classifyFieldKind(fieldOrPath: string, value: number): MatchKind {
  const leaf = (fieldOrPath.split('.').pop() ?? fieldOrPath).replace(/\[\d+\]/g, '').toLowerCase();
  if (METADATA_FIELD_NAMES.has(leaf)) return 'metadata';
  if (METRIC_FIELD_NAMES.has(leaf)) return 'metric';
  if (!Number.isInteger(value)) return 'metric';
  if (
    /^(n|n_|num_|total_|count|row|seed|lane|client|invalid|flag|round|step|epoch|id)/.test(leaf) ||
    /(count|rows|seeds|lanes|clients|invalid|rounds|flag)$/.test(leaf)
  ) {
    return 'metadata';
  }
  return 'metric';
}

function addNumberToPool(
  pool: Map<string, ProvenanceBucket>,
  value: number | null | undefined,
  sourceFile: string,
  provenanceRef: string,
  matchKind: MatchKind
) {
  if (value === null || value === undefined || !Number.isFinite(value)) return;
  const keys = new Set<string>([
    String(value),
    value.toFixed(6).replace(/\.?0+$/, ''),
    value.toFixed(4).replace(/\.?0+$/, ''),
    value.toFixed(2).replace(/\.?0+$/, ''),
  ]);
  for (const k of keys) {
    let bucket = pool.get(k);
    if (!bucket) {
      bucket = { metrics: [], metadata: [] };
      pool.set(k, bucket);
    }
    const targetList = matchKind === 'metric' ? bucket.metrics : bucket.metadata;
    if (
      targetList.length < 6 &&
      !targetList.some((e) => e.sourceFile === sourceFile && e.provenanceRef === provenanceRef)
    ) {
      targetList.push({ sourceFile, provenanceRef, matchKind });
    }
  }
}

function walkJsonNumbers(
  node: unknown,
  pool: Map<string, ProvenanceBucket>,
  sourceFile: string,
  pathPrefix: string,
  lastKey = ''
) {
  if (typeof node === 'number') {
    addNumberToPool(pool, node, sourceFile, pathPrefix, classifyFieldKind(lastKey || pathPrefix, node));
    return;
  }
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      walkJsonNumbers(node[i], pool, sourceFile, `${pathPrefix}[${i}]`, lastKey);
    }
    return;
  }
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      walkJsonNumbers(v, pool, sourceFile, `${pathPrefix}.${k}`, k);
    }
  }
}

function buildProvenancePool(store: BenchDataStore): Map<string, ProvenanceBucket> {
  const cached = PROVENANCE_CACHE.get(store);
  if (cached) return cached;

  const pool = new Map<string, ProvenanceBucket>();

  const csvSlices: Array<[string, Array<Record<string, unknown>> | null, string]> = [
    [getFileNameForKey(store, 'exact_twin', 'exact_twin.csv'), store.exact_twin as unknown as Array<Record<string, unknown>> | null, 'row_key'],
    [getFileNameForKey(store, 'f_manifest', 'f_manifest.csv'), store.f_manifest as unknown as Array<Record<string, unknown>> | null, 'aggregator'],
    [getFileNameForKey(store, 'tier1', 'tier1.csv'), store.tier1 as unknown as Array<Record<string, unknown>> | null, 'run_id'],
    [getFileNameForKey(store, 'clean_grid', 'clean_grid.csv'), store.clean_grid as unknown as Array<Record<string, unknown>> | null, 'run_id'],
    [getFileNameForKey(store, 'ablation', 'ablation.csv'), store.ablation as unknown as Array<Record<string, unknown>> | null, 'run_id'],
    [getFileNameForKey(store, 'breaking_point', 'breaking_point.csv'), store.breaking_point as unknown as Array<Record<string, unknown>> | null, 'run_id'],
    [getFileNameForKey(store, 'g2_gate', 'g2_gate.csv'), store.g2_gate as unknown as Array<Record<string, unknown>> | null, 'run_id'],
  ];

  for (const [file, rows, idField] of csvSlices) {
    if (!rows) continue;
    addNumberToPool(pool, rows.length, file, `${file} (${rows.length} rows)`, 'metadata');
    for (const row of rows) {
      const ref = String(row[idField] ?? file);
      for (const [col, value] of Object.entries(row)) {
        if (typeof value === 'number') {
          addNumberToPool(pool, value, file, `${col} · ${ref}`, classifyFieldKind(col, value));
        }
      }
    }
  }

  for (const custom of store.customCsvs) {
    addNumberToPool(
      pool,
      custom.rowCount,
      custom.fileName,
      `${custom.fileName} (${custom.rowCount} rows)`,
      'metadata'
    );
    const idCol =
      custom.columns.find((c) => c === 'run_id' || c === 'row_key' || c === 'experiment' || c === 'aggregator') ??
      custom.columns[0];
    for (let i = 0; i < custom.rows.length; i++) {
      const row = custom.rows[i];
      const ref = idCol && row[idCol] !== null ? String(row[idCol]) : `row ${i + 1}`;
      for (const col of custom.columns) {
        const value = row[col];
        if (typeof value === 'number') {
          addNumberToPool(
            pool,
            value,
            custom.fileName,
            `${col} · ${ref}`,
            classifyFieldKind(col, value)
          );
        }
      }
    }
  }

  const jsonSlices: Array<[string, unknown]> = [
    [getFileNameForKey(store, 'corridor_stats', 'corridor_stats.json'), store.corridor_stats],
    [getFileNameForKey(store, 'partitions_compare', 'partitions_compare.json'), store.partitions_compare],
    [getFileNameForKey(store, 'partition_pa', 'partition_PA.json'), store.partition_pa],
    [getFileNameForKey(store, 'exact_twin_price', 'exact_twin_price.json'), store.exact_twin_price],
    [getFileNameForKey(store, 'gate_E_proof', 'gate_E_proof.json'), store.gate_E_proof],
    [getFileNameForKey(store, 'local_gain', 'local_gain.json'), store.local_gain],
    [getFileNameForKey(store, 'three_options', 'three_options.json'), store.three_options],
  ];
  for (const [file, data] of jsonSlices) {
    if (data !== null) {
      walkJsonNumbers(data, pool, file, file);
    }
  }

  for (const customJson of store.customJsons) {
    addNumberToPool(
      pool,
      customJson.entryCount,
      customJson.fileName,
      `${customJson.fileName} (${customJson.entryCount} entries)`,
      'metadata'
    );
    walkJsonNumbers(customJson.data, pool, customJson.fileName, customJson.fileName);
  }

  if (store.sensors_geojson) {
    const geoFile = getFileNameForKey(store, 'sensors_geojson', 'sensors_PA.geojson');
    addNumberToPool(
      pool,
      store.sensors_geojson.features.length,
      geoFile,
      'featureCount',
      'metadata'
    );
    for (const feat of store.sensors_geojson.features) {
      addNumberToPool(
        pool,
        feat.properties.lanes,
        geoFile,
        `lanes · ${feat.properties.id}`,
        'metadata'
      );
      addNumberToPool(
        pool,
        feat.properties.mean_daytime_2019,
        geoFile,
        `mean_daytime_2019 · ${feat.properties.id}`,
        'metric'
      );
    }
  }

  PROVENANCE_CACHE.set(store, pool);
  return pool;
}

/** Extracts standalone prose numerals (including negatives, scientific notation, and `,`/`.`) and cross-checks them against loaded CSV/JSON provenance. */
export function auditProseNumbers(prose: string, store: BenchDataStore): ProseAuditResult {
  const trimmed = prose.trim();
  if (!trimmed || !hasAnyDataset(store)) {
    return {
      tokens: [],
      matchedCount: 0,
      untraceableCount: 0,
      finding: {
        id: 'R7',
        status: 'idle',
        summary: hasAnyDataset(store)
          ? 'Paste draft paper prose to verify every number against loaded files'
          : 'Load any CSV or JSON file first, then verify prose numbers under R7',
        affectedCount: 0,
        sampleRefs: [],
      },
    };
  }

  const pool = buildProvenancePool(store);
  const numCore = String.raw`(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?(?:[eE][+-]?\d+)?)`;
  const regex = new RegExp(
    String.raw`(?<![A-Za-z0-9_.\-–])(-?${numCore}(?:[-–]${numCore})*)(?![A-Za-z0-9_])`,
    'g'
  );
  const firstPartRegex = new RegExp(`^-?${numCore}`);
  const nextPartRegex = new RegExp(`^${numCore}`);
  const tokens: ProseNumberToken[] = [];
  const untraceableRefs: string[] = [];

  for (const match of prose.matchAll(regex)) {
    const rawGroup = match[0];
    const groupStart = match.index ?? 0;
    const subTokens: Array<{ raw: string; start: number; end: number }> = [];
    const firstMatch = rawGroup.match(firstPartRegex);
    if (firstMatch) {
      subTokens.push({
        raw: firstMatch[0],
        start: groupStart,
        end: groupStart + firstMatch[0].length,
      });
      let pos = firstMatch[0].length;
      while (pos < rawGroup.length) {
        pos += 1; // skip '-' or '–' separator
        const nextMatch = rawGroup.slice(pos).match(nextPartRegex);
        if (!nextMatch) break;
        subTokens.push({
          raw: nextMatch[0],
          start: groupStart + pos,
          end: groupStart + pos + nextMatch[0].length,
        });
        pos += nextMatch[0].length;
      }
    }

    for (const { raw, start, end } of subTokens) {
      const candidates: number[] = [];
      if (/^-?\d{1,3}(?:,\d{3})+$/.test(raw)) {
        const asInt = Number(raw.replace(/,/g, ''));
        const asDec = Number(raw.replace(/,/g, '.'));
        if (pool.has(String(asInt))) {
          candidates.push(asInt);
        } else {
          candidates.push(asDec, asInt);
        }
      } else if (raw.includes(',') && !raw.includes('.')) {
        candidates.push(Number(raw.replace(',', '.')));
      } else {
        candidates.push(Number(raw.replace(/,/g, '')));
      }

      let hit: ProvenanceEntry | null = null;
      let chosenValue = candidates[0];

      const lookupBucket = (candidate: number): ProvenanceBucket | undefined =>
        pool.get(String(candidate)) ?? pool.get(candidate.toFixed(6).replace(/\.?0+$/, ''));

      // Prioritize 'metric' provenance matches over 'metadata' matches
      for (const candidate of candidates) {
        if (!Number.isFinite(candidate)) continue;
        const bucket = lookupBucket(candidate);
        if (bucket && bucket.metrics.length > 0) {
          hit = bucket.metrics[0];
          chosenValue = candidate;
          break;
        }
      }

      if (!hit) {
        for (const candidate of candidates) {
          if (!Number.isFinite(candidate)) continue;
          const bucket = lookupBucket(candidate);
          if (bucket && bucket.metadata.length > 0) {
            hit = bucket.metadata[0];
            chosenValue = candidate;
            break;
          }
        }
      }

      tokens.push({
        raw,
        start,
        end,
        normalizedValue: chosenValue,
        matched: hit !== null,
        sourceFile: hit?.sourceFile ?? null,
        provenanceRef: hit?.provenanceRef ?? null,
        matchKind: hit?.matchKind ?? null,
      });

      if (!hit) {
        pushRunRef(untraceableRefs, raw);
      }
    }
  }

  const matchedCount = tokens.filter((t) => t.matched).length;
  const untraceableCount = tokens.length - matchedCount;

  if (untraceableCount > 0) {
    const extraUntraceable =
      untraceableCount > untraceableRefs.length
        ? ` (+${untraceableCount - untraceableRefs.length} more)`
        : '';
    return {
      tokens,
      matchedCount,
      untraceableCount,
      finding: {
        id: 'R7',
        status: 'fail',
        summary: `Found ${untraceableCount} untraceable number(s) in prose: ${untraceableRefs.join(', ')}${extraUntraceable}`,
        affectedCount: untraceableCount,
        sampleRefs: untraceableRefs,
      },
    };
  }

  return {
    tokens,
    matchedCount,
    untraceableCount: 0,
    finding: {
      id: 'R7',
      status: 'pass',
      summary:
        matchedCount > 0
          ? `All ${matchedCount} prose number(s) matched loaded provenance`
          : 'No numeric claims found in prose input',
      affectedCount: 0,
      sampleRefs: [],
    },
  };
}

/** Builds a neutral 1-sentence example claim dynamically from 1-2 real metric values in whatever files are currently loaded plus 1 guaranteed unverified decimal. */
export function buildExampleProseClaim(store: BenchDataStore): string {
  interface MetricSample {
    fileName: string;
    label: string;
    value: number;
    formatted: string;
  }

  const samples: MetricSample[] = [];
  const formatVal = (v: number): string =>
    Number.isInteger(v) ? String(v) : Number(v.toFixed(4)).toString();

  const pushSample = (fileName: string, label: string, value: number | null | undefined) => {
    if (samples.length >= 2) return;
    if (typeof value !== 'number' || !Number.isFinite(value)) return;
    const formatted = formatVal(value);
    if (samples.some((s) => s.formatted === formatted && s.label === label)) return;
    samples.push({ fileName, label, value, formatted });
  };

  if (store.exact_twin) {
    const f = getFileNameForKey(store, 'exact_twin', 'exact_twin.csv');
    for (const r of store.exact_twin) {
      if (r.mae !== null) {
        pushSample(f, 'mae', r.mae);
        if (r.mae_train !== null && r.mae_train !== r.mae) pushSample(f, 'mae_train', r.mae_train);
        if (samples.length >= 2) break;
      }
    }
  }

  const tierTables: Array<'tier1' | 'clean_grid' | 'ablation'> = ['tier1', 'clean_grid', 'ablation'];
  for (const key of tierTables) {
    const rows = store[key];
    if (!rows || samples.length >= 2) continue;
    const f = getFileNameForKey(store, key, `${key}.csv`);
    for (const r of rows) {
      if (r.mae !== null) {
        pushSample(f, 'mae', r.mae);
        if (r.rmse !== null && r.rmse !== r.mae) pushSample(f, 'rmse', r.rmse);
        if (samples.length >= 2) break;
      }
    }
  }

  if (store.breaking_point && samples.length < 2) {
    const f = getFileNameForKey(store, 'breaking_point', 'breaking_point.csv');
    for (const r of store.breaking_point) {
      if (r.mae !== null) {
        pushSample(f, 'mae', r.mae);
        if (samples.length >= 2) break;
      }
    }
  }

  if (store.g2_gate && samples.length < 2) {
    const f = getFileNameForKey(store, 'g2_gate', 'g2_gate.csv');
    for (const r of store.g2_gate) {
      if (r.mae !== null) {
        pushSample(f, 'mae', r.mae);
        if (samples.length >= 2) break;
      }
    }
  }

  for (const custom of store.customCsvs) {
    if (samples.length >= 2) break;
    const metricCols = custom.numericColumns.filter(
      (col) => !R1_CUSTOM_EXCLUDED_COLS.has(col.toLowerCase()) && col.toLowerCase() !== 'ratio'
    );
    const colsToCheck = metricCols.length > 0 ? metricCols : custom.numericColumns;
    for (const row of custom.rows) {
      for (const col of colsToCheck) {
        const val = row[col];
        if (typeof val === 'number') {
          pushSample(custom.fileName, col, val);
          if (samples.length >= 2) break;
        }
      }
      if (samples.length >= 2) break;
    }
  }

  const walkFirstMetrics = (fileName: string, node: unknown, label = 'value') => {
    if (samples.length >= 2) return;
    if (typeof node === 'number' && Number.isFinite(node)) {
      if (classifyFieldKind(label, node) === 'metric') {
        pushSample(fileName, label, node);
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        walkFirstMetrics(fileName, item, label);
        if (samples.length >= 2) break;
      }
      return;
    }
    if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        walkFirstMetrics(fileName, v, k);
        if (samples.length >= 2) break;
      }
    }
  };

  if (samples.length < 2) {
    const jsonChecks: Array<[string, unknown]> = [
      [getFileNameForKey(store, 'gate_E_proof', 'gate_E_proof.json'), store.gate_E_proof],
      [getFileNameForKey(store, 'local_gain', 'local_gain.json'), store.local_gain],
      [getFileNameForKey(store, 'exact_twin_price', 'exact_twin_price.json'), store.exact_twin_price],
      [getFileNameForKey(store, 'three_options', 'three_options.json'), store.three_options],
      [getFileNameForKey(store, 'corridor_stats', 'corridor_stats.json'), store.corridor_stats],
      [getFileNameForKey(store, 'partitions_compare', 'partitions_compare.json'), store.partitions_compare],
    ];
    for (const [f, data] of jsonChecks) {
      if (data !== null) walkFirstMetrics(f, data);
      if (samples.length >= 2) break;
    }
  }

  for (const customJson of store.customJsons) {
    if (samples.length >= 2) break;
    walkFirstMetrics(customJson.fileName, customJson.data);
  }

  if (store.sensors_geojson && samples.length < 2) {
    const f = getFileNameForKey(store, 'sensors_geojson', 'sensors_PA.geojson');
    for (const feat of store.sensors_geojson.features) {
      pushSample(f, 'mean_daytime_2019', feat.properties.mean_daytime_2019);
      if (samples.length >= 2) break;
    }
  }

  if (store.f_manifest && samples.length === 0) {
    const f = getFileNameForKey(store, 'f_manifest', 'f_manifest.csv');
    for (const r of store.f_manifest) {
      pushSample(f, 'ratio', r.ratio);
      if (samples.length >= 2) break;
    }
  }

  const pool = buildProvenancePool(store);
  const seedBase = samples[0]?.value ?? 12.345;
  let synthetic = Number((Math.abs(seedBase) + 0.371).toFixed(3));
  let guard = 0;
  while (
    guard < 500 &&
    (pool.has(String(synthetic)) || pool.has(synthetic.toFixed(6).replace(/\.?0+$/, '')))
  ) {
    synthetic = Number((synthetic + 0.013).toFixed(3));
    guard++;
  }
  const syntheticStr = synthetic.toFixed(3);

  if (samples.length >= 2) {
    const [s1, s2] = samples;
    if (s1.fileName === s2.fileName) {
      return `In ${s1.fileName}, ${s1.label} measured ${s1.formatted} and ${s2.label} reached ${s2.formatted}, while an unverified draft claims ${syntheticStr}.`;
    }
    return `In ${s1.fileName}, ${s1.label} measured ${s1.formatted} (and ${s2.label} in ${s2.fileName} was ${s2.formatted}), while an unverified draft claims ${syntheticStr}.`;
  }

  if (samples.length === 1) {
    const s1 = samples[0];
    return `In ${s1.fileName}, ${s1.label} measured ${s1.formatted}, while an unverified draft claims ${syntheticStr}.`;
  }

  return `An unverified draft reports a metric value of ${syntheticStr}.`;
}

function evaluateR8(store: BenchDataStore): GateFinding {
  const v3Tables: Array<{
    file: string;
    isTier1Like: boolean;
    isCustom: boolean;
    rows: Array<{
      aggregator: string;
      attack: string;
      ratio: number;
      seed: number;
      mae: number | null;
      intensity?: number;
      noise_pct?: number | null;
    }> | null;
  }> = [
    { file: getFileNameForKey(store, 'tier1', 'tier1.csv'), isTier1Like: true, isCustom: false, rows: store.tier1 },
    { file: getFileNameForKey(store, 'clean_grid', 'clean_grid.csv'), isTier1Like: false, isCustom: false, rows: store.clean_grid },
    { file: getFileNameForKey(store, 'ablation', 'ablation.csv'), isTier1Like: false, isCustom: false, rows: store.ablation },
    { file: getFileNameForKey(store, 'breaking_point', 'breaking_point.csv'), isTier1Like: false, isCustom: false, rows: store.breaking_point },
  ];

  for (const custom of store.customCsvs) {
    if (
      ['aggregator', 'attack', 'ratio', 'seed', 'mae'].every((col) => custom.columns.includes(col))
    ) {
      const mapped = custom.rows
        .filter(
          (r) =>
            typeof r.aggregator === 'string' &&
            typeof r.attack === 'string' &&
            isFiniteNumber(r.ratio) &&
            isFiniteNumber(r.seed)
        )
        .map((r) => ({
          aggregator: String(r.aggregator),
          attack: String(r.attack),
          ratio: Number(r.ratio),
          seed: Number(r.seed),
          mae: isFiniteNumber(r.mae) ? r.mae : null,
          intensity: isFiniteNumber(r.intensity) ? r.intensity : undefined,
          noise_pct: isFiniteNumber(r.noise_pct) ? r.noise_pct : undefined,
        }));
      v3Tables.push({ file: custom.fileName, isTier1Like: true, isCustom: true, rows: mapped });
    }
  }

  if (!v3Tables.some((s) => s.rows !== null)) {
    return {
      id: 'R8',
      status: 'idle',
      summary: 'Runs on multi-seed experiment tables to check seed variation and blocked-attack collapse.',
      affectedCount: 0,
      sampleRefs: [],
    };
  }

  let intraAffected = 0;
  let crossAffected = 0;
  const refsByFile = new Map<string, string[]>();
  const collapsedAggregators = new Set<string>();

  // 1) Intra-cell distinct MAE (< 8 out of >= 10 seeds), preserving intensity & noise_pct axes
  for (const src of v3Tables) {
    if (!src.rows) continue;
    const byCell = new Map<string, number[]>();
    for (const row of src.rows) {
      if (!isFiniteNumber(row.mae)) continue;
      const cellKey = `${row.aggregator}|${row.attack}|${row.ratio}|${row.intensity ?? ''}|${row.noise_pct ?? ''}`;
      const list = byCell.get(cellKey);
      if (list) list.push(row.mae);
      else byCell.set(cellKey, [row.mae]);
    }
    for (const [cellKey, values] of byCell.entries()) {
      if (values.length >= INTRA_CELL_MIN_SEEDS) {
        const distinct = new Set(values.map(toFixed6)).size;
        if (distinct < INTRA_CELL_MIN_DISTINCT) {
          intraAffected++;
          addRefToFileMap(refsByFile, src.file, `${src.file}:${cellKey} (${distinct}/${values.length})`);
        }
      }
    }
  }

  // 2) Cross-attack collapse per (aggregator, ratio, intensity, noise_pct, seed) across tier1 and matching custom multi-attack tables
  for (const src of v3Tables) {
    if (!src.isTier1Like || !src.rows) continue;
    const byAggRatioSeed = new Map<
      string,
      { aggregator: string; seed: number; byMae: Map<string, Set<string>> }
    >();
    for (const row of src.rows) {
      if (!isFiniteNumber(row.mae)) continue;
      const groupKey = `${row.aggregator}|${row.ratio}|${row.intensity ?? ''}|${row.noise_pct ?? ''}|${row.seed}`;
      let group = byAggRatioSeed.get(groupKey);
      if (!group) {
        group = { aggregator: row.aggregator, seed: row.seed, byMae: new Map() };
        byAggRatioSeed.set(groupKey, group);
      }
      const maeKey = toFixed6(row.mae);
      let attacks = group.byMae.get(maeKey);
      if (!attacks) {
        attacks = new Set<string>();
        group.byMae.set(maeKey, attacks);
      }
      attacks.add(row.attack);
    }

    for (const group of byAggRatioSeed.values()) {
      for (const attacks of group.byMae.values()) {
        if (attacks.size >= CROSS_ATTACK_THRESHOLD) {
          crossAffected++;
          collapsedAggregators.add(group.aggregator);
          const ref = src.isCustom
            ? `${src.file}:${group.aggregator}|${group.seed}`
            : `${group.aggregator}|${group.seed}`;
          addRefToFileMap(refsByFile, src.file, ref);
          break;
        }
      }
    }
  }

  const affected = intraAffected + crossAffected;
  if (affected > 0) {
    const fileScope = formatFileScope([...refsByFile.keys()]);
    let summary: string;
    if (crossAffected > 0 && intraAffected > 0) {
      summary = `Identical errors across attacks under ${[...collapsedAggregators].join(', ')} (${crossAffected} cross-attack case${crossAffected === 1 ? '' : 's'}) and low seed-to-seed variation in ${intraAffected} cell${intraAffected === 1 ? '' : 's'}${fileScope}.`;
    } else if (crossAffected > 0) {
      summary = `Identical errors across attacks under ${[...collapsedAggregators].join(', ')} (${crossAffected} cases)${fileScope} — attackers were likely blocked early.`;
    } else {
      summary = `Low seed-to-seed variation across ${intraAffected} experiment cell${intraAffected === 1 ? '' : 's'}${fileScope}.`;
    }
    return {
      id: 'R8',
      status: 'fail',
      summary,
      affectedCount: affected,
      sampleRefs: collectFairSampleRefs(refsByFile),
    };
  }

  return {
    id: 'R8',
    status: 'pass',
    summary: 'Distinct outputs observed across seeds and attack types.',
    affectedCount: 0,
    sampleRefs: [],
  };
}

/** Evaluates SCHEMA and Audit Gates R1-R8 over the provided BenchDataStore. */
export function evaluateAuditGates(
  store: BenchDataStore,
  options?: { schemaErrors?: SchemaValidationError[]; prose?: string }
): GateFinding[] {
  const proseAudit = auditProseNumbers(options?.prose ?? '', store);

  return [
    evaluateSchemaGate(store, options?.schemaErrors ?? []),
    evaluateR1(store),
    evaluateR2(store),
    evaluateR3(store),
    evaluateR4(store),
    evaluateR5(store),
    evaluateR6(store),
    proseAudit.finding,
    evaluateR8(store),
  ];
}
