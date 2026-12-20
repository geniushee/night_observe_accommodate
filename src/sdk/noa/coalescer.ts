import { normalizeOpacity } from "./sanitize";
import type { AllocatedEventContext } from "./storage";
import type { NoaPageContext, OverlayLayerType } from "./types";

export const MAP_VIEW_SETTLE_MS = 1200;
export const MAP_VIEW_MAX_WAIT_MS = 5000;
export const MAP_VIEW_NOOP_DEG_THRESHOLD = 0.0005;
export const OPACITY_SETTLE_MS = 600;

export interface MapViewportSnapshot {
  lat: number;
  lng: number;
  zoom: number;
  region_code?: string;
}

export interface CapturedViewportContext {
  session: Omit<AllocatedEventContext, "sequence_no">;
  page: NoaPageContext;
}

interface PendingMapView {
  lat: number;
  lng: number;
  zoom: number;
  region_code?: string;
  lastIdleAtMs: number;
  context: CapturedViewportContext;
}

export type MapViewFlushReason = "settled" | "max_wait" | "early_flush";

export interface MapViewEmitPayload {
  lat: number;
  lng: number;
  zoom: number;
  region_code?: string;
  lastIdleAtMs: number;
  context: CapturedViewportContext;
  reason: MapViewFlushReason;
}

export class MapViewChangeCoalescer {
  private baseSnapshot: { lat: number; lng: number; zoom: number } | null = null;
  private pending: PendingMapView | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private maxWaitTimer: ReturnType<typeof setTimeout> | null = null;
  private programmaticMove = false;
  private readonly onEmit: (payload: MapViewEmitPayload) => void;

  constructor(onEmit: (payload: MapViewEmitPayload) => void) {
    this.onEmit = onEmit;
  }

  private clearTimers(): void {
    if (this.settleTimer !== null) {
      clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
    if (this.maxWaitTimer !== null) {
      clearTimeout(this.maxWaitTimer);
      this.maxWaitTimer = null;
    }
  }

  private isValidSnapshot(snapshot: MapViewportSnapshot): boolean {
    return (
      typeof snapshot.lat === "number" &&
      Number.isFinite(snapshot.lat) &&
      snapshot.lat >= -90 &&
      snapshot.lat <= 90 &&
      typeof snapshot.lng === "number" &&
      Number.isFinite(snapshot.lng) &&
      snapshot.lng >= -180 &&
      snapshot.lng <= 180 &&
      typeof snapshot.zoom === "number" &&
      Number.isFinite(snapshot.zoom)
    );
  }

  setInitialSnapshot(snapshot: MapViewportSnapshot): void {
    if (!this.isValidSnapshot(snapshot)) return;
    this.programmaticMove = false;
    if (this.pending) return;
    this.baseSnapshot = {
      lat: snapshot.lat,
      lng: snapshot.lng,
      zoom: snapshot.zoom,
    };
  }

  beginProgrammaticMove(): void {
    this.flush("early_flush");
    this.programmaticMove = true;
  }

  cancelProgrammaticMove(): void {
    this.programmaticMove = false;
  }

  onUserIdle(
    snapshot: MapViewportSnapshot,
    captureContext: (nowMs: number) => CapturedViewportContext
  ): void {
    if (!this.isValidSnapshot(snapshot)) return;

    if (this.programmaticMove) {
      this.programmaticMove = false;
      this.baseSnapshot = {
        lat: snapshot.lat,
        lng: snapshot.lng,
        zoom: snapshot.zoom,
      };
      return;
    }

    const nowMs = Date.now();

    if (!this.pending) {
      const ctx = captureContext(nowMs);
      this.pending = {
        lat: snapshot.lat,
        lng: snapshot.lng,
        zoom: snapshot.zoom,
        region_code: snapshot.region_code,
        lastIdleAtMs: nowMs,
        context: ctx,
      };
      this.maxWaitTimer = setTimeout(() => {
        this.flush("max_wait");
      }, MAP_VIEW_MAX_WAIT_MS);
    } else {
      this.pending = {
        ...this.pending,
        lat: snapshot.lat,
        lng: snapshot.lng,
        zoom: snapshot.zoom,
        region_code: snapshot.region_code ?? this.pending.region_code,
        lastIdleAtMs: nowMs,
      };
    }

    if (this.settleTimer !== null) {
      clearTimeout(this.settleTimer);
    }
    this.settleTimer = setTimeout(() => {
      this.flush("settled");
    }, MAP_VIEW_SETTLE_MS);
  }

  hasPending(): boolean {
    return this.pending !== null;
  }

  flush(reason: MapViewFlushReason = "early_flush"): boolean {
    this.clearTimers();
    if (!this.pending) return false;

    const current = this.pending;
    this.pending = null;

    if (this.baseSnapshot) {
      const zoomDelta = Math.abs(current.zoom - this.baseSnapshot.zoom);
      const latDelta = Math.abs(current.lat - this.baseSnapshot.lat);
      const lngDelta = Math.abs(current.lng - this.baseSnapshot.lng);
      if (
        zoomDelta === 0 &&
        latDelta < MAP_VIEW_NOOP_DEG_THRESHOLD &&
        lngDelta < MAP_VIEW_NOOP_DEG_THRESHOLD
      ) {
        return false;
      }
    }

    this.baseSnapshot = {
      lat: current.lat,
      lng: current.lng,
      zoom: current.zoom,
    };

    this.onEmit({
      lat: current.lat,
      lng: current.lng,
      zoom: current.zoom,
      region_code: current.region_code,
      lastIdleAtMs: current.lastIdleAtMs,
      context: current.context,
      reason,
    });

    return true;
  }

  reset(): void {
    this.clearTimers();
    this.pending = null;
    this.baseSnapshot = null;
    this.programmaticMove = false;
  }
}

interface LayerOpacityState {
  lastCommittedOpacity: number | null;
  baseOpacity: number | null;
  pendingOpacity: number | null;
  dataTimestamp?: string;
  changedAtMs: number;
  timer: ReturnType<typeof setTimeout> | null;
}

export interface OpacityEmitPayload {
  layer_type: OverlayLayerType;
  opacity: number;
  data_timestamp?: string;
  occurredAtMs: number;
}

function createEmptyLayerState(): LayerOpacityState {
  return {
    lastCommittedOpacity: null,
    baseOpacity: null,
    pendingOpacity: null,
    dataTimestamp: undefined,
    changedAtMs: 0,
    timer: null,
  };
}

export class OpacityChangeCoalescer {
  private readonly layers: Record<OverlayLayerType, LayerOpacityState> = {
    light_pollution: createEmptyLayerState(),
    cloud: createEmptyLayerState(),
  };
  private readonly onEmit: (payload: OpacityEmitPayload) => void;

