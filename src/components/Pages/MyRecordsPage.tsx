import React, { useEffect, useRef, useState } from "react";
import {
  OBSERVATION_CATEGORY_LABELS,
  type AuthUser,
  type ObservationItem,
} from "../../types/mvp";
import { fetchObservationDetail, formatUtcToKst } from "../../utils/api";
import { renderSimpleMarkdown } from "../../utils/markdownLite";
import { ExternalLink, Pencil, Trash2, UserCheck, X } from "lucide-react";

interface MyRecordsPageProps {
  observations: ObservationItem[];
  loading: boolean;
  error: string | null;
  user: AuthUser | null;
  onRetry: () => void;
  onWriteReview: () => void;
  onEditObservation: (item: ObservationItem) => Promise<void> | void;
  onDeleteObservation: (logId: number) => Promise<void>;
  onGoLogin: () => void;
  onGoProfile: () => void;
}

type RecordFilter = "ALL" | "PUBLISHED" | "DRAFT";

export const MyRecordsPage: React.FC<MyRecordsPageProps> = ({
  observations,
  loading,
  error,
  user,
  onRetry,
  onWriteReview,
  onEditObservation,
  onDeleteObservation,
  onGoLogin,
  onGoProfile,
}) => {
  const [filter, setFilter] = useState<RecordFilter>("ALL");
  const [selected, setSelected] = useState<ObservationItem | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [startingEdit, setStartingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      detailAbortRef.current?.abort();
    };
  }, []);

  const loadModalDetail = (item: ObservationItem) => {
    detailAbortRef.current?.abort();
    const needsDetail =
      item.media === undefined ||
      item.content === undefined ||
      ((item.mediaCount || 0) > 0 && item.media.length === 0);

    if (!needsDetail) {
      setLoadingDetail(false);
      setDetailError(null);
      return;
    }

    const controller = new AbortController();
    detailAbortRef.current = controller;
    setLoadingDetail(true);
    setDetailError(null);

    fetchObservationDetail(item.id, controller.signal)
      .then((detail) => {
        if (controller.signal.aborted) return;
        setSelected((prev) => (prev && prev.id === detail.id ? detail : prev));
        setLoadingDetail(false);
      })
      .catch((err) => {
        if ((err as Error).name === "AbortError" || controller.signal.aborted) return;
        setDetailError(err instanceof Error ? err.message : "상세 내용을 불러오지 못했습니다.");
        setLoadingDetail(false);
      });
  };

  const handleOpenDetail = (item: ObservationItem) => {
    setConfirmDeleteId(null);
    setDeleteError(null);
    setSelected(item);
    loadModalDetail(item);
  };

  const handleCloseModal = () => {
    detailAbortRef.current?.abort();
    detailAbortRef.current = null;
    setSelected(null);
    setLoadingDetail(false);
    setDetailError(null);
    setStartingEdit(false);
  };

  const filtered = observations.filter((item) => {
    if (filter === "ALL") return true;
    return item.status === filter;
  });

  const handleConfirmDelete = async (logId: number) => {
    if (deletingId) return;
    setDeletingId(logId);
    setDeleteError(null);
    try {
      await onDeleteObservation(logId);
      setConfirmDeleteId(null);
      setSelected(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "삭제에 실패했습니다.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 md:px-6 pt-6 md:pt-8 pb-24 md:pb-14">
      {/* 상단 타이틀 및 액션 버튼 */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#67d7f7]">내 관측 · 후기 기록</p>
          <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight mt-0.5">
            내 기록
          </h1>
          <p className="hidden md:block text-sm text-slate-400 mt-1">
            발행한 후기와 임시저장 글을 관리할 수 있어요.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={user ? onGoProfile : onGoLogin}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#142033] hover:bg-[#1b2c45] text-xs font-semibold text-slate-200 border border-white/10 transition cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5 text-[#67d7f7]" />
            <span>{user ? "프로필 · 블로그" : "로그인"}</span>
          </button>
          <button
            type="button"
            onClick={onWriteReview}
            className="px-4 py-2 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs font-bold transition cursor-pointer"
          >
            후기 쓰기
          </button>
        </div>
      </div>

      {!user ? (
        <div className="mt-8 p-8 rounded-2xl bg-[#0f1826] border border-white/[0.08] text-center space-y-4">
          <p className="text-sm font-semibold text-white">Google 로그인 후 내 기록을 관리할 수 있어요.</p>
          <p className="text-xs text-slate-400">
            로그인하지 않은 상태에서도 &quot;후기 쓰기&quot;에서 먼저 글을 작성해 두면 로그인 후 그대로 이어서 발행됩니다.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onGoLogin}
              className="px-5 py-2.5 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs font-bold transition cursor-pointer"
            >
              Google로 로그인
            </button>
            <button
              type="button"
              onClick={onWriteReview}
              className="px-5 py-2.5 rounded-xl bg-[#142033] hover:bg-[#1c2d47] text-slate-200 text-xs font-semibold border border-white/10 transition cursor-pointer"
            >
              먼저 글 써보기
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 필터 바 */}
          <div className="mt-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: "ALL", label: "전체" },
                  { id: "PUBLISHED", label: "발행됨" },
                  { id: "DRAFT", label: "임시저장" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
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
            <span className="text-xs text-slate-400">총 {filtered.length}건</span>
          </div>

          {error && (
            <div className="mt-5 p-4 rounded-2xl bg-rose-950/40 border border-rose-500/35 flex items-center justify-between gap-3">
              <p className="text-xs text-rose-200">{error}</p>
              <button
                type="button"
                onClick={onRetry}
                className="px-3 py-1.5 rounded-lg bg-rose-900/60 text-xs font-semibold text-white cursor-pointer shrink-0"
              >
                다시 불러오기
              </button>
            </div>
          )}

          {loading ? (
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-64 rounded-2xl bg-[#0f1826] border border-white/[0.06] animate-pulse"
                />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="mt-8 p-10 rounded-2xl bg-[#0f1826] border border-white/[0.08] text-center">
              <p className="text-sm text-slate-400">해당 조건의 기록이 아직 없어요.</p>
              <button
                type="button"
                onClick={onWriteReview}
                className="mt-4 px-4 py-2 rounded-xl bg-[#62d9f7] text-[#07131e] text-xs font-bold cursor-pointer"
              >
                첫 후기 쓰기
              </button>
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {filtered.map((item) => {
                const coverUrl = item.media?.[0]?.url || item.coverMediaUrl || undefined;
                const photoCount = Math.max(item.media?.length || 0, item.mediaCount || 0);
                const catLabel = item.category
                  ? OBSERVATION_CATEGORY_LABELS[item.category]
                  : "기록";
                return (
                  <article
                    key={item.id}
                    onClick={() => handleOpenDetail(item)}
                    className="rounded-2xl bg-[#0f1826] border border-white/[0.08] hover:border-[#62d9f7]/40 overflow-hidden transition cursor-pointer group flex flex-col"
                  >
                    <div className="relative h-44 w-full overflow-hidden bg-[#0b1320] flex items-center justify-center">
                      {coverUrl ? (
                        <img
                          src={coverUrl}
                          alt={item.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        />
                      ) : (
                        <span className="text-xs text-slate-500">사진 없음</span>
                      )}
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            item.status === "DRAFT"
                              ? "bg-amber-950/90 text-amber-200 border border-amber-500/40"
                              : "bg-[#0b1320]/85 text-[#7be2fb] border border-[#67d7f7]/30"
                          }`}
                        >
                          {item.status === "DRAFT" ? "임시저장" : catLabel}
                        </span>
                      </div>
                      {photoCount > 1 && (
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/70 text-[10px] text-white">
                          +{photoCount - 1}
                        </span>
                      )}
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between">
                      <div>
                        <h2 className="text-sm font-bold text-white line-clamp-2">{item.title}</h2>
                        <p className="text-[11px] text-slate-400 mt-1.5">
                          {item.locationName || item.regionTag || "자유 기록"} ·{" "}
                          {formatUtcToKst(item.observedStartAt)}
                        </p>
                      </div>

                      {item.externalUrl && (
                        <p className="text-[11px] text-[#67d7f7] mt-2 inline-flex items-center gap-1">
                          <ExternalLink className="w-3 h-3" />
                          블로그 링크 연결됨
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* 상세 모달 */}
      {selected && (
        <div
          onClick={handleCloseModal}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl bg-[#0f1826] border border-white/12 overflow-hidden shadow-2xl max-h-[88vh] overflow-y-auto"
          >
            <div className="relative bg-[#0b1320]">
              {selected.media && selected.media.length > 0 ? (
                <div className="grid grid-cols-1 gap-1">
                  <img
                    src={selected.media[0].url}
                    alt={selected.title}
                    className="w-full h-56 object-cover"
                  />
                  {selected.media.length > 1 && (
                    <div className="grid grid-cols-4 gap-1 p-1">
                      {selected.media.slice(1).map((m) => (
                        <img
                          key={m.id}
                          src={m.url}
                          alt="첨부 사진"
                          className="w-full h-16 object-cover rounded"
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : selected.coverMediaUrl ? (
                <div className="relative">
                  <img
                    src={selected.coverMediaUrl}
                    alt={selected.title}
                    className="w-full h-56 object-cover"
                  />
                  {loadingDetail && (
                    <span className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#0b1320]/85 text-[11px] text-[#7be2fb]">
                      전체 사진 불러오는 중...
                    </span>
                  )}
                </div>
              ) : loadingDetail ? (
                <div className="h-32 flex items-center justify-center text-xs text-[#7be2fb]">
                  상세 내용 불러오는 중...
                </div>
              ) : (
                <div className="h-32 flex items-center justify-center text-xs text-slate-500">
                  첨부 사진 없음
                </div>
              )}
              <button
                type="button"
                onClick={handleCloseModal}
                aria-label="모달 닫기"
                className="absolute top-3 right-3 p-1.5 rounded-lg bg-[#0b1320]/85 text-slate-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <span className="px-2 py-0.5 rounded bg-[#16273d] text-[#7be2fb] font-semibold">
                  {selected.status === "DRAFT"
                    ? "임시저장"
                    : selected.category
                      ? OBSERVATION_CATEGORY_LABELS[selected.category]
                      : "발행됨"}
                </span>
                <span>{selected.locationName || selected.regionTag || "자유 기록"}</span>
                <span>·</span>
                <span>{formatUtcToKst(selected.observedStartAt)}</span>
              </div>

              <h3 className="text-lg font-bold text-white">{selected.title}</h3>

              {loadingDetail && selected.content === undefined ? (
                <p className="text-xs text-slate-400">본문을 불러오는 중...</p>
              ) : (
                selected.content && renderSimpleMarkdown(selected.content)
              )}

              {detailError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-950/45 border border-rose-500/35 flex items-center justify-between gap-3"
                >
                  <p className="text-xs text-rose-200">{detailError}</p>
                  <button
                    type="button"
                    onClick={() => loadModalDetail(selected)}
                    className="px-2.5 py-1 rounded-lg bg-rose-900/70 text-[11px] font-semibold text-white cursor-pointer shrink-0"
                  >
                    다시 시도
                  </button>
                </div>
              )}

              {selected.externalUrl && (
                <div>
                  <a
                    href={selected.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#15253c] hover:bg-[#1e3454] text-xs font-semibold text-[#7be2fb] border border-[#62d9f7]/30 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    원문 블로그 보기
                  </a>
                </div>
              )}

              {(selected.tags?.length ||
                selected.equipmentInfo ||
                selected.skyClarityScore ||
                selected.bortleSnapshot ||
                selected.cloudCoveragePctSnapshot !== null && selected.cloudCoveragePctSnapshot !== undefined) && (
                <div className="pt-3 border-t border-white/[0.08] text-xs text-slate-400 space-y-1">
                  {selected.tags && selected.tags.length > 0 && (
                    <p>태그: {selected.tags.map((t) => `#${t}`).join(" ")}</p>
                  )}
                  {selected.equipmentInfo && <p>장비: {selected.equipmentInfo}</p>}
                  {selected.skyClarityScore && <p>밤하늘 선명도: {selected.skyClarityScore} / 5</p>}
                  {selected.bortleSnapshot && <p>광공해: Bortle {selected.bortleSnapshot}</p>}
                  {selected.cloudCoveragePctSnapshot !== null &&
                    selected.cloudCoveragePctSnapshot !== undefined && (
                      <p>위성 운량 스냅샷: {Math.round(selected.cloudCoveragePctSnapshot)}%</p>
                    )}
                </div>
              )}

              {deleteError && <p className="text-xs text-rose-300">{deleteError}</p>}

              <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={loadingDetail || startingEdit}
                  onClick={async () => {
                    if (loadingDetail || startingEdit) return;
                    const target = selected;
                    setStartingEdit(true);
                    setDetailError(null);
                    try {
                      await onEditObservation(target);
                      handleCloseModal();
                    } catch (err) {
                      setDetailError(
                        err instanceof Error
                          ? err.message
                          : "수정할 글 정보를 불러오지 못했습니다. 다시 시도해 주세요."
                      );
                    } finally {
                      setStartingEdit(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#152236] hover:bg-[#1d2f4a] text-xs font-semibold text-white border border-white/10 transition cursor-pointer disabled:opacity-50"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {startingEdit ? "불러오는 중..." : "수정하기"}
                </button>

                {confirmDeleteId === selected.id ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-rose-300">정말 삭제할까요?</span>
                    <button
                      type="button"
                      disabled={deletingId === selected.id}
                      onClick={() => handleConfirmDelete(selected.id)}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                    >
                      {deletingId === selected.id ? "삭제 중..." : "확인 삭제"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#142033] text-xs text-slate-300 cursor-pointer"
                    >
                      취소
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(selected.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#142033] hover:bg-rose-950/60 text-xs font-semibold text-slate-300 hover:text-rose-200 border border-white/10 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    삭제
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
