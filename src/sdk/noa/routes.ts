import type { AppRoute } from "../../types/mvp";
import type { PageViewInput } from "./client";

/**
 * Maps an application route to its NOA `*_page_view` payload.
 * Returns `null` for admin-only routes (e.g. `analytics`) so admin dashboard views
 * never pollute user telemetry funnels.
 */
export function routeToNoaPageView(route: AppRoute, stayId?: string): PageViewInput | null {
  switch (route) {
    case "map":
      return { eventName: "map_page_view", pageName: "map_explorer", pagePath: "/map" };
    case "spot-detail":
      return { eventName: "map_page_view", pageName: "spot_detail", pagePath: "/spot-detail" };
    case "area-list":
      return { eventName: "stay_page_view", pageName: "area_list", pagePath: "/area-list" };
    case "stay-detail":
      return {
        eventName: "stay_page_view",
        pageName: "stay_detail",
        pagePath: `/stays/${encodeURIComponent(stayId || "unknown")}`,
      };
    case "review-location":
      return {
        eventName: "review_page_view",
        pageName: "review_location",
        pagePath: "/review-location",
      };
    case "review-write":
      return {
        eventName: "review_page_view",
        pageName: "review_write",
        pagePath: "/review-write",
      };
    case "review-complete":
      return {
        eventName: "review_page_view",
        pageName: "review_complete",
        pagePath: "/review-complete",
      };
    case "my-records":
      return {
        eventName: "review_page_view",
        pageName: "my_records",
        pagePath: "/my-records",
      };
    case "login":
      return { eventName: "auth_page_view", pageName: "login", pagePath: "/login" };
    case "profile":
      return { eventName: "auth_page_view", pageName: "profile", pagePath: "/profile" };
    case "guide":
      return { eventName: "guide_page_view", pageName: "guide", pagePath: "/guide" };
    case "analytics":
      return null;
  }
}
