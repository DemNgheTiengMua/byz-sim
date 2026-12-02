import Papa from 'papaparse';
import {
  DATA_EXTENSIONS,
  DATASET_FILENAMES,
  getSlotTitleByKey,
  MAX_UPLOAD_BYTES,
  VIEW_SPECS,
} from './constants';
import type {
  BenchDataStore,
  BreakingPointRow,
  CorridorStat,
  CustomCsvDataset,
  CustomJsonDataset,
  DatasetKey,
  ExactTwinPriceLog,
  ExactTwinRow,
  FileManifestEntry,
  FManifestRow,
  G2GateRow,
  GateEProofLog,
  IngestInput,
  IngestResult,
  LocalGainLog,
  PartitionPAData,
  PartitionsCompareMap,
  SchemaValidationError,
  SensorsGeoJSON,
  ThreeOptionsLog,
  Tier1Row,
  UploadTargetSlot,
  ViewReadiness,
} from './types';

export function createEmptyStore(): BenchDataStore {
  return {
    tier1: null,
    clean_grid: null,
    ablation: null,
    breaking_point: null,
    exact_twin: null,
    f_manifest: null,
    g2_gate: null,
    sensors_geojson: null,
    corridor_stats: null,
    partitions_compare: null,
    partition_pa: null,
    exact_twin_price: null,
    gate_E_proof: null,
    local_gain: null,
    three_options: null,
    manifest: {},
    customCsvs: [],
    customJsons: [],
  };
}

export function computeViewReadiness(store: BenchDataStore): ViewReadiness[] {
  const customCount = store.customCsvs.length + store.customJsons.length;

  return VIEW_SPECS.map((spec) => {
    const missingRequired = spec.requiredKeys
      .filter((k) => store[k] === null)
      .map((k) => DATASET_FILENAMES[k]);

    const anyOfKeys = spec.requiredAnyOf ?? [];
    const anyOfSatisfied =
      anyOfKeys.length === 0 ||
      anyOfKeys.some((k) => store[k] !== null) ||
      (spec.id === 'fault-lab' && customCount > 0);
    const missingAnyOfFiles = !anyOfSatisfied
      ? anyOfKeys.map((k) => DATASET_FILENAMES[k])
      : [];

    const missingRequiredFiles = [...missingRequired];
    const missingOptionalFiles = spec.optionalKeys
      .filter((k) => store[k] === null)
      .map((k) => DATASET_FILENAMES[k]);

    const allKeys = [...spec.requiredKeys, ...anyOfKeys, ...spec.optionalKeys];
    const loadedCount =
      allKeys.filter((k) => store[k] !== null).length +
      (spec.id === 'fault-lab' ? customCount : 0);

    return {
      viewId: spec.id,
      label: spec.label,
      ready: missingRequired.length === 0 && anyOfSatisfied,
      requiredKeys: spec.requiredKeys,
      optionalKeys: spec.optionalKeys,
      missingRequiredFiles,
      missingAnyOfFiles,
      missingOptionalFiles,
      loadedCount,
    };
  });
}

function getBaseName(fileName: string): string {
  const parts = fileName.replace(/\\/g, '/').split('/');
  return (parts[parts.length - 1] ?? fileName).trim();
}

