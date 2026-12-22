import { useState, useCallback, useEffect, useRef } from "react";
import { Analytics } from "@vercel/analytics/react";
import { NaverMap } from "./components/Map/NaverMap";
import { MapControls } from "./components/Map/MapControls";
import { LegendPanel } from "./components/Map/LegendPanel";
import { AreaExplorePanel } from "./components/Map/AreaExplorePanel";
import { TopNav } from "./components/Layout/TopNav";
import { MobileTabBar } from "./components/Layout/MobileTabBar";
import { AreaListPage } from "./components/Pages/AreaListPage";
import { StayDetailPage } from "./components/Pages/StayDetailPage";
import { SpotDetailPage } from "./components/Pages/SpotDetailPage";
import { LoginPage } from "./components/Pages/LoginPage";
import { ProfilePage } from "./components/Pages/ProfilePage";
import { ReviewLocationPage } from "./components/Pages/ReviewLocationPage";
import { ReviewWritePage } from "./components/Pages/ReviewWritePage";
import { ReviewCompletePage } from "./components/Pages/ReviewCompletePage";
import { GuidePage } from "./components/Pages/GuidePage";
import { MyRecordsPage } from "./components/Pages/MyRecordsPage";
import { AnalyticsDashboardPage } from "./components/Pages/AnalyticsDashboardPage";
import {
  ApiError,
  createObservation,
  deleteObservation,
  deleteObservationMedia,
  fetchMe,
  fetchObservationDetail,
  fetchObservations,
  fetchSatelliteFrames,
  fetchSatelliteLatest,
  fetchSatelliteMeta,
  fetchStayDetail,
  formatUtcToKst,
  getGoogleLoginUrl,
  getNowKstDateAndTime,
  kstDateTimeToIso,
  logoutAll,
  logoutCurrent,
  sendSessionHeartbeat,
  setAuthSessionLostHandler,
  updateObservation,
  uploadObservationMedia,
  type AssetTileItem,
  type SatelliteFrame,
} from "./utils/api";
import type { LayerBounds } from "./utils/mapLayerManager";
import { renderSimpleMarkdown } from "./utils/markdownLite";
import { buildEditDraftFields, needsObservationDetail, resolveObservationDetailForEdit } from "./utils/observationDraft";
import {
  fetchObservationSearchPage,
  isMappableObservation,
  mergeUniqueObservations,
  OBSERVATION_PAGE_SIZE,
  type ObservationSearchQuery,
} from "./utils/observationSearch";
import {
  fetchStaySearchPage,
  hasViewportChangedSignificantly,
  mergeUniqueStays,
  STAY_PAGE_SIZE,
  type MapViewport,
  type StaySearchQuery,
} from "./utils/staySearch";
import type { StayItem } from "./types/stay";
import {
  OBSERVATION_CATEGORY_LABELS,
  type AppRoute,
  type AreaTab,
  type AuthSessionInfo,
  type AuthUser,
  type ObservationItem,
  type ObservationSpot,
  type ReviewDraft,
  type UserBlog,
} from "./types/mvp";
import { MOCK_SPOTS, MOCK_STAYS } from "./data/mockData";
import { ExternalLink, RefreshCw, Search, X } from "lucide-react";
import {
  API_BASE_URL,
} from "./utils/api";
import {
  flushCoalescersSync,
  generateUuidV4,
  initLayerOpacity,
  initNoaSdk,
  notifyOpacityChange,
  resolveNoaEnvironment,
  routeToNoaPageView,
  setNoaUserId,
  trackAuthLoginResult,
  trackMapBaseTypeChange,
  trackMapLayerToggle,
  trackPageView,
  UUID_V4_RE,
  type SelectionSource,
} from "./sdk/noa";

const DRAFT_STORAGE_KEY = "starlight_review_draft_v2";
const HEARTBEAT_MIN_INTERVAL_MS = 5 * 60 * 1000;
const DEFAULT_MAP_VIEWPORT: MapViewport = {
  center: { lat: 37.75, lng: 128.35 },
  zoom: 7,
};
const INITIAL_STAY_SEARCH_QUERY: StaySearchQuery = {
  scope: "viewport",
  q: "",
  maxBortle: undefined,
  sort: "distance_asc",
};
const INITIAL_OBSERVATION_SEARCH_QUERY: ObservationSearchQuery = {
  scope: "all",
  category: undefined,
};

const INITIAL_BOOT_PATH = typeof window !== "undefined" ? window.location.pathname : "/";
const INITIAL_BOOT_SEARCH = typeof window !== "undefined" ? window.location.search : "";
const INITIAL_BOOT_REFERRER = typeof document !== "undefined" ? document.referrer : null;
const INITIAL_BOOT_ORIGIN = typeof window !== "undefined" ? window.location.origin : null;

function routeToPath(route: AppRoute): string {
  switch (route) {
    case "map":
      return "/";
    default:
      return `/${route}`;
  }
}

function pathToRoute(pathOrNext: string | null): AppRoute | null {
  if (!pathOrNext) return null;
  const clean = pathOrNext.split("?")[0].replace(/^\/+|\/+$/g, "");
  if (!clean || clean === "map") return "map";
  const valid: AppRoute[] = [
    "map",
    "area-list",
    "stay-detail",
    "spot-detail",
    "login",
    "profile",
    "review-location",
    "review-write",
    "review-complete",
    "guide",
    "my-records",
    "analytics",
  ];
  return valid.includes(clean as AppRoute) ? (clean as AppRoute) : null;
}

function createFreshDraft(preset?: Partial<ReviewDraft>): ReviewDraft {
  const nowKst = getNowKstDateAndTime();
  return {
    draftId: generateUuidV4(),
    reviewStartTracked: false,
    editingLogId: null,
    title: "",
    content: "",
    category: "general",
    observedStartDate: nowKst.date,
    observedStartTime: nowKst.time,
    observedEndDate: "",
    observedEndTime: "",
    hasLocation: false,
    locationMode: "coordinate",
    spotId: MOCK_SPOTS[0].id,
    locationName: "",
    regionShort: "",
    lat: null,
    lon: null,
    stayId: null,
    stayTitle: undefined,
    sourceBlogId: null,
    externalUrl: "",
    tagsText: "",
    equipmentInfo: "",
    skyClarityScore: null,
    pendingFiles: [],
    existingMedia: [],
    removedMediaIds: [],
    coverIndex: 0,
    hadUnsavedPhotosBeforeAuth: false,
    ...preset,
  };
}

function loadSavedDraft(): ReviewDraft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReviewDraft>;
    if (!parsed || typeof parsed !== "object") return null;
    const hasContent = Boolean(
      parsed.title?.trim() ||
        parsed.content?.trim() ||
        parsed.externalUrl?.trim() ||
        parsed.locationName?.trim() ||
        parsed.tagsText?.trim() ||
        parsed.hadUnsavedPhotosBeforeAuth
    );
    if (!hasContent) return null;
    const validDraftId =
      typeof parsed.draftId === "string" && UUID_V4_RE.test(parsed.draftId)
        ? parsed.draftId
        : generateUuidV4();
    return createFreshDraft({
      ...parsed,
      draftId: validDraftId,
      reviewStartTracked: Boolean(parsed.reviewStartTracked),
      pendingFiles: [],
      existingMedia: Array.isArray(parsed.existingMedia) ? parsed.existingMedia : [],
      removedMediaIds: Array.isArray(parsed.removedMediaIds) ? parsed.removedMediaIds : [],
      coverIndex: 0,
    });
  } catch {
    return null;
  }
}

