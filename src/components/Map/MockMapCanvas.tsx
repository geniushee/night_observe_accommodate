import React, { useEffect, useState } from "react";
import type { MockStayWithMeta } from "../../data/mockData";
import type { ObservationSpot } from "../../types/mvp";
import { notifyMapUserIdle, setMapInitialSnapshot } from "../../sdk/noa";

interface MockMapCanvasProps {
  stays: MockStayWithMeta[];
  spots: ObservationSpot[];
  showOverlay: boolean;
  opacity: number;
  overlayType: "viirs" | "nasa" | "both";
  showCloudOverlay: boolean;
  cloudOpacity: number;
  mapType: string;
  selectedStayId: string | null;
  onSelectStay: (stay: MockStayWithMeta) => void;
  onSelectSpot: (spot: ObservationSpot) => void;
}

export const MockMapCanvas: React.FC<MockMapCanvasProps> = ({
  stays,
  spots,
  showOverlay,
  opacity,
  overlayType,
  showCloudOverlay,
  cloudOpacity,
  mapType,
  selectedStayId,
  onSelectStay,
  onSelectSpot,
}) => {
  const [zoom, setZoom] = useState(1);

  const toMapZoomLevel = (scale: number): number =>
    Number((7 + (scale - 1) * 5).toFixed(2));

  useEffect(() => {
    setMapInitialSnapshot({ lat: 37.75, lng: 128.35, zoom: toMapZoomLevel(1) });
  }, []);

  const handleZoomIn = () => {
    const next = Math.min(1.6, Number((zoom + 0.15).toFixed(2)));
    setZoom(next);
    if (next !== zoom) {
      notifyMapUserIdle({ lat: 37.75, lng: 128.35, zoom: toMapZoomLevel(next) });
    }
  };

  const handleZoomOut = () => {
    const next = Math.max(0.85, Number((zoom - 0.15).toFixed(2)));
    setZoom(next);
    if (next !== zoom) {
      notifyMapUserIdle({ lat: 37.75, lng: 128.35, zoom: toMapZoomLevel(next) });
    }
  };

  // Base map palette by mapType
  const baseBg =
    mapType === "HYBRID"
      ? "linear-gradient(155deg, #27384d 0%, #314357 45%, #243447 100%)"
      : mapType === "osm"
        ? "linear-gradient(155deg, #56677d 0%, #687b92 48%, #526378 100%)"
        : "linear-gradient(155deg, #64768c 0%, #7a8da3 48%, #5d6f85 100%)";

  const showViirsGlow = showOverlay && (overlayType === "viirs" || overlayType === "both");
  const showNasaGlow = showOverlay && (overlayType === "nasa" || overlayType === "both");

  return (
    <div
      className="absolute inset-0 w-full h-full overflow-hidden select-none"
      style={{ background: baseBg }}
    >
      {/* Zoomable Map Stage */}
      <div
        className="absolute inset-0 transition-transform duration-300 ease-out"
        style={{ transform: `scale(${zoom})`, transformOrigin: "50% 50%" }}
      >
        {/* Stylized terrain / coastline & highway SVG */}
        <svg
          viewBox="0 0 1200 800"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 w-full h-full opacity-80 pointer-events-none"
        >
          {/* East sea / water */}
          <path
            d="M 870 0 Q 930 220 980 420 Q 1030 620 1090 800 L 1200 800 L 1200 0 Z"
            fill={mapType === "HYBRID" ? "#1c2c40" : "#4b607a"}
          />
          {/* West sea / subtle coastline */}
          <path
            d="M 0 0 L 210 0 Q 250 180 185 360 Q 135 530 220 800 L 0 800 Z"
            fill={mapType === "HYBRID" ? "#1e3044" : "#516680"}
          />
          {/* Subtle topographic ridge contours */}
          <path
            d="M 480 80 Q 610 190 660 350 T 790 690"
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="2"
          />
          <path
            d="M 280 280 Q 470 310 640 370 T 920 430"
            fill="none"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="2.5"
            strokeDasharray="6 6"
          />
          <path
            d="M 320 450 Q 520 430 700 480 T 940 580"
            fill="none"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="1.8"
          />
          <path
            d="M 420 120 Q 460 360 440 660"
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="1.5"
          />
        </svg>

        {/* VIIRS 2025 Astronomical Light Pollution Glow */}
        {showViirsGlow && (
          <div
            className="absolute inset-0 pointer-events-none transition-opacity duration-200"
            style={{ opacity }}
          >
            {/* Seoul / Metro bright core */}
            <div
              className="absolute rounded-full blur-2xl"
              style={{
                left: "26%",
                top: "30%",
                width: "34%",
                height: "44%",
                background:
                  "radial-gradient(circle, rgba(254,240,138,0.82) 0%, rgba(249,115,22,0.68) 28%, rgba(74,222,128,0.45) 58%, rgba(34,197,94,0.18) 78%, transparent 100%)",
              }}
            />
            {/* Gangwon / Pyeongchang dark-sky corridor with subtle green-yellow edge */}
            <div
              className="absolute rounded-full blur-xl"
              style={{
                left: "45%",
                top: "32%",
                width: "28%",
                height: "36%",
                background:
                  "radial-gradient(circle, rgba(250,204,21,0.52) 0%, rgba(234,88,12,0.34) 26%, rgba(74,222,128,0.38) 56%, rgba(56,189,248,0.15) 78%, transparent 100%)",
              }}
            />
            {/* Southern / East coast clusters */}
            <div
              className="absolute rounded-full blur-2xl"
              style={{
                left: "56%",
                top: "56%",
                width: "22%",
                height: "28%",
                background:
                  "radial-gradient(circle, rgba(251,146,60,0.45) 0%, rgba(74,222,128,0.28) 55%, transparent 100%)",
              }}
            />
          </div>
        )}

        {/* NASA Black Marble Golden Amber Radiance Layer */}
        {showNasaGlow && (
          <div
            className="absolute inset-0 pointer-events-none transition-opacity duration-200"
            style={{ opacity: opacity * 0.85 }}
          >
            <div
              className="absolute rounded-full blur-xl"
              style={{
                left: "30%",
                top: "34%",
                width: "24%",
                height: "30%",
                background:
                  "radial-gradient(circle, rgba(255,215,110,0.85) 0%, rgba(245,158,11,0.45) 45%, transparent 75%)",
              }}
            />
            <div
              className="absolute rounded-full blur-xl"
              style={{
                left: "52%",
                top: "40%",
                width: "16%",
                height: "22%",
                background:
                  "radial-gradient(circle, rgba(253,224,71,0.6) 0%, rgba(217,119,6,0.28) 45%, transparent 75%)",
              }}
            />
          </div>
        )}

        {/* GK2A Real-time Cloud Layer */}
        {showCloudOverlay && (
          <div
            className="absolute inset-0 pointer-events-none transition-opacity duration-200"
            style={{ opacity: cloudOpacity * 0.55 }}
          >
            <div
              className="absolute rounded-full blur-3xl"
              style={{
                left: "18%",
                top: "14%",
                width: "36%",
                height: "26%",
                background:
                  "radial-gradient(ellipse, rgba(226,232,240,0.65) 0%, rgba(186,230,253,0.25) 55%, transparent 80%)",
              }}
            />
            <div
              className="absolute rounded-full blur-3xl"
              style={{
                left: "52%",
                top: "58%",
                width: "32%",
                height: "24%",
                background:
                  "radial-gradient(ellipse, rgba(241,245,249,0.52) 0%, rgba(186,230,253,0.18) 55%, transparent 80%)",
              }}
            />
          </div>
        )}

        {/* Region Labels */}
        <div
          className="absolute text-[11px] font-medium text-white/85 px-2.5 py-0.5 rounded-full bg-[#152236]/55 backdrop-blur-xs pointer-events-none"
          style={{ left: "34%", top: "48%" }}
        >
          서울
        </div>
        <div
          className="absolute text-[11px] font-medium text-white/90 px-2.5 py-0.5 rounded-full bg-[#152236]/55 backdrop-blur-xs pointer-events-none"
          style={{ left: "58%", top: "39%" }}
        >
          강원 · 평창
        </div>

        {/* Observation Spot Markers */}
        {spots.slice(0, 1).map((spot) => (
          <button
            key={spot.id}
            onClick={() => onSelectSpot(spot)}
            style={{ left: `${spot.mapPos.x}%`, top: `${spot.mapPos.y}%` }}
            className="absolute -translate-x-1/2 -translate-y-1/2 z-10 px-3 py-1.5 rounded-full bg-[#0d1829]/95 hover:bg-[#14253e] text-white text-xs font-semibold border border-[#62d9f7]/70 shadow-lg hover:scale-105 transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
          >
            <span className="w-2 h-2 rounded-full bg-[#62d9f7]" />
            {spot.shortName}
          </button>
        ))}

        {/* Stay Markers */}
        {stays.slice(0, 2).map((stay) => {
          const isSelected = selectedStayId === stay.id;
          return (
            <button
              key={stay.id}
              onClick={() => onSelectStay(stay)}
              style={{ left: `${stay.mapPos.x}%`, top: `${stay.mapPos.y}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 z-10 px-3 py-1.5 rounded-full text-xs font-semibold shadow-lg transition hover:scale-105 cursor-pointer whitespace-nowrap border ${
                isSelected
                  ? "bg-[#62d9f7] text-[#07131e] border-[#62d9f7]"
                  : "bg-[#0d1829]/92 text-slate-100 border-white/25 hover:border-[#62d9f7]/60"
              }`}
            >
              {stay.title}
            </button>
          );
        })}
      </div>

      {/* Zoom Controls: Desktop bottom-left, Mobile bottom-right above floating bar */}
      <div className="absolute bottom-36 right-4 md:bottom-10 md:left-6 md:right-auto z-20 flex flex-col rounded-xl overflow-hidden bg-[#0e1828]/92 border border-white/12 shadow-xl">
        <button
          onClick={handleZoomIn}
          aria-label="지도 확대"
          className="w-9 h-9 flex items-center justify-center text-slate-200 hover:bg-white/10 transition text-base font-medium cursor-pointer border-b border-white/10"
        >
          +
        </button>
        <button
          onClick={handleZoomOut}
          aria-label="지도 축소"
          className="w-9 h-9 flex items-center justify-center text-slate-200 hover:bg-white/10 transition text-base font-medium cursor-pointer"
        >
          −
        </button>
      </div>

      {/* Subtle caption */}
      <div className="absolute bottom-32 left-4 md:bottom-3 md:left-6 z-10 text-[11px] text-slate-300/75 pointer-events-none">
        지도 개념 예시
      </div>
    </div>
  );
};
