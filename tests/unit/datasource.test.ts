import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CORE_REQUIRED_KEYS,
  getSlotTitleByKey,
} from '@/core/constants';
import {
  computeViewReadiness,
  createEmptyStore,
  ingestFileBatch,
} from '@/core/datasource';
import type { IngestInput } from '@/core/types';
import { useBenchStore } from '@/store/useBenchStore';

const WORKSPACE_ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(WORKSPACE_ROOT, 'B_ket_qua_do', 'so');

function readFixture(dir: string, fileName: string): IngestInput {
  const fullPath = path.join(dir, fileName);
  const buf = fs.readFileSync(fullPath);
  return {
    name: fileName,
    content: buf.toString('utf-8'),
    sizeBytes: buf.byteLength,
  };
}

describe('Core Datasource Facade Seam', () => {
  it('T1 / N1: ingests real tier1.csv (1,400 rows, 10 aggregators, 14 attacks, 10 seeds) in < 2,000 ms with SHA-256 and updates readiness', async () => {
    const empty = createEmptyStore();
    expect(computeViewReadiness(empty).find((v) => v.viewId === 'matrix')?.ready).toBe(false);

    const input = readFixture(RUNS_DIR, 'tier1.csv');
    const result = await ingestFileBatch([input], empty);

    expect(result.errors).toEqual([]);
    expect(result.loadedKeys).toEqual(['tier1']);
    expect(result.totalMs).toBeLessThan(2000);

    const rows = result.store.tier1;
    expect(rows).not.toBeNull();
    expect(rows!.length).toBe(1400);
    expect(new Set(rows!.map((r) => r.aggregator)).size).toBe(10);
    expect(new Set(rows!.map((r) => r.attack)).size).toBe(14);
    expect(new Set(rows!.map((r) => r.seed)).size).toBe(10);

    const manifest = result.store.manifest.tier1;
    expect(manifest).toBeDefined();
    expect(manifest!.rowCount).toBe(1400);
    expect(manifest!.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(manifest!.loadMs).toBeLessThan(2000);

    const readiness = computeViewReadiness(result.store);
    expect(readiness.find((v) => v.viewId === 'matrix')?.ready).toBe(true);
    expect(readiness.find((v) => v.viewId === 'map-replay')?.ready).toBe(false);
  });

  it('T2 / F1.3: rejects missing mae column, bad numeric cell, 0-byte, >25MB, and header-only CSV with exact row/col while preserving existing store', async () => {
    const validInput = readFixture(RUNS_DIR, 'tier1.csv');
    const first = await ingestFileBatch([validInput], createEmptyStore());
    expect(first.store.tier1?.length).toBe(1400);

    const missingMaeCsv =
      '\uFEFFrun_id,aggregator,attack,ratio,intensity,seed,r_conv,rmse,mean_magnitude,worst_client_mae,p90_client_mae,wall_s,invalid\r\n' +
      't1_krum_none_r00_i50_s00,krum,none,0,0.5,0,110,25.5,0.01,19.1,18.9,1.2,0\r\n';

    const badNumCsv =
      'run_id,aggregator,attack,ratio,intensity,seed,r_conv,mae,rmse,mean_magnitude,worst_client_mae,p90_client_mae,wall_s,invalid\n' +
      'r1,krum,none,0,0.5,0,110,16.5,25.5,0.01,19.1,18.9,1.2,0\n' +
      'r2,krum,none,0,0.5,1,110,NOT_A_NUM,25.5,0.01,19.1,18.9,1.2,0\n';

    const headerOnlyCsv =
      'run_id,aggregator,attack,ratio,intensity,seed,r_conv,mae,rmse,mean_magnitude,worst_client_mae,p90_client_mae,wall_s,invalid\n';

    const res = await ingestFileBatch(
      [
        { name: 'broken_tier1.csv', content: missingMaeCsv, sizeBytes: missingMaeCsv.length },
        { name: 'tier1_badnum.csv', content: badNumCsv, sizeBytes: badNumCsv.length },
        { name: 'tier1_empty_rows.csv', content: headerOnlyCsv, sizeBytes: headerOnlyCsv.length },
        { name: 'tier1_zero.csv', content: '', sizeBytes: 0 },
        { name: 'tier1_huge.csv', content: 'a', sizeBytes: 26 * 1024 * 1024 },
      ],
      first.store
    );

    expect(res.errors).toHaveLength(5);
    expect(res.errors[0]).toMatchObject({ fileName: 'broken_tier1.csv', rowNumber: 1, columnName: 'mae' });
    expect(res.errors[1]).toMatchObject({ fileName: 'tier1_badnum.csv', rowNumber: 3, columnName: 'mae' });
    expect(res.errors[2]).toMatchObject({ fileName: 'tier1_empty_rows.csv', rowNumber: 1 });
    expect(res.errors[3]).toMatchObject({ fileName: 'tier1_zero.csv', rowNumber: null });
    expect(res.errors[4]).toMatchObject({ fileName: 'tier1_huge.csv', rowNumber: null });

    // Preserves previously loaded valid store intact
    expect(res.store.tier1?.length).toBe(1400);
  });

  it('handles UTF-8 BOM, CRLF, trailing blank lines, and clean in-memory replacement on re-upload', async () => {
    const bomCrlf =
      '\uFEFFrun_id,aggregator,attack,ratio,intensity,seed,r_conv,mae,rmse,mean_magnitude,worst_client_mae,p90_client_mae,wall_s,invalid\r\n' +
      't1_krum_none_r00_i50_s00,krum,none,0,0.5,0,1,14.5,22.1,0.01,17.0,16.5,0.5,0\r\n\r\n';
    const first = await ingestFileBatch(
      [{ name: 'tier1.csv', content: bomCrlf, sizeBytes: bomCrlf.length }],
      createEmptyStore()
    );
    expect(first.errors).toEqual([]);
    expect(first.store.tier1).toHaveLength(1);
    expect(first.replacedKeys).toEqual([]);

    const second = await ingestFileBatch([readFixture(RUNS_DIR, 'tier1.csv')], first.store);
    expect(second.errors).toEqual([]);
    expect(second.replacedKeys).toEqual(['tier1']);
    expect(second.store.tier1).toHaveLength(1400);
  });

  it('N6 / clean_grid regex: ingests exact_twin (150 null bulyan rows), clean_grid (noise_pct 0..50), ablation, breaking_point, f_manifest, and g2_gate', async () => {
    const inputs = [
      readFixture(RUNS_DIR, 'clean_grid.csv'),
      readFixture(RUNS_DIR, 'ablation.csv'),
      readFixture(RUNS_DIR, 'breaking_point.csv'),
      readFixture(RUNS_DIR, 'exact_twin.csv'),
      readFixture(RUNS_DIR, 'f_manifest.csv'),
      readFixture(RUNS_DIR, 'g2_gate.csv'),
    ];
    const res = await ingestFileBatch(inputs, createEmptyStore());
    expect(res.errors).toEqual([]);
    expect(res.loadedKeys.sort()).toEqual([
      'ablation',
      'breaking_point',
      'clean_grid',
      'exact_twin',
      'f_manifest',
      'g2_gate',
    ]);

    // clean_grid: 130 rows, noise_pct 0..50 extracted, empty mean_magnitude -> null
    expect(res.store.clean_grid).toHaveLength(130);
    const noiseLevels = Array.from(new Set(res.store.clean_grid!.map((r) => r.noise_pct))).sort(
      (a, b) => (a ?? -1) - (b ?? -1)
    );
    expect(noiseLevels).toEqual([0, 2, 5, 7, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
    expect(res.store.clean_grid![0].mean_magnitude).toBeNull();

    // exact_twin: 1,080 rows, 150 empty bulyan rows strictly null, never 0
    expect(res.store.exact_twin).toHaveLength(1080);
    const nullMaeRows = res.store.exact_twin!.filter((r) => r.mae === null);
    expect(nullMaeRows).toHaveLength(150);
    expect(nullMaeRows.every((r) => r.aggregator === 'bulyan' && r.ratio >= 0.2 && r.mae_train === null)).toBe(true);
    expect(res.store.exact_twin!.every((r) => r.mae !== 0)).toBe(true);

    // breaking_point: 1,330 rows, attack=none has clean_baseline === null
    expect(res.store.breaking_point).toHaveLength(1330);
    expect(res.store.breaking_point!.find((r) => r.attack === 'none')?.clean_baseline).toBeNull();

    expect(res.store.ablation).toHaveLength(150);
    expect(res.store.f_manifest).toHaveLength(110);
    expect(res.store.g2_gate).toHaveLength(30);
  });

  it('ingests GeoJSON + JSON logs + skips non-data files + ignores auxiliary JSONs + unlocks all 5 views', async () => {
    const MAP_DIR = path.join(WORKSPACE_ROOT, 'H_du_lieu');
    const allInputs: IngestInput[] = [];
    for (const dir of [RUNS_DIR, MAP_DIR]) {
      for (const fileName of fs.readdirSync(dir)) {
        const full = path.join(dir, fileName);
        if (fs.statSync(full).isFile()) {
          const buf = fs.readFileSync(full);
          allInputs.push({ name: fileName, content: buf.toString('utf-8'), sizeBytes: buf.byteLength });
        }
      }
    }
    // Add simulated non-data files in a dropped folder
    allInputs.push(
      { name: 'MUCLUC.md', content: '# index', sizeBytes: 7 },
      { name: 'fig14.png', content: 'png', sizeBytes: 3 },
      { name: 'report.pdf', content: 'pdf', sizeBytes: 3 }
    );

    const res = await ingestFileBatch(allInputs, createEmptyStore());
    expect(res.errors).toEqual([]);
    // tier1.sha256 + MUCLUC.md + fig14.png + report.pdf = 4 skipped non-data files
    expect(res.skippedNonDataCount).toBe(4);
    expect(res.store.sensors_geojson?.features).toHaveLength(716);
    expect(res.store.corridor_stats).toHaveLength(26);
    expect(Object.keys(res.store.partitions_compare ?? {})).toHaveLength(7);
    expect(res.store.partition_pa?.n_clients).toBe(22);
    expect(res.store.local_gain?.n_client_local_better).toBe(16);
    expect(res.store.gate_E_proof?.n_common_seeds).toBe(10);
    expect(res.store.three_options?.bulyan_bound_integer['22']).toBeCloseTo(0.1818, 4);
    expect(res.store.exact_twin_price?.n_seeds).toBe(5);

    const readiness = computeViewReadiness(res.store);
    expect(readiness.every((v) => v.ready)).toBe(true);

    // Rejects malformed GeoJSON cleanly
    const badGeo = await ingestFileBatch(
      [{ name: 'sensors_PA.geojson', content: '{"type":"FeatureCollection","features":[]}', sizeBytes: 42 }],
      res.store
    );
    expect(badGeo.errors).toHaveLength(1);
    expect(badGeo.errors[0].fileName).toBe('sensors_PA.geojson');
    expect(badGeo.store.sensors_geojson?.features).toHaveLength(716);
  });

  it('unlocks Matrix & Fault Lab on V4 exact_twin.csv alone and rejects malformed JSONs non-destructively', async () => {
    const etOnly = await ingestFileBatch([readFixture(RUNS_DIR, 'exact_twin.csv')], createEmptyStore());
    expect(etOnly.errors).toEqual([]);
    const readiness = computeViewReadiness(etOnly.store);
    expect(readiness.find((v) => v.viewId === 'matrix')?.ready).toBe(true);
    expect(readiness.find((v) => v.viewId === 'fault-lab')?.ready).toBe(true);
    expect(readiness.find((v) => v.viewId === 'map-replay')?.ready).toBe(false);

    const badFeature2 = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: { type: 'Point', coordinates: [-117.1, 32.8] }, properties: { id: '1', fwy: 'I5-N', client: 'I5-N', lanes: 4, mean_daytime_2019: 100 } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [-117.1] }, properties: { id: '2' } },
      ],
    });
    const badRes = await ingestFileBatch(
      [
        { name: 'local_gain.json', content: 'null', sizeBytes: 4 },
        { name: 'corridor_stats.json', content: '[{"n":5}]', sizeBytes: 9 },
        { name: 'sensors_PA.geojson', content: badFeature2, sizeBytes: badFeature2.length },
      ],
      etOnly.store
    );
    expect(badRes.errors).toHaveLength(3);
    expect(badRes.errors[0].fileName).toBe('local_gain.json');
    expect(badRes.errors[1]).toMatchObject({ fileName: 'corridor_stats.json', rowNumber: 1 });
    expect(badRes.errors[2]).toMatchObject({ fileName: 'sensors_PA.geojson', rowNumber: 2 });
    expect(badRes.store.exact_twin).toHaveLength(1080);
  });

  it('ingests a custom-named CSV into an explicit typed slot ignoring filename', async () => {
    const customNamedTier1 =
      'run_id,aggregator,attack,ratio,intensity,seed,r_conv,mae,rmse,mean_magnitude,worst_client_mae,p90_client_mae,wall_s,invalid\n' +
      'exp_a_s0,fedavg_weighted,label_flip,0.2,0.5,0,1,14.25,21.1,0.02,16.5,16.1,0.4,0\n';

    const res = await ingestFileBatch(
      [{ name: 'my_runs_v5.csv', content: customNamedTier1, sizeBytes: customNamedTier1.length }],
      createEmptyStore(),
      { targetSlot: 'tier1' }
    );

    expect(res.errors).toEqual([]);
    expect(res.loadedKeys).toEqual(['tier1']);
    expect(res.store.tier1).toHaveLength(1);
    expect(res.store.manifest.tier1?.fileName).toBe('my_runs_v5.csv');
    expect(computeViewReadiness(res.store).find((v) => v.viewId === 'matrix')?.ready).toBe(true);

    // Sibling JSON slot auto-detects structure regardless of filename
    const localGainPayload = JSON.stringify({
      n_clients: 2,
      n_client_local_better: 1,
      mean_gain: 0.42,
      spearman_size_gain: { rho: 0.12, p: 0.45 },
      mean_gain_small_half: 0.5,
      mean_gain_large_half: 0.34,
      per_client: [{ client: 'C1', n_rows: 10, mae_global: 15.1, mae_local: 14.5, gain: 0.6 }],
    });
    const siblingRes = await ingestFileBatch(
      [{ name: 'arbitrary_gain_report.json', content: localGainPayload, sizeBytes: localGainPayload.length }],
      res.store,
      { targetSlot: 'g2_gate' }
    );
    expect(siblingRes.errors).toEqual([]);
    expect(siblingRes.loadedKeys).toEqual(['local_gain']);
    expect(siblingRes.store.manifest.local_gain?.fileName).toBe('arbitrary_gain_report.json');
  });

  it('ingests arbitrary custom CSVs and JSONs, unlocks Integrity, and replaces cleanly by fileName', async () => {
    const arbitraryCsv =
      'experiment,ratio,n_clients,f_used,mae,mae_train\n' +
      'alpha,0.2,50,10,12.45,11.8\n' +
      'beta,0.3,50,15,,12.1\n';

    const bulkCustom = await ingestFileBatch(
      [{ name: 'custom_sweep_n50.csv', content: arbitraryCsv, sizeBytes: arbitraryCsv.length }],
      createEmptyStore()
    );
    expect(bulkCustom.errors).toEqual([]);
    expect(bulkCustom.loadedCustomIds).toHaveLength(1);
    expect(bulkCustom.store.customCsvs).toHaveLength(1);
    expect(bulkCustom.store.customCsvs[0].columns).toEqual([
      'experiment',
      'ratio',
      'n_clients',
      'f_used',
      'mae',
      'mae_train',
    ]);
    expect(bulkCustom.store.customCsvs[0].numericColumns).toEqual([
      'ratio',
      'n_clients',
      'f_used',
      'mae',
      'mae_train',
    ]);
    expect(bulkCustom.store.customCsvs[0].rows[1].mae).toBeNull();
    expect(computeViewReadiness(bulkCustom.store).find((v) => v.viewId === 'fault-lab')?.ready).toBe(true);

    // Re-uploading same custom filename replaces in place and records replacedCustomIds
    const updatedCsv =
      'experiment,ratio,n_clients,f_used,mae,mae_train\n' +
      'alpha,0.2,50,10,11.95,11.1\n';
    const replaced = await ingestFileBatch(
      [{ name: 'custom_sweep_n50.csv', content: updatedCsv, sizeBytes: updatedCsv.length }],
      bulkCustom.store,
      { targetSlot: 'custom' }
    );
    expect(replaced.errors).toEqual([]);
    expect(replaced.store.customCsvs).toHaveLength(1);
    expect(replaced.replacedCustomIds).toEqual([bulkCustom.store.customCsvs[0].id]);
    expect(replaced.store.customCsvs[0].rowCount).toBe(1);

    // Custom JSON + rejection of 0-row custom CSV
    const customJson = JSON.stringify({ summary: { accuracy: 0.914, clients: 50 } });
    const withJson = await ingestFileBatch(
      [
        { name: 'notes_metrics.json', content: customJson, sizeBytes: customJson.length },
        { name: 'empty_custom.csv', content: 'col_a,col_b\n', sizeBytes: 12 },
      ],
      replaced.store,
      { targetSlot: 'custom' }
    );
    expect(withJson.errors).toHaveLength(1);
    expect(withJson.errors[0].fileName).toBe('empty_custom.csv');
    expect(withJson.store.customJsons).toHaveLength(1);
    expect(withJson.store.customJsons[0].fileName).toBe('notes_metrics.json');

    // Store actions: ingestFilesIntoSlot + removeCustomDataset
    useBenchStore.getState().clearAllData();
    const f = new File([arbitraryCsv], 'store_custom.csv', { type: 'text/csv' });
    await useBenchStore.getState().ingestFilesIntoSlot([f], 'custom');
    const customEntry = useBenchStore.getState().cleanStore.customCsvs[0];
    expect(customEntry?.fileName).toBe('store_custom.csv');
    useBenchStore.getState().removeCustomDataset('csv', customEntry.id);
    expect(useBenchStore.getState().cleanStore.customCsvs).toHaveLength(0);
  });

  it('3-layer Anti-Mixed-Up protection: Content Fingerprint, Smart Redirect, and Cross-Slot SHA-256 Duplicate Guard', async () => {
    const tier1Fixture = readFixture(RUNS_DIR, 'tier1.csv');
    const cleanGridFixture = readFixture(RUNS_DIR, 'clean_grid.csv');
    const exactTwinFixture = readFixture(RUNS_DIR, 'exact_twin.csv');
    const sensorsFixture = readFixture(path.join(WORKSPACE_ROOT, 'H_du_lieu'), 'sensors_PA.geojson');

    // 1. Content Fingerprint: clean_grid.csv into 'tier1' -> suggestedSlot: 'clean_grid'
    const cleanIntoTier1 = await ingestFileBatch([cleanGridFixture], createEmptyStore(), {
      targetSlot: 'tier1',
    });
    expect(cleanIntoTier1.errors).toHaveLength(1);
    expect(cleanIntoTier1.errors[0]).toMatchObject({
      message: 'Every row in this file has attack = none. It looks like Natural Noise Grid.',
      suggestedSlot: 'clean_grid',
      suggestedSlotTitle: getSlotTitleByKey('clean_grid'),
    });
    expect(cleanIntoTier1.store.tier1).toBeNull();

    // 1b. Content Fingerprint: tier1.csv into 'clean_grid' -> suggestedSlot: 'tier1'
    const tier1IntoClean = await ingestFileBatch([tier1Fixture], createEmptyStore(), {
      targetSlot: 'clean_grid',
    });
    expect(tier1IntoClean.errors).toHaveLength(1);
    expect(tier1IntoClean.errors[0]).toMatchObject({
      message: 'This file contains attack runs, not clean noise-only runs. It looks like Main Experiment Runs.',
      suggestedSlot: 'tier1',
      suggestedSlotTitle: getSlotTitleByKey('tier1'),
    });
    expect(tier1IntoClean.store.clean_grid).toBeNull();

    // 2. Smart Redirect: exact_twin.csv into 'tier1' -> suggestedSlot: 'exact_twin'
    const twinIntoTier1 = await ingestFileBatch([exactTwinFixture], createEmptyStore(), {
      targetSlot: 'tier1',
    });
    expect(twinIntoTier1.errors).toHaveLength(1);
    expect(twinIntoTier1.errors[0]).toMatchObject({
      suggestedSlot: 'exact_twin',
      suggestedSlotTitle: getSlotTitleByKey('exact_twin'),
    });

    // 2b. Smart Redirect: sensors_PA.geojson into 'tier1' -> suggestedSlot: 'sensors_geojson'
    const sensorsIntoTier1 = await ingestFileBatch([sensorsFixture], createEmptyStore(), {
      targetSlot: 'tier1',
    });
    expect(sensorsIntoTier1.errors).toHaveLength(1);
    expect(sensorsIntoTier1.errors[0]).toMatchObject({
      suggestedSlot: 'sensors_geojson',
      suggestedSlotTitle: getSlotTitleByKey('sensors_geojson'),
    });

    // 3. Cross-slot SHA-256 duplicate is rejected while same-slot re-upload succeeds
    const loaded = await ingestFileBatch([tier1Fixture], createEmptyStore(), { targetSlot: 'tier1' });
    expect(loaded.errors).toEqual([]);

    const dupIntoAblation = await ingestFileBatch(
      [{ ...tier1Fixture, name: 'copied_tier1.csv' }],
      loaded.store,
      { targetSlot: 'ablation' }
    );
    expect(dupIntoAblation.errors).toHaveLength(1);
    expect(dupIntoAblation.errors[0].message).toBe(
      `This exact file is already loaded in "${getSlotTitleByKey('tier1')}" (matching SHA-256).`
    );
    expect(dupIntoAblation.errors[0].suggestedSlot).toBeUndefined();
    expect(dupIntoAblation.store.ablation).toBeNull();

    // Same-slot re-upload is allowed
    const sameSlotReupload = await ingestFileBatch([tier1Fixture], loaded.store, {
      targetSlot: 'tier1',
    });
    expect(sameSlotReupload.errors).toEqual([]);
    expect(sameSlotReupload.replacedKeys).toEqual(['tier1']);
  });

  it('Core 4 Gate state, 1-click redirect, atomic invalid Replace, and removeDataset/clearAllData reset', async () => {
    const makeBrowserFile = (dir: string, fileName: string, mime = 'text/csv') => {
      const content = fs.readFileSync(path.join(dir, fileName));
      return new File([content], fileName, { type: mime });
    };

    const MAP_DIR = path.join(WORKSPACE_ROOT, 'H_du_lieu');
    const cleanGridFile = makeBrowserFile(RUNS_DIR, 'clean_grid.csv');
    const tier1File = makeBrowserFile(RUNS_DIR, 'tier1.csv');
    const exactTwinFile = makeBrowserFile(RUNS_DIR, 'exact_twin.csv');
    const sensorsFile = makeBrowserFile(MAP_DIR, 'sensors_PA.geojson', 'application/geo+json');

    useBenchStore.getState().clearAllData();
    expect(CORE_REQUIRED_KEYS).toEqual(['sensors_geojson', 'tier1', 'exact_twin', 'clean_grid']);
    expect(useBenchStore.getState().isCoreReady).toBe(false);
    expect(useBenchStore.getState().hasEnteredWorkbench).toBe(false);

    // Upload clean_grid.csv into 'tier1' -> populates pendingSlotMistake -> acceptSuggestedSlot redirects cleanly
    await useBenchStore.getState().ingestFilesIntoSlot([cleanGridFile], 'tier1');
    const mistake = useBenchStore.getState().pendingSlotMistake;
    expect(mistake).not.toBeNull();
    expect(mistake?.fromSlot).toBe('tier1');
    expect(mistake?.suggestedSlot).toBe('clean_grid');
    expect(mistake?.suggestedSlotTitle).toBe('Natural Noise Grid');

    await useBenchStore.getState().acceptSuggestedSlot();
    expect(useBenchStore.getState().pendingSlotMistake).toBeNull();
    expect(useBenchStore.getState().cleanStore.clean_grid).not.toBeNull();
    expect(useBenchStore.getState().isCoreReady).toBe(false);

    // Load remaining 3 Core 4 files
    await useBenchStore.getState().ingestFilesIntoSlot([sensorsFile], 'sensors_geojson');
    await useBenchStore.getState().ingestFilesIntoSlot([tier1File], 'tier1');
    await useBenchStore.getState().ingestFilesIntoSlot([exactTwinFile], 'exact_twin');

    // isCoreReady becomes true, but hasEnteredWorkbench does NOT auto-flip
    expect(useBenchStore.getState().isCoreReady).toBe(true);
    expect(useBenchStore.getState().hasEnteredWorkbench).toBe(false);

    // Enter Workbench transitions cleanly
    useBenchStore.getState().setDrawerOpen(true);
    useBenchStore.getState().enterWorkbench();
    expect(useBenchStore.getState().hasEnteredWorkbench).toBe(true);
    expect(useBenchStore.getState().activeView).toBe('map-replay');
    expect(useBenchStore.getState().drawerOpen).toBe(false);

    // Invalid Replace preserves existing valid dataset & keeps isCoreReady and hasEnteredWorkbench true
    const invalidCsv = new File(['bad_col\n123\n'], 'bad_replace.csv', { type: 'text/csv' });
    await useBenchStore.getState().ingestFilesIntoSlot([invalidCsv], 'tier1');
    expect(useBenchStore.getState().schemaErrors).toHaveLength(1);
    expect(useBenchStore.getState().cleanStore.tier1).toHaveLength(1400);
    expect(useBenchStore.getState().isCoreReady).toBe(true);
    expect(useBenchStore.getState().hasEnteredWorkbench).toBe(true);

    // Removing a Core 4 key resets hasEnteredWorkbench & drawerOpen while preserving other 3 Core 4 files
    useBenchStore.getState().setDrawerOpen(true);
    useBenchStore.getState().removeDataset('tier1');
    expect(useBenchStore.getState().isCoreReady).toBe(false);
    expect(useBenchStore.getState().hasEnteredWorkbench).toBe(false);
    expect(useBenchStore.getState().drawerOpen).toBe(false);
    expect(useBenchStore.getState().cleanStore.sensors_geojson).not.toBeNull();
    expect(useBenchStore.getState().cleanStore.exact_twin).not.toBeNull();
    expect(useBenchStore.getState().cleanStore.clean_grid).not.toBeNull();

    // Reload tier1, re-enter workbench, then test clearAllData
    await useBenchStore.getState().ingestFilesIntoSlot([tier1File], 'tier1');
    expect(useBenchStore.getState().isCoreReady).toBe(true);
    useBenchStore.getState().enterWorkbench();
    useBenchStore.getState().setDrawerOpen(true);
    expect(useBenchStore.getState().hasEnteredWorkbench).toBe(true);

    useBenchStore.getState().clearAllData();
    expect(useBenchStore.getState().isCoreReady).toBe(false);
    expect(useBenchStore.getState().hasEnteredWorkbench).toBe(false);
    expect(useBenchStore.getState().drawerOpen).toBe(false);
  });
});
