import React, { useEffect, useRef, useState } from "react";
import { loadNaverMapScript } from "../../utils/naverMapLoader";

interface NaverLocationPickerMapProps {
  clientId: string;
  lat: number;
  lon: number;
  markerLabel?: string;
  onChangePosition: (coords: { lat: number; lon: number }) => void;
  heightClass?: string;
}

function buildSingleMarkerHtml(label: string): string {
  return `
    <div style="
      display: flex;
      flex-direction: column;
      align-items: center;
      transform: translate(-50%, -100%);
      pointer-events: auto;
      cursor: grab;
    ">
      <div style="
        background: rgba(11, 21, 37, 0.96);
        color: #7be2fb;
        border: 1.5px solid #62d9f7;
        border-radius: 9999px;
        padding: 4px 10px;
        font-size: 11px;
        font-weight: 700;
        white-space: nowrap;
        box-shadow: 0 4px 14px rgba(0,0,0,0.5);
        font-family: -apple-system, sans-serif;
      ">${label}</div>
      <div style="
        width: 12px;
        height: 12px;
        margin-top: 4px;
        border-radius: 9999px;
        background: #62d9f7;
        border: 2.5px solid #08101c;
        box-shadow: 0 0 0 3px rgba(98,217,247,0.3);
      "></div>
    </div>
  `;
}

// 폴백 인터랙티브 영역(한반도 강원 중심 좌표 매핑용)
const FALLBACK_BOUNDS = {
  minLat: 36.8,
  maxLat: 38.4,
  minLon: 127.0,
  maxLon: 129.4,
};

