import React from "react";
import { OBSERVATION_CATEGORY_LABELS, type ObservationItem } from "../../types/mvp";
import { formatUtcToKst } from "../../utils/api";

interface ReviewCompletePageProps {
  observation: ObservationItem | null;
  onViewMyRecords: () => void;
  onBackToMap: () => void;
  onWriteAnother: () => void;
}

export const ReviewCompletePage: React.FC<ReviewCompletePageProps> = ({
  observation,
  onViewMyRecords,
  onBackToMap,
  onWriteAnother,
}) => {
  const isDraft = observation?.status === "DRAFT";
  const categoryLabel = observation?.category
    ? OBSERVATION_CATEGORY_LABELS[observation.category]
    : undefined;

  return (
    <div className="min-h-[calc(100vh-56px)] flex items-center justify-center px-4 py-10 pb-24 md:pb-10">
      <div className="w-full max-w-md p-6 md:p-8 rounded-2xl bg-[#0f1826] border border-white/[0.08] shadow-2xl">
        <span className="inline-block px-2.5 py-1 rounded-md bg-[#16273d] text-[#7be2fb] text-[11px] font-semibold border border-[#67d7f7]/25">
          {isDraft ? "임시저장 완료" : "발행 완료"}
        </span>

        <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight mt-3">
          {isDraft ? "기록이 임시저장됐어요" : "후기가 등록됐어요"}
        </h1>
        <p className="text-sm font-semibold text-slate-200 mt-1.5">
          {observation?.title || "새 기록"}
        </p>

        <div className="mt-4 p-4 rounded-xl bg-[#131f31] border border-white/[0.06] space-y-1.5 text-xs text-slate-300">
          {categoryLabel && (
            <p>
              카테고리: <span className="text-white font-medium">{categoryLabel}</span>
            </p>
          )}
          {observation?.locationName && (
            <p>
              장소: <span className="text-white font-medium">{observation.locationName}</span>
            </p>
          )}
          {observation?.observedStartAt && (
            <p>
              일시:{" "}
              <span className="text-white font-medium">
                {formatUtcToKst(observation.observedStartAt)}
              </span>
            </p>
          )}
          {observation?.media && observation.media.length > 0 && (
            <p>
              첨부 사진: <span className="text-white font-medium">{observation.media.length}장</span>
            </p>
          )}
          <p className="text-slate-400 pt-1">
            {isDraft
              ? "임시저장 글은 내 기록 화면에서 언제든 이어서 수정·발행할 수 있어요."
              : "작성한 글과 사진은 내 기록과 지도 탐색 화면에서 확인할 수 있어요."}
          </p>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onViewMyRecords}
            className="py-2.5 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs md:text-sm font-bold transition cursor-pointer"
          >
            내 기록 보기
          </button>
          <button
            type="button"
            onClick={onBackToMap}
            className="py-2.5 rounded-xl bg-[#142033] hover:bg-[#1c2d47] text-slate-200 text-xs md:text-sm font-semibold border border-white/10 transition cursor-pointer"
          >
            지도 탐색으로
          </button>
        </div>

        <button
          type="button"
          onClick={onWriteAnother}
          className="mt-2.5 w-full py-2.5 rounded-xl bg-transparent hover:bg-white/[0.04] text-slate-400 hover:text-white text-xs font-medium transition cursor-pointer"
        >
          새 글 하나 더 쓰기
        </button>
      </div>
    </div>
  );
};
