import { useEffect, useRef } from 'react';
import maplibregl, { type Map as MLMap, type Marker } from 'maplibre-gl';
import { bboxToBounds, coordsToBounds } from '../lib/geo';
import { CATEGORY_META, CIRCUIT_COLORS_DARK } from '../lib/i18n';
import type {
  AtlasData,
  BasemapKey,
  ComputedRoute,
  Lang,
  LayerVisibility,
  StoryCamera,
} from '../types/atlas';

export type MapCameraCommand =
  | { kind: 'story'; camera: StoryCamera; nonce: number }
  | { kind: 'bbox'; nonce: number }
  | { kind: 'circuit'; id: string; nonce: number }
  | { kind: 'poi'; id: string; nonce: number }
  | { kind: 'route'; nonce: number };

interface KroumirieMapProps {
  lang: Lang;
  data: AtlasData;
  basemap: BasemapKey;
  visibility: LayerVisibility;
  selectedCircuitId: string | null;
  selectedPoiId: string | null;
  onSelectPoi: (id: string) => void;
  computedRoute: ComputedRoute | null;
  cameraCommand: MapCameraCommand;
  sidebarOpen: boolean;
}

const DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';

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
    layers: [
      {
        id: 'basemap-layer',
        type: 'raster',
        source: 'basemap',
      },
    ],
  };
}

export function KroumirieMap({
  lang,
  data,
  basemap,
  visibility,
  selectedCircuitId,
  selectedPoiId,
  onSelectPoi,
  computedRoute,
  cameraCommand,
  sidebarOpen,
}: KroumirieMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MLMap | null>(null);
  const markersRef = useRef<Map<string, Marker>>(new Map());
  const loadedRef = useRef(false);

  // Enrich circuits GeoJSON with dark-cinematic glowing colors
  const styledCircuits = useRef(data.circuits);
  styledCircuits.current = {
    ...data.circuits,
    features: data.circuits.features.map((f) => ({
      ...f,
      properties: {
        ...f.properties,
        color: CIRCUIT_COLORS_DARK[f.properties.id] ?? f.properties.color,
      },
    })),
  };

  const addOverlays = (map: MLMap) => {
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
          visibility: visibility.routingNetwork ? 'visible' : 'none',
        },
        paint: {
          'line-color': basemap === 'dark' ? '#64748b' : '#334155',
          'line-width': 1.8,
          'line-dasharray': [2, 2.5],
          'line-opacity': basemap === 'dark' ? 0.65 : 0.72,
        },
      });
    }

    if (!map.getSource('circuits')) {
      map.addSource('circuits', {
        type: 'geojson',
        data: styledCircuits.current as unknown as GeoJSON.GeoJSON,
      });
      // Outer neon glow (matches OptiGrid fiber cable styling)
      map.addLayer({
        id: 'circuits-glow',
        type: 'line',
        source: 'circuits',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
          visibility: visibility.circuits ? 'visible' : 'none',
        },
        paint: {
          'line-color': ['coalesce', ['get', 'color'], '#10b981'],
          'line-width': 11,
          'line-blur': 6,
          'line-opacity': selectedCircuitId
            ? ['case', ['==', ['get', 'id'], selectedCircuitId], 0.52, 0.08]
            : 0.3,
        },
      });
      // Crisp core line
      map.addLayer({
        id: 'circuits-line',
        type: 'line',
        source: 'circuits',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
          visibility: visibility.circuits ? 'visible' : 'none',
        },
        paint: {
          'line-color': ['coalesce', ['get', 'color'], '#10b981'],
          'line-width': selectedCircuitId
            ? ['case', ['==', ['get', 'id'], selectedCircuitId], 4.8, 2.2]
            : 3.4,
          'line-opacity': selectedCircuitId
            ? ['case', ['==', ['get', 'id'], selectedCircuitId], 1, 0.25]
            : 0.94,
        },
      });
    }

    if (!map.getSource('computed-route')) {
      map.addSource('computed-route', {
        type: 'geojson',
        data: {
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
          'line-width': 4.5,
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
          'line-opacity': 0.9,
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
      pitch: 40,
      bearing: -10,
      maxZoom: 16,
      minZoom: 6,
      canvasContextAttributes: { antialias: true },
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-right');

    map.on('load', () => {
      loadedRef.current = true;
      addOverlays(map);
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

  // Switch basemap cleanly (vector OpenFreeMap dark <-> raster Topo/Satellite) and re-add overlays
  const prevBasemapRef = useRef<BasemapKey>(basemap);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || prevBasemapRef.current === basemap) return;
    prevBasemapRef.current = basemap;
    map.once('style.load', () => addOverlays(map));
    map.setStyle(buildBaseStyle(basemap));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basemap]);

  // Update layer visibility & circuit emphasis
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
        selectedCircuitId ? ['case', ['==', ['get', 'id'], selectedCircuitId], 4.8, 2.2] : 3.4,
      );
      map.setPaintProperty(
        'circuits-line',
        'line-opacity',
        selectedCircuitId ? ['case', ['==', ['get', 'id'], selectedCircuitId], 1, 0.24] : 0.94,
      );
      map.setPaintProperty(
        'circuits-glow',
        'line-opacity',
        selectedCircuitId ? ['case', ['==', ['get', 'id'], selectedCircuitId], 0.56, 0.06] : 0.3,
      );
    }

    if (map.getLayer('network-line')) {
      map.setLayoutProperty('network-line', 'visibility', visibility.routingNetwork ? 'visible' : 'none');
    }
  }, [visibility.circuits, visibility.routingNetwork, selectedCircuitId]);

  // Update active routed itinerary overlay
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

  // Render glowing dark-mode numbered POI markers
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

  // Execute camera choreography (smooth 3D flyTo or fitBounds)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const leftPad = sidebarOpen ? 390 : 48;
    const rightPad = 56;

    if (cameraCommand.kind === 'story') {
      const { center, zoom, pitch, bearing } = cameraCommand.camera;
      map.flyTo({
        center,
        zoom,
        pitch,
        bearing,
        duration: 1100,
        essential: true,
      });
      return;
    }

    if (cameraCommand.kind === 'bbox') {
      map.fitBounds(bboxToBounds(data.validation.bbox), {
        padding: { top: 88, bottom: 72, left: leftPad, right: rightPad },
        pitch: 36,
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
          pitch: 46,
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
          pitch: 50,
          bearing: -16,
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
        pitch: 44,
        bearing: -8,
        duration: 900,
      });
    }
  }, [cameraCommand, data, computedRoute, sidebarOpen]);

  return <div ref={containerRef} className="map-canvas" />;
}
