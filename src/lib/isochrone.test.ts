import { describe, expect, it } from 'vitest';
import poisFixture from '../../public/data/pois.geojson?raw';
import networkFixture from '../../public/data/routing_network.geojson?raw';
import type { POIsCollection, RoutingNetworkCollection } from '../types/atlas';
import { computeIsochrones, polygonAreaSqDeg } from './isochrone';

function loadFixtures(): { pois: POIsCollection; network: RoutingNetworkCollection } {
  return {
    pois: JSON.parse(poisFixture) as POIsCollection,
    network: JSON.parse(networkFixture) as RoutingNetworkCollection,
  };
}

describe('computeIsochrones', () => {
  it('generates nested closed 90/60/30-min travel-time polygons around Aïn Draham (POI-004)', () => {
    const { pois, network } = loadFixtures();
    const iso = computeIsochrones(pois, network, 'POI-004', [30, 60, 90]);
    expect(iso.features).toHaveLength(3);
    // Ordered largest-to-smallest so smaller bands render on top
    expect(iso.features.map((f) => f.properties.minutes)).toEqual([90, 60, 30]);

    for (const f of iso.features) {
      const ring = f.geometry.coordinates[0];
      expect(ring.length).toBeGreaterThan(10);
      expect(ring[0]).toEqual(ring[ring.length - 1]); // closed ring
      expect(f.properties.reachable_pois).toBeGreaterThanOrEqual(1);
    }

    const area90 = polygonAreaSqDeg(iso.features[0].geometry.coordinates[0]);
    const area60 = polygonAreaSqDeg(iso.features[1].geometry.coordinates[0]);
    const area30 = polygonAreaSqDeg(iso.features[2].geometry.coordinates[0]);
    expect(area90).toBeGreaterThanOrEqual(area60);
    expect(area60).toBeGreaterThanOrEqual(area30);
    expect(area30).toBeGreaterThan(0);
  });

  it('returns empty collection for unknown POI ID', () => {
    const { pois, network } = loadFixtures();
    const iso = computeIsochrones(pois, network, 'POI-999');
    expect(iso.features).toHaveLength(0);
  });
});
