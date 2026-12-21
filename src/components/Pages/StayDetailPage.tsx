import React, { useEffect, useRef, useState } from "react";
import type { StayItem, StayReviewItem } from "../../types/stay";
import type { AuthUser, ObservationSpot } from "../../types/mvp";
import {
  generateUuidV4,
  trackReviewWriteStart,
  trackStayDetailView,
  trackStayExternalClick,
  type SelectionSource,
} from "../../sdk/noa";
import {
  ApiError,
  createStayReview,
  deleteStayReview,
  fetchStayReviews,
  updateStayReview,
} from "../../utils/api";
import {
  formatBortleShort,
  formatBortleSubtitle,
  getBortleMeta,
  getStayBortleGrade,
  isValidLpValue,
} from "../../utils/lightPollution";
import { Pencil, Star, Trash2 } from "lucide-react";

interface StayDetailPageProps {
  stay: StayItem;
  nearbySpot: ObservationSpot;
  user: AuthUser | null;
  cloudCoveragePct?: number;
  selectionSource?: SelectionSource;
  onOpenSpotDetail: (spot: ObservationSpot) => void;
  onWriteDetailedObservationForStay: (stay: StayItem) => void;
  onRequireLogin: () => void;
  onBackToMap: () => void;
}

export const StayDetailPage: React.FC<StayDetailPageProps> = ({
  stay,
  nearbySpot,
  user,
  cloudCoveragePct,
  selectionSource = "other",
  onOpenSpotDetail,
  onWriteDetailedObservationForStay,
  onRequireLogin,
  onBackToMap,
}) => {
  const naverSearchUrl =
    stay.naverMapUrl && stay.naverMapUrl.startsWith("https://map.naver.com/")
      ? stay.naverMapUrl
      : `https://map.naver.com/p/search/${encodeURIComponent(stay.title)}`;

  const imageUrl = stay.firstImage || stay.firstimage || "";
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [stay.id, imageUrl]);

  const bortleGrade = getStayBortleGrade(stay);
  const bortleMeta = getBortleMeta(bortleGrade, stay.lpValue);
  const bortleShort = formatBortleShort(stay);
  const bortleSubtitle = formatBortleSubtitle(stay);

  const [stayReviews, setStayReviews] = useState<StayReviewItem[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [editingReviewId, setEditingReviewId] = useState<number | null>(null);
  const [rating, setRating] = useState(5);
  const [skyClarityScore, setSkyClarityScore] = useState(4);
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const trackedStayIdRef = useRef<string | null>(null);

  useEffect(() => {
    const placeId = String(stay.id);
    if (trackedStayIdRef.current !== placeId) {
      trackedStayIdRef.current = placeId;
      trackStayDetailView({ placeId, selectionSource });
    }
  }, [stay.id, selectionSource]);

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

  const handleOpenCreateForm = () => {
    if (!user) {
      onRequireLogin();
      return;
    }
    const isOpeningNew = !showReviewForm;
    setEditingReviewId(null);
    setRating(5);
    setSkyClarityScore(4);
    setContent("");
    setReviewError(null);
    setShowReviewForm((prev) => !prev);
    if (isOpeningNew) {
      trackReviewWriteStart({ draftId: generateUuidV4(), reviewType: "simple" });
    }
  };

  const handleStartEdit = (rev: StayReviewItem) => {
    setEditingReviewId(rev.id);
    setRating(rev.rating);
    setSkyClarityScore(rev.skyClarityScore ?? 4);
    setContent(rev.content || "");
    setReviewError(null);
    setShowReviewForm(true);
  };

  const handleSubmitStayReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!user) {
      onRequireLogin();
      return;
    }
    setSubmitting(true);
    setReviewError(null);

    const payload = {
      rating,
      skyClarityScore,
      visitedAt: new Date().toISOString(),
      cloudCoveragePctSnapshot:
        cloudCoveragePct !== undefined ? Number(cloudCoveragePct.toFixed(1)) : null,
      content: content.trim() || null,
    };

    try {
      if (editingReviewId !== null) {
        const updated = await updateStayReview(stay.id, editingReviewId, payload);
        setStayReviews((prev) =>
          prev.map((r) => (r.id === editingReviewId ? { ...r, ...updated, isMine: true } : r))
        );
      } else {
        const created = await createStayReview(stay.id, payload);
        setStayReviews((prev) => [{ ...created, isMine: true }, ...prev]);
      }
      setContent("");
      setEditingReviewId(null);
      setShowReviewForm(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onRequireLogin();
        return;
      }
      setReviewError(err instanceof Error ? err.message : "숙소 후기 저장에 실패했습니다.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteStayReview = async (review: StayReviewItem) => {
    setReviewError(null);
    try {
      await deleteStayReview(stay.id, review.id);
      setStayReviews((prev) => prev.filter((r) => r.id !== review.id));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onRequireLogin();
        return;
      }
      setReviewError(err instanceof Error ? err.message : "후기 삭제에 실패했습니다.");
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 md:px-6 pt-6 pb-24 md:pb-14">
      <div className="grid grid-cols-1 md:grid-cols-[1fr_320px] gap-6 items-start">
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

          <section className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08]">
            <h2 className="text-sm font-bold text-white">숙소에서 별 보기</h2>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="inline-block px-2.5 py-1 rounded-md bg-[#16273d] text-[#7be2fb] text-[11px] font-semibold border border-[#67d7f7]/25">
                부지 내 관측 위치 미확인
              </span>
              {bortleGrade !== null ? (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold border ${bortleMeta.badgeClass}`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: bortleMeta.swatchHex,
                      border: bortleMeta.swatchBorder
                        ? `1px solid ${bortleMeta.swatchBorder}`
                        : undefined,
                    }}
                  />
                  {bortleShort}
                  {stay.lpEvalYear ? ` (${stay.lpEvalYear})` : ""}
                </span>
              ) : (
                <span className="inline-block px-2.5 py-1 rounded-md bg-[#142033] text-slate-400 text-[11px] font-medium border border-white/10">
                  광공해 등급 미확인
                </span>
              )}
              {stay.skyScore !== null && stay.skyScore !== undefined && (
                <span className="inline-block px-2.5 py-1 rounded-md bg-[#142033] text-[#7be2fb] text-[11px] font-semibold border border-white/10">
                  밤하늘 점수 {Math.round(stay.skyScore)} / 100
                </span>
              )}
              {isValidLpValue(stay.lpValue) && (
                <span className="inline-block px-2.5 py-1 rounded-md bg-[#142033] text-slate-300 text-[11px] font-medium border border-white/10">
                  광공해 지수 {stay.lpValue} / 15
                </span>
              )}
            </div>
            {bortleSubtitle && (
              <p className="text-xs text-slate-200 mt-2.5 font-medium">
                광공해 등급 안내: {bortleSubtitle}
              </p>
            )}
            <p className="text-xs md:text-sm text-slate-300 mt-2 leading-relaxed">
              현장 조명과 야간 이용 조건을 확인한 뒤 방문하세요.
            </p>
          </section>

          <section className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08]">
            <h2 className="text-sm font-bold text-white">주변 관측지</h2>
            <p className="text-sm md:text-base font-semibold text-slate-100 mt-2.5">
              {nearbySpot.name}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              차량 이동 시간 · 야간 출입 · 주차 확인 필요
            </p>
            <div className="mt-3.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onOpenSpotDetail(nearbySpot)}
                className="px-4 py-2 rounded-xl bg-[#152236] hover:bg-[#1c2e47] text-slate-100 text-xs font-semibold border border-white/10 transition cursor-pointer"
              >
                관측지 상세 보기
              </button>
              <button
                type="button"
                onClick={() => onWriteDetailedObservationForStay(stay)}
                className="px-4 py-2 rounded-xl bg-[#14253b] hover:bg-[#1b324e] text-[#7be2fb] text-xs font-semibold border border-[#67d7f7]/30 transition cursor-pointer"
              >
                사진 · 블로그 포함 후기 쓰기
              </button>
            </div>
          </section>

          <section className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">
                숙소 한줄평 {stayReviews.length > 0 ? `(${stayReviews.length})` : ""}
              </h2>
              <button
                type="button"
                onClick={handleOpenCreateForm}
                className="px-3 py-1.5 rounded-lg bg-[#152236] hover:bg-[#1c2e47] text-xs font-semibold text-[#7be2fb] border border-[#67d7f7]/25 transition cursor-pointer"
              >
                {!user ? "로그인 후 한줄평 쓰기" : showReviewForm ? "작성 취소" : "한줄평 쓰기"}
              </button>
            </div>

            {reviewError && <p className="mt-3 text-xs text-rose-300">{reviewError}</p>}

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
                    {submitting
                      ? "저장 중..."
                      : editingReviewId !== null
                        ? "수정 저장"
                        : "한줄평 등록"}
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
                {stayReviews.map((rev) => {
                  const isOwn = Boolean(
                    rev.isMine || (user && rev.userId !== undefined && rev.userId === user.id)
                  );
                  return (
                    <article
                      key={rev.id}
                      className="p-3.5 rounded-xl bg-[#131f31] border border-white/[0.06] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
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
                          {rev.author?.nickname && (
                            <span className="text-slate-300 font-medium">
                              · {rev.author.nickname}
                            </span>
                          )}
                        </div>
                        {isOwn && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleStartEdit(rev)}
                              title="후기 수정"
                              className="p-1 text-slate-400 hover:text-white transition cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteStayReview(rev)}
                              title="후기 삭제"
                              className="p-1 text-slate-500 hover:text-rose-400 transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      {rev.content && (
                        <p className="text-xs md:text-sm text-slate-200 leading-relaxed">
                          {rev.content}
                        </p>
                      )}
                      {rev.author?.blogs && rev.author.blogs.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {rev.author.blogs.map((b) => (
                            <a
                              key={b.id}
                              href={b.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-0.5 rounded bg-[#0f1826] text-[10px] text-[#7be2fb] border border-white/10 hover:border-[#67d7f7]/40"
                            >
                              {b.label}
                            </a>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <aside className="p-4 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-3 md:sticky md:top-20">
          {imageUrl && !imgError ? (
            <img
              src={imageUrl}
              alt={stay.title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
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
            onClick={() =>
              trackStayExternalClick({
                placeId: String(stay.id),
                linkId: "naver_map_search",
              })
            }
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
