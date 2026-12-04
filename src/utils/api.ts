import type { StayItem } from "../types/stay";
import type { LayerBounds } from "./mapLayerManager";

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_SATELLITE_API_BASE_URL ||
  "http://localhost:8000"
).replace(/\/$/, "");

export const SATELLITE_API_BASE_URL = (
  import.meta.env.VITE_SATELLITE_API_BASE_URL || API_BASE_URL
).replace(/\/$/, "");

export const SATELLITE_META_PATH =
  import.meta.env.VITE_SATELLITE_META_PATH || "/storage/satellite/latest_meta.json";

export interface SatelliteMetaResult {
  observedAt: string;
  observedAtKst: string;
  imageUrl: string;
  bounds: LayerBounds;
  isMock: boolean;
  updatedAt?: string;
}

function formatUtcToKst(isoStr: string): string {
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

export async function fetchNearbyStays(
  lat: number,
  lon: number,
  limit = 10,
  maxBortle = 5,
  signal?: AbortSignal
): Promise<StayItem[]> {
  const params = new URLSearchParams({
    lat: lat.toFixed(6),
    lon: lon.toFixed(6),
    limit: String(limit),
    max_bortle: String(maxBortle),
  });
  const res = await fetch(`${API_BASE_URL}/api/stays/nearby?${params.toString()}`, {
    signal,
  });
  if (!res.ok) {
    throw new Error(`숙소 API 응답 오류 (${res.status})`);
  }
  return res.json();
}

export async function fetchSatelliteMeta(): Promise<SatelliteMetaResult> {
  const buildUrl = (p: string) =>
    p.startsWith("http") ? p : `${SATELLITE_API_BASE_URL}${p.startsWith("/") ? "" : "/"}${p}`;

  let res = await fetch(buildUrl(SATELLITE_META_PATH), { cache: "no-cache" });
  // 운영 메타데이터가 아직 게시 전이면 테스트 메타데이터로 자동 폴백
  if (res.status === 404 && SATELLITE_META_PATH !== "/storage/test/satellite/latest_meta.json") {
    res = await fetch(buildUrl("/storage/test/satellite/latest_meta.json"), { cache: "no-cache" });
  }
  if (!res.ok) {
    throw new Error(`위성 메타데이터 응답 오류 (${res.status})`);
  }

  const data = await res.json();
  const rawImgPath: string = data.imagePath || "";
  const fullImgUrl = rawImgPath.startsWith("http")
    ? rawImgPath
    : `${SATELLITE_API_BASE_URL}${rawImgPath.startsWith("/") ? "" : "/"}${rawImgPath}`;

  return {
    observedAt: data.observedAt || "",
    observedAtKst: formatUtcToKst(data.observedAt || ""),
    imageUrl: fullImgUrl,
    bounds: data.bounds || { south: 28.0, north: 44.0, west: 120.0, east: 134.0 },
    isMock: Boolean(data.isMock),
    updatedAt: data.updatedAt,
  };
}
