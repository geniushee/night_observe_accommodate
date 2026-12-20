import type { PublicAuthor } from "./stay";

export type AppRoute =
  | "map"
  | "area-list"
  | "stay-detail"
  | "spot-detail"
  | "login"
  | "profile"
  | "review-location"
  | "review-write"
  | "review-complete"
  | "guide"
  | "my-records";

export type AreaTab = "stays" | "reviews";
export type ReviewMode = "quick" | "detailed";

export type GenderOption = "male" | "female" | "other" | "prefer_not_to_say";
export type AgeGroupOption = "10s" | "20s" | "30s" | "40s" | "50s" | "60s_plus";

export interface UserBlog {
  id?: number;
  label: string;
  url: string;
  isPublic: boolean;
  sortOrder: number;
}

export interface AuthUser {
  id: number;
  analyticsUserId?: string | null;
  nickname: string;
  gender?: GenderOption | null;
  ageGroup?: AgeGroupOption | null;
  contactEmail?: string | null;
  role?: string;
  createdAt?: string;
}

export interface AuthSessionInfo {
  sid: string;
  status: string;
  deviceLabel?: string | null;
  lastActiveAt?: string | null;
  idleExpiresAt?: string | null;
  expiresAt?: string | null;
  isCurrent?: boolean;
}

export interface AuthMeResponse {
  authenticated: boolean;
  canRefresh?: boolean;
  user: AuthUser | null;
  blogs: UserBlog[];
  session: AuthSessionInfo | null;
}

export type ObservationCategory =
  | "general"
  | "observation"
  | "stay"
  | "travel"
  | "photo";

export const OBSERVATION_CATEGORY_LABELS: Record<ObservationCategory, string> = {
  general: "자유 글",
  observation: "밤하늘 관측",
  stay: "숙소 후기",
  travel: "여행·캠핑",
  photo: "사진 기록",
};

export interface ObservationMediaItem {
  id: number;
  url: string;
  mimeType?: string;
  width?: number | null;
  height?: number | null;
  sizeBytes?: number | null;
  sortOrder?: number;
}

export interface ObservationItem {
  id: number;
  userId?: number | null;
  stayId?: number | null;
  title: string;
  content?: string | null;
  tags?: string[];
  equipmentInfo?: string | null;
  status: "DRAFT" | "PUBLISHED";
  category?: ObservationCategory;
  sourceBlogId?: number | null;
  externalUrl?: string | null;
  locationName?: string | null;
  lat?: number | null;
  lon?: number | null;
  regionTag?: string | null;
  observedStartAt: string;
  observedEndAt?: string | null;
  skyClarityScore?: number | null;
  bortleSnapshot?: number | null;
  cloudCoveragePctSnapshot?: number | null;
  createdAt?: string;
  updatedAt?: string;
  media?: ObservationMediaItem[];
  author?: PublicAuthor | null;
  isMine?: boolean;
}

export interface ObservationListResponse {
  total: number;
  count: number;
  items: ObservationItem[];
}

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

export interface PendingPhotoItem {
  id: string;
  file: File;
  previewUrl: string;
}

export interface ReviewDraft {
  draftId: string;
  reviewStartTracked?: boolean;
  editingLogId?: number | null;
  title: string;
  content: string;
  category: ObservationCategory;
  observedStartDate: string; // YYYY-MM-DD (KST)
  observedStartTime: string; // HH:mm (KST)
  observedEndDate: string; // YYYY-MM-DD or ""
  observedEndTime: string; // HH:mm or ""
  hasLocation: boolean;
  locationMode: "spot" | "coordinate";
  spotId: string;
  locationName: string;
  regionShort: string;
  lat: number | null;
  lon: number | null;
  stayId: number | null;
  stayTitle?: string;
  sourceBlogId: number | null;
  externalUrl: string;
  tagsText: string;
  equipmentInfo: string;
  skyClarityScore: number | null;
  pendingFiles: PendingPhotoItem[];
  existingMedia: ObservationMediaItem[];
  removedMediaIds: number[];
  coverIndex: number;
  hadUnsavedPhotosBeforeAuth?: boolean;
}
