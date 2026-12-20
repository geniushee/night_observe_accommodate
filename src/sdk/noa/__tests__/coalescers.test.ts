import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  beginMapProgrammaticMove,
  commitOpacityChange,
  formatKstIsoMs,
  getNoaClientInstance,
  getNoaQueueSnapshot,
  initLayerOpacity,
  initNoaSdk,
  notifyMapUserIdle,
  notifyOpacityChange,
  resetNoaSdkForTests,
  setMapInitialSnapshot,
  trackMapBaseTypeChange,
  trackMapLayerToggle,
  trackPageView,
  trackStayDetailView,
} from "../index";

describe("map_view_change and map_layer_change v2 coalescers", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T06:00:00.000Z")); // 15:00:00.000 KST
    window.localStorage.clear();
    window.sessionStorage.clear();
    resetNoaSdkForTests();
    initNoaSdk({
      apiBaseUrl: "https://api.mongku.party",
      autoFlush: false,
      initialPath: "/map",
      initialSearch: "",
      initialReferrer: null,
      currentOrigin: "https://starlight.mongku.party",
    });
    trackPageView({ eventName: "map_page_view", pageName: "map_explorer", pagePath: "/map" });
    setMapInitialSnapshot({ lat: 37.75, lng: 128.35, zoom: 7 });
  });

  afterEach(() => {
    resetNoaSdkForTests();
    vi.useRealTimers();
  });

  it("coalesces rapid zoom/pan into 1 event at exact 1200ms boundary with lastIdleAt", () => {
    notifyMapUserIdle({ lat: 37.75, lng: 128.35, zoom: 8 });
    const expectedLastIdleAt = formatKstIsoMs(Date.now() + 500);
    vi.advanceTimersByTime(500);
    notifyMapUserIdle({ lat: 37.8, lng: 128.4, zoom: 10 });

    vi.advanceTimersByTime(1199);
    expect(getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_view_change")).toHaveLength(0);

    vi.advanceTimersByTime(1);
    const events = getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_view_change");
    expect(events).toHaveLength(1);
    expect(events[0].common.event.occurred_at).toBe(expectedLastIdleAt);
    expect(events[0].common.event.event_version).toBe(1);
    expect(events[0].properties).toEqual({
      center_latitude: 37.8,
      center_longitude: 128.4,
      zoom_level: 10,
    });
  });

  it("forces flush at maxWait 5000ms during continuous dragging", () => {
    for (let i = 0; i < 6; i += 1) {
      notifyMapUserIdle({ lat: 37.75 + (i + 1) * 0.01, lng: 128.35, zoom: 7 });
      if (i < 5) vi.advanceTimersByTime(950);
    }
    // 5 * 950 = 4750ms elapsed; advance remaining 250ms to hit 5000ms maxWait
    vi.advanceTimersByTime(250);
    const events = getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_view_change");
    expect(events).toHaveLength(1);
    expect(events[0].properties).toMatchObject({ center_latitude: 37.81, zoom_level: 7 });
  });

  it("applies deterministic 0.00049 vs 0.00050 no-op boundary and return-to-origin drop", () => {
    // 0.00049 with zoomDelta === 0 -> dropped
    notifyMapUserIdle({ lat: 37.75049, lng: 128.35, zoom: 7 });
    vi.advanceTimersByTime(1200);
    expect(getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_view_change")).toHaveLength(0);

    // Move away then return within < 0.0005 before 1200ms -> dropped
    notifyMapUserIdle({ lat: 38.0, lng: 128.5, zoom: 7 });
    vi.advanceTimersByTime(400);
    notifyMapUserIdle({ lat: 37.7502, lng: 128.3501, zoom: 7 });
    vi.advanceTimersByTime(1200);
    expect(getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_view_change")).toHaveLength(0);

    // 0.00050 -> emitted
    notifyMapUserIdle({ lat: 37.7505, lng: 128.35, zoom: 7 });
    vi.advanceTimersByTime(1200);
    expect(getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_view_change")).toHaveLength(1);
  });

  it("early-flushes across all 5 trigger paths and excludes programmatic panTo", () => {
    // 1. Before another tracked event
    notifyMapUserIdle({ lat: 37.8, lng: 128.4, zoom: 8 });
    vi.advanceTimersByTime(300);
    trackStayDetailView({ placeId: "101", selectionSource: "map_marker" });

    let q = getNoaQueueSnapshot();
    const mapIdx = q.findIndex((e) => e.common.event.event_name === "map_view_change");
    const stayIdx = q.findIndex((e) => e.common.event.event_name === "stay_detail_view");
    expect(mapIdx).toBeGreaterThan(-1);
    expect(stayIdx).toBeGreaterThan(mapIdx);
    expect(q[mapIdx].common.session.sequence_no).toBeLessThan(q[stayIdx].common.session.sequence_no);

    // 2. Before programmatic panTo, and subsequent panTo idle is excluded
    notifyMapUserIdle({ lat: 37.9, lng: 128.5, zoom: 9 });
    vi.advanceTimersByTime(200);
    beginMapProgrammaticMove();
    notifyMapUserIdle({ lat: 37.6, lng: 128.2, zoom: 9 }); // programmatic panTo idle -> ignored
    vi.advanceTimersByTime(2000);
    expect(getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_view_change")).toHaveLength(2);

    // 3. Route leave
    notifyMapUserIdle({ lat: 37.65, lng: 128.25, zoom: 10 });
    trackPageView({ eventName: "stay_page_view", pageName: "area_list", pagePath: "/area-list" });
    q = getNoaQueueSnapshot();
    const lastMapIdx = q.map((e) => e.common.event.event_name).lastIndexOf("map_view_change");
    const areaIdx = q.findIndex((e) => e.common.event.event_name === "stay_page_view");
    expect(lastMapIdx).toBeGreaterThan(-1);
    expect(lastMapIdx).toBeLessThan(areaIdx);

    // 4. visibilitychange hidden
    trackPageView({ eventName: "map_page_view", pageName: "map_explorer", pagePath: "/map" });
    notifyMapUserIdle({ lat: 37.7, lng: 128.3, zoom: 11 });
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_view_change")).toHaveLength(4);

    // 5. pagehide
    notifyMapUserIdle({ lat: 37.75, lng: 128.35, zoom: 12 });
    window.dispatchEvent(new Event("pagehide"));
    expect(getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_view_change")).toHaveLength(5);
  });

  it("handles 30-min rule A (expired before idle) and rule B (expired during pending sleep)", () => {
    // Rule A: 30 min idle before first user idle
    vi.advanceTimersByTime(30 * 60 * 1000);
    notifyMapUserIdle({ lat: 37.85, lng: 128.45, zoom: 9 });
    vi.advanceTimersByTime(1200);

    const afterRuleA = getNoaQueueSnapshot();
    const renewedPv = afterRuleA[1];
    const renewedView = afterRuleA[2];
    expect(renewedPv.common.event.event_name).toBe("map_page_view");
    expect(renewedPv.common.session.session_renewal_count).toBe(1);
    expect(renewedPv.common.session.sequence_no).toBe(1);
    expect(renewedView.common.event.event_name).toBe("map_view_change");
    expect(renewedView.common.session.session_id).toBe(renewedPv.common.session.session_id);
    expect(renewedView.common.session.sequence_no).toBe(2);

    // Rule B: window opens at t0 (Session B), then sleep 35 min before flush / next click
    const sessionBId = renewedPv.common.session.session_id;
    notifyMapUserIdle({ lat: 37.95, lng: 128.55, zoom: 10 });
    const idleCapturedAt = formatKstIsoMs(Date.now());
    // Simulate system sleep jump without firing timers yet, then waking on user click
    const realSetSystemTime = Date.now() + 35 * 60 * 1000;
    vi.setSystemTime(realSetSystemTime);
    trackStayDetailView({ placeId: "55", selectionSource: "list" });

    const all = getNoaQueueSnapshot();
    const ruleBView = all[3];
    const newSessionPv = all[4];
    const stayView = all[5];

    expect(ruleBView.common.event.event_name).toBe("map_view_change");
    expect(ruleBView.common.session.session_id).toBe(sessionBId);
    expect(ruleBView.common.session.sequence_no).toBe(3);
    expect(ruleBView.common.event.occurred_at).toBe(idleCapturedAt);

    expect(newSessionPv.common.event.event_name).toBe("map_page_view");
    expect(newSessionPv.common.session.session_id).not.toBe(sessionBId);
    expect(newSessionPv.common.session.session_renewal_count).toBe(2);
    expect(newSessionPv.common.session.sequence_no).toBe(1);
    expect(stayView.common.session.sequence_no).toBe(2);
    expect(getNoaClientInstance().getStateSnapshot().session?.session_renewal_count).toBe(2);
  });

  it("debounces opacity at 600ms, flushes on pointerup without duplicates, drops no-ops, and handles v2 rules", () => {
    initLayerOpacity("light_pollution", 0.85);
    initLayerOpacity("cloud", 0.75);

    // 599ms -> 0, 600ms -> 1 with 0.30000000000000004 rounded to 0.3
    notifyOpacityChange("light_pollution", 0.5);
    vi.advanceTimersByTime(200);
    notifyOpacityChange("light_pollution", 0.30000000000000004);
    vi.advanceTimersByTime(599);
    expect(getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_layer_change")).toHaveLength(0);

    vi.advanceTimersByTime(1);
    let layerEvents = getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_layer_change");
    expect(layerEvents).toHaveLength(1);
    expect(layerEvents[0].common.event.event_version).toBe(2);
    expect(layerEvents[0].properties).toEqual({
      layer_type: "light_pollution",
      change_type: "opacity",
      opacity: 0.3,
    });

    // pointerup/touchend/blur immediate flush + 0 duplicates
    notifyOpacityChange("cloud", 0.45, "2026-12-20T05:50:00.000Z");
    expect(commitOpacityChange("cloud")).toBe(true);
    vi.advanceTimersByTime(1000);
    layerEvents = getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_layer_change");
    expect(layerEvents).toHaveLength(2);
    expect(layerEvents[1].properties).toEqual({
      layer_type: "cloud",
      change_type: "opacity",
      opacity: 0.45,
      data_timestamp: "2026-12-20T14:50:00.000+09:00",
    });

    // Return to baseOpacity (0.45 -> 0.80 -> 0.45) -> dropped
    notifyOpacityChange("cloud", 0.8, null);
    vi.advanceTimersByTime(200);
    notifyOpacityChange("cloud", 0.45, null);
    vi.advanceTimersByTime(600);
    expect(getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_layer_change")).toHaveLength(2);

    // opacity === 0 must NOT emit toggle
    notifyOpacityChange("light_pollution", 0);
    commitOpacityChange("light_pollution");
    layerEvents = getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_layer_change");
    expect(layerEvents).toHaveLength(3);
    expect(layerEvents[2].properties).toEqual({
      layer_type: "light_pollution",
      change_type: "opacity",
      opacity: 0,
    });

    // map_type lowercase normalization & cloud toggle omitting empty timestamp
    trackMapBaseTypeChange("HYBRID");
    trackMapLayerToggle({ layerType: "cloud", enabled: false, dataTimestamp: null });
    layerEvents = getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_layer_change");
    expect(layerEvents).toHaveLength(5);
    expect(layerEvents[3].properties).toEqual({
      layer_type: "base_map",
      change_type: "map_type",
      map_type: "hybrid",
    });
    expect(layerEvents[4].properties).toEqual({
      layer_type: "cloud",
      change_type: "toggle",
      enabled: false,
    });
  });
});
