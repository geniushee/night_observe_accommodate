import type { StayItem } from "../types/stay";
import { fetchStaysList } from "./api";
import type { LayerBounds } from "./mapLayerManager";

export const STAY_PAGE_SIZE = 20;
const DISTANCE_BATCH_SIZE = 200;
const DISTANCE_PREFETCH_CAP = 600;

export type StaySearchScope = "viewport" | "all";
export type StaySortMode = "distance_asc" | "bortle_asc" | "sky_score_desc";

export interface MapViewport {
  center: { lat: number; lng: number };
  zoom: number;
  bounds?: LayerBounds;
}

export interface StaySearchQuery {
  scope: StaySearchScope;
  q: string;
  maxBortle?: number;
  sort: StaySortMode;
}

export interface StaySearchPageParams {
  query: StaySearchQuery;
  viewport?: MapViewport | null;
  offset: number;
  pageSize?: number;
  cachedDistanceItems?: StayItem[];
  serverFetchedCount?: number;
  knownTotal?: number;
  signal?: AbortSignal;
}

export interface StaySearchPageResult {
  items: StayItem[];
  total: number;
  hasMore: boolean;
  nextOffset: number;
  cachedDistanceItems?: StayItem[];
  serverFetchedCount?: number;
}

export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const rEarth = 6371.0;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return Math.round(rEarth * c * 10) / 10;
}

export function attachDistanceToStays(
  items: StayItem[],
  center?: { lat: number; lng: number } | null
): StayItem[] {
  if (!center) return items;
  return items.map((item) => {
    if (typeof item.distanceKm === "number" && Number.isFinite(item.distanceKm)) {
      return item;
    }
    return {
      ...item,
      distanceKm: calculateDistanceKm(center.lat, center.lng, item.lat, item.lon),
    };
  });
}

