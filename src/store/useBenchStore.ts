import { create } from 'zustand';
import { CORE_REQUIRED_KEYS, getSlotTitleByKey } from '@/core/constants';
import {
  computeViewReadiness,
  createEmptyStore,
  ingestFileBatch,
  readBrowserFiles,
} from '@/core/datasource';
import {
  applyFaultScenario,
  getFaultMissingRequirement,
  PROSE_F58_PRESET,
} from '@/core/faults';
import { auditProseNumbers, evaluateAuditGates } from '@/core/rules';
import type {
  BenchDataStore,
  CartoBasemapStyle,
  DatasetKey,
  FaultId,
  GateFinding,
  MapMode,
  PendingSlotMistake,
  ProseAuditResult,
  SchemaValidationError,
  ThemeMode,
  UploadTargetSlot,
  ViewId,
  ViewReadiness,
} from '@/core/types';

export type { MapMode, ThemeMode };
export type RightDrawerTab = 'data' | 'export' | 'settings';

export interface BenchAppState {
  // Immutable clean data slice
  cleanStore: BenchDataStore;
  workingStore: BenchDataStore;
  readiness: ViewReadiness[];
  schemaErrors: SchemaValidationError[];
  injectedSchemaErrors: SchemaValidationError[];
  activeFault: FaultId | null;
  gateFindings: GateFinding[];
  proseInput: string;
  proseAudit: ProseAuditResult;
  skippedNonDataCount: number;
  ignoredAuxiliaryFiles: string[];
  lastLoadTotalMs: number | null;
  lastReplacedKeys: DatasetKey[];
  isIngesting: boolean;
  uploadResetKey: number;
  hasEnteredWorkbench: boolean;
  isCoreReady: boolean;
  pendingSlotMistake: PendingSlotMistake | null;

  // UI slice
  activeView: ViewId;
  drawerOpen: boolean;
  drawerTab: RightDrawerTab;
  drawerWidthPx: number;
  theme: ThemeMode;
  mapMode: MapMode;
  cartoStyle: CartoBasemapStyle;
  pitch25D: boolean;
  selectedSensorId: string | null;
  selectedClient: string | null;
  selectedCorridor: string | null;
  showFlowPillars: boolean;
  mapAutoOfflineReason: string | null;

  // Actions
  ingestFiles: (files: File[]) => Promise<void>;
  ingestFilesIntoSlot: (files: File[], targetSlot: UploadTargetSlot) => Promise<void>;
  enterWorkbench: () => void;
  acceptSuggestedSlot: () => Promise<void>;
  dismissSlotMistake: () => void;
  removeDataset: (key: DatasetKey) => void;
  removeCustomDataset: (kind: 'csv' | 'json', id: string) => void;
  clearAllData: () => void;
  dismissSchemaErrors: () => void;
  injectFault: (faultId: FaultId) => void;
  resetToCleanState: () => void;
  auditProse: (prose: string) => void;
  setActiveView: (view: ViewId) => void;
  setDrawerOpen: (open: boolean) => void;
  openDataDrawer: () => void;
  setDrawerTab: (tab: RightDrawerTab) => void;
  setDrawerWidthPx: (width: number) => void;
  setTheme: (theme: ThemeMode) => void;
  setMapMode: (mode: MapMode) => void;
  setCartoStyle: (style: CartoBasemapStyle) => void;
  setPitch25D: (pitch25D: boolean) => void;
  selectSensor: (sensorId: string | null, client?: string | null, corridor?: string | null) => void;
  selectClient: (client: string | null) => void;
  setShowFlowPillars: (show: boolean) => void;
  triggerAutoOfflineFallback: (reason: string) => void;
  dismissAutoOfflineReason: () => void;
}

