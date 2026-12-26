import { describe, expect, it } from 'vitest';
import poisFixture from '../../public/data/pois.geojson?raw';
import networkFixture from '../../public/data/routing_network.geojson?raw';
import type { POIsCollection, RoutingNetworkCollection } from '../types/atlas';
import { computeLocalRoute } from './router';

function loadFixtures(): { pois: POIsCollection; network: RoutingNetworkCollection } {
  return {
    pois: JSON.parse(poisFixture) as POIsCollection,
    network: JSON.parse(networkFixture) as RoutingNetworkCollection,
  };
}

describe('computeLocalRoute (Kroumirie & Nord-Ouest)', () => {
  it('computes a valid driving route from Tabarka (POI-001) to Dougga (POI-007) avoiding foot-only trail SEG-014', () => {
    const { pois, network } = loadFixtures();
    const route = computeLocalRoute(pois, network, 'POI-001', 'POI-007', 'driving');
    expect(route).not.toBeNull();
    expect(route!.poi_path[0]).toBe('POI-001');
    expect(route!.poi_path[route!.poi_path.length - 1]).toBe('POI-007');
    expect(route!.distance_km).toBeGreaterThan(100);
    expect(route!.duration_min).toBeGreaterThan(90);
    expect(route!.segments.some((s) => s.edge_id === 'SEG-014')).toBe(false);
    expect(route!.coordinates.length).toBeGreaterThan(20);
  });

  it('uses the cork-oak forest trail (SEG-014) between Aïn Draham and Béni M’Tir in trekking mode', () => {
    const { pois, network } = loadFixtures();
    const route = computeLocalRoute(pois, network, 'POI-004', 'POI-005', 'trekking');
    expect(route).not.toBeNull();
    expect(route!.segments).toHaveLength(1);
    expect(route!.segments[0].edge_id).toBe('SEG-014');
    expect(route!.distance_km).toBeGreaterThan(5);
    expect(route!.distance_km).toBeLessThan(30);
  });

  it('honors an intermediate via stopover (El Feija POI-002)', () => {
    const { pois, network } = loadFixtures();
    const route = computeLocalRoute(pois, network, 'POI-001', 'POI-008', 'scenic', 'POI-002');
    expect(route).not.toBeNull();
    expect(route!.poi_path).toContain('POI-002');
    expect(route!.elevation_profile.length).toBeGreaterThan(6);
  });

  it('returns null when origin equals destination without via stop', () => {
    const { pois, network } = loadFixtures();
    expect(computeLocalRoute(pois, network, 'POI-004', 'POI-004', 'driving')).toBeNull();
  });
});
