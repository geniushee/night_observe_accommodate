import { NoaAnalyticsClient, type NoaInitOptions, type PageViewInput } from "./client";
import type { MapViewportSnapshot } from "./coalescer";
import type {
  AuthLoginOutcome,
  AuthProvider,
  NoaEnvironment,
  NoaEventEnvelope,
  OverlayLayerType,
  ReviewType,
  SelectionSource,
} from "./types";

export * from "./types";
export * from "./time";
export * from "./sanitize";
export * from "./validator";
export * from "./coalescer";
export { NoaStorageManager } from "./storage";
export { NoaAnalyticsClient, type NoaInitOptions, type PageViewInput } from "./client";
export { routeToNoaPageView } from "./routes";

let singleton: NoaAnalyticsClient = new NoaAnalyticsClient();

function safeCall<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export function resolveNoaEnvironment(): NoaEnvironment {
  try {
    const explicit = import.meta.env.VITE_NOA_ENV;
    if (explicit === "development" || explicit === "staging" || explicit === "production") {
      return explicit;
    }
    return import.meta.env.PROD ? "production" : "development";
  } catch {
    return "development";
  }
}

export function initNoaSdk(options: NoaInitOptions): void {
  safeCall(() => {
    singleton.init(options);
  }, undefined);
}

export function trackPageView(input: PageViewInput): boolean {
  return safeCall(() => singleton.trackPageView(input), false);
}

export function setMapInitialSnapshot(snapshot: MapViewportSnapshot): void {
  safeCall(() => {
    singleton.setMapInitialSnapshot(snapshot);
  }, undefined);
}

export function beginMapProgrammaticMove(): void {
  safeCall(() => {
    singleton.beginMapProgrammaticMove();
  }, undefined);
}

export function notifyMapUserIdle(snapshot: MapViewportSnapshot): void {
  safeCall(() => {
    singleton.notifyMapUserIdle(snapshot);
  }, undefined);
}

export function trackMapLayerToggle(params: {
  layerType: OverlayLayerType;
  enabled: boolean;
  dataTimestamp?: string | Date | number | null;
}): boolean {
  return safeCall(() => singleton.trackMapLayerToggle(params), false);
}

export function trackMapBaseTypeChange(rawMapType: string): boolean {
  return safeCall(() => singleton.trackMapBaseTypeChange(rawMapType), false);
}

export function initLayerOpacity(layerType: OverlayLayerType, rawOpacity: number): void {
  safeCall(() => {
    singleton.initLayerOpacity(layerType, rawOpacity);
  }, undefined);
}

export function notifyOpacityChange(
  layerType: OverlayLayerType,
  rawOpacity: number,
  dataTimestamp?: string | null
): void {
  safeCall(() => {
    singleton.notifyOpacityChange(layerType, rawOpacity, dataTimestamp);
  }, undefined);
}

export function commitOpacityChange(layerType: OverlayLayerType): boolean {
  return safeCall(() => singleton.commitOpacityChange(layerType), false);
}

export function trackStayDetailView(params: {
  placeId: string;
  selectionSource?: SelectionSource;
}): boolean {
  return safeCall(() => singleton.trackStayDetailView(params), false);
}

export function trackStayExternalClick(params: { placeId: string; linkId: string }): boolean {
  return safeCall(() => singleton.trackStayExternalClick(params), false);
}

export function trackReviewWriteStart(params: {
  draftId: string;
  reviewType?: ReviewType;
}): boolean {
  return safeCall(() => singleton.trackReviewWriteStart(params), false);
}

export function trackAuthLoginResult(params: {
  provider: AuthProvider;
  result: AuthLoginOutcome;
}): boolean {
  return safeCall(() => singleton.trackAuthLoginResult(params), false);
}

export function trackGuideContentView(params: { contentId: string }): boolean {
  return safeCall(() => singleton.trackGuideContentView(params), false);
}

export function setNoaUserId(userId: string | null): void {
  safeCall(() => {
    singleton.setUserId(userId);
  }, undefined);
}

export function flushCoalescersSync(): void {
  safeCall(() => {
    singleton.flushCoalescersSync();
  }, undefined);
}

export function flushNoaEvents(): Promise<void> {
  return safeCall(() => singleton.flush(false), Promise.resolve());
}

export function getNoaQueueSnapshot(): NoaEventEnvelope[] {
  return safeCall(() => singleton.getQueueSnapshot(), []);
}

export function getNoaClientInstance(): NoaAnalyticsClient {
  return singleton;
}

export function resetNoaSdkForTests(): void {
  safeCall(() => {
    singleton.destroy();
    singleton = new NoaAnalyticsClient();
  }, undefined);
}