function getExtension(fileName: string): string {
  const base = getBaseName(fileName).toLowerCase();
  const idx = base.lastIndexOf('.');
  return idx >= 0 ? base.slice(idx) : '';
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

async function computeSha256Hex(raw: string | ArrayBuffer): Promise<string> {
  const bytes =
    typeof raw === 'string'
      ? new TextEncoder().encode(raw)
      : new Uint8Array(raw);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function toText(raw: string | ArrayBuffer): string {
  if (typeof raw === 'string') return raw;
  return new TextDecoder('utf-8').decode(raw);
}

class RowReader {
  private readonly raw: Record<string, string>;
  private readonly fileName: string;
  private readonly rowNumber: number;
  public firstError?: SchemaValidationError;

  constructor(raw: Record<string, string>, fileName: string, rowNumber: number) {
    this.raw = raw;
    this.fileName = fileName;
    this.rowNumber = rowNumber;
  }

  str(col: string): string {
    const val = (this.raw[col] ?? '').trim();
    if (!val && !this.firstError) {
      this.firstError = {
        fileName: this.fileName,
        rowNumber: this.rowNumber,
        columnName: col,
        message: `Empty required identifier "${col}" at row ${this.rowNumber}.`,
      };
    }
    return val;
  }

  optStr(col: string): string {
    return (this.raw[col] ?? '').trim();
  }

  nullableNum(col: string): number | null {
    const trimmed = (this.raw[col] ?? '').trim();
    if (trimmed === '' || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'nan') {
      return null;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num)) {
      if (!this.firstError) {
        this.firstError = {
          fileName: this.fileName,
          rowNumber: this.rowNumber,
          columnName: col,
          message: `Invalid numeric value "${trimmed}" in column "${col}" at row ${this.rowNumber}.`,
        };
      }
      return null;
    }
    return num;
  }

  reqNum(col: string): number {
    const val = this.nullableNum(col);
    if (val === null) {
      if (!this.firstError) {
        this.firstError = {
          fileName: this.fileName,
          rowNumber: this.rowNumber,
          columnName: col,
          message: `Missing required numeric value in column "${col}" at row ${this.rowNumber}.`,
        };
      }
      return 0;
    }
    return val;
  }

  bit(col: string): 0 | 1 {
    return this.reqNum(col) === 1 ? 1 : 0;
  }

  nullableBit(col: string): 0 | 1 | null {
    const v = this.nullableNum(col);
    return v === null ? null : v === 1 ? 1 : 0;
  }
}

function checkRequiredColumns(
  fields: string[],
  requiredCols: readonly string[],
  rowsCount: number,
  fileName: string
): SchemaValidationError | undefined {
  for (const col of requiredCols) {
    if (!fields.includes(col)) {
      return {
        fileName,
        rowNumber: 1,
        columnName: col,
        message: `Missing required column "${col}" in ${fileName}.`,
      };
    }
  }
  if (rowsCount === 0) {
    return {
      fileName,
      rowNumber: 1,
      columnName: null,
      message: `CSV file "${fileName}" contains headers but 0 data rows.`,
    };
  }
  return undefined;
}

function mapCsvRows<T>(
  rows: Record<string, string>[],
  fields: string[],
  requiredCols: readonly string[],
  fileName: string,
  mapRow: (reader: RowReader) => T
): { data?: T[]; error?: SchemaValidationError } {
  const colErr = checkRequiredColumns(fields, requiredCols, rows.length, fileName);
  if (colErr) return { error: colErr };

  const out: T[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const reader = new RowReader(rows[i], fileName, i + 2);
    const mapped = mapRow(reader);
    if (reader.firstError) {
      return { error: reader.firstError };
    }
    out.push(mapped);
  }
  return { data: out };
}

const TIER1_COLS = [
  'run_id', 'aggregator', 'attack', 'ratio', 'intensity', 'seed', 'r_conv',
  'mae', 'rmse', 'mean_magnitude', 'worst_client_mae', 'p90_client_mae', 'wall_s', 'invalid',
] as const;

const BREAKING_POINT_COLS = [
  'run_id', 'aggregator', 'attack', 'ratio', 'intensity', 'seed',
  'mae', 'rmse', 'wall_s', 'clean_baseline', 'pct_of_clean', 'above_110pct', 'invalid',
] as const;

const EXACT_TWIN_COLS = [
  'aggregator', 'attack', 'ratio', 'seed', 'arm',
  'mae', 'mae_train', 'f_used', 'attack_reached', 'wall_s', 'n_clients',
] as const;

const F_MANIFEST_COLS = ['ratio', 'aggregator', 'n_clients', 'f_used', 'invalid', 'invalid_reason'] as const;

const G2_GATE_COLS = [
  'run_id', 'aggregator', 'condition', 'seed', 'rounds', 'mae', 'rmse',
  'mean_magnitude', 'worst_client_mae', 'p90_client_mae', 'fpr', 'fnr', 'wall_clock_s', 'converged_round',
] as const;

function parseCsvByKey(
  csvKey: DatasetKey,
  rows: Record<string, string>[],
  fields: string[],
  fileName: string
): { data?: BenchDataStore[DatasetKey]; rowCount: number; error?: SchemaValidationError } {
  if (csvKey === 'tier1' || csvKey === 'clean_grid' || csvKey === 'ablation') {
    const res = mapCsvRows<Tier1Row>(rows, fields, TIER1_COLS, fileName, (r) => {
      const runId = r.str('run_id');
      const m = csvKey === 'clean_grid' ? /_n(\d{2})_/.exec(runId) : null;
      return {
        run_id: runId,
        aggregator: r.str('aggregator'),
        attack: r.str('attack'),
        ratio: r.reqNum('ratio'),
        intensity: r.reqNum('intensity'),
        seed: r.reqNum('seed'),
        r_conv: r.reqNum('r_conv'),
        mae: r.nullableNum('mae'),
        rmse: r.nullableNum('rmse'),
        mean_magnitude: r.nullableNum('mean_magnitude'),
        worst_client_mae: r.nullableNum('worst_client_mae'),
        p90_client_mae: r.nullableNum('p90_client_mae'),
        wall_s: r.nullableNum('wall_s'),
        invalid: r.bit('invalid'),
        noise_pct: m ? Number(m[1]) : null,
      };
    });
    return { data: res.data, rowCount: res.data?.length ?? 0, error: res.error };
  }

  if (csvKey === 'breaking_point') {
    const res = mapCsvRows<BreakingPointRow>(rows, fields, BREAKING_POINT_COLS, fileName, (r) => ({
      run_id: r.str('run_id'),
      aggregator: r.str('aggregator'),
      attack: r.str('attack'),
      ratio: r.reqNum('ratio'),
      intensity: r.reqNum('intensity'),
      seed: r.reqNum('seed'),
      mae: r.nullableNum('mae'),
      rmse: r.nullableNum('rmse'),
      wall_s: r.nullableNum('wall_s'),
      clean_baseline: r.nullableNum('clean_baseline'),
      pct_of_clean: r.nullableNum('pct_of_clean'),
      above_110pct: r.nullableBit('above_110pct'),
      invalid: r.bit('invalid'),
    }));
    return { data: res.data, rowCount: res.data?.length ?? 0, error: res.error };
  }

  if (csvKey === 'exact_twin') {
    const res = mapCsvRows<ExactTwinRow>(rows, fields, EXACT_TWIN_COLS, fileName, (r) => {
      const aggregator = r.str('aggregator');
      const attack = r.str('attack');
      const ratio = r.reqNum('ratio');
      const seed = r.reqNum('seed');
      const armRaw = r.str('arm');
      if (armRaw !== 'clean' && armRaw !== 'attack' && !r.firstError) {
        r.firstError = {
          fileName,
          rowNumber: null,
          columnName: 'arm',
          message: `Invalid "arm" value "${armRaw}" (expected "clean" or "attack").`,
        };
      }
      const arm: 'clean' | 'attack' = armRaw === 'attack' ? 'attack' : 'clean';
      return {
        aggregator,
        attack,
        ratio,
        seed,
        arm,
        mae: r.nullableNum('mae'),
        mae_train: r.nullableNum('mae_train'),
        f_used: r.reqNum('f_used'),
        attack_reached: r.bit('attack_reached'),
        wall_s: r.nullableNum('wall_s'),
        n_clients: r.reqNum('n_clients'),
        row_key: `et_${aggregator}_${attack}_r${Math.round(ratio * 100)}_s${seed}_${arm}`,
      };
    });
    return { data: res.data, rowCount: res.data?.length ?? 0, error: res.error };
  }

  if (csvKey === 'f_manifest') {
    const res = mapCsvRows<FManifestRow>(rows, fields, F_MANIFEST_COLS, fileName, (r) => ({
      ratio: r.reqNum('ratio'),
      aggregator: r.str('aggregator'),
      n_clients: r.reqNum('n_clients'),
      f_used: r.reqNum('f_used'),
      invalid: r.bit('invalid'),
      invalid_reason: r.optStr('invalid_reason'),
    }));
    return { data: res.data, rowCount: res.data?.length ?? 0, error: res.error };
  }

  if (csvKey === 'g2_gate') {
    const res = mapCsvRows<G2GateRow>(rows, fields, G2_GATE_COLS, fileName, (r) => ({
      run_id: r.str('run_id'),
      aggregator: r.str('aggregator'),
      condition: r.str('condition'),
      seed: r.reqNum('seed'),
      rounds: r.reqNum('rounds'),
      mae: r.nullableNum('mae'),
      rmse: r.nullableNum('rmse'),
      mean_magnitude: r.nullableNum('mean_magnitude'),
      worst_client_mae: r.nullableNum('worst_client_mae'),
      p90_client_mae: r.nullableNum('p90_client_mae'),
      fpr: r.nullableNum('fpr'),
      fnr: r.nullableNum('fnr'),
      wall_clock_s: r.nullableNum('wall_clock_s'),
      converged_round: r.nullableNum('converged_round'),
    }));
    return { data: res.data, rowCount: res.data?.length ?? 0, error: res.error };
  }

  return {
    rowCount: 0,
    error: {
      fileName,
      rowNumber: 1,
      columnName: null,
      message: `Unsupported CSV dataset "${csvKey}".`,
    },
  };
}

function detectCsvKey(lowerName: string, fields: string[], firstRow?: Record<string, string>): DatasetKey | null {
  if (lowerName.includes('tier1')) return 'tier1';
  if (lowerName.includes('clean_grid')) return 'clean_grid';
  if (lowerName.includes('ablation')) return 'ablation';
  if (lowerName.includes('breaking_point')) return 'breaking_point';
  if (lowerName.includes('exact_twin')) return 'exact_twin';
  if (lowerName.includes('f_manifest')) return 'f_manifest';
  if (lowerName.includes('g2_gate')) return 'g2_gate';

  if (fields.includes('clean_baseline') && fields.includes('pct_of_clean')) return 'breaking_point';
  if (fields.includes('arm') && fields.includes('attack_reached')) return 'exact_twin';
  if (fields.includes('invalid_reason') && fields.includes('f_used')) return 'f_manifest';
  if (fields.includes('condition') && fields.includes('converged_round')) return 'g2_gate';
  if (fields.includes('run_id') && fields.includes('r_conv')) {
    const rid = (firstRow?.run_id ?? '').trim();
    if (rid.startsWith('cg_')) return 'clean_grid';
    if (rid.startsWith('ab_')) return 'ablation';
    return 'tier1';
  }
  return null;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function jsonError(fileName: string, columnName: string | null, message: string, rowNumber: number | null = null): SchemaValidationError {
  return { fileName, rowNumber, columnName, message };
}

function validateJsonByKey(
  jsonKey: DatasetKey,
  rawObj: unknown,
  fileName: string
): { data?: BenchDataStore[DatasetKey]; rowCount: number; error?: SchemaValidationError } {
  if (jsonKey === 'sensors_geojson') {
    if (!isPlainRecord(rawObj) || rawObj.type !== 'FeatureCollection' || !Array.isArray(rawObj.features)) {
      return { rowCount: 0, error: jsonError(fileName, 'features', `Invalid GeoJSON FeatureCollection in "${fileName}".`) };
    }
    const fc = rawObj as unknown as SensorsGeoJSON;
    if (fc.features.length === 0) {
      return { rowCount: 0, error: jsonError(fileName, 'features', `GeoJSON "${fileName}" contains 0 Sensor features.`) };
    }
    for (let i = 0; i < fc.features.length; i += 1) {
      const f = fc.features[i];
      const coords = f?.geometry?.coordinates;
      const p = f?.properties;
      if (
        f?.geometry?.type !== 'Point' ||
        !Array.isArray(coords) ||
        coords.length < 2 ||
        typeof coords[0] !== 'number' ||
        typeof coords[1] !== 'number' ||
        !isPlainRecord(p) ||
        p.id === undefined ||
        typeof p.fwy !== 'string' ||
        typeof p.client !== 'string' ||
        typeof p.lanes !== 'number' ||
        typeof p.mean_daytime_2019 !== 'number'
      ) {
        return {
          rowCount: 0,
          error: jsonError(
            fileName,
            'properties',
            `GeoJSON "${fileName}" feature #${i + 1} is missing valid Point geometry or Sensor properties.`,
            i + 1
          ),
        };
      }
    }
    return { data: fc, rowCount: fc.features.length };
  }

  if (jsonKey === 'corridor_stats') {
    if (!Array.isArray(rawObj) || rawObj.length === 0) {
      return { rowCount: 0, error: jsonError(fileName, null, `Expected non-empty array in "${fileName}".`) };
    }
    for (let i = 0; i < rawObj.length; i += 1) {
      const item = rawObj[i];
      if (
        !isPlainRecord(item) ||
        typeof item.Fwy !== 'string' ||
        typeof item.n !== 'number' ||
        typeof item.mean_daytime_2019 !== 'number' ||
        typeof item.lat !== 'number' ||
        typeof item.lng !== 'number'
      ) {
        return {
          rowCount: 0,
          error: jsonError(fileName, 'Fwy', `Corridor entry #${i + 1} in "${fileName}" is missing required fields.`, i + 1),
        };
      }
    }
    const arr = rawObj as CorridorStat[];
    return { data: arr, rowCount: arr.length };
  }

  if (!isPlainRecord(rawObj)) {
    return { rowCount: 0, error: jsonError(fileName, null, `Expected JSON object in "${fileName}".`) };
  }

  if (jsonKey === 'partitions_compare') {
    const entries = Object.entries(rawObj);
    if (entries.length === 0) {
      return { rowCount: 0, error: jsonError(fileName, null, `Empty partition map in "${fileName}".`) };
    }
    for (const [k, v] of entries) {
      if (!isPlainRecord(v) || typeof v.clients !== 'number' || typeof v.gini !== 'number') {
        return { rowCount: 0, error: jsonError(fileName, k, `Partition "${k}" missing clients or gini in "${fileName}".`) };
      }
    }
    return { data: rawObj as unknown as PartitionsCompareMap, rowCount: entries.length };
  }

  if (jsonKey === 'partition_pa') {
    if (typeof rawObj.n_clients !== 'number' || !isPlainRecord(rawObj.clients)) {
      return { rowCount: 0, error: jsonError(fileName, 'clients', `Missing n_clients or clients map in "${fileName}".`) };
    }
    const pa = rawObj as unknown as PartitionPAData;
    return { data: pa, rowCount: pa.n_clients };
  }

  if (jsonKey === 'exact_twin_price') {
    if (!Array.isArray(rawObj.aggregators) || !isPlainRecord(rawObj.mean_price)) {
      return { rowCount: 0, error: jsonError(fileName, 'mean_price', `Missing aggregators or mean_price in "${fileName}".`) };
    }
    const etp = rawObj as unknown as ExactTwinPriceLog;
    return { data: etp, rowCount: etp.aggregators.length };
  }

  if (jsonKey === 'gate_E_proof') {
    if (typeof rawObj.wilcoxon_p_raw !== 'number' || !isPlainRecord(rawObj.configs)) {
      return { rowCount: 0, error: jsonError(fileName, 'wilcoxon_p_raw', `Missing wilcoxon_p_raw or configs in "${fileName}".`) };
    }
    const gep = rawObj as unknown as GateEProofLog;
    return { data: gep, rowCount: gep.n_rows ?? Object.keys(gep.configs).length };
  }

  if (jsonKey === 'local_gain') {
    if (!Array.isArray(rawObj.per_client) || typeof rawObj.n_client_local_better !== 'number') {
      return { rowCount: 0, error: jsonError(fileName, 'per_client', `Missing per_client or n_client_local_better in "${fileName}".`) };
    }
    const lg = rawObj as unknown as LocalGainLog;
    return { data: lg, rowCount: lg.per_client.length };
  }

  if (jsonKey === 'three_options') {
    if (!isPlainRecord(rawObj.options) || !isPlainRecord(rawObj.bulyan_bound_integer)) {
      return { rowCount: 0, error: jsonError(fileName, 'options', `Missing options or bulyan_bound_integer in "${fileName}".`) };
    }
    const to = rawObj as unknown as ThreeOptionsLog;
    return { data: to, rowCount: Object.keys(to.options).length };
  }

  return { rowCount: 0, error: jsonError(fileName, null, `Unsupported JSON schema in "${fileName}".`) };
}

function detectJsonKey(lowerName: string, obj: unknown): DatasetKey | null {
  if (lowerName.includes('sensors_pa') || lowerName.endsWith('.geojson')) return 'sensors_geojson';
  if (lowerName.includes('corridor_stats')) return 'corridor_stats';
  if (lowerName.includes('partitions_compare')) return 'partitions_compare';
  if (lowerName.includes('partition_pa')) return 'partition_pa';
  if (lowerName.includes('exact_twin_price')) return 'exact_twin_price';
  if (lowerName.includes('gate_e_proof')) return 'gate_E_proof';
  if (lowerName.includes('local_gain')) return 'local_gain';
  if (lowerName.includes('three_options')) return 'three_options';

  if (isPlainRecord(obj)) {
    if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) return 'sensors_geojson';
    if ('wilcoxon_p_raw' in obj && 'fedavg_minus_local_only' in obj) return 'gate_E_proof';
    if ('n_client_local_better' in obj && 'per_client' in obj) return 'local_gain';
    if ('bulyan_bound_integer' in obj && 'options' in obj) return 'three_options';
    if ('mean_price' in obj && 'sd_price' in obj) return 'exact_twin_price';
    if ('P-A' in obj && 'P-B-k8' in obj) return 'partitions_compare';
    if ('n_sensors' in obj && 'clients' in obj && 'absorb_log' in obj) return 'partition_pa';
  }
  if (Array.isArray(obj) && obj.length > 0 && isPlainRecord(obj[0]) && 'Fwy' in obj[0]) {
    return 'corridor_stats';
  }
  return null;
}

export async function readBrowserFiles(files: File[]): Promise<IngestInput[]> {
  return Promise.all(
    files.map(async (file) => ({
      name: file.webkitRelativePath || file.name,
      content: await file.arrayBuffer(),
      sizeBytes: file.size,
    }))
  );
}

interface FileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: FileSystemEntryLike[]) => void, err?: (e: unknown) => void) => void;
  };
}

