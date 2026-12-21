import React, { useEffect, useState } from "react";
import type { StayItem } from "../../types/stay";
import type { AreaTab, ObservationItem } from "../../types/mvp";
import { formatUtcToKst } from "../../utils/api";
import {
  formatBortleShort,
  getBortleMeta,
  getStayBortleGrade,
} from "../../utils/lightPollution";

interface AreaExplorePanelProps {
  stays: StayItem[];
  observations: ObservationItem[];
  onOpenStayDetail: (stay: StayItem) => void;
  onOpenObservationDetail: (obs: ObservationItem) => void;
  onOpenAreaList: (tab: AreaTab) => void;
}

export const AreaExplorePanel: React.FC<AreaExplorePanelProps> = ({
  stays,
  observations,
  onOpenStayDetail,
  onOpenObservationDetail,
  onOpenAreaList,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<AreaTab>("stays");

  const firstStay = stays[0];
  const firstObs = observations[0];
  const firstStayImgUrl = firstStay ? firstStay.firstImage || firstStay.firstimage || "" : "";
  const [stayImgError, setStayImgError] = useState(false);

  useEffect(() => {
    setStayImgError(false);
  }, [firstStay?.id, firstStayImgUrl]);

  const firstStayBortleGrade = firstStay ? getStayBortleGrade(firstStay) : null;
  const firstStayBortleMeta = getBortleMeta(firstStayBortleGrade, firstStay?.lpValue);
  const firstStayBortleShort = firstStay ? formatBortleShort(firstStay) : "";

  const handleSelectTab = (tab: AreaTab) => {
    setActiveTab(tab);
    setExpanded(true);
  };

  return (
    <>
      {/* 데스크톱 우측 하단 '이 지역 둘러보기' 카드 */}
      <div className="hidden md:block bg-[#0f1826]/94 text-slate-100 p-4 rounded-2xl backdrop-blur-md border border-white/[0.09] shadow-2xl w-[264px]">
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
            주변 숙소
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
          <div className="mt-3 pt-3 border-t border-white/[0.08] space-y-3">
            {activeTab === "stays" && firstStay && (
              <>
                <div
                  onClick={() => onOpenStayDetail(firstStay)}
                  className="p-3 rounded-xl bg-[#142033] border border-white/[0.07] hover:border-[#67d7f7]/40 transition cursor-pointer space-y-2"
                >
                  {firstStayImgUrl && !stayImgError && (
                    <div className="relative h-24 w-full overflow-hidden rounded-lg bg-[#0b1320]">
                      <img
                        src={firstStayImgUrl}
                        alt={firstStay.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() => setStayImgError(true)}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div>
                    <p className="text-[13px] font-semibold text-white line-clamp-1">
                      {firstStay.title}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-semibold ${firstStayBortleMeta.badgeClass}`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor: firstStayBortleMeta.swatchHex,
                            border: firstStayBortleMeta.swatchBorder
                              ? `1px solid ${firstStayBortleMeta.swatchBorder}`
                              : undefined,
                          }}
                        />
                        {firstStayBortleShort}
                      </span>
                      {firstStay.skyScore !== null && firstStay.skyScore !== undefined && (
                        <span className="px-1.5 py-0.5 rounded bg-[#16273d] text-[#7be2fb] font-semibold">
                          밤하늘 {Math.round(firstStay.skyScore)}점
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {firstStay.regionTag || "기타 지역"}
                      {firstStay.distanceKm !== undefined
                        ? ` · 지도 중심 ${firstStay.distanceKm} km`
                        : ""}
                    </p>
                    <p className="text-[11px] text-[#67d7f7] mt-1">숙소 상세 보기</p>
                  </div>
                </div>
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
            주변 숙소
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
