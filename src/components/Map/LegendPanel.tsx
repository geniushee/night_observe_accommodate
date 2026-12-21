import React from "react";
import { Info, X } from "lucide-react";
import { LIGHT_POLLUTION_LEGEND_LEVELS } from "../../utils/lightPollution";

interface LegendPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LegendPanel: React.FC<LegendPanelProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="absolute bottom-36 left-3 right-3 md:bottom-10 md:left-20 md:right-auto z-30 max-w-sm bg-[#0f1826]/95 text-slate-100 p-4 rounded-2xl backdrop-blur-md border border-white/10 shadow-2xl">
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-cyan-400" />
          <h3 className="font-semibold text-sm">2025 광공해 등급 안내</h3>
        </div>
        <button
          onClick={onClose}
          className="text-gray-400 hover:text-white p-1 rounded-lg transition"
          aria-label="닫기"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="text-xs text-gray-400 mb-3">
        Bortle 등급 · 광공해 지수 0~15 (David J. Lorenz VIIRS 2025)
      </p>

      <div className="space-y-2 text-xs">
        {LIGHT_POLLUTION_LEGEND_LEVELS.map((item) => (
          <div key={item.bortleRange} className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <span
                className="w-4 h-3 rounded-sm flex-shrink-0"
                style={{ backgroundColor: item.color, border: `1px solid ${item.border}` }}
              />
              <span className="text-gray-200 truncate">{item.label}</span>
            </div>
            <span className="text-gray-400 font-mono text-[11px] flex-shrink-0">
              {item.lpRange}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-3 pt-2 border-t border-white/10 text-[11px] text-cyan-300/80">
        ✨ 짙은 청색~검정색 구역(Bortle 1~3)이 은하수 및 딥스카이 관측 명당입니다.
      </div>
    </div>
  );
};
