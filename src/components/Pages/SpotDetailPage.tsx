import React from "react";
import type { ObservationReview, ObservationSpot } from "../../types/mvp";

interface SpotDetailPageProps {
  spot: ObservationSpot;
  reviews: ObservationReview[];
  onWriteReviewForSpot: (spot: ObservationSpot) => void;
  onViewNearbyStays: () => void;
}

export const SpotDetailPage: React.FC<SpotDetailPageProps> = ({
  spot,
  reviews,
  onWriteReviewForSpot,
  onViewNearbyStays,
}) => {
  const spotReviews = reviews.filter((r) => r.spotId === spot.id);

  return (
    <div className="w-full max-w-5xl mx-auto px-4 md:px-6 pt-6 pb-24 md:pb-14">
      <div className="grid grid-cols-1 md:grid-cols-[1fr_320px] gap-6 items-start">
        {/* 좌측 메인 정보 */}
        <div className="space-y-5">
          <div>
            <p className="text-xs font-medium text-[#67d7f7]">관측지 상세</p>
            <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight mt-1">
              {spot.name}
            </h1>
            <p className="text-xs md:text-sm text-slate-400 mt-2">{spot.description}</p>
          </div>

          {/* 카드 1: 현장 접근 */}
          <section className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08]">
            <h2 className="text-sm font-bold text-white">현장 접근</h2>
            <div className="mt-3 space-y-1.5 text-xs md:text-sm text-slate-300">
              <p>
                {spot.accessInfo.nightAccess}
                <span className="mx-2 text-slate-600">·</span>
                {spot.accessInfo.parking}
              </p>
              <p className="text-slate-400">
                {spot.accessInfo.lightCondition}
                <span className="mx-2 text-slate-600">·</span>
                {spot.accessInfo.lastVerified}
              </p>
            </div>
          </section>

          {/* 카드 2: 관측 후기 */}
          <section className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08]">
            <h2 className="text-sm font-bold text-white">관측 후기</h2>

            {spotReviews.length === 0 ? (
              <p className="text-xs md:text-sm text-slate-400 mt-3">
                아직 등록된 관측 후기가 없어요. 첫 번째 기록을 남겨보세요.
              </p>
            ) : (
              <div className="mt-3.5 space-y-4">
                {spotReviews.map((review) => (
                  <article
                    key={review.id}
                    className="p-4 rounded-xl bg-[#131f31] border border-white/[0.06] space-y-2"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {review.isExample && (
                        <span className="px-2 py-0.5 rounded bg-[#182d46] text-[#7be2fb] text-[10px] font-semibold">
                          예시 관측 기록
                        </span>
                      )}
                      <span className="text-[11px] text-slate-400">
                        {review.observedAt} · {review.observationType}
                      </span>
                    </div>

                    <p className="text-sm font-bold text-white">{review.summary}</p>

                    {review.fieldMemo && (
                      <p className="text-xs text-slate-400">현장 메모 · {review.fieldMemo}</p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* 우측 사이드바 */}
        <aside className="p-4 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-3 md:sticky md:top-20">
          <div className="w-full h-52 rounded-xl bg-[#0b1320] border border-white/10 flex items-center justify-center text-xs text-slate-500">
            이미지 없음
          </div>

          <button
            onClick={() => onWriteReviewForSpot(spot)}
            className="w-full py-3 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs md:text-sm font-bold transition cursor-pointer"
          >
            이 장소 후기 쓰기
          </button>

          <button
            onClick={onViewNearbyStays}
            className="w-full py-3 rounded-xl bg-[#142033] hover:bg-[#1b2b42] text-slate-200 text-xs md:text-sm font-semibold border border-white/10 transition cursor-pointer"
          >
            주변 숙소 보기
          </button>
        </aside>
      </div>
    </div>
  );
};
