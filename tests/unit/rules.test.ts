import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyStore, ingestFileBatch } from '@/core/datasource';
import { applyFaultScenario, FAULT_SCENARIOS } from '@/core/faults';
import {
  auditProseNumbers,
  buildExampleProseClaim,
  evaluateAuditGates,
  GATE_DESCRIPTIONS,
  getByzantineCeiling,
  getExpectedF,
} from '@/core/rules';
import type { BenchDataStore, IngestInput } from '@/core/types';
import { useBenchStore } from '@/store/useBenchStore';

const WORKSPACE_ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(WORKSPACE_ROOT, 'B_ket_qua_do', 'so');

function readFixture(fileName: string): IngestInput {
  const fullPath = path.join(RUNS_DIR, fileName);
  const buf = fs.readFileSync(fullPath);
  return {
    name: fileName,
    content: buf.toString('utf-8'),
    sizeBytes: buf.byteLength,
  };
}

describe('Seam 1: Audit Rules Engine (R1-R8)', () => {
  it('computes strict integer Byzantine Ceilings and f_used without asymptotic rounding', () => {
    expect(getByzantineCeiling('bulyan', 22)).toBe(4); // floor((22-3)/4) = 4 (ratio <= 0.1818)
    expect(getByzantineCeiling('krum', 22)).toBe(9);
    expect(getByzantineCeiling('multi_krum', 22)).toBe(9);
    expect(getByzantineCeiling('fedavg_weighted', 22)).toBeNull();
    expect(getExpectedF(0.2, 22)).toBe(5); // ceil(4.4) = 5
    expect(getExpectedF(0.0, 22)).toBe(0);
  });

  it('surfaces the 210 unflagged out-of-bound bulyan rows on real breaking_point.csv under R4', async () => {
    const res = await ingestFileBatch([readFixture('breaking_point.csv')], createEmptyStore());
    expect(res.errors).toEqual([]);

    const gates = evaluateAuditGates(res.store);
    const r4 = gates.find((g) => g.id === 'R4');
    expect(r4?.status).toBe('fail');
    expect(r4?.affectedCount).toBe(210);
  });

  it('passes R3, R5, and R6 cleanly on real V4 exact_twin.csv with zero false positives on the 12 poisoned attack rows', async () => {
    const res = await ingestFileBatch([readFixture('exact_twin.csv')], createEmptyStore());
    expect(res.errors).toEqual([]);

    const gates = evaluateAuditGates(res.store);
    expect(gates.find((g) => g.id === 'R1')?.status).toBe('pass');
    expect(gates.find((g) => g.id === 'R2')?.status).toBe('pass');
    expect(gates.find((g) => g.id === 'R3')?.status).toBe('pass');
    expect(gates.find((g) => g.id === 'R5')?.status).toBe('pass');
    expect(gates.find((g) => g.id === 'R6')?.status).toBe('pass');
  });

  it('detects krum cross-attack collapse across 10/10 seeds in real V3 tier1.csv under R8 and constant r_conv/intensity under R1', async () => {
    const res = await ingestFileBatch([readFixture('tier1.csv')], createEmptyStore());
    expect(res.errors).toEqual([]);

    const gates = evaluateAuditGates(res.store);
    const r1 = gates.find((g) => g.id === 'R1');
    const r8 = gates.find((g) => g.id === 'R8');
    expect(r1?.status).toBe('fail');
    expect(r1?.sampleRefs.some((ref) => ref.includes('r_conv=110'))).toBe(true);
    expect(r8?.status).toBe('fail');
    expect(r8?.summary.toLowerCase()).toContain('krum');
    expect(r8?.sampleRefs.filter((ref) => ref.startsWith('krum|'))).toHaveLength(10);
  });

  it('catches R6 baseline contamination, R8 intra-cell <8/10 variance, and R2 6-decimal row duplicates', async () => {
    const res = await ingestFileBatch(
      [readFixture('tier1.csv'), readFixture('exact_twin.csv')],
      createEmptyStore()
    );

    const poisonedStore: BenchDataStore = {
      ...res.store,
      // R6 violation: clean baseline marked attack_reached = 1
      exact_twin: res.store.exact_twin!.map((r, i) =>
        i === 0 ? { ...r, arm: 'clean', attack_reached: 1 } : r
      ),
      // R8 intra-cell (<8/10 distinct) + R2 6-decimal duplicate across distinct seeds
      tier1: res.store.tier1!.map((r, i) => {
        if (i < 10) {
          return {
            ...r,
            seed: i,
            mae: i < 5 ? 16.512345 : 16.6 + i * 0.01,
            rmse: 25.5,
            wall_s: 1.2,
          };
        }
        return r;
      }),
    };

    const gates = evaluateAuditGates(poisonedStore);
    expect(gates.find((g) => g.id === 'R6')?.status).toBe('fail');
    expect(gates.find((g) => g.id === 'R6')?.affectedCount).toBe(1);
    expect(gates.find((g) => g.id === 'R2')?.status).toBe('fail');
    expect(gates.find((g) => g.id === 'R8')?.sampleRefs.some((ref) => ref.includes('(6/10)'))).toBe(
      true
    );
  });

  it('R7 prose auditor normalizes commas/dots and catches fabricated 14.607 while tracing real CSV numbers', async () => {
    const res = await ingestFileBatch(
      [readFixture('tier1.csv'), readFixture('exact_twin.csv')],
      createEmptyStore()
    );
    const prose = 'Across 1,400 runs, FedAvg clean MAE reached 14.659 while claimed 14.607 and 14,607 drifted.';
    const audit = auditProseNumbers(prose, res.store);

    expect(audit.finding.status).toBe('fail');
    expect(audit.matchedCount).toBeGreaterThanOrEqual(2);
    expect(audit.untraceableCount).toBe(2);
    expect(audit.finding.sampleRefs).toContain('14.607');
    expect(audit.finding.sampleRefs).toContain('14,607');
  });

  it('R7 catches sign-flipped negatives, parses scientific notation, and does not blindly pass 1 from schema', async () => {
    const res = await ingestFileBatch(
      [readFixture('gate_E_proof.json'), readFixture('f_manifest.csv')],
      createEmptyStore()
    );
    const prose = 'Gate G2 p = 9.77e-4 across 22 clients, unlike fabricated -14.659 or Table 1.';
    const audit = auditProseNumbers(prose, res.store);

    const sciToken = audit.tokens.find((t) => t.raw === '9.77e-4');
    const negToken = audit.tokens.find((t) => t.raw === '-14.659');
    const tableOneToken = audit.tokens.find((t) => t.raw === '1');
    expect(sciToken?.matched).toBe(true);
    expect(sciToken?.sourceFile).toBe('gate_E_proof.json');
    expect(negToken?.matched).toBe(false);
    // 1 is only matched if present in uploaded data (f_manifest.csv has invalid=1), never schema boolean_flag
    expect(tableOneToken?.sourceFile).not.toBe('schema');
  });

  it('audits arbitrary custom CSV with dynamic n_clients = 50 under R4, R3, R5, R6, and plain-English R3/R4 descriptions', async () => {
    expect(GATE_DESCRIPTIONS.R3.what).not.toContain('ceil(');
    expect(GATE_DESCRIPTIONS.R4.what).not.toContain('floor(');

    // n_clients = 50 -> bulyan ceiling = floor((50-3)/4) = 11 -> 11/50 = 22.0%
    // Row 2 has ratio=0.24 > 0.22 with invalid=0 -> R4 FAIL citing 11/50 = 22.0%
    // Row 2 also has f_used=10 != ceil(0.24*50)=12 -> R3 FAIL
    // Row 1 has clean arm with attack_reached=1 -> R6 FAIL, and mae_train >= mae -> R5 FAIL
    const customCsv =
      'experiment,aggregator,arm,attack,ratio,n_clients,f_used,mae,mae_train,attack_reached,invalid\n' +
      'run1,bulyan,clean,none,0.20,50,10,14.50,14.90,1,0\n' +
      'run2,bulyan,attack,sign_flip,0.24,50,10,16.80,15.20,1,0\n';

    const res = await ingestFileBatch(
      [{ name: 'custom_n50_experiment.csv', content: customCsv, sizeBytes: customCsv.length }],
      createEmptyStore(),
      { targetSlot: 'custom' }
    );
    expect(res.errors).toEqual([]);

    const gates = evaluateAuditGates(res.store);
    expect(gates.find((g) => g.id === 'SCHEMA')?.status).toBe('pass');
    expect(gates.find((g) => g.id === 'R3')?.status).toBe('fail');
    const r4 = gates.find((g) => g.id === 'R4');
    expect(r4?.status).toBe('fail');
    expect(r4?.affectedCount).toBe(1);
    expect(r4?.summary).toContain('11/50 = 22.0%');
    expect(gates.find((g) => g.id === 'R5')?.status).toBe('fail');
    expect(gates.find((g) => g.id === 'R6')?.status).toBe('fail');
  });

  it('R7 matchKind prioritizes metric over metadata, traces custom CSV/JSON, and buildExampleProseClaim adapts to loaded data', async () => {
    // 1 appears both as metadata (seed=1) and as metric (score=1); metric must win!
    const customCsv =
      'experiment,seed,n_clients,score,mae\n' +
      'expA,1,50,1,12.845\n' +
      'expB,2,50,0.915,13.102\n';
    const customJson = JSON.stringify({ calibration: { gain: 2.345 }, total_rows: 2 });

    const res = await ingestFileBatch(
      [
        { name: 'custom_scores.csv', content: customCsv, sizeBytes: customCsv.length },
        { name: 'custom_calib.json', content: customJson, sizeBytes: customJson.length },
      ],
      createEmptyStore(),
      { targetSlot: 'custom' }
    );
    expect(res.errors).toEqual([]);

    const prose = 'Score 1 and MAE 12.845 with gain 2.345 across 50 clients vs fabricated 99.887.';
    const audit = auditProseNumbers(prose, res.store);

    const oneToken = audit.tokens.find((t) => t.raw === '1');
    const maeToken = audit.tokens.find((t) => t.raw === '12.845');
    const gainToken = audit.tokens.find((t) => t.raw === '2.345');
    const clientsToken = audit.tokens.find((t) => t.raw === '50');
    const fakeToken = audit.tokens.find((t) => t.raw === '99.887');

    expect(oneToken?.matched).toBe(true);
    expect(oneToken?.matchKind).toBe('metric');
    expect(maeToken?.matchKind).toBe('metric');
    expect(gainToken?.matched).toBe(true);
    expect(gainToken?.sourceFile).toBe('custom_calib.json');
    expect(gainToken?.matchKind).toBe('metric');
    expect(clientsToken?.matchKind).toBe('metadata');
    expect(fakeToken?.matched).toBe(false);
    expect(fakeToken?.matchKind).toBeNull();

    // Dynamic example claim never hardcodes 14.607 or FedAvg and always produces >=1 match + 1 untraceable
    const claim = buildExampleProseClaim(res.store);
    expect(claim).not.toContain('14.607');
    expect(claim).not.toContain('FedAvg');
    const claimAudit = auditProseNumbers(claim, res.store);
    expect(claimAudit.matchedCount).toBeGreaterThanOrEqual(1);
    expect(claimAudit.untraceableCount).toBe(1);
  });
});

