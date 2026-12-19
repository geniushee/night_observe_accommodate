import React from "react";

interface LoginPageProps {
  onLogin: (provider: "google" | "naver") => void;
  onContinueWithoutLogin: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLogin,
  onContinueWithoutLogin,
}) => {
  return (
    <div className="min-h-[calc(100vh-56px)] flex items-center justify-center px-4 py-10 pb-24 md:pb-10">
      <div className="w-full max-w-md p-6 md:p-8 rounded-2xl bg-[#0f1826] border border-white/[0.08] shadow-2xl">
        <p className="text-xs font-semibold text-[#67d7f7]">Starlight Stay</p>
        <h1 className="text-2xl font-bold text-white tracking-tight mt-1.5">로그인</h1>
        <p className="text-xs md:text-sm text-slate-400 mt-1.5">
          관측 후기를 작성하려면 로그인해 주세요.
        </p>

        <div className="mt-6 space-y-2.5">
          <button
            onClick={() => onLogin("google")}
            className="w-full py-3 rounded-xl bg-[#152236] hover:bg-[#1c2e48] text-slate-100 text-sm font-semibold border border-white/10 transition cursor-pointer"
          >
            Google로 계속하기
          </button>

          <button
            onClick={() => onLogin("naver")}
            className="w-full py-3 rounded-xl bg-[#59c97b] hover:bg-[#6bd88c] text-[#07180d] text-sm font-bold transition cursor-pointer"
          >
            네이버로 계속하기
          </button>
        </div>

        <div className="my-5 border-t border-white/[0.08]" />

        <button
          onClick={onContinueWithoutLogin}
          className="w-full py-3 rounded-xl bg-[#111b2a] hover:bg-[#162338] text-slate-300 text-sm font-medium border border-white/[0.08] transition cursor-pointer"
        >
          로그인 없이 지도 탐색
        </button>

        <p className="text-[11px] text-slate-500 mt-4">
          로그인 후 선택한 관측지로 돌아와요.
        </p>
      </div>
    </div>
  );
};
