import type {
  Feature,
  FeatureCollection,
  Geometry,
  LineString,
  Point,
  Polygon,
} from 'geojson';
import type { StyleSpecification } from 'maplibre-gl';
import offlineBasemapRaw from '@/assets/san_diego_basemap.geojson?raw';
import offlineCorridorsRaw from '@/assets/san_diego_corridors.geojson?raw';
import { getClientColor } from '@/core/constants';
import type {
  CartoBasemapStyle,
  CorridorStat,
  LocalGainLog,
  MapMode,
  SensorFeature,
  SensorsGeoJSON,
  ThemeMode,
} from '@/core/types';

export const SAN_DIEGO_VIEW = {
  center: [-117.15, 32.91] as [number, number],
  zoom: 9.65,
  pitch25D: 45,
  pitch2D: 0,
  bearing: -10,
};

export const SAN_DIEGO_INTRO_GROUND_VIEW = {
  center: [-117.15, 32.76] as [number, number],
  zoom: 12.6,
  pitch25D: 62,
  pitch2D: 0,
  bearing: -22,
};

export const CARTO_TILES: Record<ThemeMode, string[]> = {
  dark: [
    'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
    'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
    'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
  ],
  light: [
    'https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png',
    'https://b.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png',
    'https://c.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png',
  ],
};

/** Resolves Carto raster tile templates with optional VITE_CARTO_API_KEY authentication. */
export function getCartoRasterTiles(
  theme: ThemeMode,
  cartoStyle: CartoBasemapStyle = 'auto',
  apiKey?: string,
): string[] {
  const layer =
    cartoStyle === 'voyager' ? 'voyager' : theme === 'dark' ? 'dark_all' : 'light_all';
  const resolvedKey = (
    apiKey ??
    (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_CARTO_API_KEY ??
    ''
  ).trim();

  if (resolvedKey) {
    return [
      `https://basemaps.cartocdn.com/rastertiles/${layer}/{z}/{x}/{y}@2x.png?key=${encodeURIComponent(resolvedKey)}`,
    ];
  }

  if (cartoStyle === 'voyager') {
    return [
      'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
      'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
      'https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
    ];
  }
  return CARTO_TILES[theme];
}

const SAN_DIEGO_PREWARM_BOUNDS = {
  minLng: -117.42,
  maxLng: -116.85,
  minLat: 32.52,
  maxLat: 33.24,
} as const;

function lngLatToTileXY(lng: number, lat: number, zoom: number): [number, number] {
  const n = 2 ** zoom;
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  );
  return [x, y];
}

/** Returns overview Carto raster tile URLs covering San Diego (z=8..11) for online HTTP cache pre-warming. */
export function getSanDiegoOverviewTileUrls(
  theme: ThemeMode,
  cartoStyle: CartoBasemapStyle = 'auto',
  apiKey?: string,
  zooms: readonly number[] = [8, 9, 10, 11],
): string[] {
  const templates = getCartoRasterTiles(theme, cartoStyle, apiKey);
  if (templates.length === 0) return [];
  const urls: string[] = [];
  let idx = 0;

  for (const z of zooms) {
    const [minX, minY] = lngLatToTileXY(
      SAN_DIEGO_PREWARM_BOUNDS.minLng,
      SAN_DIEGO_PREWARM_BOUNDS.maxLat,
      z,
    );
    const [maxX, maxY] = lngLatToTileXY(
      SAN_DIEGO_PREWARM_BOUNDS.maxLng,
      SAN_DIEGO_PREWARM_BOUNDS.minLat,
      z,
    );
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        const template = templates[idx % templates.length];
        idx += 1;
        urls.push(
          template
            .replace('{z}', String(z))
            .replace('{x}', String(x))
            .replace('{y}', String(y)),
        );
      }
    }
  }
  return urls;
}

export interface MapClientSummary {
  client: string;
  color: string;
  sensorCount: number;
  meanDaytime2019: number;
  corridorNames: string[];
  localGain: number | null;
  maeGlobal: number | null;
  maeLocal: number | null;
}

export interface CorridorMarkerDatum {
  corridor: string;
  fwy: string;
  lat: number;
  lng: number;
  sensorCount: number;
  meanDaytime2019: number;
  client: string;
  color: string;
  isHighlighted: boolean;
  isDimmed: boolean;
}

export interface SensorPointProperties {
  id: string;
  fwy: string;
  client: string;
  lanes: number;
  id2: number;
  mean_daytime_2019: number;
  color: string;
  isHighlighted: boolean;
  isDimmed: boolean;
}

