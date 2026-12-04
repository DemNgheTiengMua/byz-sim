import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  setWorkerUrl,
  type ErrorEvent,
  type GeoJSONSource,
  type MapMouseEvent,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

setWorkerUrl(maplibreWorkerUrl);
import {
  AlertTriangle,
  Compass,
  GitFork,
  Globe,
  Layers,
  RotateCcw,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { MapLegend } from '@/components/map/MapLegend';
import { SensorInspector } from '@/components/map/SensorInspector';
import Alert from '@/components/smoothui/alert';
import ExpandableNavbar, { type ExpandableNavbarItem } from '@/components/smoothui/expandable-navbar';
import SmoothButton from '@/components/smoothui/smooth-button';
import Switch from '@/components/smoothui/switch';
import { ToggleGroupItem, ToggleGroupRoot } from '@/components/smoothui/toggle-group';

function fmtNum(value: unknown, digits = 0, suffix = ''): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'null';
  return `${value.toFixed(digits)}${suffix}`;
}
import {
  buildCorridorMarkers,
  buildCorridorPillarsGeoJson,
  buildCorridorPolylines,
  buildMapStyleSpec,
  buildSensorPointsGeoJson,
  getClientSummary,
  getOfflineBasemapGeoJson,
  getSanDiegoOverviewTileUrls,
  SAN_DIEGO_INTRO_GROUND_VIEW,
  SAN_DIEGO_VIEW,
} from '@/core/mapData';
import { cn } from '@/lib/utils';
import { useBenchStore } from '@/store/useBenchStore';

