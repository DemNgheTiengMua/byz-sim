import { getByzantineCeiling, getExpectedF } from '@/core/rules';
import type { BreakingPointRow, ExactTwinRow, Tier1Row } from '@/core/types';

const DEFAULT_N_CLIENTS = 22;
const R8_CROSS_ATTACK_THRESHOLD = 8;

export interface Tier1Cell {
  attack: string;
  aggregator: string;
  rows: Tier1Row[];
  runIds: string[];
  meanMae: number | null;
  sdMae: number | null;
  validCount: number;
  invalidCount: number;
  r8Collapsed: boolean;
  r8CollapsedSeeds: number;
  totalSeeds: number;
  titleTooltip: string;
}

export interface Tier1Matrix {
  attacks: string[];
  aggregators: string[];
  cells: Map<string, Tier1Cell>;
  minMae: number;
  maxMae: number;
  blockedCellCount: number;
}

export interface BreakingPointCell {
  aggregator: string;
  attack: string;
  ratio: number;
  nClients: number;
  expectedF: number;
  byzantineCeiling: number | null;
  exceedsCeiling: boolean;
  unflaggedR4Count: number;
  above110Count: number;
  meanMae: number | null;
  sdMae: number | null;
  meanPctOfClean: number | null;
  rows: BreakingPointRow[];
  runIds: string[];
  titleTooltip: string;
}

export interface BreakingPointMatrix {
  attacks: string[];
  aggregators: string[];
  ratios: number[];
  cells: Map<string, BreakingPointCell>;
  unflaggedBulyanCount: number;
}

export interface AblationCell {
  ratio: number;
  intensity: number;
  aggregator: string;
  attack: string;
  rows: Tier1Row[];
  runIds: string[];
  meanMae: number | null;
  sdMae: number | null;
  validCount: number;
  invalidCount: number;
  titleTooltip: string;
}

export interface AblationMatrix {
  ratios: number[];
  intensities: number[];
  aggregator: string;
  attack: string;
  cells: Map<string, AblationCell>;
  minMae: number;
  maxMae: number;
}

export interface ExactTwinPair {
  seed: number;
  f_used: number;
  clean: ExactTwinRow | null;
  attack: ExactTwinRow | null;
  delta: number | null;
}

export interface ExactTwinCell {
  aggregator: string;
  attack: string;
  ratio: number;
  nClients: number;
  fUsed: number | null;
  fUsedMismatchCount: number;
  byzantineCeiling: number | null;
  exceedsCeiling: boolean;
  isNullOutOfBound: boolean;
  cleanMeanMae: number | null;
  attackMeanMae: number | null;
  defensePrice: number | null;
  sdDefensePrice: number | null;
  attackReachedCount: number;
  attackTotalCount: number;
  blockedCount: number;
  isMixedOrBlocked: boolean;
  rows: ExactTwinRow[];
  pairs: ExactTwinPair[];
  rowKeys: string[];
  titleTooltip: string;
}

export interface V406PendingGrid {
  id: 'V4-06';
  tag: 't_32edb5c2';
  status: 'pending';
  mae: null;
  defensePrice: null;
}

export interface ExactTwinMatrix {
  attacks: string[];
  aggregators: string[];
  ratios: number[];
  cells: Map<string, ExactTwinCell>;
  totalNullBulyanRows: number;
  v406Pending: V406PendingGrid;
}

const V406_PENDING_GRID: V406PendingGrid = {
  id: 'V4-06',
  tag: 't_32edb5c2',
  status: 'pending',
  mae: null,
  defensePrice: null,
};

/** Shared Missing Slate text class for literal `null` measurements (WCAG AA on Light & Dark). */
export const MISSING_SLATE_CLASS = 'text-slate-600 dark:text-slate-400';

function isBulyanAggregator(aggregator: string): boolean {
  return aggregator.trim().toLowerCase() === 'bulyan';
}

function summarizeMaeRows(
  cellRows: Array<{ run_id: string; mae: number | null; invalid: 0 | 1 }>
) {
  const maes = cellRows.map((r) => r.mae).filter(isFiniteNumber);
  const meanMae = computeMean(maes);
  const sdMae = computeSampleSd(maes, meanMae);
  const runIds = cellRows.map((r) => r.run_id);
  const validCount = cellRows.filter((r) => r.invalid === 0).length;
  const invalidCount = cellRows.length - validCount;
  return { meanMae, sdMae, runIds, validCount, invalidCount };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function computeMean(values: number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const v of values) {
    sum += v;
  }
  return sum / values.length;
}

