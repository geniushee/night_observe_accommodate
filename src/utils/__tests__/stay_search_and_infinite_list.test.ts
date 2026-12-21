import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AreaExplorePanel } from "../../components/Map/AreaExplorePanel";
import { NaverMap } from "../../components/Map/NaverMap";
import { AreaListPage } from "../../components/Pages/AreaListPage";
import { normalizeStayItem } from "../api";
import {
  calculateDistanceKm,
  fetchStaySearchPage,
  hasViewportChangedSignificantly,
  mergeUniqueStays,
  type MapViewport,
  type StaySearchQuery,
} from "../staySearch";

function makeBackendStay(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    externalContentId: "1001",
    title: "테스트 숙소",
    addr1: "강원특별자치도 평창군 봉평면",
    addr2: null,
    tel: null,
    firstImage: "http://tong.visitkorea.or.kr/cms/resource/37/2764937_image2_1.jpg",
    areaCode: "32",
    sigunguCode: "15",
    lat: 37.63,
    lon: 128.35,
    regionTag: "대관령/육백마지기권",
    lpEvalYear: 2025,
    lpValue: 7,
    bortle: 4,
    bortleName: "Bortle 4 (시골/교외 전환, 은하수 뚜렷)",
    skyScore: 53.3,
    distanceKm: null,
    ...overrides,
  };
}

const SAMPLE_VIEWPORT: MapViewport = {
  center: { lat: 37.5665, lng: 126.978 },
  zoom: 10,
  bounds: { south: 37.0, north: 38.0, west: 126.5, east: 128.5 },
};

