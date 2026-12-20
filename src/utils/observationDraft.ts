import type { ObservationItem, ReviewDraft } from "../types/mvp";
import { fetchObservationDetail, isoToKstDateAndTime } from "./api";

export function needsObservationDetail(item: ObservationItem): boolean {
  return (
    item.media === undefined ||
    item.content === undefined ||
    ((item.mediaCount || 0) > 0 && item.media.length === 0)
  );
}

/**
 * Ensures full observation detail (content + media[]) is loaded before entering edit mode.
 * Throws if detail loading fails so caller can block navigation and prevent data loss.
 */
export async function resolveObservationDetailForEdit(
  item: ObservationItem,
  fetcher: (logId: number, signal?: AbortSignal) => Promise<ObservationItem> = fetchObservationDetail,
  signal?: AbortSignal
): Promise<ObservationItem> {
  if (!needsObservationDetail(item)) {
    return item;
  }
  return fetcher(item.id, signal);
}

export function buildEditDraftFields(item: ObservationItem): Partial<ReviewDraft> {
  const startParts = isoToKstDateAndTime(item.observedStartAt);
  const endParts = item.observedEndAt ? isoToKstDateAndTime(item.observedEndAt) : null;
  const hasLoc = Boolean(
    item.locationName ||
      (item.lat !== null && item.lat !== undefined && item.lon !== null && item.lon !== undefined)
  );
  return {
    editingLogId: item.id,
    title: item.title,
    content: item.content || "",
    category: item.category || "general",
    observedStartDate: startParts.date,
    observedStartTime: startParts.time,
    observedEndDate: endParts ? endParts.date : "",
    observedEndTime: endParts ? endParts.time : "",
    hasLocation: hasLoc,
    locationMode: "coordinate",
    locationName: item.locationName || "",
    regionShort: item.regionTag || "",
    lat: item.lat ?? null,
    lon: item.lon ?? null,
    stayId: item.stayId ?? null,
    sourceBlogId: item.sourceBlogId ?? null,
    externalUrl: item.externalUrl || "",
    tagsText: (item.tags || []).join(", "),
    equipmentInfo: item.equipmentInfo || "",
    skyClarityScore: item.skyClarityScore ?? null,
    existingMedia: item.media || [],
    removedMediaIds: [],
    pendingFiles: [],
  };
}
