import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createEmptyStore, ingestFileBatch } from '@/core/datasource';
import {
  buildAblationMatrix,
  buildBreakingPointMatrix,
  buildExactTwinMatrix,
  buildTier1Matrix,
} from '@/core/matrixData';
import type {
  BenchDataStore,
  BreakingPointRow,
  ExactTwinRow,
  IngestInput,
  Tier1Row,
} from '@/core/types';

/**
 * Seam A: pure Matrix aggregation & provenance engine (Issue #5: F4, T3, T4, T10, N5, N6).
 *
 * Every expected number below is a ground-truth fact read off the real CSVs in
 * B_ket_qua_do/so/ (counted/averaged independently of the code under test).
 */

const WORKSPACE_ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(WORKSPACE_ROOT, 'B_ket_qua_do', 'so');

function readFixture(fileName: string): IngestInput {
  const buf = fs.readFileSync(path.join(RUNS_DIR, fileName));
  return { name: fileName, content: buf.toString('utf-8'), sizeBytes: buf.byteLength };
}

const seedIds = (prefix: string): string[] =>
  Array.from({ length: 10 }, (_, s) => `${prefix}_s${String(s).padStart(2, '0')}`);

let store: BenchDataStore;
let tier1: Tier1Row[];
let breakingPoint: BreakingPointRow[];
let ablation: Tier1Row[];
let exactTwin: ExactTwinRow[];

beforeAll(async () => {
  const res = await ingestFileBatch(
    [
      readFixture('tier1.csv'),
      readFixture('breaking_point.csv'),
      readFixture('ablation.csv'),
      readFixture('exact_twin.csv'),
    ],
    createEmptyStore()
  );
  expect(res.errors).toEqual([]);
  store = res.store;
  tier1 = store.tier1!;
  breakingPoint = store.breaking_point!;
  ablation = store.ablation!;
  exactTwin = store.exact_twin!;
});

