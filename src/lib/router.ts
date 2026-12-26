import type {
  ComputedRoute,
  ComputedRouteSegment,
  ElevationPoint,
  POIProperties,
  POIsCollection,
  RouteMode,
  RoutingEdgeProperties,
  RoutingNetworkCollection,
} from '../types/atlas';
import { haversineKm } from './geo';

interface AdjEntry {
  to: string;
  edge: RoutingEdgeProperties;
  coords: [number, number][];
}

function reverseCoords(coords: [number, number][]): [number, number][] {
  return [...coords].reverse();
}

function edgeWeight(edge: RoutingEdgeProperties, mode: RouteMode): number {
  if (mode === 'driving') {
    if (!edge.drive_allowed) {
      return Infinity;
    }
    return edge.drive_min;
  }
  if (mode === 'trekking') {
    if (!edge.hike_allowed) return Infinity;
    // Slight preference for scenic ridge trails and tracks over fast asphalt
    if (edge.road_class === 'sentier_crete') return edge.hike_min * 0.72;
    if (edge.road_class === 'piste_panoramique') return edge.hike_min * 0.88;
    return edge.hike_min;
  }
  // Scenic mode balances distance and panoramic/geological value
  if (!edge.drive_allowed) {
    return edge.distance_km * 2.2;
  }
  if (edge.road_class === 'piste_panoramique') return edge.distance_km * 0.72;
  return edge.distance_km * 1.05;
}

function buildAdjacency(
  network: RoutingNetworkCollection,
  poiMap: Map<string, POIProperties>,
): Map<string, AdjEntry[]> {
  const adj = new Map<string, AdjEntry[]>();
  for (const feat of network.features) {
    const e = feat.properties;
    const rawCoords = feat.geometry.coordinates;
    const fromPOI = poiMap.get(e.from_id);
    if (!fromPOI) continue;

    const fwd =
      haversineKm(rawCoords[0], fromPOI.coordinates) <=
      haversineKm(rawCoords[rawCoords.length - 1], fromPOI.coordinates)
        ? rawCoords
        : reverseCoords(rawCoords);

    if (!adj.has(e.from_id)) adj.set(e.from_id, []);
    if (!adj.has(e.to_id)) adj.set(e.to_id, []);
    adj.get(e.from_id)!.push({ to: e.to_id, edge: e, coords: fwd });
    adj.get(e.to_id)!.push({ to: e.from_id, edge: e, coords: reverseCoords(fwd) });
  }
  return adj;
}

function shortestLeg(
  adj: Map<string, AdjEntry[]>,
  startId: string,
  endId: string,
  mode: RouteMode,
): AdjEntry[] | null {
  if (startId === endId) return [];
  const dist = new Map<string, number>();
  const prev = new Map<string, { node: string; entry: AdjEntry }>();
  const unvisited = new Set<string>(adj.keys());

  for (const node of unvisited) dist.set(node, Infinity);
  dist.set(startId, 0);

  while (unvisited.size > 0) {
    let current: string | null = null;
    let best = Infinity;
    for (const node of unvisited) {
      const d = dist.get(node) ?? Infinity;
      if (d < best) {
        best = d;
        current = node;
      }
    }
    if (current === null || !Number.isFinite(best)) break;
    if (current === endId) break;
    unvisited.delete(current);

    for (const entry of adj.get(current) ?? []) {
      const w = edgeWeight(entry.edge, mode);
      if (!Number.isFinite(w)) continue;
      const alt = best + w;
      if (alt < (dist.get(entry.to) ?? Infinity)) {
        dist.set(entry.to, alt);
        prev.set(entry.to, { node: current, entry });
      }
    }
  }

  if (!prev.has(endId)) return null;
  const path: AdjEntry[] = [];
  let cursor = endId;
  while (cursor !== startId) {
    const step = prev.get(cursor);
    if (!step) return null;
    path.unshift(step.entry);
    cursor = step.node;
  }
  return path;
}

