import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  beginMapProgrammaticMove,
  flushNoaEvents,
  getNoaQueueSnapshot,
  initNoaSdk,
  notifyMapUserIdle,
  resetNoaSdkForTests,
  setMapInitialSnapshot,
  trackGuideContentView,
  trackPageView,
} from "../index";

describe("FIX-FE-001 defect regressions (QA-DEF-001, 004, 005, 006, 007)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T06:00:00.000Z"));
    window.localStorage.clear();
    window.sessionStorage.clear();
    resetNoaSdkForTests();
  });

  afterEach(() => {
    resetNoaSdkForTests();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("QA-DEF-001: splits 65 queued events into [50, 15] chunks with zero loss", async () => {
    initNoaSdk({
      apiBaseUrl: "https://api.mongku.party",
      autoFlush: false,
      initialPath: "/guide",
    });
    trackPageView({ eventName: "guide_page_view", pageName: "guide", pagePath: "/guide" });
    for (let i = 0; i < 64; i += 1) {
      trackGuideContentView({ contentId: `guide_item_${i}` });
    }
    expect(getNoaQueueSnapshot()).toHaveLength(65);

    const chunkLengths: number[] = [];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || "{}"));
      const events = body.events as Array<{ common: { event: { event_id: string } } }>;
      chunkLengths.push(events.length);
      return new Response(
        JSON.stringify({
          receivedAt: new Date().toISOString(),
          results: events.map((e, index) => ({
            index,
            eventId: e.common.event.event_id,
            status: "accepted",
          })),
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    await flushNoaEvents();
    expect(chunkLengths).toEqual([50, 15]);
    expect(getNoaQueueSnapshot()).toHaveLength(0);
  });

  it("QA-DEF-004: setInitialSnapshot resets programmaticMove and guards pending window", () => {
    initNoaSdk({
      apiBaseUrl: "https://api.mongku.party",
      autoFlush: false,
      initialPath: "/map",
    });
    trackPageView({ eventName: "map_page_view", pageName: "map_explorer", pagePath: "/map" });

    // Programmatic move before initial idle -> setInitialSnapshot clears programmaticMove
    beginMapProgrammaticMove();
    setMapInitialSnapshot({ lat: 37.75, lng: 128.35, zoom: 7 });

    // First user idle must NOT be swallowed
    notifyMapUserIdle({ lat: 37.85, lng: 128.45, zoom: 9 });
    // Calling setInitialSnapshot while pending must NOT clobber baseSnapshot
    setMapInitialSnapshot({ lat: 37.85, lng: 128.45, zoom: 9 });

    vi.advanceTimersByTime(1200);
    const mapEvents = getNoaQueueSnapshot().filter(
      (e) => e.common.event.event_name === "map_view_change"
    );
    expect(mapEvents).toHaveLength(1);
    expect(mapEvents[0].properties).toEqual({
      center_latitude: 37.85,
      center_longitude: 128.45,
      zoom_level: 9,
    });
  });

  it("QA-DEF-005: invokes navigator.locks.request(noa_v1_session_lock) during init", () => {
    const requestMock = vi.fn(async (_name: string, cb: () => unknown) => cb());
    vi.stubGlobal("navigator", {
      ...window.navigator,
      locks: { request: requestMock },
    });

    initNoaSdk({
      apiBaseUrl: "https://api.mongku.party",
      autoFlush: false,
      initialPath: "/map",
    });

    expect(requestMock).toHaveBeenCalledWith("noa_v1_session_lock", expect.any(Function));
  });

  it("QA-DEF-006: avoids hardcoded map_explorer previous_page on /guide reload and preserves screen on 30-min renewal", () => {
    // Seed an active session in localStorage & seqNo > 0 in sessionStorage without last_page_name
    initNoaSdk({
      apiBaseUrl: "https://api.mongku.party",
      autoFlush: false,
      initialPath: "/guide",
    });
    const sessionId = getNoaQueueSnapshot().length;
    expect(sessionId).toBe(0);
    window.sessionStorage.setItem("noa_v1_sequence_no", "2");
    window.sessionStorage.removeItem("noa_v1_last_page_name");

    resetNoaSdkForTests();
    initNoaSdk({
      apiBaseUrl: "https://api.mongku.party",
      autoFlush: false,
      initialPath: "/guide",
    });
    trackPageView({ eventName: "guide_page_view", pageName: "guide", pagePath: "/guide" });

    const guidePv = getNoaQueueSnapshot()[0];
    expect(guidePv.common.context.page.page_name).toBe("guide");
    expect(guidePv.common.context.page.previous_page).toBeNull();

    // Preserves actual current logical screen (spot_detail) on 30-min idle renewal inside notifyMapUserIdle
    trackPageView({
      eventName: "map_page_view",
      pageName: "spot_detail",
      pagePath: "/spot-detail",
    });
    setMapInitialSnapshot({ lat: 37.618, lng: 128.372, zoom: 9 });

    vi.advanceTimersByTime(30 * 60 * 1000);
    notifyMapUserIdle({ lat: 37.65, lng: 128.4, zoom: 10 });
    vi.advanceTimersByTime(1200);

    const renewedEvents = getNoaQueueSnapshot().slice(-2);
    expect(renewedEvents[0].common.event.event_name).toBe("map_page_view");
    expect(renewedEvents[0].common.context.page.page_name).toBe("spot_detail");
    expect(renewedEvents[0].common.context.page.page_path).toBe("/spot-detail");
    expect(renewedEvents[1].common.event.event_name).toBe("map_view_change");
    expect(renewedEvents[1].common.context.page.page_name).toBe("spot_detail");
  });

  it("QA-DEF-007: respects HTTP 429 Retry-After header seconds before retrying", async () => {
    initNoaSdk({
      apiBaseUrl: "https://api.mongku.party",
      autoFlush: false,
      initialPath: "/guide",
    });
    trackPageView({ eventName: "guide_page_view", pageName: "guide", pagePath: "/guide" });

    let attempt = 0;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      attempt += 1;
      const body = JSON.parse(String(init?.body || "{}"));
      if (attempt === 1) {
        return new Response("Rate Limited", {
          status: 429,
          headers: { "Retry-After": "5" },
        });
      }
      return new Response(
        JSON.stringify({
          receivedAt: new Date().toISOString(),
          results: body.events.map((e: { common: { event: { event_id: string } } }, idx: number) => ({
            index: idx,
            eventId: e.common.event.event_id,
            status: "accepted",
          })),
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    await flushNoaEvents();
    expect(attempt).toBe(1);

    await vi.advanceTimersByTimeAsync(4999);
    expect(attempt).toBe(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(attempt).toBe(2);
    expect(getNoaQueueSnapshot()).toHaveLength(0);
  });
});
