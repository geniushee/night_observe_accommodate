import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AreaExplorePanel } from "../../components/Map/AreaExplorePanel";
import { LegendPanel } from "../../components/Map/LegendPanel";
import { NearbyStaysDrawer } from "../../components/Map/NearbyStaysDrawer";
import { AreaListPage } from "../../components/Pages/AreaListPage";
import { StayDetailPage } from "../../components/Pages/StayDetailPage";
import { MOCK_SPOTS } from "../../data/mockData";
import {
  fetchNearbyStays,
  fetchStayDetail,
  fetchStaysList,
  normalizeStayImageUrl,
  normalizeStayItem,
} from "../api";
import {
  formatBortleDescription,
  formatBortleShort,
  formatBortleSubtitle,
  LIGHT_POLLUTION_LEGEND_LEVELS,
} from "../lightPollution";

const SAMPLE_BACKEND_STAY = {
  id: 9,
  externalContentId: "2760965",
  title: "비블로스펜션",
  addr1: "강원특별자치도 평창군 봉평면 흥정계곡1길 9-12",
  addr2: null,
  tel: null,
  firstImage: "http://tong.visitkorea.or.kr/cms/resource/37/2764937_image2_1.jpg",
  areaCode: "32",
  sigunguCode: "15",
  lat: 37.632508,
  lon: 128.349506,
  regionTag: "대관령/육백마지기권",
  lpEvalYear: 2025,
  lpValue: 7,
  bortle: 4,
  bortleName: "Bortle 4 (시골/교외 전환, 은하수 뚜렷)",
  skyScore: 53.3,
  naverPlaceId: null,
  naverMapUrl: "https://map.naver.com/p/search/%ED%8F%89%EC%B0%BD%EA%B5%B0%20%EB%B9%84%EB%B8%94%EB%A1%9C%EC%8A%A4%ED%8E%9C%EC%85%98",
  naverMapAppUrl: "nmap://place?lat=37.632508&lng=128.349506",
  evaluatedAt: "2026-12-17T15:53:50Z",
  updatedAt: "2026-12-17T15:53:50Z",
  distanceKm: 13.1,
  reviewSummary: { count: 2, avgRating: 4.5, avgSkyClarity: 4.0 },
};

