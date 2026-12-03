import { beforeEach, describe, expect, it } from 'vitest';
import { GLOSSARY_HINTS } from '@/core/constants';
import type { SensorsGeoJSON } from '@/core/types';
import { useBenchStore } from '@/store/useBenchStore';

function buildMinimalGeoJson(): SensorsGeoJSON {
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [-117.16, 32.85] },
        properties: {
          id: '1108285',
          fwy: 'SR94-W',
          client: 'SR94-W',
          lanes: 4,
          id2: 7452,
          mean_daytime_2019: 308.76,
        },
      },
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [-117.22, 32.92] },
        properties: {
          id: '1114001',
          fwy: 'I5-N',
          client: 'I5-N',
          lanes: 5,
          id2: 7501,
          mean_daytime_2019: 421.1,
        },
      },
    ],
  };
}

describe('Spatial Map Store & Glossary Seam (TDD Seam 2)', () => {
  beforeEach(() => {
    useBenchStore.getState().clearAllData();
  });

  it('exposes Glossary entries for Sensor, Corridor, Client, and Partition', () => {
    expect(GLOSSARY_HINTS.Sensor?.title).toBeTruthy();
    expect(GLOSSARY_HINTS.Corridor?.title).toBeTruthy();
    expect(GLOSSARY_HINTS.Client?.title).toBeTruthy();
    expect(GLOSSARY_HINTS.Partition?.title).toBeTruthy();
  });

  it('lands directly on map-replay when enterWorkbench() is called after Core 4 is ready', () => {
    const store = useBenchStore.getState();
    // Simulate Core 4 ready state cleanly
    useBenchStore.setState({ isCoreReady: true });
    store.enterWorkbench();

    const next = useBenchStore.getState();
    expect(next.hasEnteredWorkbench).toBe(true);
    expect(next.activeView).toBe('map-replay');
    expect(next.drawerOpen).toBe(false);
  });

  it('tracks spatial selection, flow pillars toggle, auto-offline fallback, and resets on sensor removal', () => {
    const geojson = buildMinimalGeoJson();
    useBenchStore.setState({
      cleanStore: {
        ...useBenchStore.getState().cleanStore,
        sensors_geojson: geojson,
      },
    });

    const store = useBenchStore.getState();
    store.selectSensor('1114001', 'I5-N', 'I5-N');
    expect(useBenchStore.getState().selectedSensorId).toBe('1114001');
    expect(useBenchStore.getState().selectedClient).toBe('I5-N');
    expect(useBenchStore.getState().selectedCorridor).toBe('I5-N');

    store.setShowFlowPillars(false);
    expect(useBenchStore.getState().showFlowPillars).toBe(false);

    store.triggerAutoOfflineFallback('Network unreachable — switched to Offline Vector mode');
    expect(useBenchStore.getState().mapMode).toBe('offline');
    expect(useBenchStore.getState().mapAutoOfflineReason).toContain('Offline Vector');

    store.setMapMode('online');
    expect(useBenchStore.getState().mapMode).toBe('online');
    expect(useBenchStore.getState().mapAutoOfflineReason).toBeNull();

    store.removeDataset('sensors_geojson');
    expect(useBenchStore.getState().selectedSensorId).toBeNull();
    expect(useBenchStore.getState().selectedClient).toBeNull();
    expect(useBenchStore.getState().selectedCorridor).toBeNull();
  });
});
