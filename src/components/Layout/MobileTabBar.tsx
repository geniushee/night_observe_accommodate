import React from "react";
import type { AppRoute } from "../../types/mvp";

interface MobileTabBarProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

export const MobileTabBar: React.FC<MobileTabBarProps> = ({ route, onNavigate }) => {
  const tabs: Array<{ id: AppRoute; label: string; activeRoutes: AppRoute[] }> = [
    { id: "map", label: "지도", activeRoutes: ["map", "area-list", "stay-detail", "spot-detail"] },
    { id: "guide", label: "관측 가이드", activeRoutes: ["guide"] },
    {
      id: "review-write",
      label: "후기 쓰기",
      activeRoutes: ["review-location", "review-write", "review-complete"],
    },
    { id: "my-records", label: "내 기록", activeRoutes: ["my-records", "profile", "login"] },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-[#0b1320]/95 backdrop-blur-md border-t border-white/[0.08] grid grid-cols-4 px-2">
      {tabs.map((tab) => {
        const isActive = tab.activeRoutes.includes(route);
        return (
          <button
            key={tab.id}
            onClick={() => onNavigate(tab.id)}
            className={`flex flex-col items-center justify-center text-xs transition cursor-pointer ${
              isActive ? "text-[#62d9f7] font-semibold" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span>{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
