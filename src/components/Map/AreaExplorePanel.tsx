import React, { useEffect, useRef, useState } from "react";
import type { StayItem } from "../../types/stay";
import {
  OBSERVATION_CATEGORY_LABELS,
  type AreaTab,
  type ObservationItem,
} from "../../types/mvp";
import { formatUtcToKst } from "../../utils/api";
import {
  formatBortleShort,
  getBortleMeta,
  getStayBortleGrade,
} from "../../utils/lightPollution";
import type { StaySearchQuery, StaySortMode } from "../../utils/staySearch";
import type { ObservationSearchQuery } from "../../utils/observationSearch";
import { Search } from "lucide-react";

interface AreaExplorePanelProps {
  isVisible?: boolean;
  stays: StayItem[];
  observations: ObservationItem[];
  activeTab?: AreaTab;
  onChangeActiveTab?: (tab: AreaTab) => void;
  mappableObservationsCount?: number;
  onOpenStayDetail: (stay: StayItem) => void;
  onOpenObservationDetail: (obs: ObservationItem) => void;
  onOpenAreaList: (tab: AreaTab) => void;
  totalStays?: number;
  hasMoreStays?: boolean;
  loadingStays?: boolean;
  loadingMoreStays?: boolean;
  staysError?: string | null;
  searchState?: StaySearchQuery;
  onSearchStays?: (patch: Partial<StaySearchQuery>) => void;
  onLoadMoreStays?: () => void;
  totalObservations?: number;
  hasMoreObservations?: boolean;
  loadingObservations?: boolean;
  loadingMoreObservations?: boolean;
  obsError?: string | null;
  obsSearchState?: ObservationSearchQuery;
  onSearchObservations?: (patch: Partial<ObservationSearchQuery>) => void;
  onLoadMoreObservations?: () => void;
}

