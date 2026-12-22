import type {
  StayItem,
  StayListResponse,
  StayReviewCreateRequest,
  StayReviewItem,
  StayReviewListResponse,
  StayReviewUpdateRequest,
  StayUpsertRequest,
} from "../types/stay";
import type {
  AdminDashboardEnvironment,
  AdminDashboardWindow,
  AdminEventsDashboardResponse,
  AgeGroupOption,
  AuthMeResponse,
  AuthSessionInfo,
  AuthUser,
  GenderOption,
  ObservationCategory,
  ObservationItem,
  ObservationListResponse,
  ObservationMediaItem,
  UserBlog,
} from "../types/mvp";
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

const KST_PARTS_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function parseIsoDateSafe(raw: string): Date | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // 타임존 오프셋(Z 또는 ±HH:MM)이 없는 ISO/공백 문자열은 UTC로 정규화
  const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  let normalized = trimmed;
  if (!hasOffset && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(trimmed)) {
    normalized = `${trimmed.replace(" ", "T")}Z`;
  }
  const dt = new Date(normalized);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function extractKstParts(dt: Date): {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
} {
  const parts = KST_PARTS_FORMATTER.formatToParts(dt);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  return {
    year: map.year || "1970",
    month: map.month || "01",
    day: map.day || "01",
    hour: map.hour || "00",
    minute: map.minute || "00",
  };
}

export function formatUtcToKst(isoStr: string): string {
  if (!isoStr) return "";
  const dt = parseIsoDateSafe(isoStr);
  if (!dt) return isoStr;
  const { year, month, day, hour, minute } = extractKstParts(dt);
  return `${year}-${month}-${day} ${hour}:${minute} KST`;
}

export function getNowKstDateAndTime(): { date: string; time: string } {
  const { year, month, day, hour, minute } = extractKstParts(new Date());
  return {
    date: `${year}-${month}-${day}`,
    time: `${hour}:${minute}`,
  };
}

export function isoToKstDateAndTime(isoStr: string): { date: string; time: string } {
  const dt = parseIsoDateSafe(isoStr);
  if (!dt) return getNowKstDateAndTime();
  const { year, month, day, hour, minute } = extractKstParts(dt);
  return {
    date: `${year}-${month}-${day}`,
    time: `${hour}:${minute}`,
  };
}

export function kstDateTimeToIso(date: string, time: string): string {
  const safeDate = date.trim();
  const safeTime = (time.trim() || "00:00").slice(0, 5);
  return `${safeDate}T${safeTime}:00+09:00`;
}

/* ===========================
 * 공통 인증/세션 Fetch (Single-flight Refresh)
 * =========================== */

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

let onAuthSessionLost: (() => void) | null = null;
export function setAuthSessionLostHandler(handler: (() => void) | null) {
  onAuthSessionLost = handler;
}

import { setNoaUserId } from "../sdk/noa";

let refreshPromise: Promise<boolean> | null = null;

export async function refreshAuthSession(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) {
        if (res.status === 401) {
          setNoaUserId(null);
          onAuthSessionLost?.();
        }
        return false;
      }
      try {
        const body = await res.clone().json();
        const analyticsUserId =
          body?.user?.analyticsUserId ?? body?.analyticsUserId ?? undefined;
        if (analyticsUserId !== undefined) {
          setNoaUserId(analyticsUserId);
        }
      } catch {
        // ignore optional body parse
      }
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

async function parseErrorBody(res: Response): Promise<{ code?: string; message: string }> {
  try {
    const data = await res.json();
    const detail = data?.detail;
    if (detail && typeof detail === "object") {
      return {
        code: typeof detail.code === "string" ? detail.code : undefined,
        message:
          typeof detail.message === "string"
            ? detail.message
            : typeof data?.message === "string"
              ? data.message
              : `요청 실패 (${res.status})`,
      };
    }
    if (typeof detail === "string") {
      return { message: detail };
    }
    if (typeof data?.message === "string") {
      return { code: typeof data?.code === "string" ? data.code : undefined, message: data.message };
    }
  } catch {
    // ignore non-JSON body
  }
  return { message: `요청 실패 (${res.status})` };
}

function isSessionLostCode(code?: string): boolean {
  return (
    code === "session_inactive" ||
    code === "refresh_reuse" ||
    code === "session_revoked"
  );
}

