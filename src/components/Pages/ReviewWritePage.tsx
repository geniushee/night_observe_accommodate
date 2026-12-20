import React, { useEffect, useRef, useState } from "react";
import {
  OBSERVATION_CATEGORY_LABELS,
  type AuthUser,
  type ObservationCategory,
  type ObservationSpot,
  type ReviewDraft,
  type UserBlog,
} from "../../types/mvp";
import type { StayItem } from "../../types/stay";
import { NaverLocationPickerMap } from "../Map/NaverLocationPickerMap";
import { trackReviewWriteStart } from "../../sdk/noa";
import { ChevronDown, ChevronUp, ExternalLink, LocateFixed, MapPin, Plus, Star, Trash2, X } from "lucide-react";

interface ReviewWritePageProps {
  clientId: string;
  user: AuthUser | null;
  userBlogs: UserBlog[];
  spots: ObservationSpot[];
  stays: StayItem[];
  draft: ReviewDraft;
  submitting: boolean;
  submitError: string | null;
  onChangeDraft: (patch: Partial<ReviewDraft>) => void;
  onSubmit: (status: "PUBLISHED" | "DRAFT") => void;
  onGoProfileBlogs: () => void;
  onCancelEdit?: () => void;
  onResetDraft: () => void;
}

const CATEGORIES: ObservationCategory[] = [
  "general",
  "observation",
  "stay",
  "travel",
  "photo",
];