describe('Seam A: buildTier1Matrix (V3 Tier 1, transposed attack × aggregator)', () => {
  it('returns an empty, safe structure for null input', () => {
    const m = buildTier1Matrix(null);
    expect(m.attacks).toEqual([]);
    expect(m.aggregators).toEqual([]);
    expect(m.cells.size).toBe(0);
    expect(m.blockedCellCount).toBe(0);
  });

  it('builds 14 attacks × 10 aggregators = 140 cells covering all 1,400 real tier1.csv rows', () => {
    const m = buildTier1Matrix(tier1);
    expect(tier1).toHaveLength(1400);
    expect(m.attacks).toHaveLength(14);
    expect(m.aggregators).toHaveLength(10);
    expect([...m.attacks].sort()).toEqual([
      'alie_z1', 'alie_z2', 'alie_z3', 'alie_z4', 'backdoor', 'gaussian', 'ipm',
      'label_flip', 'min_max', 'min_sum', 'opt_attack', 'sensor_dropout', 'sensor_scale', 'sign_flip',
    ]);
    expect([...m.aggregators].sort()).toEqual([
      'bucketing', 'bulyan', 'centered_clip', 'fedavg_unweighted', 'fedavg_weighted',
      'krum', 'median', 'multi_krum', 'norm_clip', 'trimmed_mean',
    ]);
    expect(m.cells.size).toBe(140);

    let total = 0;
    for (const [key, cell] of m.cells) {
      expect(key).toBe(`${cell.attack}|${cell.aggregator}`);
      expect(cell.rows).toHaveLength(10);
      expect(cell.totalSeeds).toBe(10);
      expect(cell.validCount).toBe(10); // tier1.csv: invalid = 0 on all 1,400 rows
      expect(cell.invalidCount).toBe(0);
      expect(cell.rows.every((r) => r.attack === cell.attack && r.aggregator === cell.aggregator)).toBe(true);
      total += cell.rows.length;
    }
    expect(total).toBe(1400);
  });

  it('T3: krum × alie_z1 holds 10 raw rows, is flagged as R8 cross-attack collapse on 10/10 seeds, and its tooltip carries all 10 run_ids (N5)', () => {
    const cell = buildTier1Matrix(tier1).cells.get('alie_z1|krum');
    expect(cell).toBeDefined();
    const expectedIds = seedIds('t1_krum_alie_z1_r20_i50');

    expect(cell!.rows).toHaveLength(10);
    expect([...cell!.runIds].sort()).toEqual(expectedIds);
    expect(cell!.r8Collapsed).toBe(true);
    expect(cell!.r8CollapsedSeeds).toBe(10);
    for (const id of expectedIds) expect(cell!.titleTooltip).toContain(id);

    // Ground truth: mean of the 10 krum × alie_z1 MAEs = 16.7108543
    expect(cell!.meanMae).toBeCloseTo(16.7108543, 4);
    expect(cell!.sdMae).not.toBeNull();
    expect(cell!.sdMae!).toBeCloseTo(0.048, 2);
  });

  it('T4: bucketing × gaussian holds 10 raw rows, is NOT R8 collapsed, and has a finite penetrated mean MAE', () => {
    const cell = buildTier1Matrix(tier1).cells.get('gaussian|bucketing');
    expect(cell).toBeDefined();
    const expectedIds = seedIds('t1_bucketing_gaussian_z0_r20_i50');

    expect(cell!.rows).toHaveLength(10);
    expect([...cell!.runIds].sort()).toEqual(expectedIds);
    expect(cell!.r8Collapsed).toBe(false);
    expect(cell!.r8CollapsedSeeds).toBe(0);
    expect(Number.isFinite(cell!.meanMae)).toBe(true);
    // Ground truth: mean of the 10 bucketing × gaussian MAEs = 27.6443601 (well above the ~16.7 clean-like floor)
    expect(cell!.meanMae).toBeCloseTo(27.6443601, 4);
    for (const id of expectedIds) expect(cell!.titleTooltip).toContain(id);
  });

  it('N5: every cell exposes its run_ids in a non-empty tooltip; min/max MAE bracket the real cell means (16.6231 .. 165.1355)', () => {
    const m = buildTier1Matrix(tier1);
    for (const cell of m.cells.values()) {
      expect(cell.runIds).toHaveLength(10);
      expect(cell.titleTooltip.length).toBeGreaterThan(0);
      for (const id of cell.runIds) expect(cell.titleTooltip).toContain(id);
      expect(cell.meanMae).not.toBeNull();
      expect(cell.meanMae!).toBeGreaterThanOrEqual(m.minMae - 1e-9);
      expect(cell.meanMae!).toBeLessThanOrEqual(m.maxMae + 1e-9);
    }
    expect(m.minMae).toBeLessThanOrEqual(16.6232);
    expect(m.maxMae).toBeGreaterThanOrEqual(165.1355);
    // every krum cell is collapsed (R8 lists krum|0..krum|9); bucketing never collapses
    const krumCells = [...m.cells.values()].filter((c) => c.aggregator === 'krum');
    expect(krumCells).toHaveLength(14);
    expect(krumCells.every((c) => c.r8Collapsed)).toBe(true);
    expect([...m.cells.values()].filter((c) => c.aggregator === 'bucketing').some((c) => c.r8Collapsed)).toBe(false);
    expect(m.blockedCellCount).toBeGreaterThanOrEqual(14);
  });
});

