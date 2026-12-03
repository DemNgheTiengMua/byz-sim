import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildCorridorMarkers,
  buildCorridorPillarsGeoJson,
  buildCorridorPolylines,
  buildMapStyleSpec,
  buildSensorPointsGeoJson,
  buildSortedClients,
  getCartoRasterTiles,
  getClientSummary,
  getOfflineBasemapGeoJson,
  getSanDiegoOverviewTileUrls,
} from '@/core/mapData';
import type { CorridorStat, LocalGainLog, SensorsGeoJSON } from '@/core/types';

const WORKSPACE_ROOT = path.resolve(__dirname, '../../..');
const GEO_PATH = path.join(WORKSPACE_ROOT, 'H_du_lieu', 'sensors_PA.geojson');
const CORRIDOR_PATH = path.join(WORKSPACE_ROOT, 'H_du_lieu', 'corridor_stats.json');

function loadSensorsFixture(): SensorsGeoJSON {
  return JSON.parse(fs.readFileSync(GEO_PATH, 'utf-8')) as SensorsGeoJSON;
}

function loadCorridorStatsFixture(): CorridorStat[] {
  return JSON.parse(fs.readFileSync(CORRIDOR_PATH, 'utf-8')) as CorridorStat[];
}

function hexToHueDegrees(hex: string): number {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return (h / 6) * 360;
}