export function computeLocalRoute(
  pois: POIsCollection,
  network: RoutingNetworkCollection,
  originId: string,
  destinationId: string,
  mode: RouteMode,
  viaId?: string,
): ComputedRoute | null {
  if (originId === destinationId && !viaId) return null;

  const poiMap = new Map<string, POIProperties>();
  for (const f of pois.features) poiMap.set(f.properties.id, f.properties);

  if (!poiMap.has(originId) || !poiMap.has(destinationId)) return null;
  if (viaId && (!poiMap.has(viaId) || viaId === originId || viaId === destinationId)) {
    viaId = undefined;
  }

  const adj = buildAdjacency(network, poiMap);
  const legEntries: AdjEntry[] = [];

  if (viaId) {
    const leg1 = shortestLeg(adj, originId, viaId, mode);
    const leg2 = shortestLeg(adj, viaId, destinationId, mode);
    if (!leg1 || !leg2) return null;
    legEntries.push(...leg1, ...leg2);
  } else {
    const leg = shortestLeg(adj, originId, destinationId, mode);
    if (!leg) return null;
    legEntries.push(...leg);
  }

  const coordinates: [number, number][] = [];
  const poiPath: string[] = [originId];
  const segments: ComputedRouteSegment[] = [];
  const elevationProfile: ElevationPoint[] = [];

  let totalKm = 0;
  let totalMin = 0;
  let totalGainM = 0;

  const startPoi = poiMap.get(originId)!;
  elevationProfile.push({ km: 0, elev_m: startPoi.elevation_m, label: startPoi.id });

  let prevNodeId = originId;
  for (let i = 0; i < legEntries.length; i++) {
    const entry = legEntries[i];
    const fromPoi = poiMap.get(prevNodeId)!;
    const toPoi = poiMap.get(entry.to)!;

    if (i === 0) {
      coordinates.push(...entry.coords);
    } else {
      coordinates.push(...entry.coords.slice(1));
    }

    const durMin =
      mode === 'trekking'
        ? entry.edge.hike_min
        : entry.edge.drive_allowed
          ? entry.edge.drive_min
          : entry.edge.hike_min;

    segments.push({
      edge_id: entry.edge.edge_id,
      from_id: prevNodeId,
      to_id: entry.to,
      road_name: entry.edge.road_name,
      road_class: entry.edge.road_class,
      surface: entry.edge.surface,
      distance_km: entry.edge.distance_km,
      duration_min: durMin,
      elevation_gain_m: entry.edge.elevation_gain_m,
    });

    const midKm = Math.round((totalKm + entry.edge.distance_km * 0.5) * 10) / 10;
    const midElev = Math.round((fromPoi.elevation_m + toPoi.elevation_m) / 2 + 28);
    elevationProfile.push({ km: midKm, elev_m: midElev });

    totalKm += entry.edge.distance_km;
    totalMin += durMin;
    totalGainM += entry.edge.elevation_gain_m;

    elevationProfile.push({
      km: Math.round(totalKm * 10) / 10,
      elev_m: toPoi.elevation_m,
      label: toPoi.id,
    });

    poiPath.push(entry.to);
    prevNodeId = entry.to;
  }

  return {
    origin_id: originId,
    via_id: viaId,
    destination_id: destinationId,
    mode,
    engine: 'dijkstra_local',
    distance_km: Math.round(totalKm * 10) / 10,
    duration_min: Math.round(totalMin),
    elevation_gain_m: totalGainM,
    poi_path: poiPath,
    segments,
    coordinates,
    elevation_profile: elevationProfile,
  };
}

/**
 * Attempts live OSRM road routing between selected POIs with a strict timeout.
 * Falls back cleanly to the deterministic local Dijkstra router on any network/TLS error.
 */
export async function computeRouteWithOptionalOSRM(
  pois: POIsCollection,
  network: RoutingNetworkCollection,
  originId: string,
  destinationId: string,
  mode: RouteMode,
  useLiveOSRM: boolean,
  viaId?: string,
): Promise<ComputedRoute | null> {
  const local = computeLocalRoute(pois, network, originId, destinationId, mode, viaId);
  if (!local) return null;
  if (!useLiveOSRM || mode === 'trekking') return local;

  const poiMap = new Map<string, POIProperties>();
  for (const f of pois.features) poiMap.set(f.properties.id, f.properties);

  const stops = viaId ? [originId, viaId, destinationId] : [originId, destinationId];
  const coordStr = stops
    .map((id) => poiMap.get(id)?.coordinates)
    .filter((c): c is [number, number] => Boolean(c))
    .map(([lon, lat]) => `${lon.toFixed(5)},${lat.toFixed(5)}`)
    .join(';');

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`,
      { signal: controller.signal },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as {
      code?: string;
      routes?: Array<{
        distance: number;
        duration: number;
        geometry: { coordinates: [number, number][] };
      }>;
    };
    const route = json.routes?.[0];
    if (json.code !== 'Ok' || !route || route.geometry.coordinates.length < 2) {
      throw new Error('Empty OSRM response');
    }
    return {
      ...local,
      engine: 'osrm_live',
      fallback_used: false,
      distance_km: Math.round((route.distance / 1000) * 10) / 10,
      duration_min: Math.round(route.duration / 60),
      coordinates: route.geometry.coordinates,
    };
  } catch {
    return {
      ...local,
      engine: 'dijkstra_local',
      fallback_used: true,
    };
  } finally {
    window.clearTimeout(timer);
  }
}
