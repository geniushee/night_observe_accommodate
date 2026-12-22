import { describe, expect, it } from "vitest";
import {
  clusterPoints,
  DEFAULT_MAX_CLUSTER_ZOOM,
  getClusterTier,
  latLonToWorldPixel,
  type ClusterablePoint,
} from "../markerCluster";

interface DummyItem {
  id: string;
  label: string;
}

function makePoint(id: string, lat: number, lon: number): ClusterablePoint<DummyItem> {
  return {
    id,
    lat,
    lon,
    item: { id, label: `item-${id}` },
  };
}

describe("markerCluster", () => {
  it("returns empty array for empty input and ignores non-finite coordinates", () => {
    expect(clusterPoints([], 7)).toEqual([]);
    expect(
      clusterPoints(
        [makePoint("bad1", Number.NaN, 128.0), makePoint("bad2", 37.5, Number.POSITIVE_INFINITY)],
        7
      )
    ).toEqual([]);
  });

  it("clusters nearby points at low zoom with accurate centroid, bounds, and tier", () => {
    const pts = [
      makePoint("1", 37.62, 128.35),
      makePoint("2", 37.64, 128.37),
      makePoint("3", 37.66, 128.39),
      // Far away point in Busan
      makePoint("4", 35.18, 129.07),
    ];

    const nodes = clusterPoints(pts, 7);
    const clusters = nodes.filter((n) => n.kind === "cluster");
    const singles = nodes.filter((n) => n.kind === "single");

    expect(clusters).toHaveLength(1);
    expect(singles).toHaveLength(1);
    expect(singles[0].item.id).toBe("4");

    const c = clusters[0];
    expect(c.count).toBe(3);
    expect(c.tier).toBe("sm");
    expect(c.isCoLocated).toBe(false);
    expect(c.lat).toBeCloseTo((37.62 + 37.64 + 37.66) / 3, 6);
    expect(c.lon).toBeCloseTo((128.35 + 128.37 + 128.39) / 3, 6);
    expect(c.bounds).toEqual({
      south: 37.62,
      north: 37.66,
      west: 128.35,
      east: 128.39,
    });
  });

  it("splits spread points above maxClusterZoom while keeping co-located points clustered", () => {
    const pts = [
      makePoint("spread-a", 37.62, 128.35),
      makePoint("spread-b", 37.64, 128.37),
      // Co-located pair (~5m apart)
      makePoint("coloc-1", 37.624, 128.742),
      makePoint("coloc-2", 37.62403, 128.74202),
    ];

    const nodes = clusterPoints(pts, DEFAULT_MAX_CLUSTER_ZOOM + 2); // zoom 17
    const clusters = nodes.filter((n) => n.kind === "cluster");
    const singles = nodes.filter((n) => n.kind === "single");

    expect(singles).toHaveLength(2);
    expect(singles.map((s) => s.item.id).sort()).toEqual(["spread-a", "spread-b"]);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].count).toBe(2);
    expect(clusters[0].isCoLocated).toBe(true);
  });

  it("assigns sm (2..9), md (10..49), and lg (50+) cluster tiers", () => {
    expect(getClusterTier(2)).toBe("sm");
    expect(getClusterTier(9)).toBe("sm");
    expect(getClusterTier(10)).toBe("md");
    expect(getClusterTier(49)).toBe("md");
    expect(getClusterTier(50)).toBe("lg");
    expect(getClusterTier(120)).toBe("lg");

    const fiftyPoints = Array.from({ length: 50 }, (_, i) =>
      makePoint(`p-${i}`, 37.5 + i * 0.000001, 127.0 + i * 0.000001)
    );
    const nodes = clusterPoints(fiftyPoints, 7);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].kind).toBe("cluster");
    if (nodes[0].kind === "cluster") {
      expect(nodes[0].tier).toBe("lg");
      expect(nodes[0].count).toBe(50);
    }
  });

  it("produces monotonic Web Mercator world pixel coordinates", () => {
    const seoul = latLonToWorldPixel(37.56, 126.98, 7);
    const gangneung = latLonToWorldPixel(37.75, 128.88, 7);
    const busan = latLonToWorldPixel(35.18, 129.07, 7);

    // East has larger x; South has larger y
    expect(gangneung.x).toBeGreaterThan(seoul.x);
    expect(busan.y).toBeGreaterThan(seoul.y);
  });
});
