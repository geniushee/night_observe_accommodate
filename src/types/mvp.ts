export type AppRoute =
  | "map"
  | "area-list"
  | "stay-detail"
  | "spot-detail"
  | "login"
  | "review-location"
  | "review-write"
  | "review-complete"
  | "guide"
  | "my-records";

export type AreaTab = "stays" | "reviews";
export type ReviewMode = "quick" | "detailed";

export interface ObservationSpot {
  id: string;
  name: string;
  shortName: string;
  region: string;
  regionShort: string;
  description: string;
  lat: number;
  lon: number;
  bortle: number;
  bortleName: string;
  accessInfo: {
    nightAccess: string;
    parking: string;
    lightCondition: string;
    lastVerified: string;
  };
  /** Map preview relative position (0-100%) for concept map */
  mapPos: { x: number; y: number };
}

export interface ObservationReview {
  id: string;
  spotId: string;
  spotName: string;
  regionShort: string;
  mode: ReviewMode;
  title: string;
  summary: string;
  contentBlocks?: Array<{ type: "text" | "image"; value: string }>;
  observedAt: string; // e.g. "2026.11.21 22:10 KST"
  shortDate: string; // e.g. "11.21"
  observationType: string; // e.g. "맨눈 관측"
  fieldMemo?: string;
  imageUrl: string;
  isExample?: boolean;
  isMine?: boolean;
  weatherMeta?: {
    cloudStatus: string;
    lightPollution: string;
    temperature: string;
  };
}

export interface MockUser {
  id: string;
  name: string;
  provider: "google" | "naver";
  email: string;
}

export interface ReviewDraft {
  mode: ReviewMode;
  locationMode: "spot" | "coordinate";
  spotId: string;
  spotName: string;
  regionShort: string;
  lat: number;
  lon: number;
  mapPos: { x: number; y: number };
  date: string; // YYYY.MM.DD
  time: string; // HH:mm
  title: string;
  oneLine: string;
  bodyText: string;
  imageUrl: string;
  extraBlocks: Array<{ type: "text" | "image"; value: string }>;
}
