import type {
  IsochroneCollection,
  POIProperties,
  POIsCollection,
  RoutingEdgeProperties,
  RoutingNetworkCollection,
} from '../types/atlas';
import { haversineKm } from './geo';

interface AdjEdge {
  to: string;
  edge: RoutingEdgeProperties;
  coords: [number, number][];
}

const BAND_COLORS: Record<number, string> = {
  30: '#10b981', // Emerald — 30 min
  60: '#22d3ee', // Cyan — 60 min
  90: '#a78bfa', // Violet — 90 min
};

function reverseCoords(coords: [number, number][]): [number, number][] {
  return [...coords].reverse();
}

/** Monotone chain convex hull in lon/lat */
function convexHull(pts: [number, number][]): [number, number][] {
  if (pts.length <= 3) return pts;
  const sorted = [...pts].sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]));
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

  const lower: [number, number][] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: [number, number][] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/** Organic Chaikin corner-smoothing on a closed ring */
function chaikinSmooth(ring: [number, number][], iterations = 2): [number, number][] {
  let curr = ring;
  for (let iter = 0; iter < iterations; iter++) {
    const next: [number, number][] = [];
    for (let i = 0; i < curr.length; i++) {
      const a = curr[i];
      const b = curr[(i + 1) % curr.length];
      next.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
      next.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    curr = next;
  }
  if (curr.length > 0) {
    curr.push([...curr[0]] as [number, number]);
  }
  return curr;
}

/** Ring radial halo points around a coordinate to form smooth buffers around reachable nodes */
function addBufferRing(out: [number, number][], center: [number, number], radiusKm: number, sides = 10) {
  const cosLat = Math.cos((center[1] * Math.PI) / 180);
  const dLat = radiusKm / 110.574;
  const dLon = radiusKm / (111.32 * Math.max(cosLat, 0.2));
  for (let i = 0; i < sides; i++) {
    const ang = (2 * Math.PI * i) / sides;
    out.push([
      center[0] + dLon * Math.cos(ang),
      center[1] + dLat * Math.sin(ang),
    ]);
  }
}

export function polygonAreaSqDeg(ring: [number, number][]): number {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return Math.abs(area) / 2;
}

/**
 * Computes nested driving travel-time isochrone polygons (largest-to-smallest order)
 * directly from the real OpenStreetMap routing graph via Dijkstra.
 */
export function computeIsochrones(
  pois: POIsCollection,
  network: RoutingNetworkCollection,
  centerPoiId: string,
  thresholdsMin: number[] = [30, 60, 90],
): IsochroneCollection {
  const poiMap = new Map<string, POIProperties>();
  for (const f of pois.features) poiMap.set(f.properties.id, f.properties);

  const centerPoi = poiMap.get(centerPoiId);
  if (!centerPoi) {
    return { type: 'FeatureCollection', name: 'isochrones', features: [] };
  }

  // Build undirected driving adjacency
  const adj = new Map<string, AdjEdge[]>();
  const allEdges: AdjEdge[] = [];
  for (const f of network.features) {
    const e = f.properties;
    if (!e.drive_allowed || e.drive_min <= 0) continue;
    const fromPoi = poiMap.get(e.from_id);
    if (!fromPoi) continue;
    const raw = f.geometry.coordinates;
    const fwd =
      haversineKm(raw[0], fromPoi.coordinates) <= haversineKm(raw[raw.length - 1], fromPoi.coordinates)
        ? raw
        : reverseCoords(raw);

    if (!adj.has(e.from_id)) adj.set(e.from_id, []);
    if (!adj.has(e.to_id)) adj.set(e.to_id, []);
    const a: AdjEdge = { to: e.to_id, edge: e, coords: fwd };
    const b: AdjEdge = { to: e.from_id, edge: e, coords: reverseCoords(fwd) };
    adj.get(e.from_id)!.push(a);
    adj.get(e.to_id)!.push(b);
    allEdges.push(a, b);
  }

  // Dijkstra driving travel times from centerPoiId
  const dist = new Map<string, number>();
  const unvisited = new Set<string>(poiMap.keys());
  for (const id of unvisited) dist.set(id, Infinity);
  dist.set(centerPoiId, 0);

  while (unvisited.size > 0) {
    let curr: string | null = null;
    let best = Infinity;
    for (const id of unvisited) {
      const d = dist.get(id) ?? Infinity;
      if (d < best) {
        best = d;
        curr = id;
      }
    }
    if (curr === null || !Number.isFinite(best)) break;
    unvisited.delete(curr);
    for (const nb of adj.get(curr) ?? []) {
      const alt = best + nb.edge.drive_min;
      if (alt < (dist.get(nb.to) ?? Infinity)) {
        dist.set(nb.to, alt);
      }
    }
  }

  // Sort largest-to-smallest so smaller bands draw crisply above outer bands
  const sortedThresholds = [...thresholdsMin].sort((a, b) => b - a);
  const features = sortedThresholds.map((T) => {
    const cloud: [number, number][] = [];
    const baseHaloKm = 4.5 + T * 0.04;
    let reachablePois = 0;

    for (const [id, t] of dist.entries()) {
      if (t <= T) {
        const p = poiMap.get(id);
        if (p) {
          reachablePois++;
          addBufferRing(cloud, p.coordinates, baseHaloKm);
        }
      }
    }

    // Include partial edge vertices along every drivable road reachable within T
    for (const f of network.features) {
      const e = f.properties;
      if (!e.drive_allowed || e.drive_min <= 0) continue;
      const tU = dist.get(e.from_id) ?? Infinity;
      const tV = dist.get(e.to_id) ?? Infinity;
      const coords = f.geometry.coordinates;
      const fromPoi = poiMap.get(e.from_id);
      if (!fromPoi) continue;
      const fwd =
        haversineKm(coords[0], fromPoi.coordinates) <=
        haversineKm(coords[coords.length - 1], fromPoi.coordinates)
          ? coords
          : reverseCoords(coords);

      const sampleSide = (startTime: number, line: [number, number][]) => {
        if (startTime >= T) return;
        const maxFrac = Math.min(1, (T - startTime) / e.drive_min);
        const lastIdx = Math.max(1, Math.floor(maxFrac * (line.length - 1)));
        for (let i = 0; i <= lastIdx; i += 2) {
          addBufferRing(cloud, line[i], 3.2, 6);
        }
        // Interpolate exact cutoff point along partially reachable edge
        const exactF = maxFrac * (line.length - 1);
        const lo = Math.floor(exactF);
        const hi = Math.min(line.length - 1, lo + 1);
        const frac = exactF - lo;
        const cut: [number, number] = [
          line[lo][0] + (line[hi][0] - line[lo][0]) * frac,
          line[lo][1] + (line[hi][1] - line[lo][1]) * frac,
        ];
        addBufferRing(cloud, cut, 3.8, 8);
      };

      sampleSide(tU, fwd);
      sampleSide(tV, reverseCoords(fwd));
    }

    if (cloud.length < 3) {
      addBufferRing(cloud, centerPoi.coordinates, baseHaloKm, 16);
    }

    const hull = convexHull(cloud);
    const smoothed = chaikinSmooth(hull, 2);

    return {
      type: 'Feature' as const,
      id: `ISO-${centerPoiId}-${T}`,
      geometry: {
        type: 'Polygon' as const,
        coordinates: [smoothed],
      },
      properties: {
        center_id: centerPoiId,
        minutes: T,
        color: BAND_COLORS[T] ?? '#22d3ee',
        reachable_pois: reachablePois,
      },
    };
  });

  return {
    type: 'FeatureCollection',
    name: `isochrones_${centerPoiId}`,
    features,
  };
}
