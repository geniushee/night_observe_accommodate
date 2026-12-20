import { buildTrafficTouch, sanitizePath } from "./sanitize";
import { formatKstIsoMs, generateUuidV4 } from "./time";
import {
  NOA_MAX_QUEUE_SIZE,
  NOA_SESSION_IDLE_TIMEOUT_MS,
  UUID_V4_RE,
  type NoaEventEnvelope,
  type NoaTrafficTouch,
} from "./types";

const LS_ANONYMOUS_ID = "noa_v1_anonymous_id";
const LS_FIRST_TOUCH = "noa_v1_first_touch";
const LS_SESSION = "noa_v1_session";
const LS_QUEUE = "noa_v1_queue";
const LS_ACTIVE_TABS = "noa_v1_active_tabs";

const SS_TAB_INSTANCE_ID = "noa_v1_tab_instance_id";
const SS_BOUND_SESSION_ID = "noa_v1_bound_session_id";
const SS_TAB_NO = "noa_v1_tab_no";
const SS_SEQUENCE_NO = "noa_v1_sequence_no";
const SS_LAST_PAGE_NAME = "noa_v1_last_page_name";

const LOCK_NAME = "noa_v1_session_lock";
const CHANNEL_NAME = "noa_v1_sync";

export interface SharedSessionState {
  session_id: string;
  session_started_at: string;
  session_renewal_count: number;
  last_activity_at_ms: number;
  next_tab_no: number;
  session_touch: NoaTrafficTouch;
  user_id: string | null;
  _cas: number;
}

interface ActiveTabEntry {
  runtime_id: string;
  alive: boolean;
  updated_at: number;
}

type SyncMessage =
  | { type: "PING_TAB"; tab_instance_id: string; runtime_id: string }
  | { type: "PONG_TAB"; tab_instance_id: string; runtime_id: string }
  | { type: "USER_ID_SYNC"; user_id: string | null; sender_runtime_id: string }
  | { type: "SESSION_UPDATED"; session_id: string; sender_runtime_id: string };

export interface AllocatedEventContext {
  anonymous_id: string;
  user_id: string | null;
  session_id: string;
  session_started_at: string;
  session_renewal_count: number;
  tab_no: number;
  sequence_no: number;
  first_touch: NoaTrafficTouch;
  session_touch: NoaTrafficTouch;
  sessionRenewed: boolean;
}

