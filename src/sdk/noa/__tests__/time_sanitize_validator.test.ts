import { afterEach, describe, expect, it, vi } from "vitest";
import {
  extractUtmParams,
  formatKstIsoMs,
  generateUuidV4,
  isValidKstIsoMs,
  keepKnown,
  normalizeMapType,
  normalizeOpacity,
  sanitizePath,
  sanitizeReferrer,
  toKstIsoMsSafe,
  UUID_V4_RE,
  validateNoaEvent,
} from "../index";

describe("time, sanitize, and validator", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("formats KST ISO ms (29 chars) regardless of host timezone and validates calendar dates", () => {
    const utcMs = Date.UTC(2026, 1, 28, 15, 30, 45, 7); // 2026-03-01 00:30:45.007 KST
    const kst = formatKstIsoMs(utcMs);
    expect(kst).toBe("2026-03-01T00:30:45.007+09:00");
    expect(kst).toHaveLength(29);
    expect(isValidKstIsoMs(kst)).toBe(true);

    // Invalid calendar dates must fail
    expect(isValidKstIsoMs("2026-02-30T12:00:00.000+09:00")).toBe(false);
    expect(isValidKstIsoMs("2026-04-31T12:00:00.000+09:00")).toBe(false);
    expect(isValidKstIsoMs("2026-03-01T00:30:45.007Z")).toBe(false);

    expect(toKstIsoMsSafe("2026-12-20T06:00:00.000Z")).toBe("2026-12-20T15:00:00.000+09:00");
    expect(toKstIsoMsSafe("")).toBeUndefined();
    expect(toKstIsoMsSafe(null)).toBeUndefined();
  });

  it("generates lowercase UUID v4 via randomUUID and CSPRNG fallback", () => {
    const id1 = generateUuidV4();
    expect(id1).toMatch(UUID_V4_RE);

    const origCrypto = globalThis.crypto;
    vi.stubGlobal("crypto", {
      getRandomValues: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i += 1) arr[i] = (i * 17 + 3) & 0xff;
        return arr;
      },
    });
    const id2 = generateUuidV4();
    expect(id2).toMatch(UUID_V4_RE);
    vi.stubGlobal("crypto", origCrypto);
  });

  it("sanitizes page_path, referrer, and utm parameters strictly", () => {
    expect(sanitizePath("/stays/123?tab=review#top")).toBe("/stays/123");
    expect(sanitizePath("  map ?a=1 ")).toBe("/map");
    expect(sanitizePath("")).toBe("/");

    expect(
      sanitizeReferrer(
        "https://user:pass@www.google.com/search?q=stars#frag",
        "https://starlight.mongku.party"
      )
    ).toBe("https://www.google.com/search");
    expect(
      sanitizeReferrer(
        "https://starlight.mongku.party/guide",
        "https://starlight.mongku.party"
      )
    ).toBeNull();
    expect(sanitizeReferrer("javascript:alert(1)", "https://starlight.mongku.party")).toBeNull();

    expect(
      extractUtmParams("?utm_source=google&utm_medium=   &utm_campaign=winter&foo=bar")
    ).toEqual({
      utm_source: "google",
      utm_campaign: "winter",
    });
  });

  it("normalizes opacity and map_type deterministically", () => {
    expect(normalizeOpacity(0.30000000000000004)).toBe(0.3);
    expect(normalizeOpacity(-0.5)).toBe(0);
    expect(normalizeOpacity(1.5)).toBe(1);
    expect(normalizeOpacity(Number.NaN)).toBeNull();
    expect(normalizeOpacity(Number.POSITIVE_INFINITY)).toBeNull();

    expect(normalizeMapType("NORMAL")).toBe("normal");
    expect(normalizeMapType("HYBRID")).toBe("hybrid");
    expect(normalizeMapType("osm")).toBe("osm");
    expect(normalizeMapType("TERRAIN")).toBeNull();
  });

  it("strips unknown keys with keepKnown and enforces schema rules in validateNoaEvent", () => {
    const baseEvent = {
      common: {
        event: {
          event_id: generateUuidV4(),
          event_name: "map_layer_change",
          schema_version: 1,
          event_version: 2,
          occurred_at: "2026-12-20T15:00:00.000+09:00",
          sent_at: "2026-12-20T15:00:01.000+09:00",
          environment: "development",
          sdk_version: "0.1.0",
          extra_bad: "strip-me",
        },
        user: {
          anonymous_id: generateUuidV4(),
          user_id: null,
        },
        session: {
          session_id: generateUuidV4(),
          session_started_at: "2026-12-20T15:00:00.000+09:00",
          session_renewal_count: 0,
          tab_no: 1,
          sequence_no: 1,
        },
        context: {
          page: {
            page_name: "map_explorer",
            page_view_id: generateUuidV4(),
            page_path: "/map",
            feature_name: "layer_control",
          },
          traffic: {
            first_touch: { landing_page: "/map", referrer: null },
            session_touch: { landing_page: "/map", referrer: null },
          },
        },
      },
      properties: {
        layer_type: "light_pollution",
        change_type: "opacity",
        opacity: 0.3,
        unexpected_prop: 123,
      },
    };

    const cleaned = keepKnown(baseEvent)!;
    expect((cleaned.properties as Record<string, unknown>).unexpected_prop).toBeUndefined();
    expect(validateNoaEvent(baseEvent).valid).toBe(true);

    // received_at is forbidden
    const withReceivedAt = structuredClone(baseEvent) as unknown as Record<string, unknown>;
    ((withReceivedAt.common as Record<string, unknown>).event as Record<string, unknown>).received_at =
      "2026-12-20T15:00:02.000+09:00";
    expect(validateNoaEvent(withReceivedAt).valid).toBe(false);

    // Mutual exclusion: opacity branch forbids enabled
    const badOpacity = structuredClone(baseEvent);
    (badOpacity.properties as Record<string, unknown>).enabled = true;
    expect(validateNoaEvent(badOpacity).valid).toBe(false);

    // auth_login_result success requires non-null UUID v4 user_id
    const badAuth = {
      ...baseEvent,
      common: {
        ...baseEvent.common,
        event: { ...baseEvent.common.event, event_name: "auth_login_result", event_version: 1 },
        user: {
          ...baseEvent.common.user,
          user_id: null as string | null,
        },
        context: {
          ...baseEvent.common.context,
          page: { ...baseEvent.common.context.page, feature_name: "login" },
        },
      },
      properties: { provider: "google", result: "success" },
    };
    expect(validateNoaEvent(badAuth).valid).toBe(false);
    badAuth.common.user.user_id = generateUuidV4();
    expect(validateNoaEvent(badAuth).valid).toBe(true);
  });
});
