import React, { useEffect, useRef, useState } from "react";
import type { StayItem } from "../../types/stay";
import {
  OBSERVATION_CATEGORY_LABELS,
  type AreaTab,
  type ObservationCategory,
  type ObservationItem,
} from "../../types/mvp";
import { fetchStaysList, formatUtcToKst } from "../../utils/api";
import {
  formatBortleShort,
  getBortleMeta,
  getStayBortleGrade,
  isValidLpValue,
} from "../../utils/lightPollution";
import {
  mergeUniqueStays,
  STAY_PAGE_SIZE,
  type StaySearchQuery,
  type StaySortMode,
} from "../../utils/staySearch";
import type { ObservationSearchQuery } from "../../utils/observationSearch";
import { ChevronRight, ExternalLink, Search } from "lucide-react";

const OBSERVATION_CATEGORY_FILTER_OPTIONS: {
  id: ObservationCategory | undefined;
  label: string;
}[] = [
  { id: undefined, label: "전체" },
  { id: "observation", label: OBSERVATION_CATEGORY_LABELS.observation },
  { id: "stay", label: OBSERVATION_CATEGORY_LABELS.stay },
  { id: "travel", label: OBSERVATION_CATEGORY_LABELS.travel },
  { id: "photo", label: OBSERVATION_CATEGORY_LABELS.photo },
  { id: "general", label: OBSERVATION_CATEGORY_LABELS.general },
];

