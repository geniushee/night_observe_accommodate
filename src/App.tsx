import { useState, useCallback, useEffect } from "react";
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
import { ReviewLocationPage } from "./components/Pages/ReviewLocationPage";
import { ReviewWritePage } from "./components/Pages/ReviewWritePage";
import { ReviewCompletePage } from "./components/Pages/ReviewCompletePage";
import { GuidePage } from "./components/Pages/GuidePage";
import { MyRecordsPage } from "./components/Pages/MyRecordsPage";
import {
  fetchSatelliteFrames,
  fetchSatelliteLatest,
  fetchSatelliteMeta,
  fetchStayDetail,
  type AssetTileItem,
  type SatelliteFrame,
} from "./utils/api";
import type { LayerBounds } from "./utils/mapLayerManager";
import type { StayItem } from "./types/stay";
import type {
  AppRoute,
  AreaTab,
  MockUser,
  ObservationReview,
  ObservationSpot,
  ReviewDraft,
} from "./types/mvp";
import {
  INITIAL_REVIEWS,
  MOCK_SPOTS,
  MOCK_STAYS,
} from "./data/mockData";

function createInitialDraft(spot: ObservationSpot): ReviewDraft {
  return {
    mode: "quick",
    locationMode: "spot",
    spotId: spot.id,
    spotName: spot.name,
    regionShort: spot.regionShort,
    lat: spot.lat,
    lon: spot.lon,
    mapPos: spot.mapPos,
    date: "2026.11.21",
    time: "22:10",
    title: "",
    oneLine: "",
    bodyText: "",
    imageUrl: "",
    extraBlocks: [],
  };
}