function persistDraftToStorage(draft: ReviewDraft, markLostPhotos = false) {
  try {
    const hasAnyInput = Boolean(
      draft.title.trim() ||
        draft.content.trim() ||
        draft.externalUrl.trim() ||
        draft.locationName.trim() ||
        draft.tagsText.trim() ||
        draft.equipmentInfo.trim() ||
        draft.pendingFiles.length > 0 ||
        draft.hadUnsavedPhotosBeforeAuth
    );
    if (!hasAnyInput) {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      return;
    }
    const serializable = {
      draftId: draft.draftId,
      reviewStartTracked: Boolean(draft.reviewStartTracked),
      editingLogId: draft.editingLogId ?? null,
      title: draft.title,
      content: draft.content,
      category: draft.category,
      observedStartDate: draft.observedStartDate,
      observedStartTime: draft.observedStartTime,
      observedEndDate: draft.observedEndDate,
      observedEndTime: draft.observedEndTime,
      hasLocation: draft.hasLocation,
      locationMode: draft.locationMode,
      spotId: draft.spotId,
      locationName: draft.locationName,
      regionShort: draft.regionShort,
      lat: draft.lat,
      lon: draft.lon,
      stayId: draft.stayId,
      stayTitle: draft.stayTitle,
      sourceBlogId: draft.sourceBlogId,
      externalUrl: draft.externalUrl,
      tagsText: draft.tagsText,
      equipmentInfo: draft.equipmentInfo,
      skyClarityScore: draft.skyClarityScore,
      existingMedia: draft.existingMedia,
      removedMediaIds: draft.removedMediaIds,
      hadUnsavedPhotosBeforeAuth:
        markLostPhotos ? draft.pendingFiles.length > 0 : Boolean(draft.hadUnsavedPhotosBeforeAuth),
    };
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(serializable));
  } catch {
    // ignore storage quota errors
  }
}