function computeSampleSd(values: number[], mean: number | null): number | null {
  if (values.length === 0 || mean === null) return null;
  if (values.length === 1) return 0;
  let sqDiff = 0;
  for (const v of values) {
    const d = v - mean;
    sqDiff += d * d;
  }
  return Math.sqrt(sqDiff / (values.length - 1));
}

function computeMinMax(values: Array<number | null>): { minMae: number; maxMae: number } {
  let minMae = Infinity;
  let maxMae = -Infinity;
  for (const v of values) {
    if (!isFiniteNumber(v)) continue;
    if (v < minMae) minMae = v;
    if (v > maxMae) maxMae = v;
  }
  if (!Number.isFinite(minMae) || !Number.isFinite(maxMae)) {
    return { minMae: 0, maxMae: 0 };
  }
  return { minMae, maxMae };
}

/**
 * Formats a nullable numeric metric, always rendering missing values as literal `"null"` (never `"0"`).
 */
export function formatNullableMetric(value: number | null, digits = 2): string {
  if (!isFiniteNumber(value)) return 'null';
  return value.toFixed(digits);
}

/**
 * Formats an adversarial ratio in `[0, 1]` as a compact percentage string (e.g. `0.2` -> `"20%"`).
 */
export function formatRatioPct(ratio: number): string {
  if (!isFiniteNumber(ratio)) return 'null';
  const pct = ratio * 100;
  return Number.isInteger(pct) ? `${pct}%` : `${Number(pct.toFixed(2))}%`;
}

/**
 * Detects R8 cross-attack collapse per aggregator:
 * seeds where >= 8 attacks share an identical 6-decimal MAE for the same
 * `(aggregator, ratio, intensity, noise_pct, seed)` slice.
 */
function detectCollapsedSeedsByAggregator(rows: Tier1Row[]): Map<string, Set<number>> {
  const bySlice = new Map<
    string,
    { aggregator: string; seed: number; byMae: Map<string, Set<string>> }
  >();

  for (const row of rows) {
    if (!isFiniteNumber(row.mae)) continue;
    const sliceKey = `${row.aggregator}|${row.ratio}|${row.intensity}|${row.noise_pct ?? ''}|${row.seed}`;
    let group = bySlice.get(sliceKey);
    if (!group) {
      group = { aggregator: row.aggregator, seed: row.seed, byMae: new Map() };
      bySlice.set(sliceKey, group);
    }
    const maeKey = row.mae.toFixed(6);
    let attacks = group.byMae.get(maeKey);
    if (!attacks) {
      attacks = new Set<string>();
      group.byMae.set(maeKey, attacks);
    }
    attacks.add(row.attack);
  }

  const collapsedByAgg = new Map<string, Set<number>>();
  for (const group of bySlice.values()) {
    for (const attacks of group.byMae.values()) {
      if (attacks.size >= R8_CROSS_ATTACK_THRESHOLD) {
        let seeds = collapsedByAgg.get(group.aggregator);
        if (!seeds) {
          seeds = new Set<number>();
          collapsedByAgg.set(group.aggregator, seeds);
        }
        seeds.add(group.seed);
        break;
      }
    }
  }
  return collapsedByAgg;
}

/**
 * Builds the transposed V3 Tier 1 matrix (`attack × aggregator`) strictly from V3 `tier1.csv` rows.
 */