describe('Map Data Transforms (TDD Seam 1)', () => {
  it('T9: renders 716 sensors in 22 distinct non-red Client colors along 26 Corridors and isolates I5-N (95 sensors)', () => {
    const geojson = loadSensorsFixture();
    const corridorStats = loadCorridorStatsFixture();
    const sortedClients = buildSortedClients(geojson);

    expect(sortedClients).toHaveLength(22);

    const syntheticLocalGain: LocalGainLog = {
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

    const summaries = getClientSummary(geojson, syntheticLocalGain);
    expect(summaries).toHaveLength(22);

    const uniqueColors = new Set(summaries.map((s) => s.color));
    expect(uniqueColors.size).toBe(22);

    // Zero-Red Client Palette invariant: no client hue in [340, 360] or [0, 20]
    for (const s of summaries) {
      const hue = hexToHueDegrees(s.color);
      const isCrimson = hue >= 340 || hue <= 20;
      expect(isCrimson).toBe(false);
    }

    const i5n = summaries.find((s) => s.client === 'I5-N');
    expect(i5n).toBeDefined();
    expect(i5n?.sensorCount).toBe(95);
    expect(i5n?.localGain).toBeCloseTo(12.8, 3);
    expect(i5n?.maeGlobal).toBeCloseTo(31.2, 3);
    expect(i5n?.maeLocal).toBeCloseTo(18.4, 3);

    const sensorPoints = buildSensorPointsGeoJson(geojson, 'I5-N');
    expect(sensorPoints.features).toHaveLength(716);
    const highlighted = sensorPoints.features.filter((f) => f.properties.isHighlighted === true);
    const dimmed = sensorPoints.features.filter((f) => f.properties.isDimmed === true);
    expect(highlighted).toHaveLength(95);
    expect(dimmed).toHaveLength(716 - 95);

    const polylines = buildCorridorPolylines(geojson, 'I5-N');
    expect(polylines.features).toHaveLength(26);
    for (const line of polylines.features) {
      expect(line.geometry.coordinates.length).toBeGreaterThanOrEqual(2);
    }

    const markersWithStats = buildCorridorMarkers(geojson, corridorStats, 'I5-N');
    const markersFallback = buildCorridorMarkers(geojson, null, 'I5-N');
    expect(markersWithStats).toHaveLength(26);
    expect(markersFallback).toHaveLength(26);

    const pillars = buildCorridorPillarsGeoJson(markersWithStats, 'I5-N');
    expect(pillars.features).toHaveLength(26);
    for (const poly of pillars.features) {
      const ring = poly.geometry.coordinates[0];
      expect(ring.length).toBeGreaterThanOrEqual(4);
      expect(ring[0]).toEqual(ring[ring.length - 1]);
      expect(poly.properties.height).toBeGreaterThan(0);
    }
  });

  it('T11 / N2: Offline style contains ZERO remote http/https URLs, glyphs, or sprites, while Online uses Carto dark/light', () => {
    const geojson = loadSensorsFixture();
    const basemap = getOfflineBasemapGeoJson();
    expect(basemap.features.some((f) => f.properties?.layer === 'land')).toBe(true);
    expect(basemap.features.some((f) => f.properties?.layer === 'coastline')).toBe(true);

    const sensorsGeoJson = buildSensorPointsGeoJson(geojson, null);
    const corridorPolylinesGeoJson = buildCorridorPolylines(geojson, null);
    const markers = buildCorridorMarkers(geojson, null, null);
    const corridorPillarsGeoJson = buildCorridorPillarsGeoJson(markers, null);

    for (const theme of ['dark', 'light'] as const) {
      const offlineStyle = buildMapStyleSpec({
        mapMode: 'offline',
        theme,
        basemapGeoJson: basemap,
        sensorsGeoJson,
        corridorPolylinesGeoJson,
        corridorPillarsGeoJson,
        showFlowPillars: true,
      });

      const serialized = JSON.stringify(offlineStyle);
      expect(serialized).not.toMatch(/https?:\/\//i);
      expect('glyphs' in offlineStyle).toBe(false);
      expect('sprite' in offlineStyle).toBe(false);
      expect(offlineStyle.sources['basemap-vector']).toBeDefined();
      expect(offlineStyle.sources['basemap-raster']).toBeUndefined();

      const onlineStyle = buildMapStyleSpec({
        mapMode: 'online',
        theme,
        basemapGeoJson: basemap,
        sensorsGeoJson,
        corridorPolylinesGeoJson,
        corridorPillarsGeoJson,
        showFlowPillars: true,
      });
      expect(onlineStyle.sources['basemap-raster']).toBeDefined();
      expect('glyphs' in onlineStyle).toBe(false);
      expect('sprite' in onlineStyle).toBe(false);
      const onlineSerialized = JSON.stringify(onlineStyle);
      expect(onlineSerialized).toContain(theme === 'dark' ? 'dark_all' : 'light_all');
      const rasterLayer = onlineStyle.layers.find((l) => l.id === 'basemap-raster-layer');
      expect((rasterLayer as { paint?: Record<string, unknown> } | undefined)?.paint?.['raster-fade-duration']).toBe(240);
    }

    const overviewUrls = getSanDiegoOverviewTileUrls('dark', 'auto');
    expect(overviewUrls.length).toBeGreaterThanOrEqual(20);
    expect(new Set(overviewUrls).size).toBe(overviewUrls.length);
    expect(overviewUrls.every((u) => u.includes('dark_all') && !u.includes('{z}'))).toBe(true);

    const keyedVoyager = getCartoRasterTiles('light', 'voyager', 'demo_key_123');
    expect(keyedVoyager[0]).toBe(
      'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png?key=demo_key_123',
    );

    const keyedOffline = buildMapStyleSpec({
      mapMode: 'offline',
      theme: 'dark',
      cartoStyle: 'voyager',
      cartoApiKey: 'demo_key_123',
      basemapGeoJson: basemap,
      sensorsGeoJson,
      corridorPolylinesGeoJson,
      corridorPillarsGeoJson,
    });
    expect(JSON.stringify(keyedOffline)).not.toContain('demo_key_123');
    expect(JSON.stringify(keyedOffline)).not.toMatch(/https?:\/\//i);
  });

  it('uses OSM-verified San Diego curves with <= 60m error across all 716 sensors and Nearest-Neighbor fallback off-region', () => {
    const geojson = loadSensorsFixture();
    const polylines = buildCorridorPolylines(geojson, null);
    const byFwy = new Map(polylines.features.map((f) => [f.properties.fwy, f.geometry.coordinates]));

    expect(byFwy.get('I5-N')?.length ?? 0).toBeGreaterThanOrEqual(800);
    expect(byFwy.get('I5-S')?.length ?? 0).toBeGreaterThanOrEqual(800);

    const distToSegM = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
      const cosLat = Math.cos((py * Math.PI) / 180);
      const dx = (bx - ax) * cosLat;
      const dy = by - ay;
      const denom = dx * dx + dy * dy;
      const t = denom < 1e-18 ? 0 : Math.max(0, Math.min(1, ((px - ax) * cosLat * dx + (py - ay) * dy) / denom));
      const qx = ax + t * (bx - ax);
      const qy = ay + t * (by - ay);
      const dLat = ((qy - py) * Math.PI) / 180;
      const dLng = ((qx - px) * Math.PI) / 180;
      const a = Math.sin(dLat / 2) ** 2 + Math.cos((py * Math.PI) / 180) * Math.cos((qy * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
      return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(a)));
    };

    const distsByFwy = new Map<string, number[]>();
    for (const s of geojson.features) {
      const coords = byFwy.get(s.properties.fwy) ?? [];
      const [px, py] = s.geometry.coordinates;
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < coords.length - 1; i++) {
        best = Math.min(best, distToSegM(px, py, coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1]));
      }
      expect(best).toBeLessThanOrEqual(60);
      const bucket = distsByFwy.get(s.properties.fwy) ?? [];
      bucket.push(best);
      distsByFwy.set(s.properties.fwy, bucket);
    }

    for (const [, arr] of distsByFwy) {
      arr.sort((a, b) => a - b);
      expect(arr[Math.floor(arr.length / 2)]).toBeLessThanOrEqual(8);
    }

    // Custom off-region synthetic dataset named I5-N must NOT load San Diego geometry
    const offRegionGeo: SensorsGeoJSON = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-118.25, 34.02] },
          properties: { id: 'la-1', fwy: 'I5-N', client: 'I5-N', lanes: 4, id2: 1, mean_daytime_2019: 100 },
        },
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-118.24, 34.04] },
          properties: { id: 'la-2', fwy: 'I5-N', client: 'I5-N', lanes: 4, id2: 2, mean_daytime_2019: 110 },
        },
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-118.20, 34.05] },
          properties: { id: 'la-3', fwy: 'I5-N', client: 'I5-N', lanes: 4, id2: 3, mean_daytime_2019: 120 },
        },
      ],
    };
    const fallbackLines = buildCorridorPolylines(offRegionGeo, null);
    expect(fallbackLines.features[0].geometry.coordinates).toEqual([
      [-118.25, 34.02],
      [-118.24, 34.04],
      [-118.20, 34.05],
    ]);
  });
});
