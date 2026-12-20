import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockMapCanvas } from "../../../components/Map/MockMapCanvas";
import { GuidePage } from "../../../components/Pages/GuidePage";
import { StayDetailPage } from "../../../components/Pages/StayDetailPage";
import { MOCK_SPOTS, MOCK_STAYS } from "../../../data/mockData";
import {
  getNoaQueueSnapshot,
  initNoaSdk,
  resetNoaSdkForTests,
  trackPageView,
} from "../index";

describe("UI instrumentation for MockMapCanvas, GuidePage, and StayDetailPage", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T06:00:00.000Z"));
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    window.sessionStorage.clear();
    resetNoaSdkForTests();
    initNoaSdk({
      apiBaseUrl: "https://api.mongku.party",
      autoFlush: false,
      initialPath: "/map",
    });
    trackPageView({ eventName: "map_page_view", pageName: "map_explorer", pagePath: "/map" });

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    resetNoaSdkForTests();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("emits finite map_view_change coordinates and zoom_level from MockMapCanvas fallback", () => {
    act(() => {
      root.render(
        React.createElement(MockMapCanvas, {
          stays: MOCK_STAYS,
          spots: MOCK_SPOTS,
          showOverlay: true,
          opacity: 0.85,
          overlayType: "viirs",
          showCloudOverlay: true,
          cloudOpacity: 0.75,
          mapType: "NORMAL",
          selectedStayId: null,
          onSelectStay: () => {},
          onSelectSpot: () => {},
        })
      );
    });

    const zoomInBtn = container.querySelector('button[aria-label="지도 확대"]') as HTMLButtonElement;
    expect(zoomInBtn).not.toBeNull();

    act(() => {
      zoomInBtn.click();
    });
    vi.advanceTimersByTime(1200);

    const events = getNoaQueueSnapshot().filter((e) => e.common.event.event_name === "map_view_change");
    expect(events).toHaveLength(1);
    const props = events[0].properties as {
      center_latitude: number;
      center_longitude: number;
      zoom_level: number;
    };
    expect(Number.isFinite(props.center_latitude)).toBe(true);
    expect(Number.isFinite(props.center_longitude)).toBe(true);
    expect(Number.isFinite(props.zoom_level)).toBe(true);
    expect(props.zoom_level).toBeGreaterThan(7);
  });

  it("emits guide_content_view when opening GuidePage modals", () => {
    trackPageView({ eventName: "guide_page_view", pageName: "guide", pagePath: "/guide" });
    act(() => {
      root.render(React.createElement(GuidePage, { onExploreMap: () => {} }));
    });

    const buttons = Array.from(container.querySelectorAll("button"));
    const tipsBtn = buttons.find((b) => b.textContent?.includes("선택 팁 보기"));
    expect(tipsBtn).toBeDefined();

    act(() => {
      tipsBtn!.click();
    });

    const guideEvents = getNoaQueueSnapshot().filter(
      (e) => e.common.event.event_name === "guide_content_view"
    );
    expect(guideEvents).toHaveLength(1);
    expect(guideEvents[0].properties).toEqual({ content_id: "guide_tips" });
  });

  it("emits stay_detail_view, stay_external_click, and simple review_write_start on StayDetailPage", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ items: [] }), { status: 200 }))
    );

    trackPageView({
      eventName: "stay_page_view",
      pageName: "stay_detail",
      pagePath: `/stays/${MOCK_STAYS[0].id}`,
    });

    await act(async () => {
      root.render(
        React.createElement(StayDetailPage, {
          stay: MOCK_STAYS[0],
          nearbySpot: MOCK_SPOTS[0],
          user: { id: 1, nickname: "테스터", analyticsUserId: null },
          selectionSource: "map_marker",
          onOpenSpotDetail: () => {},
          onWriteDetailedObservationForStay: () => {},
          onRequireLogin: () => {},
          onBackToMap: () => {},
        })
      );
      await Promise.resolve();
    });

    const detailEvents = getNoaQueueSnapshot().filter(
      (e) => e.common.event.event_name === "stay_detail_view"
    );
    expect(detailEvents).toHaveLength(1);
    expect(detailEvents[0].properties).toEqual({
      place_id: MOCK_STAYS[0].id,
      selection_source: "map_marker",
    });

    const naverLink = container.querySelector('a[href^="https://map.naver.com/"]') as HTMLAnchorElement;
    expect(naverLink).not.toBeNull();
    act(() => {
      naverLink.addEventListener("click", (ev) => ev.preventDefault());
      naverLink.click();
    });

    const extEvents = getNoaQueueSnapshot().filter(
      (e) => e.common.event.event_name === "stay_external_click"
    );
    expect(extEvents).toHaveLength(1);
    expect(extEvents[0].properties).toEqual({
      place_id: MOCK_STAYS[0].id,
      link_id: "naver_map_search",
    });

    const writeBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("한줄평 쓰기")
    );
    expect(writeBtn).toBeDefined();
    act(() => {
      writeBtn!.click();
    });

    const startEvents = getNoaQueueSnapshot().filter(
      (e) => e.common.event.event_name === "review_write_start"
    );
    expect(startEvents).toHaveLength(1);
    expect(startEvents[0].properties).toMatchObject({ review_type: "simple" });
  });
});
