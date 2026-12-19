import type {
  StayItem,
  StayListResponse,
  StayReviewCreateRequest,
  StayReviewItem,
  StayReviewListResponse,
  StayUpsertRequest,
} from "../types/stay";
import type { LayerBounds } from "./mapLayerManager";

function normalizeBaseUrl(raw?: string): string {
  return (raw || "").trim().replace(/\/+$/, "");
}

const DEFAULT_API_BASE_URL = import.meta.env.PROD
  ? "https://api.mongku.party"
  : "http://localhost:8000";

/**
 * 백엔드 API 기본 주소
 * - `VITE_API_BASE_URL` (또는 `VITE_SATELLITE_API_BASE_URL`) 환경변수로 재정의할 수 있습니다.
 * - 프로덕션 빌드(`https://starlight.mongku.party`) 기본값은 `https://api.mongku.party`, 로컬 개발 기본값은 `http://localhost:8000`입니다.
 */
export const API_BASE_URL =
  normalizeBaseUrl(import.meta.env.VITE_API_BASE_URL) ||
  normalizeBaseUrl(import.meta.env.VITE_SATELLITE_API_BASE_URL) ||
  DEFAULT_API_BASE_URL;

export const SATELLITE_API_BASE_URL =
  normalizeBaseUrl(import.meta.env.VITE_SATELLITE_API_BASE_URL) || API_BASE_URL;

/**
 * 오브젝트 스토리지 기본 주소 (기본값: `${API_BASE_URL}/s3`)
 * - 별도 스토리지 도메인을 쓸 때만 `VITE_STORAGE_BASE_URL` 지정
 */
export const STORAGE_BASE_URL =
  normalizeBaseUrl(import.meta.env.VITE_STORAGE_BASE_URL) || `${API_BASE_URL}/s3`;

export interface BboxQuery {
  south?: number;
  north?: number;
  west?: number;
  east?: number;
}

export interface AssetTileItem {
  id?: number;
  assetKey: string;
  hasData?: boolean;
  objectKey?: string;
  url: string;
  bounds: LayerBounds;
  width?: number;
  height?: number;
  sizeBytes?: number;
  observedAt?: string;
  cloudCoveragePct?: number;
  clearSkyRatio?: number;
  metrics?: Record<string, unknown>;
}

export interface AssetDatasetInfo {
  id: number;
  layerType: string;
  namespace: string;
  referenceYear?: number;
  period?: string;
  sourceName?: string;
  tileSizeDeg?: number;
  isActive?: boolean;
}

export interface LightPollutionTilesResponse {
  dataset: AssetDatasetInfo;
  count: number;
  tiles: AssetTileItem[];
}

export interface ViirsLatestResponse {
  dataset: AssetDatasetInfo;
  count: number;
  tiles: AssetTileItem[];
}

export interface SatelliteLatestResponse {
  observedAt: string;
  observedAtKst: string;
  area: string;
  namespace: string;
  cloudCoveragePct?: number;
  clearSkyRatio?: number;
  tileCount: number;
  tiles: AssetTileItem[];
}

export interface SatelliteFrame {
  observedAt: string;
  observedAtKst: string;
  area: string;
  cloudCoveragePct?: number;
  clearSkyRatio?: number;
  tileCount: number;
  tiles: AssetTileItem[];
}

export interface SatelliteFramesResponse {
  area: string;
  namespace: string;
  from: string | null;
  to: string | null;
  frameCount: number;
  frames: SatelliteFrame[];
}

export interface LayersConfigResponse {
  storageBackend?: string;
  viirs?: {
    manifestPath: string;
    tileBasePath: string;
  };
  nasa?: {
    imagePath: string;
    bounds: LayerBounds;
  };
  satellite?: {
    metaPath: string;
  };
}

export interface SatelliteMetaResult {
  observedAt: string;
  observedAtKst: string;
  imageUrl: string;
  bounds: LayerBounds;
  isMock: boolean;
  updatedAt?: string;
  tiled?: boolean;
  area?: string;
  cloudCoveragePct?: number;
  clearSkyRatio?: number;
  tiles?: AssetTileItem[];
}

