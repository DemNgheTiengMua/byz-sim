// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MotionConfig } from 'motion/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { SAN_DIEGO_VIEW } from '@/core/mapData';
import type { LocalGainLog, PartitionsCompareMap, SensorsGeoJSON } from '@/core/types';
import { useBenchStore } from '@/store/useBenchStore';

const mapSpyState = vi.hoisted(() => ({
  constructorCalls: 0,
  removeCalls: 0,
  styleLoaded: true,
  setStyleCalls: [] as unknown[],
  easeToCalls: [] as unknown[],
  flyToCalls: [] as Array<{ center?: [number, number]; zoom?: number; duration?: number }>,
  fitBoundsCalls: [] as Array<{ bounds: [[number, number], [number, number]]; opts: unknown }>,
  addControlCalls: [] as Array<{ control: unknown; position?: unknown }>,
  setDataBySource: new Map<string, unknown[]>(),
  setFilterCalls: [] as Array<{ layerId: string; filter: unknown }>,
  clickHandlers: [] as Array<(evt: unknown) => void>,
  instances: [] as Array<{ remove: ReturnType<typeof vi.fn> }>,
}));

vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url', () => ({
  default: '/mock-maplibre-worker.mjs',
}));

vi.mock('maplibre-gl', () => {
  class MockGeoJSONSource {
    private id: string;
    constructor(id: string) {
      this.id = id;
    }
    setData = vi.fn((data: unknown) => {
      const list = mapSpyState.setDataBySource.get(this.id) ?? [];
      list.push(data);
      mapSpyState.setDataBySource.set(this.id, list);
    });
  }
  class MockMarker {
    setLngLat() {
      return this;
    }
    addTo() {
      return this;
    }
    remove = vi.fn();
  }
  class MockMap {
    private handlers = new Map<string, Array<(...args: unknown[]) => void>>();
    private sources = new Map<string, MockGeoJSONSource>();
    constructor() {
      mapSpyState.constructorCalls += 1;
      mapSpyState.instances.push({ remove: vi.fn() });
    }
    on(event: string, layerOrCb: string | ((...args: unknown[]) => void), cb?: (...args: unknown[]) => void) {
      const fn = typeof layerOrCb === 'function' ? layerOrCb : cb;
      if (fn) {
        const list = this.handlers.get(event) ?? [];
        list.push(fn);
        this.handlers.set(event, list);
        if (event === 'click' && typeof layerOrCb === 'function') {
          mapSpyState.clickHandlers.push(fn as (evt: unknown) => void);
        }
      }
      return this;
    }
    once(event: string, cb: (...args: unknown[]) => void) {
      if (event === 'load' || event === 'style.load') {
        cb();
      }
      return this;
    }
    off() {
      return this;
    }
    isStyleLoaded() {
      return mapSpyState.styleLoaded;
    }
    getCanvas() {
      return { style: { cursor: '' } };
    }
    getSource(id: string) {
      if (!this.sources.has(id)) {
        this.sources.set(id, new MockGeoJSONSource(id));
      }
      return this.sources.get(id);
    }
    queryRenderedFeatures = vi.fn(() => []);
    setFilter = vi.fn((layerId: string, filter: unknown) => {
      mapSpyState.setFilterCalls.push({ layerId, filter });
    });
    setPaintProperty = vi.fn();
    setLayoutProperty = vi.fn();
    setStyle = vi.fn((style: unknown) => {
      mapSpyState.setStyleCalls.push(style);
    });
    easeTo = vi.fn((opts: unknown) => {
      mapSpyState.easeToCalls.push(opts);
    });
    flyTo = vi.fn((opts: { center?: [number, number]; zoom?: number; duration?: number }) => {
      mapSpyState.flyToCalls.push(opts);
    });
    fitBounds = vi.fn((bounds: [[number, number], [number, number]], opts: unknown) => {
      mapSpyState.fitBoundsCalls.push({ bounds, opts });
    });
    getZoom = vi.fn(() => 10.2);
    resize = vi.fn();
    addControl = vi.fn((control: unknown, position?: unknown) => {
      mapSpyState.addControlCalls.push({ control, position });
    });
    remove = vi.fn(() => {
      mapSpyState.removeCalls += 1;
    });
  }
  class MockNavigationControl {}
  return {
    default: {
      Map: MockMap,
      Marker: MockMarker,
      NavigationControl: MockNavigationControl,
      setWorkerUrl: vi.fn(),
    },
    Map: MockMap,
    Marker: MockMarker,
    NavigationControl: MockNavigationControl,
    setWorkerUrl: vi.fn(),
  };
});

