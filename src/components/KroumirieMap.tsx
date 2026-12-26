import { useEffect, useRef } from 'react';
import maplibregl, { type Map as MLMap, type Marker } from 'maplibre-gl';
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

function buildCumulativeKm(coords: [number, number][]): number[] {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) {
    cum.push(cum[i - 1] + haversineKm(coords[i - 1], coords[i]));
  }
  return cum;
}

function interpolateOnLine(
  coords: [number, number][],
  cumKm: number[],
  targetKm: number,
): { coord: [number, number]; heading: number } {
  const total = cumKm[cumKm.length - 1] || 1;
  const clamped = Math.max(0, Math.min(total, targetKm));
  let idx = 0;
  while (idx < cumKm.length - 2 && cumKm[idx + 1] < clamped) idx++;
  const segStart = cumKm[idx];
  const segEnd = cumKm[idx + 1] || segStart + 0.001;
  const t = Math.max(0, Math.min(1, (clamped - segStart) / (segEnd - segStart)));
  const a = coords[idx];
  const b = coords[Math.min(coords.length - 1, idx + 1)];
  const ahead = coords[Math.min(coords.length - 1, idx + 2)];
  return {
    coord: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
    heading: bearingDeg(a, ahead),
  };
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

export function KroumirieMap({
  lang,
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
  onFlyProgress,
  onFlyStop,
  cameraCommand,
  sidebarOpen,
}: KroumirieMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MLMap | null>(null);
  const markersRef = useRef<Map<string, Marker>>(new Map());
  const loadedRef = useRef(false);

  // Refs for latest props inside style.load / animation callbacks
  const latestRef = useRef({ basemap, terrain, visibility, isochrones, selectedCircuitId, computedRoute, scrubPoint });
  latestRef.current = { basemap, terrain, visibility, isochrones, selectedCircuitId, computedRoute, scrubPoint };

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
    // Separate DEM source for 3D terrain mesh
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
      // ignore if style is momentarily transitioning
    }

    // Separate DEM source for hillshade layer (prevents MapLibre source contention)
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
            'hillshade-exaggeration': 0.85,
            'hillshade-illumination-direction': 315,
            'hillshade-illumination-anchor': 'map' as const,
            'hillshade-highlight-color': '#38bdf8',
            'hillshade-shadow-color': '#020617',
            'hillshade-accent-color': '#10b981',
          }
        : {
            'hillshade-exaggeration': 0.55,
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
          layout: {
            visibility: st.terrain.hillshade ? 'visible' : 'none',
          },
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

    // Atmospheric horizon sky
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
        // graceful no-op on older WebGL drivers
      }
    }
  };

  const addOverlays = (map: MLMap) => {
    const st = latestRef.current;
    applyTerrainAndSky(map);

    // 1. Travel-time Isochrones (30 / 60 / 90 min)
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
          'fill-opacity': [
            'match',
            ['get', 'minutes'],
            30, 0.22,
            60, 0.14,
            90, 0.08,
            0.12,
          ],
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

    // 2. Full 14-edge OSM routing graph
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

    // 4. Active computed route (glow + gold + dashed core)
    if (!map.getSource('computed-route')) {
      map.addSource('computed-route', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: st.computedRoute
            ? [
                {
                  type: 'Feature',
                  geometry: { type: 'LineString', coordinates: st.computedRoute.coordinates },
                  properties: {},
                },
              ]
            : [],
        },
      });
      map.addLayer({
        id: 'computed-route-glow',
        type: 'line',
        source: 'computed-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#f59e0b',
          'line-width': 14,
          'line-blur': 6,
          'line-opacity': 0.55,
        },
      });
      map.addLayer({
        id: 'computed-route-line',
        type: 'line',
        source: 'computed-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#fbbf24',
          'line-width': 4.6,
          'line-opacity': 1,
        },
      });
      map.addLayer({
        id: 'computed-route-core',
        type: 'line',
        source: 'computed-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#ffffff',
          'line-width': 1.4,
          'line-dasharray': [2, 3],
          'line-opacity': 0.92,
        },
      });
    }

    // 5. Live elevation-scrub / 3D fly-through beacon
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
          'circle-stroke-opacity': 0.85,
        },
      });
      map.addLayer({
        id: 'scrub-beacon-dot',
        type: 'circle',
        source: 'scrub-beacon',
        paint: {
          'circle-radius': 5.5,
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

    map.on('dragstart', () => {
      onFlyStop();
    });

    mapRef.current = map;
    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current.clear();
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
    if (!src) return;
    src.setData((isochrones ?? { type: 'FeatureCollection', features: [] }) as unknown as GeoJSON.GeoJSON);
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

  // Computed route overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    const src = map.getSource('computed-route') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    src.setData({
      type: 'FeatureCollection',
      features: computedRoute
        ? [
            {
              type: 'Feature',
              geometry: { type: 'LineString', coordinates: computedRoute.coordinates },
              properties: {},
            },
          ]
        : [],
    });
  }, [computedRoute]);

  // Live scrub beacon update (from elevation chart hover)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current || flyTarget) return;
    const src = map.getSource('scrub-beacon') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    src.setData({
      type: 'FeatureCollection',
      features: scrubPoint
        ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: scrubPoint.coord }, properties: {} }]
        : [],
    });
  }, [scrubPoint, flyTarget]);

  // Animated 3D Route Fly-Through via requestAnimationFrame
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current || !flyTarget || flyTarget.coords.length < 2) {
      return;
    }

    const cumKm = buildCumulativeKm(flyTarget.coords);
    const geomTotalKm = cumKm[cumKm.length - 1] || 1;
    const displayTotalKm = flyTarget.totalKm || geomTotalKm;
    const durationMs = Math.min(20000, Math.max(9000, displayTotalKm * 120));
    let startTime = 0;
    let rafId = 0;

    const frame = (ts: number) => {
      if (!startTime) startTime = ts;
      const pct = Math.min(1, (ts - startTime) / durationMs);
      const currGeomKm = pct * geomTotalKm;
      const currDisplayKm = pct * displayTotalKm;
      const { coord, heading } = interpolateOnLine(flyTarget.coords, cumKm, currGeomKm);
      const elevM = interpolateElevation(flyTarget.profile, currDisplayKm);

      const src = map.getSource('scrub-beacon') as maplibregl.GeoJSONSource | undefined;
      if (src) {
        src.setData({
          type: 'FeatureCollection',
          features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: coord }, properties: {} }],
        });
      }

      map.jumpTo({
        center: coord,
        zoom: 11.2,
        pitch: 62,
        bearing: heading,
      });

      onFlyProgress({
        km: Math.round(currDisplayKm * 10) / 10,
        totalKm: Math.round(displayTotalKm * 10) / 10,
        elevM,
        pct: Math.round(pct * 100),
        label: flyTarget.label,
      });

      if (pct < 1) {
        rafId = requestAnimationFrame(frame);
      } else {
        onFlyStop();
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      onFlyProgress(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flyTarget]);

  // Glowing numbered POI markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current.clear();

    for (const feat of data.pois.features) {
      const p = feat.properties;
      if (!visibility.categories[p.category]) continue;

      const meta = CATEGORY_META[p.category];
      const isSelected = selectedPoiId === p.id;
      const inRoute = computedRoute?.poi_path.includes(p.id) ?? false;
      const size = isSelected ? 32 : inRoute ? 26 : 22;
      const borderColor = isSelected ? '#ffffff' : inRoute ? '#fbbf24' : 'rgba(255,255,255,0.88)';
      const glow = isSelected
        ? `0 0 0 5px ${meta.color}55, 0 0 18px ${meta.color}`
        : inRoute
          ? '0 0 0 3px rgba(251,191,36,0.35), 0 4px 12px rgba(0,0,0,0.6)'
          : `0 0 10px ${meta.color}66, 0 3px 10px rgba(0,0,0,0.55)`;

      const el = document.createElement('button');
      el.type = 'button';
      el.ariaLabel = `${p.id} ${lang === 'fr' ? p.name_fr : p.name_en}`;
      el.title = `${p.id} — ${lang === 'fr' ? p.name_fr : p.name_en} (${p.elevation_m} m)`;
      el.style.cssText = `
        width:${size}px;
        height:${size}px;
        border-radius:9999px;
        background:${meta.color};
        color:#020617;
        font-family:'JetBrains Mono',monospace;
        font-size:${isSelected ? '10px' : '8.5px'};
        font-weight:700;
        border:2px solid ${borderColor};
        box-shadow:${glow};
        display:flex;
        align-items:center;
        justify-content:center;
        cursor:pointer;
        transition:transform 150ms ease, box-shadow 150ms ease;
      `;
      el.textContent = p.id.slice(-2);
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onSelectPoi(p.id);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat(p.coordinates)
        .addTo(map);
      markersRef.current.set(p.id, marker);
    }
  }, [data.pois, visibility.categories, selectedPoiId, computedRoute, lang, onSelectPoi]);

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
        padding: { top: 88, bottom: 72, left: leftPad, right: rightPad },
        pitch: 42,
        bearing: -8,
        duration: 900,
      });
      return;
    }

    if (cameraCommand.kind === 'circuit') {
      const c = data.circuits.features.find((f) => f.properties.id === cameraCommand.id);
      if (c) {
        map.fitBounds(coordsToBounds(c.geometry.coordinates), {
          padding: { top: 96, bottom: 82, left: leftPad, right: rightPad },
          pitch: 50,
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
          zoom: 11.6,
          pitch: 56,
          bearing: -18,
          padding: { top: 80, bottom: 60, left: sidebarOpen ? 340 : 0, right: 260 },
          duration: 950,
          essential: true,
        });
      }
      return;
    }

    if (cameraCommand.kind === 'route' && computedRoute && computedRoute.coordinates.length >= 2) {
      map.fitBounds(coordsToBounds(computedRoute.coordinates), {
        padding: { top: 96, bottom: 84, left: leftPad, right: rightPad },
        pitch: 48,
        bearing: -8,
        duration: 900,
      });
    }
  }, [cameraCommand, data, computedRoute, sidebarOpen, flyTarget]);

  return <div ref={containerRef} className="map-canvas" />;
}