export function formatUtcToKst(isoStr: string): string {
  if (!isoStr) return "";
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return isoStr;
  const kst = new Date(dt.getTime() + 9 * 60 * 60 * 1000);
  const yyyy = kst.getUTCFullYear();
  const mm = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(kst.getUTCDate()).padStart(2, "0");
  const hh = String(kst.getUTCHours()).padStart(2, "0");
  const min = String(kst.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min} KST`;
}

/**
 * 백엔드가 반환한 오브젝트 스토리지 URL을 현재 배포 환경의 `/s3` 경로로 정규화
 * - 예: `http://localhost:9000/starlight-public/nasa/...` -> `${STORAGE_BASE_URL}/starlight-public/nasa/...`
 * - 예: `/s3/starlight-public/...` -> `${API_BASE_URL}/s3/starlight-public/...`
 */
export function resolveAssetUrl(pathOrUrl: string, baseUrl = API_BASE_URL): string {
  if (!pathOrUrl) return "";

  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) {
    try {
      const parsed = new URL(pathOrUrl);
      const isInternalStorageHost =
        parsed.port === "9000" ||
        parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        parsed.hostname === "minio";

      if (isInternalStorageHost) {
        const cleanPath = parsed.pathname.replace(/^\/+/, "");
        // 이미 /s3/... 형태이면 API_BASE_URL 기준으로, 아니면 STORAGE_BASE_URL(/s3) 기준으로 변환
        if (cleanPath.startsWith("s3/")) {
          return `${baseUrl}/${cleanPath}${parsed.search}`;
        }
        return `${STORAGE_BASE_URL}/${cleanPath}${parsed.search}`;
      }
      return pathOrUrl;
    } catch {
      return pathOrUrl;
    }
  }

  if (pathOrUrl.startsWith("/s3/")) {
    return `${baseUrl}${pathOrUrl}`;
  }

  return `${baseUrl}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

function appendBboxParams(params: URLSearchParams, bbox?: BboxQuery) {
  if (!bbox) return;
  if (bbox.south !== undefined) params.set("south", String(Math.max(-90, Math.min(90, bbox.south))));
  if (bbox.north !== undefined) params.set("north", String(Math.max(-90, Math.min(90, bbox.north))));
  if (bbox.west !== undefined) params.set("west", String(Math.max(-180, Math.min(180, bbox.west))));
  if (bbox.east !== undefined) params.set("east", String(Math.max(-180, Math.min(180, bbox.east))));
}

/** GET /health */
export async function fetchHealth(signal?: AbortSignal): Promise<Record<string, unknown>> {
  const res = await fetch(`${API_BASE_URL}/health`, { signal });
  if (!res.ok) throw new Error(`헬스 체크 실패 (${res.status})`);
  return res.json();
}

/** GET /api/layers/config */
export async function fetchLayersConfig(signal?: AbortSignal): Promise<LayersConfigResponse> {
  const res = await fetch(`${API_BASE_URL}/api/layers/config`, { signal });
  if (!res.ok) throw new Error(`레이어 설정 조회 실패 (${res.status})`);
  const data = await res.json();
  return {
    storageBackend: data.storageBackend,
    viirs: data.viirs
      ? {
          manifestPath: resolveAssetUrl(data.viirs.manifestPath),
          tileBasePath: resolveAssetUrl(data.viirs.tileBasePath),
        }
      : undefined,
    nasa: data.nasa
      ? {
          imagePath: resolveAssetUrl(data.nasa.imagePath),
          bounds: data.nasa.bounds,
        }
      : undefined,
    satellite: data.satellite
      ? {
          metaPath: resolveAssetUrl(data.satellite.metaPath, SATELLITE_API_BASE_URL),
        }
      : undefined,
  };
}

/** GET /api/assets/light-pollution/tiles */
export async function fetchLightPollutionTiles(
  options: BboxQuery & {
    maxBortle?: number;
    darkCategory?: string;
    year?: number;
    namespace?: string;
    includeEmpty?: boolean;
  } = {},
  signal?: AbortSignal
): Promise<LightPollutionTilesResponse> {
  const params = new URLSearchParams();
  appendBboxParams(params, options);
  if (options.maxBortle !== undefined) params.set("max_bortle", String(options.maxBortle));
  if (options.darkCategory) params.set("dark_category", options.darkCategory);
  if (options.year !== undefined) params.set("year", String(options.year));
  if (options.namespace) params.set("namespace", options.namespace);
  if (options.includeEmpty !== undefined) params.set("include_empty", String(options.includeEmpty));

  const qs = params.toString();
  const res = await fetch(
    `${API_BASE_URL}/api/assets/light-pollution/tiles${qs ? `?${qs}` : ""}`,
    { signal }
  );
  if (!res.ok) {
    throw new Error(`광공해 타일 API 응답 오류 (${res.status})`);
  }
  const data = await res.json();
  return {
    dataset: data.dataset,
    count: data.count ?? 0,
    tiles: (data.tiles || []).map((t: AssetTileItem) => ({
      ...t,
      url: resolveAssetUrl(t.url),
    })),
  };
}

/** GET /api/assets/viirs/latest */
export async function fetchViirsLatest(
  options: BboxQuery & {
    period?: string;
    namespace?: string;
    includeEmpty?: boolean;
  } = {},
  signal?: AbortSignal
): Promise<ViirsLatestResponse> {
  const params = new URLSearchParams();
  appendBboxParams(params, options);
  if (options.period) params.set("period", options.period);
  if (options.namespace) params.set("namespace", options.namespace);
  if (options.includeEmpty !== undefined) params.set("include_empty", String(options.includeEmpty));

  const qs = params.toString();
  const res = await fetch(
    `${API_BASE_URL}/api/assets/viirs/latest${qs ? `?${qs}` : ""}`,
    { signal }
  );
  if (!res.ok) {
    throw new Error(`NASA VIIRS API 응답 오류 (${res.status})`);
  }
  const data = await res.json();
  return {
    dataset: data.dataset,
    count: data.count ?? 0,
    tiles: (data.tiles || []).map((t: AssetTileItem) => ({
      ...t,
      url: resolveAssetUrl(t.url),
    })),
  };
}

/** GET /api/assets/satellite/latest */
export async function fetchSatelliteLatest(
  options: BboxQuery & {
    area?: string;
    namespace?: string;
  } = {},
  signal?: AbortSignal
): Promise<SatelliteLatestResponse> {
  const params = new URLSearchParams();
  params.set("area", options.area || "ea");
  appendBboxParams(params, options);
  if (options.namespace) params.set("namespace", options.namespace);

  const res = await fetch(
    `${SATELLITE_API_BASE_URL}/api/assets/satellite/latest?${params.toString()}`,
    { cache: "no-cache", signal }
  );
  if (!res.ok) {
    throw new Error(`위성 최신 타일 API 응답 오류 (${res.status})`);
  }
  const data = await res.json();
  return {
    observedAt: data.observedAt || "",
    observedAtKst: formatUtcToKst(data.observedAt || ""),
    area: data.area || "ea",
    namespace: data.namespace || "production",
    cloudCoveragePct: data.cloudCoveragePct,
    clearSkyRatio: data.clearSkyRatio,
    tileCount: data.tileCount ?? (data.tiles?.length || 0),
    tiles: (data.tiles || []).map((t: AssetTileItem) => ({
      ...t,
      url: resolveAssetUrl(t.url, SATELLITE_API_BASE_URL),
    })),
  };
}

/** GET /api/assets/satellite/frames */
export async function fetchSatelliteFrames(
  options: {
    area?: string;
    from?: string;
    to?: string;
    limit?: number;
    namespace?: string;
  } = {},
  signal?: AbortSignal
): Promise<SatelliteFramesResponse> {
  const params = new URLSearchParams();
  if (options.area) params.set("area", options.area);
  if (options.from) params.set("from", options.from);
  if (options.to) params.set("to", options.to);
  if (options.limit !== undefined) params.set("limit", String(options.limit));
  if (options.namespace) params.set("namespace", options.namespace);

  const qs = params.toString();
  const res = await fetch(
    `${SATELLITE_API_BASE_URL}/api/assets/satellite/frames${qs ? `?${qs}` : ""}`,
    { signal }
  );
  if (!res.ok) {
    throw new Error(`위성 프레임 목록 API 응답 오류 (${res.status})`);
  }
  const data = await res.json();
  return {
    ...data,
    frames: (data.frames || []).map((f: SatelliteFrame) => ({
      ...f,
      observedAtKst: formatUtcToKst(f.observedAt || ""),
      tiles: (f.tiles || []).map((t: AssetTileItem) => ({
        ...t,
        url: resolveAssetUrl(t.url, SATELLITE_API_BASE_URL),
      })),
    })),
  };
}

/** POST /api/assets/cache/invalidate */
export async function invalidateAssetsCache(
  prefix: "lp" | "viirs" | "satellite" | "all" = "all"
): Promise<Record<string, unknown>> {
  const res = await fetch(
    `${API_BASE_URL}/api/assets/cache/invalidate?prefix=${encodeURIComponent(prefix)}`,
    { method: "POST" }
  );
  if (!res.ok) {
    throw new Error(`캐시 무효화 요청 실패 (${res.status})`);
  }
  return res.json();
}

/** GET /api/satellite/meta (또는 /api/test/satellite/meta) */
export async function fetchSatelliteMeta(useTest = false): Promise<SatelliteMetaResult> {
  const endpoint = useTest ? "/api/test/satellite/meta" : "/api/satellite/meta";
  let res = await fetch(`${SATELLITE_API_BASE_URL}${endpoint}`, { cache: "no-cache" });
  if (!useTest && res.status === 404) {
    res = await fetch(`${SATELLITE_API_BASE_URL}/api/test/satellite/meta`, { cache: "no-cache" });
  }
  if (!res.ok) {
    throw new Error(`위성 메타데이터 응답 오류 (${res.status})`);
  }

  const data = await res.json();
  const fullImgUrl = resolveAssetUrl(data.imagePath || "", SATELLITE_API_BASE_URL);

  // tiled 응답의 tiles 맵을 배열로 정규화
  const normalizedTiles: AssetTileItem[] = [];
  if (data.tiles && typeof data.tiles === "object" && !Array.isArray(data.tiles)) {
    for (const [key, entry] of Object.entries(data.tiles)) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const tile = entry as any;
      if (tile?.hasData && tile?.url && Array.isArray(tile?.bounds) && tile.bounds.length === 4) {
        normalizedTiles.push({
          assetKey: `${data.observedAt || "latest"}_${key}`,
          hasData: true,
          url: resolveAssetUrl(tile.url, SATELLITE_API_BASE_URL),
          bounds: {
            south: tile.bounds[0],
            north: tile.bounds[1],
            west: tile.bounds[2],
            east: tile.bounds[3],
          },
          width: tile.width,
          height: tile.height,
          cloudCoveragePct: tile.cloudCoveragePct,
        });
      }
    }
  }

  return {
    observedAt: data.observedAt || "",
    observedAtKst: formatUtcToKst(data.observedAt || ""),
    imageUrl: fullImgUrl,
    bounds: data.bounds || { south: 20.0, north: 50.0, west: 100.0, east: 150.0 },
    isMock: Boolean(data.isMock),
    updatedAt: data.updatedAt,
    tiled: Boolean(data.tiled),
    area: data.area,
    cloudCoveragePct: data.cloudCoveragePct,
    clearSkyRatio: data.clearSkyRatio,
    tiles: normalizedTiles.length > 0 ? normalizedTiles : undefined,
  };
}

/** GET /api/satellite/manifests/{date_str} */
export async function fetchSatelliteDayManifest(
  dateStr: string,
  test = false,
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const params = new URLSearchParams();
  if (test) params.set("test", "true");
  const qs = params.toString();
  const res = await fetch(
    `${SATELLITE_API_BASE_URL}/api/satellite/manifests/${encodeURIComponent(dateStr)}${qs ? `?${qs}` : ""}`,
    { signal }
  );
  if (!res.ok) {
    throw new Error(`일자별 위성 매니페스트 조회 실패 (${res.status})`);
  }
  return res.json();
}

/** GET /api/stays */
export async function fetchStaysList(
  options: {
    maxBortle?: number;
    evalYear?: number;
    minSkyScore?: number;
    regionTag?: string;
    q?: string;
    limit?: number;
    offset?: number;
  } = {},
  signal?: AbortSignal
): Promise<StayListResponse> {
  const params = new URLSearchParams();
  if (options.maxBortle !== undefined) params.set("max_bortle", String(options.maxBortle));
  if (options.evalYear !== undefined) params.set("eval_year", String(options.evalYear));
  if (options.minSkyScore !== undefined) params.set("min_sky_score", String(options.minSkyScore));
  if (options.regionTag) params.set("region_tag", options.regionTag);
  if (options.q) params.set("q", options.q);
  if (options.limit !== undefined) params.set("limit", String(options.limit));
  if (options.offset !== undefined) params.set("offset", String(options.offset));

  const qs = params.toString();
  const res = await fetch(`${API_BASE_URL}/api/stays${qs ? `?${qs}` : ""}`, { signal });
  if (!res.ok) {
    throw new Error(`숙소 목록 API 응답 오류 (${res.status})`);
  }
  const data = await res.json();
  return {
    total: data.total ?? 0,
    count: data.count ?? (data.items?.length || 0),
    items: data.items || [],
  };
}

/** POST /api/stays */
export async function upsertStay(
  payload: StayUpsertRequest,
  signal?: AbortSignal
): Promise<StayItem> {
  const res = await fetch(`${API_BASE_URL}/api/stays`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  if (!res.ok) {
    throw new Error(`숙소 등록/수정 API 응답 오류 (${res.status})`);
  }
  return res.json();
}

/** GET /api/stays/nearby */
export async function fetchNearbyStays(
  lat: number,
  lon: number,
  limit = 10,
  maxBortle = 5,
  signal?: AbortSignal,
  extra?: { evalYear?: number; minSkyScore?: number }
): Promise<StayItem[]> {
  const params = new URLSearchParams({
    lat: lat.toFixed(6),
    lon: lon.toFixed(6),
    limit: String(limit),
    max_bortle: String(maxBortle),
  });
  if (extra?.evalYear !== undefined) params.set("eval_year", String(extra.evalYear));
  if (extra?.minSkyScore !== undefined) params.set("min_sky_score", String(extra.minSkyScore));

  const res = await fetch(`${API_BASE_URL}/api/stays/nearby?${params.toString()}`, {
    signal,
  });
  if (!res.ok) {
    throw new Error(`숙소 API 응답 오류 (${res.status})`);
  }
  return res.json();
}

/** GET /api/stays/{stay_id} */
export async function fetchStayDetail(stayId: string, signal?: AbortSignal): Promise<StayItem> {
  const res = await fetch(`${API_BASE_URL}/api/stays/${encodeURIComponent(stayId)}`, {
    signal,
  });
  if (!res.ok) {
    throw new Error(`숙소 상세 API 응답 오류 (${res.status})`);
  }
  return res.json();
}

/** GET /api/stays/{stay_id}/reviews */
export async function fetchStayReviews(
  stayId: string,
  options: { limit?: number; offset?: number } = {},
  signal?: AbortSignal
): Promise<StayReviewListResponse> {
  const params = new URLSearchParams();
  if (options.limit !== undefined) params.set("limit", String(options.limit));
  if (options.offset !== undefined) params.set("offset", String(options.offset));
  const qs = params.toString();

  const res = await fetch(
    `${API_BASE_URL}/api/stays/${encodeURIComponent(stayId)}/reviews${qs ? `?${qs}` : ""}`,
    { signal }
  );
  if (!res.ok) {
    throw new Error(`숙소 후기 목록 API 응답 오류 (${res.status})`);
  }
  const data = await res.json();
  const items: StayReviewItem[] = Array.isArray(data) ? data : data.items || [];
  return {
    total: data.total ?? items.length,
    count: data.count ?? items.length,
    items,
  };
}

/** POST /api/stays/{stay_id}/reviews */
export async function createStayReview(
  stayId: string,
  payload: StayReviewCreateRequest,
  signal?: AbortSignal
): Promise<StayReviewItem> {
  const res = await fetch(`${API_BASE_URL}/api/stays/${encodeURIComponent(stayId)}/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  if (!res.ok) {
    throw new Error(`숙소 후기 등록 API 응답 오류 (${res.status})`);
  }
  return res.json();
}