export const NaverLocationPickerMap: React.FC<NaverLocationPickerMapProps> = ({
  clientId,
  lat,
  lon,
  markerLabel = "선택한 위치",
  onChangePosition,
  heightClass = "h-64 md:h-72",
}) => {
  const mapElRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const markerRef = useRef<any>(null);
  const onChangePositionRef = useRef(onChangePosition);
  const initialCoordsRef = useRef({ lat, lon });

  const [sdkError, setSdkError] = useState(false);

  useEffect(() => {
    onChangePositionRef.current = onChangePosition;
  }, [onChangePosition]);

  // 네이버 지도 SDK 초기화 및 단일 마커 배치
  useEffect(() => {
    if (!clientId) return;

    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let clickListener: any = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let dragListener: any = null;

    loadNaverMapScript(clientId)
      .then(() => {
        if (cancelled || !mapElRef.current || !window.naver?.maps) return;

        if (mapRef.current) {
          mapRef.current.destroy?.();
          mapRef.current = null;
        }

        const initialPos = new window.naver.maps.LatLng(
          initialCoordsRef.current.lat,
          initialCoordsRef.current.lon
        );
        const map = new window.naver.maps.Map(mapElRef.current, {
          center: initialPos,
          zoom: 11,
          zoomControl: true,
          zoomControlOptions: {
            position: window.naver.maps.Position.TOP_RIGHT,
            style: window.naver.maps.ZoomControlStyle.SMALL,
          },
          mapDataControl: false,
        });

        const marker = new window.naver.maps.Marker({
          position: initialPos,
          map,
          draggable: true,
          icon: {
            content: buildSingleMarkerHtml(markerLabel),
            anchor: new window.naver.maps.Point(0, 0),
          },
        });

        // 지도 클릭 시 단일 마커 이동 및 좌표 전달
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        clickListener = window.naver.maps.Event.addListener(map, "click", (e: any) => {
          const coord = e.coord;
          if (!coord) return;
          marker.setPosition(coord);
          onChangePositionRef.current({
            lat: Number(coord.lat().toFixed(5)),
            lon: Number(coord.lng().toFixed(5)),
          });
        });

        // 단일 마커 드래그 종료 시 좌표 전달
        dragListener = window.naver.maps.Event.addListener(marker, "dragend", () => {
          const pos = marker.getPosition();
          if (!pos) return;
          onChangePositionRef.current({
            lat: Number(pos.lat().toFixed(5)),
            lon: Number(pos.lng().toFixed(5)),
          });
        });

        mapRef.current = map;
        markerRef.current = marker;
      })
      .catch(() => {
        if (!cancelled) setSdkError(true);
      });

    return () => {
      cancelled = true;
      if (clickListener && window.naver?.maps) {
        window.naver.maps.Event.removeListener(clickListener);
      }
      if (dragListener && window.naver?.maps) {
        window.naver.maps.Event.removeListener(dragListener);
      }
      if (markerRef.current) {
        markerRef.current.setMap(null);
        markerRef.current = null;
      }
      if (mapRef.current) {
        mapRef.current.destroy?.();
        mapRef.current = null;
      }
    };
  }, [clientId, markerLabel]);

  // 외부에서 선택 장소(lat/lon)가 변경되면 단일 마커와 지도 중심 동기화
  useEffect(() => {
    if (!mapRef.current || !markerRef.current || !window.naver?.maps) return;
    const nextPos = new window.naver.maps.LatLng(lat, lon);
    markerRef.current.setPosition(nextPos);
    mapRef.current.panTo(nextPos);
  }, [lat, lon]);

  // 네이버 지도 키가 설정된 정상 환경
  if (clientId && !sdkError) {
    return (
      <div className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-white/10 bg-[#0b1320]`}>
        <div ref={mapElRef} className="w-full h-full" />
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-md bg-[#0b1320]/85 text-[11px] text-slate-200 border border-white/10 font-mono">
          {lat.toFixed(5)}, {lon.toFixed(5)}
        </div>
      </div>
    );
  }

  // API 키 미설정 환경: 단일 마커 클릭 이동이 가능한 폴백 뷰
  const clampedX = Math.max(
    6,
    Math.min(
      94,
      ((lon - FALLBACK_BOUNDS.minLon) / (FALLBACK_BOUNDS.maxLon - FALLBACK_BOUNDS.minLon)) * 100
    )
  );
  const clampedY = Math.max(
    10,
    Math.min(
      90,
      (1 - (lat - FALLBACK_BOUNDS.minLat) / (FALLBACK_BOUNDS.maxLat - FALLBACK_BOUNDS.minLat)) * 100
    )
  );

  const handleFallbackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const nextLon = Number(
      (FALLBACK_BOUNDS.minLon + rx * (FALLBACK_BOUNDS.maxLon - FALLBACK_BOUNDS.minLon)).toFixed(5)
    );
    const nextLat = Number(
      (FALLBACK_BOUNDS.maxLat - ry * (FALLBACK_BOUNDS.maxLat - FALLBACK_BOUNDS.minLat)).toFixed(5)
    );
    onChangePosition({ lat: nextLat, lon: nextLon });
  };

  return (
    <div
      onClick={handleFallbackClick}
      className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-white/10 bg-[#101c2e] cursor-crosshair select-none`}
      style={{
        backgroundImage:
          "linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.04) 1px, transparent 1px)",
        backgroundSize: "32px 32px",
      }}
    >
      <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-md bg-[#0b1320]/85 text-[11px] text-slate-300 border border-white/10">
        네이버 지도 위치 선택 (API 키 미설정 · 클릭하여 마커 이동)
      </div>

      {/* 단일 마커 */}
      <div
        style={{ left: `${clampedX}%`, top: `${clampedY}%` }}
        className="absolute -translate-x-1/2 -translate-y-full flex flex-col items-center pointer-events-none transition-all duration-150"
      >
        <span className="px-2.5 py-1 rounded-full bg-[#0b1525]/95 text-[#7be2fb] text-[11px] font-bold border border-[#62d9f7] shadow-lg whitespace-nowrap">
          {markerLabel}
        </span>
        <span className="w-3 h-3 mt-1 rounded-full bg-[#62d9f7] border-2 border-[#08101c] shadow" />
      </div>

      <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-md bg-[#0b1320]/85 text-[11px] text-[#7be2fb] border border-white/10 font-mono">
        위도 {lat.toFixed(5)} · 경도 {lon.toFixed(5)}
      </div>
    </div>
  );
};
