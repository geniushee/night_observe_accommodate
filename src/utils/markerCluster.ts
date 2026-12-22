import type { LayerBounds } from "./mapLayerManager";

export const DEFAULT_CLUSTER_GRID_PX = 72;
export const DEFAULT_MAX_CLUSTER_ZOOM = 15;
export const CO_LOCATED_EPSILON_DEG = 0.0001; // ~10m

export type ClusterTier = "sm" | "md" | "lg";

export interface ClusterablePoint<T> {
  id: string;
  lat: number;
  lon: number;
  item: T;
}

export interface SingleMarkerNode<T> {
  kind: "single";
  key: string;
  lat: number;
  lon: number;
  item: T;
}

export interface ClusterMarkerNode<T> {
  kind: "cluster";
  key: string;
  lat: number;
  lon: number;
  count: number;
  items: T[];
  bounds: LayerBounds;
  isCoLocated: boolean;
  tier: ClusterTier;
}

export type MarkerClusterNode<T> = SingleMarkerNode<T> | ClusterMarkerNode<T>;

export interface ClusterPointsOptions {
  gridSizePx?: number;
  maxClusterZoom?: number;
}

const MAX_MERCATOR_LAT = 85.05112878;

/**
 * Web Mercator (EPSG:3857) 256 * 2^zoom 기준 월드 픽셀 좌표 변환
 */
export function latLonToWorldPixel(
  lat: number,
  lon: number,
  zoom: number
): { x: number; y: number } {
  const scale = 256 * Math.pow(2, zoom);
  const clampedLat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const x = ((lon + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

export function getClusterTier(count: number): ClusterTier {
  if (count >= 50) return "lg";
  if (count >= 10) return "md";
  return "sm";
}

/**
 * O(N) Web Mercator 픽셀 그리드 클러스터러.
 * - zoom <= maxClusterZoom: gridSizePx 픽셀 셀 단위로 근접 마커 병합
 * - zoom > maxClusterZoom: 정확히 같은/초근접 좌표(<= ~10m)에 겹친 항목만 병합해 선택 가능 상태 유지
 */
export function clusterPoints<T>(
  points: ClusterablePoint<T>[],
  zoom: number,
  options: ClusterPointsOptions = {}
): MarkerClusterNode<T>[] {
  if (points.length === 0) return [];

  const gridSizePx = Math.max(16, options.gridSizePx ?? DEFAULT_CLUSTER_GRID_PX);
  const maxClusterZoom = options.maxClusterZoom ?? DEFAULT_MAX_CLUSTER_ZOOM;
  const z = Math.max(0, Math.min(20, Math.round(Number.isFinite(zoom) ? zoom : 7)));

  const buckets = new Map<string, ClusterablePoint<T>[]>();

  for (const pt of points) {
    if (!Number.isFinite(pt.lat) || !Number.isFinite(pt.lon)) continue;
    let cellKey: string;
    if (z > maxClusterZoom) {
      const latCell = Math.round(pt.lat / CO_LOCATED_EPSILON_DEG);
      const lonCell = Math.round(pt.lon / CO_LOCATED_EPSILON_DEG);
      cellKey = `coloc_${latCell}_${lonCell}`;
    } else {
      const px = latLonToWorldPixel(pt.lat, pt.lon, z);
      cellKey = `grid_${z}_${Math.floor(px.x / gridSizePx)}_${Math.floor(px.y / gridSizePx)}`;
    }
    const existing = buckets.get(cellKey);
    if (existing) {
      existing.push(pt);
    } else {
      buckets.set(cellKey, [pt]);
    }
  }

  const nodes: MarkerClusterNode<T>[] = [];
  for (const [cellKey, bucket] of buckets.entries()) {
    if (bucket.length === 1) {
      const only = bucket[0];
      nodes.push({
        kind: "single",
        key: `single_${only.id}`,
        lat: only.lat,
        lon: only.lon,
        item: only.item,
      });
      continue;
    }

    let sumLat = 0;
    let sumLon = 0;
    let south = bucket[0].lat;
    let north = bucket[0].lat;
    let west = bucket[0].lon;
    let east = bucket[0].lon;

    for (const pt of bucket) {
      sumLat += pt.lat;
      sumLon += pt.lon;
      if (pt.lat < south) south = pt.lat;
      if (pt.lat > north) north = pt.lat;
      if (pt.lon < west) west = pt.lon;
      if (pt.lon > east) east = pt.lon;
    }

    const isCoLocated =
      north - south <= CO_LOCATED_EPSILON_DEG && east - west <= CO_LOCATED_EPSILON_DEG;

    nodes.push({
      kind: "cluster",
      key: `cluster_${cellKey}`,
      lat: sumLat / bucket.length,
      lon: sumLon / bucket.length,
      count: bucket.length,
      items: bucket.map((p) => p.item),
      bounds: { south, north, west, east },
      isCoLocated,
      tier: getClusterTier(bucket.length),
    });
  }

  return nodes;
}
