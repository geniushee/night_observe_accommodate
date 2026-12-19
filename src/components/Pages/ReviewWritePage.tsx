import React, { useRef, useState } from "react";
import type { ReviewDraft, ReviewMode } from "../../types/mvp";

interface ReviewWritePageProps {
  draft: ReviewDraft;
  onChangeDraft: (patch: Partial<ReviewDraft>) => void;
  onChangeLocation: () => void;
  onSubmit: () => void;
}

export const ReviewWritePage: React.FC<ReviewWritePageProps> = ({
  draft,
  onChangeDraft,
  onChangeLocation,
  onSubmit,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showConditionModal, setShowConditionModal] = useState(false);

  const handleModeChange = (mode: ReviewMode) => {
    onChangeDraft({ mode });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    onChangeDraft({ imageUrl: url });
  };

  const handleAddParagraph = () => {
    onChangeDraft({
      extraBlocks: [...draft.extraBlocks, { type: "text", value: "" }],
    });
  };

  const handleUpdateExtraBlock = (idx: number, value: string) => {
    const next = [...draft.extraBlocks];
    next[idx] = { ...next[idx], value };
    onChangeDraft({ extraBlocks: next });
  };

  const insertFormatSnippet = (snippet: string) => {
    onChangeDraft({
      bodyText: draft.bodyText ? `${draft.bodyText}\n${snippet}` : snippet,
    });
  };

  // 1) 간편 후기 모드 ("밤하늘 한 줄 기록")
  if (draft.mode === "quick") {
    return (
      <div className="w-full max-w-2xl mx-auto px-4 md:px-6 pt-6 md:pt-8 pb-24 md:pb-14">
        <p className="text-xs font-semibold text-[#67d7f7]">관측 후기 쓰기</p>
        <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight mt-1">
          밤하늘 한 줄 기록
        </h1>
        <p className="text-xs md:text-sm text-slate-400 mt-1.5">
          장소와 사진, 한 줄이면 충분해요.
        </p>

        <div className="mt-6 p-5 md:p-6 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-5">
          {/* 모드 탭 */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleModeChange("quick")}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#162b42] text-[#7be2fb] border border-[#67d7f7]/35 cursor-pointer"
            >
              간편 후기
            </button>
            <button
              type="button"
              onClick={() => handleModeChange("detailed")}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#142033] text-slate-400 border border-white/[0.08] hover:text-slate-200 cursor-pointer"
            >
              상세 후기
            </button>
          </div>

          {/* 관측 장소 */}
          <div className="flex items-center justify-between gap-3 py-3 border-y border-white/[0.08]">
            <div>
              <p className="text-[11px] text-slate-400">관측 장소</p>
              <p className="text-sm font-bold text-white mt-0.5">{draft.spotName}</p>
            </div>
            <button
              type="button"
              onClick={onChangeLocation}
              className="px-3 py-1.5 rounded-lg bg-[#152236] hover:bg-[#1c2e48] text-xs font-medium text-slate-200 border border-white/10 transition cursor-pointer shrink-0"
            >
              장소 변경
            </button>
          </div>

          {/* 사진 업로드 */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">사진</label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            {draft.imageUrl ? (
              <div className="relative rounded-xl overflow-hidden border border-white/10 group">
                <img
                  src={draft.imageUrl}
                  alt="업로드한 관측 사진"
                  className="w-full h-48 object-cover"
                />
                <div className="absolute bottom-2.5 right-2.5 flex gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-[#0b1320]/85 text-xs font-medium text-white border border-white/15 cursor-pointer"
                  >
                    사진 변경
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-36 rounded-xl bg-[#0b1320] hover:bg-[#0e1828] border border-dashed border-white/15 flex flex-col items-start justify-center px-5 text-left transition cursor-pointer"
              >
                <span className="text-xs font-semibold text-white">+ 사진 추가</span>
                <span className="text-[11px] text-slate-400 mt-1">
                  찍은 사진을 한 장 올려보세요.
                </span>
              </button>
            )}
          </div>

          {/* 한 줄 후기 */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">한 줄 후기</label>
            <input
              type="text"
              value={draft.oneLine}
              onChange={(e) => onChangeDraft({ oneLine: e.target.value })}
              placeholder="오늘 본 밤하늘을 한 줄로 남겨보세요."
              className="w-full px-3.5 py-3 rounded-xl bg-[#0b1320] text-sm text-white placeholder:text-slate-500 border border-white/10 focus:outline-none focus:border-[#62d9f7]"
            />
          </div>

          <button
            type="button"
            onClick={onSubmit}
            className="w-full py-3 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-sm font-bold transition cursor-pointer"
          >
            간편 후기 올리기
          </button>
        </div>
      </div>
    );
  }

  // 2) 상세 후기 모드 ("상세 관측 후기")
  return (
    <div className="w-full max-w-5xl mx-auto px-4 md:px-6 pt-6 md:pt-8 pb-24 md:pb-14">
      <p className="text-xs font-semibold text-[#67d7f7]">관측 후기 쓰기</p>
      <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight mt-1">
        상세 관측 후기
      </h1>
      <p className="text-xs md:text-sm text-slate-400 mt-1.5">
        관측 경험을 글과 사진으로 남겨보세요.
      </p>

      <div className="mt-6 grid grid-cols-1 md:grid-cols-[1fr_300px] gap-6 items-start">
        {/* 좌측 에디터 */}
        <div className="p-5 md:p-6 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-4">
          {/* 모드 탭 */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleModeChange("quick")}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#142033] text-slate-400 border border-white/[0.08] hover:text-slate-200 cursor-pointer"
            >
              간편 후기
            </button>
            <button
              type="button"
              onClick={() => handleModeChange("detailed")}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#162b42] text-[#7be2fb] border border-[#67d7f7]/35 cursor-pointer"
            >
              상세 후기
            </button>
          </div>

          {/* 후기 제목 */}
          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1.5">후기 제목</label>
            <input
              type="text"
              value={draft.title}
              onChange={(e) => onChangeDraft({ title: e.target.value })}
              placeholder="구름이 걷힌 뒤 만난 밤하늘"
              className="w-full bg-transparent text-lg md:text-xl font-bold text-white placeholder:text-slate-500 border-b border-white/[0.08] pb-2 focus:outline-none focus:border-[#62d9f7]"
            />
          </div>

          {/* 툴바 */}
          <div className="flex flex-wrap items-center gap-1.5 py-2 px-2.5 rounded-xl bg-[#0b1320] border border-white/[0.06] text-xs text-slate-300">
            {[
              { label: "본문", snippet: "" },
              { label: "제목", snippet: "## 관측 메모" },
              { label: "굵게", snippet: "**강조할 내용**" },
              { label: "목록", snippet: "- 관측 대상: " },
              { label: "링크", snippet: "[참고 링크](https://)" },
            ].map((tool) => (
              <button
                key={tool.label}
                type="button"
                onClick={() => tool.snippet && insertFormatSnippet(tool.snippet)}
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
              + 사진
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          {/* 본문 에디터 */}
          <textarea
            rows={4}
            value={draft.bodyText}
            onChange={(e) => onChangeDraft({ bodyText: e.target.value })}
            placeholder="밤 10시쯤, 구름이 걷히고 별이 보이기 시작했어요."
            className="w-full p-3.5 rounded-xl bg-[#0b1320] text-sm text-slate-200 placeholder:text-slate-500 border border-white/[0.08] focus:outline-none focus:border-[#62d9f7] resize-none leading-relaxed"
          />

          {/* 첨부 사진 미리보기 */}
          {draft.imageUrl ? (
            <div className="rounded-xl overflow-hidden border border-white/10">
              <img
                src={draft.imageUrl}
                alt="관측 사진 미리보기"
                className="w-full h-44 md:h-52 object-cover"
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full h-44 md:h-52 rounded-xl bg-[#0b1320] hover:bg-[#0e1828] border border-white/10 flex flex-col items-center justify-center gap-1 text-xs text-slate-500 transition cursor-pointer"
            >
              <span>이미지 없음</span>
              <span className="text-[11px] text-[#67d7f7]">클릭하여 사진 추가</span>
            </button>
          )}

          {/* 추가 문단 블록 */}
          {draft.extraBlocks.map((block, idx) => (
            <textarea
              key={idx}
              rows={2}
              value={block.value}
              onChange={(e) => handleUpdateExtraBlock(idx, e.target.value)}
              placeholder="추가 관측 메모를 적어보세요..."
              className="w-full p-3 rounded-xl bg-[#0b1320] text-sm text-slate-200 placeholder:text-slate-500 border border-white/[0.08] focus:outline-none focus:border-[#62d9f7] resize-none"
            />
          ))}

          <button
            type="button"
            onClick={handleAddParagraph}
            className="text-xs text-slate-400 hover:text-[#67d7f7] transition cursor-pointer"
          >
            + 아래에 문단 또는 사진 추가
          </button>

          {/* 모바일 전용 등록 버튼 + 하단 위치/조건 요약 */}
          <div className="md:hidden pt-3 space-y-3 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onSubmit}
              className="w-full py-3 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-sm font-bold transition cursor-pointer"
            >
              상세 후기 등록
            </button>
            <div className="text-[11px] text-slate-400 text-center">
              {draft.spotName} · {draft.date} {draft.time}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onChangeLocation}
                className="py-2 rounded-xl bg-[#142033] text-xs font-medium text-slate-200 border border-white/10 cursor-pointer"
              >
                장소·일시 변경
              </button>
              <button
                type="button"
                onClick={() => setShowConditionModal((prev) => !prev)}
                className="py-2 rounded-xl bg-[#142033] text-xs font-medium text-slate-200 border border-white/10 cursor-pointer"
              >
                첨부 조건 보기
              </button>
            </div>
            {showConditionModal && (
              <div className="p-3 rounded-xl bg-[#0b1320] border border-white/10 text-xs text-slate-300 space-y-1">
                <p className="font-semibold text-[#67d7f7]">자동 첨부 관측 조건 (예시)</p>
                <p>광공해: Bortle 3 (청색 구역)</p>
                <p>구름량: 천리안 2A 기준 미확인 (API 연동 예정)</p>
              </div>
            )}
          </div>
        </div>

        {/* 데스크톱 우측 사이드바: 장소와 관측 조건 */}
        <aside className="hidden md:block p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-4 sticky top-20">
          <div>
            <h2 className="text-sm font-bold text-white">장소와 관측 조건</h2>
            <p className="text-sm font-semibold text-slate-100 mt-3">{draft.spotName}</p>
            <p className="text-xs text-slate-400 mt-1">
              {draft.date} {draft.time} KST
            </p>
            <button
              type="button"
              onClick={onChangeLocation}
              className="mt-3 w-full py-2 rounded-xl bg-[#142033] hover:bg-[#1c2d47] text-xs font-semibold text-slate-200 border border-white/10 transition cursor-pointer"
            >
              장소·일시 변경
            </button>
          </div>

          <div className="pt-4 border-t border-white/[0.08]">
            <p className="text-xs font-semibold text-slate-200">날씨 · 구름 · 광공해 자동 첨부</p>
            <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
              자료가 없는 항목은 미확인으로 표시
            </p>
          </div>

          <button
            type="button"
            onClick={onSubmit}
            className="w-full py-3 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-sm font-bold transition cursor-pointer"
          >
            상세 후기 등록
          </button>
        </aside>
      </div>
    </div>
  );
};
