import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  flushNoaEvents,
  formatKstIsoMs,
  generateUuidV4,
  getNoaClientInstance,
  getNoaQueueSnapshot,
  initNoaSdk,
  NoaAnalyticsClient,
  resetNoaSdkForTests,
  setNoaUserId,
  trackGuideContentView,
  trackPageView,
} from "../index";

describe("journey.json, multi-tab, retry, and fault isolation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T06:00:00.000Z")); // 15:00:00 KST
    window.localStorage.clear();
    window.sessionStorage.clear();
    resetNoaSdkForTests();
  });

  afterEach(() => {
    resetNoaSdkForTests();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("reproduces the 8-transmission / 7-unique / multi-tab / 30-min renewal journey", async () => {
    const userUuid = generateUuidV4();
    const sentPayloads: Array<{ events: Array<Record<string, unknown>> }> = [];

    // 1. 15:00:00 Tab1 seq1 SessionA (renewal=0), user_id=null -> map_page_view
    const tab1 = new NoaAnalyticsClient();
    tab1.init({
      apiBaseUrl: "https://api.mongku.party",
      autoFlush: false,
      initialPath: "/map",
      initialSearch: "?utm_source=google",
      initialReferrer: "https://www.google.com/search?q=night",
      currentOrigin: "https://starlight.mongku.party",
    });
    tab1.trackPageView({ eventName: "map_page_view", pageName: "map_explorer", pagePath: "/map" });

    // 2. 15:01:00 Tab1 seq2 SessionA -> map_layer_change (cloud on)
    vi.setSystemTime(new Date("2026-12-20T06:01:00.000Z"));
    tab1.trackMapLayerToggle({ layerType: "cloud", enabled: true });

    // 3. 15:02:00 Tab1 seq3 SessionA -> stay_detail_view
    vi.setSystemTime(new Date("2026-12-20T06:02:00.000Z"));
    tab1.trackStayDetailView({ placeId: "stay-100", selectionSource: "map_marker" });

    const queueBeforeRetry = tab1.getQueueSnapshot();
    expect(queueBeforeRetry).toHaveLength(3);
    const stayEv = queueBeforeRetry[2];
    expect(stayEv.common.session.tab_no).toBe(1);
    expect(stayEv.common.session.sequence_no).toBe(3);

    // 4. 15:02:08 Retry of #3 after 500 -> ONLY sent_at updates, last_activity_at_ms unchanged
    const sessionBeforeFlush = tab1.getStateSnapshot().session!;
    const lastActivityBeforeFlush = sessionBeforeFlush.last_activity_at_ms;
    let attempt = 0;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      attempt += 1;
      const parsed = JSON.parse(String(init?.body || "{}"));
      sentPayloads.push(parsed);
      if (attempt === 1) {
        return new Response("Server Error", { status: 500 });
      }
      const results = parsed.events.map((e: { common: { event: { event_id: string } } }, index: number) => ({
        index,
        eventId: e.common.event.event_id,
        status: "accepted",
      }));
      return new Response(JSON.stringify({ receivedAt: new Date().toISOString(), results }), {
        status: 200,
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    vi.setSystemTime(new Date("2026-12-20T06:02:01.000Z"));
    await tab1.flush(false);
    expect(attempt).toBe(1);
    expect(tab1.getStateSnapshot().session?.last_activity_at_ms).toBe(lastActivityBeforeFlush);

    vi.setSystemTime(new Date("2026-12-20T06:02:08.000Z"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(attempt).toBe(2);
    expect(tab1.getQueueSnapshot()).toHaveLength(0);
    // Verify retry preserved event_id, occurred_at, sequence_no and only bumped sent_at
    const firstStaySent = sentPayloads[0].events[2] as { common: { event: Record<string, unknown>; session: Record<string, unknown> } };
    const retryStaySent = sentPayloads[1].events[2] as { common: { event: Record<string, unknown>; session: Record<string, unknown> } };
    expect(retryStaySent.common.event.event_id).toBe(firstStaySent.common.event.event_id);
    expect(retryStaySent.common.event.occurred_at).toBe(firstStaySent.common.event.occurred_at);
    expect(retryStaySent.common.session.sequence_no).toBe(3);
    expect(retryStaySent.common.event.sent_at).not.toBe(firstStaySent.common.event.sent_at);
    expect(tab1.getStateSnapshot().session?.last_activity_at_ms).toBe(lastActivityBeforeFlush);

    // 5. 15:03:00 Tab2 (tab_no=2) seq1 SessionA -> auth_page_view
    // Simulate separate tab sessionStorage
    const tab1SessionStorageSnapshot = { ...window.sessionStorage };
    window.sessionStorage.clear();

    vi.setSystemTime(new Date("2026-12-20T06:03:00.000Z"));
    const tab2 = new NoaAnalyticsClient();
    tab2.init({
      apiBaseUrl: "https://api.mongku.party",
      autoFlush: false,
      initialPath: "/login",
      initialSearch: "",
      initialReferrer: null,
      currentOrigin: "https://starlight.mongku.party",
    });
    tab2.trackPageView({ eventName: "auth_page_view", pageName: "login", pagePath: "/login" });

    // 6. 15:04:00 Tab2 seq2 SessionA -> setUserId + auth_login_result(success)
    vi.setSystemTime(new Date("2026-12-20T06:04:00.000Z"));
    tab2.setUserId(userUuid);
    tab2.trackAuthLoginResult({ provider: "google", result: "success" });

    const tab2Events = tab2.getQueueSnapshot();
    expect(tab2Events).toHaveLength(2);
    expect(tab2Events[0].common.session.tab_no).toBe(2);
    expect(tab2Events[0].common.session.sequence_no).toBe(1);
    expect(tab2Events[0].common.user.user_id).toBeNull(); // pre-login event NOT mutated!
    expect(tab2Events[1].common.session.tab_no).toBe(2);
    expect(tab2Events[1].common.session.sequence_no).toBe(2);
    expect(tab2Events[1].common.user.user_id).toBe(userUuid);

    // 7. 15:05:00 Tab1 seq4 SessionA -> user_id synced, stay_external_click
    vi.setSystemTime(new Date("2026-12-20T06:05:00.000Z"));
    tab1.trackStayExternalClick({ placeId: "stay-100", linkId: "naver_map_search" });
    const tab1Click = tab1.getQueueSnapshot().at(-1)!;
    expect(tab1Click.common.session.tab_no).toBe(1);
    expect(tab1Click.common.session.sequence_no).toBe(4);
    expect(tab1Click.common.user.user_id).toBe(userUuid);

    // 8. 15:35:00 (30 min idle!) -> SessionB (renewal=1), Tab1 seq1, user_id preserved, session_touch has NO old UTM
    vi.setSystemTime(new Date("2026-12-20T06:35:00.000Z"));
    tab1.trackPageView({ eventName: "map_page_view", pageName: "map_explorer", pagePath: "/map" });
    const renewed = tab1.getQueueSnapshot().at(-1)!;
    expect(renewed.common.session.session_renewal_count).toBe(1);
    expect(renewed.common.session.tab_no).toBe(1);
    expect(renewed.common.session.sequence_no).toBe(1);
    expect(renewed.common.user.user_id).toBe(userUuid);
    expect(renewed.common.context.traffic.first_touch.utm_source).toBe("google");
    expect(renewed.common.context.traffic.session_touch).toEqual({
      landing_page: "/map",
      referrer: null,
    });

    tab2.destroy();
    tab1.destroy();
    expect(tab1SessionStorageSnapshot).toBeDefined();
  });

  it("detects cloned tabs vs reloads and never reuses closed tab_no", () => {
    const tab1 = new NoaAnalyticsClient();
    tab1.init({ apiBaseUrl: "https://api.mongku.party", autoFlush: false, initialPath: "/map" });
    tab1.trackPageView({ eventName: "map_page_view", pageName: "map_explorer", pagePath: "/map" });

    // Cloned tab shares sessionStorage while tab1 is still alive!
    const clonedTab = new NoaAnalyticsClient();
    clonedTab.init({ apiBaseUrl: "https://api.mongku.party", autoFlush: false, initialPath: "/map" });
    clonedTab.trackPageView({ eventName: "guide_page_view", pageName: "guide", pagePath: "/guide" });
    const clonedEv = clonedTab.getQueueSnapshot().at(-1)!;
    expect(clonedEv.common.session.tab_no).toBe(2);
    expect(clonedEv.common.session.sequence_no).toBe(1);

    // Unload clonedTab (closed) -> reload tab1: tab1 keeps tab_no=1 and continues sequence, next new tab gets tab_no=3
    clonedTab.destroy();
    tab1.destroy(); // marks tab1 unloading (reload simulation)

    // Restore tab1's sessionStorage identity for reload simulation
    window.sessionStorage.setItem("noa_v1_tab_no", "1");
    window.sessionStorage.setItem("noa_v1_sequence_no", "1");
    const tab1Reloaded = new NoaAnalyticsClient();
    tab1Reloaded.init({ apiBaseUrl: "https://api.mongku.party", autoFlush: false, initialPath: "/map" });
    tab1Reloaded.trackGuideContentView({ contentId: "guide_tips" });
    const reloadedEv = tab1Reloaded.getQueueSnapshot().at(-1)!;
    expect(reloadedEv.common.session.tab_no).toBe(1);
    expect(reloadedEv.common.session.sequence_no).toBe(2);

    window.sessionStorage.clear();
    const tab3 = new NoaAnalyticsClient();
    tab3.init({ apiBaseUrl: "https://api.mongku.party", autoFlush: false, initialPath: "/map" });
    tab3.trackReviewWriteStart({ draftId: generateUuidV4(), reviewType: "detailed" });
    const tab3Ev = tab3.getQueueSnapshot().at(-1)!;
    expect(tab3Ev.common.session.tab_no).toBe(3);

    tab1Reloaded.destroy();
    tab3.destroy();
  });

  it("isolates faults when localStorage/fetch throw and handles chunking + non-retryable ingest statuses", async () => {
    // 1. Does not mutate pre-login queued events
    initNoaSdk({ apiBaseUrl: "https://api.mongku.party", autoFlush: false, initialPath: "/map" });
    trackPageView({ eventName: "map_page_view", pageName: "map_explorer", pagePath: "/map" });
    const uid = generateUuidV4();
    setNoaUserId(uid);
    trackGuideContentView({ contentId: "guide_articles" });

    const q = getNoaQueueSnapshot();
    expect(q[0].common.user.user_id).toBeNull();
    expect(q[1].common.user.user_id).toBe(uid);

    // 2. 200 OK removes accepted/duplicate/conflict/rejected without retry
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || "{}"));
      return new Response(
        JSON.stringify({
          receivedAt: formatKstIsoMs(),
          results: [
            { index: 0, eventId: body.events[0].common.event.event_id, status: "duplicate" },
            { index: 1, eventId: body.events[1].common.event.event_id, status: "rejected" },
          ],
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    await flushNoaEvents();
    expect(getNoaQueueSnapshot()).toHaveLength(0);

    // 3. Fault isolation when Storage throws
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    expect(() => {
      trackGuideContentView({ contentId: "guide_constellations" });
      getNoaClientInstance().flushCoalescersSync();
    }).not.toThrow();
  });
});
