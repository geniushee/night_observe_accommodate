import React, { useEffect, useRef, useState } from "react";
import type { StayItem } from "../../types/stay";
import type { AreaTab, ObservationItem } from "../../types/mvp";
import { formatUtcToKst } from "../../utils/api";
import {
  formatBortleShort,
  getBortleMeta,
  getStayBortleGrade,
} from "../../utils/lightPollution";
import type { StaySearchQuery, StaySortMode } from "../../utils/staySearch";
import { Search } from "lucide-react";

interface AreaExplorePanelProps {
  isVisible?: boolean;
  stays: StayItem[];
  observations: ObservationItem[];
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
}

export const AreaExplorePanel: React.FC<AreaExplorePanelProps> = ({
  isVisible = true,
  stays,
  observations,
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
}) => {
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<AreaTab>("stays");
  const [failedImageIds, setFailedImageIds] = useState<Set<string>>(() => new Set());
  const [keywordInput, setKeywordInput] = useState(searchState?.q ?? "");

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const savedScrollTopRef = useRef<number>(0);

  useEffect(() => {
    setKeywordInput(searchState?.q ?? "");
  }, [searchState?.q]);

  // 상세/목록에서 지도로 복귀 시 패널 스크롤 위치 복원
  useEffect(() => {
    if (!isVisible || !expanded || activeTab !== "stays") return;
    const rafId = window.requestAnimationFrame(() => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = savedScrollTopRef.current;
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [isVisible, expanded, activeTab]);

  // 스크롤 하단 도달 시 자동으로 다음 페이지 로드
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

  const markImageFailed = (stayId: string) => {
    setFailedImageIds((prev) => {
      if (prev.has(stayId)) return prev;
      const next = new Set(prev);
      next.add(stayId);
      return next;
    });
  };

  const firstObs = observations[0];
  const resolvedTotal = totalStays ?? stays.length;
  const activeSort: StaySortMode = searchState?.sort ?? "distance_asc";
  const activeMaxBortle = searchState?.maxBortle;

  const handleSelectTab = (tab: AreaTab) => {
    setActiveTab(tab);
    setExpanded(true);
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
                ? "bg-[#162b42] text-[#7be2fb] border border-[#67d7f7]/35"
                : "bg-[#141f30] text-slate-300 border border-white/[0.06] hover:text-white"
            }`}
          >
            관측 후기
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
                {firstObs ? (
                  <div
                    onClick={() => onOpenObservationDetail(firstObs)}
                    className="p-3 rounded-xl bg-[#142033] border border-white/[0.07] hover:border-[#67d7f7]/40 transition cursor-pointer space-y-2"
                  >
                    {(firstObs.media?.[0]?.url || firstObs.coverMediaUrl) && (
                      <div className="relative h-24 w-full overflow-hidden rounded-lg bg-[#0b1320]">
                        <img
                          src={firstObs.media?.[0]?.url || firstObs.coverMediaUrl || ""}
                          alt={firstObs.title}
                          className="w-full h-full object-cover"
                        />
                        {Math.max(firstObs.media?.length || 0, firstObs.mediaCount || 0) > 1 && (
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[10px] text-white font-semibold">
                            +{Math.max(firstObs.media?.length || 0, firstObs.mediaCount || 0) - 1}
                          </span>
                        )}
                      </div>
                    )}
                    <div>
                      <p className="text-[13px] font-semibold text-white line-clamp-1">
                        {firstObs.title}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-1 truncate">
                        {firstObs.locationName || firstObs.regionTag || "자유 기록"} ·{" "}
                        {formatUtcToKst(firstObs.observedStartAt)}
                      </p>
                      <p className="text-[11px] text-[#67d7f7] mt-1">후기 보기</p>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-[#142033] border border-white/[0.07] text-[11px] text-slate-400">
                    아직 공개 후기가 없어요.
                  </div>
                )}
                <button
                  onClick={() => onOpenAreaList("reviews")}
                  className="w-full py-2.5 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs font-bold transition cursor-pointer"
                >
                  관측 후기 전체 보기
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* 모바일 하단 플로팅 CTA 바 */}
      <div className="md:hidden fixed bottom-16 left-3 right-3 z-30">
        <div className="bg-[#0f1826]/95 backdrop-blur-md border border-white/[0.09] rounded-2xl p-2 shadow-2xl grid grid-cols-2 gap-2">
          <button
            onClick={() => onOpenAreaList("stays")}
            className="py-2.5 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs font-bold transition cursor-pointer"
          >
            주변 숙소{resolvedTotal > 0 ? ` (${resolvedTotal})` : ""}
          </button>
          <button
            onClick={() => onOpenAreaList("reviews")}
            className="py-2.5 rounded-xl bg-[#152236] hover:bg-[#1c2d47] text-slate-200 text-xs font-semibold border border-white/10 transition cursor-pointer"
          >
            관측 후기
          </button>
        </div>
      </div>
    </>
  );
};
