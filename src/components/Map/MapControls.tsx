import React, { useState } from "react";
import { SlidersHorizontal, ChevronDown, ChevronUp, RefreshCw, Play, Pause } from "lucide-react";
import { commitOpacityChange } from "../../sdk/noa";

interface MapControlsProps {
  showOverlay: boolean;
  onToggleOverlay: () => void;
  opacity: number;
  onChangeOpacity: (val: number) => void;
  mapType: string;
  onChangeMapType: (type: string) => void;
  overlayType: "viirs" | "nasa" | "both";
  onChangeOverlayType: (type: "viirs" | "nasa" | "both") => void;
  isLightPollutionAvailable?: boolean;
  showCloudOverlay: boolean;
  onToggleCloudOverlay: () => void;
  cloudOpacity: number;
  onChangeCloudOpacity: (val: number) => void;
  cloudObsTime?: string;
  cloudCoveragePct?: number;
  cloudFrameIndex?: number;
  cloudFrameCount?: number;
  isCloudPlaying?: boolean;
  onToggleCloudPlay?: () => void;
  onSelectCloudFrame?: (idx: number) => void;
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
  isLightPollutionAvailable = true,
  showCloudOverlay,
  onToggleCloudOverlay,
  cloudOpacity,
  onChangeCloudOpacity,
  cloudObsTime,
  cloudCoveragePct,
  cloudFrameIndex = 0,
  cloudFrameCount = 0,
  isCloudPlaying = true,
  onToggleCloudPlay,
  onSelectCloudFrame,
  onRefreshCloud,
  onToggleLegend,
  isLegendOpen,
}) => {
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const cycleMapType = () => {
    const order = ["NORMAL", "HYBRID", "osm"];
    const nextIdx = (order.indexOf(mapType) + 1) % order.length;
    onChangeMapType(order[nextIdx]);
  };

  const mapTypeLabel =
    mapType === "NORMAL" ? "네이버 일반" : mapType === "HYBRID" ? "네이버 위성" : "OSM";

  return (
    <>
      {/* 데스크톱 우측 플로팅 레이어 컨트롤 카드 */}
      <div className="hidden md:block bg-[#0f1826]/94 text-slate-100 p-4 rounded-2xl backdrop-blur-md border border-white/[0.09] shadow-2xl w-[264px]">
        {/* VIIRS 2025 야간 조명 */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="font-semibold text-[13px] text-white">VIIRS 2025 야간 조명</span>
            <button
              onClick={onToggleOverlay}
              className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                showOverlay
                  ? "bg-[#1a334d] text-[#67d7f7] border border-[#67d7f7]/35"
                  : "bg-[#162030] text-slate-400 border border-white/10"
              }`}
            >
              {showOverlay ? "켜짐" : "꺼짐"}
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>투명도 {Math.round(opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={opacity}
              disabled={!showOverlay}
              onChange={(e) => onChangeOpacity(parseFloat(e.target.value))}
              onPointerUp={() => commitOpacityChange("light_pollution")}
              onTouchEnd={() => commitOpacityChange("light_pollution")}
              onBlur={() => commitOpacityChange("light_pollution")}
              className="w-full mvp-slider disabled:opacity-35"
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5 mt-3">
            {[
              { id: "viirs", label: "천문 모델" },
              { id: "nasa", label: "NASA 위성" },
              { id: "both", label: "동시 비교" },
            ].map((source) => (
              <button
                key={source.id}
                onClick={() => onChangeOverlayType(source.id as "viirs" | "nasa" | "both")}
                disabled={!showOverlay}
                className={`py-1.5 text-[11px] rounded-lg font-medium transition cursor-pointer disabled:opacity-40 ${
                  overlayType === source.id
                    ? "bg-[#162b42] text-[#7be2fb] border border-[#67d7f7]/35"
                    : "bg-[#141f30] text-slate-400 border border-white/[0.06] hover:text-slate-200"
                }`}
              >
                {source.label}
              </button>
            ))}
          </div>
          {!isLightPollutionAvailable && (
            <p className="mt-2 text-[10px] text-amber-300/90 leading-snug">
              천문 광공해 데이터셋 미게시 · NASA 위성 타일로 자동 전환됨
            </p>
          )}
        </div>

        {/* 실시간 구름 · 천리안 2A */}
        <div className="mt-3.5 pt-3.5 border-t border-white/[0.08]">
          <div className="flex items-center justify-between mb-2">
            <span className="font-semibold text-[13px] text-white">실시간 구름 · 천리안 2A</span>
            <div className="flex items-center gap-1.5">
              {onRefreshCloud && (
                <button
                  onClick={onRefreshCloud}
                  title="최신 구름 영상 새로고침"
                  className="p-1 rounded-md bg-[#162030] hover:bg-[#1e2d44] text-slate-300 hover:text-white border border-white/10 transition cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                </button>
              )}
              <button
                onClick={onToggleCloudOverlay}
                className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                  showCloudOverlay
                    ? "bg-[#1a334d] text-[#67d7f7] border border-[#67d7f7]/35"
                    : "bg-[#162030] text-slate-400 border border-white/10"
                }`}
              >
                {showCloudOverlay ? "켜짐" : "꺼짐"}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>투명도 {Math.round(cloudOpacity * 100)}%</span>
              {cloudCoveragePct !== undefined && (
                <span className="text-[#7be2fb]">구름 {cloudCoveragePct.toFixed(0)}%</span>
              )}
            </div>
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.05"
              value={cloudOpacity}
              disabled={!showCloudOverlay}
              onChange={(e) => onChangeCloudOpacity(parseFloat(e.target.value))}
              onPointerUp={() => commitOpacityChange("cloud")}
              onTouchEnd={() => commitOpacityChange("cloud")}
              onBlur={() => commitOpacityChange("cloud")}
              className="w-full mvp-slider disabled:opacity-35"
            />
            {cloudObsTime && (
              <div className="pt-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] text-slate-300 font-mono truncate">
                    {cloudObsTime}
                  </span>
                  {cloudFrameCount > 1 && onToggleCloudPlay && (
                    <button
                      onClick={onToggleCloudPlay}
                      title={isCloudPlaying ? "재생 일시정지" : "3초 간격 재생"}
                      className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#162030] hover:bg-[#1e2d44] text-[10px] text-[#7be2fb] border border-white/10 transition cursor-pointer shrink-0"
                    >
                      {isCloudPlaying ? (
                        <Pause className="w-2.5 h-2.5" />
                      ) : (
                        <Play className="w-2.5 h-2.5" />
                      )}
                      <span>
                        {cloudFrameIndex + 1}/{cloudFrameCount}
                      </span>
                    </button>
                  )}
                </div>

                {cloudFrameCount > 1 && (
                  <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cloudFrameCount}, minmax(0, 1fr))` }}>
                    {Array.from({ length: cloudFrameCount }).map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => onSelectCloudFrame?.(idx)}
                        aria-label={`${idx + 1}번째 구름 프레임`}
                        className={`h-1.5 rounded-full transition cursor-pointer ${
                          idx === cloudFrameIndex
                            ? "bg-[#62d9f7]"
                            : idx < cloudFrameIndex
                              ? "bg-[#62d9f7]/40"
                              : "bg-white/15 hover:bg-white/30"
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 지도 타입 및 범례 */}
        <div className="mt-3.5 pt-3.5 border-t border-white/[0.08]">
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: "NORMAL", label: "네이버 일반" },
              { id: "HYBRID", label: "네이버 위성" },
              { id: "osm", label: "OSM" },
            ].map((type) => (
              <button
                key={type.id}
                onClick={() => {
                  if (type.id !== mapType) onChangeMapType(type.id);
                }}
                className={`py-1.5 text-[11px] rounded-lg font-medium transition cursor-pointer ${
                  mapType === type.id
                    ? "bg-[#162b42] text-[#7be2fb] border border-[#67d7f7]/35"
                    : "bg-[#141f30] text-slate-400 border border-white/[0.06] hover:text-slate-200"
                }`}
              >
                {type.label}
              </button>
            ))}
          </div>

          <button
            onClick={onToggleLegend}
            className={`mt-2.5 text-[11px] transition cursor-pointer ${
              isLegendOpen ? "text-[#67d7f7] font-semibold" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            범례 {isLegendOpen ? "닫기" : "보기"}
          </button>
        </div>
      </div>

      {/* 모바일 상단 컴팩트 지도 레이어 바 */}
      <div className="md:hidden absolute top-3 left-3 right-3 z-30">
        <div className="bg-[#0f1826]/94 backdrop-blur-md border border-white/[0.09] rounded-2xl px-3.5 py-2.5 shadow-xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-200">지도 레이어</span>
            <button
              onClick={() => setMobileExpanded((prev) => !prev)}
              className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              <SlidersHorizontal className="w-3 h-3" />
              {mobileExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              onClick={onToggleOverlay}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 transition cursor-pointer ${
                showOverlay
                  ? "bg-[#1a334d] text-[#67d7f7] border border-[#67d7f7]/35"
                  : "bg-[#152030] text-slate-400 border border-white/10"
              }`}
            >
              광공해 {showOverlay ? "켬" : "끔"}
            </button>
            <button
              onClick={onToggleCloudOverlay}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 transition cursor-pointer ${
                showCloudOverlay
                  ? "bg-[#1a334d] text-[#67d7f7] border border-[#67d7f7]/35"
                  : "bg-[#152030] text-slate-400 border border-white/10"
              }`}
            >
              구름 {showCloudOverlay ? "켬" : "끔"}
            </button>
            <button
              onClick={cycleMapType}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 bg-[#152030] text-slate-200 border border-white/10 cursor-pointer"
            >
              {mapTypeLabel}
            </button>
            <button
              onClick={onToggleLegend}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 transition cursor-pointer border ${
                isLegendOpen
                  ? "bg-[#1a334d] text-[#67d7f7] border-[#67d7f7]/35"
                  : "bg-[#152030] text-slate-300 border-white/10"
              }`}
            >
              범례
            </button>
          </div>

          <div className="mt-1.5 text-[10px] text-slate-400">
            투명도 · 광공해 {Math.round(opacity * 100)}% / 구름 {Math.round(cloudOpacity * 100)}%
          </div>

          {mobileExpanded && (
            <div className="mt-3 pt-3 border-t border-white/[0.08] space-y-2.5">
              <div>
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>광공해 투명도</span>
                  <span>{Math.round(opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={opacity}
                  disabled={!showOverlay}
                  onChange={(e) => onChangeOpacity(parseFloat(e.target.value))}
                  onPointerUp={() => commitOpacityChange("light_pollution")}
                  onTouchEnd={() => commitOpacityChange("light_pollution")}
                  onBlur={() => commitOpacityChange("light_pollution")}
                  className="w-full mvp-slider"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>구름 투명도</span>
                  <span>{Math.round(cloudOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.05"
                  value={cloudOpacity}
                  disabled={!showCloudOverlay}
                  onChange={(e) => onChangeCloudOpacity(parseFloat(e.target.value))}
                  onPointerUp={() => commitOpacityChange("cloud")}
                  onTouchEnd={() => commitOpacityChange("cloud")}
                  onBlur={() => commitOpacityChange("cloud")}
                  className="w-full mvp-slider"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
};
