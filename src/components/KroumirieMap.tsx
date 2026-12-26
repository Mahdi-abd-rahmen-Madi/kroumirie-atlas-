import { useEffect, useRef } from 'react';
import maplibregl, { type Map as MLMap } from 'maplibre-gl';
import { bboxToBounds, coordsToBounds, haversineKm } from '../lib/geo';
import { CATEGORY_META, CIRCUIT_COLORS_DARK } from '../lib/i18n';
import type {
  AtlasData,
  BasemapKey,
  ComputedRoute,
  ElevationPoint,
  FlyThroughProgress,
  IsochroneCollection,
  Lang,
  LayerVisibility,
  ScrubPoint,
  StoryCamera,
  TerrainSettings,
} from '../types/atlas';

export type MapCameraCommand =
  | { kind: 'story'; camera: StoryCamera; nonce: number }
  | { kind: 'bbox'; nonce: number }
  | { kind: 'circuit'; id: string; nonce: number }
  | { kind: 'poi'; id: string; nonce: number }
  | { kind: 'route'; nonce: number };

export interface FlyThroughTarget {
  coords: [number, number][];
  profile: ElevationPoint[];
  totalKm: number;
  label: string;
}

interface KroumirieMapProps {
  lang: Lang;
  data: AtlasData;
  basemap: BasemapKey;
  terrain: TerrainSettings;
  visibility: LayerVisibility;
  isochrones: IsochroneCollection | null;
  selectedCircuitId: string | null;
  selectedPoiId: string | null;
  onSelectPoi: (id: string) => void;
  computedRoute: ComputedRoute | null;
  scrubPoint: ScrubPoint | null;
  flyTarget: FlyThroughTarget | null;
  flyPaused: boolean;
  flySpeed: number;
  onFlyProgress: (p: FlyThroughProgress | null) => void;
  onFlyStop: () => void;
  cameraCommand: MapCameraCommand;
  sidebarOpen: boolean;
}

const DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
const TERRARIUM_DEM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

const RASTER_BASEMAPS: Record<'topo' | 'satellite', { tiles: string[]; attribution: string; maxzoom: number }> = {
  topo: {
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}'],
    attribution: '© Esri, USGS, OpenStreetMap contributors',
    maxzoom: 17,
  },
  satellite: {
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    attribution: '© Esri, Maxar, Earthstar Geographics',
    maxzoom: 17,
  },
};

function buildBaseStyle(basemap: BasemapKey): string | maplibregl.StyleSpecification {
  if (basemap === 'dark') {
    return DARK_STYLE_URL;
  }
  const spec = RASTER_BASEMAPS[basemap];
  return {
    version: 8,
    sources: {
      basemap: {
        type: 'raster',
        tiles: spec.tiles,
        tileSize: 256,
        attribution: spec.attribution,
        maxzoom: spec.maxzoom,
      },
    },
    layers: [{ id: 'basemap-layer', type: 'raster', source: 'basemap' }],
  };
}

function bearingDeg(a: [number, number], b: [number, number]): number {
  const toRad = Math.PI / 180;
  const dLon = (b[0] - a[0]) * toRad;
  const lat1 = a[1] * toRad;
  const lat2 = b[1] * toRad;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function lerpAngle(curr: number, target: number, alpha: number): number {
  let diff = ((target - curr + 540) % 360) - 180;
  return (curr + diff * alpha + 360) % 360;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function buildCumulativeKm(coords: [number, number][]): number[] {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) {
    cum.push(cum[i - 1] + haversineKm(coords[i - 1], coords[i]));
  }
  return cum;
}

function resamplePolyline(coords: [number, number][], stepKm = 0.25): { pts: [number, number][]; cum: number[]; totalKm: number } {
  const rawCum = buildCumulativeKm(coords);
  const totalKm = rawCum[rawCum.length - 1] || 1;
  const count = Math.max(20, Math.min(800, Math.ceil(totalKm / stepKm)));
  const pts: [number, number][] = [];
  const cum: number[] = [];
  let idx = 0;
  for (let s = 0; s <= count; s++) {
    const d = (s / count) * totalKm;
    while (idx < rawCum.length - 2 && rawCum[idx + 1] < d) idx++;
    const segStart = rawCum[idx];
    const segEnd = rawCum[idx + 1] || segStart + 0.0001;
    const t = Math.max(0, Math.min(1, (d - segStart) / (segEnd - segStart)));
    const a = coords[idx];
    const b = coords[Math.min(coords.length - 1, idx + 1)];
    pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    cum.push(d);
  }
  return { pts, cum, totalKm };
}

function sampleAtKm(pts: [number, number][], cum: number[], d: number): [number, number] {
  const total = cum[cum.length - 1] || 1;
  const clamped = Math.max(0, Math.min(total, d));
  const f = (clamped / total) * (pts.length - 1);
  const lo = Math.floor(f);
  const hi = Math.min(pts.length - 1, lo + 1);
  const t = f - lo;
  return [
    pts[lo][0] + (pts[hi][0] - pts[lo][0]) * t,
    pts[lo][1] + (pts[hi][1] - pts[lo][1]) * t,
  ];
}

function buildTrailUpTo(pts: [number, number][], cum: number[], d: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    if (cum[i] <= d) out.push(pts[i]);
    else break;
  }
  const head = sampleAtKm(pts, cum, d);
  if (out.length === 0) out.push(pts[0]);
  out.push(head);
  return out;
}

