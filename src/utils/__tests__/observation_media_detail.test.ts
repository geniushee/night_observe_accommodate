import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AreaListPage } from "../../components/Pages/AreaListPage";
import { MyRecordsPage } from "../../components/Pages/MyRecordsPage";
import { SpotDetailPage } from "../../components/Pages/SpotDetailPage";
import { MOCK_SPOTS, MOCK_STAYS } from "../../data/mockData";
import type { ObservationItem } from "../../types/mvp";
import { API_BASE_URL, normalizeObservationItem } from "../api";
import { buildEditDraftFields, resolveObservationDetailForEdit } from "../observationDraft";

describe("Observation media summary/detail hydration and edit preservation", () => {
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

  it("normalizes summary responses (coverMediaUrl/mediaCount) and detail responses (media[])", () => {
    const summary = normalizeObservationItem({
      id: 10,
      title: "대관령 은하수",
      status: "PUBLISHED",
      observedStartAt: "2026-12-20T12:00:00Z",
      coverMediaUrl: "/s3/starlight-public/observations/10/cover.jpg",
      mediaCount: 3,
    });
    expect(summary.coverMediaUrl).toBe(
      `${API_BASE_URL}/s3/starlight-public/observations/10/cover.jpg`
    );
    expect(summary.mediaCount).toBe(3);
    expect(summary.media).toBeUndefined();

    const detail = normalizeObservationItem({
      id: 10,
      title: "대관령 은하수",
      content: "선명한 은하수 본문",
      status: "PUBLISHED",
      observedStartAt: "2026-12-20T12:00:00Z",
      coverMediaUrl: "/s3/starlight-public/observations/10/cover.jpg",
      mediaCount: 2,
      media: [
        { id: 101, url: "http://localhost:9000/starlight-public/observations/10/1.jpg" },
        { id: 102, url: "/s3/starlight-public/observations/10/2.jpg" },
      ],
    });
    expect(detail.media).toHaveLength(2);
    expect(detail.media?.[0].url).toBe(
      `${API_BASE_URL}/s3/starlight-public/observations/10/1.jpg`
    );
    expect(detail.media?.[1].url).toBe(
      `${API_BASE_URL}/s3/starlight-public/observations/10/2.jpg`
    );
  });

  it("renders summary coverMediaUrl on MyRecordsPage cards, loads full detail on modal open, and preserves 2 media + content on edit", async () => {
    const summaryItem: ObservationItem = normalizeObservationItem({
      id: 42,
      title: "안반데기 겨울 별빛",
      status: "PUBLISHED",
      observedStartAt: "2026-12-20T13:00:00Z",
      coverMediaUrl: "/s3/starlight-public/observations/42/1.jpg",
      mediaCount: 2,
    });

    const detailPayload = {
      id: 42,
      title: "안반데기 겨울 별빛",
      content: "## 실제 관측 본문\n은하수가 선명했습니다.",
      status: "PUBLISHED",
      observedStartAt: "2026-12-20T13:00:00Z",
      coverMediaUrl: "/s3/starlight-public/observations/42/1.jpg",
      mediaCount: 2,
      media: [
        { id: 201, url: "/s3/starlight-public/observations/42/1.jpg", isCover: true },
        { id: 202, url: "/s3/starlight-public/observations/42/2.jpg", isCover: false },
      ],
    };

    const fetchMock = vi.fn(async () => new Response(JSON.stringify(detailPayload), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const onEditSpy = vi.fn(async (_item: ObservationItem) => {});

    await act(async () => {
      root.render(
        React.createElement(MyRecordsPage, {
          observations: [summaryItem],
          loading: false,
          error: null,
          user: { id: 1, nickname: "별지기" },
          onRetry: () => {},
          onWriteReview: () => {},
          onEditObservation: onEditSpy,
          onDeleteObservation: async () => {},
          onGoLogin: () => {},
          onGoProfile: () => {},
        })
      );
    });

    // Card displays coverMediaUrl thumbnail and +1 badge
    const cardImg = container.querySelector("article img") as HTMLImageElement;
    expect(cardImg).not.toBeNull();
    expect(cardImg.src).toContain("/s3/starlight-public/observations/42/1.jpg");
    expect(container.textContent).toContain("+1");

    // Click card -> opens modal & fetches GET /api/observations/42
    const card = container.querySelector("article") as HTMLElement;
    await act(async () => {
      card.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/observations/42"),
      expect.objectContaining({ credentials: "include" })
    );
    expect(container.textContent).not.toContain("첨부 사진 없음");
    expect(container.textContent).toContain("은하수가 선명했습니다.");
    const modalImgs = container.querySelectorAll(".fixed img");
    expect(modalImgs).toHaveLength(2);

    // Click 수정하기 -> passes loaded detail with 2 media items and content
    const editBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("수정하기")
    );
    expect(editBtn).toBeDefined();
    await act(async () => {
      editBtn!.click();
      await Promise.resolve();
    });

    expect(onEditSpy).toHaveBeenCalledTimes(1);
    const passedToEdit = onEditSpy.mock.calls[0][0];
    expect(passedToEdit.media).toHaveLength(2);
    expect(passedToEdit.content).toBe("## 실제 관측 본문\n은하수가 선명했습니다.");

    const draftFields = buildEditDraftFields(passedToEdit);
    expect(draftFields.existingMedia).toHaveLength(2);
    expect(draftFields.content).toBe("## 실제 관측 본문\n은하수가 선명했습니다.");
  });

  it("blocks edit navigation if resolveObservationDetailForEdit fails and preserves data on success", async () => {
    const summaryItem: ObservationItem = normalizeObservationItem({
      id: 77,
      title: "봉평 요약글",
      status: "DRAFT",
      observedStartAt: "2026-12-20T14:00:00Z",
      coverMediaUrl: "/s3/observations/77/1.jpg",
      mediaCount: 2,
    });

    await expect(
      resolveObservationDetailForEdit(summaryItem, async () => {
        throw new Error("네트워크 오류");
      })
    ).rejects.toThrow("네트워크 오류");

    const resolved = await resolveObservationDetailForEdit(summaryItem, async () =>
      normalizeObservationItem({
        ...summaryItem,
        content: "기존 본문",
        media: [
          { id: 1, url: "/s3/observations/77/1.jpg" },
          { id: 2, url: "/s3/observations/77/2.jpg" },
        ],
      })
    );
    const fields = buildEditDraftFields(resolved);
    expect(fields.existingMedia).toHaveLength(2);
    expect(fields.content).toBe("기존 본문");
  });

  it("renders coverMediaUrl thumbnails on AreaListPage and SpotDetailPage summary cards", async () => {
    const summaryObs = normalizeObservationItem({
      id: 88,
      title: "봉평 공개 후기",
      status: "PUBLISHED",
      locationName: "봉평",
      observedStartAt: "2026-12-20T15:00:00Z",
      coverMediaUrl: "/s3/observations/88/cover.jpg",
      mediaCount: 3,
    });

    await act(async () => {
      root.render(
        React.createElement(
          "div",
          null,
          React.createElement(AreaListPage, {
            activeTab: "reviews",
            onChangeTab: () => {},
            stays: MOCK_STAYS,
            observations: [summaryObs],
            onSelectStay: () => {},
            onSelectObservation: () => {},
            onBackToMap: () => {},
          }),
          React.createElement(SpotDetailPage, {
            spot: MOCK_SPOTS[0],
            observations: [summaryObs],
            onWriteReviewForSpot: () => {},
            onViewNearbyStays: () => {},
          })
        )
      );
    });

    const imgs = Array.from(container.querySelectorAll("img"));
    expect(imgs.length).toBeGreaterThanOrEqual(2);
    expect(imgs.every((img) => img.src.includes("/s3/observations/88/cover.jpg"))).toBe(true);
    expect(container.textContent).toContain("+2");
  });
});