function safeGetItem(storage: Storage | undefined, key: string): string | null {
  try {
    return storage ? storage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSetItem(storage: Storage | undefined, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // ignore storage quota/security errors
  }
}

function safeJsonParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export class NoaStorageManager {
  private runtimeId: string = generateUuidV4();
  private channel: BroadcastChannel | null = null;
  private storageListener: ((e: StorageEvent) => void) | null = null;
  private unloadListener: (() => void) | null = null;
  private inMemoryQueue: NoaEventEnvelope[] = [];
  private inMemorySession: SharedSessionState | null = null;
  private inMemoryAnonId: string | null = null;
  private inMemoryFirstTouch: NoaTrafficTouch | null = null;
  private inMemoryTabId: string | null = null;
  private inMemoryBoundSessionId: string | null = null;
  private inMemoryTabNo = 1;
  private inMemorySeqNo = 0;
  private seqBySession = new Map<string, number>();
  private onExternalUserSync?: (userId: string | null) => void;

  constructor(options?: { onExternalUserSync?: (userId: string | null) => void }) {
    this.onExternalUserSync = options?.onExternalUserSync;
  }

  private getLocalStorage(): Storage | undefined {
    try {
      return typeof window !== "undefined" ? window.localStorage : undefined;
    } catch {
      return undefined;
    }
  }

  private getSessionStorage(): Storage | undefined {
    try {
      return typeof window !== "undefined" ? window.sessionStorage : undefined;
    } catch {
      return undefined;
    }
  }

  initTabSession(options: {
    nowMs?: number;
    initialPath: string;
    initialSearch: string;
    initialReferrer: string | null;
    currentOrigin: string | null;
  }): void {
    const nowMs = options.nowMs ?? Date.now();
    const ls = this.getLocalStorage();
    const ss = this.getSessionStorage();

    // 1. anonymous_id (created once and fixed)
    let anonId = safeGetItem(ls, LS_ANONYMOUS_ID) || this.inMemoryAnonId;
    if (!anonId || !UUID_V4_RE.test(anonId)) {
      anonId = generateUuidV4();
      safeSetItem(ls, LS_ANONYMOUS_ID, anonId);
    }
    this.inMemoryAnonId = anonId;

    // 2. first_touch (fixed per anonymous_id)
    const inboundTouch = buildTrafficTouch({
      landingPage: options.initialPath,
      referrer: options.initialReferrer,
      currentOrigin: options.currentOrigin,
      search: options.initialSearch,
    });

    let firstTouch = safeJsonParse<NoaTrafficTouch>(safeGetItem(ls, LS_FIRST_TOUCH)) ?? this.inMemoryFirstTouch;
    if (!firstTouch || !firstTouch.landing_page) {
      firstTouch = inboundTouch;
      safeSetItem(ls, LS_FIRST_TOUCH, JSON.stringify(firstTouch));
    }
    this.inMemoryFirstTouch = firstTouch;

    // 3. shared session in localStorage
    let session = this.readSharedSession();
    if (!session || nowMs - session.last_activity_at_ms >= NOA_SESSION_IDLE_TIMEOUT_MS) {
      const renewalCount = session ? session.session_renewal_count + 1 : 0;
      const existingUserId = session ? session.user_id : null;
      session = {
        session_id: generateUuidV4(),
        session_started_at: formatKstIsoMs(nowMs),
        session_renewal_count: renewalCount,
        last_activity_at_ms: nowMs,
        next_tab_no: 2,
        session_touch: inboundTouch,
        user_id: existingUserId,
        _cas: (session?._cas ?? 0) + 1,
      };
      this.writeSharedSession(session);

      // This tab takes tab_no = 1 for the new session
      const newTabId = generateUuidV4();
      this.setTabIdentity(newTabId, session.session_id, 1, 0);
      this.setLastPageName(null);
    } else {
      // Active shared session exists: bind tab (detect reload vs cloned tab)
      const existingTabId = safeGetItem(ss, SS_TAB_INSTANCE_ID) || this.inMemoryTabId;
      const boundSessionId = safeGetItem(ss, SS_BOUND_SESSION_ID) || this.inMemoryBoundSessionId;
      const storedTabNo = Number(safeGetItem(ss, SS_TAB_NO) || this.inMemoryTabNo);
      const storedSeqNo = Number(safeGetItem(ss, SS_SEQUENCE_NO) || this.inMemorySeqNo);

      const activeTabs = this.readActiveTabs();
      const activeEntry = existingTabId ? activeTabs[existingTabId] : undefined;
      const isClonedTab = Boolean(
        existingTabId &&
          activeEntry &&
          activeEntry.alive === true &&
          activeEntry.runtime_id !== this.runtimeId
      );

      if (
        !isClonedTab &&
        existingTabId &&
        UUID_V4_RE.test(existingTabId) &&
        boundSessionId === session.session_id &&
        Number.isInteger(storedTabNo) &&
        storedTabNo >= 1
      ) {
        // Reload of the same tab in the same session: keep tab_no & sequence_no
        const safeSeq = Number.isInteger(storedSeqNo) && storedSeqNo >= 0 ? storedSeqNo : 0;
        this.setTabIdentity(existingTabId, session.session_id, storedTabNo, safeSeq);
      } else {
        // Fresh tab or cloned tab or bound to an older session: allocate new tab_no
        const allocatedTabNo = Math.max(1, session.next_tab_no);
        const updatedSession: SharedSessionState = {
          ...session,
          next_tab_no: allocatedTabNo + 1,
          _cas: session._cas + 1,
        };
        this.writeSharedSession(updatedSession);
        const newTabId = generateUuidV4();
        this.setTabIdentity(newTabId, updatedSession.session_id, allocatedTabNo, 0);
      }
    }

    this.registerActiveTab(true, nowMs);
    this.setupCrossTabListeners();

    // Ping over BroadcastChannel in case another live tab holds the same tab_instance_id
    if (this.inMemoryTabId) {
      this.postChannelMessage({
        type: "PING_TAB",
        tab_instance_id: this.inMemoryTabId,
        runtime_id: this.runtimeId,
      });
    }

    // Serialize multi-tab registration under Web Locks API when available
    void this.withSessionLock(() => {
      this.registerActiveTab(true, nowMs);
    });
  }

  private setTabIdentity(
    tabId: string,
    boundSessionId: string,
    tabNo: number,
    seqNo: number
  ): void {
    const ss = this.getSessionStorage();
    this.inMemoryTabId = tabId;
    this.inMemoryBoundSessionId = boundSessionId;
    this.inMemoryTabNo = tabNo;
    this.inMemorySeqNo = seqNo;
    this.seqBySession.set(boundSessionId, Math.max(this.seqBySession.get(boundSessionId) ?? 0, seqNo));

    safeSetItem(ss, SS_TAB_INSTANCE_ID, tabId);
    safeSetItem(ss, SS_BOUND_SESSION_ID, boundSessionId);
    safeSetItem(ss, SS_TAB_NO, String(tabNo));
    safeSetItem(ss, SS_SEQUENCE_NO, String(seqNo));
  }

  private readSharedSession(): SharedSessionState | null {
    const ls = this.getLocalStorage();
    const parsed = safeJsonParse<SharedSessionState>(safeGetItem(ls, LS_SESSION));
    if (parsed && UUID_V4_RE.test(parsed.session_id)) {
      this.inMemorySession = parsed;
      return parsed;
    }
    return this.inMemorySession;
  }

  private writeSharedSession(session: SharedSessionState): void {
    this.inMemorySession = session;
    safeSetItem(this.getLocalStorage(), LS_SESSION, JSON.stringify(session));
  }

  private readActiveTabs(): Record<string, ActiveTabEntry> {
    const parsed = safeJsonParse<Record<string, ActiveTabEntry>>(
      safeGetItem(this.getLocalStorage(), LS_ACTIVE_TABS)
    );
    return parsed && typeof parsed === "object" ? parsed : {};
  }

  private registerActiveTab(alive: boolean, nowMs = Date.now()): void {
    const tabId = this.inMemoryTabId;
    if (!tabId) return;
    const tabs = this.readActiveTabs();
    tabs[tabId] = {
      runtime_id: this.runtimeId,
      alive,
      updated_at: nowMs,
    };
    // Prune stale inactive entries older than 24h
    const cutoff = nowMs - 24 * 60 * 60 * 1000;
    for (const [k, entry] of Object.entries(tabs)) {
      if (!entry.alive && entry.updated_at < cutoff) {
        delete tabs[k];
      }
    }
    safeSetItem(this.getLocalStorage(), LS_ACTIVE_TABS, JSON.stringify(tabs));
  }

  private postChannelMessage(msg: SyncMessage): void {
    try {
      this.channel?.postMessage(msg);
    } catch {
      // ignore closed channel
    }
  }

  private setupCrossTabListeners(): void {
    if (typeof BroadcastChannel !== "undefined" && !this.channel) {
      try {
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        this.channel.onmessage = (ev: MessageEvent<SyncMessage>) => {
          const data = ev.data;
          if (!data || typeof data !== "object") return;

          if (data.type === "PING_TAB" && data.runtime_id !== this.runtimeId) {
            if (data.tab_instance_id === this.inMemoryTabId) {
              this.postChannelMessage({
                type: "PONG_TAB",
                tab_instance_id: data.tab_instance_id,
                runtime_id: this.runtimeId,
              });
            }
          } else if (data.type === "PONG_TAB" && data.runtime_id !== this.runtimeId) {
            // Cloned tab confirmed live original tab holds the same tab_instance_id
            if (data.tab_instance_id === this.inMemoryTabId) {
              void this.withSessionLock(() => {
                this.reallocateClonedTabSync();
              });
            }
          } else if (data.type === "USER_ID_SYNC" && data.sender_runtime_id !== this.runtimeId) {
            const session = this.readSharedSession();
            if (session && session.user_id !== data.user_id) {
              this.writeSharedSession({ ...session, user_id: data.user_id, _cas: session._cas + 1 });
            }
            this.onExternalUserSync?.(data.user_id);
          }
        };
      } catch {
        this.channel = null;
      }
    }

    if (typeof window !== "undefined" && !this.storageListener) {
      this.storageListener = (ev: StorageEvent) => {
        if (ev.key === LS_SESSION && ev.newValue) {
          const updated = safeJsonParse<SharedSessionState>(ev.newValue);
          if (updated) {
            this.inMemorySession = updated;
            this.onExternalUserSync?.(updated.user_id);
          }
        }
      };
      window.addEventListener("storage", this.storageListener);
    }

    if (typeof window !== "undefined" && !this.unloadListener) {
      this.unloadListener = () => {
        this.markTabUnloading();
      };
      window.addEventListener("pagehide", this.unloadListener);
      window.addEventListener("beforeunload", this.unloadListener);
    }
  }

  private reallocateClonedTabSync(): void {
    const session = this.readSharedSession();
    if (!session) return;
    const allocatedTabNo = Math.max(1, session.next_tab_no);
    const updatedSession: SharedSessionState = {
      ...session,
      next_tab_no: allocatedTabNo + 1,
      _cas: session._cas + 1,
    };
    this.writeSharedSession(updatedSession);
    const newTabId = generateUuidV4();
    this.setTabIdentity(newTabId, updatedSession.session_id, allocatedTabNo, 0);
    this.setLastPageName(null);
    this.registerActiveTab(true);
  }

  getLastPageName(): string | null {
    const raw = safeGetItem(this.getSessionStorage(), SS_LAST_PAGE_NAME);
    return raw && raw.trim().length > 0 ? raw : null;
  }

  setLastPageName(pageName: string | null): void {
    const ss = this.getSessionStorage();
    if (!ss) return;
    try {
      if (pageName) {
        ss.setItem(SS_LAST_PAGE_NAME, pageName);
      } else {
        ss.removeItem(SS_LAST_PAGE_NAME);
      }
    } catch {
      // ignore
    }
  }

  markTabUnloading(): void {
    this.registerActiveTab(false);
  }

  destroy(): void {
    this.markTabUnloading();
    if (this.channel) {
      try {
        this.channel.close();
      } catch {
        // ignore
      }
      this.channel = null;
    }
    if (typeof window !== "undefined" && this.storageListener) {
      window.removeEventListener("storage", this.storageListener);
      this.storageListener = null;
    }
    if (typeof window !== "undefined" && this.unloadListener) {
      window.removeEventListener("pagehide", this.unloadListener);
      window.removeEventListener("beforeunload", this.unloadListener);
      this.unloadListener = null;
    }
  }

  /**
   * Executes cross-tab session coordination using `navigator.locks` when available,
   * falling back to optimistic CAS retry when `navigator.locks` is unsupported.
   */
  async withSessionLock<T>(fn: () => T | Promise<T>): Promise<T> {
    const nav = typeof navigator !== "undefined" ? navigator : undefined;
    if (nav && "locks" in nav && typeof nav.locks?.request === "function") {
      return nav.locks.request(LOCK_NAME, async () => fn());
    }
    return fn();
  }

  getAnonymousId(): string {
    const ls = this.getLocalStorage();
    let id = safeGetItem(ls, LS_ANONYMOUS_ID) || this.inMemoryAnonId;
    if (!id || !UUID_V4_RE.test(id)) {
      id = generateUuidV4();
      safeSetItem(ls, LS_ANONYMOUS_ID, id);
    }
    this.inMemoryAnonId = id;
    return id;
  }

  getFirstTouch(): NoaTrafficTouch {
    const ls = this.getLocalStorage();
    const stored = safeJsonParse<NoaTrafficTouch>(safeGetItem(ls, LS_FIRST_TOUCH));
    if (stored && stored.landing_page) {
      this.inMemoryFirstTouch = stored;
      return stored;
    }
    return (
      this.inMemoryFirstTouch ?? {
        landing_page: "/",
        referrer: null,
      }
    );
  }

  getCurrentUserId(): string | null {
    return this.readSharedSession()?.user_id ?? null;
  }

  setUserId(userId: string | null): void {
    const normalized =
      typeof userId === "string" && UUID_V4_RE.test(userId.toLowerCase())
        ? userId.toLowerCase()
        : null;
    const session = this.readSharedSession();
    if (session) {
      this.writeSharedSession({
        ...session,
        user_id: normalized,
        _cas: session._cas + 1,
      });
    }
    this.postChannelMessage({
      type: "USER_ID_SYNC",
      user_id: normalized,
      sender_runtime_id: this.runtimeId,
    });
    void this.withSessionLock(() => {
      const latest = this.readSharedSession();
      if (latest && latest.user_id !== normalized) {
        this.writeSharedSession({
          ...latest,
          user_id: normalized,
          _cas: latest._cas + 1,
        });
      }
    });
  }

  getCurrentSessionState(): SharedSessionState | null {
    return this.readSharedSession();
  }

  getCurrentTabIdentity(): { tabId: string | null; boundSessionId: string | null; tabNo: number; seqNo: number } {
    return {
      tabId: this.inMemoryTabId,
      boundSessionId: this.inMemoryBoundSessionId,
      tabNo: this.inMemoryTabNo,
      seqNo: this.inMemorySeqNo,
    };
  }

  /**
   * Synchronously allocates session/tab/sequence context for a new user event.
   * Performs 30-min idle renewal with optimistic CAS if `nowMs - last_activity_at_ms >= 30min`.
   */
  allocateEventContextSync(options: {
    nowMs: number;
    logicalPath: string;
    inboundTraffic?: NoaTrafficTouch;
    updateActivity?: boolean;
  }): AllocatedEventContext {
    const nowMs = options.nowMs;
    const anonId = this.getAnonymousId();
    const firstTouch = this.getFirstTouch();
    const updateActivity = options.updateActivity !== false;

    for (let attempt = 0; attempt < 4; attempt += 1) {
      let session = this.readSharedSession();
      let sessionRenewed = false;

      if (!session) {
        session = {
          session_id: generateUuidV4(),
          session_started_at: formatKstIsoMs(nowMs),
          session_renewal_count: 0,
          last_activity_at_ms: nowMs,
          next_tab_no: 2,
          session_touch: options.inboundTraffic ?? {
            landing_page: sanitizePath(options.logicalPath),
            referrer: null,
          },
          user_id: null,
          _cas: 1,
        };
        this.writeSharedSession(session);
        const tabId = this.inMemoryTabId || generateUuidV4();
        this.setTabIdentity(tabId, session.session_id, 1, 1);
        return {
          anonymous_id: anonId,
          user_id: session.user_id,
          session_id: session.session_id,
          session_started_at: session.session_started_at,
          session_renewal_count: session.session_renewal_count,
          tab_no: 1,
          sequence_no: 1,
          first_touch: firstTouch,
          session_touch: session.session_touch,
          sessionRenewed: false,
        };
      }

      const expectedCas = session._cas;
      const isExpired = nowMs - session.last_activity_at_ms >= NOA_SESSION_IDLE_TIMEOUT_MS;

      if (isExpired) {
        sessionRenewed = true;
        const newSessionTouch: NoaTrafficTouch = options.inboundTraffic ?? {
          landing_page: sanitizePath(options.logicalPath),
          referrer: null,
        };
        const renewedSession: SharedSessionState = {
          session_id: generateUuidV4(),
          session_started_at: formatKstIsoMs(nowMs),
          session_renewal_count: session.session_renewal_count + 1,
          last_activity_at_ms: nowMs,
          next_tab_no: 2,
          session_touch: newSessionTouch,
          user_id: session.user_id,
          _cas: expectedCas + 1,
        };

        // Check CAS before commit
        const latest = this.readSharedSession();
        if (latest && latest._cas !== expectedCas) {
          continue;
        }
        this.writeSharedSession(renewedSession);
        this.postChannelMessage({
          type: "SESSION_UPDATED",
          session_id: renewedSession.session_id,
          sender_runtime_id: this.runtimeId,
        });

        const tabId = this.inMemoryTabId || generateUuidV4();
        this.setTabIdentity(tabId, renewedSession.session_id, 1, 1);

        return {
          anonymous_id: anonId,
          user_id: renewedSession.user_id,
          session_id: renewedSession.session_id,
          session_started_at: renewedSession.session_started_at,
          session_renewal_count: renewedSession.session_renewal_count,
          tab_no: 1,
          sequence_no: 1,
          first_touch: firstTouch,
          session_touch: renewedSession.session_touch,
          sessionRenewed,
        };
      }

      // Active session: check if this tab is bound to the current session
      let tabNo = this.inMemoryTabNo;
      let seqNo = this.inMemorySeqNo;
      let nextTabNo = session.next_tab_no;

      if (this.inMemoryBoundSessionId !== session.session_id) {
        tabNo = Math.max(1, session.next_tab_no);
        nextTabNo = tabNo + 1;
        seqNo = 0;
      }

      const nextSeq = seqNo + 1;
      const nextActivityMs = updateActivity
        ? Math.max(session.last_activity_at_ms, nowMs)
        : session.last_activity_at_ms;

      const updatedSession: SharedSessionState = {
        ...session,
        last_activity_at_ms: nextActivityMs,
        next_tab_no: nextTabNo,
        _cas: expectedCas + 1,
      };

      const latest = this.readSharedSession();
      if (latest && latest._cas !== expectedCas) {
        continue;
      }
      this.writeSharedSession(updatedSession);

      const tabId = this.inMemoryTabId || generateUuidV4();
      this.setTabIdentity(tabId, updatedSession.session_id, tabNo, nextSeq);

      return {
        anonymous_id: anonId,
        user_id: updatedSession.user_id,
        session_id: updatedSession.session_id,
        session_started_at: updatedSession.session_started_at,
        session_renewal_count: updatedSession.session_renewal_count,
        tab_no: tabNo,
        sequence_no: nextSeq,
        first_touch: firstTouch,
        session_touch: updatedSession.session_touch,
        sessionRenewed: false,
      };
    }

    // Fallback if CAS contended excessively
    const fallbackSession = this.readSharedSession()!;
    const seq = (this.seqBySession.get(fallbackSession.session_id) ?? this.inMemorySeqNo) + 1;
    this.setTabIdentity(
      this.inMemoryTabId || generateUuidV4(),
      fallbackSession.session_id,
      this.inMemoryTabNo,
      seq
    );
    return {
      anonymous_id: anonId,
      user_id: fallbackSession.user_id,
      session_id: fallbackSession.session_id,
      session_started_at: fallbackSession.session_started_at,
      session_renewal_count: fallbackSession.session_renewal_count,
      tab_no: this.inMemoryTabNo,
      sequence_no: seq,
      first_touch: firstTouch,
      session_touch: fallbackSession.session_touch,
      sessionRenewed: false,
    };
  }

  /**
   * Ensures an active session context for opening a coalesced window (`map_view_change`)
   * without consuming a `sequence_no` prematurely. If 30-min idle expired, renews session
   * and returns `sessionRenewed: true` with `sequence_no: 0` so caller can emit `*_page_view` (seq=1).
   */
  ensureActiveSessionForWindowSync(options: {
    nowMs: number;
    logicalPath: string;
  }): Omit<AllocatedEventContext, "sequence_no"> {
    const nowMs = options.nowMs;
    const anonId = this.getAnonymousId();
    const firstTouch = this.getFirstTouch();
    const session = this.readSharedSession();

    if (!session || nowMs - session.last_activity_at_ms >= NOA_SESSION_IDLE_TIMEOUT_MS) {
      const renewalCount = session ? session.session_renewal_count + 1 : 0;
      const newTouch: NoaTrafficTouch = {
        landing_page: sanitizePath(options.logicalPath),
        referrer: null,
      };
      const renewed: SharedSessionState = {
        session_id: generateUuidV4(),
        session_started_at: formatKstIsoMs(nowMs),
        session_renewal_count: renewalCount,
        last_activity_at_ms: nowMs,
        next_tab_no: 2,
        session_touch: newTouch,
        user_id: session?.user_id ?? null,
        _cas: (session?._cas ?? 0) + 1,
      };
      this.writeSharedSession(renewed);
      const tabId = this.inMemoryTabId || generateUuidV4();
      this.setTabIdentity(tabId, renewed.session_id, 1, 0);
      return {
        anonymous_id: anonId,
        user_id: renewed.user_id,
        session_id: renewed.session_id,
        session_started_at: renewed.session_started_at,
        session_renewal_count: renewed.session_renewal_count,
        tab_no: 1,
        first_touch: firstTouch,
        session_touch: renewed.session_touch,
        sessionRenewed: Boolean(session),
      };
    }

    let tabNo = this.inMemoryTabNo;
    let seqNo = this.inMemorySeqNo;
    let nextTabNo = session.next_tab_no;

    if (this.inMemoryBoundSessionId !== session.session_id) {
      tabNo = Math.max(1, session.next_tab_no);
      nextTabNo = tabNo + 1;
      seqNo = 0;
    }

    const updated: SharedSessionState = {
      ...session,
      last_activity_at_ms: Math.max(session.last_activity_at_ms, nowMs),
      next_tab_no: nextTabNo,
      _cas: session._cas + 1,
    };
    this.writeSharedSession(updated);
    const tabId = this.inMemoryTabId || generateUuidV4();
    this.setTabIdentity(tabId, updated.session_id, tabNo, seqNo);

    return {
      anonymous_id: anonId,
      user_id: updated.user_id,
      session_id: updated.session_id,
      session_started_at: updated.session_started_at,
      session_renewal_count: updated.session_renewal_count,
      tab_no: tabNo,
      first_touch: firstTouch,
      session_touch: updated.session_touch,
      sessionRenewed: false,
    };
  }

  /**
   * Allocates next monotonic sequence_no for a previously captured session context
   * (used for Rule B when a pending `map_view_change` window flushes after 30+ min sleep).
   */
  allocateSequenceForCapturedSession(capturedSessionId: string): number {
    const prev = this.seqBySession.get(capturedSessionId) ?? 0;
    const next = prev + 1;
    this.seqBySession.set(capturedSessionId, next);

    if (this.inMemoryBoundSessionId === capturedSessionId) {
      this.inMemorySeqNo = next;
      safeSetItem(this.getSessionStorage(), SS_SEQUENCE_NO, String(next));
    }
    return next;
  }

  readQueue(): NoaEventEnvelope[] {
    const ls = this.getLocalStorage();
    const parsed = safeJsonParse<NoaEventEnvelope[]>(safeGetItem(ls, LS_QUEUE));
    if (Array.isArray(parsed)) {
      this.inMemoryQueue = parsed;
      return [...parsed];
    }
    return [...this.inMemoryQueue];
  }

  writeQueue(queue: NoaEventEnvelope[]): void {
    const capped =
      queue.length > NOA_MAX_QUEUE_SIZE
        ? queue.slice(queue.length - NOA_MAX_QUEUE_SIZE)
        : [...queue];
    this.inMemoryQueue = capped;
    safeSetItem(this.getLocalStorage(), LS_QUEUE, JSON.stringify(capped));
  }

  enqueueEvent(event: NoaEventEnvelope): void {
    const queue = this.readQueue();
    queue.push(event);
    this.writeQueue(queue);
  }

  removeEventsById(eventIds: Set<string>): void {
    if (eventIds.size === 0) return;
    const queue = this.readQueue();
    const remaining = queue.filter((ev) => !eventIds.has(ev.common.event.event_id));
    this.writeQueue(remaining);
  }
}