function interpolateElevation(profile: ElevationPoint[], targetKm: number): number {
  if (profile.length === 0) return 0;
  if (targetKm <= profile[0].km) return profile[0].elev_m;
  for (let i = 1; i < profile.length; i++) {
    if (profile[i].km >= targetKm) {
      const span = Math.max(0.001, profile[i].km - profile[i - 1].km);
      const t = (targetKm - profile[i - 1].km) / span;
      return Math.round(profile[i - 1].elev_m + (profile[i].elev_m - profile[i - 1].elev_m) * t);
    }
  }
  return profile[profile.length - 1].elev_m;
}

function findFirstSymbolLayerId(map: MLMap): string | undefined {
  const layers = map.getStyle()?.layers;
  if (!layers) return undefined;
  return layers.find((l) => l.type === 'symbol')?.id;
}

/** Draw crisp high-DPI WebGL marker sprites (0 DOM lag, 100% locked to 3D terrain) */
function createPoiSprite(label: string, fillColor: string, variant: 'default' | 'selected' | 'route'): ImageData {
  const size = 96; // rendered at pixelRatio=2 -> 48x48 logical px max
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  const radius = variant === 'selected' ? 28 : variant === 'route' ? 25 : 22;

  // Outer glow ring
  if (variant === 'selected') {
    const grad = ctx.createRadialGradient(cx, cy, radius, cx, cy, 45);
    grad.addColorStop(0, `${fillColor}aa`);
    grad.addColorStop(1, `${fillColor}00`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 45, 0, Math.PI * 2);
    ctx.fill();
  } else if (variant === 'route') {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 9, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(2, 6, 23, 0.48)';
    ctx.beginPath();
    ctx.arc(cx, cy + 2, radius + 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Main disc
  ctx.fillStyle = fillColor;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Crisp ring border
  ctx.lineWidth = variant === 'selected' ? 6 : 4.5;
  ctx.strokeStyle = variant === 'route' ? '#fbbf24' : '#ffffff';
  ctx.stroke();

  // Label digits
  ctx.fillStyle = '#020617';
  ctx.font = variant === 'selected' ? '700 24px "JetBrains Mono", monospace' : '700 21px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + 1);

  return ctx.getImageData(0, 0, size, size);
}

function registerPoiSprites(map: MLMap, pois: AtlasData['pois']) {
  for (const f of pois.features) {
    const p = f.properties;
    const color = CATEGORY_META[p.category].color;
    const digits = p.id.slice(-2);
    const variants: Array<['default' | 'selected' | 'route', string]> = [
      ['default', `poi-${digits}`],
      ['selected', `poi-sel-${digits}`],
      ['route', `poi-rt-${digits}`],
    ];
    for (const [variant, name] of variants) {
      if (!map.hasImage(name)) {
        map.addImage(name, createPoiSprite(digits, color, variant), { pixelRatio: 2 });
      }
    }
  }
}

function buildPoiFeatureCollection(
  pois: AtlasData['pois'],
  visibility: LayerVisibility,
  selectedPoiId: string | null,
  routePath: string[],
): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: 'FeatureCollection',
    features: pois.features
      .filter((f) => visibility.categories[f.properties.category])
      .map((f) => {
        const id = f.properties.id;
        const digits = id.slice(-2);
        const isSel = selectedPoiId === id;
        const inRt = routePath.includes(id);
        const icon = isSel ? `poi-sel-${digits}` : inRt ? `poi-rt-${digits}` : `poi-${digits}`;
        const sortKey = isSel ? 30 : inRt ? 20 : 10;
        return {
          type: 'Feature',
          id,
          geometry: f.geometry,
          properties: {
            id,
            icon,
            sortKey,
          },
        };
      }),
  };
}