export interface CorridorLineProperties {
  fwy: string;
  client: string;
  color: string;
  sensorCount: number;
  isHighlighted: boolean;
  isDimmed: boolean;
}

export interface CorridorPillarProperties {
  fwy: string;
  client: string;
  color: string;
  height: number;
  meanDaytime2019: number;
  sensorCount: number;
  isHighlighted: boolean;
  isDimmed: boolean;
}

let cachedOfflineBasemap: FeatureCollection<Geometry, { layer?: string; name?: string }> | null = null;
let cachedOsmCorridors: Map<string, [number, number][]> | null = null;

/** Returns the bundled offline San Diego coastline, bay, land, and grid GeoJSON. */
export function getOfflineBasemapGeoJson(): FeatureCollection<
  Geometry,
  { layer?: string; name?: string }
> {
  if (!cachedOfflineBasemap) {
    cachedOfflineBasemap = JSON.parse(offlineBasemapRaw) as FeatureCollection<
      Geometry,
      { layer?: string; name?: string }
    >;
  }
  return cachedOfflineBasemap;
}

function getSanDiegoCorridorsByFwy(): Map<string, [number, number][]> {
  if (!cachedOsmCorridors) {
    const parsed = JSON.parse(offlineCorridorsRaw) as FeatureCollection<
      LineString,
      { fwy?: string }
    >;
    const map = new Map<string, [number, number][]>();
    for (const feat of parsed.features) {
      const fwy = feat.properties?.fwy;
      const coords = feat.geometry?.coordinates;
      if (fwy && Array.isArray(coords) && coords.length >= 2) {
        map.set(fwy, coords as [number, number][]);
      }
    }
    cachedOsmCorridors = map;
  }
  return cachedOsmCorridors;
}

function getFeatureClient(feature: SensorFeature): string {
  const raw = feature.properties?.client ?? feature.properties?.fwy ?? 'unknown';
  return String(raw);
}

function getFeatureCorridor(feature: SensorFeature): string {
  const raw = feature.properties?.fwy ?? feature.properties?.client ?? 'unknown';
  return String(raw);
}

