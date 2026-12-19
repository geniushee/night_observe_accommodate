import React from "react";

interface ReviewCompletePageProps {
  spotName: string;
  onViewSpotReviews: () => void;
  onViewMyRecords: () => void;
}

export const ReviewCompletePage: React.FC<ReviewCompletePageProps> = ({
  spotName,
  onViewSpotReviews,
  onViewMyRecords,
}) => {
  return (
    <div className="min-h-[calc(100vh-56px)] flex items-center justify-center px-4 py-10 pb-24 md:pb-10">
      <div className="w-full max-w-md p-6 md:p-8 rounded-2xl bg-[#0f1826] border border-white/[0.08] shadow-2xl">
        <span className="inline-block px-2.5 py-1 rounded-md bg-[#16273d] text-[#7be2fb] text-[11px] font-semibold border border-[#67d7f7]/25">
          등록 완료
        </span>

        <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight mt-3">
          관측 후기가 등록됐어요
        </h1>
        <p className="text-xs md:text-sm text-slate-400 mt-1">{spotName}</p>

        <div className="mt-5 p-4 rounded-xl bg-[#131f31] border border-white/[0.06]">
          <p className="text-xs font-semibold text-white">관측지에 남긴 기록</p>
          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
            사진과 한 줄 후기는 관측지와 내 관측 기록에서 볼 수 있어요.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-2.5">
          <button
            onClick={onViewSpotReviews}
            className="py-2.5 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs md:text-sm font-bold transition cursor-pointer"
          >
            관측지 후기 보기
          </button>
          <button
            onClick={onViewMyRecords}
            className="py-2.5 rounded-xl bg-[#142033] hover:bg-[#1c2d47] text-slate-200 text-xs md:text-sm font-semibold border border-white/10 transition cursor-pointer"
          >
            내 관측 기록
          </button>
        </div>
      </div>
    </div>
  );
};
