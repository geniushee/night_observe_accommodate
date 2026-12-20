export const NOA_SCHEMA_VERSION = 1 as const;
export const NOA_SDK_VERSION = "0.1.0" as const;
export const NOA_SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
export const NOA_MAX_QUEUE_SIZE = 200;
export const NOA_MAX_BATCH_SIZE = 50;
export const NOA_MAX_BATCH_BYTES = 64 * 1024;
export const NOA_MAX_RETRIES = 5;

export const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const KST_MS_RE =
  /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]\.[0-9]{3}\+09:00$/;
export const SNAKE_RE = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
export const PATH_RE = /^\/[^?#\s]*$/;
export const REFERRER_RE = /^https?:\/\/[^/?#@\s]+(\/[^\s?#]*)?$/;

export type NoaEnvironment = "development" | "staging" | "production";
export type NoaDeviceType = "desktop" | "tablet" | "mobile" | "unknown";
export type SelectionSource = "map_marker" | "list" | "review" | "direct" | "other";
export type ReviewType = "simple" | "detailed";
export type AuthProvider = "google" | "naver";
export type AuthLoginOutcome = "success" | "failure" | "cancel";
export type OverlayLayerType = "cloud" | "light_pollution";
export type MapTypeNormalized = "normal" | "hybrid" | "osm";

export interface NoaTrafficTouch {
  landing_page: string;
  referrer: string | null;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
}

export interface NoaPageContext {
  page_name: string;
  page_view_id: string;
  page_path: string;
  feature_name: string | null;
  previous_page?: string | null;
}

export interface NoaDeviceContext {
  device_type: NoaDeviceType;
  viewport_width?: number;
  viewport_height?: number;
}

export interface NoaEventCommon {
  event: {
    event_id: string;
    event_name: NoaEventName;
    schema_version: 1;
    event_version: number;
    occurred_at: string;
    sent_at: string;
    environment: NoaEnvironment;
    sdk_version: string;
  };
  user: {
    anonymous_id: string;
    user_id: string | null;
  };
  session: {
    session_id: string;
    session_started_at: string;
    session_renewal_count: number;
    tab_no: number;
    sequence_no: number;
  };
  context: {
    page: NoaPageContext;
    traffic: {
      first_touch: NoaTrafficTouch;
      session_touch: NoaTrafficTouch;
    };
    device?: NoaDeviceContext;
  };
}

export type NoaPageViewEventName =
  | "map_page_view"
  | "stay_page_view"
  | "review_page_view"
  | "auth_page_view"
  | "guide_page_view";

export type NoaEventName =
  | NoaPageViewEventName
  | "map_view_change"
  | "map_layer_change"
  | "stay_detail_view"
  | "stay_external_click"
  | "review_write_start"
  | "auth_login_result"
  | "guide_content_view";

export interface MapViewChangeProperties {
  center_latitude: number;
  center_longitude: number;
  zoom_level: number;
  region_code?: string;
}

export interface MapLayerChangeV1Properties {
  layer_type: OverlayLayerType;
  enabled: boolean;
  data_timestamp?: string;
}

export interface MapLayerChangeToggleV2Properties {
  layer_type: OverlayLayerType;
  change_type: "toggle";
  enabled: boolean;
  data_timestamp?: string;
}

export interface MapLayerChangeOpacityV2Properties {
  layer_type: OverlayLayerType;
  change_type: "opacity";
  opacity: number;
  data_timestamp?: string;
}

export interface MapLayerChangeMapTypeV2Properties {
  layer_type: "base_map";
  change_type: "map_type";
  map_type: MapTypeNormalized;
}

export type MapLayerChangeV2Properties =
  | MapLayerChangeToggleV2Properties
  | MapLayerChangeOpacityV2Properties
  | MapLayerChangeMapTypeV2Properties;

export interface StayDetailViewProperties {
  place_id: string;
  selection_source?: SelectionSource;
}

export interface StayExternalClickProperties {
  place_id: string;
  link_id: string;
}

export interface ReviewWriteStartProperties {
  draft_id: string;
  review_type?: ReviewType;
}

export interface AuthLoginResultProperties {
  provider: AuthProvider;
  result: AuthLoginOutcome;
}

export interface GuideContentViewProperties {
  content_id: string;
}

export type NoaEventEnvelope =
  | {
      common: NoaEventCommon & {
        event: NoaEventCommon["event"] & { event_name: NoaPageViewEventName; event_version: 1 };
        context: NoaEventCommon["context"] & {
          page: NoaPageContext & { feature_name: null };
        };
      };
      properties: Record<string, never>;
    }
  | {
      common: NoaEventCommon & {
        event: NoaEventCommon["event"] & { event_name: "map_view_change"; event_version: 1 };
      };
      properties: MapViewChangeProperties;
    }
  | {
      common: NoaEventCommon & {
        event: NoaEventCommon["event"] & { event_name: "map_layer_change"; event_version: 1 };
      };
      properties: MapLayerChangeV1Properties;
    }
  | {
      common: NoaEventCommon & {
        event: NoaEventCommon["event"] & { event_name: "map_layer_change"; event_version: 2 };
      };
      properties: MapLayerChangeV2Properties;
    }
  | {
      common: NoaEventCommon & {
        event: NoaEventCommon["event"] & { event_name: "stay_detail_view"; event_version: 1 };
      };
      properties: StayDetailViewProperties;
    }
  | {
      common: NoaEventCommon & {
        event: NoaEventCommon["event"] & { event_name: "stay_external_click"; event_version: 1 };
      };
      properties: StayExternalClickProperties;
    }
  | {
      common: NoaEventCommon & {
        event: NoaEventCommon["event"] & { event_name: "review_write_start"; event_version: 1 };
      };
      properties: ReviewWriteStartProperties;
    }
  | {
      common: NoaEventCommon & {
        event: NoaEventCommon["event"] & { event_name: "auth_login_result"; event_version: 1 };
      };
      properties: AuthLoginResultProperties;
    }
  | {
      common: NoaEventCommon & {
        event: NoaEventCommon["event"] & { event_name: "guide_content_view"; event_version: 1 };
      };
      properties: GuideContentViewProperties;
    };

export type IngestResultStatus = "accepted" | "duplicate" | "conflict" | "rejected";

export interface IngestItemResult {
  index: number;
  eventId: string;
  status: IngestResultStatus;
  code?: string;
  message?: string;
}

export interface IngestResponse {
  receivedAt: string;
  summary?: Record<string, number>;
  results: IngestItemResult[];
}