describe('Seam A: buildBreakingPointMatrix (V3 Breaking Point, exact integer ceilings)', () => {
  it('returns an empty, safe structure for null input', () => {
    const m = buildBreakingPointMatrix(null, 'sign_flip');
    expect(m.aggregators).toEqual([]);
    expect(m.ratios).toEqual([]);
    expect(m.cells.size).toBe(0);
    expect(m.unflaggedBulyanCount).toBe(0);
  });

  it('builds 4 aggregators × 11 ratios for sign_flip and lists the 3 swept attacks', () => {
    const m = buildBreakingPointMatrix(breakingPoint, 'sign_flip');
    expect(m.attacks).toEqual(expect.arrayContaining(['backdoor', 'min_max', 'sign_flip']));
    expect([...m.aggregators].sort()).toEqual(['bulyan', 'fedavg_weighted', 'krum', 'multi_krum']);
    expect(m.ratios).toEqual([0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5]);
    expect(m.cells.size).toBe(44);
    for (const [key, cell] of m.cells) {
      expect(key).toBe(`${cell.aggregator}|${cell.ratio}`);
      expect(cell.attack).toBe('sign_flip');
      expect(cell.rows).toHaveLength(10);
      expect(cell.nClients).toBe(22);
    }
  });

  it('uses the exact integer bulyan ceiling 4 of n=22 (0.1818), never the asymptotic 0.25', () => {
    const m = buildBreakingPointMatrix(breakingPoint, 'sign_flip');
    const at15 = m.cells.get('bulyan|0.15')!;
    const at20 = m.cells.get('bulyan|0.2')!;
    const at25 = m.cells.get('bulyan|0.25')!;

    expect(at15.byzantineCeiling).toBe(4);
    expect(at15.expectedF).toBe(4);
    expect(at15.exceedsCeiling).toBe(false);
    expect(at15.unflaggedR4Count).toBe(0);

    expect(at20.byzantineCeiling).toBe(4);
    expect(at20.expectedF).toBe(5);
    expect(at20.exceedsCeiling).toBe(true); // an asymptotic 0.25 bound would wrongly say false here
    expect(at20.unflaggedR4Count).toBe(10); // 10 seeds, invalid = 0 despite f=5 > 4
    // Ground truth: these out-of-bound runs look harmless (0/10 above 110% of clean, mean MAE 16.7122778)
    expect(at20.above110Count).toBe(0);
    expect(at20.meanMae).toBeCloseTo(16.7122778, 4);

    expect(at25.exceedsCeiling).toBe(true);
  });

  it('applies floor((n-3)/2) = 9 for krum, and no ceiling for fedavg_weighted', () => {
    const m = buildBreakingPointMatrix(breakingPoint, 'sign_flip');
    expect(m.cells.get('krum|0.4')!.byzantineCeiling).toBe(9);
    expect(m.cells.get('krum|0.4')!.expectedF).toBe(9);
    expect(m.cells.get('krum|0.4')!.exceedsCeiling).toBe(false);
    expect(m.cells.get('krum|0.45')!.expectedF).toBe(10);
    expect(m.cells.get('krum|0.45')!.exceedsCeiling).toBe(true);

    const fedavg = m.cells.get('fedavg_weighted|0.5')!;
    expect(fedavg.byzantineCeiling).toBeNull();
    expect(fedavg.exceedsCeiling).toBe(false);
    expect(fedavg.unflaggedR4Count).toBe(0);
    // Ground truth: fedavg_weighted × sign_flip @ 0.5 → 10/10 above 110%, mean MAE 406.3715456, mean pct 2427.0593
    expect(fedavg.above110Count).toBe(10);
    expect(fedavg.meanMae).toBeCloseTo(406.3715456, 3);
    expect(fedavg.meanPctOfClean).toBeCloseTo(2427.0593, 2);
  });

  it('R4: surfaces 210 unflagged out-of-bound bulyan rows across all attacks, whichever attack is selected', () => {
    for (const attack of ['sign_flip', 'min_max', 'backdoor']) {
      const m = buildBreakingPointMatrix(breakingPoint, attack);
      expect(m.unflaggedBulyanCount).toBe(210);
      const perAttack = [...m.cells.values()]
        .filter((c) => c.aggregator === 'bulyan')
        .reduce((acc, c) => acc + c.unflaggedR4Count, 0);
      expect(perAttack).toBe(70); // ratios 0.20..0.50 (7) × 10 seeds
    }
  });

  it('N5: every cell tooltip carries its source run_ids', () => {
    const m = buildBreakingPointMatrix(breakingPoint, 'sign_flip');
    for (const cell of m.cells.values()) {
      expect(cell.runIds).toHaveLength(10);
      for (const id of cell.runIds) expect(cell.titleTooltip).toContain(id);
    }
    const bulyan20 = m.cells.get('bulyan|0.2')!;
    expect([...bulyan20.runIds].sort()).toEqual(seedIds('bp_bulyan_sign_flip_r20'));
  });
});