export function KroumirieMap({
  data,
  basemap,
  terrain,
  visibility,
  isochrones,
  selectedCircuitId,
  selectedPoiId,
  onSelectPoi,
  computedRoute,
  scrubPoint,
  flyTarget,
  flyPaused,
  flySpeed,
  onFlyProgress,
  onFlyStop,
  cameraCommand,
  sidebarOpen,
}: KroumirieMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MLMap | null>(null);
  const loadedRef = useRef(false);

  const onSelectPoiRef = useRef(onSelectPoi);
  onSelectPoiRef.current = onSelectPoi;
  const onFlyStopRef = useRef(onFlyStop);
  onFlyStopRef.current = onFlyStop;
  const flyPausedRef = useRef(flyPaused);
  flyPausedRef.current = flyPaused;
  const flySpeedRef = useRef(flySpeed);
  flySpeedRef.current = flySpeed;

  const latestRef = useRef({
    basemap,
    terrain,
    visibility,
    isochrones,
    selectedCircuitId,
    selectedPoiId,
    computedRoute,
    scrubPoint,
  });
  latestRef.current = {
    basemap,
    terrain,
    visibility,
    isochrones,
    selectedCircuitId,
    selectedPoiId,
    computedRoute,
    scrubPoint,
  };

  const styledCircuitsRef = useRef(data.circuits);
  styledCircuitsRef.current = {
    ...data.circuits,
    features: data.circuits.features.map((f) => ({
      ...f,
      properties: {
        ...f.properties,
        color: CIRCUIT_COLORS_DARK[f.properties.id] ?? f.properties.color,
      },
    })),
  };

  const applyTerrainAndSky = (map: MLMap) => {
    const st = latestRef.current;
    if (!map.getSource('terrain-dem')) {
      map.addSource('terrain-dem', {
        type: 'raster-dem',
        tiles: [TERRARIUM_DEM_URL],
        tileSize: 256,
        encoding: 'terrarium',
        maxzoom: 14,
      });
    }
    try {
      if (st.terrain.terrain3D) {
        map.setTerrain({ source: 'terrain-dem', exaggeration: st.terrain.exaggeration });
      } else {
        map.setTerrain(null);
      }
    } catch {
      // transient style switch
    }

    if (!map.getSource('hillshade-dem')) {
      map.addSource('hillshade-dem', {
        type: 'raster-dem',
        tiles: [TERRARIUM_DEM_URL],
        tileSize: 256,
        encoding: 'terrarium',
        maxzoom: 14,
      });
    }

    const hillPaint =
      st.basemap === 'dark'
        ? {
            'hillshade-exaggeration': 0.72,
            'hillshade-illumination-direction': 315,
            'hillshade-illumination-anchor': 'map' as const,
            'hillshade-highlight-color': '#38bdf8',
            'hillshade-shadow-color': '#020617',
            'hillshade-accent-color': '#10b981',
          }
        : {
            'hillshade-exaggeration': 0.42,
            'hillshade-illumination-direction': 315,
            'hillshade-illumination-anchor': 'map' as const,
            'hillshade-highlight-color': '#fef3c7',
            'hillshade-shadow-color': '#0f172a',
            'hillshade-accent-color': '#475569',
          };

    if (!map.getLayer('terrain-hillshade')) {
      const beforeId = findFirstSymbolLayerId(map);
      map.addLayer(
        {
          id: 'terrain-hillshade',
          type: 'hillshade',
          source: 'hillshade-dem',
          layout: { visibility: st.terrain.hillshade ? 'visible' : 'none' },
          paint: hillPaint,
        },
        beforeId,
      );
    } else {
      map.setLayoutProperty('terrain-hillshade', 'visibility', st.terrain.hillshade ? 'visible' : 'none');
      Object.entries(hillPaint).forEach(([k, v]) => {
        map.setPaintProperty('terrain-hillshade', k as keyof maplibregl.HillshadeLayerSpecification['paint'], v as never);
      });
    }

    const mapWithSky = map as MLMap & { setSky?: (sky: Record<string, unknown>) => void };
    if (typeof mapWithSky.setSky === 'function') {
      try {
        mapWithSky.setSky(
          st.basemap === 'dark'
            ? {
                'sky-color': '#0b1730',
                'sky-horizon-blend': 0.5,
                'horizon-color': '#1e293b',
                'horizon-fog-blend': 0.5,
                'fog-color': '#050811',
                'fog-ground-blend': 0.6,
                'atmosphere-blend': 0.45,
              }
            : {
                'sky-color': '#38bdf8',
                'sky-horizon-blend': 0.45,
                'horizon-color': '#e2e8f0',
                'horizon-fog-blend': 0.4,
                'fog-color': '#f8fafc',
                'fog-ground-blend': 0.5,
                'atmosphere-blend': 0.35,
              },
        );
      } catch {
        // graceful no-op
      }
    }
  };

  const addOverlays = (map: MLMap) => {
    const st = latestRef.current;
    applyTerrainAndSky(map);
    registerPoiSprites(map, data.pois);

    // 1. Isochrones
    if (!map.getSource('isochrones')) {
      map.addSource('isochrones', {
        type: 'geojson',
        data: (st.isochrones ?? { type: 'FeatureCollection', features: [] }) as unknown as GeoJSON.GeoJSON,
      });
      map.addLayer({
        id: 'isochrones-fill',
        type: 'fill',
        source: 'isochrones',
        paint: {
          'fill-color': ['coalesce', ['get', 'color'], '#22d3ee'],
          'fill-opacity': ['match', ['get', 'minutes'], 30, 0.22, 60, 0.14, 90, 0.08, 0.12],
        },
      });
      map.addLayer({
        id: 'isochrones-outline',
        type: 'line',
        source: 'isochrones',
        paint: {
          'line-color': ['coalesce', ['get', 'color'], '#22d3ee'],
          'line-width': 1.8,
          'line-dasharray': [3, 2],
          'line-opacity': 0.85,
        },
      });
    }

    // 2. Full OSM routing graph
    if (!map.getSource('network')) {
      map.addSource('network', {
        type: 'geojson',
        data: data.network as unknown as GeoJSON.GeoJSON,
      });
      map.addLayer({
        id: 'network-line',
        type: 'line',
        source: 'network',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
          visibility: st.visibility.routingNetwork ? 'visible' : 'none',
        },
        paint: {
          'line-color': st.basemap === 'dark' ? '#94a3b8' : '#334155',
          'line-width': 1.7,
          'line-dasharray': [2, 2.5],
          'line-opacity': 0.65,
        },
      });
    }

    // 3. Official OSM Circuits (glow + core)
    if (!map.getSource('circuits')) {
      map.addSource('circuits', {
        type: 'geojson',
        data: styledCircuitsRef.current as unknown as GeoJSON.GeoJSON,
      });
      map.addLayer({
        id: 'circuits-glow',
        type: 'line',
        source: 'circuits',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
          visibility: st.visibility.circuits ? 'visible' : 'none',
        },
        paint: {
          'line-color': ['coalesce', ['get', 'color'], '#10b981'],
          'line-width': 12,
          'line-blur': 6,
          'line-opacity': st.selectedCircuitId
            ? ['case', ['==', ['get', 'id'], st.selectedCircuitId], 0.56, 0.08]
            : 0.34,
        },
      });
      map.addLayer({
        id: 'circuits-line',
        type: 'line',
        source: 'circuits',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
          visibility: st.visibility.circuits ? 'visible' : 'none',
        },
        paint: {
          'line-color': ['coalesce', ['get', 'color'], '#10b981'],
          'line-width': st.selectedCircuitId
            ? ['case', ['==', ['get', 'id'], st.selectedCircuitId], 5, 2.2]
            : 3.5,
          'line-opacity': st.selectedCircuitId
            ? ['case', ['==', ['get', 'id'], st.selectedCircuitId], 1, 0.25]
            : 0.96,
        },
      });
    }

    // 4. Active computed route
    if (!map.getSource('computed-route')) {
      map.addSource('computed-route', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: st.computedRoute
            ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: st.computedRoute.coordinates }, properties: {} }]
            : [],
        },
      });
      map.addLayer({
        id: 'computed-route-glow',
        type: 'line',
        source: 'computed-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#f59e0b', 'line-width': 14, 'line-blur': 6, 'line-opacity': 0.5 },
      });
      map.addLayer({
        id: 'computed-route-line',
        type: 'line',
        source: 'computed-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#fbbf24', 'line-width': 4.4, 'line-opacity': 0.95 },
      });
      map.addLayer({
        id: 'computed-route-core',
        type: 'line',
        source: 'computed-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 1.3, 'line-dasharray': [2, 3], 'line-opacity': 0.9 },
      });
    }

    // 5. Progressive Fly-Through glowing trail
    if (!map.getSource('fly-trail')) {
      map.addSource('fly-trail', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'fly-trail-glow',
        type: 'line',
        source: 'fly-trail',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#38bdf8', 'line-width': 14, 'line-blur': 7, 'line-opacity': 0.72 },
      });
      map.addLayer({
        id: 'fly-trail-line',
        type: 'line',
        source: 'fly-trail',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 3.5, 'line-opacity': 1 },
      });
    }

    // 6. Native WebGL GPU-locked POI symbol markers (ZERO drift over 3D terrain!)
    if (!map.getSource('pois')) {
      map.addSource('pois', {
        type: 'geojson',
        data: buildPoiFeatureCollection(
          data.pois,
          st.visibility,
          st.selectedPoiId,
          st.computedRoute?.poi_path ?? [],
        ),
      });
      map.addLayer({
        id: 'pois-markers',
        type: 'symbol',
        source: 'pois',
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          'icon-size': [
            'interpolate',
            ['linear'],
            ['zoom'],
            7, 0.56,
            9, 0.66,
            11, 0.78,
            13, 0.9,
          ],
          'symbol-sort-key': ['get', 'sortKey'],
        },
      });
    }

    // 7. Scrub / Fly-Through traveler beacon
    if (!map.getSource('scrub-beacon')) {
      map.addSource('scrub-beacon', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: st.scrubPoint
            ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: st.scrubPoint.coord }, properties: {} }]
            : [],
        },
      });
      map.addLayer({
        id: 'scrub-beacon-halo',
        type: 'circle',
        source: 'scrub-beacon',
        paint: {
          'circle-radius': 15,
          'circle-color': '#fbbf24',
          'circle-opacity': 0.35,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#fef3c7',
          'circle-stroke-opacity': 0.9,
        },
      });
      map.addLayer({
        id: 'scrub-beacon-dot',
        type: 'circle',
        source: 'scrub-beacon',
        paint: {
          'circle-radius': 5.8,
          'circle-color': '#ffffff',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#f59e0b',
        },
      });
    }
  };

  // Initialize MapLibre once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildBaseStyle(basemap),
      center: [8.96, 36.82],
      zoom: 8.65,
      pitch: 46,
      bearing: -10,
      maxZoom: 16,
      maxPitch: 75,
      minZoom: 6,
      canvasContextAttributes: { antialias: true },
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-right');

    map.on('load', () => {
      loadedRef.current = true;
      addOverlays(map);
    });

    // Click & cursor hit-testing on WebGL POI layer (with generous tolerance box)
    map.on('click', (e) => {
      if (!map.getLayer('pois-markers')) return;
      const box: [maplibregl.PointLike, maplibregl.PointLike] = [
        [e.point.x - 10, e.point.y - 10],
        [e.point.x + 10, e.point.y + 10],
      ];
      const features = map.queryRenderedFeatures(box, { layers: ['pois-markers'] });
      if (features.length > 0) {
        const id = features[0].properties?.id as string | undefined;
        if (id) onSelectPoiRef.current(id);
      }
    });

    map.on('mouseenter', 'pois-markers', () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'pois-markers', () => {
      map.getCanvas().style.cursor = '';
    });

    map.on('dragstart', () => {
      onFlyStopRef.current();
    });

    map.getCanvas().addEventListener('webglcontextlost', () => {
      onFlyStopRef.current();
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      loadedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap cleanly (OpenFreeMap vector <-> Esri raster)
  const prevBasemapRef = useRef<BasemapKey>(basemap);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || prevBasemapRef.current === basemap) return;
    prevBasemapRef.current = basemap;
    map.once('style.load', () => addOverlays(map));
    map.setStyle(buildBaseStyle(basemap));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basemap]);

  // Live terrain & hillshade updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    applyTerrainAndSky(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terrain.terrain3D, terrain.hillshade, terrain.exaggeration]);

  // Live isochrone updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    const src = map.getSource('isochrones') as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData((isochrones ?? { type: 'FeatureCollection', features: [] }) as unknown as GeoJSON.GeoJSON);
  }, [isochrones]);

  // Layer visibility & circuit focus
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;

    const cirVis = visibility.circuits ? 'visible' : 'none';
    if (map.getLayer('circuits-line')) {
      map.setLayoutProperty('circuits-line', 'visibility', cirVis);
      map.setLayoutProperty('circuits-glow', 'visibility', cirVis);
      map.setPaintProperty(
        'circuits-line',
        'line-width',
        selectedCircuitId ? ['case', ['==', ['get', 'id'], selectedCircuitId], 5, 2.2] : 3.5,
      );
      map.setPaintProperty(
        'circuits-line',
        'line-opacity',
        selectedCircuitId ? ['case', ['==', ['get', 'id'], selectedCircuitId], 1, 0.25] : 0.96,
      );
      map.setPaintProperty(
        'circuits-glow',
        'line-opacity',
        selectedCircuitId ? ['case', ['==', ['get', 'id'], selectedCircuitId], 0.56, 0.08] : 0.34,
      );
    }

    if (map.getLayer('network-line')) {
      map.setLayoutProperty('network-line', 'visibility', visibility.routingNetwork ? 'visible' : 'none');
    }
  }, [visibility.circuits, visibility.routingNetwork, selectedCircuitId]);

  // Update WebGL POI layer whenever filter/selection/route changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    const src = map.getSource('pois') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(
        buildPoiFeatureCollection(
          data.pois,
          visibility,
          selectedPoiId,
          computedRoute?.poi_path ?? [],
        ),
      );
    }
  }, [data.pois, visibility, selectedPoiId, computedRoute]);

  // Computed route overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    const src = map.getSource('computed-route') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData({
        type: 'FeatureCollection',
        features: computedRoute
          ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: computedRoute.coordinates }, properties: {} }]
          : [],
      });
    }
  }, [computedRoute]);

  // Live scrub beacon update
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current || flyTarget) return;
    const src = map.getSource('scrub-beacon') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData({
        type: 'FeatureCollection',
        features: scrubPoint
          ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: scrubPoint.coord }, properties: {} }]
          : [],
      });
    }
  }, [scrubPoint, flyTarget]);

  // Stabilized Cinema Drone 3D Fly-Through (resampled + 2.5km look-ahead + low-pass heading + glowing trail)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;

    const clearFlyLayers = () => {
      try {
        if (!(map as unknown as { style?: unknown }).style) return;
        const trail = map.getSource('fly-trail') as maplibregl.GeoJSONSource | undefined;
        trail?.setData({ type: 'FeatureCollection', features: [] });
        const beacon = map.getSource('scrub-beacon') as maplibregl.GeoJSONSource | undefined;
        beacon?.setData({ type: 'FeatureCollection', features: [] });
      } catch {
        // ignore if WebGL context or style was lost
      }
    };

    if (!flyTarget || flyTarget.coords.length < 2) {
      clearFlyLayers();
      return;
    }

    const { pts, cum, totalKm: geomTotalKm } = resamplePolyline(flyTarget.coords, 0.25);
    const displayTotalKm = flyTarget.totalKm || geomTotalKm;
    const baseDurationMs = Math.min(28000, Math.max(12000, displayTotalKm * 180));
    const lookAheadKm = Math.min(4.0, Math.max(1.5, geomTotalKm * 0.08));

    let progress = 0; // 0..1
    let lastTs = 0;
    let rafId = 0;
    let smoothBearing = bearingDeg(pts[0], sampleAtKm(pts, cum, lookAheadKm));

    const frame = (ts: number) => {
      if (!(map as unknown as { style?: unknown }).style) {
        onFlyStopRef.current();
        return;
      }
      if (!lastTs) lastTs = ts;
      const dt = Math.min(80, ts - lastTs); // cap delta on background tab switches
      lastTs = ts;

      if (!flyPausedRef.current) {
        progress = Math.min(1, progress + (dt * flySpeedRef.current) / baseDurationMs);
      }

      const eased = smoothstep(progress);
      const currGeomKm = eased * geomTotalKm;
      const currDisplayKm = eased * displayTotalKm;
      const currCoord = sampleAtKm(pts, cum, currGeomKm);
      const lookCoord = sampleAtKm(pts, cum, Math.min(geomTotalKm, currGeomKm + lookAheadKm));
      const camCenter = sampleAtKm(pts, cum, Math.min(geomTotalKm, currGeomKm + lookAheadKm * 0.35));

      const rawTargetBearing = bearingDeg(currCoord, lookCoord);
      smoothBearing = lerpAngle(smoothBearing, rawTargetBearing, 0.045);

      const elevM = interpolateElevation(flyTarget.profile, currDisplayKm);

      try {
        const beaconSrc = map.getSource('scrub-beacon') as maplibregl.GeoJSONSource | undefined;
        beaconSrc?.setData({
          type: 'FeatureCollection',
          features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: currCoord }, properties: {} }],
        });

        const trailSrc = map.getSource('fly-trail') as maplibregl.GeoJSONSource | undefined;
        trailSrc?.setData({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'LineString', coordinates: buildTrailUpTo(pts, cum, currGeomKm) },
              properties: {},
            },
          ],
        });

        map.jumpTo({
          center: camCenter,
          zoom: 10.65,
          pitch: 55,
          bearing: smoothBearing,
        });
      } catch {
        onFlyStopRef.current();
        return;
      }

      onFlyProgress({
        km: Math.round(currDisplayKm * 10) / 10,
        totalKm: Math.round(displayTotalKm * 10) / 10,
        elevM,
        pct: Math.round(progress * 100),
        label: flyTarget.label,
      });

      if (progress < 1) {
        rafId = requestAnimationFrame(frame);
      } else {
        onFlyStopRef.current();
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      clearFlyLayers();
      onFlyProgress(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flyTarget]);

  // Camera transitions (Story chapters & Explore commands)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || flyTarget) return;

    const leftPad = sidebarOpen ? 390 : 48;
    const rightPad = 56;

    if (cameraCommand.kind === 'story') {
      const { center, zoom, pitch, bearing } = cameraCommand.camera;
      map.flyTo({ center, zoom, pitch, bearing, duration: 1150, essential: true });
      return;
    }

    if (cameraCommand.kind === 'bbox') {
      map.fitBounds(bboxToBounds(data.validation.bbox), {
        padding: { top: 88, bottom: 138, left: leftPad, right: rightPad },
        pitch: 40,
        bearing: -8,
        duration: 900,
      });
      return;
    }

    if (cameraCommand.kind === 'circuit') {
      const c = data.circuits.features.find((f) => f.properties.id === cameraCommand.id);
      if (c) {
        map.fitBounds(coordsToBounds(c.geometry.coordinates), {
          padding: { top: 96, bottom: 144, left: leftPad, right: rightPad },
          pitch: 48,
          bearing: -12,
          duration: 900,
        });
      }
      return;
    }

    if (cameraCommand.kind === 'poi') {
      const p = data.pois.features.find((f) => f.properties.id === cameraCommand.id);
      if (p) {
        map.flyTo({
          center: p.properties.coordinates,
          zoom: 11.4,
          pitch: 54,
          bearing: -16,
          padding: { top: 80, bottom: 120, left: sidebarOpen ? 340 : 0, right: 260 },
          duration: 950,
          essential: true,
        });
      }
      return;
    }

    if (cameraCommand.kind === 'route' && computedRoute && computedRoute.coordinates.length >= 2) {
      map.fitBounds(coordsToBounds(computedRoute.coordinates), {
        padding: { top: 96, bottom: 144, left: leftPad, right: rightPad },
        pitch: 46,
        bearing: -8,
        duration: 900,
      });
    }
  }, [cameraCommand, data, computedRoute, sidebarOpen, flyTarget]);

  return <div ref={containerRef} className="map-canvas" />;
}
