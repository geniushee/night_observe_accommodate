export interface PublicAuthorBlog {
  id: number;
  label: string;
  url: string;
}

export interface PublicAuthor {
  id: number;
  nickname: string;
  blogs?: PublicAuthorBlog[];
}

export interface StayReviewSummary {
  count: number;
  avgRating: number | null;
  avgSkyClarity: number | null;
}

export interface StayItem {
  id: string;
  externalContentId?: string;
  title: string;
  addr1: string;
  addr2: string;
  tel: string;
  firstImage: string;
  /** @deprecated 레거시 호환용 별칭 (firstImage와 동일 값 유지) */
  firstimage?: string;
  lat: number;
  lon: number;
  lpValue: number | null;
  lpEvalYear?: number | null;
  bortle: number | null;
  bortleName: string;
  skyScore?: number | null;
  regionTag: string;
  areaCode: string;
  sigunguCode: string;
  /** @deprecated 레거시 호환용 별칭 */
  areacode?: string;
  /** @deprecated 레거시 호환용 별칭 */
  sigungucode?: string;
  naverPlaceId?: string | null;
  naverMapUrl?: string;
  naverMapAppUrl?: string;
  evaluatedAt?: string | null;
  updatedAt?: string | null;
  distanceKm?: number;
  reviewSummary?: StayReviewSummary | null;
  reviewCount?: number;
  avgRating?: number | null;
}

export interface StayListResponse {
  total: number;
  count: number;
  items: StayItem[];
}

export interface StayUpsertRequest {
  externalContentId: string;
  title: string;
  addr1?: string | null;
  lat: number;
  lon: number;
  regionTag?: string | null;
  lpEvalYear?: number | null;
  lpValue?: number | null;
  bortle?: number | null;
  skyScore?: number | null;
}

export interface StayReviewItem {
  id: number;
  stayId?: string;
  userId?: number | null;
  rating: number;
  skyClarityScore?: number | null;
  visitedAt?: string | null;
  cloudCoveragePctSnapshot?: number | null;
  content?: string | null;
  createdAt?: string;
  updatedAt?: string;
  author?: PublicAuthor | null;
  isMine?: boolean;
  isLocalOnly?: boolean;
}

export interface StayReviewListResponse {
  total?: number;
  count?: number;
  items: StayReviewItem[];
}

export interface StayReviewCreateRequest {
  rating: number;
  skyClarityScore?: number | null;
  visitedAt?: string | null;
  cloudCoveragePctSnapshot?: number | null;
  content?: string | null;
}

export type StayReviewUpdateRequest = Partial<StayReviewCreateRequest>;
