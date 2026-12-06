import React, { useState } from "react";
import type { MockUser, ObservationReview } from "../../types/mvp";
import { X } from "lucide-react";

interface MyRecordsPageProps {
  reviews: ObservationReview[];
  user: MockUser | null;
  onWriteReview: () => void;
  onGoLogin: () => void;
  onLogout: () => void;
}

type RecordFilter = "all" | "quick" | "detailed";

export const MyRecordsPage: React.FC<MyRecordsPageProps> = ({
  reviews,
  user,
  onWriteReview,
  onGoLogin,
  onLogout,
}) => {
  const [filter, setFilter] = useState<RecordFilter>("all");
  const [selectedReview, setSelectedReview] = useState<ObservationReview | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showPhotoModal, setShowPhotoModal] = useState(false);

  const filteredReviews = reviews.filter((r) => {
    if (filter === "all") return true;
    return r.mode === filter;
  });

  return (
    <div className="w-full max-w-5xl mx-auto px-4 md:px-6 pt-6 md:pt-8 pb-24 md:pb-14">
      {/* 상단 타이틀 및 액션 버튼 */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="md:hidden text-xs font-semibold text-[#67d7f7]">내 관측 기록</p>
          <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight mt-0.5 md:mt-0">
            <span className="hidden md:inline">내 관측 기록</span>
            <span className="md:hidden">관측 기록</span>
          </h1>
          <p className="hidden md:block text-sm text-slate-400 mt-1.5">
            관측 사진과 한 줄을 모아봤어요.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setShowProfileModal(true)}
            className="hidden md:inline-flex px-3.5 py-2 rounded-xl bg-[#142033] hover:bg-[#1b2c45] text-xs font-semibold text-slate-200 border border-white/10 transition cursor-pointer"
          >
            프로필 설정
          </button>
          <button
            onClick={onWriteReview}
            className="px-4 py-2 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs font-bold transition cursor-pointer"
          >
            후기 쓰기
          </button>
        </div>
      </div>

      {/* 필터 바 */}
      <div className="mt-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {[
            { id: "all" as const, label: "전체" },
            { id: "quick" as const, label: "간편" },
            { id: "detailed" as const, label: "상세" },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setFilter(item.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                filter === item.id
                  ? "bg-[#162b42] text-[#7be2fb] border border-[#67d7f7]/35"
                  : "bg-[#121c2c] text-slate-400 border border-white/[0.08] hover:text-slate-200"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          onClick={() => setShowPhotoModal(true)}
          className="hidden md:inline-flex px-3 py-1.5 rounded-lg bg-[#121c2c] hover:bg-[#19283e] text-xs font-medium text-slate-300 border border-white/[0.08] transition cursor-pointer"
        >
          업로드 사진 관리
        </button>
      </div>

      {/* 기록 카드 그리드 */}
      {filteredReviews.length === 0 ? (
        <div className="mt-8 p-10 rounded-2xl bg-[#0f1826] border border-white/[0.08] text-center">
          <p className="text-sm text-slate-400">해당 조건의 관측 기록이 아직 없어요.</p>
          <button
            onClick={onWriteReview}
            className="mt-4 px-4 py-2 rounded-xl bg-[#62d9f7] text-[#07131e] text-xs font-bold cursor-pointer"
          >
            첫 관측 후기 쓰기
          </button>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {filteredReviews.map((review) => (
            <article
              key={review.id}
              onClick={() => setSelectedReview(review)}
              className="rounded-2xl bg-[#0f1826] border border-white/[0.08] hover:border-[#62d9f7]/40 overflow-hidden transition cursor-pointer group"
            >
              <div className="h-44 w-full overflow-hidden bg-[#0b1320] flex items-center justify-center">
                {review.imageUrl ? (
                  <img
                    src={review.imageUrl}
                    alt={review.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                  />
                ) : (
                  <span className="text-xs text-slate-500">이미지 없음</span>
                )}
              </div>
              <div className="p-4">
                <h2 className="text-sm font-bold text-white truncate">{review.title}</h2>
                <p className="text-xs text-slate-400 mt-1">
                  {review.regionShort} · {review.shortDate}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* 후기 상세 모달 */}
      {selectedReview && (
        <div
          onClick={() => setSelectedReview(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-[#0f1826] border border-white/12 overflow-hidden shadow-2xl max-h-[86vh] overflow-y-auto"
          >
            <div className="relative h-52 w-full bg-[#0b1320] flex items-center justify-center">
              {selectedReview.imageUrl ? (
                <img
                  src={selectedReview.imageUrl}
                  alt={selectedReview.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs text-slate-500">이미지 없음</span>
              )}
              <button
                onClick={() => setSelectedReview(null)}
                className="absolute top-3 right-3 p-1.5 rounded-lg bg-[#0b1320]/80 text-slate-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span className="px-2 py-0.5 rounded bg-[#16273d] text-[#7be2fb] font-semibold">
                  {selectedReview.mode === "detailed" ? "상세 후기" : "간편 후기"}
                </span>
                <span>
                  {selectedReview.spotName} · {selectedReview.observedAt}
                </span>
              </div>
              <h3 className="text-lg font-bold text-white">{selectedReview.title}</h3>
              <p className="text-sm text-slate-300 leading-relaxed">{selectedReview.summary}</p>
              {selectedReview.contentBlocks?.map((b, i) =>
                b.type === "text" ? (
                  <p key={i} className="text-xs md:text-sm text-slate-300 leading-relaxed">
                    {b.value}
                  </p>
                ) : null
              )}
              {selectedReview.weatherMeta && (
                <div className="pt-3 border-t border-white/[0.08] text-xs text-slate-400 space-y-1">
                  <p>광공해: {selectedReview.weatherMeta.lightPollution}</p>
                  <p>구름: {selectedReview.weatherMeta.cloudStatus}</p>
                  <p>기온: {selectedReview.weatherMeta.temperature}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 프로필 설정 모달 */}
      {showProfileModal && (
        <div
          onClick={() => setShowProfileModal(false)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[#0f1826] border border-white/12 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">프로필 설정</h3>
              <button
                onClick={() => setShowProfileModal(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {user ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-[#131f31] border border-white/[0.06] text-xs space-y-1">
                  <p className="text-white font-semibold">{user.name}</p>
                  <p className="text-slate-400">{user.email}</p>
                  <p className="text-[#67d7f7]">
                    {user.provider === "naver" ? "네이버 로그인 연동" : "Google 로그인 연동"} (MVP 목업)
                  </p>
                </div>
                <button
                  onClick={() => {
                    onLogout();
                    setShowProfileModal(false);
                  }}
                  className="w-full py-2.5 rounded-xl bg-[#1a2639] hover:bg-[#24344d] text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  로그아웃
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-slate-400">
                  현재 비로그인 상태로 로컬 예시 기록을 보고 있어요.
                </p>
                <button
                  onClick={() => {
                    setShowProfileModal(false);
                    onGoLogin();
                  }}
                  className="w-full py-2.5 rounded-xl bg-[#62d9f7] text-[#07131e] text-xs font-bold cursor-pointer"
                >
                  로그인하러 가기
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 업로드 사진 관리 모달 */}
      {showPhotoModal && (
        <div
          onClick={() => setShowPhotoModal(false)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#0f1826] border border-white/12 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">업로드 사진 관리</h3>
              <button
                onClick={() => setShowPhotoModal(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {reviews.map((r) => (
                <div
                  key={r.id}
                  className="h-20 rounded-lg overflow-hidden bg-[#0b1320] border border-white/10 flex items-center justify-center"
                >
                  {r.imageUrl ? (
                    <img src={r.imageUrl} alt={r.title} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[10px] text-slate-500">이미지 없음</span>
                  )}
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-400">
              API 연동 전에는 현재 브라우저 세션에 저장된 사진 미리보기만 표시됩니다.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
