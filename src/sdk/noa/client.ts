import {
  MapViewChangeCoalescer,
  OpacityChangeCoalescer,
  type CapturedViewportContext,
  type MapViewportSnapshot,
} from "./coalescer";
import {
  buildTrafficTouch,
  detectDeviceContext,
  normalizeMapType,
  sanitizePath,
} from "./sanitize";
import { NoaStorageManager } from "./storage";
import { formatKstIsoMs, generateUuidV4, parseKstIsoMsToEpoch, toKstIsoMsSafe } from "./time";
import {
  NOA_MAX_BATCH_BYTES,
  NOA_MAX_BATCH_SIZE,
  NOA_MAX_RETRIES,
  NOA_SCHEMA_VERSION,
  NOA_SDK_VERSION,
  type AuthLoginOutcome,
  type AuthProvider,
  type IngestResponse,
  type NoaEnvironment,
  type NoaEventEnvelope,
  type NoaEventName,
  type NoaPageContext,
  type NoaPageViewEventName,
  type OverlayLayerType,
  type ReviewType,
  type SelectionSource,
} from "./types";
import { validateNoaEvent } from "./validator";

export interface NoaInitOptions {
  apiBaseUrl: string;
  environment?: NoaEnvironment;
  initialPath?: string;
  initialSearch?: string;
  initialReferrer?: string | null;
  currentOrigin?: string | null;
  autoFlush?: boolean;
}

export interface PageViewInput {
  eventName: NoaPageViewEventName;
  pageName: string;
  pagePath: string;
}

function getUtf8ByteLength(str: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(str).length;
  }
  return str.length * 2;
}