function buildAuditDerived(
  cleanStore: BenchDataStore,
  activeFault: FaultId | null,
  uploadSchemaErrors: SchemaValidationError[],
  proseInput: string
) {
  let workingStore = cleanStore;
  let injectedSchemaErrors: SchemaValidationError[] = [];

  if (activeFault !== null) {
    const applied = applyFaultScenario(cleanStore, activeFault);
    workingStore = applied.workingStore;
    injectedSchemaErrors = applied.injectedSchemaErrors;
  }

  const combinedErrors = [...uploadSchemaErrors, ...injectedSchemaErrors];
  const proseAudit = auditProseNumbers(proseInput, workingStore);
  const gateFindings = evaluateAuditGates(workingStore, {
    schemaErrors: combinedErrors,
    prose: proseInput,
  }).map((g) => (g.id === 'R7' ? proseAudit.finding : g));

  return {
    workingStore,
    injectedSchemaErrors,
    proseInput,
    proseAudit,
    gateFindings,
  };
}

function computeIsCoreReady(store: BenchDataStore): boolean {
  return CORE_REQUIRED_KEYS.every((k) => store[k] !== null);
}

const initialClean = createEmptyStore();
const initialDerived = buildAuditDerived(initialClean, null, [], '');

export const useBenchStore = create<BenchAppState>()((set, get) => {
  const runIngestion = async (files: File[], targetSlot?: UploadTargetSlot) => {
    if (files.length === 0 || get().isIngesting) return;
    set({ isIngesting: true });
    try {
      const inputs = await readBrowserFiles(files);
      const result = await ingestFileBatch(
        inputs,
        get().cleanStore,
        targetSlot ? { targetSlot } : undefined
      );
      const { activeFault, proseInput } = get();
      const derived = buildAuditDerived(result.store, activeFault, result.errors, proseInput);
      const firstSuggested =
        targetSlot && files.length === 1
          ? result.errors.find((e) => e.suggestedSlot !== undefined)
          : undefined;
      const pendingSlotMistake: PendingSlotMistake | null =
        firstSuggested && firstSuggested.suggestedSlot && targetSlot
          ? {
              file: files[0],
              fromSlot: targetSlot,
              suggestedSlot: firstSuggested.suggestedSlot,
              suggestedSlotTitle:
                firstSuggested.suggestedSlotTitle ?? getSlotTitleByKey(firstSuggested.suggestedSlot),
              message: firstSuggested.message,
            }
          : null;
      const isCoreReady = computeIsCoreReady(result.store);
      set({
        cleanStore: result.store,
        ...derived,
        readiness: computeViewReadiness(result.store),
        isCoreReady,
        pendingSlotMistake,
        schemaErrors: result.errors,
        skippedNonDataCount: result.skippedNonDataCount,
        ignoredAuxiliaryFiles: result.ignoredAuxiliaryFiles,
        lastLoadTotalMs: result.totalMs,
        lastReplacedKeys: result.replacedKeys,
        isIngesting: false,
        uploadResetKey: get().uploadResetKey + 1,
      });
    } catch (err) {
      const errors: SchemaValidationError[] = [
        {
          fileName: 'ingestion',
          rowNumber: null,
          columnName: null,
          message: err instanceof Error ? err.message : 'Unexpected ingestion error.',
        },
      ];
      const { cleanStore, activeFault, proseInput } = get();
      set({
        isIngesting: false,
        uploadResetKey: get().uploadResetKey + 1,
        isCoreReady: computeIsCoreReady(cleanStore),
        pendingSlotMistake: null,
        schemaErrors: errors,
        ...buildAuditDerived(cleanStore, activeFault, errors, proseInput),
      });
    }
  };

  return {
  cleanStore: initialClean,
  workingStore: initialDerived.workingStore,
  readiness: computeViewReadiness(initialClean),
  schemaErrors: [],
  injectedSchemaErrors: initialDerived.injectedSchemaErrors,
  activeFault: null,
  gateFindings: initialDerived.gateFindings,
  proseInput: initialDerived.proseInput,
  proseAudit: initialDerived.proseAudit,
  skippedNonDataCount: 0,
  ignoredAuxiliaryFiles: [],
  lastLoadTotalMs: null,
  lastReplacedKeys: [],
  isIngesting: false,
  uploadResetKey: 0,
  hasEnteredWorkbench: false,
  isCoreReady: false,
  pendingSlotMistake: null,

  activeView: 'map-replay',
  drawerOpen: false,
  drawerTab: 'data',
  drawerWidthPx: 440,
  theme: 'dark',
  mapMode: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online',
  cartoStyle: 'auto',
  pitch25D: true,
  selectedSensorId: null,
  selectedClient: null,
  selectedCorridor: null,
  showFlowPillars: true,
  mapAutoOfflineReason: null,

  ingestFiles: async (files: File[]) => {
    await runIngestion(files);
  },

  ingestFilesIntoSlot: async (files: File[], targetSlot: UploadTargetSlot) => {
    await runIngestion(files, targetSlot);
  },

  enterWorkbench: () => {
    if (!get().isCoreReady) return;
    set({ hasEnteredWorkbench: true, activeView: 'map-replay', drawerOpen: false });
  },

  acceptSuggestedSlot: async () => {
    const mistake = get().pendingSlotMistake;
    if (!mistake) return;
    set({ pendingSlotMistake: null });
    await get().ingestFilesIntoSlot([mistake.file], mistake.suggestedSlot);
  },

  dismissSlotMistake: () => {
    set({ pendingSlotMistake: null });
  },

  removeDataset: (key: DatasetKey) => {
    const prev = get().cleanStore;
    const nextManifest = { ...prev.manifest };
    delete nextManifest[key];
    const nextStore: BenchDataStore = {
      ...prev,
      [key]: null,
      manifest: nextManifest,
    };
    const { activeFault, schemaErrors, proseInput } = get();
    const stillValidFault =
      activeFault && getFaultMissingRequirement(nextStore, activeFault) === null ? activeFault : null;
    const isCoreReady = computeIsCoreReady(nextStore);
    set({
      cleanStore: nextStore,
      activeFault: stillValidFault,
      readiness: computeViewReadiness(nextStore),
      isCoreReady,
      ...(isCoreReady ? {} : { hasEnteredWorkbench: false, drawerOpen: false }),
      ...(key === 'sensors_geojson'
        ? { selectedSensorId: null, selectedClient: null, selectedCorridor: null }
        : {}),
      lastReplacedKeys: get().lastReplacedKeys.filter((k) => k !== key),
      ...buildAuditDerived(nextStore, stillValidFault, schemaErrors, proseInput),
    });
  },

  removeCustomDataset: (kind: 'csv' | 'json', id: string) => {
    const prev = get().cleanStore;
    const nextStore: BenchDataStore = {
      ...prev,
      customCsvs:
        kind === 'csv' ? prev.customCsvs.filter((c) => c.id !== id) : prev.customCsvs,
      customJsons:
        kind === 'json' ? prev.customJsons.filter((c) => c.id !== id) : prev.customJsons,
    };
    const { activeFault, schemaErrors, proseInput } = get();
    const stillValidFault =
      activeFault && getFaultMissingRequirement(nextStore, activeFault) === null ? activeFault : null;
    set({
      cleanStore: nextStore,
      activeFault: stillValidFault,
      readiness: computeViewReadiness(nextStore),
      ...buildAuditDerived(nextStore, stillValidFault, schemaErrors, proseInput),
    });
  },

  clearAllData: () => {
    const empty = createEmptyStore();
    const derived = buildAuditDerived(empty, null, [], '');
    set({
      cleanStore: empty,
      ...derived,
      activeFault: null,
      readiness: computeViewReadiness(empty),
      isCoreReady: false,
      hasEnteredWorkbench: false,
      pendingSlotMistake: null,
      schemaErrors: [],
      skippedNonDataCount: 0,
      ignoredAuxiliaryFiles: [],
      lastLoadTotalMs: null,
      lastReplacedKeys: [],
      uploadResetKey: get().uploadResetKey + 1,
      drawerOpen: false,
      drawerTab: 'data',
      selectedSensorId: null,
      selectedClient: null,
      selectedCorridor: null,
      mapAutoOfflineReason: null,
    });
  },

  dismissSchemaErrors: () => {
    const { cleanStore, activeFault, proseInput } = get();
    set({
      schemaErrors: [],
      ...buildAuditDerived(cleanStore, activeFault, [], proseInput),
    });
  },

  injectFault: (faultId: FaultId) => {
    const { cleanStore, schemaErrors, proseInput, activeFault } = get();
    if (getFaultMissingRequirement(cleanStore, faultId) !== null) return;

    const nextFault = activeFault === faultId ? null : faultId;
    const nextProse =
      nextFault === 'F5.8'
        ? PROSE_F58_PRESET
        : nextFault === null && activeFault === 'F5.8' && proseInput === PROSE_F58_PRESET
          ? ''
          : proseInput;

    set({
      activeFault: nextFault,
      ...buildAuditDerived(cleanStore, nextFault, schemaErrors, nextProse),
    });
  },

  resetToCleanState: () => {
    const { cleanStore, schemaErrors, activeFault, proseInput } = get();
    const nextProse = activeFault === 'F5.8' && proseInput === PROSE_F58_PRESET ? '' : proseInput;
    set({
      activeFault: null,
      ...buildAuditDerived(cleanStore, null, schemaErrors, nextProse),
    });
  },

  auditProse: (prose: string) => {
    const { workingStore, activeFault, gateFindings } = get();
    const nextFault = activeFault === 'F5.8' && prose.trim() === '' ? null : activeFault;
    const proseAudit = auditProseNumbers(prose, workingStore);
    const nextGates = gateFindings.map((g) => (g.id === 'R7' ? proseAudit.finding : g));
    set({
      activeFault: nextFault,
      proseInput: prose,
      proseAudit,
      gateFindings: nextGates,
    });
  },

  setActiveView: (activeView) => set({ activeView }),
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  openDataDrawer: () => set({ drawerOpen: true, drawerTab: 'data' }),
  setDrawerTab: (drawerTab) => set({ drawerTab }),
  setDrawerWidthPx: (drawerWidthPx) => {
    if (!Number.isFinite(drawerWidthPx)) return;
    set({ drawerWidthPx: Math.max(420, Math.round(drawerWidthPx)) });
  },
  setTheme: (theme) => set({ theme }),
  setMapMode: (mapMode) => set({ mapMode, mapAutoOfflineReason: null }),
  setCartoStyle: (cartoStyle) => set({ cartoStyle }),
  setPitch25D: (pitch25D) => set({ pitch25D }),
  selectSensor: (selectedSensorId, client, corridor) =>
    set((state) => ({
      selectedSensorId,
      selectedClient:
        selectedSensorId === null
          ? state.selectedClient
          : client !== undefined
            ? client
            : state.selectedClient,
      selectedCorridor:
        selectedSensorId === null
          ? state.selectedCorridor
          : corridor !== undefined
            ? corridor
            : state.selectedCorridor,
    })),
  selectClient: (selectedClient) =>
    set((state) => ({
      selectedClient,
      selectedCorridor: selectedClient ?? null,
      selectedSensorId:
        selectedClient !== null && state.selectedClient !== selectedClient
          ? null
          : state.selectedSensorId,
    })),
  setShowFlowPillars: (showFlowPillars) => set({ showFlowPillars }),
  triggerAutoOfflineFallback: (reason) =>
    set({ mapMode: 'offline', mapAutoOfflineReason: reason }),
  dismissAutoOfflineReason: () => set({ mapAutoOfflineReason: null }),
  };
});