import App from '@/App';
import { MapReplayView } from '@/views/MapReplayView';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

if (typeof globalThis.IntersectionObserver === 'undefined') {
  class MockIntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as Record<string, unknown>).IntersectionObserver = MockIntersectionObserver;
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  class MockResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as Record<string, unknown>).ResizeObserver = MockResizeObserver;
}

const WORKSPACE_ROOT = path.resolve(__dirname, '../../..');
const GEO_PATH = path.join(WORKSPACE_ROOT, 'H_du_lieu', 'sensors_PA.geojson');
const PARTITIONS_PATH = path.join(WORKSPACE_ROOT, 'H_du_lieu', 'partitions_compare.json');

function loadGeoFixture(): SensorsGeoJSON {
  return JSON.parse(fs.readFileSync(GEO_PATH, 'utf-8')) as SensorsGeoJSON;
}

function loadPartitionsFixture(): PartitionsCompareMap {
  return JSON.parse(fs.readFileSync(PARTITIONS_PATH, 'utf-8')) as PartitionsCompareMap;
}

const SYNTHETIC_LOCAL_GAIN: LocalGainLog = {
  n_clients: 22,
  n_client_local_better: 22,
  mean_gain: 12.4,
  spearman_size_gain: { rho: -0.2, p: 0.3 },
  mean_gain_small_half: 13.1,
  mean_gain_large_half: 11.7,
  per_client: [
    { client: 'I5-N', n_rows: 100, mae_global: 31.2, mae_local: 18.4, gain: 12.8 },
  ],
};

function findButtonByText(root: ParentNode, text: string): HTMLButtonElement | undefined {
  return [...root.querySelectorAll('button')].find((btn) =>
    btn.textContent?.toLowerCase().includes(text.toLowerCase()),
  ) as HTMLButtonElement | undefined;
}

