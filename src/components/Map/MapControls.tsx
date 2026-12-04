import React from "react";
import { Eye, EyeOff, Layers, Sliders, Info, Sparkles, Cloud, RefreshCw } from "lucide-react";

interface MapControlsProps {
  showOverlay: boolean;
  onToggleOverlay: () => void;
  opacity: number;
  onChangeOpacity: (val: number) => void;
  mapType: string;
  onChangeMapType: (type: string) => void;
  overlayType: "viirs" | "nasa" | "both";
  onChangeOverlayType: (type: "viirs" | "nasa" | "both") => void;
  showCloudOverlay: boolean;
  onToggleCloudOverlay: () => void;
  cloudOpacity: number;
  onChangeCloudOpacity: (val: number) => void;
  cloudObsTime?: string;
  isMockCloud?: boolean;
  onRefreshCloud?: () => void;
  onToggleLegend: () => void;
  isLegendOpen: boolean;
}

export const MapControls: React.FC<MapControlsProps> = ({
  showOverlay,
  onToggleOverlay,
  opacity,
  onChangeOpacity,
  mapType,
  onChangeMapType,
  overlayType,
  onChangeOverlayType,
  showCloudOverlay,
  onToggleCloudOverlay,
  cloudOpacity,
  onChangeCloudOpacity,
  cloudObsTime,
  isMockCloud,
  onRefreshCloud,
  onToggleLegend,
  isLegendOpen,
}) => {
  return (
    <div className="absolute top-6 right-6 z-30 flex flex-col gap-3">
      {/* 주 컨트롤 패널 */}
      <div className="bg-slate-900/90 text-white p-4 rounded-2xl backdrop-blur-md border border-white/10 shadow-2xl w-72">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
            <span className="font-bold text-sm tracking-wide">VIIRS 2025 야간 조명</span>
          </div>
          <button
            onClick={onToggleOverlay}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
              showOverlay
                ? "bg-cyan-500 hover:bg-cyan-400 text-slate-950"
                : "bg-slate-800 hover:bg-slate-700 text-gray-400"
            }`}
          >
            {showOverlay ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            {showOverlay ? "오버레이 켬" : "오버레이 끔"}
          </button>
        </div>

        {/* 투명도 조절 슬라이더 */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-gray-400">
            <span className="flex items-center gap-1">
              <Sliders className="w-3 h-3 text-cyan-400" /> 투명도
            </span>
            <span className="font-mono text-cyan-300 font-bold">{Math.round(opacity * 100)}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={opacity}
            disabled={!showOverlay}
            onChange={(e) => onChangeOpacity(parseFloat(e.target.value))}
            className="w-full accent-cyan-400 cursor-pointer disabled:opacity-40"
          />
        </div>

        {/* 오버레이 데이터 소스 선택: 천문 광공해 모델 vs NASA 위성 실측 */}
        <div className="mt-3 pt-3 border-t border-white/10">
          <div className="flex items-center justify-between text-xs text-gray-400 mb-2">
            <span className="flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-cyan-400" /> 오버레이 소스
            </span>
            <span className="text-[10px] text-cyan-400 font-mono">2025 최신</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: "viirs", label: "천문 모델" },
              { id: "nasa", label: "NASA 위성" },
              { id: "both", label: "동시 비교" },
            ].map((source) => (
              <button
                key={source.id}
                onClick={() => onChangeOverlayType(source.id as "viirs" | "nasa" | "both")}
                disabled={!showOverlay}
                className={`py-1.5 text-xs rounded-lg font-medium transition cursor-pointer disabled:opacity-40 ${
                  overlayType === source.id
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40"
                    : "bg-slate-800/80 text-gray-400 hover:text-white hover:bg-slate-800"
                }`}
              >
                {source.label}
              </button>
            ))}
          </div>
        </div>

        {/* 기상청 천리안 2A호 실시간 구름 위성 오버레이 */}
        <div className="mt-3 pt-3 border-t border-white/10">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5 text-sky-400" />
              <span className="text-xs font-bold text-gray-200">실시간 구름 (천리안 2A)</span>
              {isMockCloud && (
                <span className="text-[9px] px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-semibold">
                  테스트 자료
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {onRefreshCloud && (
                <button
                  onClick={onRefreshCloud}
                  title="최신 위성 영상 새로고침"
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-gray-300 hover:text-white transition cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                </button>
              )}
              <button
                onClick={onToggleCloudOverlay}
                className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                  showCloudOverlay
                    ? "bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold"
                    : "bg-slate-800 hover:bg-slate-700 text-gray-400"
                }`}
              >
                {showCloudOverlay ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                {showCloudOverlay ? "구름 켬" : "구름 끔"}
              </button>
            </div>
          </div>

          {showCloudOverlay && (
            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between text-[11px] text-gray-400">
                <span>구름 투명도</span>
                <span className="font-mono text-sky-300 font-bold">{Math.round(cloudOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min="0.1"
                max="1"
                step="0.05"
                value={cloudOpacity}
                onChange={(e) => onChangeCloudOpacity(parseFloat(e.target.value))}
                className="w-full accent-sky-400 cursor-pointer"
              />
              {cloudObsTime && (
                <div className="flex items-center justify-between text-[10px] text-gray-400 pt-0.5">
                  <span>위성 관측</span>
                  <span className="text-sky-300 font-mono text-[10px]">{cloudObsTime}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 지도 타입 전환: osm (동아시아를 넘어 전 세계 무제한 탐색), NORMAL (네이버 국내), HYBRID (위성) */}
        <div className="mt-3 pt-3 border-t border-white/10">
          <div className="flex items-center gap-1 text-xs text-gray-400 mb-2">
            <Layers className="w-3 h-3 text-cyan-400" /> 지도 형태
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: "osm", label: "전세계(OSM)" },
              { id: "NORMAL", label: "네이버일반" },
              { id: "HYBRID", label: "네이버위성" },
            ].map((type) => (
              <button
                key={type.id}
                onClick={() => onChangeMapType(type.id)}
                className={`py-1.5 text-xs rounded-lg font-medium transition cursor-pointer ${
                  mapType === type.id
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40"
                    : "bg-slate-800/80 text-gray-400 hover:text-white hover:bg-slate-800"
                }`}
              >
                {type.label}
              </button>
            ))}
          </div>
        </div>

        {/* 하단 유틸리티 버튼 */}
        <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between text-xs">
          <button
            onClick={onToggleLegend}
            className={`flex items-center gap-1 transition cursor-pointer ${
              isLegendOpen ? "text-cyan-300 font-semibold" : "text-gray-400 hover:text-white"
            }`}
          >
            <Info className="w-3.5 h-3.5" /> 범례 {isLegendOpen ? "닫기" : "보기"}
          </button>
        </div>
      </div>
    </div>
  );
};
