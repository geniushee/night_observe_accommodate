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

export interface StayItem {
  id: string;
  externalContentId?: string;
  title: string;
  addr1: string;
  addr2: string;
  tel: string;
  firstimage: string;
  lat: number;
  lon: number;
  lpValue: number | null;
  lpEvalYear?: number | null;
  bortle: number | null;
  bortleName: string;
  skyScore?: number | null;
  regionTag: string;
  areacode: string;
  sigungucode: string;
  distanceKm?: number;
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