describe('Seam 3: MapReplayView, Legend, SensorInspector, Partitions & Persistent Canvas', () => {
  let container: HTMLDivElement;
  let mountedRoot: Root | null = null;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    useBenchStore.getState().clearAllData();
    mapSpyState.constructorCalls = 0;
    mapSpyState.removeCalls = 0;
    mapSpyState.setStyleCalls = [];
    mapSpyState.easeToCalls = [];
    mapSpyState.flyToCalls = [];
    mapSpyState.fitBoundsCalls = [];
    mapSpyState.addControlCalls = [];
    mapSpyState.instances = [];

    const geojson = loadGeoFixture();
    const partitions = loadPartitionsFixture();

    useBenchStore.setState({
      cleanStore: {
        ...useBenchStore.getState().cleanStore,
        sensors_geojson: geojson,
        partitions_compare: partitions,
        local_gain: SYNTHETIC_LOCAL_GAIN,
      },
      workingStore: {
        ...useBenchStore.getState().workingStore,
        sensors_geojson: geojson,
        partitions_compare: partitions,
        local_gain: SYNTHETIC_LOCAL_GAIN,
      },
      isCoreReady: true,
      hasEnteredWorkbench: true,
      activeView: 'map-replay',
    });
  });

  afterEach(async () => {
    if (mountedRoot) {
      await act(async () => {
        mountedRoot?.unmount();
      });
      mountedRoot = null;
    }
    container.remove();
  });

  it('renders 22 Clients, isolates I5-N (95 sensors + local_gain), inspects Sensor 1108285, opens 7-scheme Partitions popover, and surfaces auto-offline banner', async () => {
    mountedRoot = createRoot(container);
    await act(async () => {
      mountedRoot?.render(
        createElement(
          MotionConfig,
          { reducedMotion: 'user' },
          createElement(TooltipProvider, null, createElement(MapReplayView)),
        ),
      );
    });

    expect(mapSpyState.constructorCalls).toBe(1);
    expect(mapSpyState.addControlCalls).toHaveLength(0);
    expect(container.textContent).toContain('716');
    expect(container.textContent).toContain('22');
    expect(container.textContent).not.toContain('Online Carto');

    // Click I5-N in Legend -> shows 95 Sensors, local_gain 12.80, and fits bounds to I5-N sensors
    const geojson = useBenchStore.getState().workingStore.sensors_geojson!;
    const i5nCoords = geojson.features
      .filter((f) => String(f.properties.client ?? f.properties.fwy) === 'I5-N')
      .map((f) => f.geometry.coordinates);
    const expectedBounds: [[number, number], [number, number]] = [
      [Math.min(...i5nCoords.map((c) => c[0])), Math.min(...i5nCoords.map((c) => c[1]))],
      [Math.max(...i5nCoords.map((c) => c[0])), Math.max(...i5nCoords.map((c) => c[1]))],
    ];

    const i5nBtn = findButtonByText(container, 'I5-N');
    expect(i5nBtn).toBeDefined();
    await act(async () => {
      i5nBtn?.click();
    });
    expect(useBenchStore.getState().selectedClient).toBe('I5-N');
    expect(container.textContent).toContain('95');
    expect(container.textContent).toContain('12.8');
    expect(mapSpyState.fitBoundsCalls).toHaveLength(1);
    expect(mapSpyState.fitBoundsCalls[0].bounds).toEqual(expectedBounds);

    // Select Sensor 1108285 -> inspector shows id, fwy, client, lanes, mean_daytime_2019 AND flies to sensor without fitBounds overwrite
    const sensor1108285 = geojson.features.find((f) => String(f.properties.id) === '1108285')!;
    await act(async () => {
      useBenchStore.getState().selectSensor('1108285', 'SR94-W', 'SR94-W');
    });
    expect(container.textContent).toContain('1108285');
    expect(container.textContent).toContain('SR94-W');
    expect(container.textContent).toContain('308.76');
    expect(mapSpyState.fitBoundsCalls).toHaveLength(1);
    expect(mapSpyState.flyToCalls).toHaveLength(1);
    expect(mapSpyState.flyToCalls[0].center).toEqual(sensor1108285.geometry.coordinates);
    expect(mapSpyState.flyToCalls[0].zoom).toBeGreaterThanOrEqual(14);

    // Distilled bottom-right Map view controls <= 3 primary buttons (ExpandableNavbar, collapsed hugs triggers, expands upward)
    const viewControls = container.querySelector('[aria-label="Map view controls"]') as HTMLElement | null;
    expect(viewControls?.querySelectorAll('button')).toHaveLength(3);
    expect(viewControls?.style.width).toBe('fit-content');

    // Open Layers panel -> pointerEnter + click keeps it open (never immediately toggles closed) and expands upward
    const layersBtn = findButtonByText(viewControls!, 'Layers');
    expect(layersBtn).toBeDefined();
    expect(layersBtn?.getAttribute('aria-expanded')).toBe('false');
    await act(async () => {
      layersBtn?.dispatchEvent(new Event('pointerenter', { bubbles: true }));
      layersBtn?.click();
    });
    expect(layersBtn?.getAttribute('aria-expanded')).toBe('true');
    expect(viewControls?.style.width).toContain('480px');
    const layersPanelRegion = viewControls?.querySelector('[role="region"]');
    expect(layersPanelRegion).not.toBeNull();
    expect(
      Boolean(
        layersPanelRegion &&
          layersBtn &&
          (layersPanelRegion.compareDocumentPosition(layersBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
      ),
    ).toBe(true);
    expect(container.textContent).toContain('2.5D (45°)');
    expect(container.textContent).toContain('Map Tiles');
    expect(container.textContent).toContain('Voyager');
    const voyagerOpt = findButtonByText(container, 'Voyager');
    await act(async () => {
      voyagerOpt?.click();
    });
    expect(useBenchStore.getState().cartoStyle).toBe('voyager');

    // Toggle Map Tiles Offline and back to Online inside Layers panel
    const tileModeGroup = container.querySelector('[aria-label="Map tile mode"]');
    expect(tileModeGroup).not.toBeNull();
    const offlineTileBtn = findButtonByText(tileModeGroup!, 'Offline');
    const onlineTileBtn = findButtonByText(tileModeGroup!, 'Online');
    expect(offlineTileBtn).toBeDefined();
    expect(onlineTileBtn).toBeDefined();
    await act(async () => {
      offlineTileBtn?.click();
    });
    expect(useBenchStore.getState().mapMode).toBe('offline');
    expect(container.textContent).toContain('Online only');
    await act(async () => {
      onlineTileBtn?.click();
    });
    expect(useBenchStore.getState().mapMode).toBe('online');

    // Open Partitions panel -> shows 7 schemes including P-A and P-C-k32
    const partBtn = findButtonByText(viewControls!, 'Partitions');
    expect(partBtn).toBeDefined();
    await act(async () => {
      partBtn?.click();
    });
    expect(partBtn?.getAttribute('aria-expanded')).toBe('true');
    expect(layersBtn?.getAttribute('aria-expanded')).toBe('false');
    expect(container.textContent).toContain('P-A');
    expect(container.textContent).toContain('P-C-k32');

    // Escape closes open ExpandableNavbar panel without clearing inspected sensor
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(partBtn?.getAttribute('aria-expanded')).toBe('false');
    expect(useBenchStore.getState().selectedSensorId).toBe('1108285');

    // Open Layers again, then Reset View -> resets camera AND closes open panel
    await act(async () => {
      layersBtn?.click();
    });
    expect(layersBtn?.getAttribute('aria-expanded')).toBe('true');
    const easeCallsBeforeReset = mapSpyState.easeToCalls.length;
    const resetViewBtn = findButtonByText(viewControls!, 'Reset View');
    expect(resetViewBtn).toBeDefined();
    await act(async () => {
      resetViewBtn?.click();
    });
    expect(mapSpyState.easeToCalls.length).toBeGreaterThan(easeCallsBeforeReset);
    expect(layersBtn?.getAttribute('aria-expanded')).toBe('false');

    // Trigger auto-offline fallback -> updates mode + displays SmoothUI Alert notice
    await act(async () => {
      useBenchStore.getState().triggerAutoOfflineFallback('Tile CDN failed — Offline Vector active');
    });
    expect(useBenchStore.getState().mapMode).toBe('offline');
    expect(container.textContent).toContain('Offline Vector');
    expect(container.textContent).toContain('Tile CDN failed — Offline Vector active');

    const dismissBtn = container.querySelector('button[aria-label="Dismiss offline notice"]') as HTMLButtonElement | null;
    expect(dismissBtn).not.toBeNull();
    await act(async () => {
      dismissBtn?.click();
    });
    expect(useBenchStore.getState().mapAutoOfflineReason).toBeNull();
  });

  it('clicking All on MapLegend clears selectedClient and resets camera view via map.easeTo(SAN_DIEGO_VIEW)', async () => {
    mountedRoot = createRoot(container);
    await act(async () => {
      mountedRoot?.render(
        createElement(
          MotionConfig,
          { reducedMotion: 'user' },
          createElement(TooltipProvider, null, createElement(MapReplayView)),
        ),
      );
    });

    const i5nBtn = findButtonByText(container, 'I5-N');
    expect(i5nBtn).toBeDefined();
    await act(async () => {
      i5nBtn?.click();
    });
    expect(useBenchStore.getState().selectedClient).toBe('I5-N');
    expect(mapSpyState.fitBoundsCalls).toHaveLength(1);

    const legendSection = container.querySelector('section[aria-label="Client map legend"]');
    expect(legendSection).not.toBeNull();
    const allResetBtn = legendSection?.querySelector(
      'button[aria-label="Reset client filter"]',
    ) as HTMLButtonElement | null;
    expect(allResetBtn).not.toBeNull();
    expect(allResetBtn?.textContent).toContain('All');

    const easeCountBefore = mapSpyState.easeToCalls.length;
    await act(async () => {
      allResetBtn?.click();
    });

    expect(useBenchStore.getState().selectedClient).toBeNull();
    expect(mapSpyState.easeToCalls.length).toBeGreaterThan(easeCountBefore);
    const lastEase = mapSpyState.easeToCalls[mapSpyState.easeToCalls.length - 1] as {
      center?: [number, number];
      zoom?: number;
      pitch?: number;
      bearing?: number;
    };
    expect(lastEase.center).toEqual(SAN_DIEGO_VIEW.center);
    expect(lastEase.zoom).toBe(SAN_DIEGO_VIEW.zoom);
    expect(lastEase.pitch).toBe(SAN_DIEGO_VIEW.pitch25D);
    expect(lastEase.bearing).toBe(SAN_DIEGO_VIEW.bearing);
  });

  it('keeps MapLibre Map mounted across tab switches without re-initializing WebGL', async () => {
    mountedRoot = createRoot(container);
    await act(async () => {
      mountedRoot?.render(createElement(App));
    });

    expect(mapSpyState.constructorCalls).toBe(1);

    await act(async () => {
      useBenchStore.getState().setActiveView('fault-lab');
    });
    await act(async () => {
      useBenchStore.getState().setActiveView('matrix');
    });
    await act(async () => {
      useBenchStore.getState().setActiveView('map-replay');
    });

    expect(mapSpyState.constructorCalls).toBe(1);
    expect(mapSpyState.removeCalls).toBe(0);
  });

  it('re-illuminates all 22 clients without softlock when clicking empty map space while tiles are still loading (isStyleLoaded=false)', async () => {
    mapSpyState.styleLoaded = true;
    mapSpyState.setDataBySource.clear();
    mapSpyState.setFilterCalls = [];
    mapSpyState.clickHandlers = [];

    mountedRoot = createRoot(container);
    await act(async () => {
      mountedRoot?.render(
        createElement(
          MotionConfig,
          { reducedMotion: 'user' },
          createElement(TooltipProvider, null, createElement(MapReplayView)),
        ),
      );
    });

    // Isolate Client I5-S and inspect a sensor inside it (dims the other 21 clients)
    await act(async () => {
      useBenchStore.getState().selectClient('I5-S');
      useBenchStore.getState().selectSensor('1117871');
    });

    // Confirm selected node bounce filter was applied (no halo ring)
    expect(
      mapSpyState.setFilterCalls.some(
        (c) => c.layerId === 'sensor-selected-node' && JSON.stringify(c.filter).includes('1117871'),
      ),
    ).toBe(true);

    // Simulate MapLibre tile in flight at deep zoom -> isStyleLoaded() returns false
    mapSpyState.styleLoaded = false;

    const clickHandler = mapSpyState.clickHandlers[mapSpyState.clickHandlers.length - 1];
    expect(clickHandler).toBeDefined();

    // Click empty space on the map -> clears client + sensor AND must push undimmed GeoJSON
    await act(async () => {
      clickHandler({ point: { x: 200, y: 200 } });
    });

    expect(useBenchStore.getState().selectedClient).toBeNull();
    expect(useBenchStore.getState().selectedSensorId).toBeNull();

    const sensorUpdates = mapSpyState.setDataBySource.get('sensor-points') ?? [];
    const lineUpdates = mapSpyState.setDataBySource.get('corridor-lines') ?? [];
    expect(sensorUpdates.length).toBeGreaterThan(0);
    expect(lineUpdates.length).toBeGreaterThan(0);

    const latestSensors = sensorUpdates[sensorUpdates.length - 1] as {
      features: Array<{ properties: { isDimmed: boolean } }>;
    };
    const latestLines = lineUpdates[lineUpdates.length - 1] as {
      features: Array<{ properties: { isDimmed: boolean } }>;
    };
    expect(latestSensors.features.every((f) => f.properties.isDimmed === false)).toBe(true);
    expect(latestLines.features.every((f) => f.properties.isDimmed === false)).toBe(true);
    mapSpyState.styleLoaded = true;
  });
});
