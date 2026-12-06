import React, { useEffect, useState } from "react";
import type { StayItem } from "../../types/stay";
import type { AreaTab, ObservationReview } from "../../types/mvp";
import { fetchStaysList } from "../../utils/api";
import { ChevronRight, Search } from "lucide-react";

interface AreaListPageProps {
  activeTab: AreaTab;
  onChangeTab: (tab: AreaTab) => void;
  stays: StayItem[];
  reviews: ObservationReview[];
  onSelectStay: (stay: StayItem) => void;
  onSelectReview: (review: ObservationReview) => void;
  onBackToMap: () => void;
}

export const AreaListPage: React.FC<AreaListPageProps> = ({
  activeTab,
  onChangeTab,
  stays,
  reviews,
  onSelectStay,
  onSelectReview,
  onBackToMap,
}) => {
  const [query, setQuery] = useState("");
  const [maxBortle, setMaxBortle] = useState<number | undefined>(undefined);
  const [searchedStays, setSearchedStays] = useState<StayItem[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  // 검색어(q) 또는 Bortle 필터 입력 시 GET /api/stays 호출 (미적재/오프라인 시 로컬 필터 폴백)
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed && maxBortle === undefined) {
      setSearchedStays(null);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsSearching(true);
      fetchStaysList(
        {
          q: trimmed || undefined,
          maxBortle,
          limit: 20,
        },
        controller.signal
      )
        .then((res) => {
          if (res.items.length > 0) {
            setSearchedStays(res.items);
          } else {
            // 서버 RDB가 비어 있으면 현재 목록에서 클라이언트 필터링 폴백
            const localFiltered = stays.filter((s) => {
              const matchText =
                !trimmed ||
                s.title.toLowerCase().includes(trimmed.toLowerCase()) ||
                (s.addr1 || "").toLowerCase().includes(trimmed.toLowerCase());
              const matchBortle =
                maxBortle === undefined || (s.bortle !== null && s.bortle <= maxBortle);
              return matchText && matchBortle;
            });
            setSearchedStays(localFiltered);
          }
        })
        .catch((err) => {
          if ((err as Error).name === "AbortError") return;
          const localFiltered = stays.filter((s) => {
            const matchText =
              !trimmed ||
              s.title.toLowerCase().includes(trimmed.toLowerCase()) ||
              (s.addr1 || "").toLowerCase().includes(trimmed.toLowerCase());
            const matchBortle =
              maxBortle === undefined || (s.bortle !== null && s.bortle <= maxBortle);
            return matchText && matchBortle;
          });
          setSearchedStays(localFiltered);
        })
        .finally(() => {
          setIsSearching(false);
        });
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, maxBortle, stays]);

  const displayedStays = searchedStays ?? stays;

  return (
    <div className="w-full max-w-3xl mx-auto px-4 md:px-6 pt-5 pb-24 md:pb-12">
      {/* 상단 헤더 */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight">이 지역 둘러보기</h1>
          <p className="text-xs md:text-sm text-slate-400 mt-1">강원 평창 · 직전에 본 지도 범위</p>
        </div>
        <button
          onClick={onBackToMap}
          className="px-3.5 py-2 rounded-xl bg-[#142033] hover:bg-[#1a2940] text-slate-200 text-xs font-medium border border-white/10 transition cursor-pointer shrink-0"
        >
          지도로 돌아가기
        </button>
      </div>

      {/* 탭 토글 */}
      <div className="grid grid-cols-2 gap-2 mt-5">
        <button
          onClick={() => onChangeTab("stays")}
          className={`py-2.5 rounded-xl text-xs md:text-sm font-bold transition cursor-pointer ${
            activeTab === "stays"
              ? "bg-[#62d9f7] text-[#07131e]"
              : "bg-[#121c2c] text-slate-300 border border-white/[0.08] hover:text-white"
          }`}
        >
          주변 숙소
        </button>
        <button
          onClick={() => onChangeTab("reviews")}
          className={`py-2.5 rounded-xl text-xs md:text-sm font-bold transition cursor-pointer ${
            activeTab === "reviews"
              ? "bg-[#62d9f7] text-[#07131e]"
              : "bg-[#121c2c] text-slate-300 border border-white/[0.08] hover:text-white"
          }`}
        >
          관측 후기
        </button>
      </div>

      {/* 리스트 영역 */}
      {activeTab === "stays" ? (
        <section className="mt-6">
          <div className="mb-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">주변 숙소</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {searchedStays !== null ? "검색 및 필터 결과" : "지도 중심 가까운 순"}
              </p>
            </div>

            {/* 검색 및 Bortle 필터 (GET /api/stays 연동) */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-52">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="숙소명 · 주소 검색"
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#0f1826] text-xs text-white placeholder:text-slate-500 border border-white/10 focus:outline-none focus:border-[#62d9f7]"
                />
              </div>
              <button
                type="button"
                onClick={() => setMaxBortle((prev) => (prev === 3 ? undefined : 3))}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                  maxBortle === 3
                    ? "bg-[#162b42] text-[#7be2fb] border-[#67d7f7]/40"
                    : "bg-[#0f1826] text-slate-400 border-white/10 hover:text-slate-200"
                }`}
              >
                Bortle ≤ 3
              </button>
            </div>
          </div>

          {isSearching ? (
            <div className="p-8 rounded-2xl bg-[#0f1826] border border-white/[0.08] text-center text-xs text-slate-400">
              숙소 목록을 조회하는 중...
            </div>
          ) : displayedStays.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#0f1826] border border-white/[0.08] text-center text-xs text-slate-400">
              조건에 맞는 숙소가 없어요.
            </div>
          ) : (
            <div className="space-y-3">
              {displayedStays.map((stay, idx) => (
                <div
                  key={stay.id}
                  onClick={() => onSelectStay(stay)}
                  className="p-4 rounded-2xl bg-[#0f1826] hover:bg-[#132033] border border-white/[0.08] hover:border-[#62d9f7]/35 transition cursor-pointer"
                >
                  <div className="flex items-start gap-3">
                    <span className="text-xs font-bold text-[#67d7f7] font-mono pt-0.5">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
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
                      <p className="text-xs text-slate-400 mt-1">
                        {stay.regionTag || "강원"}
                        {stay.distanceKm !== undefined ? ` · 지도 중심 ${stay.distanceKm} km` : ""}
                        {stay.bortle ? ` · Bortle ${stay.bortle}` : ""}
                      </p>
                      <span className="inline-flex items-center gap-0.5 text-xs font-medium text-[#67d7f7] mt-2">
                        숙소 상세 <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="mt-6">
          <div className="mb-3.5">
            <h2 className="text-base font-bold text-white">관측 후기</h2>
            <p className="text-xs text-slate-400 mt-0.5">최근 관측 순</p>
          </div>

          <div className="space-y-3">
            {reviews.map((review) => (
              <div
                key={review.id}
                onClick={() => onSelectReview(review)}
                className="p-3.5 rounded-2xl bg-[#0f1826] hover:bg-[#132033] border border-white/[0.08] hover:border-[#62d9f7]/35 transition cursor-pointer flex items-center gap-3.5"
              >
                {review.imageUrl ? (
                  <img
                    src={review.imageUrl}
                    alt={review.title}
                    className="w-20 h-16 md:w-24 md:h-20 rounded-xl object-cover border border-white/10 shrink-0"
                  />
                ) : (
                  <div className="w-20 h-16 md:w-24 md:h-20 rounded-xl bg-[#0b1320] border border-white/10 shrink-0 flex items-center justify-center text-[11px] text-slate-500">
                    이미지 없음
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm md:text-[15px] font-bold text-white truncate">
                    {review.title}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    {review.spotName} · {review.shortDate}
                  </p>
                  <span className="inline-flex items-center gap-0.5 text-xs font-medium text-[#67d7f7] mt-2">
                    후기 보기 <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