/** DELETE /api/stays/{stay_id}/reviews/{review_id} */
export async function deleteStayReview(
  stayId: string,
  reviewId: number,
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const res = await fetch(
    `${API_BASE_URL}/api/stays/${encodeURIComponent(stayId)}/reviews/${reviewId}`,
    {
      method: "DELETE",
      signal,
    }
  );
  if (!res.ok) {
    throw new Error(`숙소 후기 삭제 API 응답 오류 (${res.status})`);
  }
  return res.json();
}

/* ===========================
 * 관측 기록 API (/api/observations*)
 * =========================== */

export interface ObservationCreateRequest {
  stayId?: number | null;
  title: string;
  content?: string;
  tags?: string[];
  equipmentInfo?: string | null;
  status?: "DRAFT" | "PUBLISHED";
  locationName?: string | null;
  lat?: number | null;
  lon?: number | null;
  regionTag?: string | null;
  observedStartAt: string;
  observedEndAt: string;
  skyClarityScore?: number | null;
  bortleSnapshot?: number | null;
  autoLinkClouds?: boolean;
  cloudArea?: string | null;
}

export type ObservationUpdateRequest = Partial<
  Omit<ObservationCreateRequest, "autoLinkClouds" | "cloudArea">
> & {
  autoSyncClouds?: boolean;
};

