import {
  PATH_RE,
  REFERRER_RE,
  type MapTypeNormalized,
  type NoaDeviceContext,
  type NoaDeviceType,
  type NoaTrafficTouch,
} from "./types";

export const UTM_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
] as const;

export type UtmKey = (typeof UTM_KEYS)[number];
export type UtmParams = Partial<Record<UtmKey, string>>;

/**
 * Sanitizes logical/URL path: always starts with `/`, strips query/hash/whitespace.
 */
export function sanitizePath(rawPath?: string | null): string {
  if (!rawPath || typeof rawPath !== "string") return "/";
  const beforeQuery = rawPath.split("?")[0].split("#")[0].replace(/\s+/g, "");
  if (!beforeQuery) return "/";
  const withSlash = beforeQuery.startsWith("/") ? beforeQuery : `/${beforeQuery}`;
  const collapsed = withSlash.replace(/\/{2,}/g, "/");
  return PATH_RE.test(collapsed) ? collapsed : "/";
}

/**
 * Sanitizes document referrer: allows external http(s) origins only, strips userinfo,
 * query string, and hash fragment. Same-origin or invalid referrers return `null`.
 */
export function sanitizeReferrer(
  rawReferrer?: string | null,
  currentOrigin?: string | null
): string | null {
  if (!rawReferrer || typeof rawReferrer !== "string") return null;
  const trimmed = rawReferrer.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (currentOrigin && parsed.origin === currentOrigin) {
      return null;
    }
    const cleanPathname = parsed.pathname.replace(/\s+/g, "");
    const normalized = `${parsed.origin}${cleanPathname || "/"}`;
    return REFERRER_RE.test(normalized) ? normalized : null;
  } catch {
    return null;
  }
}

/**
 * Extracts non-empty `utm_*` 5 params; omits blank/whitespace values.
 */
export function extractUtmParams(rawSearch?: string | null): UtmParams {
  if (!rawSearch || typeof rawSearch !== "string") return {};
  const query = rawSearch.startsWith("?") ? rawSearch : `?${rawSearch}`;
  const params = new URLSearchParams(query);
  const out: UtmParams = {};

  for (const key of UTM_KEYS) {
    const val = params.get(key);
    if (val !== null) {
      const trimmed = val.trim();
      if (trimmed.length > 0) {
        out[key] = trimmed;
      }
    }
  }
  return out;
}

export function buildTrafficTouch(options: {
  landingPage: string;
  referrer?: string | null;
  currentOrigin?: string | null;
  search?: string | null;
}): NoaTrafficTouch {
  const utms = extractUtmParams(options.search);
  return {
    landing_page: sanitizePath(options.landingPage),
    referrer: sanitizeReferrer(options.referrer, options.currentOrigin),
    ...utms,
  };
}

/**
 * Detects device_type and CSS pixel viewport dimensions.
 */
export function detectDeviceContext(win?: Window): NoaDeviceContext {
  const targetWin = win ?? (typeof window !== "undefined" ? window : undefined);
  if (!targetWin) {
    return { device_type: "unknown" };
  }

  const width = Math.max(0, Math.round(Number(targetWin.innerWidth) || 0));
  const height = Math.max(0, Math.round(Number(targetWin.innerHeight) || 0));
  const ua = typeof targetWin.navigator?.userAgent === "string" ? targetWin.navigator.userAgent : "";

  let deviceType: NoaDeviceType = "desktop";
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    deviceType = "tablet";
  } else if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) {
    deviceType = "mobile";
  } else if (width > 0 && width < 768) {
    deviceType = "mobile";
  } else if (width >= 768 && width < 1024 && /touch/i.test(ua)) {
    deviceType = "tablet";
  }

  return {
    device_type: deviceType,
    viewport_width: width,
    viewport_height: height,
  };
}

/**
 * Normalizes opacity into [0, 1] rounded to 2 decimal places. Returns null if non-finite.
 */
export function normalizeOpacity(raw: number): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const clamped = Math.min(1, Math.max(0, raw));
  return Math.round(clamped * 100) / 100;
}

/**
 * Normalizes mapType (`NORMAL` | `HYBRID` | `osm`) to lowercase enum.
 */
export function normalizeMapType(raw: string): MapTypeNormalized | null {
  if (typeof raw !== "string") return null;
  const lower = raw.trim().toLowerCase();
  if (lower === "normal" || lower === "hybrid" || lower === "osm") {
    return lower;
  }
  return null;
}
