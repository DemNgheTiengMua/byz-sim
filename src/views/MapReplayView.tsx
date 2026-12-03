import { useEffect, useMemo, useRef, useState } from 'react';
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
  RotateCcw,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { MapLayersPopover } from '@/components/map/MapLayersPopover';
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
        latestRef.current.selectClient(null);
        return;
      }

      const sensorHit = hits.find((h) => h.layer?.id === 'sensor-points-layer');
      if (sensorHit?.properties) {
        latestRef.current.selectSensor(String(sensorHit.properties.id ?? ''));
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
          ? 'bg-[#090d16]/92 text-[#f3f4f6] hover:bg-[#111827]'
          : 'bg-white/95 text-[#0f172a] hover:bg-[#f8fafc]',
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
      if (selectedSensorId !== null) {
        selectSensor(null);
      } else if (selectedClient !== null) {
        selectClient(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, selectedSensorId, selectedClient, selectSensor, selectClient]);

  const handleJumpToSensor = (sensorId: string) => {
    selectSensor(sensorId);
    const feat = sensorsGeojson?.features.find(
      (f) => String(f.properties.id) === String(sensorId),
    );
    const map = mapInstanceRef.current as unknown as {
      getZoom?: () => number;
      easeTo?: (opts: { center: [number, number]; zoom: number; duration: number }) => void;
    } | null;
    if (feat && map?.easeTo) {
      const currentZoom = typeof map.getZoom === 'function' ? map.getZoom() : SAN_DIEGO_VIEW.zoom;
      map.easeTo({
        center: feat.geometry.coordinates,
        zoom: Math.max(currentZoom, 12.2),
        duration: 480,
      });
    }
  };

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

      {/* Top HUD Overlays (dynamically cleared below TopNav and active FaultBanner) */}
      <div
        className={cn(
          'pointer-events-none absolute inset-x-0 z-20 flex flex-wrap items-start justify-between gap-2 px-3 transition-all sm:gap-3 sm:px-5',
          hudTopPx === null && (activeFault ? 'top-[196px] md:top-[132px]' : 'top-[140px] md:top-[76px]'),
        )}
        style={hudTopPx !== null ? { top: `${hudTopPx}px` } : undefined}
      >
        {/* Top-left Status & Mode Chip */}
        <div className="pointer-events-auto flex max-w-full flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/80 bg-card/90 px-3 py-1.5 text-xs shadow-lg backdrop-blur-md sm:gap-2.5 sm:px-3.5 sm:py-2">
            <span className="font-semibold text-foreground">
              San Diego<span className="hidden sm:inline"> PeMS Network</span>
            </span>
            <span className="font-mono text-muted-foreground tabular-nums">
              {totalSensors.toLocaleString()} Sensors · {clientSummaries.length} Clients
              <span className="hidden sm:inline"> · {corridorMarkers.length} Corridors</span>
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
              <button
                aria-label="Dismiss offline notice"
                className="ml-1 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={dismissAutoOfflineReason}
                type="button"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Top-right Map Control Strip (distilled to <= 3 primary controls) */}
        <div
          aria-label="Map view controls"
          className="pointer-events-auto flex items-center gap-1.5"
        >
          <MapLayersPopover
            cartoStyle={cartoStyle}
            mapMode={mapMode}
            onSetCartoStyle={setCartoStyle}
            onSetPitch25D={setPitch25D}
            onSetShowFlowPillars={setShowFlowPillars}
            pitch25D={pitch25D}
            showFlowPillars={showFlowPillars}
            theme={theme}
          />

          <PartitionsPopover partitions={partitionsCompare} />

          <button
            aria-label="Reset camera to San Diego"
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border/80 bg-card/90 px-2.5 text-xs font-medium text-foreground shadow-sm backdrop-blur-md hover:bg-muted/80"
            onClick={handleResetView}
            title="Reset camera to San Diego"
            type="button"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset View
          </button>
        </div>
      </div>

      {/* Bottom Overlays: Collapsible Client Legend (left) + Spatial Inspector (right, clear of NavigationControl on mobile) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex flex-col items-start gap-2.5 px-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-3 sm:px-5">
        <div className="ml-11">
          <MapLegend
            corridorCount={corridorMarkers.length}
            onSelectClient={selectClient}
            onSelectSensor={handleJumpToSensor}
            selectedClient={selectedClient}
            sensors={sensorsGeojson.features}
            summaries={clientSummaries}
            totalSensors={totalSensors}
          />
        </div>

        <div className="ml-11 sm:ml-0 flex flex-col items-end gap-1.5">
          <SensorInspector
            clientSummary={selectedClientSummary}
            isClientIsolated={selectedClient !== null}
            onCloseSensor={() => selectSensor(null)}
            onIsolateClient={selectClient}
            sensor={selectedSensorFeature}
          />
          {mapMode === 'online' && (
            <span className="pointer-events-auto rounded-md border border-border/60 bg-card/85 px-2 py-0.5 text-xs text-muted-foreground backdrop-blur-sm">
              © CARTO · © OpenStreetMap
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
