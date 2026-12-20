import React, { useState } from "react";
import { GUIDE_SECTIONS } from "../../data/mockData";
import { trackGuideContentView } from "../../sdk/noa";
import { X } from "lucide-react";

interface GuidePageProps {
  onExploreMap: () => void;
}

type GuideModalType = "tips" | "constellations" | "articles" | null;

const GUIDE_CONTENT_IDS: Record<Exclude<GuideModalType, null>, string> = {
  tips: "guide_tips",
  constellations: "guide_constellations",
  articles: "guide_articles",
};

export const GuidePage: React.FC<GuidePageProps> = ({ onExploreMap }) => {
  const [modal, setModal] = useState<GuideModalType>(null);

  const handleOpenModal = (type: Exclude<GuideModalType, null>) => {
    setModal(type);
    trackGuideContentView({ contentId: GUIDE_CONTENT_IDS[type] });
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 md:px-6 pt-6 md:pt-8 pb-24 md:pb-14">
      <p className="text-xs font-semibold text-[#67d7f7]">관측 가이드</p>
      <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight mt-1">
        별 보러 가기 전에
      </h1>
      <p className="text-xs md:text-sm text-slate-400 mt-1.5">
        관측지를 고르고, 여행 날씨와 준비물을 확인해 보세요.
      </p>

      {/* 2x2 가이드 카드 그리드 */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 1. 관측지 선택 팁 */}
        <article className="p-5 md:p-6 rounded-2xl bg-[#0f1826] border border-white/[0.08] flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-white">관측지 선택 팁</h2>
            <p className="text-xs md:text-sm text-slate-400 mt-1.5 leading-relaxed">
              현장 조명, 열린 시야, 야간 접근을 확인해요.
            </p>
          </div>
          <div className="mt-5">
            <button
              onClick={() => handleOpenModal("tips")}
              className="px-4 py-2 rounded-xl bg-[#152236] hover:bg-[#1d2f4a] text-xs font-semibold text-slate-100 border border-white/10 transition cursor-pointer"
            >
              선택 팁 보기
            </button>
          </div>
        </article>

        {/* 2. 추천 숙소 · 관측지 */}
        <article className="p-5 md:p-6 rounded-2xl bg-[#0f1826] border border-white/[0.08] flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-white">추천 숙소 · 관측지</h2>
            <p className="text-xs md:text-sm text-slate-400 mt-1.5 leading-relaxed">
              숙소 안에서 볼지, 가까운 관측지로 갈지 비교해요.
            </p>
          </div>
          <div className="mt-5">
            <button
              onClick={onExploreMap}
              className="px-4 py-2 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs font-bold transition cursor-pointer"
            >
              지도에서 둘러보기
            </button>
          </div>
        </article>

        {/* 3. 계절별 관측 별자리 */}
        <article className="p-5 md:p-6 rounded-2xl bg-[#0f1826] border border-white/[0.08] flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-white">계절별 관측 별자리</h2>
            <p className="text-xs md:text-sm text-slate-400 mt-1.5 leading-relaxed">
              봄·여름·가을·겨울 관측 대상을 찾아보세요.
            </p>
          </div>
          <div className="mt-5">
            <button
              onClick={() => handleOpenModal("constellations")}
              className="px-4 py-2 rounded-xl bg-[#152236] hover:bg-[#1d2f4a] text-xs font-semibold text-slate-100 border border-white/10 transition cursor-pointer"
            >
              별자리 안내
            </button>
          </div>
        </article>

        {/* 4. 추천 SNS · 블로그 글 */}
        <article className="p-5 md:p-6 rounded-2xl bg-[#0f1826] border border-white/[0.08] flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-white">추천 SNS · 블로그 글</h2>
            <p className="text-xs md:text-sm text-slate-400 mt-1.5 leading-relaxed">
              관측 준비와 현장 경험을 담은 글을 모아봐요.
            </p>
          </div>
          <div className="mt-5">
            <button
              onClick={() => handleOpenModal("articles")}
              className="px-4 py-2 rounded-xl bg-[#152236] hover:bg-[#1d2f4a] text-xs font-semibold text-slate-100 border border-white/10 transition cursor-pointer"
            >
              추천 글 보기
            </button>
          </div>
        </article>
      </div>

      {/* 가이드 상세 모달 */}
      {modal && (
        <div
          onClick={() => setModal(null)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-[#0f1826] border border-white/12 p-5 md:p-6 shadow-2xl max-h-[82vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="text-base font-bold text-white">
                {modal === "tips" && "관측지 선택 팁"}
                {modal === "constellations" && "계절별 관측 별자리"}
                {modal === "articles" && "추천 SNS · 블로그 글"}
              </h3>
              <button
                onClick={() => setModal(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {modal === "tips" &&
                GUIDE_SECTIONS.tips.map((tip) => (
                  <div
                    key={tip.title}
                    className="p-3.5 rounded-xl bg-[#131f31] border border-white/[0.06]"
                  >
                    <p className="text-sm font-semibold text-[#7be2fb]">{tip.title}</p>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">{tip.desc}</p>
                  </div>
                ))}

              {modal === "constellations" &&
                GUIDE_SECTIONS.constellations.map((item) => (
                  <div
                    key={item.season}
                    className="p-3.5 rounded-xl bg-[#131f31] border border-white/[0.06]"
                  >
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-[#182d46] text-[#7be2fb] text-[11px] font-bold">
                        {item.season}
                      </span>
                      <span className="text-sm font-semibold text-white">{item.targets}</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{item.note}</p>
                  </div>
                ))}

              {modal === "articles" &&
                GUIDE_SECTIONS.articles.map((article) => (
                  <div
                    key={article.title}
                    className="p-3.5 rounded-xl bg-[#131f31] border border-white/[0.06]"
                  >
                    <span className="text-[10px] font-semibold text-[#67d7f7]">{article.source}</span>
                    <p className="text-sm font-semibold text-white mt-0.5">{article.title}</p>
                    <p className="text-xs text-slate-400 mt-1">{article.summary}</p>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