function clearSavedDraft() {
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function App() {
  const clientId = import.meta.env.VITE_NAVER_MAP_CLIENT_ID || "";

  const [route, setRoute] = useState<AppRoute>(() => {
    const params = new URLSearchParams(window.location.search);
    const authStatus = params.get("auth");
    const authErrorParam = params.get("auth_error");
    const nextParam = params.get("next");
    if (authErrorParam || authStatus === "error") return "login";
    if (authStatus === "ok" && nextParam) {
      return pathToRoute(nextParam) || "map";
    }
    return pathToRoute(window.location.pathname) || "map";
  });

  const [hasVisitedMap, setHasVisitedMap] = useState<boolean>(() => route === "map");

  const [authError, setAuthError] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const authStatus = params.get("auth");
    const authErrorParam = params.get("auth_error");
    if (authErrorParam) return authErrorParam;
    if (authStatus === "error") {
      return (
        params.get("message") ||
        params.get("reason") ||
        params.get("error") ||
        "Google 인증에 실패했습니다. 다시 시도해 주세요."
      );
    }
    return null;
  });

  const [returnRouteAfterLogin, setReturnRouteAfterLogin] = useState<AppRoute>("map");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [userBlogs, setUserBlogs] = useState<UserBlog[]>([]);
  const [authSession, setAuthSession] = useState<AuthSessionInfo | null>(null);

  // 지도 레이어 상태 (MVP 기본값: VIIRS 85%, 구름 75%, 네이버 일반)
  const [showOverlay, setShowOverlay] = useState(true);
  const [opacity, setOpacity] = useState(0.85);
  const [mapType, setMapType] = useState("NORMAL");
  const [overlayType, setOverlayType] = useState<"viirs" | "nasa" | "both">("viirs");
  const [isLightPollutionAvailable, setIsLightPollutionAvailable] = useState(true);
  const [isLegendOpen, setIsLegendOpen] = useState(false);

  const handleLightPollutionStatusChange = useCallback((available: boolean) => {
    setIsLightPollutionAvailable(available);
    if (!available) {
      setOverlayType((prev) => (prev === "viirs" ? "nasa" : prev));
    }
  }, []);

  // 천리안 2A 구름 레이어
  const [showCloudOverlay, setShowCloudOverlay] = useState(true);
  const [cloudOpacity, setCloudOpacity] = useState(0.75);
  const [cloudImageUrl, setCloudImageUrl] = useState<string>("");
  const [cloudBounds, setCloudBounds] = useState<LayerBounds | undefined>(undefined);
  const [cloudFrames, setCloudFrames] = useState<SatelliteFrame[]>([]);
  const [cloudFrameIndex, setCloudFrameIndex] = useState(0);
  const [isCloudPlaying, setIsCloudPlaying] = useState(true);
  const [fallbackCloudTiles, setFallbackCloudTiles] = useState<AssetTileItem[]>([]);
  const [fallbackCloudObsTime, setFallbackCloudObsTime] = useState<string>("");
  const [fallbackCloudCoveragePct, setFallbackCloudCoveragePct] = useState<number | undefined>(
    undefined
  );

  const refreshSatellite = useCallback(() => {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

    const applyFrames = (rawFrames: SatelliteFrame[]) => {
      const sorted = [...rawFrames]
        .sort((a, b) => new Date(a.observedAt).getTime() - new Date(b.observedAt).getTime())
        .slice(-6);

      sorted.forEach((frame) => {
        frame.tiles.forEach((tile) => {
          if (tile.url) {
            const img = new Image();
            img.src = tile.url;
          }
        });
      });

      setCloudFrames(sorted);
      setCloudFrameIndex(0);
    };

    fetchSatelliteFrames({
      area: "ea",
      from: oneHourAgo.toISOString(),
      to: now.toISOString(),
      limit: 6,
    })
      .then((res) => {
        if (res.frames.length > 0) {
          applyFrames(res.frames);
          return;
        }
        return fetchSatelliteFrames({ area: "ea", limit: 6 }).then((latestRes) => {
          if (latestRes.frames.length > 0) {
            applyFrames(latestRes.frames);
          }
        });
      })
      .catch(() => {
        fetchSatelliteLatest({ area: "ea" })
          .then((data) => {
            if (data.tiles.length > 0) setFallbackCloudTiles(data.tiles);
            if (data.observedAtKst) setFallbackCloudObsTime(data.observedAtKst);
            if (data.cloudCoveragePct !== undefined) {
              setFallbackCloudCoveragePct(data.cloudCoveragePct);
            }
          })
          .catch(() => {
            fetchSatelliteMeta()
              .then((meta) => {
                if (meta.tiles && meta.tiles.length > 0) setFallbackCloudTiles(meta.tiles);
                if (meta.imageUrl) setCloudImageUrl(meta.imageUrl);
                if (meta.bounds) setCloudBounds(meta.bounds);
                if (meta.observedAtKst) setFallbackCloudObsTime(meta.observedAtKst);
                if (meta.cloudCoveragePct !== undefined) {
                  setFallbackCloudCoveragePct(meta.cloudCoveragePct);
                }
              })
              .catch(() => {});
          });
      });
  }, []);

  useEffect(() => {
    refreshSatellite();
    const timer = window.setInterval(refreshSatellite, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [refreshSatellite]);

  useEffect(() => {
    if (!showCloudOverlay || !isCloudPlaying || cloudFrames.length <= 1) return;
    const interval = window.setInterval(() => {
      setCloudFrameIndex((prev) => (prev + 1) % cloudFrames.length);
    }, 3000);
    return () => window.clearInterval(interval);
  }, [showCloudOverlay, isCloudPlaying, cloudFrames.length]);

  const activeCloudFrame = cloudFrames[cloudFrameIndex];
  const cloudTiles = activeCloudFrame ? activeCloudFrame.tiles : fallbackCloudTiles;
  const cloudObsTime = activeCloudFrame ? activeCloudFrame.observedAtKst : fallbackCloudObsTime;
  const cloudCoveragePct = activeCloudFrame
    ? activeCloudFrame.cloudCoveragePct
    : fallbackCloudCoveragePct;

  // 도메인 데이터 상태 (숙소 수동 검색 + 무한 스크롤 페이지네이션)
  const [mapViewport, setMapViewport] = useState<MapViewport>(DEFAULT_MAP_VIEWPORT);
  const [searchedViewport, setSearchedViewport] = useState<MapViewport | null>(null);
  const [mapMovedSinceSearch, setMapMovedSinceSearch] = useState(false);
  const [staySearchQuery, setStaySearchQuery] = useState<StaySearchQuery>(INITIAL_STAY_SEARCH_QUERY);
  const [stays, setStays] = useState<StayItem[]>([]);
  const [staysTotal, setStaysTotal] = useState<number>(0);
  const [staysHasMore, setStaysHasMore] = useState<boolean>(false);
  const [staysNextOffset, setStaysNextOffset] = useState<number>(0);
  const [staysLoading, setStaysLoading] = useState<boolean>(false);
  const [staysLoadingMore, setStaysLoadingMore] = useState<boolean>(false);
  const [staysError, setStaysError] = useState<string | null>(null);

  const staySearchAbortRef = useRef<AbortController | null>(null);
  const cachedDistanceItemsRef = useRef<StayItem[] | undefined>(undefined);
  const serverFetchedCountRef = useRef<number>(0);
  const hasInitialStaySearchRef = useRef<boolean>(false);
  const staySearchSeqRef = useRef<number>(0);
  const searchedViewportRef = useRef<MapViewport | null>(null);
  const staySearchQueryRef = useRef<StaySearchQuery>(INITIAL_STAY_SEARCH_QUERY);
  const staysRef = useRef<StayItem[]>([]);

  useEffect(() => {
    searchedViewportRef.current = searchedViewport;
  }, [searchedViewport]);

  useEffect(() => {
    staySearchQueryRef.current = staySearchQuery;
  }, [staySearchQuery]);

  useEffect(() => {
    staysRef.current = stays;
  }, [stays]);

  const [selectedStay, setSelectedStay] = useState<StayItem>(MOCK_STAYS[0]);
  const [staySelectionSource, setStaySelectionSource] = useState<SelectionSource>("other");
  const [selectedSpot, setSelectedSpot] = useState<ObservationSpot>(MOCK_SPOTS[0]);
  const [areaTab, setAreaTab] = useState<AreaTab>("stays");
  const [mapMarkerMode, setMapMarkerMode] = useState<AreaTab>("stays");

  const [publicObservations, setPublicObservations] = useState<ObservationItem[]>([]);
  const [obsTotal, setObsTotal] = useState<number>(0);
  const [obsHasMore, setObsHasMore] = useState<boolean>(false);
  const [obsLoading, setObsLoading] = useState<boolean>(false);
  const [obsLoadingMore, setObsLoadingMore] = useState<boolean>(false);
  const [obsError, setObsError] = useState<string | null>(null);
  const [obsSearchQuery, setObsSearchQuery] = useState<ObservationSearchQuery>(
    INITIAL_OBSERVATION_SEARCH_QUERY
  );
  const [obsSearchedViewport, setObsSearchedViewport] = useState<MapViewport | null>(null);
  const [obsMapMovedSinceSearch, setObsMapMovedSinceSearch] = useState<boolean>(false);

  const obsSearchAbortRef = useRef<AbortController | null>(null);
  const obsSearchSeqRef = useRef<number>(0);
  const obsSearchQueryRef = useRef<ObservationSearchQuery>(INITIAL_OBSERVATION_SEARCH_QUERY);
  const obsSearchedViewportRef = useRef<MapViewport | null>(null);
  const obsNextOffsetRef = useRef<number>(0);

  useEffect(() => {
    obsSearchQueryRef.current = obsSearchQuery;
  }, [obsSearchQuery]);

  useEffect(() => {
    obsSearchedViewportRef.current = obsSearchedViewport;
  }, [obsSearchedViewport]);

  const [myObservations, setMyObservations] = useState<ObservationItem[]>([]);
  const [loadingMyObservations, setLoadingMyObservations] = useState(false);
  const [myObservationsError, setMyObservationsError] = useState<string | null>(null);
  const [previewObservation, setPreviewObservation] = useState<ObservationItem | null>(null);
  const [loadingPreviewDetail, setLoadingPreviewDetail] = useState(false);
  const [previewDetailError, setPreviewDetailError] = useState<string | null>(null);
  const previewAbortRef = useRef<AbortController | null>(null);

  const [reviewDraft, setReviewDraft] = useState<ReviewDraft>(
    () => loadSavedDraft() || createFreshDraft()
  );
  const [submittingObservation, setSubmittingObservation] = useState(false);
  const [submitObservationError, setSubmitObservationError] = useState<string | null>(null);
  const [lastSubmittedObservation, setLastSubmittedObservation] = useState<ObservationItem | null>(
    null
  );

  const lastHeartbeatAtRef = useRef<number>(0);
  const lastTrackedRouteKeyRef = useRef<string | null>(null);
  const authCallbackTrackedRef = useRef<boolean>(false);

  const executeObservationSearch = useCallback(
    async (
      nextQuery: ObservationSearchQuery,
      targetViewport: MapViewport | null,
      mode: "reset" | "append"
    ) => {
      if (mode === "reset") {
        obsSearchAbortRef.current?.abort();
      }

      const controller = new AbortController();
      obsSearchAbortRef.current = controller;
      const seq = ++obsSearchSeqRef.current;

      if (mode === "reset") {
        setObsLoading(true);
        setObsError(null);
      } else {
        setObsLoadingMore(true);
      }

      const offset = mode === "reset" ? 0 : obsNextOffsetRef.current;

      try {
        const res = await fetchObservationSearchPage({
          query: nextQuery,
          viewport: targetViewport,
          offset,
          pageSize: OBSERVATION_PAGE_SIZE,
          signal: controller.signal,
        });

        if (controller.signal.aborted || seq !== obsSearchSeqRef.current) return;

        if (mode === "reset") {
          setPublicObservations(res.items);
          setObsSearchedViewport(nextQuery.scope === "viewport" ? targetViewport : null);
          setObsMapMovedSinceSearch(false);
        } else {
          setPublicObservations((prev) => mergeUniqueObservations(prev, res.items));
        }

        obsNextOffsetRef.current = res.nextOffset;
        setObsTotal(res.total);
        setObsHasMore(res.hasMore);
        setObsError(null);
      } catch (err) {
        if ((err as Error).name === "AbortError" || seq !== obsSearchSeqRef.current) return;
        const msg =
          err instanceof Error ? err.message : "공개 후기를 불러오는 중 오류가 발생했습니다.";
        setObsError(msg);
      } finally {
        if (seq === obsSearchSeqRef.current) {
          setObsLoading(false);
          setObsLoadingMore(false);
        }
      }
    },
    []
  );

  const loadPublicObservations = useCallback(async () => {
    await executeObservationSearch(
      obsSearchQueryRef.current,
      obsSearchedViewportRef.current,
      "reset"
    );
  }, [executeObservationSearch]);

  const loadMyObservations = useCallback(async () => {
    setLoadingMyObservations(true);
    setMyObservationsError(null);
    try {
      const res = await fetchObservations({ mine: true, status: "ALL", limit: 50 });
      setMyObservations(res.items);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setMyObservations([]);
      } else {
        setMyObservationsError(
          err instanceof Error ? err.message : "내 기록을 불러오지 못했습니다."
        );
      }
    } finally {
      setLoadingMyObservations(false);
    }
  }, []);

  // 앱 부팅 시 SDK 초기화(replaceState 전 스냅샷 사용) + OAuth 리다이렉트 쿼리 정리 + 세션 복원 + 공개 기록 로드
  useEffect(() => {
    initNoaSdk({
      apiBaseUrl: API_BASE_URL,
      environment: resolveNoaEnvironment(),
      initialPath: INITIAL_BOOT_PATH,
      initialSearch: INITIAL_BOOT_SEARCH,
      initialReferrer: INITIAL_BOOT_REFERRER,
      currentOrigin: INITIAL_BOOT_ORIGIN,
    });
    initLayerOpacity("light_pollution", 0.85);
    initLayerOpacity("cloud", 0.75);

    setAuthSessionLostHandler(() => {
      setNoaUserId(null);
      setUser(null);
      setUserBlogs([]);
      setAuthSession(null);
      setMyObservations([]);
    });

    const params = new URLSearchParams(INITIAL_BOOT_SEARCH);
    const bootAuthStatus = params.get("auth");
    const bootAuthError = params.get("auth_error") || params.get("error");
    if (params.has("auth") || params.has("auth_error") || params.has("next")) {
      window.history.replaceState({}, "", "/");
    }

    if ((bootAuthError || bootAuthStatus === "error") && !authCallbackTrackedRef.current) {
      authCallbackTrackedRef.current = true;
      trackAuthLoginResult({
        provider: "google",
        result: bootAuthError === "oauth_cancelled" ? "cancel" : "failure",
      });
    }

    const controller = new AbortController();
    fetchMe(controller.signal)
      .then((me) => {
        if (me.authenticated && me.user) {
          setNoaUserId(me.user.analyticsUserId ?? null);
          setUser(me.user);
          setUserBlogs(me.blogs || []);
          setAuthSession(me.session || null);
          lastHeartbeatAtRef.current = Date.now();
          loadMyObservations();
          if (bootAuthStatus === "ok" && !authCallbackTrackedRef.current) {
            authCallbackTrackedRef.current = true;
            if (me.user.analyticsUserId) {
              trackAuthLoginResult({ provider: "google", result: "success" });
            }
          }
        } else {
          setNoaUserId(null);
          setUser(null);
          setUserBlogs([]);
          setAuthSession(null);
          if (bootAuthStatus === "ok" && !authCallbackTrackedRef.current) {
            authCallbackTrackedRef.current = true;
            trackAuthLoginResult({ provider: "google", result: "failure" });
          }
        }
      })
      .catch(() => {
        setNoaUserId(null);
        setUser(null);
        setUserBlogs([]);
        setAuthSession(null);
      });

    loadPublicObservations();

    return () => {
      controller.abort();
      setAuthSessionLostHandler(null);
    };
  }, [loadMyObservations, loadPublicObservations]);

  useEffect(() => {
    if (route === "analytics") {
      flushCoalescersSync();
      return;
    }
    const pv = routeToNoaPageView(route, selectedStay.id);
    if (!pv) return;
    const viewKey = route === "stay-detail" ? `${route}:${selectedStay.id}` : route;
    if (lastTrackedRouteKeyRef.current === viewKey) return;
    lastTrackedRouteKeyRef.current = viewKey;
    trackPageView(pv);
  }, [route, selectedStay.id]);

  // 탭 복귀 시 활성 세션 heartbeat (5분 스로틀)
  useEffect(() => {
    if (!user) return;
    const handleVisibility = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastHeartbeatAtRef.current < HEARTBEAT_MIN_INTERVAL_MS) return;
      lastHeartbeatAtRef.current = now;
      sendSessionHeartbeat().catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          setNoaUserId(null);
          setUser(null);
          setUserBlogs([]);
          setAuthSession(null);
          setMyObservations([]);
        }
      });
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [user]);

  const handleNavigate = useCallback((next: AppRoute) => {
    if (next === "map") {
      setHasVisitedMap(true);
    }
    setRoute(next);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const handleGoogleLogin = useCallback(() => {
    persistDraftToStorage(reviewDraft, true);
    const nextPath = routeToPath(returnRouteAfterLogin || "map");
    window.location.href = getGoogleLoginUrl(nextPath);
  }, [reviewDraft, returnRouteAfterLogin]);

  const handleLogoutCurrent = useCallback(async () => {
    try {
      await logoutCurrent();
    } catch {
      // ignore network/already expired errors on logout
    } finally {
      setNoaUserId(null);
      setUser(null);
      setUserBlogs([]);
      setAuthSession(null);
      setMyObservations([]);
      handleNavigate("map");
    }
  }, [handleNavigate]);

  const handleLogoutAll = useCallback(async () => {
    try {
      await logoutAll();
    } catch {
      // ignore
    } finally {
      setNoaUserId(null);
      setUser(null);
      setUserBlogs([]);
      setAuthSession(null);
      setMyObservations([]);
      handleNavigate("map");
    }
  }, [handleNavigate]);

  const handleOpenStayDetail = useCallback(
    (stay: StayItem, source: SelectionSource = "other") => {
      setStaySelectionSource(source);
      setSelectedStay(stay);
      handleNavigate("stay-detail");
      fetchStayDetail(stay.id)
        .then((detail) => {
          setSelectedStay((prev) =>
            prev.id === detail.id
              ? { ...prev, ...detail, distanceKm: detail.distanceKm ?? prev.distanceKm }
              : prev
          );
        })
        .catch(() => {});
    },
    [handleNavigate]
  );

  const handleOpenSpotDetail = useCallback(
    (spot: ObservationSpot) => {
      setSelectedSpot(spot);
      handleNavigate("spot-detail");
    },
    [handleNavigate]
  );

  const handleOpenAreaList = useCallback(
    (tab: AreaTab) => {
      setAreaTab(tab);
      handleNavigate("area-list");
    },
    [handleNavigate]
  );

  const handleStartReviewForSpot = useCallback(
    (spot: ObservationSpot) => {
      setSelectedSpot(spot);
      const nextDraft = createFreshDraft({
        category: "observation",
        hasLocation: true,
        locationMode: "spot",
        spotId: spot.id,
        locationName: spot.name,
        regionShort: spot.regionShort,
        lat: spot.lat,
        lon: spot.lon,
      });
      setReviewDraft(nextDraft);
      persistDraftToStorage(nextDraft);
      setSubmitObservationError(null);
      handleNavigate("review-write");
    },
    [handleNavigate]
  );

  const handleStartReviewForStay = useCallback(
    (stay: StayItem) => {
      const numericStayId = /^\d+$/.test(String(stay.id)) ? Number(stay.id) : null;
      const nextDraft = createFreshDraft({
        category: "stay",
        hasLocation: true,
        locationMode: "coordinate",
        locationName: stay.title,
        regionShort: stay.regionTag || "",
        lat: stay.lat,
        lon: stay.lon,
        stayId: numericStayId,
        stayTitle: stay.title,
      });
      setReviewDraft(nextDraft);
      persistDraftToStorage(nextDraft);
      setSubmitObservationError(null);
      handleNavigate("review-write");
    },
    [handleNavigate]
  );

  const handlePatchDraft = useCallback((patch: Partial<ReviewDraft>) => {
    setReviewDraft((prev) => {
      const next = { ...prev, ...patch };
      persistDraftToStorage(next);
      return next;
    });
  }, []);

  const handleResetDraft = useCallback(() => {
    setReviewDraft((prev) => {
      prev.pendingFiles.forEach((p) => {
        if (p.previewUrl.startsWith("blob:")) URL.revokeObjectURL(p.previewUrl);
      });
      return createFreshDraft();
    });
    clearSavedDraft();
    setSubmitObservationError(null);
  }, []);

  const handleOpenObservationPreview = useCallback((item: ObservationItem) => {
    previewAbortRef.current?.abort();
    setPreviewObservation(item);
    setPreviewDetailError(null);

    if (!needsObservationDetail(item)) {
      setLoadingPreviewDetail(false);
      return;
    }

    const controller = new AbortController();
    previewAbortRef.current = controller;
    setLoadingPreviewDetail(true);

    fetchObservationDetail(item.id, controller.signal)
      .then((detail) => {
        if (controller.signal.aborted) return;
        setPreviewObservation((prev) => (prev && prev.id === detail.id ? detail : prev));
        setPublicObservations((prev) =>
          prev.map((obs) => (obs.id === detail.id ? detail : obs))
        );
        setLoadingPreviewDetail(false);
      })
      .catch((err) => {
        if ((err as Error).name === "AbortError" || controller.signal.aborted) return;
        setPreviewDetailError(
          err instanceof Error ? err.message : "후기 상세 내용을 불러오지 못했습니다."
        );
        setLoadingPreviewDetail(false);
      });
  }, []);

  const handleCloseObservationPreview = useCallback(() => {
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    setPreviewObservation(null);
    setLoadingPreviewDetail(false);
    setPreviewDetailError(null);
  }, []);

  const handleEditObservation = useCallback(
    async (item: ObservationItem) => {
      try {
        const detailed = await resolveObservationDetailForEdit(item);
        const nextDraft = createFreshDraft(buildEditDraftFields(detailed));
        setMyObservations((prev) =>
          prev.map((obs) => (obs.id === detailed.id ? detailed : obs))
        );
        setReviewDraft(nextDraft);
        setSubmitObservationError(null);
        handleNavigate("review-write");
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setNoaUserId(null);
          setUser(null);
          setReturnRouteAfterLogin("my-records");
          handleNavigate("login");
          return;
        }
        const msg =
          err instanceof Error
            ? err.message
            : "글 상세 정보를 불러오지 못해 수정 화면으로 이동할 수 없습니다.";
        setMyObservationsError(msg);
        throw err instanceof Error ? err : new Error(msg);
      }
    },
    [handleNavigate]
  );

  const handleSubmitObservation = useCallback(
    async (status: "PUBLISHED" | "DRAFT") => {
      if (submittingObservation) return;

      if (!user) {
        persistDraftToStorage(reviewDraft, true);
        setReturnRouteAfterLogin("review-write");
        setAuthError(null);
        handleNavigate("login");
        return;
      }

      setSubmittingObservation(true);
      setSubmitObservationError(null);

      const tags = reviewDraft.tagsText
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const observedStartAt = kstDateTimeToIso(
        reviewDraft.observedStartDate,
        reviewDraft.observedStartTime
      );
      const observedEndAt = reviewDraft.observedEndDate
        ? kstDateTimeToIso(
            reviewDraft.observedEndDate,
            reviewDraft.observedEndTime || reviewDraft.observedStartTime
          )
        : null;

      const commonPayload = {
        stayId: reviewDraft.stayId ?? null,
        title: reviewDraft.title.trim(),
        content: reviewDraft.content,
        category: reviewDraft.category,
        sourceBlogId: reviewDraft.sourceBlogId ?? null,
        externalUrl: reviewDraft.externalUrl.trim() || null,
        tags,
        equipmentInfo: reviewDraft.equipmentInfo.trim() || null,
        status,
        locationName: reviewDraft.hasLocation ? reviewDraft.locationName.trim() || null : null,
        lat: reviewDraft.hasLocation ? reviewDraft.lat : null,
        lon: reviewDraft.hasLocation ? reviewDraft.lon : null,
        regionTag: reviewDraft.hasLocation ? reviewDraft.regionShort || null : null,
        observedStartAt,
        observedEndAt,
        skyClarityScore: reviewDraft.skyClarityScore ?? null,
      };

      let savedLog: ObservationItem;
      try {
        if (reviewDraft.editingLogId) {
          savedLog = await updateObservation(reviewDraft.editingLogId, commonPayload);
        } else {
          savedLog = await createObservation({
            ...commonPayload,
            autoLinkClouds: reviewDraft.hasLocation,
          });
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          persistDraftToStorage(reviewDraft, true);
          setUser(null);
          setReturnRouteAfterLogin("review-write");
          handleNavigate("login");
          setSubmittingObservation(false);
          return;
        }
        setSubmitObservationError(
          err instanceof Error ? err.message : "글 저장 중 오류가 발생했습니다."
        );
        setSubmittingObservation(false);
        return;
      }

      // 수정 시 삭제 표시된 기존 미디어 제거
      if (reviewDraft.removedMediaIds.length > 0) {
        for (const mediaId of reviewDraft.removedMediaIds) {
          try {
            await deleteObservationMedia(savedLog.id, mediaId);
          } catch {
            // ignore already-deleted media
          }
        }
      }

      // 대표 사진(coverIndex)을 먼저 업로드한 뒤 나머지 순차 업로드
      const orderedPending = [...reviewDraft.pendingFiles];
      if (
        reviewDraft.coverIndex > 0 &&
        reviewDraft.coverIndex < orderedPending.length
      ) {
        const [coverItem] = orderedPending.splice(reviewDraft.coverIndex, 1);
        orderedPending.unshift(coverItem);
      }

      const uploadedMedia = [...(savedLog.media || [])];
      const remainingPending = [...orderedPending];
      for (const item of orderedPending) {
        try {
          const mediaItem = await uploadObservationMedia(savedLog.id, item.file);
          uploadedMedia.push(mediaItem);
          if (item.previewUrl.startsWith("blob:")) {
            URL.revokeObjectURL(item.previewUrl);
          }
          const idx = remainingPending.findIndex((p) => p.id === item.id);
          if (idx >= 0) remainingPending.splice(idx, 1);
        } catch (err) {
          // 본문은 저장되었으므로 중복 생성을 막기 위해 수정 모드로 전환
          setReviewDraft((prev) => ({
            ...prev,
            editingLogId: savedLog.id,
            existingMedia: uploadedMedia,
            removedMediaIds: [],
            pendingFiles: remainingPending,
            coverIndex: 0,
          }));
          setSubmitObservationError(
            err instanceof Error
              ? `글은 저장되었으나 사진 업로드 중 오류가 발생했습니다: ${err.message}`
              : "글은 저장되었으나 사진 업로드에 실패했습니다. 다시 시도해 주세요."
          );
          setSubmittingObservation(false);
          loadMyObservations();
          loadPublicObservations();
          return;
        }
      }

      const finalObservation: ObservationItem = {
        ...savedLog,
        media: uploadedMedia,
      };

      clearSavedDraft();
      setLastSubmittedObservation(finalObservation);
      setReviewDraft(createFreshDraft());
      setSubmittingObservation(false);
      await Promise.all([loadMyObservations(), loadPublicObservations()]);
      handleNavigate("review-complete");
    },
    [
      submittingObservation,
      user,
      reviewDraft,
      handleNavigate,
      loadMyObservations,
      loadPublicObservations,
    ]
  );

  const handleDeleteObservation = useCallback(
    async (logId: number) => {
      await deleteObservation(logId);
      setMyObservations((prev) => prev.filter((item) => item.id !== logId));
      setPublicObservations((prev) => {
        const next = prev.filter((item) => item.id !== logId);
        if (next.length !== prev.length) {
          setObsTotal((t) => Math.max(0, t - 1));
          obsNextOffsetRef.current = Math.max(0, obsNextOffsetRef.current - 1);
        }
        return next;
      });
    },
    []
  );

  const executeStaySearch = useCallback(
    async (
      nextQuery: StaySearchQuery,
      targetViewport: MapViewport | null,
      mode: "reset" | "append"
    ) => {
      if (mode === "reset") {
        staySearchAbortRef.current?.abort();
        cachedDistanceItemsRef.current = undefined;
        serverFetchedCountRef.current = 0;
      }

      const controller = new AbortController();
      staySearchAbortRef.current = controller;
      const seq = ++staySearchSeqRef.current;

      if (mode === "reset") {
        setStaysLoading(true);
        setStaysError(null);
      } else {
        setStaysLoadingMore(true);
      }

      const offset = mode === "reset" ? 0 : staysNextOffset;

      try {
        const res = await fetchStaySearchPage({
          query: nextQuery,
          viewport: targetViewport,
          offset,
          pageSize: STAY_PAGE_SIZE,
          cachedDistanceItems: mode === "append" ? cachedDistanceItemsRef.current : undefined,
          serverFetchedCount: mode === "append" ? serverFetchedCountRef.current : 0,
          knownTotal: mode === "append" ? staysTotal : 0,
          signal: controller.signal,
        });

        if (controller.signal.aborted || seq !== staySearchSeqRef.current) return;

        cachedDistanceItemsRef.current = res.cachedDistanceItems;
        serverFetchedCountRef.current = res.serverFetchedCount ?? 0;

        if (mode === "reset") {
          setStays(res.items);
          setSearchedViewport(targetViewport);
          setMapMovedSinceSearch(false);
        } else {
          setStays((prev) => mergeUniqueStays(prev, res.items));
        }

        setStaysTotal(res.total);
        setStaysHasMore(res.hasMore);
        setStaysNextOffset(res.nextOffset);
        setStaysError(null);
      } catch (err) {
        if ((err as Error).name === "AbortError" || seq !== staySearchSeqRef.current) return;
        const msg =
          err instanceof Error ? err.message : "숙소 목록을 불러오는 중 오류가 발생했습니다.";
        setStaysError(msg);
        if (mode === "reset" && staysRef.current.length === 0) {
          setStays(MOCK_STAYS);
          setStaysTotal(MOCK_STAYS.length);
          setStaysHasMore(false);
          setStaysNextOffset(MOCK_STAYS.length);
        }
      } finally {
        if (seq === staySearchSeqRef.current) {
          setStaysLoading(false);
          setStaysLoadingMore(false);
        }
      }
    },
    [staysNextOffset, staysTotal]
  );

  const handleViewportChange = useCallback(
    (vp: MapViewport) => {
      setMapViewport(vp);
      if (!hasInitialStaySearchRef.current && vp.bounds) {
        hasInitialStaySearchRef.current = true;
        void executeStaySearch(staySearchQueryRef.current, vp, "reset");
        return;
      }
      if (searchedViewportRef.current) {
        setMapMovedSinceSearch(
          hasViewportChangedSignificantly(vp, searchedViewportRef.current)
        );
      }
      if (obsSearchQueryRef.current.scope === "viewport" && obsSearchedViewportRef.current) {
        setObsMapMovedSinceSearch(
          hasViewportChangedSignificantly(vp, obsSearchedViewportRef.current)
        );
      }
    },
    [executeStaySearch]
  );

  const handleSearchCurrentMap = useCallback(() => {
    const nextQuery: StaySearchQuery = {
      ...staySearchQueryRef.current,
      scope: "viewport",
    };
    setStaySearchQuery(nextQuery);
    void executeStaySearch(nextQuery, mapViewport, "reset");
  }, [executeStaySearch, mapViewport]);

  const handleUpdateStaySearch = useCallback(
    (patch: Partial<StaySearchQuery>) => {
      const nextQuery: StaySearchQuery = {
        ...staySearchQueryRef.current,
        ...patch,
      };
      setStaySearchQuery(nextQuery);
      const targetViewport = searchedViewportRef.current ?? mapViewport;
      void executeStaySearch(nextQuery, targetViewport, "reset");
    },
    [executeStaySearch, mapViewport]
  );

  const handleLoadMoreStays = useCallback(() => {
    if (!staysHasMore || staysLoading || staysLoadingMore) return;
    const targetViewport = searchedViewportRef.current ?? mapViewport;
    void executeStaySearch(staySearchQueryRef.current, targetViewport, "append");
  }, [executeStaySearch, mapViewport, staysHasMore, staysLoading, staysLoadingMore]);

  const handleSearchCurrentMapObservations = useCallback(() => {
    const nextQuery: ObservationSearchQuery = {
      ...obsSearchQueryRef.current,
      scope: "viewport",
    };
    setObsSearchQuery(nextQuery);
    void executeObservationSearch(nextQuery, mapViewport, "reset");
  }, [executeObservationSearch, mapViewport]);

  const handleUpdateObservationSearch = useCallback(
    (patch: Partial<ObservationSearchQuery>) => {
      const nextQuery: ObservationSearchQuery = {
        ...obsSearchQueryRef.current,
        ...patch,
      };
      setObsSearchQuery(nextQuery);
      const targetViewport =
        nextQuery.scope === "viewport"
          ? (obsSearchedViewportRef.current ?? mapViewport)
          : null;
      void executeObservationSearch(nextQuery, targetViewport, "reset");
    },
    [executeObservationSearch, mapViewport]
  );

  const handleLoadMoreObservations = useCallback(() => {
    if (!obsHasMore || obsLoading || obsLoadingMore) return;
    const targetViewport =
      obsSearchQueryRef.current.scope === "viewport"
        ? (obsSearchedViewportRef.current ?? mapViewport)
        : null;
    void executeObservationSearch(obsSearchQueryRef.current, targetViewport, "append");
  }, [executeObservationSearch, mapViewport, obsHasMore, obsLoading, obsLoadingMore]);

  useEffect(() => {
    return () => {
      staySearchAbortRef.current?.abort();
      obsSearchAbortRef.current?.abort();
    };
  }, []);

  const isMapRoute = route === "map";
  const mappableObservationsCount = publicObservations.filter(isMappableObservation).length;

  return (
    <div
      className={`${
        isMapRoute ? "h-dvh overflow-hidden" : "min-h-dvh"
      } w-full bg-[#08101c] text-slate-100 flex flex-col`}
    >
      <TopNav
        route={route}
        user={user}
        onNavigate={(next) => {
          if (next === "login") {
            setReturnRouteAfterLogin(route === "login" ? "map" : route);
            setAuthError(null);
          }
          handleNavigate(next);
        }}
        onLogout={handleLogoutCurrent}
      />

      {hasVisitedMap && (
        <main
          className={
            isMapRoute ? "relative flex-1 min-h-0 w-full overflow-hidden" : "hidden"
          }
          aria-hidden={!isMapRoute}
        >
          <div className="absolute inset-0 w-full h-full">
            <NaverMap
              clientId={clientId}
              isVisible={isMapRoute}
              showOverlay={showOverlay}
              opacity={opacity}
              mapType={mapType}
              overlayType={overlayType}
              showCloudOverlay={showCloudOverlay}
              cloudOpacity={cloudOpacity}
              cloudImageUrl={cloudImageUrl}
              cloudBounds={cloudBounds}
              cloudTiles={cloudTiles}
              initialCenter={mapViewport.center}
              initialZoom={mapViewport.zoom}
              stays={stays}
              observations={publicObservations}
              markerMode={mapMarkerMode}
              onViewportChange={handleViewportChange}
              selectedStayId={selectedStay?.id ?? null}
              onSelectStay={(stay) => handleOpenStayDetail(stay, "map_marker")}
              onSelectObservation={handleOpenObservationPreview}
              onSelectSpot={handleOpenSpotDetail}
              onLightPollutionStatusChange={handleLightPollutionStatusChange}
            />
          </div>

          {/* 수동 지도 숙소 검색 트리거 / 관측 후기 마커 상태 표시 */}
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
            {mapMarkerMode === "stays" ? (
              <button
                type="button"
                disabled={staysLoading}
                onClick={handleSearchCurrentMap}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs md:text-[13px] transition cursor-pointer backdrop-blur-md border shadow-xl disabled:opacity-70 ${
                  mapMovedSinceSearch
                    ? "bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] font-bold border-[#7be2fb]"
                    : "bg-[#0f1826]/92 hover:bg-[#16263d] text-slate-100 font-semibold border-white/15"
                }`}
              >
                {staysLoading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    숙소 검색 중...
                  </>
                ) : mapMovedSinceSearch ? (
                  <>
                    <Search className="w-3.5 h-3.5" />
                    이 지도에서 숙소 검색
                  </>
                ) : (
                  <>
                    <Search className="w-3.5 h-3.5 text-[#62d9f7]" />
                    <span>현재 지도 다시 검색</span>
                    {staysTotal > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#16273d] text-[#7be2fb] text-[10px] font-mono">
                        {stays.length}/{staysTotal}
                      </span>
                    )}
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={obsLoading}
                onClick={handleSearchCurrentMapObservations}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs md:text-[13px] transition cursor-pointer backdrop-blur-md border shadow-xl disabled:opacity-70 ${
                  obsMapMovedSinceSearch
                    ? "bg-amber-400 hover:bg-amber-300 text-[#07131e] font-bold border-amber-300"
                    : "bg-[#0f1826]/92 hover:bg-[#1a2232] text-amber-200 font-semibold border-amber-400/35"
                }`}
              >
                {obsLoading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    후기 검색 중...
                  </>
                ) : obsMapMovedSinceSearch ? (
                  <>
                    <Search className="w-3.5 h-3.5" />
                    이 지도에서 후기 검색
                  </>
                ) : (
                  <>
                    <span className="text-amber-400">★</span>
                    <span>이 지도에서 후기 검색</span>
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-950/80 text-amber-300 text-[10px] font-mono">
                      지도 {mappableObservationsCount}/{obsTotal || publicObservations.length}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>

          <div className="md:absolute md:top-5 md:right-5 md:z-30">
            <MapControls
              showOverlay={showOverlay}
              onToggleOverlay={() => {
                const next = !showOverlay;
                setShowOverlay(next);
                trackMapLayerToggle({ layerType: "light_pollution", enabled: next });
              }}
              opacity={opacity}
              onChangeOpacity={(val) => {
                setOpacity(val);
                notifyOpacityChange("light_pollution", val);
              }}
              mapType={mapType}
              onChangeMapType={(nextType) => {
                if (nextType !== mapType) {
                  setMapType(nextType);
                  trackMapBaseTypeChange(nextType);
                }
              }}
              overlayType={overlayType}
              onChangeOverlayType={setOverlayType}
              isLightPollutionAvailable={isLightPollutionAvailable}
              showCloudOverlay={showCloudOverlay}
              onToggleCloudOverlay={() => {
                const next = !showCloudOverlay;
                setShowCloudOverlay(next);
                trackMapLayerToggle({
                  layerType: "cloud",
                  enabled: next,
                  dataTimestamp: activeCloudFrame?.observedAt ?? null,
                });
              }}
              cloudOpacity={cloudOpacity}
              onChangeCloudOpacity={(val) => {
                setCloudOpacity(val);
                notifyOpacityChange("cloud", val, activeCloudFrame?.observedAt ?? null);
              }}
              cloudObsTime={cloudObsTime}
              cloudCoveragePct={cloudCoveragePct}
              cloudFrameIndex={cloudFrameIndex}
              cloudFrameCount={cloudFrames.length}
              isCloudPlaying={isCloudPlaying}
              onToggleCloudPlay={() => setIsCloudPlaying((prev) => !prev)}
              onSelectCloudFrame={setCloudFrameIndex}
              onRefreshCloud={refreshSatellite}
              onToggleLegend={() => setIsLegendOpen((prev) => !prev)}
              isLegendOpen={isLegendOpen}
            />
          </div>

          <div className="md:absolute md:bottom-5 md:right-5 md:z-30">
            <AreaExplorePanel
              isVisible={isMapRoute}
              stays={stays}
              observations={publicObservations}
              activeTab={mapMarkerMode}
              onChangeActiveTab={setMapMarkerMode}
              mappableObservationsCount={mappableObservationsCount}
              totalStays={staysTotal}
              hasMoreStays={staysHasMore}
              loadingStays={staysLoading}
              loadingMoreStays={staysLoadingMore}
              staysError={staysError}
              searchState={staySearchQuery}
              onSearchStays={handleUpdateStaySearch}
              onLoadMoreStays={handleLoadMoreStays}
              totalObservations={obsTotal}
              hasMoreObservations={obsHasMore}
              loadingObservations={obsLoading}
              loadingMoreObservations={obsLoadingMore}
              obsError={obsError}
              obsSearchState={obsSearchQuery}
              onSearchObservations={handleUpdateObservationSearch}
              onLoadMoreObservations={handleLoadMoreObservations}
              onOpenStayDetail={(stay) => handleOpenStayDetail(stay, "list")}
              onOpenObservationDetail={handleOpenObservationPreview}
              onOpenAreaList={handleOpenAreaList}
            />
          </div>

          <LegendPanel isOpen={isLegendOpen} onClose={() => setIsLegendOpen(false)} />
        </main>
      )}

      {!isMapRoute && (
        <main className="flex-1 w-full">
          {route === "area-list" && (
            <AreaListPage
              activeTab={areaTab}
              onChangeTab={(nextTab) => {
                setAreaTab(nextTab);
                setMapMarkerMode(nextTab);
              }}
              stays={stays}
              observations={publicObservations}
              totalStays={staysTotal}
              hasMoreStays={staysHasMore}
              loadingStays={staysLoading}
              loadingMoreStays={staysLoadingMore}
              staysError={staysError}
              searchState={staySearchQuery}
              hasSearchedBounds={Boolean(searchedViewport?.bounds)}
              onSearchStays={handleUpdateStaySearch}
              onLoadMoreStays={handleLoadMoreStays}
              totalObservations={obsTotal}
              hasMoreObservations={obsHasMore}
              loadingObservations={obsLoading}
              loadingMoreObservations={obsLoadingMore}
              obsError={obsError}
              obsSearchState={obsSearchQuery}
              onSearchObservations={handleUpdateObservationSearch}
              onLoadMoreObservations={handleLoadMoreObservations}
              onSelectStay={(stay) => handleOpenStayDetail(stay, "list")}
              onSelectObservation={handleOpenObservationPreview}
              onBackToMap={() => handleNavigate("map")}
            />
          )}

          {route === "stay-detail" && (
            <StayDetailPage
              stay={selectedStay}
              nearbySpot={MOCK_SPOTS[0]}
              user={user}
              cloudCoveragePct={cloudCoveragePct}
              selectionSource={staySelectionSource}
              onOpenSpotDetail={handleOpenSpotDetail}
              onWriteDetailedObservationForStay={handleStartReviewForStay}
              onRequireLogin={() => {
                setReturnRouteAfterLogin("stay-detail");
                setAuthError(null);
                handleNavigate("login");
              }}
              onBackToMap={() => handleNavigate("map")}
            />
          )}

          {route === "spot-detail" && (
            <SpotDetailPage
              spot={selectedSpot}
              observations={publicObservations}
              onWriteReviewForSpot={handleStartReviewForSpot}
              onViewNearbyStays={() => handleOpenAreaList("stays")}
              onSelectObservation={handleOpenObservationPreview}
            />
          )}

          {route === "login" && (
            <LoginPage
              authError={authError}
              hasPendingDraft={Boolean(
                reviewDraft.title.trim() ||
                  reviewDraft.content.trim() ||
                  reviewDraft.hadUnsavedPhotosBeforeAuth
              )}
              onGoogleLogin={handleGoogleLogin}
              onContinueWithoutLogin={() => handleNavigate("map")}
            />
          )}

          {route === "profile" && (
            <ProfilePage
              user={user}
              blogs={userBlogs}
              currentSession={authSession}
              onProfileUpdated={(updatedUser) => {
                setUser(updatedUser);
              }}
              onBlogsUpdated={setUserBlogs}
              onGoLogin={() => {
                setReturnRouteAfterLogin("profile");
                setAuthError(null);
                handleNavigate("login");
              }}
              onLogoutCurrent={handleLogoutCurrent}
              onLogoutAll={handleLogoutAll}
              onSessionRevokedCurrent={() => {
                setNoaUserId(null);
                setUser(null);
                setUserBlogs([]);
                setAuthSession(null);
                setMyObservations([]);
                handleNavigate("map");
              }}
              onBackToRecords={() => handleNavigate("my-records")}
              onOpenAnalytics={() => handleNavigate("analytics")}
            />
          )}

          {route === "review-location" && (
            <ReviewLocationPage
              clientId={clientId}
              draft={reviewDraft}
              spots={MOCK_SPOTS}
              onChangeDraft={handlePatchDraft}
              onConfirm={() => handleNavigate("review-write")}
              onCancel={() => handleNavigate("review-write")}
            />
          )}

          {route === "review-write" && (
            <ReviewWritePage
              clientId={clientId}
              user={user}
              userBlogs={userBlogs}
              spots={MOCK_SPOTS}
              stays={stays}
              draft={reviewDraft}
              submitting={submittingObservation}
              submitError={submitObservationError}
              onChangeDraft={handlePatchDraft}
              onSubmit={handleSubmitObservation}
              onGoProfileBlogs={() => handleNavigate("profile")}
              onCancelEdit={() => {
                handleResetDraft();
                handleNavigate("my-records");
              }}
              onResetDraft={handleResetDraft}
            />
          )}

          {route === "review-complete" && (
            <ReviewCompletePage
              observation={lastSubmittedObservation}
              onViewMyRecords={() => handleNavigate("my-records")}
              onBackToMap={() => handleNavigate("map")}
              onWriteAnother={() => {
                handleResetDraft();
                handleNavigate("review-write");
              }}
            />
          )}

          {route === "guide" && (
            <GuidePage onExploreMap={() => handleNavigate("map")} />
          )}

          {route === "my-records" && (
            <MyRecordsPage
              observations={myObservations}
              loading={loadingMyObservations}
              error={myObservationsError}
              user={user}
              onRetry={loadMyObservations}
              onWriteReview={() => handleNavigate("review-write")}
              onEditObservation={handleEditObservation}
              onDeleteObservation={handleDeleteObservation}
              onGoLogin={() => {
                setReturnRouteAfterLogin("my-records");
                setAuthError(null);
                handleNavigate("login");
              }}
              onGoProfile={() => handleNavigate("profile")}
            />
          )}

          {route === "analytics" && (
            <AnalyticsDashboardPage
              user={user}
              onGoLogin={() => {
                setReturnRouteAfterLogin("analytics");
                setAuthError(null);
                handleNavigate("login");
              }}
              onBackToMap={() => handleNavigate("map")}
            />
          )}
        </main>
      )}

      {/* 공개 후기 상세 미리보기 모달 (지도 탐색 / 목록에서 클릭 시) */}
      {previewObservation && (
        <div
          onClick={handleCloseObservationPreview}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-[#0f1826] border border-white/12 overflow-hidden shadow-2xl max-h-[86vh] overflow-y-auto"
          >
            <div className="relative bg-[#0b1320]">
              {previewObservation.media && previewObservation.media.length > 0 ? (
                <div className="grid grid-cols-1 gap-1">
                  <img
                    src={previewObservation.media[0].url}
                    alt={previewObservation.title}
                    className="w-full h-52 object-cover"
                  />
                  {previewObservation.media.length > 1 && (
                    <div className="grid grid-cols-4 gap-1 p-1">
                      {previewObservation.media.slice(1).map((m) => (
                        <img
                          key={m.id}
                          src={m.url}
                          alt="첨부 사진"
                          className="w-full h-16 object-cover rounded"
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : previewObservation.coverMediaUrl ? (
                <div className="relative">
                  <img
                    src={previewObservation.coverMediaUrl}
                    alt={previewObservation.title}
                    className="w-full h-52 object-cover"
                  />
                  {loadingPreviewDetail && (
                    <span className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#0b1320]/85 text-[11px] text-[#7be2fb]">
                      전체 사진 불러오는 중...
                    </span>
                  )}
                </div>
              ) : loadingPreviewDetail ? (
                <div className="h-28 flex items-center justify-center text-xs text-[#7be2fb]">
                  상세 내용 불러오는 중...
                </div>
              ) : (
                <div className="h-24 flex items-center justify-center text-xs text-slate-500">
                  첨부 사진 없음
                </div>
              )}
              <button
                type="button"
                onClick={handleCloseObservationPreview}
                aria-label="모달 닫기"
                className="absolute top-3 right-3 p-1.5 rounded-lg bg-[#0b1320]/85 text-slate-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <span className="px-2 py-0.5 rounded bg-[#16273d] text-[#7be2fb] font-semibold">
                  {previewObservation.category
                    ? OBSERVATION_CATEGORY_LABELS[previewObservation.category]
                    : "후기"}
                </span>
                <span>
                  {previewObservation.locationName ||
                    previewObservation.regionTag ||
                    "자유 기록"}
                </span>
                <span>·</span>
                <span>{formatUtcToKst(previewObservation.observedStartAt)}</span>
                {previewObservation.author?.nickname && (
                  <>
                    <span>·</span>
                    <span className="text-slate-200 font-medium">
                      {previewObservation.author.nickname}
                    </span>
                  </>
                )}
              </div>

              <h3 className="text-lg font-bold text-white">{previewObservation.title}</h3>

              {loadingPreviewDetail && previewObservation.content === undefined ? (
                <p className="text-xs text-slate-400">본문을 불러오는 중...</p>
              ) : (
                previewObservation.content && renderSimpleMarkdown(previewObservation.content)
              )}

              {previewDetailError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-950/45 border border-rose-500/35 flex items-center justify-between gap-3"
                >
                  <p className="text-xs text-rose-200">{previewDetailError}</p>
                  <button
                    type="button"
                    onClick={() => handleOpenObservationPreview(previewObservation)}
                    className="px-2.5 py-1 rounded-lg bg-rose-900/70 text-[11px] font-semibold text-white cursor-pointer shrink-0"
                  >
                    다시 시도
                  </button>
                </div>
              )}

              {(previewObservation.externalUrl ||
                (previewObservation.author?.blogs &&
                  previewObservation.author.blogs.length > 0)) && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {previewObservation.externalUrl && (
                    <a
                      href={previewObservation.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#15253c] text-xs font-semibold text-[#7be2fb] border border-[#62d9f7]/30 hover:text-white"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      원문 블로그 보기
                    </a>
                  )}
                  {previewObservation.author?.blogs?.map((b) => (
                    <a
                      key={b.id}
                      href={b.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#142033] text-xs text-slate-300 border border-white/10 hover:text-white"
                    >
                      {b.label}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <MobileTabBar
        route={route}
        onNavigate={(next) => {
          if (next === "login") {
            setReturnRouteAfterLogin(route === "login" ? "map" : route);
            setAuthError(null);
          }
          handleNavigate(next);
        }}
      />

      <Analytics />
    </div>
  );
}

export default App;
