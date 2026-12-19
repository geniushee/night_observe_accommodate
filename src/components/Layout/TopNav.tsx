import React from "react";
import type { AppRoute, MockUser } from "../../types/mvp";

interface TopNavProps {
  route: AppRoute;
  user: MockUser | null;
  onNavigate: (route: AppRoute) => void;
  onLogout?: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({ route, user, onNavigate }) => {
  const isMapSection = route === "map" || route === "area-list" || route === "stay-detail" || route === "spot-detail";
  const isReviewSection =
    route === "review-location" || route === "review-write" || route === "review-complete";
  const isGuideSection = route === "guide";
  const isRecordsSection = route === "my-records";

  // 우측 컨텍스트 필 버튼 텍스트 (MVP 시안 기준)
  const getRightBadge = (): { label: string; target: AppRoute; isActive: boolean } => {
    if (!user && (route === "map" || route === "login")) {
      return { label: "로그인", target: "login", isActive: route === "login" };
    }
    if (route === "stay-detail" || route === "spot-detail" || route === "area-list") {
      return { label: "지도 탐색", target: "map", isActive: true };
    }
    if (isReviewSection) {
      return { label: "후기 작성", target: "review-write", isActive: true };
    }
    if (isGuideSection) {
      return { label: "가이드", target: "guide", isActive: true };
    }
    if (isRecordsSection) {
      return { label: "내 계정", target: "my-records", isActive: true };
    }
    return { label: user ? user.name : "로그인", target: user ? "my-records" : "login", isActive: false };
  };

  const rightBadge = getRightBadge();

  // 모바일에서는 자체 헤더가 있는 화면(목록/후기작성/장소선택/내기록)에서 공통 상단바 숨김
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
      <nav className="hidden md:flex items-center gap-6 text-[13px]">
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
          {user ? "내 계정" : "내 기록"}
        </button>

        <button
          onClick={() => onNavigate(rightBadge.target)}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer border ${
            rightBadge.isActive
              ? "bg-[#14253b] text-[#67d7f7] border-[#67d7f7]/35"
              : "bg-[#152236] text-[#8adff9] border-white/10 hover:border-[#67d7f7]/40 hover:text-white"
          }`}
        >
          {rightBadge.label}
        </button>
      </nav>

      {/* 모바일 우측 로그인 / 계정 버튼 */}
      <div className="flex md:hidden items-center gap-2">
        <button
          onClick={() => onNavigate(user ? "my-records" : "login")}
          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#142033] text-slate-200 border border-white/10 hover:border-[#67d7f7]/40 transition cursor-pointer"
        >
          {user ? user.name : "로그인"}
        </button>
      </div>
    </header>
  );
};