describe("Stay thumbnail & light pollution normalization and rendering", () => {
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
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("normalizes backend camelCase firstImage/areaCode, upgrades TourAPI http to https, and handles nulls safely", () => {
    const stay = normalizeStayItem(SAMPLE_BACKEND_STAY);
    expect(stay.id).toBe("9");
    expect(stay.firstImage).toBe(
      "https://tong.visitkorea.or.kr/cms/resource/37/2764937_image2_1.jpg"
    );
    expect(stay.firstimage).toBe(stay.firstImage);
    expect(stay.areaCode).toBe("32");
    expect(stay.areacode).toBe("32");
    expect(stay.sigunguCode).toBe("15");
    expect(stay.sigungucode).toBe("15");
    expect(stay.addr2).toBe("");
    expect(stay.tel).toBe("");
    expect(stay.distanceKm).toBe(13.1);
    expect(stay.reviewCount).toBe(2);
    expect(stay.avgRating).toBe(4.5);

    const nullStay = normalizeStayItem({
      id: 1,
      title: "강진 자연드림",
      addr1: "전남 강진군",
      firstImage: null,
      bortle: null,
      bortleName: null,
      lpValue: null,
      distanceKm: null,
      lat: 34.49,
      lon: 126.79,
    });
    expect(nullStay.id).toBe("1");
    expect(nullStay.firstImage).toBe("");
    expect(nullStay.firstimage).toBe("");
    expect(nullStay.bortleName).toBe("");
    expect(nullStay.distanceKm).toBeUndefined();

    const legacyStay = normalizeStayItem({
      id: "2002",
      title: "영월 별빛 펜션",
      firstimage: "http://tong.visitkorea.or.kr/cms/resource/25/2594425_image2_1.jpg",
      areacode: "32",
      sigungucode: "8",
      lat: 37.18,
      lon: 128.46,
    });
    expect(legacyStay.firstImage).toBe(
      "https://tong.visitkorea.or.kr/cms/resource/25/2594425_image2_1.jpg"
    );
    expect(legacyStay.areaCode).toBe("32");
    expect(normalizeStayImageUrl(null)).toBe("");
  });

  it("applies normalizeStayItem across fetchStaysList, fetchNearbyStays, and fetchStayDetail", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ total: 1, count: 1, items: [SAMPLE_BACKEND_STAY] }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(new Response(JSON.stringify([SAMPLE_BACKEND_STAY]), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ...SAMPLE_BACKEND_STAY, distanceKm: null }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);

    const list = await fetchStaysList({ maxBortle: 5 });
    expect(list.items[0].id).toBe("9");
    expect(list.items[0].firstImage).toBe(
      "https://tong.visitkorea.or.kr/cms/resource/37/2764937_image2_1.jpg"
    );

    const nearby = await fetchNearbyStays(37.75, 128.35, 10, 5);
    expect(nearby[0].id).toBe("9");
    expect(nearby[0].firstImage).toContain("https://tong.visitkorea.or.kr/");

    const detail = await fetchStayDetail("9");
    expect(detail.id).toBe("9");
    expect(detail.distanceKm).toBeUndefined();
    expect(detail.firstImage).toContain("https://tong.visitkorea.or.kr/");
  });

  it("formats Bortle labels with numeric grade and safely handles missing bortleName", () => {
    expect(
      formatBortleShort({ bortle: 4, bortleName: "Bortle 4 (시골/교외 전환, 은하수 뚜렷)" })
    ).toBe("Bortle 4");
    expect(formatBortleShort({ bortle: 5, bortleName: "" })).toBe("Bortle 5");
    expect(formatBortleShort({ bortle: null, bortleName: "Bortle 3 (청색)" })).toBe("Bortle 3");
    expect(formatBortleShort({ bortle: null, bortleName: "" })).toBe("등급 미확인");

    expect(formatBortleDescription({ bortle: 4, bortleName: "" })).toBe(
      "Bortle 4 (시골/교외 전환, 은하수 뚜렷)"
    );
    expect(formatBortleDescription({ bortle: null, bortleName: "" })).toBe("광공해 등급 미확인");

    expect(
      formatBortleSubtitle({ bortle: 4, bortleName: "Bortle 4 (시골/교외 전환, 은하수 뚜렷)" })
    ).toBe("시골/교외 전환, 은하수 뚜렷");
    expect(formatBortleSubtitle({ bortle: 5, bortleName: "" })).toBe("교외 밤하늘, 은하수 윤곽");
    expect(formatBortleSubtitle({ bortle: null, bortleName: "" })).toBeNull();
  });

  it("renders upgraded thumbnail, Bortle 4 scale details, and error fallback on StayDetailPage", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ items: [] }), { status: 200 }))
    );

    const stay = normalizeStayItem(SAMPLE_BACKEND_STAY);
    await act(async () => {
      root.render(
        React.createElement(StayDetailPage, {
          stay,
          nearbySpot: MOCK_SPOTS[0],
          user: null,
          onOpenSpotDetail: () => {},
          onWriteDetailedObservationForStay: () => {},
          onRequireLogin: () => {},
          onBackToMap: () => {},
        })
      );
      await Promise.resolve();
    });

    const img = container.querySelector("aside img") as HTMLImageElement | null;
    expect(img).not.toBeNull();
    expect(img!.src).toBe("https://tong.visitkorea.or.kr/cms/resource/37/2764937_image2_1.jpg");
    expect(container.textContent).toContain("Bortle 4 (2025)");
    expect(container.textContent).toContain("시골/교외 전환, 은하수 뚜렷");
    expect(container.textContent).toContain("밤하늘 점수 53 / 100");
    expect(container.textContent).toContain("광공해 지수 7 / 15");

    // Trigger image error -> falls back to "이미지 없음"
    act(() => {
      img!.dispatchEvent(new Event("error"));
    });
    expect(container.querySelector("aside img")).toBeNull();
    expect(container.textContent).toContain("이미지 없음");
  });

  it("renders thumbnail and full 'Bortle 4' badge (not bare 'Bortle') in NearbyStaysDrawer", () => {
    const stay = normalizeStayItem(SAMPLE_BACKEND_STAY);
    act(() => {
      root.render(
        React.createElement(NearbyStaysDrawer, {
          stays: [stay],
          selectedStayId: stay.id,
          onSelectStay: () => {},
        })
      );
    });

    const img = container.querySelector("img") as HTMLImageElement | null;
    expect(img).not.toBeNull();
    expect(img!.src).toBe("https://tong.visitkorea.or.kr/cms/resource/37/2764937_image2_1.jpg");
    expect(container.textContent).toContain("Bortle 4");
  });

  it("renders stay thumbnails, Bortle filter chips, and honest empty server results in AreaListPage", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ total: 0, count: 0, items: [] }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const stay = normalizeStayItem(SAMPLE_BACKEND_STAY);
    act(() => {
      root.render(
        React.createElement(AreaListPage, {
          activeTab: "stays",
          onChangeTab: () => {},
          stays: [stay],
          observations: [],
          onSelectStay: () => {},
          onSelectObservation: () => {},
          onBackToMap: () => {},
        })
      );
    });

    const img = container.querySelector("img") as HTMLImageElement | null;
    expect(img).not.toBeNull();
    expect(img!.src).toBe("https://tong.visitkorea.or.kr/cms/resource/37/2764937_image2_1.jpg");
    expect(container.textContent).toContain("Bortle 4");
    expect(container.textContent).toContain("광공해 7/15");
    expect(container.textContent).toContain("밤하늘 53점");

    // Verify all three Bortle filter chips exist
    const buttons = Array.from(container.querySelectorAll("button"));
    const b3Btn = buttons.find((b) => b.textContent?.trim() === "Bortle ≤ 3");
    const b4Btn = buttons.find((b) => b.textContent?.trim() === "Bortle ≤ 4");
    const b5Btn = buttons.find((b) => b.textContent?.trim() === "Bortle ≤ 5");
    expect(b3Btn).toBeDefined();
    expect(b4Btn).toBeDefined();
    expect(b5Btn).toBeDefined();

    // Clicking Bortle <= 3 schedules debounced fetch, then advancing timer queries server
    act(() => {
      b3Btn!.click();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("max_bortle=3"),
      expect.anything()
    );
    expect(container.textContent).toContain("조건에 맞는 숙소가 없어요.");
  });

  it("renders stay thumbnail and Bortle badge in AreaExplorePanel when 주변 숙소 is expanded", () => {
    const stay = normalizeStayItem(SAMPLE_BACKEND_STAY);
    act(() => {
      root.render(
        React.createElement(AreaExplorePanel, {
          stays: [stay],
          observations: [],
          onOpenStayDetail: () => {},
          onOpenObservationDetail: () => {},
          onOpenAreaList: () => {},
        })
      );
    });

    const staysBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("주변 숙소")
    );
    expect(staysBtn).toBeDefined();
    act(() => {
      staysBtn!.click();
    });

    const img = container.querySelector("img") as HTMLImageElement | null;
    expect(img).not.toBeNull();
    expect(img!.src).toBe("https://tong.visitkorea.or.kr/cms/resource/37/2764937_image2_1.jpg");
    expect(container.textContent).toContain("Bortle 4");
    expect(container.textContent).toContain("밤하늘 53점");
  });

  it("renders backend-aligned Bortle 1..9 legend levels in LegendPanel", () => {
    act(() => {
      root.render(React.createElement(LegendPanel, { isOpen: true, onClose: () => {} }));
    });

    expect(LIGHT_POLLUTION_LEGEND_LEVELS).toHaveLength(8);
    expect(container.textContent).toContain("Bortle 1 · 완전 자연 칠흑");
    expect(container.textContent).toContain("Bortle 4 · 시골/교외 전환 (은하수 뚜렷)");
    expect(container.textContent).toContain("Bortle 5 · 교외 밤하늘 (은하수 윤곽)");
    expect(container.textContent).toContain("Bortle 6 · 밝은 교외 밤하늘");
    expect(container.textContent).toContain("Bortle 8~9 · 도심 밤하늘 / 중심부");
  });
});
