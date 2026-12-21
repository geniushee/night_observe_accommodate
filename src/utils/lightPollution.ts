import type { StayItem } from "../types/stay";

export interface BortleMeta {
  grade: number | null;
  label: string;
  description: string;
  swatchHex: string;
  swatchBorder?: string;
  badgeClass: string;
}

export interface LightPollutionLegendLevel {
  bortleRange: string;
  color: string;
  border: string;
  label: string;
  lpRange: string;
}

/**
 * Backend `packages/stays/collector.py` (`LORENZ_RGB_LEVEL`) &
 * `packages/light_pollution/processor.py` (`LORENZ_RGB_BORTLE`)와 1:1 일치하는 색상표.
 */
export const LP_LEVEL_HEX: Record<number, string> = {
  0: "#000000",
  1: "#222222",
  2: "#424242",
  3: "#142f72",
  4: "#2154d8",
  5: "#0f5714",
  6: "#1fa12a",
  7: "#6e641e",
  8: "#b8a625",
  9: "#bf641e",
  10: "#fd9650",
  11: "#fb5a49",
  12: "#fb998a",
  13: "#a0a0a0",
  14: "#f2f2f2",
  15: "#ffffff",
};

const BORTLE_DEFAULTS: Record<
  number,
  { description: string; swatchHex: string; swatchBorder?: string; badgeClass: string }
> = {
  1: {
    description: "완전 자연 칠흑",
    swatchHex: "#111827",
    swatchBorder: "#64748b",
    badgeClass: "bg-indigo-950/80 text-indigo-200 border-indigo-400/35",
  },
  2: {
    description: "진정한 어두운 밤하늘",
    swatchHex: "#424242",
    swatchBorder: "#94a3b8",
    badgeClass: "bg-slate-800/90 text-slate-100 border-slate-400/35",
  },
  3: {
    description: "시골 밤하늘, 은하수 선명",
    swatchHex: "#2154d8",
    badgeClass: "bg-blue-950/75 text-sky-200 border-blue-400/40",
  },
  4: {
    description: "시골/교외 전환, 은하수 뚜렷",
    swatchHex: "#1fa12a",
    badgeClass: "bg-emerald-950/75 text-emerald-200 border-emerald-400/40",
  },
  5: {
    description: "교외 밤하늘, 은하수 윤곽",
    swatchHex: "#b8a625",
    badgeClass: "bg-amber-950/75 text-amber-200 border-amber-400/40",
  },
  6: {
    description: "밝은 교외 밤하늘",
    swatchHex: "#fb5a49",
    badgeClass: "bg-orange-950/75 text-orange-200 border-orange-400/40",
  },
  7: {
    description: "도시/교외 전환",
    swatchHex: "#fb998a",
    badgeClass: "bg-rose-950/75 text-rose-200 border-rose-400/40",
  },
  8: {
    description: "도심 밤하늘",
    swatchHex: "#e2e8f0",
    swatchBorder: "#94a3b8",
    badgeClass: "bg-slate-800/90 text-slate-200 border-slate-300/35",
  },
  9: {
    description: "도심 중심부",
    swatchHex: "#ffffff",
    swatchBorder: "#94a3b8",
    badgeClass: "bg-slate-700/90 text-white border-white/40",
  },
};