describe('Seam 2: Fault Mutators (F5.1-F5.8) & cleanStore immutability', () => {
  it('all 8 fault scenarios trigger their exact target gate without mutating cleanStore', async () => {
    const res = await ingestFileBatch(
      [
        readFixture('tier1.csv'),
        readFixture('breaking_point.csv'),
        readFixture('exact_twin.csv'),
        readFixture('f_manifest.csv'),
      ],
      createEmptyStore()
    );
    const cleanStore: BenchDataStore = res.store;
    const beforeTier1Mae0 = cleanStore.tier1?.[0]?.mae;
    const beforeSha = cleanStore.manifest.tier1?.sha256;

    for (const scenario of FAULT_SCENARIOS) {
      const outcome = applyFaultScenario(cleanStore, scenario.id);
      const gates = evaluateAuditGates(outcome.workingStore, {
        schemaErrors: outcome.injectedSchemaErrors,
        prose: outcome.suggestedProse,
      });
      const targetGate = gates.find((g) => g.id === scenario.targetGate);
      expect(targetGate?.status, `${scenario.id} should fail ${scenario.targetGate}`).toBe('fail');
    }

    // cleanStore remains completely untouched
    expect(cleanStore.tier1?.[0]?.mae).toBe(beforeTier1Mae0);
    expect(cleanStore.manifest.tier1?.sha256).toBe(beforeSha);
  });
});