  constructor(onEmit: (payload: OpacityEmitPayload) => void) {
    this.onEmit = onEmit;
  }

  initOpacity(layerType: OverlayLayerType, rawOpacity: number): void {
    const norm = normalizeOpacity(rawOpacity);
    if (norm === null) return;
    const state = this.layers[layerType];
    if (state.lastCommittedOpacity === null) {
      state.lastCommittedOpacity = norm;
    }
  }

  onChange(layerType: OverlayLayerType, rawOpacity: number, dataTimestamp?: string): void {
    const norm = normalizeOpacity(rawOpacity);
    if (norm === null) return;

    const state = this.layers[layerType];
    if (state.baseOpacity === null) {
      state.baseOpacity = state.lastCommittedOpacity ?? norm;
    }
    state.pendingOpacity = norm;
    state.dataTimestamp = dataTimestamp;
    state.changedAtMs = Date.now();

    if (state.timer !== null) {
      clearTimeout(state.timer);
    }
    state.timer = setTimeout(() => {
      this.flushLayer(layerType);
    }, OPACITY_SETTLE_MS);
  }

  commit(layerType: OverlayLayerType): boolean {
    return this.flushLayer(layerType);
  }

  flushLayer(layerType: OverlayLayerType): boolean {
    const state = this.layers[layerType];
    if (state.timer !== null) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    if (state.pendingOpacity === null) {
      return false;
    }

    const finalVal = state.pendingOpacity;
    const startVal = state.baseOpacity;
    const ts = state.dataTimestamp;
    const occurredAtMs = state.changedAtMs || Date.now();

    state.pendingOpacity = null;
    state.baseOpacity = null;
    state.dataTimestamp = undefined;

    if (startVal !== null && finalVal === startVal) {
      return false;
    }

    state.lastCommittedOpacity = finalVal;
    this.onEmit({
      layer_type: layerType,
      opacity: finalVal,
      data_timestamp: ts,
      occurredAtMs,
    });
    return true;
  }

  flushAll(): void {
    this.flushLayer("light_pollution");
    this.flushLayer("cloud");
  }

  reset(): void {
    for (const key of ["light_pollution", "cloud"] as const) {
      const state = this.layers[key];
      if (state.timer !== null) {
        clearTimeout(state.timer);
      }
      this.layers[key] = createEmptyLayerState();
    }
  }
}