export async function apiFetch(
  pathOrUrl: string,
  options: RequestInit & { skipAuthRefresh?: boolean; baseUrl?: string } = {}
): Promise<Response> {
  const { skipAuthRefresh = false, baseUrl = API_BASE_URL, ...fetchInit } = options;
  const targetUrl =
    pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")
      ? pathOrUrl
      : `${baseUrl}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;

  const doRequest = () =>
    fetch(targetUrl, {
      ...fetchInit,
      credentials: "include",
    });

  let res = await doRequest();

  if (res.status === 401 && !skipAuthRefresh) {
    const errInfo = await parseErrorBody(res.clone());
    const shouldTryRefresh =
      errInfo.code === "token_expired" ||
      errInfo.code === "unauthenticated" ||
      errInfo.code === "not_authenticated" ||
      errInfo.code === "missing_access_token" ||
      !errInfo.code;

    if (shouldTryRefresh) {
      const refreshed = await refreshAuthSession();
      if (refreshed) {
        res = await doRequest();
      } else {
        throw new ApiError(errInfo.message, 401, errInfo.code);
      }
    } else {
      if (isSessionLostCode(errInfo.code)) {
        onAuthSessionLost?.();
      }
      throw new ApiError(errInfo.message, 401, errInfo.code);
    }
  }

  if (!res.ok) {
    const errInfo = await parseErrorBody(res);
    if (res.status === 401 && isSessionLostCode(errInfo.code)) {
      onAuthSessionLost?.();
    }
    throw new ApiError(errInfo.message, res.status, errInfo.code);
  }

  return res;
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

const TOUR_IMAGE_HTTP_RE = /^http:\/\/tong\.visitkorea\.or\.kr\//i;

/**
 * 숙소 썸네일 URL 정규화
 * - TourAPI `http://tong.visitkorea.or.kr/...` -> `https://` 업그레이드 (Mixed Content 방지)
 * - 상대 경로 또는 내부 스토리지 URL은 `resolveAssetUrl`로 정규화
 */
export function normalizeStayImageUrl(rawUrl?: string | null): string {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  if (TOUR_IMAGE_HTTP_RE.test(trimmed)) {
    return trimmed.replace(/^http:\/\//i, "https://");
  }
  return resolveAssetUrl(trimmed);
}

function toFiniteNumberOrNull(val: unknown): number | null {
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

/**
 * 백엔드 `/api/stays*` 응답(camelCase: `firstImage`, `areaCode`, `sigunguCode`, 숫자 `id`) 및
 * 레거시 JSON(`firstimage`, `areacode`, `sigungucode`)을 단일 `StayItem` 형태로 정규화
 */
export function normalizeStayItem(raw: Record<string, unknown> | StayItem): StayItem {
  const r = raw as Record<string, unknown>;
  const firstImage = normalizeStayImageUrl(
    (r.firstImage ?? r.firstimage) as string | null | undefined
  );
  const areaCode = String(r.areaCode ?? r.areacode ?? "").trim();
  const sigunguCode = String(r.sigunguCode ?? r.sigungucode ?? "").trim();
  const distanceKm = toFiniteNumberOrNull(r.distanceKm);

  const rawSummary = r.reviewSummary as
    | { count?: unknown; avgRating?: unknown; avgSkyClarity?: unknown }
    | null
    | undefined;
  const reviewSummary =
    rawSummary && typeof rawSummary === "object"
      ? {
          count: typeof rawSummary.count === "number" ? rawSummary.count : 0,
          avgRating: toFiniteNumberOrNull(rawSummary.avgRating),
          avgSkyClarity: toFiniteNumberOrNull(rawSummary.avgSkyClarity),
        }
      : null;

  const reviewCount =
    typeof r.reviewCount === "number"
      ? r.reviewCount
      : reviewSummary
        ? reviewSummary.count
        : undefined;
  const avgRating =
    r.avgRating !== undefined
      ? toFiniteNumberOrNull(r.avgRating)
      : reviewSummary
        ? reviewSummary.avgRating
        : undefined;

  return {
    id: String(r.id ?? ""),
    externalContentId:
      typeof r.externalContentId === "string" && r.externalContentId
        ? r.externalContentId
        : undefined,
    title: typeof r.title === "string" ? r.title : "",
    addr1: typeof r.addr1 === "string" ? r.addr1 : "",
    addr2: typeof r.addr2 === "string" ? r.addr2 : "",
    tel: typeof r.tel === "string" ? r.tel : "",
    firstImage,
    firstimage: firstImage,
    lat: typeof r.lat === "number" && Number.isFinite(r.lat) ? r.lat : 0,
    lon: typeof r.lon === "number" && Number.isFinite(r.lon) ? r.lon : 0,
    lpValue: toFiniteNumberOrNull(r.lpValue),
    lpEvalYear: toFiniteNumberOrNull(r.lpEvalYear),
    bortle: toFiniteNumberOrNull(r.bortle),
    bortleName: typeof r.bortleName === "string" ? r.bortleName : "",
    skyScore: toFiniteNumberOrNull(r.skyScore),
    regionTag: typeof r.regionTag === "string" ? r.regionTag : "",
    areaCode,
    sigunguCode,
    areacode: areaCode,
    sigungucode: sigunguCode,
    naverPlaceId: typeof r.naverPlaceId === "string" ? r.naverPlaceId : null,
    naverMapUrl: typeof r.naverMapUrl === "string" && r.naverMapUrl ? r.naverMapUrl : undefined,
    naverMapAppUrl:
      typeof r.naverMapAppUrl === "string" && r.naverMapAppUrl ? r.naverMapAppUrl : undefined,
    evaluatedAt: typeof r.evaluatedAt === "string" ? r.evaluatedAt : null,
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : null,
    ...(distanceKm !== null ? { distanceKm } : {}),
    reviewSummary,
    ...(reviewCount !== undefined ? { reviewCount } : {}),
    ...(avgRating !== undefined ? { avgRating } : {}),
  };
}

/** GET /api/stays */
export async function fetchStaysList(
  options: BboxQuery & {
    maxBortle?: number;
    evalYear?: number;
    minSkyScore?: number;
    regionTag?: string;
    q?: string;
    sort?: "bortle_asc" | "sky_score_desc";
    limit?: number;
    offset?: number;
  } = {},
  signal?: AbortSignal
): Promise<StayListResponse> {
  const params = new URLSearchParams();
  appendBboxParams(params, options);
  if (options.maxBortle !== undefined) params.set("max_bortle", String(options.maxBortle));
  if (options.evalYear !== undefined) params.set("eval_year", String(options.evalYear));
  if (options.minSkyScore !== undefined) params.set("min_sky_score", String(options.minSkyScore));
  if (options.regionTag) params.set("region_tag", options.regionTag);
  if (options.q) params.set("q", options.q);
  if (options.sort) params.set("sort", options.sort);
  if (options.limit !== undefined) params.set("limit", String(options.limit));
  if (options.offset !== undefined) params.set("offset", String(options.offset));

  const qs = params.toString();
  const res = await fetch(`${API_BASE_URL}/api/stays${qs ? `?${qs}` : ""}`, { signal });
  if (!res.ok) {
    throw new Error(`숙소 목록 API 응답 오류 (${res.status})`);
  }
  const data = await res.json();
  const rawItems = Array.isArray(data.items) ? data.items : [];
  return {
    total: data.total ?? 0,
    count: data.count ?? rawItems.length,
    items: rawItems.map(normalizeStayItem),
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
  return normalizeStayItem(await res.json());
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
  const data = await res.json();
  return Array.isArray(data) ? data.map(normalizeStayItem) : [];
}

/** GET /api/stays/{stay_id} */
export async function fetchStayDetail(stayId: string, signal?: AbortSignal): Promise<StayItem> {
  const res = await fetch(`${API_BASE_URL}/api/stays/${encodeURIComponent(stayId)}`, {
    signal,
  });
  if (!res.ok) {
    throw new Error(`숙소 상세 API 응답 오류 (${res.status})`);
  }
  return normalizeStayItem(await res.json());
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

  const res = await apiFetch(
    `/api/stays/${encodeURIComponent(stayId)}/reviews${qs ? `?${qs}` : ""}`,
    { signal, skipAuthRefresh: true }
  );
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
  const res = await apiFetch(`/api/stays/${encodeURIComponent(stayId)}/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  return res.json();
}

/** PATCH /api/stays/{stay_id}/reviews/{review_id} */
export async function updateStayReview(
  stayId: string,
  reviewId: number,
  payload: StayReviewUpdateRequest,
  signal?: AbortSignal
): Promise<StayReviewItem> {
  const res = await apiFetch(
    `/api/stays/${encodeURIComponent(stayId)}/reviews/${reviewId}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    }
  );
  return res.json();
}

/** DELETE /api/stays/{stay_id}/reviews/{review_id} */
export async function deleteStayReview(
  stayId: string,
  reviewId: number,
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const res = await apiFetch(
    `/api/stays/${encodeURIComponent(stayId)}/reviews/${reviewId}`,
    {
      method: "DELETE",
      signal,
    }
  );
  return res.json();
}

/* ===========================
 * 인증 · 프로필 · 블로그 · 세션 API
 * =========================== */

export function getGoogleLoginUrl(nextPath = "/"): string {
  const safeNext = nextPath.startsWith("/") ? nextPath : "/";
  return `${API_BASE_URL}/api/auth/google/start?next=${encodeURIComponent(safeNext)}`;
}

/** GET /api/auth/me (canRefresh가 true이면 자동 refresh 후 재조회) */
export async function fetchMe(signal?: AbortSignal): Promise<AuthMeResponse> {
  const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
    credentials: "include",
    cache: "no-store",
    signal,
  });
  if (!res.ok) {
    throw new ApiError(`인증 상태 조회 실패 (${res.status})`, res.status);
  }
  const data = (await res.json()) as AuthMeResponse;
  if (!data.authenticated && data.canRefresh) {
    const refreshed = await refreshAuthSession();
    if (refreshed) {
      const retryRes = await fetch(`${API_BASE_URL}/api/auth/me`, {
        credentials: "include",
        cache: "no-store",
        signal,
      });
      if (retryRes.ok) {
        return retryRes.json();
      }
    }
  }
  return data;
}

/** POST /api/auth/session/heartbeat */
export async function sendSessionHeartbeat(signal?: AbortSignal): Promise<Record<string, unknown>> {
  const res = await apiFetch("/api/auth/session/heartbeat", {
    method: "POST",
    signal,
  });
  return res.json();
}

/** GET /api/auth/sessions */
export async function fetchAuthSessions(
  signal?: AbortSignal
): Promise<{ items: AuthSessionInfo[] }> {
  const res = await apiFetch("/api/auth/sessions", { signal });
  const data = await res.json();
  const rawItems = Array.isArray(data?.items)
    ? data.items
    : Array.isArray(data?.sessions)
      ? data.sessions
      : [];
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    items: rawItems.map((item: any) => ({
      ...item,
      sid: String(item.sid || item.id || ""),
    })),
  };
}