export function buildTier1Matrix(rows: Tier1Row[] | null): Tier1Matrix {
  if (!rows || rows.length === 0) {
    return {
      attacks: [],
      aggregators: [],
      cells: new Map(),
      minMae: 0,
      maxMae: 0,
      blockedCellCount: 0,
    };
  }

  const attackSet = new Set<string>();
  const aggSet = new Set<string>();
  const grouped = new Map<string, Tier1Row[]>();

  for (const row of rows) {
    attackSet.add(row.attack);
    aggSet.add(row.aggregator);
    const key = `${row.attack}|${row.aggregator}`;
    const list = grouped.get(key);
    if (list) list.push(row);
    else grouped.set(key, [row]);
  }

  const attacks = [...attackSet].sort();
  const aggregators = [...aggSet].sort();
  const collapsedByAgg = detectCollapsedSeedsByAggregator(rows);

  const cells = new Map<string, Tier1Cell>();
  const allMeans: Array<number | null> = [];
  let blockedCellCount = 0;

  for (const [key, cellRows] of grouped.entries()) {
    const first = cellRows[0];
    const { meanMae, sdMae, runIds, validCount, invalidCount } = summarizeMaeRows(cellRows);
    const totalSeeds = new Set(cellRows.map((r) => r.seed)).size;
    const collapsedSeeds = collapsedByAgg.get(first.aggregator);
    const r8CollapsedSeeds = collapsedSeeds ? collapsedSeeds.size : 0;
    const r8Collapsed = r8CollapsedSeeds > 0;

    if (r8Collapsed) {
      blockedCellCount += 1;
    }
    allMeans.push(meanMae);

    const r8Tag = r8Collapsed
      ? ` | R8 aggregator collapse (${r8CollapsedSeeds}/${totalSeeds} seeds)`
      : '';
    const titleTooltip = `${first.attack} × ${first.aggregator} | MAE ${formatNullableMetric(meanMae, 4)}${r8Tag} | Runs: ${runIds.join(', ')}`;

    cells.set(key, {
      attack: first.attack,
      aggregator: first.aggregator,
      rows: cellRows,
      runIds,
      meanMae,
      sdMae,
      validCount,
      invalidCount,
      r8Collapsed,
      r8CollapsedSeeds,
      totalSeeds,
      titleTooltip,
    });
  }

  const { minMae, maxMae } = computeMinMax(allMeans);
  return {
    attacks,
    aggregators,
    cells,
    minMae,
    maxMae,
    blockedCellCount,
  };
}

/**
 * Builds the V3 Breaking-Point matrix (`aggregator × ratio`) for a selected attack,
 * enforcing exact integer Byzantine ceilings (`floor((n-3)/4)` for bulyan, `floor((n-3)/2)` for krum/multi_krum)
 * and surfacing dataset-wide R4 unflagged out-of-bound `bulyan` rows.
 */
export function buildBreakingPointMatrix(
  rows: BreakingPointRow[] | null,
  attack: string
): BreakingPointMatrix {
  if (!rows || rows.length === 0) {
    return {
      attacks: [],
      aggregators: [],
      ratios: [],
      cells: new Map(),
      unflaggedBulyanCount: 0,
    };
  }

  const attackSet = new Set<string>();
  let unflaggedBulyanCount = 0;

  for (const row of rows) {
    attackSet.add(row.attack);
    if (isBulyanAggregator(row.aggregator) && row.invalid === 0) {
      const ceiling = getByzantineCeiling('bulyan', DEFAULT_N_CLIENTS);
      if (ceiling !== null && getExpectedF(row.ratio, DEFAULT_N_CLIENTS) > ceiling) {
        unflaggedBulyanCount += 1;
      }
    }
  }

  const attacks = [...attackSet].sort();
  const filtered = rows.filter((r) => r.attack === attack);
  const aggSet = new Set<string>();
  const ratioSet = new Set<number>();
  const grouped = new Map<string, BreakingPointRow[]>();

  for (const row of filtered) {
    aggSet.add(row.aggregator);
    ratioSet.add(row.ratio);
    const key = `${row.aggregator}|${row.ratio}`;
    const list = grouped.get(key);
    if (list) list.push(row);
    else grouped.set(key, [row]);
  }

  const aggregators = [...aggSet].sort();
  const ratios = [...ratioSet].sort((a, b) => a - b);
  const cells = new Map<string, BreakingPointCell>();

  for (const [key, cellRows] of grouped.entries()) {
    const first = cellRows[0];
    const nClients = DEFAULT_N_CLIENTS;
    const expectedF = getExpectedF(first.ratio, nClients);
    const byzantineCeiling = getByzantineCeiling(first.aggregator, nClients);
    const exceedsCeiling = byzantineCeiling !== null && expectedF > byzantineCeiling;
    const isBulyan = isBulyanAggregator(first.aggregator);
    const unflaggedR4Count =
      isBulyan && exceedsCeiling ? cellRows.filter((r) => r.invalid === 0).length : 0;
    const above110Count = cellRows.filter((r) => r.above_110pct === 1).length;

    const { meanMae, sdMae, runIds } = summarizeMaeRows(cellRows);
    const pcts = cellRows.map((r) => r.pct_of_clean).filter(isFiniteNumber);
    const meanPctOfClean = computeMean(pcts);

    const ceilingNote =
      byzantineCeiling === null
        ? 'no ceiling'
        : `f=${expectedF}/${nClients} (limit ${byzantineCeiling}${exceedsCeiling ? ' EXCEEDED' : ''})`;
    const titleTooltip = `${first.aggregator} × ${first.attack} @ ${formatRatioPct(first.ratio)} | MAE ${formatNullableMetric(meanMae, 4)} | ${ceilingNote} | Runs: ${runIds.join(', ')}`;

    cells.set(key, {
      aggregator: first.aggregator,
      attack: first.attack,
      ratio: first.ratio,
      nClients,
      expectedF,
      byzantineCeiling,
      exceedsCeiling,
      unflaggedR4Count,
      above110Count,
      meanMae,
      sdMae,
      meanPctOfClean,
      rows: cellRows,
      runIds,
      titleTooltip,
    });
  }

  return {
    attacks,
    aggregators,
    ratios,
    cells,
    unflaggedBulyanCount,
  };
}