function buildChunks(events: NoaEventEnvelope[]): NoaEventEnvelope[][] {
  const chunks: NoaEventEnvelope[][] = [];
  let current: NoaEventEnvelope[] = [];

  for (const ev of events) {
    if (current.length >= NOA_MAX_BATCH_SIZE) {
      chunks.push(current);
      current = [ev];
      continue;
    }
    const candidate = [...current, ev];
    const size = getUtf8ByteLength(JSON.stringify({ events: candidate }));
    if (size <= NOA_MAX_BATCH_BYTES || current.length === 0) {
      current = candidate;
    } else {
      chunks.push(current);
      current = [ev];
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const trimmed = headerVal.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const sec = Number(trimmed);
    return Number.isFinite(sec) && sec >= 0 ? Math.ceil(sec * 1000) : null;
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return null;
}

export class NoaAnalyticsClient {
  private initialized = false;
  private apiBaseUrl = "";
  private environment: NoaEnvironment = "development";
  private autoFlush = true;
  private storage: NoaStorageManager;
  private mapViewCoalescer: MapViewChangeCoalescer;
  private opacityCoalescer: OpacityChangeCoalescer;

  private hasTrackedPageViewInInstance = false;
  private currentPageViewEventName: NoaPageViewEventName = "map_page_view";
  private currentPage: NoaPageContext = {
    page_name: "map_explorer",
    page_view_id: generateUuidV4(),
    page_path: "/map",
    feature_name: null,
    previous_page: null,
  };

  private isFlushing = false;
  private retryCount = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private visibilityListener: (() => void) | null = null;
  private pagehideListener: (() => void) | null = null;

  constructor() {
    this.storage = new NoaStorageManager();
    this.mapViewCoalescer = new MapViewChangeCoalescer((payload) => {
      const seq = this.storage.allocateSequenceForCapturedSession(
        payload.context.session.session_id
      );
      const occurredAt = formatKstIsoMs(payload.lastIdleAtMs);
      const sentAt = formatKstIsoMs(Math.max(Date.now(), payload.lastIdleAtMs));

      const rawEvent: NoaEventEnvelope = {
        common: {
          event: {
            event_id: generateUuidV4(),
            event_name: "map_view_change",
            schema_version: NOA_SCHEMA_VERSION,
            event_version: 1,
            occurred_at: occurredAt,
            sent_at: sentAt,
            environment: this.environment,
            sdk_version: NOA_SDK_VERSION,
          },
          user: {
            anonymous_id: payload.context.session.anonymous_id,
            user_id: payload.context.session.user_id,
          },
          session: {
            session_id: payload.context.session.session_id,
            session_started_at: payload.context.session.session_started_at,
            session_renewal_count: payload.context.session.session_renewal_count,
            tab_no: payload.context.session.tab_no,
            sequence_no: seq,
          },
          context: {
            page: payload.context.page,
            traffic: {
              first_touch: payload.context.session.first_touch,
              session_touch: payload.context.session.session_touch,
            },
            device: detectDeviceContext(),
          },
        },
        properties: {
          center_latitude: payload.lat,
          center_longitude: payload.lng,
          zoom_level: payload.zoom,
          ...(payload.region_code ? { region_code: payload.region_code } : {}),
        },
      };

      this.validateAndEnqueue(rawEvent);
      if (this.autoFlush) {
        void this.flush(false);
      }
    });

    this.opacityCoalescer = new OpacityChangeCoalescer((payload) => {
      const kstTimestamp = toKstIsoMsSafe(payload.data_timestamp);
      this.enqueueEvent({
        eventName: "map_layer_change",
        eventVersion: 2,
        featureName: "layer_control",
        occurredAtMs: payload.occurredAtMs,
        properties: {
          layer_type: payload.layer_type,
          change_type: "opacity",
          opacity: payload.opacity,
          ...(kstTimestamp ? { data_timestamp: kstTimestamp } : {}),
        },
      });
    });
  }

  init(options: NoaInitOptions): void {
    const cleanBase = (options.apiBaseUrl || "").trim().replace(/\/+$/, "");
    this.apiBaseUrl = cleanBase;
    this.environment = options.environment ?? "development";
    this.autoFlush = options.autoFlush !== false;

    if (this.initialized) return;
    this.initialized = true;

    const initialPath = sanitizePath(
      options.initialPath ?? (typeof window !== "undefined" ? window.location.pathname : "/")
    );
    const initialSearch =
      options.initialSearch ?? (typeof window !== "undefined" ? window.location.search : "");
    const initialReferrer =
      options.initialReferrer !== undefined
        ? options.initialReferrer
        : typeof document !== "undefined"
          ? document.referrer
          : null;
    const currentOrigin =
      options.currentOrigin !== undefined
        ? options.currentOrigin
        : typeof window !== "undefined"
          ? window.location.origin
          : null;

    this.storage.initTabSession({
      nowMs: Date.now(),
      initialPath,
      initialSearch,
      initialReferrer,
      currentOrigin,
    });

    if (typeof document !== "undefined" && !this.visibilityListener) {
      this.visibilityListener = () => {
        if (document.visibilityState === "hidden") {
          this.flushCoalescersSync();
          if (this.autoFlush) {
            void this.flush(true);
          }
        }
      };
      document.addEventListener("visibilitychange", this.visibilityListener);
    }

    if (typeof window !== "undefined" && !this.pagehideListener) {
      this.pagehideListener = () => {
        this.flushCoalescersSync();
        if (this.autoFlush) {
          void this.flush(true);
        }
      };
      window.addEventListener("pagehide", this.pagehideListener);
    }
  }

  private ensureInitialized(): void {
    if (!this.initialized) {
      this.init({ apiBaseUrl: this.apiBaseUrl || "" });
    }
  }

  private validateAndEnqueue(rawEvent: NoaEventEnvelope): boolean {
    const result = validateNoaEvent(rawEvent);
    if (!result.valid || !result.sanitized) {
      return false;
    }
    this.storage.enqueueEvent(result.sanitized);
    return true;
  }

  private enqueueEvent(params: {
    eventName: NoaEventName;
    eventVersion: number;
    featureName: string | null;
    properties: Record<string, unknown>;
    occurredAtMs?: number;
    isPageView?: boolean;
    inboundSearch?: string;
    inboundReferrer?: string | null;
  }): boolean {
    this.ensureInitialized();
    const nowMs = Date.now();
    const occurredAtMs = params.occurredAtMs ?? nowMs;

    const inboundTraffic =
      params.inboundSearch || params.inboundReferrer
        ? buildTrafficTouch({
            landingPage: this.currentPage.page_path,
            referrer: params.inboundReferrer,
            currentOrigin: typeof window !== "undefined" ? window.location.origin : null,
            search: params.inboundSearch,
          })
        : undefined;

    let ctx = this.storage.allocateEventContextSync({
      nowMs: occurredAtMs,
      logicalPath: this.currentPage.page_path,
      inboundTraffic,
    });

    // If session renewed on an open screen for a non-page-view event, emit *_page_view (seq=1) first
    if (ctx.sessionRenewed && !params.isPageView) {
      const renewedPageViewId = generateUuidV4();
      this.currentPage = {
        ...this.currentPage,
        page_view_id: renewedPageViewId,
        feature_name: null,
      };
      const pvOccurred = formatKstIsoMs(occurredAtMs);
      const pvSent = formatKstIsoMs(Math.max(Date.now(), occurredAtMs));
      const pvEvent = {
        common: {
          event: {
            event_id: generateUuidV4(),
            event_name: this.currentPageViewEventName,
            schema_version: NOA_SCHEMA_VERSION,
            event_version: 1,
            occurred_at: pvOccurred,
            sent_at: pvSent,
            environment: this.environment,
            sdk_version: NOA_SDK_VERSION,
          },
          user: {
            anonymous_id: ctx.anonymous_id,
            user_id: ctx.user_id,
          },
          session: {
            session_id: ctx.session_id,
            session_started_at: ctx.session_started_at,
            session_renewal_count: ctx.session_renewal_count,
            tab_no: ctx.tab_no,
            sequence_no: ctx.sequence_no,
          },
          context: {
            page: { ...this.currentPage, feature_name: null },
            traffic: {
              first_touch: ctx.first_touch,
              session_touch: ctx.session_touch,
            },
            device: detectDeviceContext(),
          },
        },
        properties: {},
      } as NoaEventEnvelope;

      this.validateAndEnqueue(pvEvent);

      // Now allocate seq=2 for the actual event
      ctx = this.storage.allocateEventContextSync({
        nowMs: occurredAtMs,
        logicalPath: this.currentPage.page_path,
      });
    }

    const pageCtx: NoaPageContext = {
      ...this.currentPage,
      feature_name: params.isPageView ? null : params.featureName,
    };

    const rawEvent = {
      common: {
        event: {
          event_id: generateUuidV4(),
          event_name: params.eventName,
          schema_version: NOA_SCHEMA_VERSION,
          event_version: params.eventVersion,
          occurred_at: formatKstIsoMs(occurredAtMs),
          sent_at: formatKstIsoMs(Math.max(Date.now(), occurredAtMs)),
          environment: this.environment,
          sdk_version: NOA_SDK_VERSION,
        },
        user: {
          anonymous_id: ctx.anonymous_id,
          user_id: ctx.user_id,
        },
        session: {
          session_id: ctx.session_id,
          session_started_at: ctx.session_started_at,
          session_renewal_count: ctx.session_renewal_count,
          tab_no: ctx.tab_no,
          sequence_no: ctx.sequence_no,
        },
        context: {
          page: pageCtx,
          traffic: {
            first_touch: ctx.first_touch,
            session_touch: ctx.session_touch,
          },
          device: detectDeviceContext(),
        },
      },
      properties: params.properties,
    } as NoaEventEnvelope;

    const ok = this.validateAndEnqueue(rawEvent);
    if (ok && this.autoFlush) {
      void this.flush(false);
    }
    return ok;
  }

  flushCoalescersSync(): void {
    this.mapViewCoalescer.flush("early_flush");
    this.opacityCoalescer.flushAll();
  }

  trackPageView(input: PageViewInput): boolean {
    this.ensureInitialized();
    this.flushCoalescersSync();

    const prevPageName = this.hasTrackedPageViewInInstance
      ? this.currentPage.page_name
      : this.storage.getLastPageName();

    this.hasTrackedPageViewInInstance = true;
    this.currentPageViewEventName = input.eventName;
    this.currentPage = {
      page_name: input.pageName,
      page_view_id: generateUuidV4(),
      page_path: sanitizePath(input.pagePath),
      feature_name: null,
      previous_page: prevPageName ?? null,
    };
    this.storage.setLastPageName(input.pageName);

    return this.enqueueEvent({
      eventName: input.eventName,
      eventVersion: 1,
      featureName: null,
      properties: {},
      isPageView: true,
    });
  }

  setMapInitialSnapshot(snapshot: MapViewportSnapshot): void {
    this.ensureInitialized();
    this.mapViewCoalescer.setInitialSnapshot(snapshot);
  }

  beginMapProgrammaticMove(): void {
    this.ensureInitialized();
    this.mapViewCoalescer.beginProgrammaticMove();
  }

  notifyMapUserIdle(snapshot: MapViewportSnapshot): void {
    this.ensureInitialized();
    this.mapViewCoalescer.onUserIdle(snapshot, (nowMs): CapturedViewportContext => {
      const sessionCtx = this.storage.ensureActiveSessionForWindowSync({
        nowMs,
        logicalPath: this.currentPage.page_path,
      });

      if (sessionCtx.sessionRenewed) {
        const newPageViewId = generateUuidV4();
        const activePageName = this.hasTrackedPageViewInInstance
          ? this.currentPage.page_name
          : "map_explorer";
        const activePagePath = this.hasTrackedPageViewInInstance
          ? this.currentPage.page_path
          : "/map";
        const activePageViewEvent = this.hasTrackedPageViewInInstance
          ? this.currentPageViewEventName
          : "map_page_view";

        this.currentPage = {
          ...this.currentPage,
          page_name: activePageName,
          page_view_id: newPageViewId,
          page_path: activePagePath,
          feature_name: null,
        };
        this.currentPageViewEventName = activePageViewEvent;
        this.storage.setLastPageName(activePageName);
        const pvSeq = this.storage.allocateSequenceForCapturedSession(sessionCtx.session_id);
        const pvEvent: NoaEventEnvelope = {
          common: {
            event: {
              event_id: generateUuidV4(),
              event_name: activePageViewEvent,
              schema_version: NOA_SCHEMA_VERSION,
              event_version: 1,
              occurred_at: formatKstIsoMs(nowMs),
              sent_at: formatKstIsoMs(Math.max(Date.now(), nowMs)),
              environment: this.environment,
              sdk_version: NOA_SDK_VERSION,
            },
            user: {
              anonymous_id: sessionCtx.anonymous_id,
              user_id: sessionCtx.user_id,
            },
            session: {
              session_id: sessionCtx.session_id,
              session_started_at: sessionCtx.session_started_at,
              session_renewal_count: sessionCtx.session_renewal_count,
              tab_no: sessionCtx.tab_no,
              sequence_no: pvSeq,
            },
            context: {
              page: { ...this.currentPage, feature_name: null },
              traffic: {
                first_touch: sessionCtx.first_touch,
                session_touch: sessionCtx.session_touch,
              },
              device: detectDeviceContext(),
            },
          },
          properties: {},
        };
        this.validateAndEnqueue(pvEvent);
      }

      return {
        session: sessionCtx,
        page: {
          ...this.currentPage,
          feature_name: "map_viewport",
        },
      };
    });
  }

  trackMapLayerToggle(params: {
    layerType: OverlayLayerType;
    enabled: boolean;
    dataTimestamp?: string | Date | number | null;
  }): boolean {
    this.ensureInitialized();
    this.flushCoalescersSync();
    const kstTimestamp = toKstIsoMsSafe(params.dataTimestamp);
    return this.enqueueEvent({
      eventName: "map_layer_change",
      eventVersion: 2,
      featureName: "layer_control",
      properties: {
        layer_type: params.layerType,
        change_type: "toggle",
        enabled: params.enabled,
        ...(kstTimestamp ? { data_timestamp: kstTimestamp } : {}),
      },
    });
  }

  trackMapBaseTypeChange(rawMapType: string): boolean {
    this.ensureInitialized();
    const normalized = normalizeMapType(rawMapType);
    if (!normalized) return false;
    this.flushCoalescersSync();
    return this.enqueueEvent({
      eventName: "map_layer_change",
      eventVersion: 2,
      featureName: "layer_control",
      properties: {
        layer_type: "base_map",
        change_type: "map_type",
        map_type: normalized,
      },
    });
  }

  initLayerOpacity(layerType: OverlayLayerType, rawOpacity: number): void {
    this.opacityCoalescer.initOpacity(layerType, rawOpacity);
  }

  notifyOpacityChange(
    layerType: OverlayLayerType,
    rawOpacity: number,
    dataTimestamp?: string | null
  ): void {
    this.ensureInitialized();
    this.mapViewCoalescer.flush("early_flush");
    const kst = toKstIsoMsSafe(dataTimestamp);
    this.opacityCoalescer.onChange(layerType, rawOpacity, kst);
  }

  commitOpacityChange(layerType: OverlayLayerType): boolean {
    this.ensureInitialized();
    return this.opacityCoalescer.commit(layerType);
  }

  trackStayDetailView(params: {
    placeId: string;
    selectionSource?: SelectionSource;
  }): boolean {
    this.ensureInitialized();
    this.flushCoalescersSync();
    return this.enqueueEvent({
      eventName: "stay_detail_view",
      eventVersion: 1,
      featureName: "stay_detail",
      properties: {
        place_id: String(params.placeId),
        ...(params.selectionSource ? { selection_source: params.selectionSource } : {}),
      },
    });
  }

  trackStayExternalClick(params: { placeId: string; linkId: string }): boolean {
    this.ensureInitialized();
    this.flushCoalescersSync();
    return this.enqueueEvent({
      eventName: "stay_external_click",
      eventVersion: 1,
      featureName: "stay_detail",
      properties: {
        place_id: String(params.placeId),
        link_id: String(params.linkId),
      },
    });
  }

  trackReviewWriteStart(params: { draftId: string; reviewType?: ReviewType }): boolean {
    this.ensureInitialized();
    this.flushCoalescersSync();
    return this.enqueueEvent({
      eventName: "review_write_start",
      eventVersion: 1,
      featureName: "review_editor",
      properties: {
        draft_id: params.draftId,
        ...(params.reviewType ? { review_type: params.reviewType } : {}),
      },
    });
  }

  trackAuthLoginResult(params: { provider: AuthProvider; result: AuthLoginOutcome }): boolean {
    this.ensureInitialized();
    this.flushCoalescersSync();
    return this.enqueueEvent({
      eventName: "auth_login_result",
      eventVersion: 1,
      featureName: "login",
      properties: {
        provider: params.provider,
        result: params.result,
      },
    });
  }

  trackGuideContentView(params: { contentId: string }): boolean {
    this.ensureInitialized();
    this.flushCoalescersSync();
    return this.enqueueEvent({
      eventName: "guide_content_view",
      eventVersion: 1,
      featureName: "guide_detail",
      properties: {
        content_id: params.contentId,
      },
    });
  }

  setUserId(userId: string | null): void {
    this.ensureInitialized();
    this.storage.setUserId(userId);
  }

  getQueueSnapshot(): NoaEventEnvelope[] {
    return this.storage.readQueue();
  }

  getStateSnapshot() {
    return {
      anonymousId: this.storage.getAnonymousId(),
      firstTouch: this.storage.getFirstTouch(),
      session: this.storage.getCurrentSessionState(),
      tab: this.storage.getCurrentTabIdentity(),
      page: { ...this.currentPage },
    };
  }

  async flush(keepaliveUnload = false): Promise<void> {
    if (!this.apiBaseUrl) return;
    if (this.isFlushing && !keepaliveUnload) return;

    const queue = this.storage.readQueue();
    if (queue.length === 0) return;

    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }

    this.isFlushing = true;
    try {
      const chunks = buildChunks(queue);

      for (const chunk of chunks) {
        const sentAtNow = Date.now();
        const preparedChunk = chunk.map((ev) => {
          const occMs = parseKstIsoMsToEpoch(ev.common.event.occurred_at) ?? sentAtNow;
          return {
            ...ev,
            common: {
              ...ev.common,
              event: {
                ...ev.common.event,
                sent_at: formatKstIsoMs(Math.max(sentAtNow, occMs)),
              },
            },
          };
        });

        try {
          const res = await fetch(`${this.apiBaseUrl}/api/events`, {
            method: "POST",
            keepalive: true,
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ events: preparedChunk }),
          });

          if (res.status === 200) {
            this.retryCount = 0;
            let idsToRemove = new Set<string>();
            try {
              const body = (await res.json()) as IngestResponse;
              if (Array.isArray(body?.results)) {
                for (const item of body.results) {
                  if (
                    item.status === "accepted" ||
                    item.status === "duplicate" ||
                    item.status === "conflict" ||
                    item.status === "rejected"
                  ) {
                    const targetId =
                      item.eventId || preparedChunk[item.index]?.common.event.event_id;
                    if (targetId) idsToRemove.add(targetId);
                  }
                }
              } else {
                idsToRemove = new Set(preparedChunk.map((e) => e.common.event.event_id));
              }
            } catch {
              idsToRemove = new Set(preparedChunk.map((e) => e.common.event.event_id));
            }
            this.storage.removeEventsById(idsToRemove);
          } else if (res.status === 429 || res.status >= 500) {
            const retryAfterMs =
              res.status === 429 ? parseRetryAfterMs(res.headers.get("Retry-After")) : null;
            this.scheduleRetry(retryAfterMs);
            break;
          } else if (res.status >= 400 && res.status < 500) {
            // Non-retryable 4xx (not 429): drop chunk to avoid jamming queue
            const dropIds = new Set(preparedChunk.map((e) => e.common.event.event_id));
            this.storage.removeEventsById(dropIds);
          }
        } catch {
          this.scheduleRetry();
          break;
        }
      }
    } finally {
      this.isFlushing = false;
    }
  }

  private scheduleRetry(minDelayMs?: number | null): void {
    if (this.retryCount >= NOA_MAX_RETRIES) return;
    if (this.retryTimer !== null) return;
    const backoffMs = Math.min(30_000, 1000 * 2 ** this.retryCount);
    const delayMs =
      typeof minDelayMs === "number" && Number.isFinite(minDelayMs) && minDelayMs > 0
        ? Math.max(backoffMs, minDelayMs)
        : backoffMs;
    this.retryCount += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.flush(false);
    }, delayMs);
  }

  destroy(): void {
    this.mapViewCoalescer.reset();
    this.opacityCoalescer.reset();
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (typeof document !== "undefined" && this.visibilityListener) {
      document.removeEventListener("visibilitychange", this.visibilityListener);
      this.visibilityListener = null;
    }
    if (typeof window !== "undefined" && this.pagehideListener) {
      window.removeEventListener("pagehide", this.pagehideListener);
      this.pagehideListener = null;
    }
    this.storage.destroy();
    this.initialized = false;
  }
}