describe('Seam 3: Store Fault Lifecycle & Reset to Clean State (T5-T8)', () => {
  beforeEach(() => {
    useBenchStore.getState().clearAllData();
  });

  it('T5/T6/T7/T8: triggers F5.1, F5.3, F5.8 and restores untouched cleanStore SHA-256 on reset', async () => {
    const t1Input = readFixture('tier1.csv');
    const etInput = readFixture('exact_twin.csv');
    const t1File = new File([t1Input.content], t1Input.name, { type: 'text/csv' });
    const etFile = new File([etInput.content], etInput.name, { type: 'text/csv' });

    await useBenchStore.getState().ingestFiles([t1File, etFile]);
    const originalSha = useBenchStore.getState().cleanStore.manifest.exact_twin?.sha256;
    expect(originalSha).toMatch(/^[a-f0-9]{64}$/);

    // T5: F5.1 -> R1 fail
    useBenchStore.getState().injectFault('F5.1');
    expect(useBenchStore.getState().activeFault).toBe('F5.1');
    expect(useBenchStore.getState().gateFindings.find((g) => g.id === 'R1')?.status).toBe('fail');

    // T6: F5.3 -> R3 fail
    useBenchStore.getState().injectFault('F5.3');
    const r3 = useBenchStore.getState().gateFindings.find((g) => g.id === 'R3');
    expect(r3?.status).toBe('fail');
    expect(r3?.affectedCount).toBeGreaterThan(0);

    // T7: F5.8 -> R7 fail on 14.607
    useBenchStore.getState().injectFault('F5.8');
    const r7 = useBenchStore.getState().gateFindings.find((g) => g.id === 'R7');
    expect(r7?.status).toBe('fail');
    expect(r7?.sampleRefs).toContain('14.607');

    // T8: Reset restores untouched cleanStore & SHA-256
    useBenchStore.getState().resetToCleanState();
    expect(useBenchStore.getState().activeFault).toBeNull();
    expect(useBenchStore.getState().workingStore).toBe(useBenchStore.getState().cleanStore);
    expect(useBenchStore.getState().cleanStore.manifest.exact_twin?.sha256).toBe(originalSha);
    expect(useBenchStore.getState().gateFindings.find((g) => g.id === 'R3')?.status).toBe('pass');
  });
});

