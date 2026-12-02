import { create } from 'zustand';
import {
  computeViewReadiness,
  createEmptyStore,
  ingestFileBatch,
  readBrowserFiles,
} from '@/core/datasource';
import type {
  BenchDataStore,
  DatasetKey,
  SchemaValidationError,
  ViewId,
  ViewReadiness,
} from '@/core/types';

export type ThemeMode = 'dark' | 'light';
export type MapMode = 'online' | 'offline';
export type RightDrawerTab = 'data' | 'export' | 'settings';

export interface BenchAppState {
  // Immutable clean data slice
  cleanStore: BenchDataStore;
  readiness: ViewReadiness[];
  schemaErrors: SchemaValidationError[];
  skippedNonDataCount: number;
  ignoredAuxiliaryFiles: string[];
  lastLoadTotalMs: number | null;
  lastReplacedKeys: DatasetKey[];
  isIngesting: boolean;
  uploadResetKey: number;

  // UI slice
  activeView: ViewId;
  drawerOpen: boolean;
  drawerTab: RightDrawerTab;
  drawerWidthPx: number;
  theme: ThemeMode;
  mapMode: MapMode;
  pitch25D: boolean;

  // Actions
  ingestFiles: (files: File[]) => Promise<void>;
  removeDataset: (key: DatasetKey) => void;
  clearAllData: () => void;
  dismissSchemaErrors: () => void;
  setActiveView: (view: ViewId) => void;
  setDrawerOpen: (open: boolean) => void;
  openDataDrawer: () => void;
  setDrawerTab: (tab: RightDrawerTab) => void;
  setDrawerWidthPx: (width: number) => void;
  setTheme: (theme: ThemeMode) => void;
  setMapMode: (mode: MapMode) => void;
  setPitch25D: (pitch25D: boolean) => void;
}

const initialClean = createEmptyStore();

export const useBenchStore = create<BenchAppState>()((set, get) => ({
  cleanStore: initialClean,
  readiness: computeViewReadiness(initialClean),
  schemaErrors: [],
  skippedNonDataCount: 0,
  ignoredAuxiliaryFiles: [],
  lastLoadTotalMs: null,
  lastReplacedKeys: [],
  isIngesting: false,
  uploadResetKey: 0,

  activeView: 'map-replay',
  drawerOpen: false,
  drawerTab: 'data',
  drawerWidthPx: 540,
  theme: 'dark',
  mapMode: 'online',
  pitch25D: true,

  ingestFiles: async (files: File[]) => {
    if (files.length === 0 || get().isIngesting) return;
    set({ isIngesting: true });
    try {
      const inputs = await readBrowserFiles(files);
      const result = await ingestFileBatch(inputs, get().cleanStore);
      set({
        cleanStore: result.store,
        readiness: computeViewReadiness(result.store),
        schemaErrors: result.errors,
        skippedNonDataCount: result.skippedNonDataCount,
        ignoredAuxiliaryFiles: result.ignoredAuxiliaryFiles,
        lastLoadTotalMs: result.totalMs,
        lastReplacedKeys: result.replacedKeys,
        isIngesting: false,
        uploadResetKey: get().uploadResetKey + 1,
      });
    } catch (err) {
      set({
        isIngesting: false,
        uploadResetKey: get().uploadResetKey + 1,
        schemaErrors: [
          {
            fileName: 'ingestion',
            rowNumber: null,
            columnName: null,
            message: err instanceof Error ? err.message : 'Unexpected ingestion error.',
          },
        ],
      });
    }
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
    set({
      cleanStore: nextStore,
      readiness: computeViewReadiness(nextStore),
      lastReplacedKeys: get().lastReplacedKeys.filter((k) => k !== key),
    });
  },

  clearAllData: () => {
    const empty = createEmptyStore();
    set({
      cleanStore: empty,
      readiness: computeViewReadiness(empty),
      schemaErrors: [],
      skippedNonDataCount: 0,
      ignoredAuxiliaryFiles: [],
      lastLoadTotalMs: null,
      lastReplacedKeys: [],
      uploadResetKey: get().uploadResetKey + 1,
      drawerOpen: false,
      drawerTab: 'data',
    });
  },

  dismissSchemaErrors: () => set({ schemaErrors: [] }),
  setActiveView: (activeView) => set({ activeView }),
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  openDataDrawer: () => set({ drawerOpen: true, drawerTab: 'data' }),
  setDrawerTab: (drawerTab) => set({ drawerTab }),
  setDrawerWidthPx: (drawerWidthPx) => {
    if (!Number.isFinite(drawerWidthPx)) return;
    set({ drawerWidthPx: Math.max(420, Math.round(drawerWidthPx)) });
  },
  setTheme: (theme) => set({ theme }),
  setMapMode: (mapMode) => set({ mapMode }),
  setPitch25D: (pitch25D) => set({ pitch25D }),
}));