export function hasDirectoryInDataTransfer(dataTransfer: DataTransfer | null | undefined): boolean {
  const items = Array.from(dataTransfer?.items ?? []);
  return items.some((item) => {
    const entry = (item as unknown as { webkitGetAsEntry?: () => { isDirectory: boolean } | null })
      .webkitGetAsEntry?.();
    return entry?.isDirectory === true;
  });
}

async function traverseEntry(entry: FileSystemEntryLike): Promise<File[]> {
  if (entry.isFile && entry.file) {
    return new Promise((resolve) => {
      entry.file!(
        (f) => resolve([f]),
        () => resolve([])
      );
    });
  }
  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const allEntries: FileSystemEntryLike[] = [];
    const readBatch = (): Promise<FileSystemEntryLike[]> =>
      new Promise((resolve) => {
        reader.readEntries(
          (batch) => resolve(batch),
          () => resolve([])
        );
      });

    while (true) {
      const batch = await readBatch();
      if (batch.length === 0) break;
      allEntries.push(...batch);
    }
    const nested = await Promise.all(allEntries.map((child) => traverseEntry(child)));
    return nested.flat();
  }
  return [];
}

export async function extractFilesFromDataTransfer(dataTransfer: DataTransfer): Promise<File[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries: FileSystemEntryLike[] = [];
  for (const item of items) {
    const withEntry = item as unknown as { webkitGetAsEntry?: () => FileSystemEntryLike | null };
    const entry = withEntry.webkitGetAsEntry?.();
    if (entry) entries.push(entry);
  }

  if (entries.length > 0) {
    const nested = await Promise.all(entries.map((entry) => traverseEntry(entry)));
    const flat = nested.flat();
    if (flat.length > 0) return flat;
  }
  return Array.from(dataTransfer.files ?? []);
}

