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
