import { isValidKstIsoMs, parseKstIsoMsToEpoch } from "./time";
import {
  NOA_SCHEMA_VERSION,
  PATH_RE,
  REFERRER_RE,
  SNAKE_RE,
  UUID_V4_RE,
  type NoaEventEnvelope,
  type NoaEventName,
} from "./types";

const PAGE_VIEW_NAMES = new Set<string>([
  "map_page_view",
  "stay_page_view",
  "review_page_view",
  "auth_page_view",
  "guide_page_view",
]);

const UTM_ALLOWED = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && /\S/.test(value);
}

function pickKnownKeys(
  obj: Record<string, unknown>,
  allowed: readonly string[]
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined) {
      out[key] = obj[key];
    }
  }
  return out;
}

function getAllowedPropertyKeys(eventName: string, eventVersion: number): readonly string[] {
  if (PAGE_VIEW_NAMES.has(eventName)) return [];
  switch (eventName) {
    case "map_view_change":
      return ["center_latitude", "center_longitude", "zoom_level", "region_code"];
    case "map_layer_change":
      return eventVersion === 2
        ? ["layer_type", "change_type", "enabled", "opacity", "map_type", "data_timestamp"]
        : ["layer_type", "enabled", "data_timestamp"];
    case "stay_detail_view":
      return ["place_id", "selection_source"];
    case "stay_external_click":
      return ["place_id", "link_id"];
    case "review_write_start":
      return ["draft_id", "review_type"];
    case "auth_login_result":
      return ["provider", "result"];
    case "guide_content_view":
      return ["content_id"];
    default:
      return [];
  }
}

/**
 * Strips unknown top-level, common, and per-event properties keys before schema validation
 * (mirrors server `keep_known()` contract).
 */
export function keepKnown(rawEvent: unknown): Record<string, unknown> | null {
  if (!isRecord(rawEvent)) return null;
  if (!isRecord(rawEvent.common) || !isRecord(rawEvent.properties)) return null;

  const rawCommon = rawEvent.common;
  if (!isRecord(rawCommon.event) || !isRecord(rawCommon.user) || !isRecord(rawCommon.session) || !isRecord(rawCommon.context)) {
    return null;
  }

  const eventObj = pickKnownKeys(rawCommon.event, [
    "event_id",
    "event_name",
    "schema_version",
    "event_version",
    "occurred_at",
    "sent_at",
    "environment",
    "sdk_version",
  ]);
  const userObj = pickKnownKeys(rawCommon.user, ["anonymous_id", "user_id"]);
  const sessionObj = pickKnownKeys(rawCommon.session, [
    "session_id",
    "session_started_at",
    "session_renewal_count",
    "tab_no",
    "sequence_no",
  ]);

  const rawCtx = rawCommon.context;
  if (!isRecord(rawCtx.page) || !isRecord(rawCtx.traffic)) return null;
  const pageObj = pickKnownKeys(rawCtx.page, [
    "page_name",
    "page_view_id",
    "page_path",
    "feature_name",
    "previous_page",
  ]);

  const rawTraffic = rawCtx.traffic;
  if (!isRecord(rawTraffic.first_touch) || !isRecord(rawTraffic.session_touch)) return null;
  const touchKeys = ["landing_page", "referrer", ...UTM_ALLOWED];
  const trafficObj = {
    first_touch: pickKnownKeys(rawTraffic.first_touch, touchKeys),
    session_touch: pickKnownKeys(rawTraffic.session_touch, touchKeys),
  };

  const contextObj: Record<string, unknown> = {
    page: pageObj,
    traffic: trafficObj,
  };
  if (isRecord(rawCtx.device)) {
    contextObj.device = pickKnownKeys(rawCtx.device, [
      "device_type",
      "viewport_width",
      "viewport_height",
    ]);
  }

  const eventName = typeof eventObj.event_name === "string" ? eventObj.event_name : "";
  const eventVersion = typeof eventObj.event_version === "number" ? eventObj.event_version : 1;
  const allowedProps = getAllowedPropertyKeys(eventName, eventVersion);
  const propertiesObj = pickKnownKeys(rawEvent.properties, allowedProps);

  return {
    common: {
      event: eventObj,
      user: userObj,
      session: sessionObj,
      context: contextObj,
    },
    properties: propertiesObj,
  };
}