function parseCustomCsv(
  rawRows: Record<string, string>[],
  fields: string[],
  fileName: string,
  sha256: string,
  fileStart: number
): { dataset?: CustomCsvDataset; error?: SchemaValidationError } {
  const columns = fields.filter((f) => f.trim().length > 0);
  if (columns.length === 0) {
    return {
      error: jsonError(fileName, null, `CSV file "${fileName}" has no valid column headers.`, 1),
    };
  }
  if (rawRows.length === 0) {
    return {
      error: jsonError(fileName, null, `CSV file "${fileName}" contains headers but 0 data rows.`, 1),
    };
  }

  const colHasNumber = new Map<string, boolean>();
  const colHasString = new Map<string, boolean>();
  const rows: Array<Record<string, string | number | null>> = [];

  for (const rawRow of rawRows) {
    const parsedRow: Record<string, string | number | null> = {};
    for (const col of columns) {
      const trimmed = (rawRow[col] ?? '').trim();
      const lower = trimmed.toLowerCase();
      if (trimmed === '' || lower === 'null' || lower === 'nan') {
        parsedRow[col] = null;
        continue;
      }
      const num = Number(trimmed);
      if (Number.isFinite(num)) {
        parsedRow[col] = num;
        colHasNumber.set(col, true);
      } else {
        parsedRow[col] = trimmed;
        colHasString.set(col, true);
      }
    }
    rows.push(parsedRow);
  }

  const numericColumns = columns.filter(
    (col) => colHasNumber.get(col) === true && colHasString.get(col) !== true
  );

  return {
    dataset: {
      id: `custom_csv:${fileName}`,
      fileName,
      columns,
      rows,
      numericColumns,
      rowCount: rows.length,
      sha256,
      loadMs: Math.round((performance.now() - fileStart) * 100) / 100,
      loadedAt: new Date().toISOString(),
    },
  };
}