/**
 * Builds the V3 factor ablation grid (`ratio × intensity`) from `ablation.csv`
 * without fabricating unmeasured off-axis combinations.
 */
export function buildAblationMatrix(rows: Tier1Row[] | null): AblationMatrix {
  if (!rows || rows.length === 0) {
    return {
      ratios: [],
      intensities: [],
      aggregator: '',
      attack: '',
      cells: new Map(),
      minMae: 0,
      maxMae: 0,
    };
  }

  const ratioSet = new Set<number>();
  const intensitySet = new Set<number>();
  const grouped = new Map<string, Tier1Row[]>();

  for (const row of rows) {
    ratioSet.add(row.ratio);
    intensitySet.add(row.intensity);
    const key = `${row.ratio}|${row.intensity}`;
    const list = grouped.get(key);
    if (list) list.push(row);
    else grouped.set(key, [row]);
  }

  const ratios = [...ratioSet].sort((a, b) => a - b);
  const intensities = [...intensitySet].sort((a, b) => a - b);
  const cells = new Map<string, AblationCell>();
  const allMeans: Array<number | null> = [];

  for (const [key, cellRows] of grouped.entries()) {
    const first = cellRows[0];
    const { meanMae, sdMae, runIds, validCount, invalidCount } = summarizeMaeRows(cellRows);
    allMeans.push(meanMae);

    const titleTooltip = `ratio=${first.ratio}, intensity=${first.intensity} | MAE ${formatNullableMetric(meanMae, 4)} (${cellRows.length} runs) | Runs: ${runIds.join(', ')}`;

    cells.set(key, {
      ratio: first.ratio,
      intensity: first.intensity,
      aggregator: first.aggregator,
      attack: first.attack,
      rows: cellRows,
      runIds,
      meanMae,
      sdMae,
      validCount,
      invalidCount,
      titleTooltip,
    });
  }

  const { minMae, maxMae } = computeMinMax(allMeans);
  return {
    ratios,
    intensities,
    aggregator: rows[0].aggregator,
    attack: rows[0].attack,
    cells,
    minMae,
    maxMae,
  };
}

/**
 * Builds the V4 Exact-Twin matrix (`aggregator × ratio`) strictly from `exact_twin.csv`.
 * Preserves literal `null` on out-of-bound `bulyan` cells (never coercing `null` to `0`)
 * and declares the pending `V4-06` grid (`t_32edb5c2`).
 */