/** GET /api/observations */
export async function fetchObservations(
  options: {
    status?: "DRAFT" | "PUBLISHED";
    stayId?: number;
    regionTag?: string;
    q?: string;
    limit?: number;
    offset?: number;
  } = {},
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const params = new URLSearchParams();
  if (options.status) params.set("status", options.status);
  if (options.stayId !== undefined) params.set("stay_id", String(options.stayId));
  if (options.regionTag) params.set("region_tag", options.regionTag);
  if (options.q) params.set("q", options.q);
  if (options.limit !== undefined) params.set("limit", String(options.limit));
  if (options.offset !== undefined) params.set("offset", String(options.offset));

  const qs = params.toString();
  const res = await fetch(`${API_BASE_URL}/api/observations${qs ? `?${qs}` : ""}`, { signal });
  if (!res.ok) throw new Error(`관측 기록 목록 조회 실패 (${res.status})`);
  return res.json();
}

/** POST /api/observations */
export async function createObservation(
  payload: ObservationCreateRequest,
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const res = await fetch(`${API_BASE_URL}/api/observations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  if (!res.ok) throw new Error(`관측 기록 등록 실패 (${res.status})`);
  return res.json();
}

/** GET /api/observations/{log_id} */
export async function fetchObservationDetail(
  logId: number,
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const res = await fetch(`${API_BASE_URL}/api/observations/${logId}`, { signal });
  if (!res.ok) throw new Error(`관측 기록 상세 조회 실패 (${res.status})`);
  return res.json();
}

/** PATCH /api/observations/{log_id} */
export async function updateObservation(
  logId: number,
  payload: ObservationUpdateRequest,
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const res = await fetch(`${API_BASE_URL}/api/observations/${logId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  if (!res.ok) throw new Error(`관측 기록 수정 실패 (${res.status})`);
  return res.json();
}

/** DELETE /api/observations/{log_id} */
export async function deleteObservation(
  logId: number,
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const res = await fetch(`${API_BASE_URL}/api/observations/${logId}`, {
    method: "DELETE",
    signal,
  });
  if (!res.ok) throw new Error(`관측 기록 삭제 실패 (${res.status})`);
  return res.json();
}

/** POST /api/observations/{log_id}/media */
export async function uploadObservationMedia(
  logId: number,
  file: File,
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE_URL}/api/observations/${logId}/media`, {
    method: "POST",
    body: form,
    signal,
  });
  if (!res.ok) throw new Error(`관측 사진 업로드 실패 (${res.status})`);
  const data = await res.json();
  if (typeof data?.url === "string") {
    data.url = resolveAssetUrl(data.url);
  }
  return data;
}

/** DELETE /api/observations/{log_id}/media/{media_id} */
export async function deleteObservationMedia(
  logId: number,
  mediaId: number,
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const res = await fetch(`${API_BASE_URL}/api/observations/${logId}/media/${mediaId}`, {
    method: "DELETE",
    signal,
  });
  if (!res.ok) throw new Error(`관측 사진 삭제 실패 (${res.status})`);
  return res.json();
}

/** POST /api/observations/{log_id}/clouds/sync */
export async function syncObservationClouds(
  logId: number,
  area = "ea",
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const params = new URLSearchParams({ area });
  const res = await fetch(
    `${API_BASE_URL}/api/observations/${logId}/clouds/sync?${params.toString()}`,
    {
      method: "POST",
      signal,
    }
  );
  if (!res.ok) throw new Error(`관측 구름 동기화 실패 (${res.status})`);
  return res.json();
}