function buildCustomJson(
  rawObj: unknown,
  fileName: string,
  sha256: string,
  fileStart: number
): { dataset?: CustomJsonDataset; error?: SchemaValidationError } {
  if (!isPlainRecord(rawObj) && !Array.isArray(rawObj)) {
    return {
      error: jsonError(fileName, null, `Expected a JSON object or array in "${fileName}".`),
    };
  }
  const entryCount = Array.isArray(rawObj) ? rawObj.length : Object.keys(rawObj).length;
  return {
    dataset: {
      id: `custom_json:${fileName}`,
      fileName,
      data: rawObj,
      entryCount,
      sha256,
      loadMs: Math.round((performance.now() - fileStart) * 100) / 100,
      loadedAt: new Date().toISOString(),
    },
  };
}

function detectSlotJsonKey(targetSlot: DatasetKey, lowerName: string, obj: unknown): DatasetKey {
  if (targetSlot === 'corridor_stats') {
    if (Array.isArray(obj)) return 'corridor_stats';
    if (isPlainRecord(obj)) {
      if ('n_clients' in obj && 'clients' in obj) return 'partition_pa';
      if (
        'P-A' in obj ||
        Object.values(obj).some((v) => isPlainRecord(v) && typeof v.clients === 'number' && typeof v.gini === 'number')
      ) {
        return 'partitions_compare';
      }
    }
    if (lowerName.includes('partition_pa')) return 'partition_pa';
    if (lowerName.includes('partitions_compare')) return 'partitions_compare';
    return 'corridor_stats';
  }

  if (targetSlot === 'g2_gate') {
    if (isPlainRecord(obj)) {
      if ('wilcoxon_p_raw' in obj && 'configs' in obj) return 'gate_E_proof';
      if ('per_client' in obj && 'n_client_local_better' in obj) return 'local_gain';
      if ('options' in obj && 'bulyan_bound_integer' in obj) return 'three_options';
      if ('aggregators' in obj && 'mean_price' in obj) return 'exact_twin_price';
    }
    if (lowerName.includes('local_gain')) return 'local_gain';
    if (lowerName.includes('three_options')) return 'three_options';
    if (lowerName.includes('exact_twin_price')) return 'exact_twin_price';
    return 'gate_E_proof';
  }

  return targetSlot;
}