export function App() {
  const clientId = import.meta.env.VITE_NAVER_MAP_CLIENT_ID || "";

  // 네비게이션 및 사용자 상태
  const [route, setRoute] = useState<AppRoute>("map");
  const [returnRouteAfterLogin, setReturnRouteAfterLogin] = useState<AppRoute>("map");
  const [user, setUser] = useState<MockUser | null>(null);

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

  // 천리안 2A 구름 레이어 (현재 시각 기준 최근 1시간 · 10분 간격 6프레임 3초 간격 재생)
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

      // 3초 재생 시 깜빡임 최소화를 위해 프레임 타일 이미지 사전 로드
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

    // 1) 현재 시각 기준 1시간 범위(최대 6개, 10분 간격) 조회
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
        // 위성 수신 지연 등으로 최근 1시간 내 프레임이 비어 있으면 최신 6개 프레임으로 폴백
        return fetchSatelliteFrames({ area: "ea", limit: 6 }).then((latestRes) => {
          if (latestRes.frames.length > 0) {
            applyFrames(latestRes.frames);
          }
        });
      })
      .catch(() => {
        // frames API 실패 시 latest / meta 폴백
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
              .catch(() => {
                // 서버 미기동 상태에서는 조용히 대기
              });
          });
      });
  }, []);

  useEffect(() => {
    refreshSatellite();
    const timer = window.setInterval(refreshSatellite, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [refreshSatellite]);

  // 3초 간격으로 시간순(빠른 시각 -> 최신 시각) 자동 재생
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

  // 도메인 데이터 상태 (API 미구현 시 MVP 목업 사용)
  const [stays, setStays] = useState<StayItem[]>(MOCK_STAYS);
  const [reviews, setReviews] = useState<ObservationReview[]>(INITIAL_REVIEWS);
  const [selectedStay, setSelectedStay] = useState<StayItem>(MOCK_STAYS[0]);
  const [selectedSpot, setSelectedSpot] = useState<ObservationSpot>(MOCK_SPOTS[0]);
  const [areaTab, setAreaTab] = useState<AreaTab>("stays");
  const [reviewDraft, setReviewDraft] = useState<ReviewDraft>(() =>
    createInitialDraft(MOCK_SPOTS[0])
  );
  const [lastSubmittedSpotName, setLastSubmittedSpotName] = useState<string>(
    MOCK_SPOTS[0].name
  );

  // 화면 이동 헬퍼
  const handleNavigate = useCallback((next: AppRoute) => {
    setRoute(next);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const handleOpenStayDetail = useCallback(
    (stay: StayItem) => {
      setSelectedStay(stay);
      handleNavigate("stay-detail");
      // 백엔드 /api/stays/{stay_id} 상세 정보 동기화
      fetchStayDetail(stay.id)
        .then((detail) => {
          setSelectedStay((prev) => (prev.id === detail.id ? { ...prev, ...detail } : prev));
        })
        .catch(() => {
          // 목업 ID이거나 서버 미기동 시 기존 정보 유지
        });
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

  const handleOpenReviewDetail = useCallback(
    (review: ObservationReview) => {
      const spot = MOCK_SPOTS.find((s) => s.id === review.spotId) || MOCK_SPOTS[0];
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
      setReviewDraft(createInitialDraft(spot));
      if (!user) {
        setReturnRouteAfterLogin("review-write");
        handleNavigate("login");
        return;
      }
      handleNavigate("review-write");
    },
    [user, handleNavigate]
  );

  const handleLogin = useCallback(
    (provider: "google" | "naver") => {
      setUser({
        id: "user-mvp-1",
        name: provider === "naver" ? "별빛여행자" : "Starlight User",
        provider,
        email: provider === "naver" ? "stargazer@naver.com" : "stargazer@gmail.com",
      });
      handleNavigate(returnRouteAfterLogin || "map");
    },
    [returnRouteAfterLogin, handleNavigate]
  );

  const handleLogout = useCallback(() => {
    setUser(null);
  }, []);

  const handlePatchDraft = useCallback((patch: Partial<ReviewDraft>) => {
    setReviewDraft((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSubmitReview = useCallback(() => {
    const isQuick = reviewDraft.mode === "quick";
    const title = isQuick
      ? reviewDraft.oneLine.trim() || "오늘 밤하늘 한 줄 기록"
      : reviewDraft.title.trim() || "구름이 걷힌 뒤 만난 밤하늘";
    const summary = isQuick
      ? reviewDraft.oneLine.trim() || "맑은 밤하늘을 관측했어요."
      : reviewDraft.bodyText.trim() || "밤 10시쯤, 구름이 걷히고 별이 보이기 시작했어요.";

    const dateParts = reviewDraft.date.split(".");
    const shortDate =
      dateParts.length >= 3 ? `${dateParts[1]}.${dateParts[2]}` : "11.21";

    const spot =
      MOCK_SPOTS.find((s) => s.id === reviewDraft.spotId) || MOCK_SPOTS[0];

    const newReview: ObservationReview = {
      id: `rev-${Date.now()}`,
      spotId: spot.id,
      spotName: reviewDraft.spotName || spot.shortName,
      regionShort: spot.region.split(" ").pop() || "평창",
      mode: reviewDraft.mode,
      title,
      summary,
      contentBlocks:
        !isQuick
          ? [
              { type: "text", value: summary },
              ...reviewDraft.extraBlocks.filter((b) => b.value.trim().length > 0),
            ]
          : undefined,
      observedAt: `${reviewDraft.date} ${reviewDraft.time} KST`,
      shortDate,
      observationType: "맨눈 관측",
      fieldMemo: isQuick ? undefined : "직접 작성한 관측 기록입니다.",
      imageUrl: reviewDraft.imageUrl || "",
      isMine: true,
      weatherMeta: {
        cloudStatus: "미확인 (API 연동 예정)",
        lightPollution: spot.bortleName,
        temperature: "미확인",
      },
    };

    setReviews((prev) => [newReview, ...prev]);
    setLastSubmittedSpotName(reviewDraft.spotName || spot.name);
    setSelectedSpot(spot);
    setReviewDraft(createInitialDraft(spot));
    handleNavigate("review-complete");
  }, [reviewDraft, handleNavigate]);

  const handleUpdateTop10Stays = useCallback((fetched: StayItem[]) => {
    if (fetched.length > 0) {
      setStays(fetched);
    }
  }, []);

  const isMapRoute = route === "map";

  return (
    <div
      className={`${
        isMapRoute ? "h-dvh overflow-hidden" : "min-h-dvh"
      } w-full bg-[#08101c] text-slate-100 flex flex-col`}
    >
      {/* 공통 상단 헤더 */}
      <TopNav
        route={route}
        user={user}
        onNavigate={(next) => {
          if (next === "login") setReturnRouteAfterLogin(route);
          handleNavigate(next);
        }}
        onLogout={handleLogout}
      />

      {/* 메인 콘텐츠 영역 */}
      {isMapRoute ? (
        <main className="relative flex-1 min-h-0 w-full overflow-hidden">
          <div className="absolute inset-0 w-full h-full">
            <NaverMap
              clientId={clientId}
              showOverlay={showOverlay}
              opacity={opacity}
              mapType={mapType}
              overlayType={overlayType}
              showCloudOverlay={showCloudOverlay}
              cloudOpacity={cloudOpacity}
              cloudImageUrl={cloudImageUrl}
              cloudBounds={cloudBounds}
              cloudTiles={cloudTiles}
              onUpdateTop10Stays={handleUpdateTop10Stays}
              selectedStayId={selectedStay?.id ?? null}
              onSelectStay={handleOpenStayDetail}
              onSelectSpot={handleOpenSpotDetail}
              onLightPollutionStatusChange={handleLightPollutionStatusChange}
            />
          </div>

          {/* 데스크톱 우측 상단 레이어 컨트롤 / 모바일 상단 컴팩트 바 */}
          <div className="md:absolute md:top-5 md:right-5 md:z-30">
            <MapControls
              showOverlay={showOverlay}
              onToggleOverlay={() => setShowOverlay((prev) => !prev)}
              opacity={opacity}
              onChangeOpacity={setOpacity}
              mapType={mapType}
              onChangeMapType={setMapType}
              overlayType={overlayType}
              onChangeOverlayType={setOverlayType}
              isLightPollutionAvailable={isLightPollutionAvailable}
              showCloudOverlay={showCloudOverlay}
              onToggleCloudOverlay={() => setShowCloudOverlay((prev) => !prev)}
              cloudOpacity={cloudOpacity}
              onChangeCloudOpacity={setCloudOpacity}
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

          {/* 데스크톱 우측 하단 '이 지역 둘러보기' / 모바일 하단 플로팅 CTA 바 */}
          <div className="md:absolute md:bottom-5 md:right-5 md:z-30">
            <AreaExplorePanel
              stays={stays}
              reviews={reviews}
              onOpenStayDetail={handleOpenStayDetail}
              onOpenReviewDetail={handleOpenReviewDetail}
              onOpenAreaList={handleOpenAreaList}
            />
          </div>

          {/* 광공해 등급 범례 패널 */}
          <LegendPanel isOpen={isLegendOpen} onClose={() => setIsLegendOpen(false)} />
        </main>
      ) : (
        <main className="flex-1 w-full">
          {route === "area-list" && (
            <AreaListPage
              activeTab={areaTab}
              onChangeTab={setAreaTab}
              stays={stays}
              reviews={reviews}
              onSelectStay={handleOpenStayDetail}
              onSelectReview={handleOpenReviewDetail}
              onBackToMap={() => handleNavigate("map")}
            />
          )}

          {route === "stay-detail" && (
            <StayDetailPage
              stay={selectedStay}
              nearbySpot={MOCK_SPOTS[0]}
              cloudCoveragePct={cloudCoveragePct}
              onOpenSpotDetail={handleOpenSpotDetail}
              onBackToMap={() => handleNavigate("map")}
            />
          )}

          {route === "spot-detail" && (
            <SpotDetailPage
              spot={selectedSpot}
              reviews={reviews}
              onWriteReviewForSpot={handleStartReviewForSpot}
              onViewNearbyStays={() => handleOpenAreaList("stays")}
            />
          )}

          {route === "login" && (
            <LoginPage
              onLogin={handleLogin}
              onContinueWithoutLogin={() => handleNavigate("map")}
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
              draft={reviewDraft}
              onChangeDraft={handlePatchDraft}
              onChangeLocation={() => handleNavigate("review-location")}
              onSubmit={handleSubmitReview}
            />
          )}

          {route === "review-complete" && (
            <ReviewCompletePage
              spotName={lastSubmittedSpotName}
              onViewSpotReviews={() => handleNavigate("spot-detail")}
              onViewMyRecords={() => handleNavigate("my-records")}
            />
          )}

          {route === "guide" && (
            <GuidePage onExploreMap={() => handleNavigate("map")} />
          )}

          {route === "my-records" && (
            <MyRecordsPage
              reviews={reviews}
              user={user}
              onWriteReview={() => handleNavigate("review-write")}
              onGoLogin={() => {
                setReturnRouteAfterLogin("my-records");
                handleNavigate("login");
              }}
              onLogout={handleLogout}
            />
          )}
        </main>
      )}

      {/* 모바일 하단 탭바 */}
      <MobileTabBar route={route} onNavigate={handleNavigate} />

      {/* Vercel Web Analytics */}
      <Analytics />
    </div>
  );
}

export default App;