describe('Seam A: buildAblationMatrix (V3 factor ablation, ratio × intensity)', () => {
  it('returns an empty, safe structure for null input', () => {
    const m = buildAblationMatrix(null);
    expect(m.ratios).toEqual([]);
    expect(m.intensities).toEqual([]);
    expect(m.cells.size).toBe(0);
  });

  it('spans 5 ratios × 5 intensities for fedavg_weighted × alie_z1 and places all 150 real rows exactly once', () => {
    const m = buildAblationMatrix(ablation);
    expect(ablation).toHaveLength(150);
    expect(m.aggregator).toBe('fedavg_weighted');
    expect(m.attack).toBe('alie_z1');
    expect(m.ratios).toEqual([0.05, 0.1, 0.2, 0.4, 0.8]);
    expect(m.intensities).toEqual([0.05, 0.1, 0.25, 0.5, 1]);

    // ablation.csv is a one-factor-at-a-time sweep: only the ratio row (i=0.5) and the
    // intensity column (r=0.2) are measured → 9 populated cells of the 5×5 grid.
    const populated = [...m.cells.entries()].filter(([, c]) => c.rows.length > 0);
    expect(populated).toHaveLength(9);
    expect(populated.reduce((acc, [, c]) => acc + c.rows.length, 0)).toBe(150);
    for (const [key, cell] of populated) {
      const [r, i] = key.split('|').map(Number);
      expect(r === 0.2 || i === 0.5).toBe(true);
      expect(cell.runIds).toHaveLength(cell.rows.length);
      expect(cell.titleTooltip.length).toBeGreaterThan(0);
      for (const id of cell.runIds) expect(cell.titleTooltip).toContain(id);
    }
    const unmeasured = m.cells.get('0.05|0.05');
    expect(unmeasured === undefined || unmeasured.rows.length === 0).toBe(true);
  });

  it('keeps the provenance of single-factor cells (ratio 0.8 → 10 ratio_80 runs, mean 18.1492897) and the shared centre cell (70 runs)', () => {
    const m = buildAblationMatrix(ablation);
    const r80 = m.cells.get('0.8|0.5')!;
    expect([...r80.runIds].sort()).toEqual(seedIds('ab_fedavg_weighted_ratio_80_r80_i50'));
    expect(r80.meanMae).toBeCloseTo(18.1492897, 4);

    const i100 = m.cells.get('0.2|1')!;
    expect([...i100.runIds].sort()).toEqual(seedIds('ab_fedavg_weighted_intensity_100_r20_i100'));

    const centre = m.cells.get('0.2|0.5')!;
    expect(centre.rows).toHaveLength(70);
    expect(m.minMae).toBeLessThan(m.maxMae);
  });
});

