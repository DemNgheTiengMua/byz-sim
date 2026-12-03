import { useEffect, useMemo, useRef } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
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
  Globe,
  Layers,
  Moon,
  RotateCcw,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { MapLegend } from '@/components/map/MapLegend';
import { PartitionsPopover } from '@/components/map/PartitionsPopover';
import { SensorInspector } from '@/components/map/SensorInspector';
import {
  buildCorridorMarkers,
  buildCorridorPillarsGeoJson,
  buildCorridorPolylines,
  buildMapStyleSpec,
  buildSensorPointsGeoJson,
  getClientSummary,
  getOfflineBasemapGeoJson,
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

  const theme = useBenchStore((s) => s.theme);
  const mapMode = useBenchStore((s) => s.mapMode);
  const cartoStyle = useBenchStore((s) => s.cartoStyle);
  const pitch25D = useBenchStore((s) => s.pitch25D);
  const showFlowPillars = useBenchStore((s) => s.showFlowPillars);
  const selectedSensorId = useBenchStore((s) => s.selectedSensorId);
  const selectedClient = useBenchStore((s) => s.selectedClient);
  const mapAutoOfflineReason = useBenchStore((s) => s.mapAutoOfflineReason);

  const setTheme = useBenchStore((s) => s.setTheme);
  const setMapMode = useBenchStore((s) => s.setMapMode);
  const setCartoStyle = useBenchStore((s) => s.setCartoStyle);
  const setPitch25D = useBenchStore((s) => s.setPitch25D);
  const setShowFlowPillars = useBenchStore((s) => s.setShowFlowPillars);
  const selectSensor = useBenchStore((s) => s.selectSensor);
  const selectClient = useBenchStore((s) => s.selectClient);
  const triggerAutoOfflineFallback = useBenchStore((s) => s.triggerAutoOfflineFallback);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const appliedStyleKeyRef = useRef<string | null>(null);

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
    selectedClient,
    showFlowPillars,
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
      selectedClient,
      showFlowPillars,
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

    const map = new MapLibreMap({
      container,
      style: initialStyle,
      center: SAN_DIEGO_VIEW.center,
      zoom: SAN_DIEGO_VIEW.zoom,
      pitch: pitch25D ? SAN_DIEGO_VIEW.pitch25D : SAN_DIEGO_VIEW.pitch2D,
      bearing: SAN_DIEGO_VIEW.bearing,
      attributionControl: false,
    });

    map.addControl(new NavigationControl({ visualizePitch: true }), 'bottom-left');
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
      } catch {
        // Layer may still be initializing before style completes
      }
    };

    map.on('style.load', syncLatestSources);

    map.on('click', (event: MapMouseEvent) => {
      const mapAny = map as unknown as {
        queryRenderedFeatures?: (
          point: unknown,
          opts: { layers: string[] },
        ) => Array<{
          layer?: { id?: string };
          properties?: Record<string, unknown>;
        }>;
      };
      if (typeof mapAny.queryRenderedFeatures !== 'function') return;

      const hits = mapAny.queryRenderedFeatures(event.point, {
        layers: ['sensor-points-layer', 'corridor-lines-core'],
      });
      if (!hits.length) {
        latestRef.current.selectSensor(null);
        return;
      }

      const sensorHit = hits.find((h) => h.layer?.id === 'sensor-points-layer');
      if (sensorHit?.properties) {
        latestRef.current.selectSensor(
          String(sensorHit.properties.id ?? ''),
          String(sensorHit.properties.client ?? ''),
          String(sensorHit.properties.fwy ?? ''),
        );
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
    map.on('mouseenter', 'sensor-points-layer', () => setCursor('pointer'));
    map.on('mouseleave', 'sensor-points-layer', () => setCursor(''));
    map.on('mouseenter', 'corridor-lines-core', () => setCursor('pointer'));
    map.on('mouseleave', 'corridor-lines-core', () => setCursor(''));

    map.on('error', (evt: ErrorEvent) => {
      if (latestRef.current.mapMode !== 'online') return;
      const errEvt = evt as { sourceId?: string; tile?: unknown };
      if (errEvt.sourceId === 'basemap-raster' || 'tile' in errEvt) {
        latestRef.current.triggerAutoOfflineFallback(
          'Online tiles unreachable: switched to Offline Vector mode',
        );
      }
    });

    const handleBrowserOffline = () => {
      if (latestRef.current.mapMode === 'online') {
        latestRef.current.triggerAutoOfflineFallback(
          'Connection lost: switched to Offline Vector mode',
        );
      }
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      handleBrowserOffline();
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

  // Sync style switches (Online/Offline x Dark/Light) OR fast GeoJSON data updates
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

    if (!map.isStyleLoaded()) return;
    (map.getSource('sensor-points') as GeoJSONSource | undefined)?.setData(sensorPointsGeoJson);
    (map.getSource('corridor-lines') as GeoJSONSource | undefined)?.setData(
      corridorPolylinesGeoJson,
    );
    (map.getSource('corridor-pillars') as GeoJSONSource | undefined)?.setData(
      corridorPillarsGeoJson,
    );
    try {
      map.setLayoutProperty(
        'corridor-pillars-extrusion',
        'visibility',
        showFlowPillars ? 'visible' : 'none',
      );
    } catch {
      // Layer not registered yet while style swaps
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

  // Render local HTML highway labels via MapLibre Marker (zero remote glyphs required)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    for (const oldMarker of markersRef.current) {
      oldMarker.remove();
    }
    markersRef.current = [];

    for (const m of corridorMarkers) {
      const badge = document.createElement('button');
      badge.type = 'button';
      badge.textContent = m.fwy;
      badge.title = `${m.fwy} (${m.sensorCount} Sensors · mean flow ${m.meanDaytime2019.toFixed(1)})`;
      badge.className = cn(
        'cursor-pointer rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-tight shadow-sm transition-opacity',
        theme === 'dark'
          ? 'bg-zinc-950/88 text-zinc-100 hover:bg-zinc-900'
          : 'bg-white/92 text-zinc-900 hover:bg-zinc-50',
        m.isDimmed ? 'opacity-30' : 'opacity-95',
      );
      badge.style.borderColor = m.color;
      badge.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const curr = latestRef.current.selectedClient;
        latestRef.current.selectClient(curr === m.client ? null : m.client);
      });

      const isPrimaryDir = m.fwy.endsWith('-N') || m.fwy.endsWith('-E');
      const offset: [number, number] = isPrimaryDir ? [0, -11] : [0, 11];
      const marker = new Marker({ element: badge, anchor: 'center', offset })
        .setLngLat([m.lng, m.lat])
        .addTo(map);
      markersRef.current.push(marker);
    }
  }, [corridorMarkers, theme]);

  const handleResetView = () => {
    mapInstanceRef.current?.easeTo({
      center: SAN_DIEGO_VIEW.center,
      zoom: SAN_DIEGO_VIEW.zoom,
      pitch: pitch25D ? SAN_DIEGO_VIEW.pitch25D : SAN_DIEGO_VIEW.pitch2D,
      bearing: SAN_DIEGO_VIEW.bearing,
      duration: 500,
    });
  };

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

      {/* Top HUD Overlays (below wrapped TopNav and FaultBanner clearance) */}
      <div
        className={cn(
          'pointer-events-none absolute inset-x-0 z-20 flex flex-wrap items-start justify-between gap-3 px-4 transition-all sm:px-5',
          activeFault ? 'top-[196px] md:top-[132px]' : 'top-[140px] md:top-[76px]',
        )}
      >
        {/* Top-left Status & Mode Chip */}
        <div className="pointer-events-auto flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-border/80 bg-card/90 px-3.5 py-2 text-xs shadow-lg backdrop-blur-md">
            <span className="font-semibold text-foreground">San Diego PeMS Network</span>
            <span className="font-mono text-muted-foreground tabular-nums">
              {totalSensors.toLocaleString()} Sensors · {clientSummaries.length} Clients ·{' '}
              {corridorMarkers.length} Corridors
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium',
                mapMode === 'offline'
                  ? 'bg-emerald-500/15 text-green-ink'
                  : 'bg-brand/12 text-brand',
              )}
            >
              {mapMode === 'offline' ? (
                <>
                  <WifiOff className="h-3 w-3" />
                  Offline Vector
                </>
              ) : (
                <>
                  <Wifi className="h-3 w-3" />
                  Online Carto
                </>
              )}
            </span>
          </div>

          {mapAutoOfflineReason && (
            <div
              className="flex items-center gap-2 rounded-lg border border-amber/40 bg-amber/12 px-3 py-1.5 text-xs text-amber-ink shadow-md backdrop-blur-md"
              role="status"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-ink" />
              <span className="font-medium text-foreground">{mapAutoOfflineReason}</span>
            </div>
          )}
        </div>

        {/* Top-right Map Control Strip */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <button
            aria-pressed={pitch25D}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border/80 bg-card/90 px-2.5 text-xs font-medium text-foreground shadow-sm backdrop-blur-md hover:bg-muted/80"
            onClick={() => setPitch25D(!pitch25D)}
            type="button"
          >
            <Compass className="h-3.5 w-3.5 text-brand" />
            {pitch25D ? '2.5D (45°)' : '2D (0°)'}
          </button>

          <button
            aria-pressed={showFlowPillars}
            className={cn(
              'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border/80 px-2.5 text-xs font-medium shadow-sm backdrop-blur-md hover:bg-muted/80',
              showFlowPillars
                ? 'bg-card/90 text-foreground'
                : 'bg-card/70 text-muted-foreground',
            )}
            onClick={() => setShowFlowPillars(!showFlowPillars)}
            type="button"
          >
            <Layers className="h-3.5 w-3.5 text-brand" />
            Flow Pillars
          </button>

          <button
            aria-pressed={mapMode === 'offline'}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border/80 bg-card/90 px-2.5 text-xs font-medium text-foreground shadow-sm backdrop-blur-md hover:bg-muted/80"
            onClick={() => setMapMode(mapMode === 'online' ? 'offline' : 'online')}
            type="button"
          >
            {mapMode === 'offline' ? (
              <>
                <WifiOff className="h-3.5 w-3.5 text-green-ink" />
                Offline Vector
              </>
            ) : (
              <>
                <Wifi className="h-3.5 w-3.5 text-brand" />
                Online Carto
              </>
            )}
          </button>

          {mapMode === 'online' && (
            <button
              aria-pressed={cartoStyle === 'voyager'}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border/80 bg-card/90 px-2.5 text-xs font-medium text-foreground shadow-sm backdrop-blur-md hover:bg-muted/80"
              onClick={() => setCartoStyle(cartoStyle === 'voyager' ? 'auto' : 'voyager')}
              title="Toggle Carto Dark Matter / Positron vs Voyager raster basemap"
              type="button"
            >
              <Globe className="h-3.5 w-3.5 text-brand" />
              {cartoStyle === 'voyager' ? 'Voyager' : theme === 'dark' ? 'Dark Matter' : 'Positron'}
            </button>
          )}

          <button
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border/80 bg-card/90 px-2.5 text-xs font-medium text-foreground shadow-sm backdrop-blur-md hover:bg-muted/80"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            type="button"
          >
            {theme === 'dark' ? (
              <>
                <Moon className="h-3.5 w-3.5 text-brand" />
                Dark
              </>
            ) : (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-ink" />
                Light
              </>
            )}
          </button>

          <PartitionsPopover partitions={partitionsCompare} />

          <button
            aria-label="Reset camera to San Diego"
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border/80 bg-card/90 px-2.5 text-xs font-medium text-foreground shadow-sm backdrop-blur-md hover:bg-muted/80"
            onClick={handleResetView}
            type="button"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* Bottom Overlays: Collapsible Client Legend (left) + Spatial Inspector (above DrawerDockHandle) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex flex-wrap items-end justify-between gap-3 px-4 sm:px-5">
        <div className="ml-10">
          <MapLegend
            corridorCount={corridorMarkers.length}
            onSelectClient={selectClient}
            selectedClient={selectedClient}
            summaries={clientSummaries}
            totalSensors={totalSensors}
          />
        </div>

        <div className="mb-16">
          <SensorInspector
            clientSummary={selectedClientSummary}
            isClientIsolated={selectedClient !== null}
            onCloseSensor={() => selectSensor(null)}
            onIsolateClient={selectClient}
            sensor={selectedSensorFeature}
          />
        </div>
      </div>
    </div>
  );
}
