import type {
  BenchDataStore,
  FaultId,
  FaultScenarioMeta,
  SchemaValidationError,
} from './types';

export const PROSE_F58_PRESET =
  'Across 1,400 runs, FedAvg clean baseline MAE is 14.659 while the revised defense table reports 14.607 across n = 22 clients.';

export const FAULT_SCENARIOS: FaultScenarioMeta[] = [
  {
    id: 'F5.1',
    title: 'Constant Cell MAE Across 10 Seeds',
    description: 'Freezes a 10-seed V3 Cell MAE to constant 16.500000.',
    targetGate: 'R1',
  },
  {
    id: 'F5.2',
    title: 'Duplicate Seed Rows (10x)',
    description: 'Clones one Run 10 times with identical composite seed key.',
    targetGate: 'R2',
  },
  {
    id: 'F5.3',
    title: 'Hardcoded f_used = 4',
    description: 'Overrides adaptive ceil(ratio * n_clients) with static f_used = 4.',
    targetGate: 'R3',
  },
  {
    id: 'F5.4',
    title: 'Missing attack_reached Column',
    description: 'Simulates dropping required attack_reached column from exact_twin.csv.',
    targetGate: 'SCHEMA',
  },
  {
    id: 'F5.5',
    title: 'Fixed Convergence Round (r_conv = 110)',
    description: 'Forces every row r_conv to 110 across loaded V3 tables.',
    targetGate: 'R1',
  },
  {
    id: 'F5.6',
    title: 'Train/Test MAE Leakage',
    description: 'Sets mae_train = mae across non-null exact_twin rows.',
    targetGate: 'R5',
  },
  {
    id: 'F5.7',
    title: 'Unflagged Bulyan Ceiling Violation',
    description: 'Marks out-of-bound bulyan (ratio = 0.30 > 4/22) with invalid = 0.',
    targetGate: 'R4',
  },
  {
    id: 'F5.8',
    title: 'Fabricated Prose Claim (14.607)',
    description: 'Injects untraceable 14.607 into report prose for R7 number auditing.',
    targetGate: 'R7',
  },
];

export interface FaultApplicationResult {
  workingStore: BenchDataStore;
  injectedSchemaErrors: SchemaValidationError[];
  suggestedProse?: string;
}

/** Returns missing dataset requirement label if a scenario cannot mutate unloaded files, otherwise null. */
export function getFaultMissingRequirement(
  store: BenchDataStore,
  faultId: FaultId
): string | null {
  switch (faultId) {
    case 'F5.1':
      return store.tier1 || store.breaking_point || store.ablation
        ? null
        : 'Needs tier1.csv or breaking_point.csv';
    case 'F5.2':
      return store.tier1 ||
        store.exact_twin ||
        store.breaking_point ||
        store.clean_grid ||
        store.f_manifest
        ? null
        : 'Needs any loaded CSV';
    case 'F5.3':
      return store.exact_twin || store.f_manifest
        ? null
        : 'Needs exact_twin.csv or f_manifest.csv';
    case 'F5.4':
    case 'F5.6':
      return store.exact_twin ? null : 'Needs exact_twin.csv';
    case 'F5.5':
      return store.tier1 || store.clean_grid || store.ablation
        ? null
        : 'Needs tier1.csv or clean_grid.csv';
    case 'F5.7':
      return store.breaking_point || store.f_manifest
        ? null
        : 'Needs breaking_point.csv or f_manifest.csv';
    case 'F5.8':
      return null;
  }
}

function shallowCloneStore(store: BenchDataStore): BenchDataStore {
  return {
    ...store,
    manifest: { ...store.manifest },
  };
}

function cloneFirstRunTenTimes<T extends object>(rows: T[]): T[] {
  const anchorRun = rows[0];
  return [...rows, ...Array.from({ length: 9 }, () => ({ ...anchorRun }))];
}

function freezeCellMae<
  T extends { aggregator: string; attack: string; ratio: number; mae: number | null },
>(rows: T[]): T[] {
  const anchor = rows[0];
  return rows.map((row) =>
    row.aggregator === anchor.aggregator &&
    row.attack === anchor.attack &&
    row.ratio === anchor.ratio
      ? { ...row, mae: 16.5 }
      : row
  );
}

