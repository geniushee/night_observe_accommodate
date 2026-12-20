import React from "react";

interface LoginPageProps {
  authError?: string | null;
  hasPendingDraft?: boolean;
  onGoogleLogin: () => void;
  onContinueWithoutLogin: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  authError,
  hasPendingDraft,
  onGoogleLogin,
  onContinueWithoutLogin,
}) => {
  return (
    <div className="min-h-[calc(100vh-56px)] flex items-center justify-center px-4 py-10 pb-24 md:pb-10">
      <div className="w-full max-w-md p-6 md:p-8 rounded-2xl bg-[#0f1826] border border-white/[0.08] shadow-2xl">
        <p className="text-xs font-semibold text-[#67d7f7]">Starlight Stay</p>
        <h1 className="text-2xl font-bold text-white tracking-tight mt-1.5">Google 로그인</h1>
        <p className="text-xs md:text-sm text-slate-400 mt-1.5 leading-relaxed">
          관측·숙소·여행 후기를 남기고 내 기록을 관리하려면 Google 계정으로 로그인해 주세요.
        </p>

        {hasPendingDraft && (
          <div className="mt-4 p-3 rounded-xl bg-[#13253b] border border-[#62d9f7]/35 text-xs text-[#8de5fc] leading-relaxed">
            작성 중인 글은 임시 저장되어 있어 로그인 후 바로 이어서 발행할 수 있습니다.
          </div>
        )}

        {authError && (
          <div
            role="alert"
            className="mt-4 p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 leading-relaxed"
          >
            로그인 중 문제가 발생했습니다: {authError}
          </div>
        )}

        <div className="mt-5 p-3.5 rounded-xl bg-[#111b2a] border border-white/[0.07] text-[11px] text-slate-300 leading-relaxed">
          <p className="font-semibold text-[#7be2fb]">최소 정보 원칙 안내</p>
          <p className="mt-1 text-slate-400">
            구글 로그인 시 개인정보를 수집하지 않으며, 상세 프로필은 원할 때만 직접 입력할 수 있습니다.
          </p>
        </div>

        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            onClick={onGoogleLogin}
            className="w-full py-3 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-sm font-bold transition cursor-pointer"
          >
            Google로 계속하기
          </button>

          <button
            type="button"
            disabled
            aria-disabled="true"
            className="w-full py-3 rounded-xl bg-[#142033] text-slate-500 text-sm font-semibold border border-white/[0.06] cursor-not-allowed"
          >
            네이버 로그인 (준비 중)
          </button>
        </div>

        <div className="my-5 border-t border-white/[0.08]" />

        <button
          type="button"
          onClick={onContinueWithoutLogin}
          className="w-full py-3 rounded-xl bg-[#111b2a] hover:bg-[#162338] text-slate-300 text-sm font-medium border border-white/[0.08] transition cursor-pointer"
        >
          로그인 없이 지도 탐색
        </button>
      </div>
    </div>
  );
};