interface AreaListPageProps {
  activeTab: AreaTab;
  onChangeTab: (tab: AreaTab) => void;
  stays: StayItem[];
  observations: ObservationItem[];
  onSelectStay: (stay: StayItem) => void;
  onSelectObservation: (obs: ObservationItem) => void;
  onBackToMap: () => void;
  totalStays?: number;
  hasMoreStays?: boolean;
  loadingStays?: boolean;
  loadingMoreStays?: boolean;
  staysError?: string | null;
  searchState?: StaySearchQuery;
  hasSearchedBounds?: boolean;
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

export const AreaListPage: React.FC<AreaListPageProps> = ({
  activeTab,
  onChangeTab,
  stays,
  observations,
  onSelectStay,
  onSelectObservation,
  onBackToMap,
  totalStays,
  hasMoreStays = false,
  loadingStays = false,
  loadingMoreStays = false,
  staysError = null,
  searchState,
  hasSearchedBounds = false,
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
  const isControlled = Boolean(onSearchStays);

  // Controlled mode text input (debounced to onSearchStays)
  const [controlledQueryInput, setControlledQueryInput] = useState(searchState?.q ?? "");
  const isFirstControlledRender = useRef(true);

  useEffect(() => {
    setControlledQueryInput(searchState?.q ?? "");
  }, [searchState?.q]);

  useEffect(() => {
    if (!isControlled || !onSearchStays) return;
    if (isFirstControlledRender.current) {
      isFirstControlledRender.current = false;
      return;
    }
    const trimmed = controlledQueryInput.trim();
    if (trimmed === (searchState?.q ?? "").trim()) return;
    const timer = window.setTimeout(() => {
      onSearchStays({ q: trimmed });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [controlledQueryInput, isControlled, onSearchStays, searchState?.q]);

  // Standalone fallback state (when rendered without App-level search controller)
  const [localQuery, setLocalQuery] = useState("");
  const [localMaxBortle, setLocalMaxBortle] = useState<number | undefined>(undefined);
  const [localSort, setLocalSort] = useState<StaySortMode>("bortle_asc");
  const [searchedStays, setSearchedStays] = useState<StayItem[] | null>(null);
  const [localTotal, setLocalTotal] = useState<number>(0);
  const [localHasMore, setLocalHasMore] = useState(false);
  const [isLocalSearching, setIsLocalSearching] = useState(false);
  const [isLocalLoadingMore, setIsLocalLoadingMore] = useState(false);
  const [failedImageIds, setFailedImageIds] = useState<Set<string>>(() => new Set());

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const obsSentinelRef = useRef<HTMLDivElement | null>(null);

  const markImageFailed = (stayId: string) => {
    setFailedImageIds((prev) => {
      if (prev.has(stayId)) return prev;
      const next = new Set(prev);
      next.add(stayId);
      return next;
    });
  };

  useEffect(() => {
    if (isControlled) return;
    const trimmed = localQuery.trim();
    if (!trimmed && localMaxBortle === undefined && localSort === "bortle_asc") {
      setSearchedStays(null);
      setLocalHasMore(false);
      setIsLocalSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsLocalSearching(true);
      fetchStaysList(
        {
          q: trimmed || undefined,
          maxBortle: localMaxBortle,
          sort: localSort === "sky_score_desc" ? "sky_score_desc" : "bortle_asc",
          limit: STAY_PAGE_SIZE,
          offset: 0,
        },
        controller.signal
      )
        .then((res) => {
          setSearchedStays(res.items);
          setLocalTotal(res.total);
          setLocalHasMore(res.items.length > 0 && res.items.length < res.total);
        })
        .catch((err) => {
          if ((err as Error).name === "AbortError") return;
          const localFiltered = stays.filter((s) => {
            const matchText =
              !trimmed ||
              s.title.toLowerCase().includes(trimmed.toLowerCase()) ||
              (s.addr1 || "").toLowerCase().includes(trimmed.toLowerCase());
            const matchBortle =
              localMaxBortle === undefined || (s.bortle !== null && s.bortle <= localMaxBortle);
            return matchText && matchBortle;
          });
          setSearchedStays(localFiltered);
          setLocalTotal(localFiltered.length);
          setLocalHasMore(false);
        })
        .finally(() => {
          setIsLocalSearching(false);
        });
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isControlled, localQuery, localMaxBortle, localSort, stays]);

  const handleStandaloneLoadMore = () => {
    if (!localHasMore || isLocalLoadingMore || !searchedStays) return;
    setIsLocalLoadingMore(true);
    fetchStaysList({
      q: localQuery.trim() || undefined,
      maxBortle: localMaxBortle,
      sort: localSort === "sky_score_desc" ? "sky_score_desc" : "bortle_asc",
      limit: STAY_PAGE_SIZE,
      offset: searchedStays.length,
    })
      .then((res) => {
        setSearchedStays((prev) => {
          const merged = mergeUniqueStays(prev ?? [], res.items);
          setLocalHasMore(res.items.length > 0 && merged.length < res.total);
          return merged;
        });
        setLocalTotal(res.total);
      })
      .catch(() => {
        setLocalHasMore(false);
      })
      .finally(() => {
        setIsLocalLoadingMore(false);
      });
  };

  const displayedStays = isControlled ? stays : (searchedStays ?? stays);
  const resolvedTotal = isControlled
    ? (totalStays ?? stays.length)
    : searchedStays !== null
      ? localTotal
      : stays.length;
  const resolvedHasMore = isControlled ? hasMoreStays : localHasMore;
  const resolvedLoading = isControlled ? loadingStays : isLocalSearching;
  const resolvedLoadingMore = isControlled ? loadingMoreStays : isLocalLoadingMore;
  const activeQueryText = isControlled ? controlledQueryInput : localQuery;
  const activeMaxBortle = isControlled ? searchState?.maxBortle : localMaxBortle;
  const activeSort: StaySortMode = isControlled
    ? (searchState?.sort ?? "distance_asc")
    : localSort;
  const activeScope = searchState?.scope ?? "viewport";

  const triggerLoadMore = isControlled ? onLoadMoreStays : handleStandaloneLoadMore;

  // 숙소 무한 스크롤 IntersectionObserver
  useEffect(() => {
    if (
      activeTab !== "stays" ||
      !resolvedHasMore ||
      resolvedLoading ||
      resolvedLoadingMore ||
      !triggerLoadMore ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          triggerLoadMore();
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [activeTab, resolvedHasMore, resolvedLoading, resolvedLoadingMore, triggerLoadMore]);

  // 후기 무한 스크롤 IntersectionObserver
  useEffect(() => {
    if (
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
      { rootMargin: "200px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    activeTab,
    hasMoreObservations,
    loadingObservations,
    loadingMoreObservations,
    onLoadMoreObservations,
  ]);

  const remainingCount = Math.max(0, resolvedTotal - displayedStays.length);
  const resolvedObsTotal = totalObservations ?? observations.length;
  const obsRemainingCount = Math.max(0, resolvedObsTotal - observations.length);
  const activeObsScope = obsSearchState?.scope ?? "all";
  const activeObsCategory = obsSearchState?.category;

  return (
    <div className="w-full max-w-3xl mx-auto px-4 md:px-6 pt-5 pb-24 md:pb-12">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight">이 지역 둘러보기</h1>
          <p className="text-xs md:text-sm text-slate-400 mt-1">검색된 숙소 목록 및 최신 관측 후기</p>
        </div>
        <button
          onClick={onBackToMap}
          className="px-3.5 py-2 rounded-xl bg-[#142033] hover:bg-[#1a2940] text-slate-200 text-xs font-medium border border-white/10 transition cursor-pointer shrink-0"
        >
          지도로 돌아가기
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 mt-5">
        <button
          onClick={() => onChangeTab("stays")}
          className={`py-2.5 rounded-xl text-xs md:text-sm font-bold transition cursor-pointer ${
            activeTab === "stays"
              ? "bg-[#62d9f7] text-[#07131e]"
              : "bg-[#121c2c] text-slate-300 border border-white/[0.08] hover:text-white"
          }`}
        >
          주변 숙소{resolvedTotal > 0 ? ` (${resolvedTotal})` : ""}
        </button>
        <button
          onClick={() => onChangeTab("reviews")}
          className={`py-2.5 rounded-xl text-xs md:text-sm font-bold transition cursor-pointer ${
            activeTab === "reviews"
              ? "bg-[#62d9f7] text-[#07131e]"
              : "bg-[#121c2c] text-slate-300 border border-white/[0.08] hover:text-white"
          }`}
        >
          관측 · 여행 후기{resolvedObsTotal > 0 ? ` (${resolvedObsTotal})` : ""}
        </button>
      </div>

      {activeTab === "stays" ? (
        <section className="mt-6">
          <div className="mb-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">숙소 검색 결과</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  총 {resolvedTotal}건 중 {displayedStays.length}건 표시
                  {isControlled
                    ? ` · ${activeScope === "viewport" ? "선택 지도 범위" : "전국 전체"}`
                    : ""}
                </p>
              </div>

              {(isControlled || hasSearchedBounds) && onSearchStays && (
                <div className="inline-flex rounded-xl bg-[#0f1826] p-1 border border-white/10 self-start">
                  <button
                    type="button"
                    onClick={() => onSearchStays({ scope: "viewport" })}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                      activeScope === "viewport"
                        ? "bg-[#162b42] text-[#7be2fb]"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    선택 지도 범위
                  </button>
                  <button
                    type="button"
                    onClick={() => onSearchStays({ scope: "all" })}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                      activeScope === "all"
                        ? "bg-[#162b42] text-[#7be2fb]"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    전국 전체
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={activeQueryText}
                  onChange={(e) => {
                    if (isControlled) {
                      setControlledQueryInput(e.target.value);
                    } else {
                      setLocalQuery(e.target.value);
                    }
                  }}
                  placeholder="숙소명 · 주소 검색"
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#0f1826] text-xs text-white placeholder:text-slate-500 border border-white/10 focus:outline-none focus:border-[#62d9f7]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "distance_asc", label: "중심 가까운 순" },
                    { id: "bortle_asc", label: "광공해 낮은 순" },
                    { id: "sky_score_desc", label: "밤하늘 점수 순" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      if (isControlled && onSearchStays) {
                        onSearchStays({ sort: opt.id });
                      } else {
                        setLocalSort(opt.id);
                      }
                    }}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                      activeSort === opt.id
                        ? "bg-[#162b42] text-[#7be2fb] border-[#67d7f7]/40"
                        : "bg-[#0f1826] text-slate-400 border-white/10 hover:text-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (isControlled && onSearchStays) {
                    onSearchStays({ maxBortle: undefined });
                  } else {
                    setLocalMaxBortle(undefined);
                  }
                }}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                  activeMaxBortle === undefined
                    ? "bg-[#162b42] text-[#7be2fb] border-[#67d7f7]/40"
                    : "bg-[#0f1826] text-slate-400 border-white/10 hover:text-slate-200"
                }`}
              >
                전체 (1~9)
              </button>
              {[3, 4, 5, 6].map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => {
                    const nextVal = activeMaxBortle === level ? undefined : level;
                    if (isControlled && onSearchStays) {
                      onSearchStays({ maxBortle: nextVal });
                    } else {
                      setLocalMaxBortle(nextVal);
                    }
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                    activeMaxBortle === level
                      ? "bg-[#162b42] text-[#7be2fb] border-[#67d7f7]/40"
                      : "bg-[#0f1826] text-slate-400 border-white/10 hover:text-slate-200"
                  }`}
                >
                  Bortle ≤ {level}
                </button>
              ))}
            </div>
          </div>

          {staysError && (
            <div className="mb-3 p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-200">
              {staysError}
            </div>
          )}

          {resolvedLoading && displayedStays.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#0f1826] border border-white/[0.08] text-center text-xs text-slate-400">
              숙소 목록을 조회하는 중...
            </div>
          ) : displayedStays.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#0f1826] border border-white/[0.08] text-center space-y-3">
              <p className="text-xs text-slate-400">조건에 맞는 숙소가 없어요.</p>
              {isControlled && onSearchStays && activeScope === "viewport" && (
                <button
                  type="button"
                  onClick={() => onSearchStays({ scope: "all" })}
                  className="px-4 py-2 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs font-bold transition cursor-pointer"
                >
                  전국 전체에서 검색하기
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {displayedStays.map((stay, idx) => {
                const imgUrl = stay.firstImage || stay.firstimage || "";
                const showImg = Boolean(imgUrl) && !failedImageIds.has(stay.id);
                const bortleGrade = getStayBortleGrade(stay);
                const bortleMeta = getBortleMeta(bortleGrade, stay.lpValue);
                const bortleShort = formatBortleShort(stay);

                return (
                  <div
                    key={stay.id}
                    onClick={() => onSelectStay(stay)}
                    className="p-3.5 md:p-4 rounded-2xl bg-[#0f1826] hover:bg-[#132033] border border-white/[0.08] hover:border-[#62d9f7]/35 transition cursor-pointer flex items-center gap-3.5"
                  >
                    {showImg ? (
                      <div className="relative w-20 h-16 md:w-24 md:h-20 shrink-0">
                        <img
                          src={imgUrl}
                          alt={stay.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={() => markImageFailed(stay.id)}
                          className="w-full h-full rounded-xl object-cover border border-white/10"
                        />
                        <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-bold text-[#67d7f7] font-mono">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                      </div>
                    ) : (
                      <div className="relative w-20 h-16 md:w-24 md:h-20 rounded-xl bg-[#0b1320] border border-white/10 shrink-0 flex items-center justify-center text-[11px] text-slate-500">
                        <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#142033] text-[10px] font-bold text-[#67d7f7] font-mono">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        사진 없음
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm md:text-[15px] font-bold text-white truncate">
                          {stay.title}
                        </h3>
                        {stay.skyScore !== undefined && stay.skyScore !== null && (
                          <span className="px-2 py-0.5 rounded bg-[#16273d] text-[#7be2fb] text-[10px] font-semibold shrink-0">
                            밤하늘 {Math.round(stay.skyScore)}점
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-semibold ${bortleMeta.badgeClass}`}
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor: bortleMeta.swatchHex,
                              border: bortleMeta.swatchBorder
                                ? `1px solid ${bortleMeta.swatchBorder}`
                                : undefined,
                            }}
                          />
                          {bortleShort}
                        </span>
                        {isValidLpValue(stay.lpValue) && (
                          <span className="text-slate-400">광공해 {stay.lpValue}/15</span>
                        )}
                        <span className="text-slate-400 truncate">
                          · {stay.regionTag || "기타 지역"}
                          {stay.distanceKm !== undefined ? ` · 지도 중심 ${stay.distanceKm} km` : ""}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-0.5 text-xs font-medium text-[#67d7f7] mt-2">
                        숙소 상세 <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                );
              })}

              {/* 무한 스크롤 센티넬 & 수동 더 보기 버튼 */}
              <div ref={sentinelRef} className="pt-2 text-center">
                {resolvedLoadingMore ? (
                  <p className="text-xs text-[#7be2fb] py-3">추가 숙소를 불러오는 중...</p>
                ) : resolvedHasMore && triggerLoadMore ? (
                  <button
                    type="button"
                    onClick={triggerLoadMore}
                    className="w-full py-2.5 rounded-xl bg-[#142033] hover:bg-[#1a2b44] text-xs font-semibold text-[#7be2fb] border border-[#67d7f7]/25 transition cursor-pointer"
                  >
                    더 불러오기{remainingCount > 0 ? ` (남은 ${remainingCount}건)` : ""}
                  </button>
                ) : (
                  <p className="text-xs text-slate-500 py-2">
                    검색된 숙소를 모두 불러왔습니다.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      ) : (
        <section className="mt-6">
          <div className="mb-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">공개 후기</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  총 {resolvedObsTotal}건 중 {observations.length}건 표시 · 최근 작성 순
                  {onSearchObservations
                    ? ` · ${activeObsScope === "viewport" ? "선택 지도 범위" : "전국 전체"}`
                    : ""}
                </p>
              </div>

              {onSearchObservations && (
                <div className="inline-flex rounded-xl bg-[#0f1826] p-1 border border-white/10 self-start">
                  <button
                    type="button"
                    onClick={() => onSearchObservations({ scope: "all" })}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                      activeObsScope === "all"
                        ? "bg-amber-950/80 text-amber-300"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    전국 전체
                  </button>
                  <button
                    type="button"
                    onClick={() => onSearchObservations({ scope: "viewport" })}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                      activeObsScope === "viewport"
                        ? "bg-amber-950/80 text-amber-300"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    선택 지도 범위
                  </button>
                </div>
              )}
            </div>

            {onSearchObservations && (
              <div className="flex flex-wrap items-center gap-1.5">
                {OBSERVATION_CATEGORY_FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt.id ?? "all"}
                    type="button"
                    onClick={() => onSearchObservations({ category: opt.id })}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                      activeObsCategory === opt.id
                        ? "bg-amber-950/75 text-amber-300 border-amber-400/40"
                        : "bg-[#0f1826] text-slate-400 border-white/10 hover:text-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {obsError && (
            <div className="mb-3 p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-200">
              {obsError}
            </div>
          )}

          {loadingObservations && observations.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#0f1826] border border-white/[0.08] text-center text-xs text-slate-400">
              공개 후기를 불러오는 중...
            </div>
          ) : observations.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#0f1826] border border-white/[0.08] text-center space-y-3">
              <p className="text-xs text-slate-400">
                {activeObsScope === "viewport"
                  ? "선택한 지도 범위에 등록된 공개 후기가 없어요."
                  : "아직 등록된 공개 후기가 없어요."}
              </p>
              {onSearchObservations && activeObsScope === "viewport" && (
                <button
                  type="button"
                  onClick={() => onSearchObservations({ scope: "all" })}
                  className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#07131e] text-xs font-bold transition cursor-pointer"
                >
                  전국 전체 후기 보기
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {observations.map((obs) => {
                const coverUrl = obs.media?.[0]?.url || obs.coverMediaUrl || undefined;
                const photoCount = Math.max(obs.media?.length || 0, obs.mediaCount || 0);
                const catLabel = obs.category
                  ? OBSERVATION_CATEGORY_LABELS[obs.category]
                  : "기록";
                return (
                  <div
                    key={obs.id}
                    onClick={() => onSelectObservation(obs)}
                    className="p-3.5 rounded-2xl bg-[#0f1826] hover:bg-[#132033] border border-white/[0.08] hover:border-[#62d9f7]/35 transition cursor-pointer flex items-center gap-3.5"
                  >
                    {coverUrl ? (
                      <div className="relative w-20 h-16 md:w-24 md:h-20 shrink-0">
                        <img
                          src={coverUrl}
                          alt={obs.title}
                          className="w-full h-full rounded-xl object-cover border border-white/10"
                        />
                        {photoCount > 1 && (
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] text-white font-semibold">
                            +{photoCount - 1}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="w-20 h-16 md:w-24 md:h-20 rounded-xl bg-[#0b1320] border border-white/10 shrink-0 flex items-center justify-center text-[11px] text-slate-500">
                        {catLabel}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm md:text-[15px] font-bold text-white truncate">
                        {obs.title}
                      </h3>
                      <p className="text-xs text-slate-400 mt-1 truncate">
                        {obs.locationName || obs.regionTag || "자유 기록"} ·{" "}
                        {formatUtcToKst(obs.observedStartAt)}
                        {obs.author?.nickname ? ` · ${obs.author.nickname}` : ""}
                      </p>
                      <div className="flex items-center gap-3 mt-2">
                        <span className="inline-flex items-center gap-0.5 text-xs font-medium text-[#67d7f7]">
                          후기 보기 <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                        {obs.externalUrl && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            <ExternalLink className="w-3 h-3" />
                            블로그 원문
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* 후기 무한 스크롤 센티넬 & 수동 더 보기 버튼 */}
              <div ref={obsSentinelRef} className="pt-2 text-center">
                {loadingMoreObservations ? (
                  <p className="text-xs text-amber-300 py-3">추가 후기를 불러오는 중...</p>
                ) : hasMoreObservations && onLoadMoreObservations ? (
                  <button
                    type="button"
                    onClick={onLoadMoreObservations}
                    className="w-full py-2.5 rounded-xl bg-[#142033] hover:bg-[#1a2b44] text-xs font-semibold text-amber-300 border border-amber-400/30 transition cursor-pointer"
                  >
                    더 불러오기{obsRemainingCount > 0 ? ` (남은 ${obsRemainingCount}건)` : ""}
                  </button>
                ) : (
                  <p className="text-xs text-slate-500 py-2">
                    공개 후기를 모두 불러왔습니다.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