export const LIGHT_POLLUTION_LEGEND_LEVELS: LightPollutionLegendLevel[] = [
  {
    bortleRange: "Bortle 1",
    color: "#000000",
    border: "#555",
    label: "Bortle 1 · 완전 자연 칠흑",
    lpRange: "lp 0~1",
  },
  {
    bortleRange: "Bortle 2",
    color: "#424242",
    border: "#666",
    label: "Bortle 2 · 진정한 어두운 밤하늘",
    lpRange: "lp 2",
  },
  {
    bortleRange: "Bortle 3",
    color: "#2154d8",
    border: "transparent",
    label: "Bortle 3 · 시골 밤하늘 (은하수 선명)",
    lpRange: "lp 3~4",
  },
  {
    bortleRange: "Bortle 4",
    color: "#1fa12a",
    border: "transparent",
    label: "Bortle 4 · 시골/교외 전환 (은하수 뚜렷)",
    lpRange: "lp 5~7",
  },
  {
    bortleRange: "Bortle 5",
    color: "#b8a625",
    border: "transparent",
    label: "Bortle 5 · 교외 밤하늘 (은하수 윤곽)",
    lpRange: "lp 8~9",
  },
  {
    bortleRange: "Bortle 6",
    color: "#fb5a49",
    border: "transparent",
    label: "Bortle 6 · 밝은 교외 밤하늘",
    lpRange: "lp 10~11",
  },
  {
    bortleRange: "Bortle 7",
    color: "#fb998a",
    border: "transparent",
    label: "Bortle 7 · 도시/교외 전환",
    lpRange: "lp 12~13",
  },
  {
    bortleRange: "Bortle 8~9",
    color: "#f2f2f2",
    border: "#888",
    label: "Bortle 8~9 · 도심 밤하늘 / 중심부",
    lpRange: "lp 14~15",
  },
];

export function isValidLpValue(lpValue: number | null | undefined): lpValue is number {
  return (
    typeof lpValue === "number" &&
    Number.isInteger(lpValue) &&
    lpValue >= 0 &&
    lpValue <= 15
  );
}

export function getStayBortleGrade(
  stay: Pick<StayItem, "bortle" | "bortleName">
): number | null {
  if (
    typeof stay.bortle === "number" &&
    Number.isInteger(stay.bortle) &&
    stay.bortle >= 1 &&
    stay.bortle <= 9
  ) {
    return stay.bortle;
  }
  const match = (stay.bortleName || "").match(/Bortle\s*([1-9])/i);
  if (match) {
    return Number(match[1]);
  }
  return null;
}

export function getBortleMeta(
  bortle: number | null | undefined,
  lpValue?: number | null
): BortleMeta {
  const grade =
    typeof bortle === "number" && Number.isInteger(bortle) && bortle >= 1 && bortle <= 9
      ? bortle
      : null;

  if (grade === null) {
    return {
      grade: null,
      label: "등급 미확인",
      description: "광공해 등급 미확인",
      swatchHex: "#64748b",
      badgeClass: "bg-slate-800/80 text-slate-300 border-white/15",
    };
  }

  const base = BORTLE_DEFAULTS[grade];
  const swatchHex = isValidLpValue(lpValue) ? LP_LEVEL_HEX[lpValue] ?? base.swatchHex : base.swatchHex;
  const swatchBorder =
    base.swatchBorder || (swatchHex === "#000000" || swatchHex === "#222222" ? "#64748b" : undefined);

  return {
    grade,
    label: `Bortle ${grade}`,
    description: base.description,
    swatchHex,
    swatchBorder,
    badgeClass: base.badgeClass,
  };
}

export function formatBortleShort(
  stay: Pick<StayItem, "bortle" | "bortleName">
): string {
  const grade = getStayBortleGrade(stay);
  return grade !== null ? `Bortle ${grade}` : "등급 미확인";
}

export function formatBortleDescription(
  stay: Pick<StayItem, "bortle" | "bortleName">
): string {
  const trimmed = (stay.bortleName || "").trim();
  if (trimmed) return trimmed;
  const grade = getStayBortleGrade(stay);
  if (grade !== null) {
    const meta = getBortleMeta(grade);
    return `Bortle ${grade} (${meta.description})`;
  }
  return "광공해 등급 미확인";
}

export function formatBortleSubtitle(
  stay: Pick<StayItem, "bortle" | "bortleName">
): string | null {
  const trimmed = (stay.bortleName || "").trim();
  const parenMatch = trimmed.match(/\(([^)]+)\)/);
  if (parenMatch && parenMatch[1].trim()) {
    return parenMatch[1].trim();
  }
  const grade = getStayBortleGrade(stay);
  if (grade !== null) {
    return getBortleMeta(grade).description;
  }
  return null;
}