/** DELETE /api/auth/sessions/{sid} */
export async function revokeAuthSession(
  sid: string,
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const res = await apiFetch(`/api/auth/sessions/${encodeURIComponent(sid)}`, {
    method: "DELETE",
    signal,
  });
  return res.json();
}

/** POST /api/auth/logout */
export async function logoutCurrent(signal?: AbortSignal): Promise<Record<string, unknown>> {
  const res = await apiFetch("/api/auth/logout", {
    method: "POST",
    skipAuthRefresh: true,
    signal,
  });
  return res.json();
}

/** POST /api/auth/logout-all */
export async function logoutAll(signal?: AbortSignal): Promise<Record<string, unknown>> {
  const res = await apiFetch("/api/auth/logout-all", {
    method: "POST",
    skipAuthRefresh: true,
    signal,
  });
  return res.json();
}

/** PATCH /api/users/me/profile */
export async function updateMyProfile(
  payload: {
    nickname?: string;
    gender?: GenderOption | null;
    ageGroup?: AgeGroupOption | null;
    contactEmail?: string | null;
  },
  signal?: AbortSignal
): Promise<{ user: AuthUser }> {
  const res = await apiFetch("/api/users/me/profile", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  return res.json();
}

/** PUT /api/users/me/blogs */
export async function updateMyBlogs(
  blogs: UserBlog[],
  signal?: AbortSignal
): Promise<{ blogs: UserBlog[] }> {
  const res = await apiFetch("/api/users/me/blogs", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ blogs }),
    signal,
  });
  return res.json();
}

