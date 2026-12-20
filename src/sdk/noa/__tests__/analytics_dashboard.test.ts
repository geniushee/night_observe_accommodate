import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TopNav } from "../../../components/Layout/TopNav";
import { AnalyticsDashboardPage } from "../../../components/Pages/AnalyticsDashboardPage";
import { ProfilePage } from "../../../components/Pages/ProfilePage";
import type { AdminEventsDashboardResponse, AuthUser } from "../../../types/mvp";
import { ApiError, fetchEventsDashboard } from "../../../utils/api";
import {
  getNoaQueueSnapshot,
  initNoaSdk,
  notifyMapUserIdle,
  resetNoaSdkForTests,
  routeToNoaPageView,
  setMapInitialSnapshot,
  trackPageView,
} from "../index";

function makeDashboardResponse(
  overrides?: Partial<AdminEventsDashboardResponse>
): AdminEventsDashboardResponse {
  return {
    generatedAt: "2026-12-20T09:00:00Z",
    filters: {
      window: "24h",
      environment: "all",
      recentLimit: 20,
      bucketUnit: "hour",
    },
    summary: {
      totalEvents: 120,
      uniqueAnonymousUsers: 32,
      uniqueLoggedInUsers: 8,
      uniqueSessions: 41,
      anomaliesTotal: 2,
      rejectedCount: 1,
      conflictCount: 0,
      clockSkewRejectedCount: 1,
      droppedKeysEventsCount: 3,
      acceptanceRatePct: 98.3,
      lastReceivedAt: "2026-12-20T08:59:30Z",
      avgIngestLatencyMs: 42.6,
    },
    timeline: [
      {
        bucketStart: "2026-12-20T08:00:00Z",
        label: "17:00",
        acceptedCount: 118,
        anomalyCount: 2,
      },
    ],
    byEvent: [
      {
        eventName: "map_page_view",
        eventVersion: 1,
        service: "web",
        count: 60,
        uniqueSessions: 40,
        sharePct: 50,
      },
      {
        eventName: "map_layer_change",
        eventVersion: 2,
        service: "web",
        count: 30,
        uniqueSessions: 22,
        sharePct: 25,
      },
    ],
    mapLayerV2Breakdown: [
      { changeType: "opacity", layerType: "light_pollution", count: 18 },
      { changeType: "map_type", layerType: "base_map", count: 12 },
    ],
    anomalies: [
      {
        anomalyType: "clock_skew",
        errorCode: "occurred_after_sent",
        eventName: "map_view_change",
        count: 1,
        lastOccurredAt: "2026-12-20T08:40:00Z",
      },
    ],
    recentEvents: [
      {
        eventId: "11111111-1111-4111-8111-111111111111",
        receivedAt: "2026-12-20T08:59:30Z",
        occurredAt: "2026-12-20T08:59:29Z",
        eventName: "map_layer_change",
        eventVersion: 2,
        service: "web",
        environment: "production",
        pageName: "map_explorer",
        featureName: "layer_control",
        tabNo: 1,
        sequenceNo: 4,
        isLoggedIn: true,
        anonymousIdShort: "ab12cd34",
        droppedKeysCount: 0,
        properties: { layer_type: "light_pollution", change_type: "opacity", opacity: 0.65 },
      },
    ],
    ...overrides,
  };
}