/** Applies an in-memory fault mutation purely onto a cloned store, leaving cleanStore untouched. */
export function applyFaultScenario(
  cleanStore: BenchDataStore,
  faultId: FaultId
): FaultApplicationResult {
  const workingStore = shallowCloneStore(cleanStore);

  switch (faultId) {
    case 'F5.1': {
      if (cleanStore.tier1 && cleanStore.tier1.length >= 10) {
        workingStore.tier1 = freezeCellMae(cleanStore.tier1);
      } else if (cleanStore.breaking_point && cleanStore.breaking_point.length >= 10) {
        workingStore.breaking_point = freezeCellMae(cleanStore.breaking_point);
      } else if (cleanStore.ablation && cleanStore.ablation.length >= 10) {
        workingStore.ablation = freezeCellMae(cleanStore.ablation);
      }
      return { workingStore, injectedSchemaErrors: [] };
    }

    case 'F5.2': {
      if (cleanStore.tier1 && cleanStore.tier1.length > 0) {
        workingStore.tier1 = cloneFirstRunTenTimes(cleanStore.tier1);
      } else if (cleanStore.exact_twin && cleanStore.exact_twin.length > 0) {
        workingStore.exact_twin = cloneFirstRunTenTimes(cleanStore.exact_twin);
      } else if (cleanStore.breaking_point && cleanStore.breaking_point.length > 0) {
        workingStore.breaking_point = cloneFirstRunTenTimes(cleanStore.breaking_point);
      } else if (cleanStore.clean_grid && cleanStore.clean_grid.length > 0) {
        workingStore.clean_grid = cloneFirstRunTenTimes(cleanStore.clean_grid);
      } else if (cleanStore.f_manifest && cleanStore.f_manifest.length > 0) {
        workingStore.f_manifest = cloneFirstRunTenTimes(cleanStore.f_manifest);
      }
      return { workingStore, injectedSchemaErrors: [] };
    }

    case 'F5.3': {
      if (cleanStore.exact_twin && cleanStore.exact_twin.length > 0) {
        workingStore.exact_twin = cleanStore.exact_twin.map((row) => ({ ...row, f_used: 4 }));
      }
      if (cleanStore.f_manifest && cleanStore.f_manifest.length > 0) {
        workingStore.f_manifest = cleanStore.f_manifest.map((row) => ({ ...row, f_used: 4 }));
      }
      return { workingStore, injectedSchemaErrors: [] };
    }

    case 'F5.4': {
      if (!cleanStore.exact_twin) {
        return { workingStore, injectedSchemaErrors: [] };
      }
      workingStore.exact_twin = null;
      return {
        workingStore,
        injectedSchemaErrors: [
          {
            fileName: 'exact_twin.csv',
            rowNumber: 1,
            columnName: 'attack_reached',
            message: 'Required column "attack_reached" is missing from exact_twin.csv.',
          },
        ],
      };
    }

    case 'F5.5': {
      if (cleanStore.tier1) {
        workingStore.tier1 = cleanStore.tier1.map((row) => ({ ...row, r_conv: 110 }));
      }
      if (cleanStore.clean_grid) {
        workingStore.clean_grid = cleanStore.clean_grid.map((row) => ({ ...row, r_conv: 110 }));
      }
      if (cleanStore.ablation) {
        workingStore.ablation = cleanStore.ablation.map((row) => ({ ...row, r_conv: 110 }));
      }
      return { workingStore, injectedSchemaErrors: [] };
    }

    case 'F5.6': {
      if (cleanStore.exact_twin && cleanStore.exact_twin.length > 0) {
        workingStore.exact_twin = cleanStore.exact_twin.map((row) =>
          row.mae !== null ? { ...row, mae_train: row.mae } : row
        );
      }
      return { workingStore, injectedSchemaErrors: [] };
    }

    case 'F5.7': {
      if (cleanStore.f_manifest && cleanStore.f_manifest.length > 0) {
        workingStore.f_manifest = cleanStore.f_manifest.map((row) =>
          row.aggregator === 'bulyan' && row.ratio >= 0.3
            ? { ...row, invalid: 0, invalid_reason: '' }
            : row
        );
      }
      if (cleanStore.breaking_point && cleanStore.breaking_point.length > 0) {
        workingStore.breaking_point = cleanStore.breaking_point.map((row) =>
          row.aggregator === 'bulyan' && row.ratio >= 0.3 ? { ...row, invalid: 0 } : row
        );
      }
      return { workingStore, injectedSchemaErrors: [] };
    }

    case 'F5.8': {
      return {
        workingStore,
        injectedSchemaErrors: [],
        suggestedProse: PROSE_F58_PRESET,
      };
    }
  }
}