describe("Manual stay search, all-Bortle sorting, and infinite scroll pagination", () => {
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
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("computes Haversine distance, deduplicates stays, and detects significant viewport movement", () => {
    expect(calculateDistanceKm(37.5665, 126.978, 37.5665, 126.978)).toBe(0);
    expect(calculateDistanceKm(37.5665, 126.978, 37.6325, 128.3495)).toBeGreaterThan(100);

    const s1 = normalizeStayItem(makeBackendStay({ id: 1, title: "숙소 A" }));
    const s2 = normalizeStayItem(makeBackendStay({ id: 2, title: "숙소 B" }));
    const merged = mergeUniqueStays([s1], [s1, s2]);
    expect(merged.map((s) => s.id)).toEqual(["1", "2"]);

    expect(hasViewportChangedSignificantly(SAMPLE_VIEWPORT, SAMPLE_VIEWPORT)).toBe(false);
    expect(
      hasViewportChangedSignificantly(SAMPLE_VIEWPORT, {
        ...SAMPLE_VIEWPORT,
        center: { lat: 37.567, lng: 126.978 },
      })
    ).toBe(false);
    expect(
      hasViewportChangedSignificantly(SAMPLE_VIEWPORT, {
        ...SAMPLE_VIEWPORT,
        center: { lat: 37.58, lng: 126.978 },
      })
    ).toBe(true);
    expect(
      hasViewportChangedSignificantly(SAMPLE_VIEWPORT, {
        ...SAMPLE_VIEWPORT,
        zoom: 11,
      })
    ).toBe(true);
  });

  it("paginates server-side bortle_asc with viewport bounds and omits bbox on scope='all'", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            total: 3,
            count: 2,
            items: [
              makeBackendStay({ id: 1, title: "숙소 1", bortle: 4 }),
              makeBackendStay({ id: 2, title: "숙소 2", bortle: 6 }),
            ],
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            total: 3,
            count: 1,
            items: [makeBackendStay({ id: 3, title: "숙소 3", bortle: 8 })],
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            total: 1,
            count: 1,
            items: [makeBackendStay({ id: 99, title: "제주 숙소", bortle: 6 })],
          }),
          { status: 200 }
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    const vpQuery: StaySearchQuery = { scope: "viewport", q: "", sort: "bortle_asc" };
    const page1 = await fetchStaySearchPage({
      query: vpQuery,
      viewport: SAMPLE_VIEWPORT,
      offset: 0,
      pageSize: 2,
    });
    expect(page1.items.map((s) => s.id)).toEqual(["1", "2"]);
    expect(page1.total).toBe(3);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextOffset).toBe(2);
    expect(fetchMock.mock.calls[0][0]).toContain("south=37");
    expect(fetchMock.mock.calls[0][0]).toContain("sort=bortle_asc");
    expect(fetchMock.mock.calls[0][0]).not.toContain("max_bortle=");

    const page2 = await fetchStaySearchPage({
      query: vpQuery,
      viewport: SAMPLE_VIEWPORT,
      offset: page1.nextOffset,
      pageSize: 2,
    });
    expect(page2.items.map((s) => s.id)).toEqual(["3"]);
    expect(page2.hasMore).toBe(false);
    expect(fetchMock.mock.calls[1][0]).toContain("offset=2");

    // scope = "all" omits south/north/west/east
    await fetchStaySearchPage({
      query: { scope: "all", q: "제주", sort: "sky_score_desc" },
      viewport: SAMPLE_VIEWPORT,
      offset: 0,
      pageSize: 2,
    });
    const allUrl = String(fetchMock.mock.calls[2][0]);
    expect(allUrl).not.toContain("south=");
    expect(allUrl).toContain("sort=sky_score_desc");
  });

  it("supports distance_asc across all Bortle grades without sending sort=distance_asc to backend", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          total: 3,
          count: 3,
          items: [
            // Farther Bortle 4 stay
            makeBackendStay({ id: 10, title: "먼 청정 숙소", lat: 37.9, lon: 128.4, bortle: 4 }),
            // Nearest Bortle 8 urban stay right at Seoul center
            makeBackendStay({ id: 20, title: "서울 중심 숙소", lat: 37.567, lon: 126.979, bortle: 8, lpValue: 14 }),
            // Mid-distance Bortle 6 stay
            makeBackendStay({ id: 30, title: "중간 거리 숙소", lat: 37.65, lon: 127.2, bortle: 6, lpValue: 10 }),
          ],
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const query: StaySearchQuery = { scope: "viewport", q: "", sort: "distance_asc" };
    const page1 = await fetchStaySearchPage({
      query,
      viewport: SAMPLE_VIEWPORT,
      offset: 0,
      pageSize: 2,
    });

    const calledUrl = String(fetchMock.mock.calls[0][0]);
    expect(calledUrl).toContain("sort=bortle_asc");
    expect(calledUrl).not.toContain("distance_asc");
    expect(calledUrl).not.toContain("max_bortle=");

    // Nearest Bortle 8 stay comes first, then Bortle 6 stay
    expect(page1.items.map((s) => s.id)).toEqual(["20", "30"]);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextOffset).toBe(2);

    // Page 2 slices from cachedDistanceItems without extra network roundtrip
    const page2 = await fetchStaySearchPage({
      query,
      viewport: SAMPLE_VIEWPORT,
      offset: page1.nextOffset,
      pageSize: 2,
      cachedDistanceItems: page1.cachedDistanceItems,
      serverFetchedCount: page1.serverFetchedCount,
      knownTotal: page1.total,
    });
    expect(page2.items.map((s) => s.id)).toEqual(["10"]);
    expect(page2.hasMore).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("renders scrollable multi-item list, sort/filter controls, and load-more in AreaExplorePanel", () => {
    const s1 = normalizeStayItem(makeBackendStay({ id: 1, title: "서울 도심 호텔", bortle: 8 }));
    const s2 = normalizeStayItem(makeBackendStay({ id: 2, title: "평창 별빛 펜션", bortle: 4 }));
    const onSearchStays = vi.fn();
    const onLoadMoreStays = vi.fn();

    act(() => {
      root.render(
        React.createElement(AreaExplorePanel, {
          stays: [s1, s2],
          observations: [],
          totalStays: 45,
          hasMoreStays: true,
          searchState: { scope: "viewport", q: "", sort: "distance_asc" },
          onSearchStays,
          onLoadMoreStays,
          onOpenStayDetail: () => {},
          onOpenObservationDetail: () => {},
          onOpenAreaList: () => {},
        })
      );
    });

    const staysTabBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("주변 숙소 (45)")
    );
    expect(staysTabBtn).toBeDefined();
    act(() => {
      staysTabBtn!.click();
    });

    expect(container.textContent).toContain("총 45건 중 2건 표시");
    expect(container.textContent).toContain("서울 도심 호텔");
    expect(container.textContent).toContain("평창 별빛 펜션");
    expect(container.textContent).toContain("Bortle 8");
    expect(container.textContent).toContain("Bortle 4");

    const loadMoreBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("더 불러오기")
    );
    expect(loadMoreBtn).toBeDefined();
    act(() => {
      loadMoreBtn!.click();
    });
    expect(onLoadMoreStays).toHaveBeenCalledTimes(1);

    const bortleSortBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.trim() === "광공해 낮은 순"
    );
    expect(bortleSortBtn).toBeDefined();
    act(() => {
      bortleSortBtn!.click();
    });
    expect(onSearchStays).toHaveBeenCalledWith({ sort: "bortle_asc" });
  });

  it("renders scope toggle, sort pills, infinite load-more, and empty-viewport nationwide CTA in AreaListPage", () => {
    const s1 = normalizeStayItem(makeBackendStay({ id: 1, title: "서울 중심 숙소", bortle: 8 }));
    const onSearchStays = vi.fn();
    const onLoadMoreStays = vi.fn();

    act(() => {
      root.render(
        React.createElement(AreaListPage, {
          activeTab: "stays",
          onChangeTab: () => {},
          stays: [s1],
          observations: [],
          totalStays: 25,
          hasMoreStays: true,
          searchState: { scope: "viewport", q: "", sort: "distance_asc" },
          hasSearchedBounds: true,
          onSearchStays,
          onLoadMoreStays,
          onSelectStay: () => {},
          onSelectObservation: () => {},
          onBackToMap: () => {},
        })
      );
    });

    expect(container.textContent).toContain("총 25건 중 1건 표시");
    expect(container.textContent).toContain("선택 지도 범위");
    expect(container.textContent).toContain("전국 전체");
    expect(container.textContent).toContain("전체 (1~9)");
    expect(container.textContent).toContain("Bortle ≤ 6");

    const loadMoreBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("더 불러오기 (남은 24건)")
    );
    expect(loadMoreBtn).toBeDefined();
    act(() => {
      loadMoreBtn!.click();
    });
    expect(onLoadMoreStays).toHaveBeenCalledTimes(1);

    // Empty viewport shows 1-click CTA to search nationwide
    act(() => {
      root.render(
        React.createElement(AreaListPage, {
          activeTab: "stays",
          onChangeTab: () => {},
          stays: [],
          observations: [],
          totalStays: 0,
          hasMoreStays: false,
          searchState: { scope: "viewport", q: "", sort: "distance_asc" },
          hasSearchedBounds: true,
          onSearchStays,
          onLoadMoreStays,
          onSelectStay: () => {},
          onSelectObservation: () => {},
          onBackToMap: () => {},
        })
      );
    });

    const nationwideCta = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("전국 전체에서 검색하기")
    );
    expect(nationwideCta).toBeDefined();
    act(() => {
      nationwideCta!.click();
    });
    expect(onSearchStays).toHaveBeenCalledWith({ scope: "all" });
  });

  it("preserves NaverMap instance, moved center/zoom, and markers when toggling isVisible across stay-detail navigation", async () => {
    const listeners = new Map<string, Array<() => void>>();
    let mapConstructCount = 0;
    let currentLat = 37.75;
    let currentLng = 128.35;
    let currentZoom = 7;
    const setCenterSpy = vi.fn((pos: { lat: () => number; lng: () => number }) => {
      currentLat = pos.lat();
      currentLng = pos.lng();
    });
    const setZoomSpy = vi.fn((z: number) => {
      currentZoom = z;
    });
    const destroySpy = vi.fn();
    const createdMarkers: Array<{ setMap: ReturnType<typeof vi.fn> }> = [];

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

    class FakeMap {
      mapTypes = { set: vi.fn() };
      constructor(_el: HTMLElement, opts: { center: FakeLatLng; zoom: number }) {
        mapConstructCount += 1;
        currentLat = opts.center.lat();
        currentLng = opts.center.lng();
        currentZoom = opts.zoom;
      }
      setMapTypeId = vi.fn();
      getCenter = () => new FakeLatLng(currentLat, currentLng);
      getZoom = () => currentZoom;
      setCenter = setCenterSpy;
      setZoom = setZoomSpy;
      autoResize = vi.fn();
      destroy = destroySpy;
      getBounds = () => ({
        getSW: () => new FakeLatLng(currentLat - 0.5, currentLng - 0.5),
        getNE: () => new FakeLatLng(currentLat + 0.5, currentLng + 0.5),
      });
    }

    class FakeMarker {
      setMap = vi.fn();
      constructor() {
        createdMarkers.push(this);
      }
    }

    const fakeNaver = {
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
          addListener: (_target: unknown, evt: string, cb: () => void) => {
            const arr = listeners.get(evt) ?? [];
            arr.push(cb);
            listeners.set(evt, arr);
            return { evt, cb };
          },
          addDOMListener: () => ({}),
          removeListener: vi.fn(),
        },
      },
    };
    (window as unknown as { naver?: unknown }).naver = fakeNaver;

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ tiles: [], count: 0 }), { status: 200 }))
    );

    const rafCallbacks: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());

    const stays = [
      normalizeStayItem(makeBackendStay({ id: 101, title: "서울 숙소", lat: 37.5665, lon: 126.978, bortle: 8 })),
      normalizeStayItem(makeBackendStay({ id: 102, title: "평창 숙소", lat: 37.63, lon: 128.35, bortle: 4 })),
    ];

    await act(async () => {
      root.render(
        React.createElement(NaverMap, {
          clientId: "test-client-id",
          isVisible: true,
          showOverlay: false,
          opacity: 0.85,
          mapType: "NORMAL",
          stays,
        })
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mapConstructCount).toBe(1);
    expect(createdMarkers).toHaveLength(2);

    // Simulate user moving map to Seoul (37.5665, 126.978, zoom=12)
    currentLat = 37.5665;
    currentLng = 126.978;
    currentZoom = 12;
    act(() => {
      listeners.get("center_changed")?.forEach((fn) => fn());
      listeners.get("zoom_changed")?.forEach((fn) => fn());
    });

    // Navigate to stay-detail -> NaverMap stays mounted with isVisible=false
    await act(async () => {
      root.render(
        React.createElement(NaverMap, {
          clientId: "test-client-id",
          isVisible: false,
          showOverlay: false,
          opacity: 0.85,
          mapType: "NORMAL",
          stays,
          selectedStayId: "101",
        })
      );
      await Promise.resolve();
    });

    expect(destroySpy).not.toHaveBeenCalled();
    expect(mapConstructCount).toBe(1);

    // Return via "지도 탐색으로" -> isVisible becomes true again
    await act(async () => {
      root.render(
        React.createElement(NaverMap, {
          clientId: "test-client-id",
          isVisible: true,
          showOverlay: false,
          opacity: 0.85,
          mapType: "NORMAL",
          stays,
          selectedStayId: "101",
        })
      );
      await Promise.resolve();
    });
    act(() => {
      rafCallbacks.splice(0).forEach((cb) => cb(0));
    });

    // Map was never destroyed/recreated, and restored to exact Seoul position (not 37.75/128.35/zoom 7)
    expect(mapConstructCount).toBe(1);
    expect(destroySpy).not.toHaveBeenCalled();
    expect(setCenterSpy).toHaveBeenCalled();
    const lastCenterArg = setCenterSpy.mock.calls[setCenterSpy.mock.calls.length - 1][0];
    expect(lastCenterArg.lat()).toBeCloseTo(37.5665, 4);
    expect(lastCenterArg.lng()).toBeCloseTo(126.978, 4);
    expect(setZoomSpy).toHaveBeenLastCalledWith(12);

    delete (window as unknown as { naver?: unknown }).naver;
  });
});
