import type { Lang, POICategory, RouteMode } from '../types/atlas';

/** High-contrast neon/luminous palette tuned for dark cinematic basemaps (OptiGrid / Sentinel NYC style) */
export const CIRCUIT_COLORS_DARK: Record<string, string> = {
  'CIR-001': '#10b981', // Emerald — Kroumirie Traverse
  'CIR-002': '#22d3ee', // Cyan — Wild Mogods Coast & Ichkeul
  'CIR-003': '#f59e0b', // Amber — El Feija Forests & Thermal Springs
};

export const CATEGORY_META: Record<
  POICategory,
  { color: string; pillClass: string; label: Record<Lang, string> }
> = {
  géosite: {
    color: '#f59e0b',
    pillClass: 'bg-amber-500/15 text-amber-300 border-amber-400/35',
    label: { fr: 'Géosite', en: 'Geosite' },
  },
  patrimoine_culturel: {
    color: '#22d3ee',
    pillClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/35',
    label: { fr: 'Patrimoine', en: 'Heritage' },
  },
  paysage: {
    color: '#10b981',
    pillClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35',
    label: { fr: 'Nature', en: 'Nature' },
  },
  service: {
    color: '#e879f9',
    pillClass: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/35',
    label: { fr: 'Pôle / Hub', en: 'Service hub' },
  },
};

export const ROUTE_MODE_LABELS: Record<RouteMode, Record<Lang, string>> = {
  driving: { fr: 'Route', en: 'Drive' },
  scenic: { fr: 'Panoramique', en: 'Scenic' },
  trekking: { fr: 'Rando', en: 'Trek' },
};

export const UI = {
  subtitle: {
    fr: 'OSM + Copernicus DEM 90m · Nord-Ouest Tunisien',
    en: 'OSM + Copernicus DEM 90m · Northwest Tunisia',
  },
  loading: {
    fr: 'Initialisation de Kroumirie Atlas…',
    en: 'Initializing Kroumirie Atlas…',
  },
  loadError: {
    fr: 'Impossible de charger ./data/. Exécutez `pnpm run data:build`.',
    en: 'Unable to load ./data/. Run `pnpm run data:build`.',
  },
  modeRouting: {
    fr: '1 · Circuits & Routage',
    en: '1 · Circuits & Routing',
  },
  modeQa: {
    fr: '2 · QA SIG & Open Data',
    en: '2 · GIS QA & Open Data',
  },
  exploreLive: { fr: 'Explorer', en: 'Explore Live' },
  storyReplay: { fr: 'StoryMap', en: 'StoryMap' },
  exportBtn: { fr: 'GeoJSON', en: 'GeoJSON' },
  hintClickPoi: {
    fr: 'Cliquez un POI pour inspecter · Touches 1–2 / Esc',
    en: 'Click any POI to inspect · Keys 1–2 / Esc',
  },
  basemapTitle: { fr: 'Fond de carte & Couches', en: 'Basemap & Layers' },
  basemapDark: { fr: 'Sombre', en: 'Dark' },
  basemapTopo: { fr: 'Topo', en: 'Topo' },
  basemapSatellite: { fr: 'Satellite', en: 'Satellite' },
  layerCircuits: { fr: 'Circuits OSM (3)', en: 'OSM Circuits (3)' },
  layerNetwork: { fr: 'Graphe routable (14 seg.)', en: 'Routing Graph (14 edges)' },
  circuitsSection: { fr: 'Circuits Officiels OSM', en: 'Official OSM Circuits' },
  focusCircuit: { fr: 'Centrer', en: 'Focus' },
  routerTitle: { fr: 'Routeur Multi-Modal', en: 'Multi-Modal Router' },
  routerSubtitle: {
    fr: 'Dijkstra local (14 seg. OSM) + option OSRM live',
    en: 'Local Dijkstra (14 OSM edges) + optional live OSRM',
  },
  origin: { fr: 'Départ', en: 'Origin' },
  via: { fr: 'Étape (optionnel)', en: 'Via stop (optional)' },
  noVia: { fr: '— Aucune étape —', en: '— No stopover —' },
  destination: { fr: 'Arrivée', en: 'Destination' },
  swap: { fr: 'Inverser', en: 'Swap' },
  osrmLive: { fr: 'OSRM live', en: 'Live OSRM' },
  osrmFallbackNotice: {
    fr: 'OSRM public indisponible — bascule automatique sur Dijkstra local.',
    en: 'Public OSRM unavailable — fell back to local Dijkstra graph.',
  },
  exportRoute: { fr: 'Exporter GeoJSON', en: 'Export GeoJSON' },
  clearRoute: { fr: 'Effacer', en: 'Clear' },
  elevationProfile: { fr: 'Profil DEM 90m', en: 'DEM 90m Profile' },
  stages: { fr: 'Segments', en: 'Segments' },
  samePointsError: {
    fr: 'Choisissez deux sites distincts.',
    en: 'Select two distinct sites.',
  },
  setAsOrigin: { fr: 'Définir Départ', en: 'Set Origin' },
  setAsDest: { fr: 'Définir Arrivée', en: 'Set Dest.' },
  qaIntro: {
    fr: 'Audit automatique exécuté par le CLI pur Go (cmd/geopipe) sur les géométries réelles OSM et le MNT Copernicus DEM.',
    en: 'Automated audit computed by the pure Go CLI (cmd/geopipe) over real OSM geometries and Copernicus DEM terrain.',
  },
  qaPassedLabel: { fr: 'Validation globale réussie', en: 'Global validation passed' },
  qaInspectRaw: { fr: 'Voir JSON brut', en: 'Inspect raw JSON' },
  qaHideRaw: { fr: 'Masquer JSON brut', en: 'Hide raw JSON' },
  deliverablesIntro: {
    fr: 'Couches ouvertes servies en relatif (./data/), prêtes pour QGIS, PostGIS ou R (osrm/sf).',
    en: 'Open datasets served from ./data/, ready for QGIS, PostGIS, or R (osrm/sf).',
  },
  downloadBtn: { fr: 'Télécharger', en: 'Download' },
  schemaTitle: { fr: 'Schéma ISO 19115', en: 'ISO 19115 Schema' },
  rScriptTitle: { fr: 'Script compagnon R (osrm / sf)', en: 'R Companion (osrm / sf)' },
  rScriptDesc: {
    fr: 'Itinéraires routiers & isochrones d’Aïn Draham via les paquets R gratuits osrm & sf (alternatives : r5r, dodgr).',
    en: 'Road routes & Aïn Draham isochrones using free R packages osrm & sf (alternatives: r5r, dodgr).',
  },
  resetView: { fr: 'Vue globale', en: 'Reset View' },
  elevationShort: { fr: 'D+', en: 'Gain' },
  activeRoute: { fr: 'Itinéraire actif', en: 'Active route' },
} as const;
