import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AreaExplorePanel } from "../../components/Map/AreaExplorePanel";
import { NaverMap } from "../../components/Map/NaverMap";
import { AreaListPage } from "../../components/Pages/AreaListPage";
import type { ObservationItem } from "../../types/mvp";
import { normalizeStayItem } from "../api";
import {
  fetchObservationSearchPage,
  isMappableObservation,
  mergeUniqueObservations,
} from "../observationSearch";

function makeObs(id: number, overrides: Partial<ObservationItem> = {}): ObservationItem {
  return {
    id,
    title: `관측 후기 #${id}`,
    status: "PUBLISHED",
    category: "observation",
    locationName: `관측지 ${id}`,
    lat: 37.624,
    lon: 128.742,
    observedStartAt: "2026-12-20T12:04:00Z",
    bortleSnapshot: 3,
    mediaCount: 0,
    ...overrides,
  };
}

describe("Observation infinite scroll pagination & map marker clustering", () => {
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

  it("paginates observations with bbox/category params and deduplicates merged pages", async () => {
    const requestedUrls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes("offset=0")) {
        return new Response(
          JSON.stringify({
            total: 3,
            count: 2,
            items: [makeObs(101), makeObs(102)],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          total: 3,
          count: 1,
          items: [makeObs(102), makeObs(103)], // overlapping id 102 should dedupe
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const page1 = await fetchObservationSearchPage({
      query: { scope: "viewport", category: "observation" },
      viewport: {
        center: { lat: 37.6, lng: 128.7 },
        zoom: 9,
        bounds: { south: 37.1, north: 38.1, west: 128.0, east: 129.2 },
      },
      offset: 0,
      pageSize: 2,
    });

    expect(page1.items).toHaveLength(2);
    expect(page1.total).toBe(3);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextOffset).toBe(2);
    expect(requestedUrls[0]).toContain("south=37.1");
    expect(requestedUrls[0]).toContain("north=38.1");
    expect(requestedUrls[0]).toContain("west=128");
    expect(requestedUrls[0]).toContain("east=129.2");
    expect(requestedUrls[0]).toContain("category=observation");
    expect(requestedUrls[0]).toContain("limit=2");
    expect(requestedUrls[0]).toContain("offset=0");

    const page2 = await fetchObservationSearchPage({
      query: { scope: "all" },
      offset: page1.nextOffset,
      pageSize: 2,
    });
    expect(page2.hasMore).toBe(false);
    expect(requestedUrls[1]).not.toContain("south=");

    const merged = mergeUniqueObservations(page1.items, page2.items);
    expect(merged.map((o) => o.id)).toEqual([101, 102, 103]);

    expect(isMappableObservation(makeObs(1, { lat: 37.6, lon: 128.7 }))).toBe(true);
    expect(isMappableObservation(makeObs(2, { lat: null, lon: null }))).toBe(false);
    expect(isMappableObservation(makeObs(3, { lat: 0, lon: 0 }))).toBe(false);
  });

  it("clusters nearby stays and co-located observations in NaverMap, zooms spread clusters, and opens selectable list for co-located clusters", async () => {
    const markerClickHandlers = new Map<object, () => void>();
    const createdMarkers: Array<{
      iconContent: string;
      currentMap: unknown;
      setMap: ReturnType<typeof vi.fn>;
    }> = [];
    let lastInfoWindowContent: unknown = null;
    const fitBoundsSpy = vi.fn();
    const setCenterSpy = vi.fn();
    const setZoomSpy = vi.fn();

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
      getCenter = () => new FakeLatLng(37.63, 128.5);
      getZoom = () => 7;
      setCenter = setCenterSpy;
      setZoom = setZoomSpy;
      fitBounds = fitBoundsSpy;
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
        LatLngBounds: class {
          sw: unknown;
          ne: unknown;
          constructor(sw: unknown, ne: unknown) {
            this.sw = sw;
            this.ne = ne;
          }
        },
        Marker: FakeMarker,
        InfoWindow: class {
          constructor(opts?: { content?: unknown }) {
            if (opts && "content" in opts) {
              lastInfoWindowContent = opts.content;
            }
          }
          setContent = vi.fn((content: unknown) => {
            lastInfoWindowContent = content;
          });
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

    // 3 spread nearby stays around Pyeongchang -> should form 1 cyan cluster at zoom=7
    const clusteredStays = [
      normalizeStayItem({ id: 1, title: "평창 숙소 A", lat: 37.62, lon: 128.35, bortle: 4 }),
      normalizeStayItem({ id: 2, title: "평창 숙소 B", lat: 37.64, lon: 128.37, bortle: 3 }),
      normalizeStayItem({ id: 3, title: "평창 숙소 C", lat: 37.66, lon: 128.39, bortle: 5 }),
    ];

    // 2 co-located observations at Anbandegi -> should form 1 amber co-located cluster
    const coLocatedObs = [
      makeObs(201, { title: "안반데기 1일차", lat: 37.624, lon: 128.742 }),
      makeObs(202, { title: "안반데기 2일차", lat: 37.62402, lon: 128.74201 }),
    ];

    const onSelectStay = vi.fn();
    const onSelectObservation = vi.fn();

    await act(async () => {
      root.render(
        React.createElement(NaverMap, {
          clientId: "test-client-id",
          showOverlay: false,
          opacity: 0.85,
          mapType: "NORMAL",
          stays: clusteredStays,
          observations: coLocatedObs,
          markerMode: "stays",
          onSelectStay,
          onSelectObservation,
        })
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    // 1 stay cluster marker + 1 observation cluster marker = 2 total markers
    expect(createdMarkers).toHaveLength(2);
    const stayClusterMarker = createdMarkers.find((m) => m.iconContent.includes("B3~"));
    const obsClusterMarker = createdMarkers.find((m) => m.iconContent.includes("★"));
    expect(stayClusterMarker).toBeDefined();
    expect(obsClusterMarker).toBeDefined();
    expect(stayClusterMarker!.iconContent).toContain(">3<");
    expect(stayClusterMarker!.currentMap).toBe(mapInstance);
    expect(obsClusterMarker!.currentMap).toBeNull();

    // Clicking the spread stay cluster zooms in via fitBounds (does not open detail)
    act(() => {
      markerClickHandlers.get(stayClusterMarker!)?.();
    });
    expect(fitBoundsSpy).toHaveBeenCalledTimes(1);
    expect(onSelectStay).not.toHaveBeenCalled();

    // Switch to reviews mode -> pure setMap(map|null) toggle, zero refetch, zero new markers
    const fetchCallsBefore = fetchMock.mock.calls.length;
    await act(async () => {
      root.render(
        React.createElement(NaverMap, {
          clientId: "test-client-id",
          showOverlay: false,
          opacity: 0.85,
          mapType: "NORMAL",
          stays: clusteredStays,
          observations: coLocatedObs,
          markerMode: "reviews",
          onSelectStay,
          onSelectObservation,
        })
      );
      await Promise.resolve();
    });

    expect(createdMarkers).toHaveLength(2);
    expect(fetchMock.mock.calls.length).toBe(fetchCallsBefore);
    expect(stayClusterMarker!.currentMap).toBeNull();
    expect(obsClusterMarker!.currentMap).toBe(mapInstance);

    // Clicking the co-located observation cluster opens interactive DOM InfoWindow list
    act(() => {
      markerClickHandlers.get(obsClusterMarker!)?.();
    });
    expect(lastInfoWindowContent).toBeInstanceOf(HTMLElement);
    const infoEl = lastInfoWindowContent as HTMLElement;
    expect(infoEl.textContent).toContain("관측 후기 2건");
    expect(infoEl.textContent).toContain("안반데기 1일차");
    expect(infoEl.textContent).toContain("안반데기 2일차");

    // Clicking the second item in the cluster InfoWindow invokes onSelectObservation
    const secondItemBtn = Array.from(infoEl.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("안반데기 2일차")
    );
    expect(secondItemBtn).toBeDefined();
    act(() => {
      secondItemBtn!.click();
    });
    expect(onSelectObservation).toHaveBeenCalledWith(coLocatedObs[1]);
  });

  it("triggers observation infinite scroll in AreaExplorePanel and supports filters & load-more in AreaListPage", () => {
    const onLoadMoreObservations = vi.fn();
    const onSearchObservations = vi.fn();
    let observerCallback: IntersectionObserverCallback | null = null;

    class MockIntersectionObserver {
      constructor(cb: IntersectionObserverCallback) {
        observerCallback = cb;
      }
      observe = vi.fn();
      disconnect = vi.fn();
      unobserve = vi.fn();
    }
    vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

    const sampleObs = [makeObs(1), makeObs(2)];

    // 1) AreaExplorePanel reviews tab infinite scroll
    act(() => {
      root.render(
        React.createElement(AreaExplorePanel, {
          stays: [],
          observations: sampleObs,
          activeTab: "reviews",
          totalObservations: 45,
          hasMoreObservations: true,
          loadingObservations: false,
          loadingMoreObservations: false,
          obsSearchState: { scope: "all" },
          onLoadMoreObservations,
          onSearchObservations,
          onOpenStayDetail: () => {},
          onOpenObservationDetail: () => {},
          onOpenAreaList: () => {},
        })
      );
    });

    const desktopReviewsBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("관측 후기 (45)")
    );
    expect(desktopReviewsBtn).toBeDefined();
    act(() => {
      desktopReviewsBtn!.click();
    });

    expect(container.textContent).toContain("총 45건");
    expect(container.textContent).toContain("더 불러오기");
    expect(observerCallback).not.toBeNull();

    act(() => {
      observerCallback?.(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver
      );
    });
    expect(onLoadMoreObservations).toHaveBeenCalledTimes(1);

    // 2) AreaListPage reviews tab: scope toggle, category filter, and load-more button
    onLoadMoreObservations.mockClear();
    act(() => {
      root.render(
        React.createElement(AreaListPage, {
          activeTab: "reviews",
          onChangeTab: () => {},
          stays: [],
          observations: sampleObs,
          totalObservations: 45,
          hasMoreObservations: true,
          loadingObservations: false,
          loadingMoreObservations: false,
          obsSearchState: { scope: "all", category: undefined },
          onSearchObservations,
          onLoadMoreObservations,
          onSelectStay: () => {},
          onSelectObservation: () => {},
          onBackToMap: () => {},
        })
      );
    });

    expect(container.textContent).toContain("총 45건 중 2건 표시");
    expect(container.textContent).toContain("더 불러오기 (남은 43건)");

    const viewportBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "선택 지도 범위"
    );
    expect(viewportBtn).toBeDefined();
    act(() => {
      viewportBtn!.click();
    });
    expect(onSearchObservations).toHaveBeenCalledWith({ scope: "viewport" });

    const photoCatBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "사진 기록"
    );
    expect(photoCatBtn).toBeDefined();
    act(() => {
      photoCatBtn!.click();
    });
    expect(onSearchObservations).toHaveBeenCalledWith({ category: "photo" });

    const loadMoreBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("더 불러오기 (남은 43건)")
    );
    expect(loadMoreBtn).toBeDefined();
    act(() => {
      loadMoreBtn!.click();
    });
    expect(onLoadMoreObservations).toHaveBeenCalledTimes(1);
  });
});