describe('Seam 4: Hardened Integrity Edge Cases (Patches 1-8)', () => {
  it('R1: fair round-robin multi-file sampleRefs, no double-counting rows across frozen columns, clean_grid intensity exemption, and axis exclusions', async () => {
    // File 1 has 18 collapsed 10-seed cells (>16 limit) so naive truncation would crowd out File 2 & File 3
    const file1Rows = ['aggregator,attack,ratio,seed,mae'];
    for (let c = 0; c < 18; c++) {
      for (let s = 0; s < 10; s++) {
        file1Rows.push(`fedavg_weighted,atk_${c},0.${(c % 4) + 1},${s},15.5`);
      }
    }
    // File 2 has 1 collapsed cell
    const file2Rows = ['aggregator,attack,ratio,seed,mae'];
    for (let s = 0; s < 10; s++) {
      file2Rows.push(`krum,sign_flip,0.1,${s},18.2`);
    }
    // File 3 has 2 frozen columns (mae & rmse) over 5 rows -> affected rows for File 3 must be 5, NOT 10
    const file3Rows = [
      'aggregator,attack,ratio,rounds,epochs,k,year,partition,mae,rmse',
      'bulyan,min_max,0.2,110,50,3,2019,1,16.1,24.2',
      'bulyan,min_max,0.2,110,50,3,2019,1,16.1,24.2',
      'bulyan,min_max,0.2,110,50,3,2019,1,16.1,24.2',
      'bulyan,min_max,0.2,110,50,3,2019,1,16.1,24.2',
      'bulyan,min_max,0.2,110,50,3,2019,1,16.1,24.2',
    ];

    const res = await ingestFileBatch(
      [
        { name: 'file1_cells.csv', content: file1Rows.join('\n'), sizeBytes: 1000 },
        { name: 'file2_cell.csv', content: file2Rows.join('\n'), sizeBytes: 500 },
        { name: 'file3_cols.csv', content: file3Rows.join('\n'), sizeBytes: 500 },
      ],
      createEmptyStore(),
      { targetSlot: 'custom' }
    );
    expect(res.errors).toEqual([]);

    const r1 = evaluateAuditGates(res.store).find((g) => g.id === 'R1');
    expect(r1?.status).toBe('fail');
    expect(r1?.summary).toContain('across 3 files (file1_cells.csv, file2_cell.csv, file3_cols.csv)');
    // 18*10 (file1) + 10 (file2) + max(5, 5) (file3) = 195
    expect(r1?.affectedCount).toBe(195);
    expect(r1?.sampleRefs).toHaveLength(16);
    expect(r1?.sampleRefs.some((ref) => ref.startsWith('file1_cells.csv:'))).toBe(true);
    expect(r1?.sampleRefs.some((ref) => ref.startsWith('file2_cell.csv:'))).toBe(true);
    expect(r1?.sampleRefs.some((ref) => ref.startsWith('file3_cols.csv:'))).toBe(true);

    // Real clean_grid.csv (attack=none, ratio=0, intensity=0) must NOT false-positive intensity=0
    const cleanGridRes = await ingestFileBatch([readFixture('clean_grid.csv')], createEmptyStore());
    const cleanGridR1 = evaluateAuditGates(cleanGridRes.store).find((g) => g.id === 'R1');
    expect(cleanGridR1?.sampleRefs.some((ref) => ref.includes('intensity=0'))).toBe(false);

    // Custom CSV with constant axis columns (ratio, rounds, epochs, k, year, partition) & clean-only intensity=0 passes R1
    const cleanAxisCsv =
      'attack,ratio,intensity,rounds,epochs,k,year,partition,mae\n' +
      'none,0,0,110,50,3,2019,1,14.5\n' +
      'clean,0,0,110,50,3,2019,1,14.9\n';
    const cleanAxisRes = await ingestFileBatch(
      [{ name: 'axis_only.csv', content: cleanAxisCsv, sizeBytes: cleanAxisCsv.length }],
      createEmptyStore(),
      { targetSlot: 'custom' }
    );
    expect(evaluateAuditGates(cleanAxisRes.store).find((g) => g.id === 'R1')?.status).toBe('pass');
  });

  it('SCHEMA: appends multi-file count and fair column-level sampleRefs', () => {
    const gates = evaluateAuditGates(createEmptyStore(), {
      schemaErrors: [
        { fileName: 'a.csv', rowNumber: 1, columnName: 'mae', message: 'Missing mae' },
        { fileName: 'a.csv', rowNumber: 1, columnName: 'rmse', message: 'Missing rmse' },
        { fileName: 'b.csv', rowNumber: 1, columnName: 'attack_reached', message: 'Missing attack_reached' },
      ],
    });
    const schema = gates.find((g) => g.id === 'SCHEMA');
    expect(schema?.status).toBe('fail');
    expect(schema?.affectedCount).toBe(3);
    expect(schema?.summary).toContain('(+2 more across 2 files)');
    expect(schema?.sampleRefs).toEqual(['a.csv:mae', 'b.csv:attack_reached', 'a.csv:rmse']);
  });

  it('R3: fixes IEEE-754 binary float drift and flags out-of-range ratios or invalid n_clients', async () => {
    expect(getExpectedF(0.14, 50)).toBe(7);
    expect(getExpectedF(0.07, 100)).toBe(7);
    expect(getExpectedF(0.28, 25)).toBe(7);
    expect(getExpectedF(0.2, 22)).toBe(5);
    expect(getExpectedF(0, 22)).toBe(0);

    const validFloatCsv =
      'ratio,n_clients,f_used\n' +
      '0.14,50,7\n' +
      '0.07,100,7\n' +
      '0.28,25,7\n';
    const validRes = await ingestFileBatch(
      [{ name: 'r3_float.csv', content: validFloatCsv, sizeBytes: validFloatCsv.length }],
      createEmptyStore(),
      { targetSlot: 'custom' }
    );
    expect(evaluateAuditGates(validRes.store).find((g) => g.id === 'R3')?.status).toBe('pass');

    const badRangeCsv =
      'ratio,n_clients,f_used\n' +
      '-0.1,50,0\n' +
      '1.2,50,60\n' +
      '0.2,0,0\n';
    const badRes = await ingestFileBatch(
      [{ name: 'r3_bad_range.csv', content: badRangeCsv, sizeBytes: badRangeCsv.length }],
      createEmptyStore(),
      { targetSlot: 'custom' }
    );
    const badR3 = evaluateAuditGates(badRes.store).find((g) => g.id === 'R3');
    expect(badR3?.status).toBe('fail');
    expect(badR3?.affectedCount).toBe(3);
    expect(badR3?.summary).toContain('in r3_bad_range.csv');
  });

  it('R4: case-insensitive Bulyan, clamps small n_clients at 0, parses string/boolean invalid, and formats multi-file summary', async () => {
    expect(getByzantineCeiling('Bulyan', 22)).toBe(4);
    expect(getByzantineCeiling('bulyan', 2)).toBe(0);
    expect(getByzantineCeiling('KRUM', 2)).toBe(0);

    // n_clients = 2 with ratio = 0 must NOT false-positive; invalid='true' and invalid='1' must be treated as invalid=1
    const passCsv =
      'aggregator,ratio,n_clients,invalid\n' +
      'Bulyan,0,2,0\n' +
      'BULYAN,0.3,22,true\n' +
      'bulyan,0.3,22,1\n';
    const passRes = await ingestFileBatch(
      [{ name: 'r4_pass.csv', content: passCsv, sizeBytes: passCsv.length }],
      createEmptyStore(),
      { targetSlot: 'custom' }
    );
    expect(evaluateAuditGates(passRes.store).find((g) => g.id === 'R4')?.status).toBe('pass');

    const failCsv1 = 'aggregator,ratio,n_clients,invalid\n Bulyan ,0.25,22,false\n';
    const failCsv2 = 'aggregator,ratio,n_clients,invalid\nbulyan,0.30,22,0\n';
    const failRes = await ingestFileBatch(
      [
        { name: 'r4_fail_a.csv', content: failCsv1, sizeBytes: failCsv1.length },
        { name: 'r4_fail_b.csv', content: failCsv2, sizeBytes: failCsv2.length },
      ],
      createEmptyStore(),
      { targetSlot: 'custom' }
    );
    const r4Fail = evaluateAuditGates(failRes.store).find((g) => g.id === 'R4');
    expect(r4Fail?.status).toBe('fail');
    expect(r4Fail?.affectedCount).toBe(2);
    expect(r4Fail?.summary).toContain('across 2 files (r4_fail_a.csv, r4_fail_b.csv)');
  });

  it('R5 & R6: normalizes Clean/None/Benign labels and boolean/string attack_reached across custom CSVs', async () => {
    const customCsv =
      'aggregator,arm,attack,mae,mae_train,attack_reached\n' +
      'bulyan, Clean , None ,14.5,14.8,true\n' +
      'krum,attack,Benign,15.0,14.2,1\n';
    const res = await ingestFileBatch(
      [{ name: 'r56_norm.csv', content: customCsv, sizeBytes: customCsv.length }],
      createEmptyStore(),
      { targetSlot: 'custom' }
    );
    const gates = evaluateAuditGates(res.store);
    const r5 = gates.find((g) => g.id === 'R5');
    const r6 = gates.find((g) => g.id === 'R6');
    expect(r5?.status).toBe('fail');
    expect(r5?.affectedCount).toBe(1);
    expect(r5?.summary).toContain('in r56_norm.csv');
    expect(r6?.status).toBe('fail');
    expect(r6?.affectedCount).toBe(2);
    expect(r6?.summary).toContain('in r56_norm.csv');
  });

  it('R7: audits both endpoints of hyphen/en-dash numeric ranges, skips identifiers, and indicates >16 untraceable numbers', async () => {
    const res = await ingestFileBatch(
      [readFixture('tier1.csv'), readFixture('exact_twin.csv')],
      createEmptyStore()
    );
    const rangeProse =
      'In tier-1 and I5-N (rule R1), MAE spanned 14.659-99.123 and 14.659–99.456 vs negative -14.659.';
    const rangeAudit = auditProseNumbers(rangeProse, res.store);

    expect(rangeAudit.tokens.some((t) => t.raw === '1')).toBe(false);
    expect(rangeAudit.tokens.some((t) => t.raw === '5')).toBe(false);
    expect(rangeAudit.tokens.find((t) => t.raw === '99.123')?.matched).toBe(false);
    expect(rangeAudit.tokens.find((t) => t.raw === '99.456')?.matched).toBe(false);
    expect(rangeAudit.tokens.find((t) => t.raw === '-14.659')?.normalizedValue).toBe(-14.659);
    expect(rangeAudit.matchedCount).toBe(2); // both 14.659 occurrences
    expect(rangeAudit.untraceableCount).toBe(3); // 99.123, 99.456, -14.659

    // 18 distinct untraceable numbers -> 16 sampleRefs + "(+2 more)" in summary
    const manyNums = Array.from({ length: 18 }, (_, i) => `901.${i + 10}`).join(', ');
    const manyAudit = auditProseNumbers(`Claims: ${manyNums}.`, res.store);
    expect(manyAudit.untraceableCount).toBe(18);
    expect(manyAudit.finding.sampleRefs).toHaveLength(16);
    expect(manyAudit.finding.summary).toContain('(+2 more)');
  });

  it('R8: isolates cross-attack grouping by intensity/noise_pct and reports combined cross-attack + intra-cell counts', async () => {
    // 2 intensities x 4 attacks each with identical MAE across attacks -> 4 per group (< 8), must PASS R8
    const isolatedRows = ['aggregator,attack,ratio,intensity,seed,mae'];
    for (const intensity of [0.2, 0.8]) {
      for (let a = 0; a < 4; a++) {
        for (let s = 0; s < 10; s++) {
          isolatedRows.push(`krum,atk_${intensity}_${a},0.1,${intensity},${s},${(15 + s * 0.1).toFixed(3)}`);
        }
      }
    }
    const isolatedRes = await ingestFileBatch(
      [{ name: 'r8_iso.csv', content: isolatedRows.join('\n'), sizeBytes: 1000 }],
      createEmptyStore(),
      { targetSlot: 'custom' }
    );
    expect(evaluateAuditGates(isolatedRes.store).find((g) => g.id === 'R8')?.status).toBe('pass');

    // Combine real tier1.csv (10 cross-attack krum collapses) + custom intra-cell seed collapse
    const tier1Res = await ingestFileBatch([readFixture('tier1.csv')], createEmptyStore());
    const intraRows = ['aggregator,attack,ratio,seed,mae'];
    for (let s = 0; s < 10; s++) {
      intraRows.push(`bulyan,sign_flip,0.1,${s},${s < 6 ? 15.1 : 15.1 + s}`);
    }
    const combinedRes = await ingestFileBatch(
      [{ name: 'r8_intra.csv', content: intraRows.join('\n'), sizeBytes: 500 }],
      tier1Res.store,
      { targetSlot: 'custom' }
    );
    const r8 = evaluateAuditGates(combinedRes.store).find((g) => g.id === 'R8');
    expect(r8?.status).toBe('fail');
    expect(r8?.summary).toMatch(/\d+ cross-attack cases/);
    expect(r8?.summary).toContain('1 cell');
    expect(r8?.summary).toContain('across 2 files (r8_intra.csv, tier1.csv)');
    expect(r8?.sampleRefs.some((ref) => ref.startsWith('r8_intra.csv:'))).toBe(true);
    expect(r8?.sampleRefs.some((ref) => ref.startsWith('krum|') || ref.startsWith('bulyan|'))).toBe(
      true
    );
  });

  it('R2 & finite guards: ablation/clean_grid signatures distinguish attack/ratio and NaN/Infinity never throw', () => {
    const store = createEmptyStore();
    store.ablation = [
      {
        run_id: 'ab_fedavg_client_8_r20_i50_s00',
        aggregator: 'fedavg_weighted',
        attack: 'alie_z1',
        ratio: 0.2,
        intensity: 0.5,
        seed: 0,
        r_conv: 100,
        mae: 19.1,
        rmse: 28.3,
        mean_magnitude: 0.01,
        worst_client_mae: 21.0,
        p90_client_mae: 20.5,
        wall_s: 6.1,
        invalid: 0,
        noise_pct: null,
      },
      {
        run_id: 'ab_fedavg_client_8_r20_i50_s01',
        aggregator: 'fedavg_weighted',
        attack: 'sign_flip',
        ratio: 0.2,
        intensity: 0.8,
        seed: 1,
        r_conv: 105,
        mae: 19.1,
        rmse: 28.3,
        mean_magnitude: 0.02,
        worst_client_mae: 21.1,
        p90_client_mae: 20.6,
        wall_s: 6.1,
        invalid: 0,
        noise_pct: null,
      },
    ];
    store.clean_grid = [
      {
        run_id: 'cg_krum_n00_s00',
        aggregator: 'krum',
        attack: 'none',
        ratio: 0,
        intensity: 0,
        seed: 0,
        r_conv: 100,
        mae: Number.NaN,
        rmse: Number.POSITIVE_INFINITY,
        mean_magnitude: null,
        worst_client_mae: null,
        p90_client_mae: null,
        wall_s: 1.0,
        invalid: 0,
        noise_pct: 0,
      },
      {
        run_id: 'cg_krum_n00_s01',
        aggregator: 'krum',
        attack: 'sign_flip',
        ratio: 0.1,
        intensity: 0.5,
        seed: 1,
        r_conv: 110,
        mae: 16.5,
        rmse: 25.0,
        mean_magnitude: null,
        worst_client_mae: null,
        p90_client_mae: null,
        wall_s: 1.0,
        invalid: 0,
        noise_pct: 0,
      },
    ];

    const gates = evaluateAuditGates(store);
    expect(gates.find((g) => g.id === 'R2')?.status).toBe('pass');
    // clean_grid has NaN/Infinity (skipped safely without throwing or polluting R1), while ablation triggers R1 on constant mae/rmse
    const r1 = gates.find((g) => g.id === 'R1');
    expect(r1?.sampleRefs.some((ref) => ref.startsWith('clean_grid.csv:'))).toBe(false);
    expect(gates.find((g) => g.id === 'R4')?.status).toBe('pass');
    expect(gates.find((g) => g.id === 'R8')?.status).toBe('pass');
  });
});
