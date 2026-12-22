import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AreaExplorePanel } from "../../components/Map/AreaExplorePanel";
import { NaverMap } from "../../components/Map/NaverMap";
import type { ObservationItem } from "../../types/mvp";
import { normalizeStayItem } from "../api";

const SAMPLE_STAYS = [
  normalizeStayItem({
    id: 1,
    title: "평창 별빛 펜션",
    addr1: "강원 평창군 봉평면",
    lat: 37.63,
    lon: 128.35,
    bortle: 4,
    lpValue: 7,
    bortleName: "Bortle 4 (시골/교외 전환, 은하수 뚜렷)",
    skyScore: 53.3,
  }),
  normalizeStayItem({
    id: 2,
    title: "서울 도심 호텔",
    addr1: "서울 중구",
    lat: 37.56,
    lon: 126.98,
    bortle: 8,
    lpValue: 14,
    bortleName: "Bortle 8 (도심 밤하늘)",
    skyScore: 6.7,
  }),
];

const SAMPLE_OBSERVATIONS: ObservationItem[] = [
  {
    id: 59,
    title: "안반데기 은하수 후기",
    status: "PUBLISHED",
    category: "observation",
    locationName: "안반데기",
    lat: 37.624,
    lon: 128.742,
    observedStartAt: "2026-12-20T12:04:00Z",
    bortleSnapshot: 3,
    coverMediaUrl: "https://api.mongku.party/s3/starlight-public/observations/59/cover.webp",
    mediaCount: 2,
  },
  {
    id: 60,
    title: "위치 없는 자유 기록",
    status: "PUBLISHED",
    category: "general",
    locationName: null,
    lat: null,
    lon: null,
    observedStartAt: "2026-12-21T10:00:00Z",
    mediaCount: 0,
  },
];