describe("AnalyticsDashboardPage, admin navigation, and NOA exclusion", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    window.sessionStorage.clear();
    resetNoaSdkForTests();
    initNoaSdk({
      apiBaseUrl: "https://api.mongku.party",
      autoFlush: false,
      initialPath: "/map",
    });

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
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("maps analytics route to null in routeToNoaPageView and emits zero NOA events on /analytics", async () => {
    expect(routeToNoaPageView("analytics")).toBeNull();
    expect(routeToNoaPageView("map")).not.toBeNull();

    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T06:00:00.000Z"));
    trackPageView({ eventName: "map_page_view", pageName: "map_explorer", pagePath: "/map" });
    setMapInitialSnapshot({ lat: 37.75, lng: 128.35, zoom: 7 });
    notifyMapUserIdle({ lat: 37.85, lng: 128.45, zoom: 8 });
    expect(getNoaQueueSnapshot()).toHaveLength(1);

    const adminUser: AuthUser = { id: 1, nickname: "관리자", role: "ADMIN" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(makeDashboardResponse()), { status: 200 }))
    );

    await act(async () => {
      root.render(
        React.createElement(AnalyticsDashboardPage, {
          user: adminUser,
          onGoLogin: () => {},
          onBackToMap: () => {},
        })
      );
      await Promise.resolve();
    });

    // No NOA event emitted for viewing or interacting with AnalyticsDashboardPage
    const queue = getNoaQueueSnapshot();
    expect(queue).toHaveLength(1);
    expect(queue[0].common.event.event_name).toBe("map_page_view");
    vi.useRealTimers();
  });

  it("builds fetchEventsDashboard query params and handles 200 / 401 / 403 responses", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("window=7d")) {
        return new Response(JSON.stringify(makeDashboardResponse()), { status: 200 });
      }
      if (url.includes("window=1h")) {
        return new Response(JSON.stringify({ detail: { message: "Forbidden" } }), { status: 403 });
      }
      return new Response(JSON.stringify({ detail: { message: "Unauthorized", code: "session_revoked" } }), {
        status: 401,
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await fetchEventsDashboard({
      window: "7d",
      environment: "production",
      recentLimit: 99, // clamped to 50
    });
    expect(res.summary.totalEvents).toBe(120);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/admin/events/dashboard?window=7d&environment=production&recentLimit=50"),
      expect.objectContaining({ credentials: "include" })
    );

    await expect(fetchEventsDashboard({ window: "1h" })).rejects.toMatchObject({
      name: "ApiError",
      status: 403,
    } satisfies Partial<ApiError>);

    await expect(fetchEventsDashboard({ window: "30d" })).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
    } satisfies Partial<ApiError>);
  });

  it("shows admin navigation only to ADMIN users in TopNav and ProfilePage", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ items: [] }), { status: 200 }))
    );

    // 1. Non-admin in TopNav & ProfilePage -> hidden
    const regularUser: AuthUser = { id: 2, nickname: "일반유저", role: "USER" };
    await act(async () => {
      root.render(
        React.createElement(
          "div",
          null,
          React.createElement(TopNav, {
            route: "map",
            user: regularUser,
            onNavigate: () => {},
            onLogout: () => {},
          }),
          React.createElement(ProfilePage, {
            user: regularUser,
            blogs: [],
            currentSession: null,
            onProfileUpdated: () => {},
            onBlogsUpdated: () => {},
            onGoLogin: () => {},
            onLogoutCurrent: async () => {},
            onLogoutAll: async () => {},
            onSessionRevokedCurrent: () => {},
            onBackToRecords: () => {},
            onOpenAnalytics: () => {},
          })
        )
      );
      await Promise.resolve();
    });
    expect(container.textContent).not.toContain("로그 현황");
    expect(container.textContent).not.toContain("로그 수집 모니터링 보기");

    // 2. Admin in TopNav & ProfilePage -> visible
    const adminUser: AuthUser = { id: 1, nickname: "운영자", role: "ADMIN" };
    await act(async () => {
      root.render(
        React.createElement(
          "div",
          null,
          React.createElement(TopNav, {
            route: "map",
            user: adminUser,
            onNavigate: () => {},
            onLogout: () => {},
          }),
          React.createElement(ProfilePage, {
            user: adminUser,
            blogs: [],
            currentSession: null,
            onProfileUpdated: () => {},
            onBlogsUpdated: () => {},
            onGoLogin: () => {},
            onLogoutCurrent: async () => {},
            onLogoutAll: async () => {},
            onSessionRevokedCurrent: () => {},
            onBackToRecords: () => {},
            onOpenAnalytics: () => {},
          })
        )
      );
      await Promise.resolve();
    });
    expect(container.textContent).toContain("로그 현황");
    expect(container.textContent).toContain("로그 수집 모니터링 보기");
  });

  it("renders login gate, 403/non-admin gate, dashboard metrics, and filter updates without emitting NOA events", async () => {
    // 1. Logged out
    await act(async () => {
      root.render(
        React.createElement(AnalyticsDashboardPage, {
          user: null,
          onGoLogin: () => {},
          onBackToMap: () => {},
        })
      );
    });
    expect(container.textContent).toContain("로그인이 필요합니다");

    // 2. Non-admin
    await act(async () => {
      root.render(
        React.createElement(AnalyticsDashboardPage, {
          user: { id: 3, nickname: "일반", role: "USER" },
          onGoLogin: () => {},
          onBackToMap: () => {},
        })
      );
    });
    expect(container.textContent).toContain("관리자(ADMIN) 권한이 필요합니다");

    // 3. Admin with 200 OK + window/env filtering
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("window=7d")) {
        return new Response(
          JSON.stringify(
            makeDashboardResponse({
              summary: {
                ...makeDashboardResponse().summary,
                totalEvents: 540,
                anomaliesTotal: 0,
              },
              anomalies: [],
            })
          ),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify(makeDashboardResponse()), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => {
      root.render(
        React.createElement(AnalyticsDashboardPage, {
          user: { id: 1, nickname: "관리자", role: "ADMIN" },
          onGoLogin: () => {},
          onBackToMap: () => {},
        })
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.textContent).toContain("120");
    expect(container.textContent).toContain("98.3%");
    expect(container.textContent).toContain("anon#ab12cd34");
    expect(container.textContent).toContain("clock_skew");

    // Switch window to 7일
    const btn7d = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent === "7일"
    );
    expect(btn7d).toBeDefined();
    await act(async () => {
      btn7d!.click();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(container.textContent).toContain("540");
    expect(container.textContent).toContain("이상 없음");
    expect(getNoaQueueSnapshot()).toHaveLength(0);
  });
});