describe('Seam A: buildExactTwinMatrix (V4 Exact-Twin Defense Price)', () => {
  it('returns an empty, safe structure for null input but still declares the V4-06 pending grid as null', () => {
    const m = buildExactTwinMatrix(null, 'sign_flip');
    expect(m.aggregators).toEqual([]);
    expect(m.cells.size).toBe(0);
    expect(m.totalNullBulyanRows).toBe(0);
    expect(m.v406Pending).toEqual({
      id: 'V4-06',
      tag: 't_32edb5c2',
      status: 'pending',
      mae: null,
      defensePrice: null,
    });
  });

  it('builds 4 aggregators × 9 ratios for each of the 3 attacks with 5 seed pairs per cell', () => {
    const m = buildExactTwinMatrix(exactTwin, 'sign_flip');
    expect(exactTwin).toHaveLength(1080);
    expect([...m.attacks].sort()).toEqual(['backdoor', 'min_max', 'sign_flip']);
    expect([...m.aggregators].sort()).toEqual(['bulyan', 'fedavg_weighted', 'krum', 'multi_krum']);
    expect(m.ratios).toEqual([0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4]);
    expect(m.cells.size).toBe(36);
    for (const [key, cell] of m.cells) {
      expect(key).toBe(`${cell.aggregator}|${cell.ratio}`);
      expect(cell.attack).toBe('sign_flip');
      expect(cell.nClients).toBe(22);
      expect(cell.rows).toHaveLength(10);
      expect(cell.pairs).toHaveLength(5);
      expect(cell.pairs.map((p) => p.seed).sort()).toEqual([0, 1, 2, 3, 4]);
    }
  });

  it('T10: every exact-twin pair shares an identical f_used across clean and attack arms', () => {
    for (const attack of ['sign_flip', 'min_max', 'backdoor']) {
      const m = buildExactTwinMatrix(exactTwin, attack);
      for (const cell of m.cells.values()) {
        for (const pair of cell.pairs) {
          expect(pair.clean).not.toBeNull();
          expect(pair.attack).not.toBeNull();
          expect(pair.clean!.f_used).toBe(pair.f_used);
          expect(pair.attack!.f_used).toBe(pair.f_used);
          expect(pair.clean!.arm).toBe('clean');
          expect(pair.attack!.arm).toBe('attack');
        }
      }
    }
  });

  it('computes the paired Defense Price from real arms (fedavg_weighted × sign_flip @ 0.2: 14.659 → 128.33854, price 113.67954, 5/5 reached)', () => {
    const cell = buildExactTwinMatrix(exactTwin, 'sign_flip').cells.get('fedavg_weighted|0.2')!;
    expect(cell.fUsed).toBe(5);
    expect(cell.byzantineCeiling).toBeNull();
    expect(cell.isNullOutOfBound).toBe(false);
    expect(cell.cleanMeanMae).toBeCloseTo(14.659, 4);
    expect(cell.attackMeanMae).toBeCloseTo(128.33854, 4);
    expect(cell.defensePrice).toBeCloseTo(113.67954, 3);
    expect(cell.sdDefensePrice!).toBeGreaterThan(0);
    expect(cell.attackReachedCount).toBe(5);
    expect(cell.attackTotalCount).toBe(5);
    expect(cell.blockedCount).toBe(0);
    expect(cell.isMixedOrBlocked).toBe(false);
  });

  it('F4.4: surfaces mixed attack_reached on krum × sign_flip @ 0.1 (1/5 reached, 4 blocked)', () => {
    const cell = buildExactTwinMatrix(exactTwin, 'sign_flip').cells.get('krum|0.1')!;
    expect(cell.fUsed).toBe(3);
    expect(cell.byzantineCeiling).toBe(9);
    expect(cell.exceedsCeiling).toBe(false);
    expect(cell.attackReachedCount).toBe(1);
    expect(cell.attackTotalCount).toBe(5);
    expect(cell.blockedCount).toBe(4);
    expect(cell.isMixedOrBlocked).toBe(true);
    expect(cell.cleanMeanMae).toBeCloseTo(14.6392, 4);
    expect(cell.defensePrice).toBeCloseTo(0.01536, 4);
  });

  it('T10/N6: out-of-bound bulyan (ratio ≥ 0.20, f_used 5..9 > 4) stays literal null — never 0 — and totals 150 null rows', () => {
    for (const attack of ['sign_flip', 'min_max', 'backdoor']) {
      const m = buildExactTwinMatrix(exactTwin, attack);
      expect(m.totalNullBulyanRows).toBe(150);
      for (const ratio of [0.2, 0.25, 0.3, 0.35, 0.4]) {
        const cell = m.cells.get(`bulyan|${ratio}`)!;
        expect(cell.isNullOutOfBound).toBe(true);
        expect(cell.byzantineCeiling).toBe(4);
        expect(cell.exceedsCeiling).toBe(true);
        expect(cell.fUsed).toBeGreaterThan(4);
        expect(cell.cleanMeanMae).toBeNull();
        expect(cell.attackMeanMae).toBeNull();
        expect(cell.defensePrice).toBeNull();
        expect(cell.rows).toHaveLength(10);
        expect(cell.rows.every((r) => r.mae === null)).toBe(true);
        expect(cell.pairs.every((p) => p.delta === null)).toBe(true);
      }
      const inBound = m.cells.get('bulyan|0.15')!;
      expect(inBound.isNullOutOfBound).toBe(false);
      expect(inBound.fUsed).toBe(4);
      expect(inBound.exceedsCeiling).toBe(false);
      expect(inBound.cleanMeanMae).toBeCloseTo(14.621, 4);
      expect(inBound.defensePrice).toBeCloseTo(0.08318, 4);
    }
  });

  it('N5: every cell tooltip carries its deterministic row_keys (incl. null bulyan rows)', () => {
    const m = buildExactTwinMatrix(exactTwin, 'sign_flip');
    for (const cell of m.cells.values()) {
      expect(cell.rowKeys).toHaveLength(10);
      for (const key of cell.rowKeys) expect(cell.titleTooltip).toContain(key);
    }
    const nullCell = m.cells.get('bulyan|0.2')!;
    expect(nullCell.rowKeys).toEqual(
      expect.arrayContaining(['et_bulyan_sign_flip_r20_s0_clean', 'et_bulyan_sign_flip_r20_s4_attack'])
    );
  });

  it('keeps V3 and V4 strictly separated: Tier 1 cells only hold t1_ runs (~16.6+), Exact-Twin clean arms stay ~14.6', () => {
    const t1 = buildTier1Matrix(tier1);
    for (const cell of t1.cells.values()) {
      expect(cell.rows.every((r) => r.run_id.startsWith('t1_'))).toBe(true);
      expect(cell.meanMae!).toBeGreaterThan(16.6);
    }

    for (const attack of ['sign_flip', 'min_max', 'backdoor']) {
      const et = buildExactTwinMatrix(exactTwin, attack);
      for (const cell of et.cells.values()) {
        expect(cell.rows.every((r) => r.row_key.startsWith('et_'))).toBe(true);
        if (cell.cleanMeanMae !== null) {
          expect(cell.cleanMeanMae).toBeGreaterThan(14.5);
          expect(cell.cleanMeanMae).toBeLessThan(14.75);
        }
      }
    }
  });
});