export const AreaExplorePanel: React.FC<AreaExplorePanelProps> = ({
  isVisible = true,
  stays,
  observations,
  activeTab: controlledActiveTab,
  onChangeActiveTab,
  mappableObservationsCount,
  onOpenStayDetail,
  onOpenObservationDetail,
  onOpenAreaList,
  totalStays,
  hasMoreStays = false,
  loadingStays = false,
  loadingMoreStays = false,
  staysError = null,
  searchState,
  onSearchStays,
  onLoadMoreStays,
  totalObservations,
  hasMoreObservations = false,
  loadingObservations = false,
  loadingMoreObservations = false,
  obsError = null,
  obsSearchState,
  onSearchObservations,
  onLoadMoreObservations,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [localActiveTab, setLocalActiveTab] = useState<AreaTab>("stays");
  const activeTab: AreaTab = controlledActiveTab ?? localActiveTab;
  const [failedImageIds, setFailedImageIds] = useState<Set<string>>(() => new Set());
  const [keywordInput, setKeywordInput] = useState(searchState?.q ?? "");

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const savedScrollTopRef = useRef<number>(0);

  const obsScrollContainerRef = useRef<HTMLDivElement | null>(null);
  const obsSentinelRef = useRef<HTMLDivElement | null>(null);
  const savedObsScrollTopRef = useRef<number>(0);

  useEffect(() => {
    setKeywordInput(searchState?.q ?? "");
  }, [searchState?.q]);

  // 상세/목록에서 지도로 복귀 시 패널 스크롤 위치 복원
  useEffect(() => {
    if (!isVisible || !expanded) return;
    const rafId = window.requestAnimationFrame(() => {
      if (activeTab === "stays" && scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = savedScrollTopRef.current;
      } else if (activeTab === "reviews" && obsScrollContainerRef.current) {
        obsScrollContainerRef.current.scrollTop = savedObsScrollTopRef.current;
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [isVisible, expanded, activeTab]);

  // 숙소 스크롤 하단 도달 시 자동으로 다음 페이지 로드
  useEffect(() => {
    if (
      !expanded ||
      activeTab !== "stays" ||
      !hasMoreStays ||
      loadingStays ||
      loadingMoreStays ||
      !onLoadMoreStays ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onLoadMoreStays();
        }
      },
      {
        root: scrollContainerRef.current,
        rootMargin: "120px",
      }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [expanded, activeTab, hasMoreStays, loadingStays, loadingMoreStays, onLoadMoreStays]);

  // 후기 스크롤 하단 도달 시 자동으로 다음 페이지 로드
  useEffect(() => {
    if (
      !expanded ||
      activeTab !== "reviews" ||
      !hasMoreObservations ||
      loadingObservations ||
      loadingMoreObservations ||
      !onLoadMoreObservations ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }
    const sentinel = obsSentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onLoadMoreObservations();
        }
      },
      {
        root: obsScrollContainerRef.current,
        rootMargin: "120px",
      }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    expanded,
    activeTab,
    hasMoreObservations,
    loadingObservations,
    loadingMoreObservations,
    onLoadMoreObservations,
  ]);

  const markImageFailed = (stayId: string) => {
    setFailedImageIds((prev) => {
      if (prev.has(stayId)) return prev;
      const next = new Set(prev);
      next.add(stayId);
      return next;
    });
  };

  const resolvedTotal = totalStays ?? stays.length;
  const resolvedObsTotal = totalObservations ?? observations.length;
  const mappedObsCount =
    mappableObservationsCount ??
    observations.filter(
      (o) =>
        typeof o.lat === "number" &&
        Number.isFinite(o.lat) &&
        typeof o.lon === "number" &&
        Number.isFinite(o.lon) &&
        !(o.lat === 0 && o.lon === 0)
    ).length;
  const activeSort: StaySortMode = searchState?.sort ?? "distance_asc";
  const activeMaxBortle = searchState?.maxBortle;

  const updateActiveTab = (tab: AreaTab) => {
    if (onChangeActiveTab) {
      onChangeActiveTab(tab);
    } else {
      setLocalActiveTab(tab);
    }
  };

  const handleSelectTab = (tab: AreaTab) => {
    updateActiveTab(tab);
    setExpanded(true);
  };

  const handleMobileModeButtonClick = (tab: AreaTab) => {
    if (activeTab === tab) {
      onOpenAreaList(tab);
    } else {
      updateActiveTab(tab);
    }
  };

  const handleSubmitKeyword = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchStays?.({ q: keywordInput.trim() });
  };

  return (
    <>
      {/* 데스크톱 우측 하단 '이 지역 둘러보기' 카드 */}
      <div
        className={`hidden md:block bg-[#0f1826]/94 text-slate-100 p-4 rounded-2xl backdrop-blur-md border border-white/[0.09] shadow-2xl transition-all duration-200 ${
          expanded ? "w-[340px]" : "w-[264px]"
        }`}
      >
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="font-semibold text-[13px] text-white">이 지역 둘러보기</h3>
          {expanded && (
            <button
              onClick={() => setExpanded(false)}
              className="text-[11px] text-slate-400 hover:text-slate-200 transition cursor-pointer"
            >
              접기
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={() => handleSelectTab("stays")}
            className={`py-1.5 text-xs rounded-lg font-medium transition cursor-pointer ${
              expanded && activeTab === "stays"
                ? "bg-[#162b42] text-[#7be2fb] border border-[#67d7f7]/35"
                : "bg-[#141f30] text-slate-300 border border-white/[0.06] hover:text-white"
            }`}
          >
            주변 숙소{resolvedTotal > 0 ? ` (${resolvedTotal})` : ""}
          </button>
          <button
            onClick={() => handleSelectTab("reviews")}
            className={`py-1.5 text-xs rounded-lg font-medium transition cursor-pointer ${
              expanded && activeTab === "reviews"
                ? "bg-amber-950/70 text-amber-300 border border-amber-400/40"
                : "bg-[#141f30] text-slate-300 border border-white/[0.06] hover:text-white"
            }`}
          >
            관측 후기{resolvedObsTotal > 0 ? ` (${resolvedObsTotal})` : ""}
          </button>
        </div>

        {expanded && (
          <div className="mt-3 pt-3 border-t border-white/[0.08] space-y-2.5">
            {activeTab === "stays" && (
              <>
                {onSearchStays && (
                  <div className="space-y-2">
                    <form onSubmit={handleSubmitKeyword} className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={keywordInput}
                        onChange={(e) => setKeywordInput(e.target.value)}
                        placeholder="숙소명 · 주소 검색 (Enter)"
                        className="w-full pl-8 pr-12 py-1.5 rounded-lg bg-[#0b1320] text-xs text-white placeholder:text-slate-500 border border-white/10 focus:outline-none focus:border-[#62d9f7]"
                      />
                      <button
                        type="submit"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded bg-[#162b42] hover:bg-[#1e3957] text-[10px] font-semibold text-[#7be2fb] cursor-pointer"
                      >
                        검색
                      </button>
                    </form>

                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1">
                        {(
                          [
                            { id: "distance_asc", label: "가까운 순" },
                            { id: "bortle_asc", label: "광공해 낮은 순" },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onSearchStays({ sort: opt.id })}
                            className={`px-2 py-1 rounded-md text-[10px] font-semibold border transition cursor-pointer ${
                              activeSort === opt.id
                                ? "bg-[#162b42] text-[#7be2fb] border-[#67d7f7]/40"
                                : "bg-[#0b1320] text-slate-400 border-white/10 hover:text-slate-200"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        {([undefined, 4, 5, 6] as const).map((level) => (
                          <button
                            key={level ?? "all"}
                            type="button"
                            onClick={() => onSearchStays({ maxBortle: level })}
                            className={`px-1.5 py-1 rounded-md text-[10px] font-semibold border transition cursor-pointer ${
                              activeMaxBortle === level
                                ? "bg-[#162b42] text-[#7be2fb] border-[#67d7f7]/40"
                                : "bg-[#0b1320] text-slate-400 border-white/10 hover:text-slate-200"
                            }`}
                          >
                            {level === undefined ? "전체" : `≤${level}`}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    {loadingStays
                      ? "숙소 검색 중..."
                      : `총 ${resolvedTotal}건 중 ${stays.length}건 표시`}
                  </span>
                  {searchState?.scope && (
                    <span className="text-[10px] text-slate-500">
                      {searchState.scope === "viewport" ? "선택 지도 범위" : "전국 전체"}
                    </span>
                  )}
                </div>

                {staysError && <p className="text-[11px] text-rose-300">{staysError}</p>}

                {loadingStays && stays.length === 0 ? (
                  <div className="p-4 rounded-xl bg-[#142033] border border-white/[0.07] text-center text-xs text-slate-400">
                    숙소를 불러오는 중...
                  </div>
                ) : stays.length === 0 ? (
                  <div className="p-4 rounded-xl bg-[#142033] border border-white/[0.07] text-center space-y-2">
                    <p className="text-xs text-slate-400">조건에 맞는 숙소가 없어요.</p>
                    {onSearchStays && searchState?.scope === "viewport" && (
                      <button
                        type="button"
                        onClick={() => onSearchStays({ scope: "all" })}
                        className="px-2.5 py-1 rounded-lg bg-[#162b42] text-[#7be2fb] text-[11px] font-semibold border border-[#67d7f7]/30 cursor-pointer"
                      >
                        전국 전체에서 검색
                      </button>
                    )}
                  </div>
                ) : (
                  <div
                    ref={scrollContainerRef}
                    onScroll={(e) => {
                      savedScrollTopRef.current = e.currentTarget.scrollTop;
                    }}
                    className="max-h-[44vh] overflow-y-auto pr-1 space-y-2"
                  >
                    {stays.map((stay) => {
                      const imgUrl = stay.firstImage || stay.firstimage || "";
                      const showImg = Boolean(imgUrl) && !failedImageIds.has(stay.id);
                      const bortleGrade = getStayBortleGrade(stay);
                      const bortleMeta = getBortleMeta(bortleGrade, stay.lpValue);
                      const bortleShort = formatBortleShort(stay);

                      return (
                        <div
                          key={stay.id}
                          onClick={() => onOpenStayDetail(stay)}
                          className="p-2.5 rounded-xl bg-[#142033] border border-white/[0.07] hover:border-[#67d7f7]/40 transition cursor-pointer flex items-center gap-2.5"
                        >
                          {showImg ? (
                            <img
                              src={imgUrl}
                              alt={stay.title}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={() => markImageFailed(stay.id)}
                              className="w-16 h-14 rounded-lg object-cover border border-white/10 shrink-0"
                            />
                          ) : (
                            <div className="w-16 h-14 rounded-lg bg-[#0b1320] border border-white/10 shrink-0 flex items-center justify-center text-[10px] text-slate-500">
                              사진 없음
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-white line-clamp-1">
                              {stay.title}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px]">
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-semibold ${bortleMeta.badgeClass}`}
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{
                                    backgroundColor: bortleMeta.swatchHex,
                                    border: bortleMeta.swatchBorder
                                      ? `1px solid ${bortleMeta.swatchBorder}`
                                      : undefined,
                                  }}
                                />
                                {bortleShort}
                              </span>
                              {stay.skyScore !== null && stay.skyScore !== undefined && (
                                <span className="px-1.5 py-0.5 rounded bg-[#16273d] text-[#7be2fb] font-semibold">
                                  밤하늘 {Math.round(stay.skyScore)}점
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-slate-400 mt-1 truncate">
                              {stay.regionTag || "기타 지역"}
                              {stay.distanceKm !== undefined ? ` · ${stay.distanceKm} km` : ""}
                            </p>
                          </div>
                        </div>
                      );
                    })}

                    <div ref={sentinelRef} className="pt-1 text-center">
                      {loadingMoreStays ? (
                        <p className="text-[11px] text-[#7be2fb] py-1">불러오는 중...</p>
                      ) : hasMoreStays && onLoadMoreStays ? (
                        <button
                          type="button"
                          onClick={onLoadMoreStays}
                          className="w-full py-1.5 rounded-lg bg-[#142033] hover:bg-[#1a2b44] text-[11px] font-semibold text-[#7be2fb] border border-[#67d7f7]/25 transition cursor-pointer"
                        >
                          더 불러오기
                        </button>
                      ) : (
                        <p className="text-[10px] text-slate-500 py-1">
                          모든 숙소를 불러왔습니다.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <button
                  onClick={() => onOpenAreaList("stays")}
                  className="w-full py-2.5 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs font-bold transition cursor-pointer"
                >
                  숙소 목록 전체 보기
                </button>
              </>
            )}

            {activeTab === "reviews" && (
              <>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    {loadingObservations
                      ? "후기 검색 중..."
                      : `총 ${resolvedObsTotal}건 (지도 표시 ${mappedObsCount}건)`}
                  </span>
                  {obsSearchState?.scope && (
                    <span className="text-[10px] text-amber-300/90">
                      {obsSearchState.scope === "viewport" ? "선택 지도 범위" : "전국 전체"}
                    </span>
                  )}
                </div>

                {obsError && <p className="text-[11px] text-rose-300">{obsError}</p>}

                {loadingObservations && observations.length === 0 ? (
                  <div className="p-4 rounded-xl bg-[#142033] border border-white/[0.07] text-center text-xs text-slate-400">
                    후기를 불러오는 중...
                  </div>
                ) : observations.length > 0 ? (
                  <div
                    ref={obsScrollContainerRef}
                    onScroll={(e) => {
                      savedObsScrollTopRef.current = e.currentTarget.scrollTop;
                    }}
                    className="max-h-[44vh] overflow-y-auto pr-1 space-y-2"
                  >
                    {observations.map((obs) => {
                      const coverUrl = obs.media?.[0]?.url || obs.coverMediaUrl || "";
                      const photoCount = Math.max(obs.media?.length || 0, obs.mediaCount || 0);
                      const hasCoords =
                        typeof obs.lat === "number" &&
                        Number.isFinite(obs.lat) &&
                        typeof obs.lon === "number" &&
                        Number.isFinite(obs.lon) &&
                        !(obs.lat === 0 && obs.lon === 0);
                      const catLabel = obs.category
                        ? OBSERVATION_CATEGORY_LABELS[obs.category]
                        : "후기";

                      return (
                        <div
                          key={obs.id}
                          onClick={() => onOpenObservationDetail(obs)}
                          className="p-2.5 rounded-xl bg-[#142033] border border-white/[0.07] hover:border-amber-400/45 transition cursor-pointer flex items-center gap-2.5"
                        >
                          {coverUrl ? (
                            <div className="relative w-16 h-14 shrink-0 overflow-hidden rounded-lg bg-[#0b1320]">
                              <img
                                src={coverUrl}
                                alt={obs.title}
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                              {photoCount > 1 && (
                                <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/75 text-[9px] text-white font-semibold">
                                  +{photoCount - 1}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="w-16 h-14 rounded-lg bg-[#0b1320] border border-white/10 shrink-0 flex items-center justify-center text-[10px] text-slate-500">
                              {catLabel}
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-white line-clamp-1">
                              {obs.title}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px]">
                              <span
                                className={`px-1.5 py-0.5 rounded border font-semibold ${
                                  hasCoords
                                    ? "bg-amber-950/70 text-amber-300 border-amber-400/35"
                                    : "bg-slate-800/80 text-slate-400 border-white/10"
                                }`}
                              >
                                {hasCoords ? "지도 표시" : "위치 미지정"}
                              </span>
                              {obs.bortleSnapshot && (
                                <span className="px-1.5 py-0.5 rounded bg-[#16273d] text-[#7be2fb] font-semibold">
                                  Bortle {obs.bortleSnapshot}
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-slate-400 mt-1 truncate">
                              {obs.locationName || obs.regionTag || "자유 기록"} ·{" "}
                              {formatUtcToKst(obs.observedStartAt)}
                            </p>
                          </div>
                        </div>
                      );
                    })}

                    <div ref={obsSentinelRef} className="pt-1 text-center">
                      {loadingMoreObservations ? (
                        <p className="text-[11px] text-amber-300 py-1">불러오는 중...</p>
                      ) : hasMoreObservations && onLoadMoreObservations ? (
                        <button
                          type="button"
                          onClick={onLoadMoreObservations}
                          className="w-full py-1.5 rounded-lg bg-[#142033] hover:bg-[#1a2b44] text-[11px] font-semibold text-amber-300 border border-amber-400/30 transition cursor-pointer"
                        >
                          더 불러오기
                        </button>
                      ) : (
                        <p className="text-[10px] text-slate-500 py-1">
                          모든 후기를 불러왔습니다.
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-[#142033] border border-white/[0.07] text-center space-y-2">
                    <p className="text-[11px] text-slate-400">
                      {obsSearchState?.scope === "viewport"
                        ? "이 지도 범위에 등록된 후기가 없어요."
                        : "아직 공개 후기가 없어요."}
                    </p>
                    {onSearchObservations && obsSearchState?.scope === "viewport" && (
                      <button
                        type="button"
                        onClick={() => onSearchObservations({ scope: "all" })}
                        className="px-2.5 py-1 rounded-lg bg-amber-950/70 text-amber-300 text-[11px] font-semibold border border-amber-400/35 cursor-pointer"
                      >
                        전국 전체 후기 보기
                      </button>
                    )}
                  </div>
                )}
                <button
                  onClick={() => onOpenAreaList("reviews")}
                  className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#07131e] text-xs font-bold transition cursor-pointer"
                >
                  관측 후기 전체 보기
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* 모바일 하단 플로팅 CTA 바 (1탭: 지도 마커 전환 & 강조, 강조 상태에서 2탭: 목록 이동) */}
      <div className="md:hidden fixed bottom-16 left-3 right-3 z-30">
        <div className="bg-[#0f1826]/95 backdrop-blur-md border border-white/[0.09] rounded-2xl p-2 shadow-2xl grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={activeTab === "stays"}
            onClick={() => handleMobileModeButtonClick("stays")}
            className={`py-2.5 rounded-xl text-xs transition cursor-pointer ${
              activeTab === "stays"
                ? "bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] font-bold"
                : "bg-[#152236] hover:bg-[#1c2d47] text-slate-200 font-semibold border border-white/10"
            }`}
          >
            {activeTab === "stays" ? "숙소 목록 보기" : "숙소"}
            {resolvedTotal > 0 ? ` (${resolvedTotal})` : ""}
          </button>
          <button
            type="button"
            aria-pressed={activeTab === "reviews"}
            onClick={() => handleMobileModeButtonClick("reviews")}
            className={`py-2.5 rounded-xl text-xs transition cursor-pointer ${
              activeTab === "reviews"
                ? "bg-amber-400 hover:bg-amber-300 text-[#07131e] font-bold"
                : "bg-[#152236] hover:bg-[#1c2d47] text-slate-200 font-semibold border border-white/10"
            }`}
          >
            {activeTab === "reviews" ? "후기 목록 보기" : "후기"}
            {resolvedObsTotal > 0 ? ` (${resolvedObsTotal})` : ""}
          </button>
        </div>
      </div>
    </>
  );
};
