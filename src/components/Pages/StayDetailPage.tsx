import React, { useEffect, useState } from "react";
import type { StayItem, StayReviewItem } from "../../types/stay";
import type { ObservationSpot } from "../../types/mvp";
import {
  createStayReview,
  deleteStayReview,
  fetchStayReviews,
} from "../../utils/api";
import { Star, Trash2 } from "lucide-react";

interface StayDetailPageProps {
  stay: StayItem;
  nearbySpot: ObservationSpot;
  cloudCoveragePct?: number;
  onOpenSpotDetail: (spot: ObservationSpot) => void;
  onBackToMap: () => void;
}

export const StayDetailPage: React.FC<StayDetailPageProps> = ({
  stay,
  nearbySpot,
  cloudCoveragePct,
  onOpenSpotDetail,
  onBackToMap,
}) => {
  const naverSearchUrl = `https://map.naver.com/p/search/${encodeURIComponent(stay.title)}`;

  // 숙소 후기 상태 (GET/POST/DELETE /api/stays/{stay_id}/reviews 연동)
  const [stayReviews, setStayReviews] = useState<StayReviewItem[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [rating, setRating] = useState(5);
  const [skyClarityScore, setSkyClarityScore] = useState(4);
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingReviews(true);
    fetchStayReviews(stay.id, { limit: 20 }, controller.signal)
      .then((res) => {
        setStayReviews(res.items);
      })
      .catch(() => {
        setStayReviews([]);
      })
      .finally(() => {
        setLoadingReviews(false);
      });
    return () => controller.abort();
  }, [stay.id]);

  const handleSubmitStayReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);

    const payload = {
      rating,
      skyClarityScore,
      visitedAt: new Date().toISOString(),
      cloudCoveragePctSnapshot:
        cloudCoveragePct !== undefined ? Number(cloudCoveragePct.toFixed(1)) : null,
      content: content.trim() || null,
    };

    try {
      const created = await createStayReview(stay.id, payload);
      setStayReviews((prev) => [created, ...prev]);
    } catch {
      // 목업 숙소 ID 등 서버 미등록 숙소인 경우 현재 화면에 로컬 미리보기로 추가
      setStayReviews((prev) => [
        {
          id: Date.now(),
          stayId: stay.id,
          ...payload,
          createdAt: new Date().toISOString(),
          isLocalOnly: true,
        },
        ...prev,
      ]);
    } finally {
      setContent("");
      setShowReviewForm(false);
      setSubmitting(false);
    }
  };

  const handleDeleteStayReview = async (review: StayReviewItem) => {
    if (!review.isLocalOnly) {
      try {
        await deleteStayReview(stay.id, review.id);
      } catch {
        // 삭제 실패 시에도 UI 일관성 유지
      }
    }
    setStayReviews((prev) => prev.filter((r) => r.id !== review.id));
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 md:px-6 pt-6 pb-24 md:pb-14">
      <div className="grid grid-cols-1 md:grid-cols-[1fr_320px] gap-6 items-start">
        {/* 좌측 메인 정보 */}
        <div className="space-y-5">
          <div>
            <p className="text-xs font-medium text-[#67d7f7]">숙소 상세</p>
            <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight mt-1">
              {stay.title}
            </h1>
            <p className="text-xs md:text-sm text-slate-400 mt-2">
              {stay.addr1} · 네이버 지도에서 위치 확인
            </p>
          </div>

          {/* 카드 1: 숙소에서 별 보기 */}
          <section className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08]">
            <h2 className="text-sm font-bold text-white">숙소에서 별 보기</h2>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="inline-block px-2.5 py-1 rounded-md bg-[#16273d] text-[#7be2fb] text-[11px] font-semibold border border-[#67d7f7]/25">
                부지 내 관측 위치 미확인
              </span>
              {stay.bortle !== null && stay.bortle !== undefined && (
                <span className="inline-block px-2.5 py-1 rounded-md bg-[#142033] text-slate-200 text-[11px] font-medium border border-white/10">
                  Bortle {stay.bortle}
                  {stay.lpEvalYear ? ` (${stay.lpEvalYear})` : ""}
                </span>
              )}
              {stay.skyScore !== null && stay.skyScore !== undefined && (
                <span className="inline-block px-2.5 py-1 rounded-md bg-[#142033] text-[#7be2fb] text-[11px] font-semibold border border-white/10">
                  밤하늘 점수 {Math.round(stay.skyScore)} / 100
                </span>
              )}
            </div>
            <p className="text-xs md:text-sm text-slate-300 mt-3 leading-relaxed">
              현장 조명과 야간 이용 조건을 확인한 뒤 방문하세요.
            </p>
            <p className="text-xs text-slate-400 mt-1">
              숙소 자체 관측 조건은 확인이 필요한 상태로 표시해요.
            </p>
          </section>

          {/* 카드 2: 주변 관측지 */}
          <section className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08]">
            <h2 className="text-sm font-bold text-white">주변 관측지</h2>
            <p className="text-sm md:text-base font-semibold text-slate-100 mt-2.5">
              {nearbySpot.name}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              차량 이동 시간 · 야간 출입 · 주차 확인 필요
            </p>
            <button
              onClick={() => onOpenSpotDetail(nearbySpot)}
              className="mt-3.5 px-4 py-2 rounded-xl bg-[#152236] hover:bg-[#1c2e47] text-slate-100 text-xs font-semibold border border-white/10 transition cursor-pointer"
            >
              관측지 상세 보기
            </button>
          </section>

          {/* 카드 3: 숙소 후기 (GET/POST/DELETE /api/stays/{stay_id}/reviews 연동) */}
          <section className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">
                숙소 후기 {stayReviews.length > 0 ? `(${stayReviews.length})` : ""}
              </h2>
              <button
                type="button"
                onClick={() => setShowReviewForm((prev) => !prev)}
                className="px-3 py-1.5 rounded-lg bg-[#152236] hover:bg-[#1c2e47] text-xs font-semibold text-[#7be2fb] border border-[#67d7f7]/25 transition cursor-pointer"
              >
                {showReviewForm ? "작성 취소" : "숙소 후기 쓰기"}
              </button>
            </div>

            {showReviewForm && (
              <form
                onSubmit={handleSubmitStayReview}
                className="mt-4 p-4 rounded-xl bg-[#0b1320] border border-white/10 space-y-3"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">숙소 평점</label>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setRating(n)}
                          className="p-0.5 cursor-pointer"
                          aria-label={`${n}점`}
                        >
                          <Star
                            className={`w-4 h-4 ${
                              n <= rating ? "fill-[#62d9f7] text-[#62d9f7]" : "text-slate-600"
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">밤하늘 선명도</label>
                    <select
                      value={skyClarityScore}
                      onChange={(e) => setSkyClarityScore(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#0f1826] text-xs text-white border border-white/10"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n} className="bg-[#0f1826]">
                          {n} / 5
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <textarea
                  rows={3}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="숙소 주변 조명이나 야간 별 관측 경험을 남겨보세요."
                  className="w-full p-3 rounded-xl bg-[#0f1826] text-xs md:text-sm text-white placeholder:text-slate-500 border border-white/10 focus:outline-none focus:border-[#62d9f7] resize-none"
                />

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">
                    {cloudCoveragePct !== undefined
                      ? `현재 위성 운량 ${cloudCoveragePct.toFixed(0)}% 자동 기록`
                      : "운량 정보 미확인"}
                  </span>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs font-bold transition cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? "등록 중..." : "후기 등록"}
                  </button>
                </div>
              </form>
            )}

            {loadingReviews ? (
              <p className="text-xs text-slate-400 mt-3">숙소 후기를 불러오는 중...</p>
            ) : stayReviews.length === 0 ? (
              <p className="text-xs md:text-sm text-slate-400 mt-2">
                아직 등록한 숙소 후기가 없어요.
              </p>
            ) : (
              <div className="mt-3.5 space-y-3">
                {stayReviews.map((rev) => (
                  <article
                    key={rev.id}
                    className="p-3.5 rounded-xl bg-[#131f31] border border-white/[0.06] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-[#62d9f7] font-bold">★ {rev.rating}.0</span>
                        {rev.skyClarityScore && (
                          <span className="text-slate-400">
                            선명도 {rev.skyClarityScore}/5
                          </span>
                        )}
                        {rev.cloudCoveragePctSnapshot !== null &&
                          rev.cloudCoveragePctSnapshot !== undefined && (
                            <span className="text-slate-400">
                              운량 {Math.round(rev.cloudCoveragePctSnapshot)}%
                            </span>
                          )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteStayReview(rev)}
                        title="후기 삭제"
                        className="p-1 text-slate-500 hover:text-rose-400 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {rev.content && (
                      <p className="text-xs md:text-sm text-slate-200 leading-relaxed">
                        {rev.content}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* 우측 사이드바: 이미지 없음 + CTA */}
        <aside className="p-4 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-3 md:sticky md:top-20">
          {stay.firstimage ? (
            <img
              src={stay.firstimage}
              alt={stay.title}
              className="w-full h-52 rounded-xl object-cover border border-white/10"
            />
          ) : (
            <div className="w-full h-52 rounded-xl bg-[#0b1320] border border-white/10 flex items-center justify-center text-xs text-slate-500">
              이미지 없음
            </div>
          )}

          <a
            href={naverSearchUrl}
            target="_blank"
            rel="noreferrer"
            className="block w-full py-3 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs md:text-sm font-bold text-center transition"
          >
            네이버에서 숙소 확인
          </a>

          <button
            onClick={onBackToMap}
            className="w-full py-3 rounded-xl bg-[#142033] hover:bg-[#1b2b42] text-slate-200 text-xs md:text-sm font-semibold border border-white/10 transition cursor-pointer"
          >
            지도 탐색으로
          </button>
        </aside>
      </div>
    </div>
  );
};