export const ReviewWritePage: React.FC<ReviewWritePageProps> = ({
  clientId,
  user,
  userBlogs,
  spots,
  stays,
  draft,
  submitting,
  submitError,
  onChangeDraft,
  onSubmit,
  onGoProfileBlogs,
  onCancelEdit,
  onResetDraft,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [detailsOpen, setDetailsOpen] = useState<boolean>(() =>
    Boolean(
      draft.hasLocation ||
        draft.editingLogId ||
        draft.category !== "general" ||
        draft.observedEndDate ||
        draft.tagsText ||
        draft.equipmentInfo ||
        draft.skyClarityScore !== null
    )
  );
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const pendingFilesRef = useRef(draft.pendingFiles);
  pendingFilesRef.current = draft.pendingFiles;

  const trackedDraftIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (draft.editingLogId) return;
    if (draft.reviewStartTracked) return;
    if (trackedDraftIdRef.current === draft.draftId) return;
    trackedDraftIdRef.current = draft.draftId;
    trackReviewWriteStart({ draftId: draft.draftId, reviewType: "detailed" });
    onChangeDraft({ reviewStartTracked: true });
  }, [draft.draftId, draft.editingLogId, draft.reviewStartTracked, onChangeDraft]);

  // 언마운트 시 남아있는 blob URL 정리
  useEffect(() => {
    return () => {
      pendingFilesRef.current.forEach((p) => {
        if (p.previewUrl.startsWith("blob:")) {
          URL.revokeObjectURL(p.previewUrl);
        }
      });
    };
  }, []);

  const insertAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    const current = draft.content;
    if (!el) {
      onChangeDraft({ content: current ? `${current}\n${snippet}` : snippet });
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const next = `${current.slice(0, start)}${snippet}${current.slice(end)}`;
    onChangeDraft({ content: next });
    window.requestAnimationFrame(() => {
      el.focus();
      const caret = start + snippet.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const added = files.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    onChangeDraft({
      pendingFiles: [...draft.pendingFiles, ...added],
      hadUnsavedPhotosBeforeAuth: false,
    });
    e.target.value = "";
  };

  const handleRemovePendingFile = (id: string) => {
    const target = draft.pendingFiles.find((p) => p.id === id);
    if (target && target.previewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(target.previewUrl);
    }
    const next = draft.pendingFiles.filter((p) => p.id !== id);
    onChangeDraft({
      pendingFiles: next,
      coverIndex: Math.min(draft.coverIndex, Math.max(0, next.length - 1)),
    });
  };

  const handleRemoveExistingMedia = (mediaId: number) => {
    onChangeDraft({
      existingMedia: draft.existingMedia.filter((m) => m.id !== mediaId),
      removedMediaIds: [...draft.removedMediaIds, mediaId],
    });
  };

  const handleSelectSpot = (spotId: string) => {
    const spot = spots.find((s) => s.id === spotId);
    if (!spot) return;
    onChangeDraft({
      hasLocation: true,
      locationMode: "spot",
      spotId: spot.id,
      locationName: spot.name,
      regionShort: spot.regionShort,
      lat: spot.lat,
      lon: spot.lon,
    });
  };

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      setGpsError("이 브라우저에서는 위치 정보(GPS)를 지원하지 않습니다.");
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChangeDraft({
          hasLocation: true,
          locationMode: "coordinate",
          lat: Number(pos.coords.latitude.toFixed(5)),
          lon: Number(pos.coords.longitude.toFixed(5)),
          locationName: draft.locationName || "현재 위치",
        });
        setGpsLoading(false);
      },
      () => {
        setGpsError("현재 위치를 가져오지 못했습니다. 위치 권한을 확인하거나 지도에서 직접 선택해 주세요.");
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleAttemptSubmit = (status: "PUBLISHED" | "DRAFT") => {
    setValidationError(null);
    if (!draft.title.trim()) {
      setValidationError("제목을 입력해 주세요.");
      return;
    }
    if (!draft.observedStartDate || !draft.observedStartTime) {
      setValidationError("시작 날짜와 시각을 입력해 주세요.");
      return;
    }
    if (status === "PUBLISHED") {
      const hasBody = draft.content.trim().length > 0;
      const hasPhotos = draft.pendingFiles.length + draft.existingMedia.length > 0;
      if (!hasBody && !hasPhotos) {
        setValidationError("발행하려면 본문을 작성하거나 사진을 1장 이상 첨부해 주세요.");
        return;
      }
    }
    if (draft.externalUrl.trim()) {
      try {
        const parsed = new URL(draft.externalUrl.trim());
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
          setValidationError("연결 블로그 URL은 http:// 또는 https://로 시작해야 합니다.");
          return;
        }
      } catch {
        setValidationError("연결 블로그 URL 형식이 올바르지 않습니다.");
        return;
      }
    }
    onSubmit(status);
  };

  const numericStays = stays.filter((s) => /^\d+$/.test(String(s.id)));

  return (
    <div className="w-full max-w-3xl mx-auto px-4 md:px-6 pt-5 md:pt-8 pb-24 md:pb-14">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#67d7f7]">
            {draft.editingLogId ? "기록 수정" : "새 기록 작성"}
          </p>
          <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight mt-1">
            {draft.editingLogId ? "작성한 글 수정하기" : "관측 · 여행 · 숙소 후기 쓰기"}
          </h1>
          <p className="text-xs md:text-sm text-slate-400 mt-1">
            제목과 시작 시각, 그리고 글이나 사진만 있으면 바로 남길 수 있어요.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {draft.editingLogId && onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="px-3 py-1.5 rounded-lg bg-[#142033] text-xs text-slate-300 border border-white/10 hover:text-white cursor-pointer"
            >
              수정 취소
            </button>
          )}
          {!draft.editingLogId && (
            <button
              type="button"
              onClick={onResetDraft}
              className="px-3 py-1.5 rounded-lg bg-[#142033] text-xs text-slate-400 border border-white/10 hover:text-white cursor-pointer"
            >
              초기화
            </button>
          )}
        </div>
      </div>

      {!user && (
        <div className="mt-4 p-3.5 rounded-xl bg-[#111c2d] border border-[#62d9f7]/25 text-xs text-slate-300 leading-relaxed">
          로그인 전에도 자유롭게 작성할 수 있어요. <strong className="text-white">발행하기</strong> 또는{" "}
          <strong className="text-white">임시저장</strong>을 누르면 Google 로그인 후 작성 내용이 그대로 복원됩니다.
        </div>
      )}

      {draft.hadUnsavedPhotosBeforeAuth && (
        <div className="mt-3 p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/35 text-xs text-amber-200 leading-relaxed">
          로그인 전 선택했던 사진 파일은 브라우저 보안상 유지되지 않아 다시 첨부해 주세요. 작성하신 글과 설정은 모두 복원되었습니다.
        </div>
      )}

      <div className="mt-5 p-5 md:p-6 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-5">
        {/* 1. 제목 (필수) */}
        <div>
          <label htmlFor="review-title" className="block text-xs font-medium text-slate-300 mb-1.5">
            제목 <span className="text-[#67d7f7]">*</span>
          </label>
          <input
            id="review-title"
            type="text"
            maxLength={140}
            value={draft.title}
            onChange={(e) => onChangeDraft({ title: e.target.value })}
            placeholder="예: 대관령 능선에서 만난 은하수와 숙소 후기"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b1320] text-sm md:text-base font-semibold text-white placeholder:text-slate-500 border border-white/10 focus:outline-none focus:border-[#62d9f7]"
          />
        </div>

        {/* 2. 관측/방문 시작 일시 (필수, 기본 현재 KST) */}
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            방문 · 관측 시작 일시 (KST) <span className="text-[#67d7f7]">*</span>
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="date"
              aria-label="시작 날짜"
              value={draft.observedStartDate}
              onChange={(e) => onChangeDraft({ observedStartDate: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl bg-[#0b1320] text-xs md:text-sm text-white border border-white/10 focus:outline-none focus:border-[#62d9f7]"
            />
            <input
              type="time"
              aria-label="시작 시각"
              value={draft.observedStartTime}
              onChange={(e) => onChangeDraft({ observedStartTime: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl bg-[#0b1320] text-xs md:text-sm text-white border border-white/10 focus:outline-none focus:border-[#62d9f7]"
            />
          </div>
        </div>

        {/* 3. 내 블로그 링크 바로 가져오기 (원클릭 삽입 + 연결 URL) */}
        {user && userBlogs.length > 0 ? (
          <div className="p-4 rounded-xl bg-[#0b1320] border border-[#62d9f7]/25 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#7be2fb]">내 블로그 링크 가져오기</span>
              <button
                type="button"
                onClick={onGoProfileBlogs}
                className="text-[11px] text-slate-400 hover:text-white underline underline-offset-2 cursor-pointer"
              >
                블로그 목록 관리
              </button>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] text-slate-400">1) 본문 커서 위치에 링크 바로 삽입</p>
              <div className="flex flex-wrap gap-1.5">
                {userBlogs.map((blog, idx) => (
                  <button
                    key={blog.id ?? `ins-${idx}`}
                    type="button"
                    onClick={() => insertAtCursor(`[${blog.label}](${blog.url})`)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#15253c] hover:bg-[#1e3454] text-[11px] font-medium text-[#8de5fc] border border-[#62d9f7]/25 transition cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    {blog.label} 본문 삽입
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-1 border-t border-white/[0.06]">
              <p className="text-[11px] text-slate-400">2) 글에 연결할 원문 블로그 URL 선택 (선택 후 세부 글 주소 수정 가능)</p>
              <div className="flex flex-wrap gap-1.5">
                {userBlogs.map((blog, idx) => {
                  const isSelected =
                    (blog.id !== undefined && draft.sourceBlogId === blog.id) ||
                    draft.externalUrl === blog.url;
                  return (
                    <button
                      key={blog.id ?? `link-${idx}`}
                      type="button"
                      onClick={() =>
                        onChangeDraft({
                          sourceBlogId: blog.id ?? null,
                          externalUrl: blog.url,
                        })
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                        isSelected
                          ? "bg-[#62d9f7] text-[#07131e] border-[#62d9f7]"
                          : "bg-[#142033] text-slate-300 border-white/10 hover:text-white"
                      }`}
                    >
                      <ExternalLink className="w-3 h-3" />
                      {blog.label}
                    </button>
                  );
                })}
              </div>
              <input
                type="url"
                value={draft.externalUrl}
                onChange={(e) =>
                  onChangeDraft({
                    externalUrl: e.target.value,
                    ...(e.target.value.trim() === "" ? { sourceBlogId: null } : {}),
                  })
                }
                placeholder="https://... (선택한 블로그 글 세부 URL)"
                className="w-full px-3 py-2 rounded-lg bg-[#0f1826] text-xs text-white placeholder:text-slate-500 border border-white/10 focus:outline-none focus:border-[#62d9f7]"
              />
            </div>
          </div>
        ) : user ? (
          <div className="p-3.5 rounded-xl bg-[#0b1320] border border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-400">
              프로필에서 내 블로그를 등록하면 글 작성 시 원클릭으로 불러올 수 있어요.
            </span>
            <button
              type="button"
              onClick={onGoProfileBlogs}
              className="px-3 py-1.5 rounded-lg bg-[#152236] hover:bg-[#1c2e48] text-[11px] font-semibold text-[#7be2fb] border border-[#67d7f7]/25 cursor-pointer"
            >
              블로그 등록하기
            </button>
          </div>
        ) : null}

        {/* 4. 본문 에디터 */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5 py-2 px-2.5 rounded-xl bg-[#0b1320] border border-white/[0.06] text-xs text-slate-300">
            {[
              { label: "소제목", snippet: "## 관측 메모\n" },
              { label: "굵게", snippet: "**강조할 내용**" },
              { label: "목록", snippet: "- 관측 포인트: " },
              { label: "구분선", snippet: "\n---\n" },
              { label: "링크", snippet: "[참고 링크](https://)" },
            ].map((tool) => (
              <button
                key={tool.label}
                type="button"
                onClick={() => insertAtCursor(tool.snippet)}
                className="px-2.5 py-1 rounded-md hover:bg-white/10 transition cursor-pointer"
              >
                {tool.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1 rounded-md text-[#67d7f7] hover:bg-[#67d7f7]/10 font-semibold transition cursor-pointer ml-auto"
            >
              + 사진 추가
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleFilesSelected}
              className="hidden"
            />
          </div>

          <textarea
            ref={textareaRef}
            rows={6}
            value={draft.content}
            onChange={(e) => onChangeDraft({ content: e.target.value })}
            placeholder="오늘 밤하늘 상태, 주변 조명, 숙소 분위기나 여행 이야기를 자유롭게 적어보세요."
            className="w-full p-3.5 rounded-xl bg-[#0b1320] text-sm text-slate-200 placeholder:text-slate-500 border border-white/[0.08] focus:outline-none focus:border-[#62d9f7] resize-y leading-relaxed"
          />
        </div>

        {/* 5. 다중 사진 업로드 및 미리보기 */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">
              사진 첨부 ({draft.existingMedia.length + draft.pendingFiles.length}장)
            </span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg bg-[#142033] hover:bg-[#1c2d47] text-xs font-semibold text-slate-200 border border-white/10 cursor-pointer"
            >
              + 사진 선택
            </button>
          </div>

          {draft.existingMedia.length === 0 && draft.pendingFiles.length === 0 ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full h-28 rounded-xl bg-[#0b1320] hover:bg-[#0e1828] border border-dashed border-white/15 flex flex-col items-center justify-center gap-1 text-xs text-slate-400 transition cursor-pointer"
            >
              <span className="font-semibold text-slate-200">+ 여러 장의 사진을 첨부할 수 있어요</span>
              <span className="text-[11px] text-slate-500">JPG, PNG, WEBP 지원</span>
            </button>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {draft.existingMedia.map((media, idx) => (
                <div
                  key={`existing-${media.id}`}
                  className="relative h-32 rounded-xl overflow-hidden bg-[#0b1320] border border-white/10 group"
                >
                  <img
                    src={media.url}
                    alt={`기존 첨부 사진 ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                  {idx === 0 && (
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#62d9f7] text-[#07131e] text-[10px] font-bold">
                      대표 사진
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveExistingMedia(media.id)}
                    aria-label="기존 사진 삭제"
                    className="absolute top-2 right-2 p-1 rounded-lg bg-[#0b1320]/85 text-slate-200 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              {draft.pendingFiles.map((item, idx) => {
                const isCover = draft.existingMedia.length === 0 && idx === draft.coverIndex;
                return (
                  <div
                    key={item.id}
                    className="relative h-32 rounded-xl overflow-hidden bg-[#0b1320] border border-white/10 group"
                  >
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="w-full h-full object-cover"
                    />
                    {isCover ? (
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#62d9f7] text-[#07131e] text-[10px] font-bold">
                        대표 사진
                      </span>
                    ) : (
                      draft.existingMedia.length === 0 && (
                        <button
                          type="button"
                          onClick={() => onChangeDraft({ coverIndex: idx })}
                          className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-[#0b1320]/85 text-[10px] text-slate-200 border border-white/15 hover:border-[#62d9f7] cursor-pointer"
                        >
                          대표 지정
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemovePendingFile(item.id)}
                      aria-label="첨부 사진 제거"
                      className="absolute top-2 right-2 p-1 rounded-lg bg-[#0b1320]/85 text-slate-200 hover:text-rose-400 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 6. 접이식 상세 옵션 (카테고리 · 종료일시 · 위치 · 숙소 · 태그/장비/선명도) */}
        <div className="rounded-xl border border-white/[0.08] bg-[#0b1320] overflow-hidden">
          <button
            type="button"
            onClick={() => setDetailsOpen((prev) => !prev)}
            className="w-full px-4 py-3 flex items-center justify-between text-left text-xs font-semibold text-slate-200 hover:bg-white/[0.03] transition cursor-pointer"
          >
            <span>
              상세 옵션 · 위치 / 카테고리 / 태그 (선택)
              {draft.hasLocation && draft.locationName ? ` — ${draft.locationName}` : ""}
            </span>
            {detailsOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {detailsOpen && (
            <div className="p-4 pt-3 border-t border-white/[0.08] space-y-4">
              {/* 카테고리 */}
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-2">글 카테고리</label>
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => onChangeDraft({ category: cat })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        draft.category === cat
                          ? "bg-[#62d9f7] text-[#07131e]"
                          : "bg-[#142033] text-slate-300 border border-white/[0.08] hover:text-white"
                      }`}
                    >
                      {OBSERVATION_CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
              </div>

              {/* 종료 일시 (선택) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-400">종료 일시 (선택)</label>
                  {(draft.observedEndDate || draft.observedEndTime) && (
                    <button
                      type="button"
                      onClick={() => onChangeDraft({ observedEndDate: "", observedEndTime: "" })}
                      className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                    >
                      종료 시각 지우기
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="date"
                    aria-label="종료 날짜"
                    value={draft.observedEndDate}
                    onChange={(e) => onChangeDraft({ observedEndDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[#0f1826] text-xs text-white border border-white/10"
                  />
                  <input
                    type="time"
                    aria-label="종료 시각"
                    value={draft.observedEndTime}
                    onChange={(e) => onChangeDraft({ observedEndTime: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[#0f1826] text-xs text-white border border-white/10"
                  />
                </div>
              </div>

              {/* 위치 선택 (선택) */}
              <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-300 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#67d7f7]" />
                    장소 · 좌표 연결 (선택)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleUseCurrentGps}
                      disabled={gpsLoading}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#152236] hover:bg-[#1c2e48] text-[11px] font-semibold text-[#7be2fb] border border-[#67d7f7]/25 cursor-pointer disabled:opacity-50"
                    >
                      <LocateFixed className="w-3 h-3" />
                      {gpsLoading ? "위치 확인 중..." : "현재 위치(GPS)"}
                    </button>
                    {draft.hasLocation && (
                      <button
                        type="button"
                        onClick={() =>
                          onChangeDraft({
                            hasLocation: false,
                            locationName: "",
                            lat: null,
                            lon: null,
                            regionShort: "",
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-[#142033] text-[11px] text-slate-400 hover:text-white border border-white/10 cursor-pointer"
                      >
                        위치 지우기
                      </button>
                    )}
                  </div>
                </div>

                {gpsError && <p className="text-[11px] text-rose-300">{gpsError}</p>}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    value={draft.hasLocation && draft.locationMode === "spot" ? draft.spotId : ""}
                    onChange={(e) => {
                      if (e.target.value) handleSelectSpot(e.target.value);
                    }}
                    className="px-3 py-2 rounded-lg bg-[#0f1826] text-xs text-white border border-white/10"
                  >
                    <option value="">추천 관측지에서 선택 (선택)</option>
                    {spots.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.regionShort})
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={draft.locationName}
                    onChange={(e) =>
                      onChangeDraft({
                        hasLocation: true,
                        locationName: e.target.value,
                      })
                    }
                    placeholder="장소명 직접 입력 (예: 평창 안반데기)"
                    className="px-3 py-2 rounded-lg bg-[#0f1826] text-xs text-white placeholder:text-slate-500 border border-white/10"
                  />
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeDraft({
                        hasLocation: true,
                        locationMode: "coordinate",
                        lat: draft.lat ?? 37.618,
                        lon: draft.lon ?? 128.372,
                      })
                    }
                    className="text-[11px] text-[#67d7f7] hover:underline cursor-pointer"
                  >
                    {draft.hasLocation ? "지도에서 좌표 미세 조정하기" : "+ 지도에서 좌표 직접 찍기"}
                  </button>

                  {draft.hasLocation && (
                    <NaverLocationPickerMap
                      clientId={clientId}
                      lat={draft.lat ?? 37.618}
                      lon={draft.lon ?? 128.372}
                      markerLabel={draft.locationName || "선택한 위치"}
                      onChangePosition={({ lat, lon }) =>
                        onChangeDraft({
                          hasLocation: true,
                          locationMode: "coordinate",
                          lat,
                          lon,
                        })
                      }
                      heightClass="h-52"
                    />
                  )}
                </div>

                {numericStays.length > 0 && (
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">연결 숙소 (선택)</label>
                    <select
                      value={draft.stayId ?? ""}
                      onChange={(e) => {
                        const val = e.target.value ? Number(e.target.value) : null;
                        const found = numericStays.find((s) => Number(s.id) === val);
                        onChangeDraft({
                          stayId: val,
                          stayTitle: found?.title,
                        });
                      }}
                      className="w-full px-3 py-2 rounded-lg bg-[#0f1826] text-xs text-white border border-white/10"
                    >
                      <option value="">연결된 숙소 없음</option>
                      {numericStays.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* 외부 블로그 URL (비로그인이거나 블로그 미등록 시에도 직접 입력 가능) */}
              {(!user || userBlogs.length === 0) && (
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    연결 블로그 · 참고 URL (선택)
                  </label>
                  <input
                    type="url"
                    value={draft.externalUrl}
                    onChange={(e) => onChangeDraft({ externalUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-lg bg-[#0f1826] text-xs text-white placeholder:text-slate-500 border border-white/10"
                  />
                </div>
              )}

              {/* 태그 · 장비 · 밤하늘 선명도 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/[0.06]">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">태그 (쉼표로 구분)</label>
                  <input
                    type="text"
                    value={draft.tagsText}
                    onChange={(e) => onChangeDraft({ tagsText: e.target.value })}
                    placeholder="은하수, 평창, 차박"
                    className="w-full px-3 py-2 rounded-lg bg-[#0f1826] text-xs text-white placeholder:text-slate-500 border border-white/10"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">촬영·관측 장비 (선택)</label>
                  <input
                    type="text"
                    value={draft.equipmentInfo}
                    onChange={(e) => onChangeDraft({ equipmentInfo: e.target.value })}
                    placeholder="예: 맨눈, 아이폰 16, 소니 A7M4"
                    className="w-full px-3 py-2 rounded-lg bg-[#0f1826] text-xs text-white placeholder:text-slate-500 border border-white/10"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">밤하늘 선명도 (선택)</label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((score) => (
                    <button
                      key={score}
                      type="button"
                      onClick={() =>
                        onChangeDraft({
                          skyClarityScore: draft.skyClarityScore === score ? null : score,
                        })
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs border transition cursor-pointer ${
                        draft.skyClarityScore === score
                          ? "bg-[#162b42] text-[#7be2fb] border-[#67d7f7]/45"
                          : "bg-[#0f1826] text-slate-400 border-white/10"
                      }`}
                    >
                      <Star
                        className={`w-3 h-3 ${
                          draft.skyClarityScore !== null && score <= draft.skyClarityScore
                            ? "fill-[#62d9f7] text-[#62d9f7]"
                            : "text-slate-600"
                        }`}
                      />
                      {score}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {(validationError || submitError) && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 leading-relaxed"
          >
            {validationError || submitError}
          </div>
        )}

        {/* 제출 액션 */}
        <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-2.5 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleAttemptSubmit("DRAFT")}
            className="py-3 rounded-xl bg-[#142033] hover:bg-[#1c2d47] text-slate-200 text-sm font-semibold border border-white/10 transition cursor-pointer disabled:opacity-50"
          >
            {submitting ? "저장 중..." : "임시저장"}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleAttemptSubmit("PUBLISHED")}
            className="py-3 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-sm font-bold transition cursor-pointer disabled:opacity-50"
          >
            {submitting
              ? "저장 중..."
              : draft.editingLogId
                ? "수정 저장하기"
                : user
                  ? "후기 발행하기"
                  : "로그인 후 발행하기"}
          </button>
        </div>
      </div>
    </div>
  );
};