function findCrossSlotShaDuplicate(
  store: BenchDataStore,
  targetKey: DatasetKey,
  sha256: string
): DatasetKey | null {
  for (const [k, entry] of Object.entries(store.manifest) as Array<[DatasetKey, FileManifestEntry | undefined]>) {
    if (k !== targetKey && entry && entry.sha256 === sha256) {
      return k;
    }
  }
  return null;
}

function buildShaDuplicateError(baseName: string, dupKey: DatasetKey): SchemaValidationError {
  return jsonError(
    baseName,
    null,
    `This exact file is already loaded in "${getSlotTitleByKey(dupKey)}" (matching SHA-256).`
  );
}

function checkTier1CleanGridFingerprint(
  targetKey: DatasetKey,
  rows: Tier1Row[],
  fileName: string
): SchemaValidationError | undefined {
  if (targetKey === 'clean_grid') {
    if (rows.some((r) => r.attack.toLowerCase() !== 'none')) {
      const suggestedSlot: DatasetKey = 'tier1';
      return {
        fileName,
        rowNumber: null,
        columnName: 'attack',
        message: 'This file contains attack runs, not clean noise-only runs. It looks like Main Experiment Runs.',
        suggestedSlot,
        suggestedSlotTitle: getSlotTitleByKey(suggestedSlot),
      };
    }
  }
  if (targetKey === 'tier1') {
    if (rows.length > 0 && rows.every((r) => r.attack.toLowerCase() === 'none')) {
      const suggestedSlot: DatasetKey = 'clean_grid';
      return {
        fileName,
        rowNumber: null,
        columnName: 'attack',
        message: 'Every row in this file has attack = none. It looks like Natural Noise Grid.',
        suggestedSlot,
        suggestedSlotTitle: getSlotTitleByKey(suggestedSlot),
      };
    }
  }
  return undefined;
}

function detectValidCsvRedirectKey(
  targetSlot: DatasetKey,
  rows: Record<string, string>[],
  fields: string[],
  fileName: string,
  lowerName: string
): DatasetKey | null {
  const candidates: DatasetKey[] = [];
  if (fields.includes('clean_baseline') && fields.includes('pct_of_clean')) {
    candidates.push('breaking_point');
  }
  if (fields.includes('arm') && fields.includes('attack_reached')) {
    candidates.push('exact_twin');
  }
  if (fields.includes('invalid_reason') && fields.includes('f_used')) {
    candidates.push('f_manifest');
  }
  if (fields.includes('condition') && fields.includes('converged_round')) {
    candidates.push('g2_gate');
  }
  if (fields.includes('run_id') && fields.includes('r_conv')) {
    const rid = (rows[0]?.run_id ?? '').trim();
    if (rid.startsWith('cg_') || lowerName.includes('clean_grid')) {
      candidates.push('clean_grid', 'tier1', 'ablation');
    } else if (rid.startsWith('ab_') || lowerName.includes('ablation')) {
      candidates.push('ablation', 'tier1', 'clean_grid');
    } else {
      candidates.push('tier1', 'clean_grid', 'ablation');
    }
  }

  const nameOrFallback = detectCsvKey(lowerName, fields, rows[0]);
  if (nameOrFallback && !candidates.includes(nameOrFallback)) {
    candidates.push(nameOrFallback);
  }

  for (const candidateKey of candidates) {
    if (candidateKey === targetSlot) continue;
    const res = parseCsvByKey(candidateKey, rows, fields, fileName);
    if (res.error) continue;
    if (candidateKey === 'tier1' || candidateKey === 'clean_grid') {
      if (checkTier1CleanGridFingerprint(candidateKey, res.data as Tier1Row[], fileName)) {
        continue;
      }
    }
    return candidateKey;
  }
  return null;
}