describe("Observation map markers, zero-refetch on/off toggle, and mobile 2-step bar", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    delete (window as unknown as { naver?: unknown }).naver;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("toggles stay and observation markers via setMap(map|null) without re-fetching or recreating markers", async () => {
    const markerClickHandlers = new Map<object, () => void>();
    const createdMarkers: Array<{
      iconContent: string;
      currentMap: unknown;
      setMap: ReturnType<typeof vi.fn>;
    }> = [];

    class FakeLatLng {
      private _lat: number;
      private _lng: number;
      constructor(lat: number, lng: number) {
        this._lat = lat;
        this._lng = lng;
      }
      lat() {
        return this._lat;
      }
      lng() {
        return this._lng;
      }
    }

    let mapInstance: unknown = null;
    class FakeMap {
      mapTypes = { set: vi.fn() };
      constructor() {
        mapInstance = this;
      }
      setMapTypeId = vi.fn();
      getCenter = () => new FakeLatLng(37.75, 128.35);
      getZoom = () => 7;
      setCenter = vi.fn();
      setZoom = vi.fn();
      autoResize = vi.fn();
      destroy = vi.fn();
      getBounds = () => ({
        getSW: () => new FakeLatLng(37.0, 127.5),
        getNE: () => new FakeLatLng(38.5, 129.0),
      });
    }

    class FakeMarker {
      iconContent: string;
      currentMap: unknown;
      setMap = vi.fn((targetMap: unknown) => {
        this.currentMap = targetMap;
      });
      constructor(opts: { map: unknown; icon?: { content?: string } }) {
        this.currentMap = opts.map;
        this.iconContent = opts.icon?.content ?? "";
        createdMarkers.push(this);
      }
    }

    (window as unknown as { naver?: unknown }).naver = {
      maps: {
        Map: FakeMap,
        LatLng: FakeLatLng,
        LatLngBounds: class {},
        Marker: FakeMarker,
        InfoWindow: class {
          setContent = vi.fn();
          open = vi.fn();
          close = vi.fn();
        },
        Point: class {},
        Size: class {},
        ImageMapType: class {},
        GroundOverlay: class {
          setMap = vi.fn();
          getMap = () => null;
          setOpacity = vi.fn();
        },
        Position: { RIGHT_CENTER: 1, BOTTOM_RIGHT: 2, BOTTOM_LEFT: 3 },
        ZoomControlStyle: { SMALL: 1 },
        MapTypeId: { NORMAL: "normal", HYBRID: "hybrid" },
        EPSG3857: {},
        Event: {
          addListener: (target: object, evt: string, cb: () => void) => {
            if (evt === "click") markerClickHandlers.set(target, cb);
            return { target, evt, cb };
          },
          addDOMListener: () => ({}),
          removeListener: vi.fn(),
        },
      },
    };

    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ tiles: [], count: 0 }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const onSelectObservation = vi.fn();

    // 1) Initial mount in "stays" mode: 2 stay markers on map, 1 valid obs marker off map (null)
    await act(async () => {
      root.render(
        React.createElement(NaverMap, {
          clientId: "test-client-id",
          showOverlay: false,
          opacity: 0.85,
          mapType: "NORMAL",
          stays: SAMPLE_STAYS,
          observations: SAMPLE_OBSERVATIONS,
          markerMode: "stays",
          onSelectObservation,
        })
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    // Total 3 markers created (2 stays + 1 mappable observation; coordinate-less obs skipped)
    expect(createdMarkers).toHaveLength(3);
    const stayMarkers = createdMarkers.filter((m) => !m.iconContent.includes("★"));
    const obsMarkers = createdMarkers.filter((m) => m.iconContent.includes("★"));
    expect(stayMarkers).toHaveLength(2);
    expect(obsMarkers).toHaveLength(1);
    expect(stayMarkers.every((m) => m.currentMap === mapInstance)).toBe(true);
    expect(obsMarkers[0].currentMap).toBeNull();

    const fetchCountBeforeToggle = fetchMock.mock.calls.length;

    // 2) Switch to "reviews" mode -> pure on/off toggle (no new markers, no fetch!)
    await act(async () => {
      root.render(
        React.createElement(NaverMap, {
          clientId: "test-client-id",
          showOverlay: false,
          opacity: 0.85,
          mapType: "NORMAL",
          stays: SAMPLE_STAYS,
          observations: SAMPLE_OBSERVATIONS,
          markerMode: "reviews",
          onSelectObservation,
        })
      );
      await Promise.resolve();
    });

    expect(createdMarkers).toHaveLength(3);
    expect(fetchMock.mock.calls.length).toBe(fetchCountBeforeToggle);
    expect(stayMarkers.every((m) => m.currentMap === null)).toBe(true);
    expect(obsMarkers[0].currentMap).toBe(mapInstance);

    // Clicking the observation marker invokes onSelectObservation
    act(() => {
      markerClickHandlers.get(obsMarkers[0])?.();
    });
    expect(onSelectObservation).toHaveBeenCalledTimes(1);
    expect(onSelectObservation).toHaveBeenCalledWith(SAMPLE_OBSERVATIONS[0]);

    // 3) Switch back to "stays" mode -> pure on/off toggle back
    await act(async () => {
      root.render(
        React.createElement(NaverMap, {
          clientId: "test-client-id",
          showOverlay: false,
          opacity: 0.85,
          mapType: "NORMAL",
          stays: SAMPLE_STAYS,
          observations: SAMPLE_OBSERVATIONS,
          markerMode: "stays",
          onSelectObservation,
        })
      );
      await Promise.resolve();
    });

    expect(createdMarkers).toHaveLength(3);
    expect(fetchMock.mock.calls.length).toBe(fetchCountBeforeToggle);
    expect(stayMarkers.every((m) => m.currentMap === mapInstance)).toBe(true);
    expect(obsMarkers[0].currentMap).toBeNull();
  });

  it("handles mobile bottom bar 2-step tap (1st tap switches mode & updates label, 2nd tap opens list)", () => {
    const onChangeActiveTab = vi.fn();
    const onOpenAreaList = vi.fn();

    const renderWithTab = (tab: "stays" | "reviews") => {
      act(() => {
        root.render(
          React.createElement(AreaExplorePanel, {
            stays: SAMPLE_STAYS,
            observations: SAMPLE_OBSERVATIONS,
            totalStays: 2,
            activeTab: tab,
            onChangeActiveTab,
            onOpenStayDetail: () => {},
            onOpenObservationDetail: () => {},
            onOpenAreaList,
          })
        );
      });
    };

    // Initial state: "stays" highlighted
    renderWithTab("stays");
    const getMobileButtons = () =>
      Array.from(container.querySelectorAll('button[aria-pressed]')) as HTMLButtonElement[];

    let [stayBtn, reviewBtn] = getMobileButtons();
    expect(stayBtn.getAttribute("aria-pressed")).toBe("true");
    expect(stayBtn.textContent?.trim()).toBe("숙소 목록 보기 (2)");
    expect(reviewBtn.getAttribute("aria-pressed")).toBe("false");
    expect(reviewBtn.textContent?.trim()).toBe("후기 (2)");

    // 1st tap on inactive "후기 (2)" -> switches marker mode, does NOT open list
    act(() => {
      reviewBtn.click();
    });
    expect(onChangeActiveTab).toHaveBeenCalledWith("reviews");
    expect(onOpenAreaList).not.toHaveBeenCalled();

    // State becomes "reviews" highlighted -> labels swap!
    renderWithTab("reviews");
    [stayBtn, reviewBtn] = getMobileButtons();
    expect(stayBtn.getAttribute("aria-pressed")).toBe("false");
    expect(stayBtn.textContent?.trim()).toBe("숙소 (2)");
    expect(reviewBtn.getAttribute("aria-pressed")).toBe("true");
    expect(reviewBtn.textContent?.trim()).toBe("후기 목록 보기 (2)");

    // 2nd tap on highlighted "후기 목록 보기 (2)" -> opens reviews list!
    act(() => {
      reviewBtn.click();
    });
    expect(onOpenAreaList).toHaveBeenCalledWith("reviews");

    // 1st tap on inactive "숙소 (2)" -> switches back to stays mode, does NOT open list
    onOpenAreaList.mockClear();
    act(() => {
      stayBtn.click();
    });
    expect(onChangeActiveTab).toHaveBeenCalledWith("stays");
    expect(onOpenAreaList).not.toHaveBeenCalled();

    // Highlighted "숙소 목록 보기 (2)" tap -> opens stays list!
    renderWithTab("stays");
    [stayBtn] = getMobileButtons();
    act(() => {
      stayBtn.click();
    });
    expect(onOpenAreaList).toHaveBeenCalledWith("stays");
  });

  it("renders all observations with coordinate indicators in desktop AreaExplorePanel reviews tab", () => {
    const onChangeActiveTab = vi.fn();
    act(() => {
      root.render(
        React.createElement(AreaExplorePanel, {
          stays: SAMPLE_STAYS,
          observations: SAMPLE_OBSERVATIONS,
          activeTab: "reviews",
          onChangeActiveTab,
          onOpenStayDetail: () => {},
          onOpenObservationDetail: () => {},
          onOpenAreaList: () => {},
        })
      );
    });

    const desktopReviewsBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("관측 후기 (2)")
    );
    expect(desktopReviewsBtn).toBeDefined();
    act(() => {
      desktopReviewsBtn!.click();
    });

    expect(container.textContent).toContain("지도 표시 1건");
    expect(container.textContent).toContain("안반데기 은하수 후기");
    expect(container.textContent).toContain("위치 없는 자유 기록");
    expect(container.textContent).toContain("지도 표시");
    expect(container.textContent).toContain("위치 미지정");
  });
});