export function buildExactTwinMatrix(
  rows: ExactTwinRow[] | null,
  attack: string
): ExactTwinMatrix {
  if (!rows || rows.length === 0) {
    return {
      attacks: [],
      aggregators: [],
      ratios: [],
      cells: new Map(),
      totalNullBulyanRows: 0,
      v406Pending: { ...V406_PENDING_GRID },
    };
  }

  const attackSet = new Set<string>();
  let totalNullBulyanRows = 0;

  for (const row of rows) {
    attackSet.add(row.attack);
    if (isBulyanAggregator(row.aggregator) && row.mae === null) {
      totalNullBulyanRows += 1;
    }
  }

  const attacks = [...attackSet].sort();
  const filtered = rows.filter((r) => r.attack === attack);
  const aggSet = new Set<string>();
  const ratioSet = new Set<number>();
  const grouped = new Map<string, ExactTwinRow[]>();

  for (const row of filtered) {
    aggSet.add(row.aggregator);
    ratioSet.add(row.ratio);
    const key = `${row.aggregator}|${row.ratio}`;
    const list = grouped.get(key);
    if (list) list.push(row);
    else grouped.set(key, [row]);
  }

  const aggregators = [...aggSet].sort();
  const ratios = [...ratioSet].sort((a, b) => a - b);
  const cells = new Map<string, ExactTwinCell>();

  for (const [key, cellRows] of grouped.entries()) {
    const first = cellRows[0];
    const nClients = first.n_clients;
    const fUsed = isFiniteNumber(first.f_used) ? first.f_used : null;
    const byzantineCeiling = getByzantineCeiling(first.aggregator, nClients);
    const effectiveF = fUsed ?? getExpectedF(first.ratio, nClients);
    const exceedsCeiling = byzantineCeiling !== null && effectiveF > byzantineCeiling;

    const bySeed = new Map<number, { clean: ExactTwinRow | null; attack: ExactTwinRow | null }>();
    for (const row of cellRows) {
      let bucket = bySeed.get(row.seed);
      if (!bucket) {
        bucket = { clean: null, attack: null };
        bySeed.set(row.seed, bucket);
      }
      if (row.arm === 'clean') bucket.clean = row;
      else bucket.attack = row;
    }

    const sortedSeeds = [...bySeed.keys()].sort((a, b) => a - b);
    let fUsedMismatchCount = 0;
    const pairs: ExactTwinPair[] = sortedSeeds.map((seed) => {
      const bucket = bySeed.get(seed)!;
      if (
        bucket.clean !== null &&
        bucket.attack !== null &&
        bucket.clean.f_used !== bucket.attack.f_used
      ) {
        fUsedMismatchCount += 1;
      }
      const pairF = bucket.clean?.f_used ?? bucket.attack?.f_used ?? effectiveF;
      const cleanMae = bucket.clean?.mae ?? null;
      const attackMae = bucket.attack?.mae ?? null;
      const delta =
        isFiniteNumber(cleanMae) && isFiniteNumber(attackMae) ? attackMae - cleanMae : null;
      return {
        seed,
        f_used: pairF,
        clean: bucket.clean,
        attack: bucket.attack,
        delta,
      };
    });

    const cleanMaes = pairs.map((p) => p.clean?.mae ?? null).filter(isFiniteNumber);
    const attackMaes = pairs.map((p) => p.attack?.mae ?? null).filter(isFiniteNumber);
    const deltas = pairs.map((p) => p.delta).filter(isFiniteNumber);

    const cleanMeanMae = computeMean(cleanMaes);
    const attackMeanMae = computeMean(attackMaes);
    const defensePrice = computeMean(deltas);
    const sdDefensePrice = computeSampleSd(deltas, defensePrice);

    const isNullOutOfBound =
      exceedsCeiling && cellRows.length > 0 && cellRows.every((r) => r.mae === null);

    const attackArmRows = cellRows.filter((r) => r.arm === 'attack');
    const attackTotalCount = attackArmRows.length;
    const attackReachedCount = attackArmRows.filter((r) => r.attack_reached === 1).length;
    const blockedCount = attackArmRows.filter((r) => r.attack_reached === 0).length;
    const isMixedOrBlocked = attackTotalCount > 0 && blockedCount > 0;
    const rowKeys = cellRows.map((r) => r.row_key);

    const priceLabel = isNullOutOfBound
      ? 'null (out-of-bound)'
      : formatNullableMetric(defensePrice, 4);
    const titleTooltip = `${first.aggregator} × ${first.attack} @ ${formatRatioPct(first.ratio)} | f_used=${fUsed ?? 'null'} | Defense Price: ${priceLabel} | reached ${attackReachedCount}/${attackTotalCount} | Rows: ${rowKeys.join(', ')}`;

    cells.set(key, {
      aggregator: first.aggregator,
      attack: first.attack,
      ratio: first.ratio,
      nClients,
      fUsed,
      fUsedMismatchCount,
      byzantineCeiling,
      exceedsCeiling,
      isNullOutOfBound,
      cleanMeanMae,
      attackMeanMae,
      defensePrice,
      sdDefensePrice,
      attackReachedCount,
      attackTotalCount,
      blockedCount,
      isMixedOrBlocked,
      rows: cellRows,
      pairs,
      rowKeys,
      titleTooltip,
    });
  }

  return {
    attacks,
    aggregators,
    ratios,
    cells,
    totalNullBulyanRows,
    v406Pending: { ...V406_PENDING_GRID },
  };
}
