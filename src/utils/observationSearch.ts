import type { ObservationCategory, ObservationItem } from "../types/mvp";
import { fetchObservations } from "./api";
import type { MapViewport } from "./staySearch";

export const OBSERVATION_PAGE_SIZE = 20;

export type ObservationSearchScope = "all" | "viewport";

export interface ObservationSearchQuery {
  scope: ObservationSearchScope;
  category?: ObservationCategory;
}

export interface ObservationSearchPageParams {
  query: ObservationSearchQuery;
  viewport?: MapViewport | null;
  offset: number;
  pageSize?: number;
  signal?: AbortSignal;
}

export interface ObservationSearchPageResult {
  items: ObservationItem[];
  total: number;
  hasMore: boolean;
  nextOffset: number;
}

export function isMappableObservation(obs: Pick<ObservationItem, "lat" | "lon">): boolean {
  return (
    typeof obs.lat === "number" &&
    Number.isFinite(obs.lat) &&
    typeof obs.lon === "number" &&
    Number.isFinite(obs.lon) &&
    !(obs.lat === 0 && obs.lon === 0)
  );
}

export function mergeUniqueObservations(
  prev: ObservationItem[],
  incoming: ObservationItem[]
): ObservationItem[] {
  if (prev.length === 0) return incoming;
  if (incoming.length === 0) return prev;
  const seen = new Set(prev.map((o) => o.id));
  const merged = [...prev];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

export async function fetchObservationSearchPage(
  params: ObservationSearchPageParams
): Promise<ObservationSearchPageResult> {
  const { query, viewport, offset, pageSize = OBSERVATION_PAGE_SIZE, signal } = params;
  const bbox = query.scope === "viewport" && viewport?.bounds ? viewport.bounds : undefined;

  const res = await fetchObservations(
    {
      status: "PUBLISHED",
      ...(bbox ?? {}),
      category: query.category,
      limit: pageSize,
      offset,
    },
    signal
  );

  const nextOffset = offset + res.items.length;
  const hasMore = res.items.length > 0 && nextOffset < res.total;

  return {
    items: res.items,
    total: res.total,
    hasMore,
    nextOffset,
  };
}
