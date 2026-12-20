import React from "react";
import type { AppRoute, AuthUser } from "../../types/mvp";

interface TopNavProps {
  route: AppRoute;
  user: AuthUser | null;
  onNavigate: (route: AppRoute) => void;
  onLogout: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({ route, user, onNavigate, onLogout }) => {
  const isMapSection =
    route === "map" || route === "area-list" || route === "stay-detail" || route === "spot-detail";
  const isReviewSection =
    route === "review-location" || route === "review-write" || route === "review-complete";
  const isGuideSection = route === "guide";
  const isRecordsSection = route === "my-records";
  const isProfileSection = route === "profile";
  const isAnalyticsSection = route === "analytics";

  // 모바일에서는 자체 헤더가 있는 화면에서 공통 상단바 숨김
  const hideOnMobile =
    route === "area-list" ||
    route === "review-write" ||
    route === "review-location" ||
    route === "my-records";

  return (
    <header
      className={`${
        hideOnMobile ? "hidden md:flex" : "flex"
      } sticky top-0 z-40 h-14 w-full bg-[#0b1320]/95 backdrop-blur-md border-b border-white/[0.08] px-4 md:px-6 items-center justify-between shrink-0`}
    >
      {/* 좌측 브랜드 워드마크 */}
      <button
        onClick={() => onNavigate("map")}
        className="text-[#67d7f7] font-bold text-[15px] md:text-base tracking-tight hover:text-[#8be4fb] transition cursor-pointer"
      >
        Starlight Stay
      </button>

      {/* 데스크톱 네비게이션 */}
      <nav className="hidden md:flex items-center gap-5 text-[13px]">
        <button
          onClick={() => onNavigate("map")}
          className={`transition cursor-pointer ${
            isMapSection ? "text-white font-semibold" : "text-slate-400 hover:text-slate-200"
          }`}
        >
          지도 탐색
        </button>
        <button
          onClick={() => onNavigate("guide")}
          className={`transition cursor-pointer ${
            isGuideSection ? "text-white font-semibold" : "text-slate-400 hover:text-slate-200"
          }`}
        >
          관측 가이드
        </button>
        <button
          onClick={() => onNavigate("review-write")}
          className={`transition cursor-pointer ${
            isReviewSection ? "text-white font-semibold" : "text-slate-400 hover:text-slate-200"
          }`}
        >
          후기 쓰기
        </button>
        <button
          onClick={() => onNavigate("my-records")}
          className={`transition cursor-pointer ${
            isRecordsSection ? "text-white font-semibold" : "text-slate-400 hover:text-slate-200"
          }`}
        >
          내 기록
        </button>

        {user?.role === "ADMIN" && (
          <button
            onClick={() => onNavigate("analytics")}
            className={`transition cursor-pointer ${
              isAnalyticsSection
                ? "text-[#67d7f7] font-semibold"
                : "text-slate-300 hover:text-[#8be4fb]"
            }`}
          >
            로그 현황
          </button>
        )}

        {user ? (
          <div className="flex items-center gap-2 pl-2 border-l border-white/10">
            <button
              onClick={() => onNavigate("profile")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer border ${
                isProfileSection
                  ? "bg-[#14253b] text-[#67d7f7] border-[#67d7f7]/35"
                  : "bg-[#152236] text-[#8adff9] border-white/10 hover:border-[#67d7f7]/40 hover:text-white"
              }`}
            >
              {user.nickname || "프로필"}
            </button>
            <button
              onClick={onLogout}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-white bg-[#111b2a] hover:bg-[#19273c] border border-white/[0.08] transition cursor-pointer"
            >
              로그아웃
            </button>
          </div>
        ) : (
          <button
            onClick={() => onNavigate("login")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer border ${
              route === "login"
                ? "bg-[#14253b] text-[#67d7f7] border-[#67d7f7]/35"
                : "bg-[#152236] text-[#8adff9] border-white/10 hover:border-[#67d7f7]/40 hover:text-white"
            }`}
          >
            로그인
          </button>
        )}
      </nav>

      {/* 모바일 우측 로그인 / 프로필 버튼 */}
      <div className="flex md:hidden items-center gap-2">
        <button
          onClick={() => onNavigate(user ? "profile" : "login")}
          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#142033] text-slate-200 border border-white/10 hover:border-[#67d7f7]/40 transition cursor-pointer max-w-[140px] truncate"
        >
          {user ? user.nickname || "내 프로필" : "로그인"}
        </button>
      </div>
    </header>
  );
};