function detectValidJsonRedirectKey(
  targetSlot: DatasetKey,
  resolvedKey: DatasetKey,
  parsedJson: unknown,
  fileName: string,
  lowerName: string
): DatasetKey | null {
  const candidates: DatasetKey[] = [];
  if (isPlainRecord(parsedJson)) {
    if (parsedJson.type === 'FeatureCollection' && Array.isArray(parsedJson.features)) {
      candidates.push('sensors_geojson');
    }
    if ('wilcoxon_p_raw' in parsedJson && 'configs' in parsedJson) {
      candidates.push('gate_E_proof');
    }
    if ('n_client_local_better' in parsedJson && 'per_client' in parsedJson) {
      candidates.push('local_gain');
    }
    if ('bulyan_bound_integer' in parsedJson && 'options' in parsedJson) {
      candidates.push('three_options');
    }
    if ('aggregators' in parsedJson && 'mean_price' in parsedJson) {
      candidates.push('exact_twin_price');
    }
    if ('n_clients' in parsedJson && 'clients' in parsedJson) {
      candidates.push('partition_pa');
    }
    const entries = Object.values(parsedJson);
    if (
      entries.length > 0 &&
      entries.every((v) => isPlainRecord(v) && typeof v.clients === 'number' && typeof v.gini === 'number')
    ) {
      candidates.push('partitions_compare');
    }
  } else if (Array.isArray(parsedJson) && parsedJson.length > 0 && isPlainRecord(parsedJson[0]) && 'Fwy' in parsedJson[0]) {
    candidates.push('corridor_stats');
  }

  const nameOrFallback = detectJsonKey(lowerName, parsedJson);
  if (nameOrFallback && !candidates.includes(nameOrFallback)) {
    candidates.push(nameOrFallback);
  }

  for (const candidateKey of candidates) {
    if (candidateKey === targetSlot || candidateKey === resolvedKey) continue;
    const res = validateJsonByKey(candidateKey, parsedJson, fileName);
    if (!res.error) return candidateKey;
  }
  return null;
}

