import React, { useState } from "react";
import type { StayItem } from "../../types/stay";
import type { AreaTab, ObservationReview } from "../../types/mvp";

interface AreaExplorePanelProps {
  stays: StayItem[];
  reviews: ObservationReview[];
  onOpenStayDetail: (stay: StayItem) => void;
  onOpenReviewDetail: (review: ObservationReview) => void;
  onOpenAreaList: (tab: AreaTab) => void;
}

export const AreaExplorePanel: React.FC<AreaExplorePanelProps> = ({
  stays,
  reviews,
  onOpenStayDetail,
  onOpenReviewDetail,
  onOpenAreaList,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<AreaTab>("stays");

  const firstStay = stays[0];
  const firstReview = reviews[0];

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

        {/* 탭 버튼: 주변 숙소 / 관측 후기 */}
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

        {/* 펼쳐진 상태: 대표 항목 미리보기 + 전체 보기 CTA */}
        {expanded && (
          <div className="mt-3 pt-3 border-t border-white/[0.08] space-y-3">
            {activeTab === "stays" && firstStay && (
              <>
                <div
                  onClick={() => onOpenStayDetail(firstStay)}
                  className="p-3 rounded-xl bg-[#142033] border border-white/[0.07] hover:border-[#67d7f7]/40 transition cursor-pointer"
                >
                  <p className="text-[13px] font-semibold text-white">{firstStay.title}</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {firstStay.regionTag} · 지도 중심 {firstStay.distanceKm ?? 11.4} km
                  </p>
                  <p className="text-[11px] text-[#67d7f7] mt-1">관측 위치 확인 필요</p>
                </div>
                <button
                  onClick={() => onOpenAreaList("stays")}
                  className="w-full py-2.5 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs font-bold transition cursor-pointer"
                >
                  숙소 목록 전체 보기
                </button>
              </>
            )}

            {activeTab === "reviews" && firstReview && (
              <>
                <div
                  onClick={() => onOpenReviewDetail(firstReview)}
                  className="p-3 rounded-xl bg-[#142033] border border-white/[0.07] hover:border-[#67d7f7]/40 transition cursor-pointer"
                >
                  <p className="text-[13px] font-semibold text-white line-clamp-1">
                    {firstReview.title}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {firstReview.spotName} · {firstReview.shortDate}
                  </p>
                  <p className="text-[11px] text-[#67d7f7] mt-1">후기 보기</p>
                </div>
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

      {/* 모바일 하단 플로팅 CTA 바 (탭바 바로 위) */}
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
