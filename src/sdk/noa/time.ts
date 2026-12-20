import { KST_MS_RE } from "./types";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function pad3(n: number): string {
  if (n < 10) return `00${n}`;
  if (n < 100) return `0${n}`;
  return String(n);
}

/**
 * Formats an epoch ms or Date into fixed KST ISO-8601 with milliseconds:
 * `YYYY-MM-DDTHH:mm:ss.SSS+09:00` (29 chars), independent of host timezone.
 */
export function formatKstIsoMs(input?: Date | number): string {
  const rawMs =
    input instanceof Date
      ? input.getTime()
      : typeof input === "number"
        ? input
        : Date.now();
  const epochMs = Number.isFinite(rawMs) ? rawMs : Date.now();
  const kst = new Date(epochMs + KST_OFFSET_MS);

  const year = kst.getUTCFullYear();
  const month = pad2(kst.getUTCMonth() + 1);
  const day = pad2(kst.getUTCDate());
  const hour = pad2(kst.getUTCHours());
  const minute = pad2(kst.getUTCMinutes());
  const second = pad2(kst.getUTCSeconds());
  const ms = pad3(kst.getUTCMilliseconds());

  return `${year}-${month}-${day}T${hour}:${minute}:${second}.${ms}+09:00`;
}

/**
 * Converts an arbitrary ISO date string (e.g. UTC `...Z` from satellite API) or Date
 * into 29-char KST ISO-8601 ms string. Returns `undefined` if input is empty or invalid.
 */
export function toKstIsoMsSafe(raw?: string | Date | number | null): string | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (raw instanceof Date) {
    return Number.isFinite(raw.getTime()) ? formatKstIsoMs(raw) : undefined;
  }
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? formatKstIsoMs(raw) : undefined;
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  let normalized = trimmed;
  if (!hasOffset && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(trimmed)) {
    normalized = `${trimmed.replace(" ", "T")}Z`;
  }
  const parsed = Date.parse(normalized);
  if (!Number.isFinite(parsed)) return undefined;
  return formatKstIsoMs(parsed);
}

/**
 * Validates both KST_MS regex and real calendar date (e.g. rejects 2026-02-30).
 */
export function isValidKstIsoMs(value: unknown): value is string {
  if (typeof value !== "string" || !KST_MS_RE.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

export function parseKstIsoMsToEpoch(value: string): number | null {
  if (!isValidKstIsoMs(value)) return null;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const hour = Number(value.slice(11, 13));
  const minute = Number(value.slice(14, 16));
  const second = Number(value.slice(17, 19));
  const ms = Number(value.slice(20, 23));
  return Date.UTC(year, month - 1, day, hour, minute, second, ms) - KST_OFFSET_MS;
}

/**
 * Generates lowercase UUID v4 using `crypto.randomUUID` with CSPRNG `getRandomValues` fallback.
 */
export function generateUuidV4(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID().toLowerCase();
  }

  const bytes = new Uint8Array(16);
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex: string[] = [];
  for (let i = 0; i < 16; i += 1) {
    hex.push(bytes[i].toString(16).padStart(2, "0"));
  }

  return `${hex[0]}${hex[1]}${hex[2]}${hex[3]}-${hex[4]}${hex[5]}-${hex[6]}${hex[7]}-${hex[8]}${hex[9]}-${hex[10]}${hex[11]}${hex[12]}${hex[13]}${hex[14]}${hex[15]}`;
}