export function mergeUniqueStays(prev: StayItem[], incoming: StayItem[]): StayItem[] {
  if (prev.length === 0) return incoming;
  if (incoming.length === 0) return prev;
  const seen = new Set(prev.map((s) => s.id));
  const merged = [...prev];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

export function hasViewportChangedSignificantly(
  a?: MapViewport | null,
  b?: MapViewport | null
): boolean {
  if (!a || !b) return false;
  if (
    Math.abs(a.center.lat - b.center.lat) > 0.002 ||
    Math.abs(a.center.lng - b.center.lng) > 0.002 ||
    Math.abs(a.zoom - b.zoom) >= 0.5
  ) {
    return true;
  }
  if (a.bounds && b.bounds) {
    return (
      Math.abs(a.bounds.south - b.bounds.south) > 0.005 ||
      Math.abs(a.bounds.north - b.bounds.north) > 0.005 ||
      Math.abs(a.bounds.west - b.bounds.west) > 0.005 ||
      Math.abs(a.bounds.east - b.bounds.east) > 0.005
    );
  }
  return false;
}

function sortByDistance(items: StayItem[]): StayItem[] {
  return [...items].sort((a, b) => {
    const distA = a.distanceKm ?? Number.POSITIVE_INFINITY;
    const distB = b.distanceKm ?? Number.POSITIVE_INFINITY;
    if (distA !== distB) return distA - distB;
    const bortleA = a.bortle ?? 99;
    const bortleB = b.bortle ?? 99;
    if (bortleA !== bortleB) return bortleA - bortleB;
    return a.id.localeCompare(b.id);
  });
}

/**
 * 백엔드 `GET /api/stays` 계약을 준수하면서
 * - `bortle_asc` / `sky_score_desc`: 서버 offset/limit 기반 무한 스크롤 페이지네이션
 * - `distance_asc`: 백엔드 422 오류를 피하기 위해 `bortle_asc`로 배치 조회 후
 *   기준 좌표로부터 Haversine 거리순 정렬 및 페이지 단위 슬라이싱
 */
export async function fetchStaySearchPage(
  params: StaySearchPageParams
): Promise<StaySearchPageResult> {
  const {
    query,
    viewport,
    offset,
    pageSize = STAY_PAGE_SIZE,
    cachedDistanceItems,
    serverFetchedCount = 0,
    knownTotal = 0,
    signal,
  } = params;

  const trimmedQ = query.q.trim() || undefined;
  const bbox = query.scope === "viewport" && viewport?.bounds ? viewport.bounds : undefined;

  if (query.sort === "bortle_asc" || query.sort === "sky_score_desc") {
    const res = await fetchStaysList(
      {
        ...(bbox ?? {}),
        q: trimmedQ,
        maxBortle: query.maxBortle,
        sort: query.sort,
        limit: pageSize,
        offset,
      },
      signal
    );
    const items = attachDistanceToStays(res.items, viewport?.center);
    const nextOffset = offset + items.length;
    const hasMore = items.length > 0 && nextOffset < res.total;
    return {
      items,
      total: res.total,
      hasMore,
      nextOffset,
    };
  }

  // distance_asc: 이미 버퍼에 다음 페이지가 있으면 즉시 슬라이싱
  if (offset > 0 && cachedDistanceItems && offset < cachedDistanceItems.length) {
    const slice = cachedDistanceItems.slice(offset, offset + pageSize);
    const nextOffset = offset + slice.length;
    const total = Math.max(knownTotal, cachedDistanceItems.length);
    return {
      items: slice,
      total,
      hasMore: nextOffset < total,
      nextOffset,
      cachedDistanceItems,
      serverFetchedCount,
    };
  }

  // 새로 조회하거나 버퍼 소진 시 다음 서버 배치 조회
  let fetchedCount = offset === 0 ? 0 : serverFetchedCount;
  let totalFromServer = offset === 0 ? 0 : knownTotal;
  let accumulated: StayItem[] = offset === 0 ? [] : [...(cachedDistanceItems ?? [])];

  const firstBatch = await fetchStaysList(
    {
      ...(bbox ?? {}),
      q: trimmedQ,
      maxBortle: query.maxBortle,
      sort: "bortle_asc",
      limit: DISTANCE_BATCH_SIZE,
      offset: fetchedCount,
    },
    signal
  );

  totalFromServer = firstBatch.total;
  fetchedCount += firstBatch.items.length;
  accumulated = mergeUniqueStays(
    accumulated,
    attachDistanceToStays(firstBatch.items, viewport?.center)
  );

  // 초기 검색(offset=0)에서 전체 건수가 600건 이하이면 나머지 배치를 이어 받아 전역 거리순 정확도 확보
  if (
    offset === 0 &&
    firstBatch.items.length > 0 &&
    fetchedCount < totalFromServer &&
    totalFromServer <= DISTANCE_PREFETCH_CAP
  ) {
    while (fetchedCount < totalFromServer) {
      const nextBatch = await fetchStaysList(
        {
          ...(bbox ?? {}),
          q: trimmedQ,
          maxBortle: query.maxBortle,
          sort: "bortle_asc",
          limit: DISTANCE_BATCH_SIZE,
          offset: fetchedCount,
        },
        signal
      );
      if (nextBatch.items.length === 0) break;
      fetchedCount += nextBatch.items.length;
      accumulated = mergeUniqueStays(
        accumulated,
        attachDistanceToStays(nextBatch.items, viewport?.center)
      );
    }
  }

  const sorted = sortByDistance(accumulated);
  const slice = sorted.slice(offset, offset + pageSize);
  const total = Math.max(totalFromServer, sorted.length);
  const nextOffset = offset + slice.length;
  const hasMore = slice.length > 0 && nextOffset < total;

  return {
    items: slice,
    total,
    hasMore,
    nextOffset,
    cachedDistanceItems: sorted,
    serverFetchedCount: fetchedCount,
  };
}
