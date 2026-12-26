export type Lang = 'fr' | 'en';

export type POICategory =
  | 'géosite'
  | 'patrimoine_culturel'
  | 'paysage'
  | 'service';

export type RoadClass =
  | 'route_regionale'
  | 'piste_panoramique'
  | 'sentier_crete';

export type RouteMode = 'driving' | 'scenic' | 'trekking';

export type BasemapKey = 'dark' | 'topo' | 'satellite';

export type WorkspaceMode = 'routing' | 'qa';

export interface StoryCamera {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
}

export interface ElevationPoint {
  km: number;
  elev_m: number;
  label?: string;
}

export interface CircuitProperties {
  id: string;
  name_fr: string;
  name_en: string;
  difficulty: string;
  difficulty_en: string;
  distance_km: number;
  elevation_gain_m: number;
  duration_hours: number;
  theme: string;
  theme_en: string;
  status: string;
  surface: string;
  color: string;
  summary_fr: string;
  summary_en: string;
  poi_sequence: string[];
  poi_count: number;
  elevation_profile: ElevationPoint[];
}

export interface POIProperties {
  id: string;
  circuit_id: string;
  category: POICategory;
  name_fr: string;
  name_en: string;
  description_fr: string;
  description_en: string;
  elevation_m: number;
  commune: string;
  geology_note_fr: string;
  geology_note_en: string;
  photo_url?: string;
  photo_credit?: string;
  photo_license?: string;
  coordinates: [number, number];
}

export interface RoutingEdgeProperties {
  edge_id: string;
  from_id: string;
  to_id: string;
  road_name: string;
  road_class: RoadClass;
  surface: string;
  distance_km: number;
  drive_min: number;
  hike_min: number;
  drive_allowed: boolean;
  hike_allowed: boolean;
  elevation_gain_m: number;
  data_source?: string;
}

export interface GeoJSONFeature<G, P> {
  type: 'Feature';
  id?: string;
  geometry: G;
  properties: P;
}

export interface FeatureCollection<G, P> {
  type: 'FeatureCollection';
  name?: string;
  features: GeoJSONFeature<G, P>[];
}

export interface LineStringGeom {
  type: 'LineString';
  coordinates: [number, number][];
}

export interface PointGeom {
  type: 'Point';
  coordinates: [number, number];
}

export type CircuitsCollection = FeatureCollection<LineStringGeom, CircuitProperties>;
export type POIsCollection = FeatureCollection<PointGeom, POIProperties>;
export type RoutingNetworkCollection = FeatureCollection<LineStringGeom, RoutingEdgeProperties>;

export interface AttributeSpec {
  field: string;
  type: string;
  nullable: boolean;
  constraint?: string;
  description_fr: string;
  description_en: string;
  example: string;
}

export interface MetadataDoc {
  standard: string;
  title: string;
  description_fr: string;
  description_en: string;
  crs: string;
  crs_name: string;
  created_at: string;
  version: string;
  author: string;
  partners: string[];
  programme: string;
  reference_document: string;
  bbox: [number, number, number, number];
  lineage: string[];
  deliverables: string[];
  attribute_dictionary: Record<string, AttributeSpec[]>;
}

export interface QACheck {
  id: string;
  label_fr: string;
  label_en: string;
  status: 'PASS' | 'FAIL';
  details_fr: string;
  details_en: string;
  metrics?: Record<string, unknown>;
}

export interface ValidationReport {
  status: 'PASS' | 'FAIL';
  crs: string;
  generated_at: string;
  passed_checks: number;
  total_checks: number;
  bbox: [number, number, number, number];
  total_circuit_km: number;
  total_network_km: number;
  feature_counts: {
    circuits: number;
    pois: number;
    routing_edges: number;
  };
  routing_source: string;
  checks: QACheck[];
}

export interface ComputedRouteSegment {
  edge_id: string;
  from_id: string;
  to_id: string;
  road_name: string;
  road_class: RoadClass;
  surface: string;
  distance_km: number;
  duration_min: number;
  elevation_gain_m: number;
}

export interface ComputedRoute {
  origin_id: string;
  via_id?: string;
  destination_id: string;
  mode: RouteMode;
  engine: 'dijkstra_local' | 'osrm_live';
  fallback_used?: boolean;
  distance_km: number;
  duration_min: number;
  elevation_gain_m: number;
  poi_path: string[];
  segments: ComputedRouteSegment[];
  coordinates: [number, number][];
  elevation_profile: ElevationPoint[];
}

export interface LayerVisibility {
  circuits: boolean;
  routingNetwork: boolean;
  categories: Record<POICategory, boolean>;
}

export interface TerrainSettings {
  terrain3D: boolean;
  hillshade: boolean;
  exaggeration: number;
}

export interface ScrubPoint {
  coord: [number, number];
  km: number;
  elevM: number;
  slopePct: number;
}

export interface IsochroneProperties {
  center_id: string;
  minutes: number;
  color: string;
  reachable_pois: number;
}

export interface PolygonGeom {
  type: 'Polygon';
  coordinates: [number, number][][];
}

export type IsochroneCollection = FeatureCollection<PolygonGeom, IsochroneProperties>;

export interface FlyThroughProgress {
  km: number;
  totalKm: number;
  elevM: number;
  pct: number;
  label: string;
}

export interface AtlasData {
  circuits: CircuitsCollection;
  pois: POIsCollection;
  network: RoutingNetworkCollection;
  metadata: MetadataDoc;
  validation: ValidationReport;
}