function validateTrafficTouch(
  touch: Record<string, unknown>,
  label: string,
  errors: string[]
) {
  if (typeof touch.landing_page !== "string" || !PATH_RE.test(touch.landing_page)) {
    errors.push(`${label}.landing_page invalid`);
  }
  if (
    touch.referrer !== null &&
    (typeof touch.referrer !== "string" || !REFERRER_RE.test(touch.referrer))
  ) {
    errors.push(`${label}.referrer invalid`);
  }
  for (const key of UTM_ALLOWED) {
    if (Object.prototype.hasOwnProperty.call(touch, key)) {
      if (!isNonEmptyString(touch[key])) {
        errors.push(`${label}.${key} must be non-empty string when present`);
      }
    }
  }
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  sanitized?: NoaEventEnvelope;
}

export function validateNoaEvent(rawEvent: unknown): ValidationResult {
  const errors: string[] = [];

  if (isRecord(rawEvent) && isRecord(rawEvent.common) && isRecord(rawEvent.common.event)) {
    if (Object.prototype.hasOwnProperty.call(rawEvent.common.event, "received_at")) {
      errors.push("common.event.received_at is forbidden in client events");
    }
  }

  const cleaned = keepKnown(rawEvent);
  if (!cleaned) {
    return { valid: false, errors: [...errors, "invalid envelope structure"] };
  }

  const common = cleaned.common as Record<string, Record<string, unknown>>;
  const ev = common.event;
  const usr = common.user;
  const sess = common.session;
  const ctx = common.context as Record<string, unknown>;
  const page = ctx.page as Record<string, unknown>;
  const traffic = ctx.traffic as Record<string, Record<string, unknown>>;
  const props = cleaned.properties as Record<string, unknown>;

  if (typeof ev.event_id !== "string" || !UUID_V4_RE.test(ev.event_id)) {
    errors.push("common.event.event_id must be lowercase UUID v4");
  }
  if (typeof ev.event_name !== "string" || !SNAKE_RE.test(ev.event_name)) {
    errors.push("common.event.event_name must be snake_case");
  }
  if (ev.schema_version !== NOA_SCHEMA_VERSION) {
    errors.push("common.event.schema_version must be 1");
  }
  if (!Number.isInteger(ev.event_version) || (ev.event_version as number) < 1) {
    errors.push("common.event.event_version must be positive integer");
  }
  if (!isValidKstIsoMs(ev.occurred_at)) {
    errors.push("common.event.occurred_at must be valid KST ms 29-char string");
  }
  if (!isValidKstIsoMs(ev.sent_at)) {
    errors.push("common.event.sent_at must be valid KST ms 29-char string");
  }
  if (typeof ev.occurred_at === "string" && typeof ev.sent_at === "string") {
    const occMs = parseKstIsoMsToEpoch(ev.occurred_at);
    const sentMs = parseKstIsoMsToEpoch(ev.sent_at);
    if (occMs !== null && sentMs !== null && occMs > sentMs) {
      errors.push("common.event.occurred_at must be <= sent_at");
    }
  }
  if (
    ev.environment !== "development" &&
    ev.environment !== "staging" &&
    ev.environment !== "production"
  ) {
    errors.push("common.event.environment invalid");
  }
  if (!isNonEmptyString(ev.sdk_version)) {
    errors.push("common.event.sdk_version must be non-empty");
  }

  if (typeof usr.anonymous_id !== "string" || !UUID_V4_RE.test(usr.anonymous_id)) {
    errors.push("common.user.anonymous_id must be lowercase UUID v4");
  }
  if (
    usr.user_id !== null &&
    (typeof usr.user_id !== "string" || !UUID_V4_RE.test(usr.user_id))
  ) {
    errors.push("common.user.user_id must be null or lowercase UUID v4");
  }

  if (typeof sess.session_id !== "string" || !UUID_V4_RE.test(sess.session_id)) {
    errors.push("common.session.session_id must be lowercase UUID v4");
  }
  if (!isValidKstIsoMs(sess.session_started_at)) {
    errors.push("common.session.session_started_at must be valid KST ms");
  }
  if (
    !Number.isInteger(sess.session_renewal_count) ||
    (sess.session_renewal_count as number) < 0
  ) {
    errors.push("common.session.session_renewal_count must be integer >= 0");
  }
  if (!Number.isInteger(sess.tab_no) || (sess.tab_no as number) < 1) {
    errors.push("common.session.tab_no must be integer >= 1");
  }
  if (!Number.isInteger(sess.sequence_no) || (sess.sequence_no as number) < 1) {
    errors.push("common.session.sequence_no must be integer >= 1");
  }

  if (typeof page.page_name !== "string" || !SNAKE_RE.test(page.page_name)) {
    errors.push("common.context.page.page_name invalid");
  }
  if (typeof page.page_view_id !== "string" || !UUID_V4_RE.test(page.page_view_id)) {
    errors.push("common.context.page.page_view_id invalid");
  }
  if (typeof page.page_path !== "string" || !PATH_RE.test(page.page_path)) {
    errors.push("common.context.page.page_path invalid");
  }
  if (
    page.feature_name !== null &&
    (typeof page.feature_name !== "string" || !SNAKE_RE.test(page.feature_name))
  ) {
    errors.push("common.context.page.feature_name invalid");
  }
  if (
    Object.prototype.hasOwnProperty.call(page, "previous_page") &&
    page.previous_page !== null &&
    (typeof page.previous_page !== "string" || !SNAKE_RE.test(page.previous_page))
  ) {
    errors.push("common.context.page.previous_page invalid");
  }

  validateTrafficTouch(traffic.first_touch, "common.context.traffic.first_touch", errors);
  validateTrafficTouch(traffic.session_touch, "common.context.traffic.session_touch", errors);

  if (ctx.device !== undefined) {
    const dev = ctx.device as Record<string, unknown>;
    if (
      dev.device_type !== "desktop" &&
      dev.device_type !== "tablet" &&
      dev.device_type !== "mobile" &&
      dev.device_type !== "unknown"
    ) {
      errors.push("common.context.device.device_type invalid");
    }
    if (
      dev.viewport_width !== undefined &&
      (!Number.isInteger(dev.viewport_width) || (dev.viewport_width as number) < 0)
    ) {
      errors.push("common.context.device.viewport_width invalid");
    }
    if (
      dev.viewport_height !== undefined &&
      (!Number.isInteger(dev.viewport_height) || (dev.viewport_height as number) < 0)
    ) {
      errors.push("common.context.device.viewport_height invalid");
    }
  }

  // Event-specific validation
  const eventName = ev.event_name as NoaEventName;
  const eventVersion = ev.event_version as number;

  if (PAGE_VIEW_NAMES.has(eventName)) {
    if (eventVersion !== 1) errors.push(`${eventName} event_version must be 1`);
    if (page.feature_name !== null) errors.push(`${eventName} feature_name must be null`);
    if (Object.keys(props).length !== 0) errors.push(`${eventName} properties must be empty`);
  } else {
    switch (eventName) {
      case "map_view_change": {
        if (eventVersion !== 1) errors.push("map_view_change event_version must be 1");
        const lat = props.center_latitude;
        const lng = props.center_longitude;
        const zoom = props.zoom_level;
        if (typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90) {
          errors.push("map_view_change.center_latitude invalid");
        }
        if (typeof lng !== "number" || !Number.isFinite(lng) || lng < -180 || lng > 180) {
          errors.push("map_view_change.center_longitude invalid");
        }
        if (typeof zoom !== "number" || !Number.isFinite(zoom)) {
          errors.push("map_view_change.zoom_level invalid");
        }
        if (
          Object.prototype.hasOwnProperty.call(props, "region_code") &&
          !isNonEmptyString(props.region_code)
        ) {
          errors.push("map_view_change.region_code invalid");
        }
        break;
      }

      case "map_layer_change": {
        if (eventVersion === 1) {
          if (props.layer_type !== "cloud" && props.layer_type !== "light_pollution") {
            errors.push("map_layer_change v1 layer_type invalid");
          }
          if (typeof props.enabled !== "boolean") {
            errors.push("map_layer_change v1 enabled must be boolean");
          }
          if (
            Object.prototype.hasOwnProperty.call(props, "data_timestamp") &&
            !isValidKstIsoMs(props.data_timestamp)
          ) {
            errors.push("map_layer_change v1 data_timestamp invalid");
          }
        } else if (eventVersion === 2) {
          const changeType = props.change_type;
          const layerType = props.layer_type;
          if (changeType === "toggle") {
            if (layerType !== "cloud" && layerType !== "light_pollution") {
              errors.push("map_layer_change v2 toggle layer_type invalid");
            }
            if (typeof props.enabled !== "boolean") {
              errors.push("map_layer_change v2 toggle enabled must be boolean");
            }
            if (Object.prototype.hasOwnProperty.call(props, "opacity")) {
              errors.push("map_layer_change v2 toggle forbids opacity");
            }
            if (Object.prototype.hasOwnProperty.call(props, "map_type")) {
              errors.push("map_layer_change v2 toggle forbids map_type");
            }
            if (
              Object.prototype.hasOwnProperty.call(props, "data_timestamp") &&
              !isValidKstIsoMs(props.data_timestamp)
            ) {
              errors.push("map_layer_change v2 toggle data_timestamp invalid");
            }
          } else if (changeType === "opacity") {
            if (layerType !== "cloud" && layerType !== "light_pollution") {
              errors.push("map_layer_change v2 opacity layer_type invalid");
            }
            if (
              typeof props.opacity !== "number" ||
              !Number.isFinite(props.opacity) ||
              props.opacity < 0 ||
              props.opacity > 1
            ) {
              errors.push("map_layer_change v2 opacity must be finite 0..1");
            }
            if (Object.prototype.hasOwnProperty.call(props, "enabled")) {
              errors.push("map_layer_change v2 opacity forbids enabled");
            }
            if (Object.prototype.hasOwnProperty.call(props, "map_type")) {
              errors.push("map_layer_change v2 opacity forbids map_type");
            }
            if (
              Object.prototype.hasOwnProperty.call(props, "data_timestamp") &&
              !isValidKstIsoMs(props.data_timestamp)
            ) {
              errors.push("map_layer_change v2 opacity data_timestamp invalid");
            }
          } else if (changeType === "map_type") {
            if (layerType !== "base_map") {
              errors.push("map_layer_change v2 map_type requires layer_type base_map");
            }
            if (
              props.map_type !== "normal" &&
              props.map_type !== "hybrid" &&
              props.map_type !== "osm"
            ) {
              errors.push("map_layer_change v2 map_type invalid");
            }
            if (Object.prototype.hasOwnProperty.call(props, "enabled")) {
              errors.push("map_layer_change v2 map_type forbids enabled");
            }
            if (Object.prototype.hasOwnProperty.call(props, "opacity")) {
              errors.push("map_layer_change v2 map_type forbids opacity");
            }
            if (Object.prototype.hasOwnProperty.call(props, "data_timestamp")) {
              errors.push("map_layer_change v2 map_type forbids data_timestamp");
            }
          } else {
            errors.push("map_layer_change v2 change_type invalid");
          }
        } else {
          errors.push("map_layer_change event_version must be 1 or 2");
        }
        break;
      }

      case "stay_detail_view": {
        if (eventVersion !== 1) errors.push("stay_detail_view event_version must be 1");
        if (!isNonEmptyString(props.place_id)) {
          errors.push("stay_detail_view.place_id invalid");
        }
        if (
          Object.prototype.hasOwnProperty.call(props, "selection_source") &&
          props.selection_source !== "map_marker" &&
          props.selection_source !== "list" &&
          props.selection_source !== "review" &&
          props.selection_source !== "direct" &&
          props.selection_source !== "other"
        ) {
          errors.push("stay_detail_view.selection_source invalid");
        }
        break;
      }

      case "stay_external_click": {
        if (eventVersion !== 1) errors.push("stay_external_click event_version must be 1");
        if (!isNonEmptyString(props.place_id)) {
          errors.push("stay_external_click.place_id invalid");
        }
        if (!isNonEmptyString(props.link_id)) {
          errors.push("stay_external_click.link_id invalid");
        }
        break;
      }

      case "review_write_start": {
        if (eventVersion !== 1) errors.push("review_write_start event_version must be 1");
        if (typeof props.draft_id !== "string" || !UUID_V4_RE.test(props.draft_id)) {
          errors.push("review_write_start.draft_id must be UUID v4");
        }
        if (
          Object.prototype.hasOwnProperty.call(props, "review_type") &&
          props.review_type !== "simple" &&
          props.review_type !== "detailed"
        ) {
          errors.push("review_write_start.review_type invalid");
        }
        break;
      }

      case "auth_login_result": {
        if (eventVersion !== 1) errors.push("auth_login_result event_version must be 1");
        if (props.provider !== "google" && props.provider !== "naver") {
          errors.push("auth_login_result.provider invalid");
        }
        if (
          props.result !== "success" &&
          props.result !== "failure" &&
          props.result !== "cancel"
        ) {
          errors.push("auth_login_result.result invalid");
        }
        if (
          props.result === "success" &&
          (typeof usr.user_id !== "string" || !UUID_V4_RE.test(usr.user_id))
        ) {
          errors.push("auth_login_result success requires valid UUID v4 common.user.user_id");
        }
        break;
      }

      case "guide_content_view": {
        if (eventVersion !== 1) errors.push("guide_content_view event_version must be 1");
        if (!isNonEmptyString(props.content_id)) {
          errors.push("guide_content_view.content_id invalid");
        }
        break;
      }

      default:
        errors.push(`unknown event_name: ${String(eventName)}`);
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    sanitized: cleaned as unknown as NoaEventEnvelope,
  };
}