/** Extracts sorted distinct Client identifiers from the uploaded Sensors GeoJSON. */
export function buildSortedClients(geojson: SensorsGeoJSON | null): string[] {
  if (!geojson?.features?.length) return [];
  const set = new Set<string>();
  for (const feature of geojson.features) {
    set.add(getFeatureClient(feature));
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

/** Aggregates sensor counts, mean daytime flow, corridors, and optional local_gain telemetry per Client. */
export function getClientSummary(
  geojson: SensorsGeoJSON | null,
  localGain?: LocalGainLog | null,
): MapClientSummary[] {
  if (!geojson?.features?.length) return [];

  const sortedClients = buildSortedClients(geojson);
  const gainByClient = new Map<
    string,
    { gain: number; maeGlobal: number; maeLocal: number }
  >();
  if (localGain?.per_client) {
    for (const item of localGain.per_client) {
      gainByClient.set(item.client, {
        gain: item.gain,
        maeGlobal: item.mae_global,
        maeLocal: item.mae_local,
      });
    }
  }

  const accum = new Map<
    string,
    { count: number; sumFlow: number; flowCount: number; corridors: Set<string> }
  >();

  for (const feature of geojson.features) {
    const client = getFeatureClient(feature);
    const fwy = getFeatureCorridor(feature);
    let bucket = accum.get(client);
    if (!bucket) {
      bucket = { count: 0, sumFlow: 0, flowCount: 0, corridors: new Set() };
      accum.set(client, bucket);
    }
    bucket.count += 1;
    bucket.corridors.add(fwy);
    const flow = feature.properties?.mean_daytime_2019;
    if (typeof flow === 'number' && Number.isFinite(flow)) {
      bucket.sumFlow += flow;
      bucket.flowCount += 1;
    }
  }

  return sortedClients.map((client) => {
    const bucket = accum.get(client)!;
    const gainRow = gainByClient.get(client);
    return {
      client,
      color: getClientColor(client, sortedClients),
      sensorCount: bucket.count,
      meanDaytime2019: bucket.flowCount > 0 ? bucket.sumFlow / bucket.flowCount : 0,
      corridorNames: [...bucket.corridors].sort((a, b) => a.localeCompare(b)),
      localGain: gainRow ? gainRow.gain : null,
      maeGlobal: gainRow ? gainRow.maeGlobal : null,
      maeLocal: gainRow ? gainRow.maeLocal : null,
    };
  });
}

/** Enriches raw Sensors GeoJSON with Client palette color and selection highlight flags. */
export function buildSensorPointsGeoJson(
  geojson: SensorsGeoJSON | null,
  selectedClient: string | null = null,
): FeatureCollection<Point, SensorPointProperties> {
  if (!geojson?.features?.length) {
    return { type: 'FeatureCollection', features: [] };
  }
  const sortedClients = buildSortedClients(geojson);
  const hasSelection = selectedClient !== null;

  return {
    type: 'FeatureCollection',
    features: geojson.features.map((feature) => {
      const client = getFeatureClient(feature);
      const isMatch = !hasSelection || client === selectedClient;
      return {
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: feature.geometry.coordinates,
        },
        properties: {
          id: String(feature.properties.id ?? ''),
          fwy: getFeatureCorridor(feature),
          client,
          lanes: Number(feature.properties.lanes ?? 0),
          id2: Number(feature.properties.id2 ?? 0),
          mean_daytime_2019: Number(feature.properties.mean_daytime_2019 ?? 0),
          color: getClientColor(client, sortedClients),
          isHighlighted: isMatch,
          isDimmed: hasSelection && !isMatch,
        },
      };
    }),
  };
}

const DEG_TO_RAD = Math.PI / 180;
const EARTH_RADIUS_M = 6371000;

function haversineMeters(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLng = (lng2 - lng1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

function pointToPolylineMeters(px: number, py: number, coords: [number, number][]): number {
  const cosLat = Math.cos(py * DEG_TO_RAD);
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < coords.length - 1; i++) {
    const [ax, ay] = coords[i];
    const [bx, by] = coords[i + 1];
    const dx = (bx - ax) * cosLat;
    const dy = by - ay;
    const denom = dx * dx + dy * dy;
    const t =
      denom < 1e-18
        ? 0
        : Math.max(0, Math.min(1, ((px - ax) * cosLat * dx + (py - ay) * dy) / denom));
    const d = haversineMeters(px, py, ax + t * (bx - ax), ay + t * (by - ay));
    if (d < best) best = d;
  }
  return best;
}

/** Returns bundled OSM-verified centerline coordinates only if every uploaded sensor matches the San Diego geometry. */
function findVerifiedOsmCorridorCoords(
  fwy: string,
  group: SensorFeature[],
): [number, number][] | null {
  const candidate = getSanDiegoCorridorsByFwy().get(fwy);
  if (!candidate || candidate.length < 2) return null;
  for (const s of group) {
    const [px, py] = s.geometry.coordinates;
    if (pointToPolylineMeters(px, py, candidate) > 120) {
      return null;
    }
  }
  return candidate;
}

/** Orders corridor points sequentially by nearest neighbor from the directional tail. */
function orderPointsNearestNeighbor(features: SensorFeature[], fwy: string): [number, number][] {
  if (features.length <= 2) {
    return features.map((f) => f.geometry.coordinates);
  }
  const suffix = fwy.split('-').pop()?.toUpperCase();
  let startIdx = 0;
  for (let i = 1; i < features.length; i++) {
    const [lng, lat] = features[i].geometry.coordinates;
    const [bLng, bLat] = features[startIdx].geometry.coordinates;
    const isEarlier =
      suffix === 'N'
        ? lat < bLat
        : suffix === 'S'
          ? lat > bLat
          : suffix === 'E'
            ? lng < bLng
            : suffix === 'W'
              ? lng > bLng
              : lng + lat < bLng + bLat;
    if (isEarlier) startIdx = i;
  }

  const visited = new Uint8Array(features.length);
  visited[startIdx] = 1;
  const ordered: [number, number][] = [features[startIdx].geometry.coordinates];

  for (let step = 1; step < features.length; step++) {
    const [curLng, curLat] = ordered[ordered.length - 1];
    let bestIdx = -1;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < features.length; i++) {
      if (visited[i]) continue;
      const [nLng, nLat] = features[i].geometry.coordinates;
      const d = haversineMeters(curLng, curLat, nLng, nLat);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;
    visited[bestIdx] = 1;
    ordered.push(features[bestIdx].geometry.coordinates);
  }
  return ordered;
}

function groupSensorsByCorridor(geojson: SensorsGeoJSON): [string, SensorFeature[]][] {
  const byCorridor = new Map<string, SensorFeature[]>();
  for (const feature of geojson.features) {
    const fwy = getFeatureCorridor(feature);
    const list = byCorridor.get(fwy);
    if (list) list.push(feature);
    else byCorridor.set(fwy, [feature]);
  }
  return [...byCorridor.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

/** Builds ordered LineString ribbons for every highway Corridor in the uploaded GeoJSON. */
export function buildCorridorPolylines(
  geojson: SensorsGeoJSON | null,
  selectedClient: string | null = null,
): FeatureCollection<LineString, CorridorLineProperties> {
  if (!geojson?.features?.length) {
    return { type: 'FeatureCollection', features: [] };
  }
  const sortedClients = buildSortedClients(geojson);
  const groupedCorridors = groupSensorsByCorridor(geojson);

  const hasSelection = selectedClient !== null;
  const features: Feature<LineString, CorridorLineProperties>[] = [];

  for (const [fwy, group] of groupedCorridors) {
    if (group.length === 0) continue;
    const client = getFeatureClient(group[0]);
    const isMatch = !hasSelection || group.some((f) => getFeatureClient(f) === selectedClient);
    const coordinates =
      group.length === 1
        ? [group[0].geometry.coordinates, group[0].geometry.coordinates]
        : (findVerifiedOsmCorridorCoords(fwy, group) ?? orderPointsNearestNeighbor(group, fwy));
    features.push({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates,
      },
      properties: {
        fwy,
        client,
        color: getClientColor(client, sortedClients),
        sensorCount: group.length,
        isHighlighted: isMatch,
        isDimmed: hasSelection && !isMatch,
      },
    });
  }

  return { type: 'FeatureCollection', features };
}

/** Computes Corridor centroids & stats from corridor_stats.json when available, else from sensor points. */
export function buildCorridorMarkers(
  geojson: SensorsGeoJSON | null,
  corridorStats: CorridorStat[] | null = null,
  selectedClient: string | null = null,
): CorridorMarkerDatum[] {
  if (!geojson?.features?.length) return [];

  const sortedClients = buildSortedClients(geojson);
  const statsMap = new Map<string, CorridorStat>();
  if (corridorStats?.length) {
    for (const row of corridorStats) {
      statsMap.set(row.Fwy, row);
    }
  }

  const groupedCorridors = groupSensorsByCorridor(geojson);
  const hasSelection = selectedClient !== null;
  const markers: CorridorMarkerDatum[] = [];

  for (const [fwy, group] of groupedCorridors) {
    const stat = statsMap.get(fwy);
    const client = getFeatureClient(group[0]);
    const isMatch = !hasSelection || group.some((f) => getFeatureClient(f) === selectedClient);

    let sumLng = 0;
    let sumLat = 0;
    let sumFlow = 0;
    let flowCount = 0;
    for (const f of group) {
      sumLng += f.geometry.coordinates[0];
      sumLat += f.geometry.coordinates[1];
      const flow = f.properties.mean_daytime_2019;
      if (typeof flow === 'number' && Number.isFinite(flow)) {
        sumFlow += flow;
        flowCount += 1;
      }
    }

    const lng = stat?.lng ?? sumLng / group.length;
    const lat = stat?.lat ?? sumLat / group.length;
    const meanDaytime2019 =
      stat?.mean_daytime_2019 ?? (flowCount > 0 ? sumFlow / flowCount : 0);

    markers.push({
      corridor: fwy,
      fwy,
      lat,
      lng,
      sensorCount: stat?.n ?? group.length,
      meanDaytime2019,
      client,
      color: getClientColor(client, sortedClients),
      isHighlighted: isMatch,
      isDimmed: hasSelection && !isMatch,
    });
  }

  return markers;
}

/** Builds octagonal Polygon footprints around each Corridor centroid for 2.5D fill-extrusion flow pillars. */
export function buildCorridorPillarsGeoJson(
  markers: CorridorMarkerDatum[],
  selectedClient: string | null = null,
): FeatureCollection<Polygon, CorridorPillarProperties> {
  const hasSelection = selectedClient !== null;
  const sides = 8;
  const radiusLng = 0.0024;
  const radiusLat = 0.0020;

  return {
    type: 'FeatureCollection',
    features: markers.map((m) => {
      const ring: [number, number][] = [];
      for (let i = 0; i < sides; i++) {
        const angle = (i / sides) * Math.PI * 2;
        ring.push([
          Number((m.lng + Math.cos(angle) * radiusLng).toFixed(6)),
          Number((m.lat + Math.sin(angle) * radiusLat).toFixed(6)),
        ]);
      }
      ring.push([...ring[0]] as [number, number]);

      const isMatch = !hasSelection || m.isHighlighted;
      return {
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [ring],
        },
        properties: {
          fwy: m.fwy,
          client: m.client,
          color: m.color,
          height: Math.max(180, Math.round(m.meanDaytime2019 * 4.5)),
          meanDaytime2019: m.meanDaytime2019,
          sensorCount: m.sensorCount,
          isHighlighted: isMatch,
          isDimmed: hasSelection && !isMatch,
        },
      };
    }),
  };
}

export interface MapStyleInput {
  mapMode: MapMode;
  theme: ThemeMode;
  cartoStyle?: CartoBasemapStyle;
  cartoApiKey?: string;
  basemapGeoJson: FeatureCollection<Geometry, { layer?: string; name?: string }>;
  sensorsGeoJson: FeatureCollection<Point, SensorPointProperties>;
  corridorPolylinesGeoJson: FeatureCollection<LineString, CorridorLineProperties>;
  corridorPillarsGeoJson: FeatureCollection<Polygon, CorridorPillarProperties>;
  showFlowPillars?: boolean;
}

/** Builds a MapLibre StyleSpecification with zero glyphs/sprites and zero remote requests in offline mode. */
export function buildMapStyleSpec({
  mapMode,
  theme,
  cartoStyle = 'auto',
  cartoApiKey,
  basemapGeoJson,
  sensorsGeoJson,
  corridorPolylinesGeoJson,
  corridorPillarsGeoJson,
  showFlowPillars = true,
}: MapStyleInput): StyleSpecification {
  const isDark = theme === 'dark';

  const palette = isDark
    ? {
        bg: '#060c18',
        ocean: '#060c18',
        land: '#131b2c',
        coastline: '#3b5880',
        grid: '#1d283d',
        halo: '#05070c',
      }
    : {
        bg: '#dbeafe',
        ocean: '#dbeafe',
        land: '#f8fafc',
        coastline: '#64748b',
        grid: '#e2e8f0',
        halo: '#ffffff',
      };

  const sources: StyleSpecification['sources'] = {
    'corridor-lines': {
      type: 'geojson',
      data: corridorPolylinesGeoJson,
    },
    'corridor-pillars': {
      type: 'geojson',
      data: corridorPillarsGeoJson,
    },
    'sensor-points': {
      type: 'geojson',
      data: sensorsGeoJson,
    },
  };

  const layers: StyleSpecification['layers'] = [
    {
      id: 'map-background',
      type: 'background',
      paint: {
        'background-color': palette.bg,
      },
    },
  ];

  if (mapMode === 'offline') {
    sources['basemap-vector'] = {
      type: 'geojson',
      data: basemapGeoJson,
    };
    layers.push(
      {
        id: 'basemap-land',
        type: 'fill',
        source: 'basemap-vector',
        filter: ['==', ['get', 'layer'], 'land'],
        paint: {
          'fill-color': palette.land,
        },
      },
      {
        id: 'basemap-ocean',
        type: 'fill',
        source: 'basemap-vector',
        filter: ['==', ['get', 'layer'], 'ocean'],
        paint: {
          'fill-color': palette.ocean,
        },
      },
      {
        id: 'basemap-grid',
        type: 'line',
        source: 'basemap-vector',
        filter: ['==', ['get', 'layer'], 'grid'],
        paint: {
          'line-color': palette.grid,
          'line-width': 0.8,
          'line-opacity': 0.65,
        },
      },
      {
        id: 'basemap-coastline',
        type: 'line',
        source: 'basemap-vector',
        filter: ['==', ['get', 'layer'], 'coastline'],
        paint: {
          'line-color': palette.coastline,
          'line-width': 1.5,
        },
      },
    );
  } else {
    sources['basemap-raster'] = {
      type: 'raster',
      tiles: getCartoRasterTiles(theme, cartoStyle, cartoApiKey),
      tileSize: 256,
      minzoom: 0,
      maxzoom: 18,
      attribution: '© CARTO © OpenStreetMap contributors',
    };
    layers.push({
      id: 'basemap-raster-layer',
      type: 'raster',
      source: 'basemap-raster',
      paint: {
        'raster-opacity': isDark ? 0.94 : 0.98,
        'raster-fade-duration': 240,
      },
    });
  }

  layers.push(
    {
      id: 'corridor-lines-glow',
      type: 'line',
      source: 'corridor-lines',
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['case', ['boolean', ['get', 'isHighlighted'], true], 6, 3],
        'line-opacity': ['case', ['boolean', ['get', 'isDimmed'], false], 0.08, 0.24],
      },
    },
    {
      id: 'corridor-lines-core',
      type: 'line',
      source: 'corridor-lines',
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['case', ['boolean', ['get', 'isHighlighted'], true], 2.6, 1.4],
        'line-opacity': ['case', ['boolean', ['get', 'isDimmed'], false], 0.16, 0.9],
      },
    },
    {
      id: 'corridor-pillars-extrusion',
      type: 'fill-extrusion',
      source: 'corridor-pillars',
      layout: {
        visibility: showFlowPillars ? 'visible' : 'none',
      },
      paint: {
        'fill-extrusion-color': ['get', 'color'],
        'fill-extrusion-height': ['get', 'height'],
        'fill-extrusion-base': 0,
        'fill-extrusion-opacity': ['case', ['boolean', ['get', 'isDimmed'], false], 0.08, 0.34],
      },
    },
    {
      id: 'sensor-points-layer',
      type: 'circle',
      source: 'sensor-points',
      paint: {
        'circle-color': ['get', 'color'],
        'circle-radius': [
          'interpolate',
          ['linear'],
          ['zoom'],
          8,
          ['case', ['boolean', ['get', 'isHighlighted'], true], 3.5, 2.2],
          12,
          ['case', ['boolean', ['get', 'isHighlighted'], true], 6.5, 3.8],
          15,
          ['case', ['boolean', ['get', 'isHighlighted'], true], 10.5, 6.0],
          17.5,
          ['case', ['boolean', ['get', 'isHighlighted'], true], 14.0, 8.0],
        ],
        'circle-stroke-width': [
          'interpolate',
          ['linear'],
          ['zoom'],
          8,
          ['case', ['boolean', ['get', 'isHighlighted'], true], 1.25, 0.5],
          15,
          ['case', ['boolean', ['get', 'isHighlighted'], true], 2.2, 0.8],
        ],
        'circle-stroke-color': palette.halo,
        'circle-opacity': ['case', ['boolean', ['get', 'isDimmed'], false], 0.15, 0.95],
      },
    },
    {
      id: 'sensor-hover-node',
      type: 'circle',
      source: 'sensor-points',
      filter: ['==', ['get', 'id'], ''],
      paint: {
        'circle-color': ['get', 'color'],
        'circle-radius': [
          'interpolate',
          ['linear'],
          ['zoom'],
          8,
          5.2,
          12,
          8.8,
          15,
          13.8,
          17.5,
          18.2,
        ],
        'circle-radius-transition': { duration: 150, delay: 0 },
        'circle-translate': [0, -4],
        'circle-translate-anchor': 'viewport',
        'circle-translate-transition': { duration: 150, delay: 0 },
        'circle-stroke-width': 2.2,
        'circle-stroke-color': isDark ? '#fdf8fb' : '#140d1c',
        'circle-opacity': 1,
      },
    },
    {
      id: 'sensor-selected-shadow',
      type: 'circle',
      source: 'sensor-points',
      filter: ['==', ['get', 'id'], ''],
      paint: {
        'circle-color': isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(20, 13, 28, 0.28)',
        'circle-blur': 0.75,
        'circle-radius': [
          'interpolate',
          ['linear'],
          ['zoom'],
          8,
          5.5,
          12,
          9.5,
          15,
          14.5,
          17.5,
          19,
        ],
        'circle-translate': [0, 3],
        'circle-translate-anchor': 'viewport',
        'circle-opacity': 0.9,
      },
    },
    {
      id: 'sensor-selected-node',
      type: 'circle',
      source: 'sensor-points',
      filter: ['==', ['get', 'id'], ''],
      paint: {
        'circle-color': ['get', 'color'],
        'circle-radius': [
          'interpolate',
          ['linear'],
          ['zoom'],
          8,
          5.6,
          12,
          9.6,
          15,
          15,
          17.5,
          19.8,
        ],
        'circle-translate': [0, -4],
        'circle-translate-anchor': 'viewport',
        'circle-stroke-width': 2.6,
        'circle-stroke-color': isDark ? '#ffffff' : '#140d1c',
        'circle-opacity': 1,
      },
    },
  );

  return {
    version: 8,
    sources,
    layers,
  };
}