export async function ingestFileBatch(
  inputs: IngestInput[],
  existingStore: BenchDataStore = createEmptyStore(),
  options?: { targetSlot?: UploadTargetSlot }
): Promise<IngestResult> {
  const tStart = performance.now();
  const nextStore: BenchDataStore = {
    ...existingStore,
    manifest: { ...existingStore.manifest },
    customCsvs: [...existingStore.customCsvs],
    customJsons: [...existingStore.customJsons],
  };
  const errors: SchemaValidationError[] = [];
  const loadedKeys: DatasetKey[] = [];
  const replacedKeys: DatasetKey[] = [];
  const loadedCustomIds: string[] = [];
  const replacedCustomIds: string[] = [];
  const ignoredAuxiliaryFiles: string[] = [];
  let skippedNonDataCount = 0;

  const commitDataset = <K extends DatasetKey>(
    key: K,
    data: BenchDataStore[K],
    baseName: string,
    rowCount: number,
    sha256: string,
    fileStart: number
  ) => {
    if (nextStore[key] !== null) replacedKeys.push(key);
    nextStore[key] = data;
    nextStore.manifest[key] = {
      key,
      fileName: baseName,
      rowCount,
      sha256,
      loadMs: Math.round((performance.now() - fileStart) * 100) / 100,
      loadedAt: new Date().toISOString(),
    };
    loadedKeys.push(key);
  };

  const commitCustomCsv = (dataset: CustomCsvDataset) => {
    const idx = nextStore.customCsvs.findIndex((c) => c.fileName === dataset.fileName);
    if (idx >= 0) {
      nextStore.customCsvs[idx] = dataset;
      replacedCustomIds.push(dataset.id);
    } else {
      nextStore.customCsvs.push(dataset);
    }
    loadedCustomIds.push(dataset.id);
  };

  const commitCustomJson = (dataset: CustomJsonDataset) => {
    const idx = nextStore.customJsons.findIndex((c) => c.fileName === dataset.fileName);
    if (idx >= 0) {
      nextStore.customJsons[idx] = dataset;
      replacedCustomIds.push(dataset.id);
    } else {
      nextStore.customJsons.push(dataset);
    }
    loadedCustomIds.push(dataset.id);
  };

  const targetSlot = options?.targetSlot;

  for (const input of inputs) {
    const fileStart = performance.now();
    const baseName = getBaseName(input.name);
    const ext = getExtension(baseName);

    if (!DATA_EXTENSIONS.has(ext)) {
      skippedNonDataCount += 1;
      continue;
    }

    if (input.sizeBytes === 0) {
      errors.push(jsonError(baseName, null, `File "${baseName}" is empty (0 bytes).`));
      continue;
    }

    if (input.sizeBytes > MAX_UPLOAD_BYTES) {
      errors.push(jsonError(baseName, null, `File "${baseName}" exceeds the 25 MB limit.`));
      continue;
    }

    const text = stripBom(toText(input.content));
    const sha256 = await computeSha256Hex(input.content);
    const lower = baseName.toLowerCase();

    if (ext === '.csv') {
      const parsedCsv = Papa.parse<Record<string, string>>(text, {
        header: true,
        skipEmptyLines: 'greedy',
        transformHeader: (h) => h.trim(),
      });
      const fields = parsedCsv.meta.fields ?? [];

      if (targetSlot === 'custom') {
        const customRes = parseCustomCsv(parsedCsv.data, fields, baseName, sha256, fileStart);
        if (customRes.error) {
          errors.push(customRes.error);
          continue;
        }
        commitCustomCsv(customRes.dataset!);
        continue;
      }

      if (targetSlot) {
        const dupKey = findCrossSlotShaDuplicate(nextStore, targetSlot, sha256);
        if (dupKey) {
          errors.push(buildShaDuplicateError(baseName, dupKey));
          continue;
        }
        const res = parseCsvByKey(targetSlot, parsedCsv.data, fields, baseName);
        if (res.error) {
          const detectedKey = detectValidCsvRedirectKey(targetSlot, parsedCsv.data, fields, baseName, lower);
          if (detectedKey) {
            res.error.suggestedSlot = detectedKey;
            res.error.suggestedSlotTitle = getSlotTitleByKey(detectedKey);
          }
          errors.push(res.error);
          continue;
        }
        const fpErr = checkTier1CleanGridFingerprint(targetSlot, res.data as Tier1Row[], baseName);
        if (fpErr) {
          errors.push(fpErr);
          continue;
        }
        commitDataset(targetSlot, res.data as BenchDataStore[typeof targetSlot], baseName, res.rowCount, sha256, fileStart);
        continue;
      }

      const csvKey = detectCsvKey(lower, fields, parsedCsv.data[0]);
      if (!csvKey) {
        const customRes = parseCustomCsv(parsedCsv.data, fields, baseName, sha256, fileStart);
        if (customRes.error) {
          errors.push(customRes.error);
          continue;
        }
        commitCustomCsv(customRes.dataset!);
        continue;
      }

      const dupKey = findCrossSlotShaDuplicate(nextStore, csvKey, sha256);
      if (dupKey) {
        errors.push(buildShaDuplicateError(baseName, dupKey));
        continue;
      }

      const res = parseCsvByKey(csvKey, parsedCsv.data, fields, baseName);
      if (res.error) {
        errors.push(res.error);
        continue;
      }
      commitDataset(csvKey, res.data as BenchDataStore[typeof csvKey], baseName, res.rowCount, sha256, fileStart);
    } else {
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(text);
      } catch {
        errors.push(jsonError(baseName, null, `Invalid JSON syntax in "${baseName}".`));
        continue;
      }

      if (targetSlot === 'custom') {
        const customRes = buildCustomJson(parsedJson, baseName, sha256, fileStart);
        if (customRes.error) {
          errors.push(customRes.error);
          continue;
        }
        commitCustomJson(customRes.dataset!);
        continue;
      }

      if (targetSlot) {
        const resolvedKey = detectSlotJsonKey(targetSlot, lower, parsedJson);
        const dupKey = findCrossSlotShaDuplicate(nextStore, resolvedKey, sha256);
        if (dupKey) {
          errors.push(buildShaDuplicateError(baseName, dupKey));
          continue;
        }
        const res = validateJsonByKey(resolvedKey, parsedJson, baseName);
        if (res.error) {
          const detectedKey = detectValidJsonRedirectKey(targetSlot, resolvedKey, parsedJson, baseName, lower);
          if (detectedKey) {
            res.error.suggestedSlot = detectedKey;
            res.error.suggestedSlotTitle = getSlotTitleByKey(detectedKey);
          }
          errors.push(res.error);
          continue;
        }
        commitDataset(resolvedKey, res.data as BenchDataStore[typeof resolvedKey], baseName, res.rowCount, sha256, fileStart);
        continue;
      }

      const jsonKey = detectJsonKey(lower, parsedJson);
      if (!jsonKey) {
        ignoredAuxiliaryFiles.push(baseName);
        continue;
      }

      const dupKey = findCrossSlotShaDuplicate(nextStore, jsonKey, sha256);
      if (dupKey) {
        errors.push(buildShaDuplicateError(baseName, dupKey));
        continue;
      }

      const res = validateJsonByKey(jsonKey, parsedJson, baseName);
      if (res.error) {
        errors.push(res.error);
        continue;
      }
      commitDataset(jsonKey, res.data as BenchDataStore[typeof jsonKey], baseName, res.rowCount, sha256, fileStart);
    }
  }

  return {
    store: nextStore,
    errors,
    skippedNonDataCount,
    ignoredAuxiliaryFiles,
    loadedKeys,
    replacedKeys,
    loadedCustomIds,
    replacedCustomIds,
    totalMs: Math.round((performance.now() - tStart) * 100) / 100,
  };
}
