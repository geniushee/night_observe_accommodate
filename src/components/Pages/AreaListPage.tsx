import React, { useEffect, useState } from "react";
import type { StayItem } from "../../types/stay";
import {
  OBSERVATION_CATEGORY_LABELS,
  type AreaTab,
  type ObservationItem,
} from "../../types/mvp";
import { fetchStaysList, formatUtcToKst } from "../../utils/api";
import {
  formatBortleShort,
  getBortleMeta,
  getStayBortleGrade,
  isValidLpValue,
} from "../../utils/lightPollution";
import { ChevronRight, ExternalLink, Search } from "lucide-react";

interface AreaListPageProps {
  activeTab: AreaTab;
  onChangeTab: (tab: AreaTab) => void;
  stays: StayItem[];
  observations: ObservationItem[];
  onSelectStay: (stay: StayItem) => void;
  onSelectObservation: (obs: ObservationItem) => void;
  onBackToMap: () => void;
}

export const AreaListPage: React.FC<AreaListPageProps> = ({
  activeTab,
  onChangeTab,
  stays,
  observations,
  onSelectStay,
  onSelectObservation,
  onBackToMap,
}) => {
  const [query, setQuery] = useState("");
  const [maxBortle, setMaxBortle] = useState<number | undefined>(undefined);
  const [searchedStays, setSearchedStays] = useState<StayItem[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [failedImageIds, setFailedImageIds] = useState<Set<string>>(() => new Set());

  const markImageFailed = (stayId: string) => {
    setFailedImageIds((prev) => {
      if (prev.has(stayId)) return prev;
      const next = new Set(prev);
      next.add(stayId);
      return next;
    });
  };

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
          setSearchedStays(res.items);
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
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight">이 지역 둘러보기</h1>
          <p className="text-xs md:text-sm text-slate-400 mt-1">직전에 본 지도 범위 및 최신 후기</p>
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
          관측 · 여행 후기
        </button>
      </div>

      {activeTab === "stays" ? (
        <section className="mt-6">
          <div className="mb-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">주변 숙소</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {searchedStays !== null ? "검색 및 필터 결과" : "지도 중심 가까운 순"}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[160px] sm:w-52">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="숙소명 · 주소 검색"
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#0f1826] text-xs text-white placeholder:text-slate-500 border border-white/10 focus:outline-none focus:border-[#62d9f7]"
                />
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {[3, 4, 5].map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setMaxBortle((prev) => (prev === level ? undefined : level))}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                      maxBortle === level
                        ? "bg-[#162b42] text-[#7be2fb] border-[#67d7f7]/40"
                        : "bg-[#0f1826] text-slate-400 border-white/10 hover:text-slate-200"
                    }`}
                  >
                    Bortle ≤ {level}
                  </button>
                ))}
              </div>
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
            </div>
          )}
        </section>
      ) : (
        <section className="mt-6">
          <div className="mb-3.5">
            <h2 className="text-base font-bold text-white">공개 후기</h2>
            <p className="text-xs text-slate-400 mt-0.5">최근 작성 순</p>
          </div>

          {observations.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#0f1826] border border-white/[0.08] text-center text-xs text-slate-400">
              아직 등록된 공개 후기가 없어요.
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
            </div>
          )}
        </section>
      )}
    </div>
  );
};