/* ===========================
 * 관측 기록 API (/api/observations*)
 * =========================== */

export interface ObservationCreateRequest {
  stayId?: number | null;
  title: string;
  content?: string;
  category?: ObservationCategory;
  sourceBlogId?: number | null;
  externalUrl?: string | null;
  tags?: string[];
  equipmentInfo?: string | null;
  status?: "DRAFT" | "PUBLISHED";
  locationName?: string | null;
  lat?: number | null;
  lon?: number | null;
  regionTag?: string | null;
  observedStartAt: string;
  observedEndAt?: string | null;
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

export function normalizeObservationItem(raw: ObservationItem): ObservationItem {
  const media = Array.isArray(raw.media)
    ? raw.media.map((m: ObservationMediaItem) => ({
        ...m,
        url: resolveAssetUrl(m.url),
      }))
    : undefined;

  const coverMediaUrl =
    typeof raw.coverMediaUrl === "string" && raw.coverMediaUrl.trim()
      ? resolveAssetUrl(raw.coverMediaUrl)
      : raw.coverMediaUrl ?? null;

  const mediaCount =
    typeof raw.mediaCount === "number"
      ? raw.mediaCount
      : media
        ? media.length
        : 0;

  return {
    ...raw,
    coverMediaUrl,
    mediaCount,
    ...(media !== undefined ? { media } : {}),
  };
}

/** GET /api/observations */
export async function fetchObservations(
  options: BboxQuery & {
    status?: "DRAFT" | "PUBLISHED" | "ALL";
    mine?: boolean;
    category?: ObservationCategory;
    stayId?: number;
    regionTag?: string;
    q?: string;
    limit?: number;
    offset?: number;
  } = {},
  signal?: AbortSignal
): Promise<ObservationListResponse> {
  const params = new URLSearchParams();
  appendBboxParams(params, options);
  if (options.status) params.set("status", options.status);
  if (options.mine !== undefined) params.set("mine", String(options.mine));
  if (options.category) params.set("category", options.category);
  if (options.stayId !== undefined) params.set("stay_id", String(options.stayId));
  if (options.regionTag) params.set("region_tag", options.regionTag);
  if (options.q) params.set("q", options.q);
  if (options.limit !== undefined) params.set("limit", String(options.limit));
  if (options.offset !== undefined) params.set("offset", String(options.offset));

  const qs = params.toString();
  const res = await apiFetch(`/api/observations${qs ? `?${qs}` : ""}`, {
    signal,
    skipAuthRefresh: !options.mine,
  });
  const data = await res.json();
  const rawItems: ObservationItem[] = Array.isArray(data) ? data : data.items || [];
  return {
    total: data.total ?? rawItems.length,
    count: data.count ?? rawItems.length,
    items: rawItems.map(normalizeObservationItem),
  };
}

/** POST /api/observations */
export async function createObservation(
  payload: ObservationCreateRequest,
  signal?: AbortSignal
): Promise<ObservationItem> {
  const res = await apiFetch("/api/observations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  return normalizeObservationItem(await res.json());
}

/** GET /api/observations/{log_id} */
export async function fetchObservationDetail(
  logId: number,
  signal?: AbortSignal
): Promise<ObservationItem> {
  const res = await apiFetch(`/api/observations/${logId}`, { signal });
  return normalizeObservationItem(await res.json());
}

/** PATCH /api/observations/{log_id} */
export async function updateObservation(
  logId: number,
  payload: ObservationUpdateRequest,
  signal?: AbortSignal
): Promise<ObservationItem> {
  const res = await apiFetch(`/api/observations/${logId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  return normalizeObservationItem(await res.json());
}

/** DELETE /api/observations/{log_id} */
export async function deleteObservation(
  logId: number,
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const res = await apiFetch(`/api/observations/${logId}`, {
    method: "DELETE",
    signal,
  });
  return res.json();
}

/** POST /api/observations/{log_id}/media */
export async function uploadObservationMedia(
  logId: number,
  file: File,
  signal?: AbortSignal
): Promise<ObservationMediaItem> {
  const form = new FormData();
  form.append("file", file);
  const res = await apiFetch(`/api/observations/${logId}/media`, {
    method: "POST",
    body: form,
    signal,
  });
  const data = (await res.json()) as ObservationMediaItem;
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
  const res = await apiFetch(`/api/observations/${logId}/media/${mediaId}`, {
    method: "DELETE",
    signal,
  });
  return res.json();
}

/** POST /api/observations/{log_id}/clouds/sync */
export async function syncObservationClouds(
  logId: number,
  area = "ea",
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const params = new URLSearchParams({ area });
  const res = await apiFetch(
    `/api/observations/${logId}/clouds/sync?${params.toString()}`,
    {
      method: "POST",
      signal,
    }
  );
  return res.json();
}

/* ===========================
 * 관리자 NOA 수집 대시보드 API
 * =========================== */

/** GET /api/admin/events/dashboard */
export async function fetchEventsDashboard(
  options: {
    window?: AdminDashboardWindow;
    environment?: AdminDashboardEnvironment;
    recentLimit?: number;
  } = {},
  signal?: AbortSignal
): Promise<AdminEventsDashboardResponse> {
  const params = new URLSearchParams();
  params.set("window", options.window ?? "24h");
  params.set("environment", options.environment ?? "all");
  const limit = options.recentLimit ?? 20;
  const clampedLimit = Math.min(50, Math.max(1, Math.round(limit)));
  params.set("recentLimit", String(clampedLimit));

  const res = await apiFetch(`/api/admin/events/dashboard?${params.toString()}`, {
    signal,
  });
  return res.json();
}