export function MapReplayView() {
  const sensorsGeojson = useBenchStore((s) => s.workingStore.sensors_geojson);
  const corridorStats = useBenchStore((s) => s.workingStore.corridor_stats);
  const partitionsCompare = useBenchStore((s) => s.workingStore.partitions_compare);
  const localGain = useBenchStore((s) => s.workingStore.local_gain);
  const activeFault = useBenchStore((s) => s.activeFault);
  const activeView = useBenchStore((s) => s.activeView);

  const theme = useBenchStore((s) => s.theme);
  const mapMode = useBenchStore((s) => s.mapMode);
  const cartoStyle = useBenchStore((s) => s.cartoStyle);
  const pitch25D = useBenchStore((s) => s.pitch25D);
  const showFlowPillars = useBenchStore((s) => s.showFlowPillars);
  const selectedSensorId = useBenchStore((s) => s.selectedSensorId);
  const selectedClient = useBenchStore((s) => s.selectedClient);
  const mapAutoOfflineReason = useBenchStore((s) => s.mapAutoOfflineReason);

  const setMapMode = useBenchStore((s) => s.setMapMode);
  const setCartoStyle = useBenchStore((s) => s.setCartoStyle);
  const setPitch25D = useBenchStore((s) => s.setPitch25D);
  const setShowFlowPillars = useBenchStore((s) => s.setShowFlowPillars);
  const selectSensor = useBenchStore((s) => s.selectSensor);
  const selectClient = useBenchStore((s) => s.selectClient);
  const triggerAutoOfflineFallback = useBenchStore((s) => s.triggerAutoOfflineFallback);
  const dismissAutoOfflineReason = useBenchStore((s) => s.dismissAutoOfflineReason);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const appliedStyleKeyRef = useRef<string | null>(null);
  const [hudTopPx, setHudTopPx] = useState<number | null>(null);
  const [openNavId, setOpenNavId] = useState<string | null>(null);
  const prevCameraSelectionRef = useRef<{
    client: string | null;
    sensorId: string | null;
  }>({ client: null, sensorId: null });

  const basemapGeoJson = useMemo(() => getOfflineBasemapGeoJson(), []);

  const clientSummaries = useMemo(
    () => getClientSummary(sensorsGeojson, localGain),
    [sensorsGeojson, localGain],
  );

  const sensorPointsGeoJson = useMemo(
    () => buildSensorPointsGeoJson(sensorsGeojson, selectedClient),
    [sensorsGeojson, selectedClient],
  );

  const corridorPolylinesGeoJson = useMemo(
    () => buildCorridorPolylines(sensorsGeojson, selectedClient),
    [sensorsGeojson, selectedClient],
  );

  const corridorMarkers = useMemo(
    () => buildCorridorMarkers(sensorsGeojson, corridorStats, selectedClient),
    [sensorsGeojson, corridorStats, selectedClient],
  );

  const corridorPillarsGeoJson = useMemo(
    () => buildCorridorPillarsGeoJson(corridorMarkers, selectedClient),
    [corridorMarkers, selectedClient],
  );

  const selectedSensorFeature = useMemo(() => {
    if (!sensorsGeojson || !selectedSensorId) return null;
    return (
      sensorsGeojson.features.find((f) => String(f.properties.id) === String(selectedSensorId)) ??
      null
    );
  }, [sensorsGeojson, selectedSensorId]);

  const activeClientName =
    selectedClient ??
    (selectedSensorFeature
      ? String(selectedSensorFeature.properties.client ?? selectedSensorFeature.properties.fwy)
      : null);

  const selectedClientSummary = useMemo(() => {
    if (!activeClientName) return null;
    return clientSummaries.find((s) => s.client === activeClientName) ?? null;
  }, [clientSummaries, activeClientName]);

  const latestRef = useRef({
    mapMode,
    theme,
    pitch25D,
    selectedClient,
    selectedSensorId,
    showFlowPillars,
    hudTopPx,
    activeFault,
    sensorsGeoJson: sensorPointsGeoJson,
    corridorsGeoJson: corridorPolylinesGeoJson,
    pillarsGeoJson: corridorPillarsGeoJson,
    selectSensor,
    selectClient,
    triggerAutoOfflineFallback,
  });

  useEffect(() => {
    latestRef.current = {
      mapMode,
      theme,
      pitch25D,
      selectedClient,
      selectedSensorId,
      showFlowPillars,
      hudTopPx,
      activeFault,
      sensorsGeoJson: sensorPointsGeoJson,
      corridorsGeoJson: corridorPolylinesGeoJson,
      pillarsGeoJson: corridorPillarsGeoJson,
      selectSensor,
      selectClient,
      triggerAutoOfflineFallback,
    };
  });

  // Mount MapLibre instance ONCE for persistent WebGL canvas across tab switches
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapInstanceRef.current) return;

    const initialStyleKey = `${mapMode}:${theme}:${cartoStyle}`;
    const initialStyle = buildMapStyleSpec({
      mapMode,
      theme,
      cartoStyle,
      basemapGeoJson,
      sensorsGeoJson: sensorPointsGeoJson,
      corridorPolylinesGeoJson,
      corridorPillarsGeoJson,
      showFlowPillars,
    });

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const startView = prefersReducedMotion ? SAN_DIEGO_VIEW : SAN_DIEGO_INTRO_GROUND_VIEW;
    const map = new MapLibreMap({
      container,
      style: initialStyle,
      center: startView.center,
      zoom: startView.zoom,
      pitch: pitch25D ? startView.pitch25D : startView.pitch2D,
      bearing: startView.bearing,
      attributionControl: false,
      maxTileCacheSize: 512,
      maxTileCacheZoomLevels: 12,
      maxZoom: 18.5,
      fadeDuration: 240,
    });

    // Keep default scroll zoom; switch right-click drag-rotate to smooth linear movement at 0.45x speed
    const dragRotate = (map as unknown as {
      dragRotate?: {
        enable?: (opts?: { around?: 'center'; movement?: 'linear' | 'circular' }) => void;
        _mouseRotate?: {
          dragMove?: (e: MouseEvent, point: unknown) => { bearingDelta?: number } | void;
        };
      };
    }).dragRotate;
    dragRotate?.enable?.({ around: 'center', movement: 'linear' });
    const mouseRotate = dragRotate?._mouseRotate;
    if (mouseRotate && typeof mouseRotate.dragMove === 'function') {
      const origDragMove = mouseRotate.dragMove.bind(mouseRotate);
      mouseRotate.dragMove = (e, point) => {
        const res = origDragMove(e, point);
        if (res && typeof res.bearingDelta === 'number') {
          return { ...res, bearingDelta: res.bearingDelta * 0.45 };
        }
        return res;
      };
    }

    let introCancelled = false;
    const cancelIntro = () => {
      introCancelled = true;
    };
    map.on('dragstart', cancelIntro);
    map.on('wheel', cancelIntro);
    map.on('touchstart', cancelIntro);

    const introTimer = prefersReducedMotion
      ? null
      : window.setTimeout(() => {
          if (introCancelled || mapInstanceRef.current !== map) return;
          map.easeTo({
            center: SAN_DIEGO_VIEW.center,
            zoom: SAN_DIEGO_VIEW.zoom,
            pitch: latestRef.current.pitch25D ? SAN_DIEGO_VIEW.pitch25D : SAN_DIEGO_VIEW.pitch2D,
            bearing: SAN_DIEGO_VIEW.bearing,
            duration: 1650,
            easing: (t) => 1 - (1 - t) ** 3,
          });
        }, 120);

    appliedStyleKeyRef.current = initialStyleKey;
    mapInstanceRef.current = map;

    const syncLatestSources = () => {
      const latest = latestRef.current;
      const sensorSrc = map.getSource('sensor-points') as GeoJSONSource | undefined;
      sensorSrc?.setData(latest.sensorsGeoJson);
      const lineSrc = map.getSource('corridor-lines') as GeoJSONSource | undefined;
      lineSrc?.setData(latest.corridorsGeoJson);
      const pillarSrc = map.getSource('corridor-pillars') as GeoJSONSource | undefined;
      pillarSrc?.setData(latest.pillarsGeoJson);
      try {
        map.setLayoutProperty(
          'corridor-pillars-extrusion',
          'visibility',
          latest.showFlowPillars ? 'visible' : 'none',
        );
        if (typeof map.setFilter === 'function') {
          const selFilter = ['==', ['get', 'id'], latest.selectedSensorId ?? ''] as unknown as Parameters<typeof map.setFilter>[1];
          map.setFilter('sensor-selected-node', selFilter);
          map.setFilter('sensor-selected-shadow', selFilter);
        }
      } catch {
        // Layer may still be initializing before style completes
      }
    };

    map.on('style.load', syncLatestSources);

    map.on('click', (event: MapMouseEvent) => {
      const mapAny = map as unknown as {
        queryRenderedFeatures?: (
          geometry: unknown,
          opts: { layers: string[] },
        ) => Array<{
          layer?: { id?: string };
          geometry?: { type?: string; coordinates?: unknown };
          properties?: Record<string, unknown>;
        }>;
        project?: (lngLat: [number, number]) => { x: number; y: number };
      };
      if (typeof mapAny.queryRenderedFeatures !== 'function') return;

      const hasCoords =
        event.point &&
        typeof event.point.x === 'number' &&
        typeof event.point.y === 'number';
      const HIT_PAD = 8;
      const queryGeom = hasCoords
        ? [
            [event.point.x - HIT_PAD, event.point.y - HIT_PAD],
            [event.point.x + HIT_PAD, event.point.y + HIT_PAD],
          ]
        : event.point;

      const hits = mapAny.queryRenderedFeatures(queryGeom, {
        layers: ['sensor-points-layer', 'corridor-lines-core'],
      });
      if (!hits.length) {
        latestRef.current.selectSensor(null);
        latestRef.current.selectClient(null);
        return;
      }

      const sensorHits = hits.filter((h) => h.layer?.id === 'sensor-points-layer' && h.properties);
      if (sensorHits.length > 0) {
        let bestHit = sensorHits[0];
        if (sensorHits.length > 1 && hasCoords && typeof mapAny.project === 'function') {
          let bestDistSq = Number.POSITIVE_INFINITY;
          for (const candidate of sensorHits) {
            const coords = candidate.geometry?.coordinates;
            if (Array.isArray(coords) && coords.length >= 2) {
              const projected = mapAny.project([Number(coords[0]), Number(coords[1])]);
              const dx = projected.x - event.point.x;
              const dy = projected.y - event.point.y;
              const distSq = dx * dx + dy * dy;
              if (distSq < bestDistSq) {
                bestDistSq = distSq;
                bestHit = candidate;
              }
            }
          }
        }
        latestRef.current.selectSensor(String(bestHit.properties?.id ?? ''));
        return;
      }

      const corridorHit = hits.find((h) => h.layer?.id === 'corridor-lines-core');
      if (corridorHit?.properties?.client) {
        const clickedClient = String(corridorHit.properties.client);
        latestRef.current.selectClient(
          latestRef.current.selectedClient === clickedClient ? null : clickedClient,
        );
      }
    });

    const setCursor = (cursor: string) => {
      map.getCanvas().style.cursor = cursor;
    };
    const setHoveredSensor = (sensorId: string) => {
      try {
        if (typeof map.setFilter === 'function') {
          const nextId = sensorId && sensorId === latestRef.current.selectedSensorId ? '' : sensorId;
          map.setFilter('sensor-hover-node', ['==', ['get', 'id'], nextId]);
        }
      } catch {
        // Ignore before style is ready
      }
    };
    map.on('mouseenter', 'sensor-points-layer', (e) => {
      setCursor('pointer');
      const id = String((e as { features?: Array<{ properties?: Record<string, unknown> }> }).features?.[0]?.properties?.id ?? '');
      setHoveredSensor(id);
    });
    map.on('mousemove', 'sensor-points-layer', (e) => {
      const id = String((e as { features?: Array<{ properties?: Record<string, unknown> }> }).features?.[0]?.properties?.id ?? '');
      setHoveredSensor(id);
    });
    map.on('mouseleave', 'sensor-points-layer', () => {
      setCursor('');
      setHoveredSensor('');
    });
    map.on('mouseenter', 'corridor-lines-core', () => setCursor('pointer'));
    map.on('mouseleave', 'corridor-lines-core', () => setCursor(''));

    let recentTileErrors = 0;
    let firstTileErrorAt = 0;
    map.on('error', (evt: ErrorEvent) => {
      if (latestRef.current.mapMode !== 'online') return;
      const errEvt = evt as {
        sourceId?: string;
        tile?: unknown;
        error?: { status?: number };
      };
      if (errEvt.sourceId === 'basemap-raster' || 'tile' in errEvt) {
        // Ignore single 400/404 tile misses at extreme zoom levels (MapLibre overzooms from z=18)
        const status = errEvt.error?.status;
        if (status === 400 || status === 404) return;

        const now = Date.now();
        if (now - firstTileErrorAt > 5000) {
          recentTileErrors = 0;
          firstTileErrorAt = now;
        }
        recentTileErrors += 1;

        const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (browserOffline || recentTileErrors >= 3) {
          recentTileErrors = 0;
          latestRef.current.triggerAutoOfflineFallback(
            'Online tiles unreachable: switched to Offline Vector mode',
          );
        }
      }
    });

    const handleBrowserOffline = () => {
      if (latestRef.current.mapMode === 'online') {
        latestRef.current.triggerAutoOfflineFallback(
          'Connection lost: switched to Offline Vector mode',
        );
      }
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false && latestRef.current.mapMode === 'online') {
      // Quietly enter Offline Vector when air-gapped at launch (not a mid-session error)
      setMapMode('offline');
    }
    window.addEventListener('offline', handleBrowserOffline);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.resize();
          })
        : null;
    resizeObserver?.observe(container);

    return () => {
      if (introTimer !== null) {
        window.clearTimeout(introTimer);
      }
      window.removeEventListener('offline', handleBrowserOffline);
      resizeObserver?.disconnect();
      for (const marker of markersRef.current) {
        marker.remove();
      }
      markersRef.current = [];
      map.remove();
      mapInstanceRef.current = null;
      appliedStyleKeyRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- persistent map init once
  }, []);

  // Pre-warm San Diego overview tiles (z=8..11) in browser HTTP cache strictly in Online mode
  useEffect(() => {
    if (mapMode !== 'online' || typeof window === 'undefined' || typeof fetch !== 'function') {
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }

    const controller = new AbortController();
    const urls = getSanDiegoOverviewTileUrls(theme, cartoStyle);
    const timer = window.setTimeout(() => {
      const BATCH_SIZE = 6;
      const runBatch = (offset: number) => {
        if (controller.signal.aborted || offset >= urls.length) return;
        const slice = urls.slice(offset, offset + BATCH_SIZE);
        void Promise.allSettled(
          slice.map((url) =>
            fetch(url, { mode: 'cors', cache: 'force-cache', signal: controller.signal }),
          ),
        ).then(() => {
          if (!controller.signal.aborted && offset + BATCH_SIZE < urls.length) {
            window.setTimeout(() => runBatch(offset + BATCH_SIZE), 80);
          }
        });
      };
      runBatch(0);
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mapMode, theme, cartoStyle]);

  // Bounce + lightly scale the selected sensor node (modern tactile pin feel, no halo ring)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || typeof map.setFilter !== 'function') return;

    const filterId = selectedSensorId ?? '';
    try {
      map.setFilter('sensor-selected-node', ['==', ['get', 'id'], filterId]);
      map.setFilter('sensor-selected-shadow', ['==', ['get', 'id'], filterId]);
      if (filterId) {
        map.setFilter('sensor-hover-node', ['==', ['get', 'id'], '']);
      }
    } catch {
      // Layer may still be loading during style swap; style.load re-syncs it
      return;
    }

    if (!selectedSensorId || typeof map.setPaintProperty !== 'function') return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const applyBouncePose = (liftPx: number, scaleMult: number) => {
      try {
        map.setPaintProperty('sensor-selected-node', 'circle-translate', [0, -liftPx]);
        map.setPaintProperty('sensor-selected-node', 'circle-radius', [
          'interpolate',
          ['linear'],
          ['zoom'],
          8,
          3.9 * scaleMult,
          12,
          6.8 * scaleMult,
          15,
          10.6 * scaleMult,
          17.5,
          14.0 * scaleMult,
        ]);
      } catch {
        // Ignore if map unmounts or style swaps mid-animation
      }
    };

    if (prefersReducedMotion || typeof requestAnimationFrame !== 'function') {
      applyBouncePose(4, 1.42);
      return;
    }

    let rafId = 0;
    const durationMs = 360;
    const startMs = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startMs) / durationMs);
      // Crisp damped spring hop: launches up to ~11px & 1.56x then settles cleanly at 4px & 1.42x
      const hop = Math.sin(t * Math.PI) * Math.exp(-t * 2.1);
      const settle = 1 - (1 - t) ** 3;
      const liftPx = 4 * settle + 8.5 * hop;
      const scaleMult = 1 + 0.42 * settle + 0.18 * hop;
      applyBouncePose(liftPx, scaleMult);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [selectedSensorId, mapMode, theme, cartoStyle]);

  // Sync style switches (Online/Offline x Dark/Light) OR fast GeoJSON data updates
  // IMPORTANT: Never gate setData() on map.isStyleLoaded() — in MapLibre, isStyleLoaded() returns
  // false whenever any raster tile is in flight, which previously dropped unfocus/clear updates!
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const styleKey = `${mapMode}:${theme}:${cartoStyle}`;
    if (appliedStyleKeyRef.current !== styleKey) {
      appliedStyleKeyRef.current = styleKey;
      map.setStyle(
        buildMapStyleSpec({
          mapMode,
          theme,
          cartoStyle,
          basemapGeoJson,
          sensorsGeoJson: sensorPointsGeoJson,
          corridorPolylinesGeoJson,
          corridorPillarsGeoJson,
          showFlowPillars,
        }),
        { diff: false },
      );
      return;
    }

    const pushGeoJsonData = () => {
      const latest = latestRef.current;
      const sensorSrc = map.getSource('sensor-points') as GeoJSONSource | undefined;
      const lineSrc = map.getSource('corridor-lines') as GeoJSONSource | undefined;
      const pillarSrc = map.getSource('corridor-pillars') as GeoJSONSource | undefined;
      if (!sensorSrc || !lineSrc || !pillarSrc) return false;

      sensorSrc.setData(latest.sensorsGeoJson);
      lineSrc.setData(latest.corridorsGeoJson);
      pillarSrc.setData(latest.pillarsGeoJson);
      try {
        map.setLayoutProperty(
          'corridor-pillars-extrusion',
          'visibility',
          latest.showFlowPillars ? 'visible' : 'none',
        );
      } catch {
        // Layer not registered yet while style swaps
      }
      return true;
    };

    if (!pushGeoJsonData()) {
      const retryOnStyle = () => {
        if (pushGeoJsonData()) {
          map.off('styledata', retryOnStyle);
        }
      };
      map.on('styledata', retryOnStyle);
      return () => {
        map.off('styledata', retryOnStyle);
      };
    }
  }, [
    mapMode,
    theme,
    cartoStyle,
    basemapGeoJson,
    sensorPointsGeoJson,
    corridorPolylinesGeoJson,
    corridorPillarsGeoJson,
    showFlowPillars,
  ]);

  // Smoothly animate between 2.5D (45 deg) and 2D (0 deg)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.easeTo({
      pitch: pitch25D ? SAN_DIEGO_VIEW.pitch25D : SAN_DIEGO_VIEW.pitch2D,
      duration: 450,
    });
  }, [pitch25D]);

  // Render collision-free local HTML highway labels via MapLibre Marker (zero remote glyphs required)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    for (const oldMarker of markersRef.current) {
      oldMarker.remove();
    }
    markersRef.current = [];

    const markerEntries: Array<{
      marker: Marker;
      badge: HTMLButtonElement;
      lng: number;
      lat: number;
      offsetY: number;
      priority: number;
    }> = [];

    for (const m of corridorMarkers) {
      const badge = document.createElement('button');
      badge.type = 'button';
      badge.textContent = m.fwy;
      badge.setAttribute('aria-label', `Filter ${m.client} (${m.sensorCount} sensors)`);
      badge.setAttribute('aria-pressed', String(selectedClient === m.client));
      badge.title = `${m.fwy} (${m.sensorCount} Sensors · mean flow ${m.meanDaytime2019.toFixed(1)})`;
      badge.className = cn(
        'cursor-pointer rounded-md border px-2 py-0.5 font-mono text-xs font-semibold tracking-tight shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        theme === 'dark'
          ? 'bg-[#110c1b]/94 text-[#faf6fc] hover:bg-[#1b132a]'
          : 'bg-white/95 text-[#140d1c] hover:bg-[#fdf8fb]',
        m.isDimmed && 'opacity-70 text-muted-foreground',
      );
      badge.style.borderColor = m.isDimmed ? 'var(--border)' : m.color;
      badge.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const curr = latestRef.current.selectedClient;
        latestRef.current.selectClient(curr === m.client ? null : m.client);
      });

      const isPrimaryDir = m.fwy.endsWith('-N') || m.fwy.endsWith('-E');
      const offsetY = isPrimaryDir ? -12 : 12;
      const marker = new Marker({ element: badge, anchor: 'center', offset: [0, offsetY] })
        .setLngLat([m.lng, m.lat])
        .addTo(map);
      markersRef.current.push(marker);

      const priority =
        selectedClient !== null && m.isHighlighted
          ? 10000 + m.sensorCount
          : (isPrimaryDir ? 500 : 0) + m.sensorCount;
      markerEntries.push({ marker, badge, lng: m.lng, lat: m.lat, offsetY, priority });
    }

    const updateMarkerVisibility = () => {
      const mapWithProject = map as unknown as {
        project?: (lngLat: [number, number]) => { x: number; y: number };
      };
      if (typeof mapWithProject.project !== 'function') return;

      const sorted = [...markerEntries].sort((a, b) => b.priority - a.priority);
      const placed: Array<{ x: number; y: number; w: number; h: number }> = [];

      for (const entry of sorted) {
        const pt = mapWithProject.project([entry.lng, entry.lat]);
        const cx = pt.x;
        const cy = pt.y + entry.offsetY;
        const boxW = Math.max(58, entry.badge.textContent!.length * 8 + 16);
        const boxH = 26;

        const collides = placed.some(
          (p) => Math.abs(cx - p.x) < (boxW + p.w) * 0.5 + 4 && Math.abs(cy - p.y) < (boxH + p.h) * 0.5 + 4,
        );
        if (collides) {
          entry.badge.style.display = 'none';
        } else {
          entry.badge.style.display = '';
          placed.push({ x: cx, y: cy, w: boxW, h: boxH });
        }
      }
    };

    updateMarkerVisibility();
    map.on('zoomend', updateMarkerVisibility);
    map.on('moveend', updateMarkerVisibility);

    return () => {
      map.off('zoomend', updateMarkerVisibility);
      map.off('moveend', updateMarkerVisibility);
    };
  }, [corridorMarkers, selectedClient, theme]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const measureChrome = () => {
      let maxBottom = 0;
      const nodes = document.querySelectorAll('[data-map-clearance]');
      for (const node of nodes) {
        const rect = node.getBoundingClientRect();
        if (rect.height > 0 && rect.bottom > maxBottom) {
          maxBottom = rect.bottom;
        }
      }
      setHudTopPx(maxBottom > 0 ? Math.round(maxBottom + 8) : null);
    };

    measureChrome();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measureChrome) : null;
    for (const node of document.querySelectorAll('[data-map-clearance]')) {
      ro?.observe(node);
    }
    window.addEventListener('resize', measureChrome);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measureChrome);
    };
  }, [activeFault, activeView]);

  useEffect(() => {
    if (activeView !== 'map-replay') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (openNavId !== null) {
        setOpenNavId(null);
      } else if (selectedSensorId !== null) {
        selectSensor(null);
      } else if (selectedClient !== null) {
        selectClient(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, openNavId, selectedSensorId, selectedClient, selectSensor, selectClient]);

  // Auto-focus & zoom map on Client or Sensor ID selection (sensor takes priority if both change)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const prev = prevCameraSelectionRef.current;
    prevCameraSelectionRef.current = {
      client: selectedClient,
      sensorId: selectedSensorId,
    };

    if (!map || !sensorsGeojson) return;

    const sensorChanged = selectedSensorId !== prev.sensorId;
    const clientChanged = selectedClient !== prev.client;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (sensorChanged && selectedSensorId !== null) {
      const feat = sensorsGeojson.features.find(
        (f) => String(f.properties.id) === String(selectedSensorId),
      );
      if (feat) {
        const [lng, lat] = feat.geometry.coordinates;
        const currentZoom = typeof map.getZoom === 'function' ? map.getZoom() : 0;
        map.flyTo({
          center: [lng, lat],
          zoom: Math.max(currentZoom, 14.2),
          duration: prefersReducedMotion ? 0 : 750,
        });
      }
      return;
    }

    if (clientChanged && selectedClient !== null && selectedSensorId === null) {
      let minLng = Infinity;
      let minLat = Infinity;
      let maxLng = -Infinity;
      let maxLat = -Infinity;
      let count = 0;

      for (const feat of sensorsGeojson.features) {
        const featClient = String(feat.properties.client ?? feat.properties.fwy ?? '');
        if (featClient !== selectedClient) continue;
        const [lng, lat] = feat.geometry.coordinates;
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
        if (lng < minLng) minLng = lng;
        if (lat < minLat) minLat = lat;
        if (lng > maxLng) maxLng = lng;
        if (lat > maxLat) maxLat = lat;
        count += 1;
      }

      if (count === 0) return;
      const duration = prefersReducedMotion ? 0 : 800;

      if (minLng === maxLng && minLat === maxLat) {
        map.flyTo({
          center: [minLng, minLat],
          zoom: 14,
          duration,
        });
      } else {
        const topClearancePx =
          latestRef.current.hudTopPx ?? (latestRef.current.activeFault ? 132 : 76);
        const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 1024;
        const leftPad = isDesktop ? 360 : 28;
        const bottomPad = isDesktop ? 180 : 100;
        map.fitBounds(
          [
            [minLng, minLat],
            [maxLng, maxLat],
          ],
          {
            padding: {
              top: topClearancePx + 36,
              bottom: bottomPad,
              left: leftPad,
              right: 96,
            },
            maxZoom: 13.5,
            duration,
          },
        );
      }
    }
  }, [selectedClient, selectedSensorId, sensorsGeojson]);

  const handleJumpToSensor = (sensorId: string) => {
    selectSensor(sensorId);
  };

  const handleResetView = () => {
    setOpenNavId(null);
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    mapInstanceRef.current?.easeTo({
      center: SAN_DIEGO_VIEW.center,
      zoom: SAN_DIEGO_VIEW.zoom,
      pitch: pitch25D ? SAN_DIEGO_VIEW.pitch25D : SAN_DIEGO_VIEW.pitch2D,
      bearing: SAN_DIEGO_VIEW.bearing,
      duration: prefersReducedMotion ? 0 : 1650,
      easing: (t) => 1 - (1 - t) ** 3,
    });
  };

  const partitionEntries = useMemo(
    () =>
      partitionsCompare
        ? Object.entries(partitionsCompare).sort(([a], [b]) => a.localeCompare(b))
        : [],
    [partitionsCompare],
  );

  const isOffline = mapMode === 'offline';

  const navItems: ExpandableNavbarItem[] = [
    {
      id: 'layers',
      label: 'Layers',
      icon: <Layers className="h-4 w-4 text-brand" />,
      panel: (
        <div className="max-h-[min(12.5rem,calc(50dvh-215px))] overflow-y-auto sm:max-h-[calc(50dvh-170px)]">
          <h4 className="pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Map Layers &amp; Camera
          </h4>
          <div className="divide-y divide-border/60 border-t border-border/60">
            <div className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <span className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
                <Compass className="h-4 w-4 text-muted-foreground" />
                Projection
              </span>
              <ToggleGroupRoot
                aria-label="Map projection"
                onValueChange={(values) => {
                  const next = values[0];
                  if (next === '2.5d') setPitch25D(true);
                  else if (next === '2d') setPitch25D(false);
                }}
                type="single"
                value={[pitch25D ? '2.5d' : '2d']}
              >
                <ToggleGroupItem className="h-8 px-3 text-sm" value="2.5d">
                  2.5D (45°)
                </ToggleGroupItem>
                <ToggleGroupItem className="h-8 px-3 text-sm" value="2d">
                  2D (0°)
                </ToggleGroupItem>
              </ToggleGroupRoot>
            </div>

            <label className="flex min-h-9 cursor-pointer items-center justify-between gap-3 py-1 text-sm">
              <span className="font-medium text-foreground">2.5D Flow Pillars</span>
              <Switch
                aria-label="2.5D Flow Pillars"
                checked={showFlowPillars}
                onCheckedChange={setShowFlowPillars}
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <span className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
                {isOffline ? (
                  <WifiOff className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <Wifi className="h-4 w-4 text-brand" />
                )}
                Map Tiles
              </span>
              <ToggleGroupRoot
                aria-label="Map tile mode"
                onValueChange={(values) => {
                  const next = values[0];
                  if (next === 'online' || next === 'offline') {
                    setMapMode(next);
                  }
                }}
                type="single"
                value={[mapMode]}
              >
                <ToggleGroupItem className="h-8 gap-1.5 px-3 text-sm" value="online">
                  <Wifi className="h-3.5 w-3.5" />
                  Online
                </ToggleGroupItem>
                <ToggleGroupItem className="h-8 gap-1.5 px-3 text-sm" value="offline">
                  <WifiOff className="h-3.5 w-3.5" />
                  Offline
                </ToggleGroupItem>
              </ToggleGroupRoot>
            </div>

            <div className="pt-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
                  <Globe className="h-4 w-4 text-muted-foreground" />
                  Carto Basemap
                </span>
                {isOffline && (
                  <span className="text-xs text-muted-foreground">Online only</span>
                )}
              </div>

              <ToggleGroupRoot
                aria-label="Carto Basemap style"
                className="mt-1.5 grid w-full grid-cols-2"
                disabled={isOffline}
                onValueChange={(values) => {
                  const next = values[0];
                  if (next === 'auto' || next === 'voyager') {
                    setCartoStyle(next);
                  }
                }}
                type="single"
                value={[cartoStyle]}
              >
                <ToggleGroupItem className="h-8 text-sm" disabled={isOffline} value="auto">
                  {theme === 'dark' ? 'Dark Matter' : 'Positron'}
                </ToggleGroupItem>
                <ToggleGroupItem className="h-8 text-sm" disabled={isOffline} value="voyager">
                  Voyager
                </ToggleGroupItem>
              </ToggleGroupRoot>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'partitions',
      label: 'Partitions',
      icon: <GitFork className="h-4 w-4 text-brand" />,
      panel: (
        <div>
          <div className="flex items-center justify-between gap-2 pb-2.5">
            <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Spatial Partition Comparison
            </h4>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {partitionEntries.length > 0
                ? `${partitionEntries.length} schemes`
                : 'Optional dataset'}
            </span>
          </div>

          {partitionEntries.length === 0 ? (
            <p className="border-t border-border/60 pt-2.5 text-sm text-muted-foreground">
              Upload <span className="font-mono text-foreground">partitions_compare.json</span>{' '}
              via <span className="font-medium text-foreground">Data &amp; Control</span> to
              compare loaded Client partitioning schemes.
            </p>
          ) : (
            <div className="max-h-[min(12.5rem,calc(50dvh-215px))] overflow-x-auto overflow-y-auto border-t border-border/60 pt-2">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border/60 text-xs text-muted-foreground">
                    <th className="py-1.5 pr-1.5 font-medium">Partition</th>
                    <th className="px-1 py-1.5 text-right font-medium">Clients</th>
                    <th className="px-1 py-1.5 text-right font-medium">Min / Med / Max</th>
                    <th className="px-1 py-1.5 text-right font-medium">Ratio</th>
                    <th className="py-1.5 pl-1.5 text-right font-medium">Gini</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 font-mono text-xs tabular-nums">
                  {partitionEntries.map(([scheme, row]) => {
                    const isDefault = scheme === 'P-A';
                    return (
                      <tr
                        key={scheme}
                        className={cn(isDefault && 'bg-brand/10 font-semibold text-foreground')}
                      >
                        <td className="py-1.5 pr-1.5 whitespace-nowrap">
                          {scheme}
                          {isDefault && (
                            <span className="ml-1 font-sans text-xs font-medium text-brand">
                              baseline
                            </span>
                          )}
                        </td>
                        <td className="px-1 py-1.5 text-right">{fmtNum(row.clients, 0)}</td>
                        <td className="px-1 py-1.5 text-right whitespace-nowrap text-muted-foreground">
                          {fmtNum(row.size_min, 0)} / {fmtNum(row.size_median, 0)} /{' '}
                          {fmtNum(row.size_max, 0)}
                        </td>
                        <td className="px-1 py-1.5 text-right">
                          {fmtNum(row.size_ratio_max_over_min, 1, '×')}
                        </td>
                        <td className="py-1.5 pl-1.5 text-right">{fmtNum(row.gini, 3)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ),
    },
  ];

  if (!sensorsGeojson) return null;

  const totalSensors = sensorsGeojson.features.length;

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Persistent WebGL MapLibre Container */}
      <div
        ref={mapContainerRef}
        aria-label="San Diego freeway corridor 2.5D map"
        className="h-full w-full"
        data-testid="map-replay-canvas"
      />

      {totalSensors === 0 && (
        <div
          className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-background/70 p-4 backdrop-blur-xs"
          role="status"
        >
          <div className="max-w-sm rounded-xl border border-border bg-card p-5 text-center shadow-xl">
            <p className="text-sm font-semibold text-foreground">No Sensor Points Found</p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              The loaded GeoJSON contains 0 sensor features. Upload a valid PeMS Sensors GeoJSON via{' '}
              <span className="font-medium text-foreground">Data &amp; Control</span>.
            </p>
          </div>
        </div>
      )}

      {/* Top-right Status Pill (matches TopNav height on xl+, flows cleanly below TopNav on <xl) */}
      <div
        className={cn(
          'pointer-events-none absolute inset-x-0 z-20 flex flex-col items-end gap-2 px-4 transition-all xl:static xl:px-0',
          hudTopPx === null && (activeFault ? 'top-[196px] md:top-[132px]' : 'top-[140px] md:top-[76px]'),
        )}
        style={hudTopPx !== null ? { top: `${hudTopPx}px` } : undefined}
      >
        <div
          data-testid="map-status-pill"
          className="pointer-events-auto flex min-h-[52px] max-w-full flex-row items-center gap-1.5 whitespace-nowrap rounded-full border border-border/80 bg-card/90 px-2.5 shadow-sm backdrop-blur-md xl:fixed xl:top-3.5 xl:right-5 xl:z-50"
        >
          <span className="font-display text-[11px] font-semibold text-foreground">
            San Diego<span className="hidden sm:max-xl:inline min-[1440px]:inline"> PeMS Network</span>
          </span>
          <span aria-hidden="true" className="text-[11px] text-muted-foreground">
            ·
          </span>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            <span className="font-mono">{totalSensors.toLocaleString()}</span> Sensors ·{' '}
            <span className="font-mono">{clientSummaries.length}</span> Clients
            <span className="hidden sm:max-xl:inline min-[1440px]:inline">
              {' '}
              · <span className="font-mono">{corridorMarkers.length}</span> Corridors
            </span>
          </span>
        </div>

        {mapAutoOfflineReason && (
          <div
            className={cn(
              'pointer-events-auto max-w-full xl:absolute xl:right-5 xl:z-20',
              hudTopPx === null && (activeFault ? 'xl:top-[132px]' : 'xl:top-[76px]'),
            )}
            style={hudTopPx !== null ? { top: `${hudTopPx}px` } : undefined}
          >
            <Alert
              className="items-center rounded-xl border-amber/40 bg-card/92 py-2 pr-2 shadow-md backdrop-blur-md"
              icon={<AlertTriangle className="h-4 w-4 text-amber-ink" />}
              role="status"
              variant="warning"
            >
              <div className="flex items-center justify-between gap-2 text-sm text-foreground">
                <span className="font-medium">{mapAutoOfflineReason}</span>
                <SmoothButton
                  aria-label="Dismiss offline notice"
                  className="h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
                  onClick={dismissAutoOfflineReason}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <X className="h-4 w-4" />
                </SmoothButton>
              </div>
            </Alert>
          </div>
        )}
      </div>

      {/* Bottom Overlays: Side-by-side Client Legend + Spatial Inspector (bottom-left) + Attribution (bottom-center) + ExpandableNavbar (bottom-right) */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex flex-col items-start gap-2.5 px-4 md:flex-row md:items-end md:justify-between md:gap-3"
        style={
          {
            '--map-top-clearance': `${hudTopPx ?? (activeFault ? 132 : 76)}px`,
          } as CSSProperties
        }
      >
        <div
          className={cn(
            'order-1 flex flex-col-reverse items-start gap-2.5 md:flex-row md:items-end md:gap-3',
            openNavId !== null && 'hidden md:flex',
          )}
        >
          <MapLegend
            corridorCount={corridorMarkers.length}
            onResetView={handleResetView}
            onSelectClient={selectClient}
            onSelectSensor={handleJumpToSensor}
            selectedClient={selectedClient}
            sensors={sensorsGeojson.features}
            summaries={clientSummaries}
            totalSensors={totalSensors}
          />
          <SensorInspector
            clientSummary={selectedClientSummary}
            isClientIsolated={selectedClient !== null}
            onCloseSensor={() => selectSensor(null)}
            onIsolateClient={selectClient}
            sensor={selectedSensorFeature}
          />
        </div>

        {mapMode === 'online' && (
          <span className="pointer-events-auto order-3 self-end rounded-md border border-border/60 bg-card/85 px-2 py-0.5 text-xs text-muted-foreground backdrop-blur-sm md:order-2">
            © CARTO · © OpenStreetMap
          </span>
        )}

        <div className="pointer-events-auto order-2 ml-auto max-w-full self-end md:order-3">
          <ExpandableNavbar
            actions={
              <SmoothButton
                aria-label="Reset camera to San Diego"
                className="h-10 rounded-xl px-2.5 text-sm font-medium text-foreground hover:bg-muted/80 sm:px-3"
                onClick={handleResetView}
                title="Reset camera to San Diego"
                type="button"
                variant="ghost"
              >
                <RotateCcw className="h-4 w-4 text-brand" />
                <span>Reset View</span>
              </SmoothButton>
            }
            ariaLabel="Map view controls"
            expandDirection="up"
            items={navItems}
            onOpenChange={setOpenNavId}
            openId={openNavId}
            openOnHover={false}
            width={480}
          />
        </div>
      </div>
    </div>
  );
}
