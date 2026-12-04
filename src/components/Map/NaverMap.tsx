import React, { useEffect, useRef, useState, useCallback } from "react";
import { loadNaverMapScript } from "../../utils/naverMapLoader";
import { API_BASE_URL, fetchNearbyStays } from "../../utils/api";
import {
  MapLayerHub,
  TiledGroundOverlayLayer,
  SingleGroundOverlayLayer,
  type LayerBounds,
} from "../../utils/mapLayerManager";
import type { StayItem } from "../../types/stay";
import { AlertCircle, Sparkles } from "lucide-react";

interface NaverMapProps {
  clientId: string;
  showOverlay: boolean;
  opacity: number;
  mapType: string;
  overlayType?: "viirs" | "nasa" | "both";
  showCloudOverlay?: boolean;
  cloudOpacity?: number;
  cloudImageUrl?: string;
  cloudBounds?: LayerBounds;
  initialCenter?: { lat: number; lng: number };
  initialZoom?: number;
  onCenterChange?: (center: { lat: number; lng: number }) => void;
  onZoomChange?: (zoom: number) => void;
  onUpdateTop10Stays?: (stays: StayItem[]) => void;
  selectedStayId?: string | null;
  onSelectStay?: (stay: StayItem) => void;
}

export const NaverMap: React.FC<NaverMapProps> = ({
  clientId,
  showOverlay,
  opacity,
  mapType,
  overlayType = "viirs",
  showCloudOverlay = false,
  cloudOpacity = 0.75,
  cloudImageUrl,
  cloudBounds,
  initialCenter = { lat: 37.75, lng: 128.35 },
  initialZoom = 7,
  onCenterChange,
  onZoomChange,
  onUpdateTop10Stays,
  selectedStayId,
  onSelectStay,
}) => {
  const mapElementRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapInstanceRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const markersRef = useRef<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const infoWindowRef = useRef<any>(null);

  // 지도 현재 위치 및 줌 배율 추적 (레이어 전환 등 상태 변경 시 위치 리셋 방지)
  const currentCenterRef = useRef<{ lat: number; lng: number }>(initialCenter);
  const currentZoomRef = useRef<number>(initialZoom);

  // 독립된 레이어 관리자 허브 (타일셋, NASA Black Marble 등 모든 오버레이 레이어 총괄)
  const layerHubRef = useRef<MapLayerHub | null>(null);

  const getLayerHub = useCallback(() => {
    if (!layerHubRef.current) {
      const hub = new MapLayerHub();

      // 1. David J. Lorenz 2025 천문 광공해 모델 (서버 스토리지 10°x10° 무손실 타일셋)
      hub.registerLayer(
        new TiledGroundOverlayLayer({
          id: "viirs",
          name: "VIIRS 2025 천문 광공해 모델",
          manifestUrl: `${API_BASE_URL}/storage/tiles/tiles_manifest.json`,
          tileBaseUrl: `${API_BASE_URL}/storage/tiles`,
          visible: showOverlay && (overlayType === "viirs" || overlayType === "both"),
          opacity,
        })
      );

      // 2. NASA 2025 Black Marble 실측 야간 위성 불빛 (서버 스토리지 서빙)
      hub.registerLayer(
        new SingleGroundOverlayLayer({
          id: "nasa",
          name: "NASA 2025 Black Marble 위성 불빛",
          url: `${API_BASE_URL}/storage/nasa/nasa_viirs_2025_korea.png`,
          bounds: { south: 30.0, north: 40.0, west: 120.0, east: 130.0 },
          visible: showOverlay && (overlayType === "nasa" || overlayType === "both"),
          opacity,
        })
      );

      // 3. 기상청 천리안 2A호 실시간 위성 구름 레이어 (서버 스토리지 10분 주기 갱신)
      hub.registerLayer(
        new SingleGroundOverlayLayer({
          id: "cloud",
          name: "기상청 천리안 2A호 실시간 구름",
          url: cloudImageUrl || "",
          bounds: cloudBounds || { south: 28.0, north: 44.0, west: 120.0, east: 134.0 },
          visible: showCloudOverlay,
          opacity: cloudOpacity,
        })
      );

      layerHubRef.current = hub;
    }
    return layerHubRef.current;
  }, []); // 안정적인 참조 유지 (의존성 비워 지도 재생성 차단)

  // 부모 상태 및 콜백 참조를 ref로 보관하여 불필요한 useEffect/지도 재초기화 방지
  const onUpdateTop10StaysRef = useRef(onUpdateTop10Stays);
  onUpdateTop10StaysRef.current = onUpdateTop10Stays;

  const onSelectStayRef = useRef(onSelectStay);
  onSelectStayRef.current = onSelectStay;

  const prevNearest10IdsRef = useRef<string>("");
  const staysCacheRef = useRef<Map<string, StayItem>>(new Map());
  const abortControllerRef = useRef<AbortController | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 마커 갱신 함수 (백엔드 API에서 화면 중심 기준 최단거리 10개 숙소 조회)
  const updateMarkers = useCallback(async () => {
    const map = mapInstanceRef.current;
    if (!map || !window.naver?.maps) return;

    const center = map.getCenter();
    const cLat = center.lat();
    const cLon = center.lng();

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    let nearest10: StayItem[] = [];
    try {
      nearest10 = await fetchNearbyStays(cLat, cLon, 10, 5, controller.signal);
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      console.error("서버 인근 숙소 조회 실패:", err);
      return;
    }

    nearest10.forEach((s) => staysCacheRef.current.set(s.id, s));

    // 중복 갱신 방지: ID 및 거리 문자열이 동일하면 상위 렌더링 스킵
    const idsStr = nearest10.map((s) => `${s.id}:${s.distanceKm ?? ""}`).join(",");
    if (idsStr !== prevNearest10IdsRef.current) {
      prevNearest10IdsRef.current = idsStr;
      onUpdateTop10StaysRef.current?.(nearest10);
    }

    // 기존 마커들 지도에서 제거
    markersRef.current.forEach((m) => m.setMap(null));
    markersRef.current = [];

    // 신규 10개 마커 등록
    nearest10.forEach((stay, index) => {
      const rank = index + 1; // 1위 ~ 10위

      // 커스텀 HTML 마커 아이콘 디자인
      const markerHtml = `
        <div style="
          display: flex;
          align-items: center;
          gap: 4px;
          background: rgba(15, 23, 42, 0.95);
          color: white;
          padding: 4px 8px 4px 4px;
          border-radius: 9999px;
          border: 1.5px solid #00e5ff;
          box-shadow: 0 4px 12px rgba(0,0,0,0.5), 0 0 10px rgba(0,229,255,0.4);
          cursor: pointer;
          font-family: -apple-system, sans-serif;
          transform: translate(-50%, -100%);
          white-space: nowrap;
          transition: transform 0.15s ease;
        " onmouseover="this.style.transform='translate(-50%, -105%) scale(1.08)'" onmouseout="this.style.transform='translate(-50%, -100%) scale(1)'">
          <span style="
            display: flex;
            align-items: center;
            justify-content: center;
            width: 20px;
            height: 20px;
            background: #00e5ff;
            color: #0f172a;
            font-size: 11px;
            font-weight: 800;
            border-radius: 50%;
          ">${rank}</span>
          <span style="font-size: 11px; font-weight: 600; color: #f1f5f9; padding-right: 2px;">
            ${stay.title.length > 9 ? stay.title.slice(0, 9) + "..." : stay.title}
          </span>
          <span style="font-size: 9px; color: #00e5ff; font-weight: bold; background: rgba(0,229,255,0.12); padding: 1px 4px; border-radius: 4px;">
            ${stay.bortleName.split(" ")[0]}
          </span>
        </div>
      `;

      const marker = new window.naver.maps.Marker({
        position: new window.naver.maps.LatLng(stay.lat, stay.lon),
        map: map,
        icon: {
          content: markerHtml,
          anchor: new window.naver.maps.Point(0, 0),
        },
        zIndex: 100 - index,
      });

      // 마커 클릭 시 인포윈도우 오픈
      window.naver.maps.Event.addListener(marker, "click", () => {
        onSelectStayRef.current?.(stay);

        const imgTag = stay.firstimage
          ? `<img src="${stay.firstimage}" style="width: 100%; height: 110px; object-fit: cover; border-radius: 8px 8px 0 0;" alt="${stay.title}" />`
          : `<div style="width: 100%; height: 70px; background: #1e293b; display: flex; align-items: center; justify-content: center; color: #64748b; font-size: 11px;">사진 정보 없음</div>`;

        const naverSearchUrl = `https://map.naver.com/p/search/${encodeURIComponent(stay.title)}`;

        const infoContent = `
          <div style="
            width: 260px;
            background: #0f172a;
            color: white;
            border-radius: 12px;
            overflow: hidden;
            box-shadow: 0 10px 25px rgba(0,0,0,0.6);
            border: 1px solid rgba(255,255,255,0.15);
            font-family: -apple-system, sans-serif;
          ">
            ${imgTag}
            <div style="padding: 12px;">
              <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
                <span style="font-size: 10px; color: #00e5ff; font-weight: bold; background: rgba(0,229,255,0.15); padding: 2px 6px; border-radius: 4px;">
                  ${stay.bortleName}
                </span>
                <span style="font-size: 11px; color: #94a3b8;">중심에서 ${stay.distanceKm}km</span>
              </div>
              <h4 style="font-size: 14px; font-weight: bold; margin: 0 0 4px 0; color: #f8fafc;">${stay.title}</h4>
              <p style="font-size: 11px; color: #cbd5e1; margin: 0 0 6px 0; line-height: 1.4;">${stay.addr1}</p>
              ${
                stay.tel
                  ? `<p style="font-size: 11px; color: #38bdf8; margin: 0 0 10px 0;">📞 <a href="tel:${stay.tel}" style="color: #38bdf8; text-decoration: none;">${stay.tel}</a></p>`
                  : ""
              }
              <div style="display: flex; gap: 6px;">
                <a href="${naverSearchUrl}" target="_blank" rel="noreferrer" style="
                  flex: 1;
                  text-align: center;
                  padding: 6px 0;
                  background: #00e5ff;
                  color: #0f172a;
                  font-size: 11px;
                  font-weight: bold;
                  text-decoration: none;
                  border-radius: 6px;
                ">네이버 검색/예약</a>
              </div>
            </div>
          </div>
        `;

        if (!infoWindowRef.current) {
          infoWindowRef.current = new window.naver.maps.InfoWindow({
            content: infoContent,
            backgroundColor: "transparent",
            borderColor: "transparent",
            borderWidth: 0,
            anchorSize: new window.naver.maps.Size(0, 0),
          });
        } else {
          infoWindowRef.current.setContent(infoContent);
        }

        infoWindowRef.current.open(map, marker);
      });

      markersRef.current.push(marker);
    });
  }, []);

  // 선택된 숙소로 지도 이동
  useEffect(() => {
    if (!selectedStayId || !mapInstanceRef.current || !window.naver?.maps) return;
    const stay = staysCacheRef.current.get(selectedStayId);
    if (stay) {
      const targetPos = new window.naver.maps.LatLng(stay.lat, stay.lon);
      mapInstanceRef.current.panTo(targetPos);
    }
  }, [selectedStayId]);

  // 서버 최신 구름 이미지 URL 변경 시 레이어 URL 동기화
  useEffect(() => {
    if (!cloudImageUrl) return;
    const cloudLayer = getLayerHub().getLayer("cloud") as SingleGroundOverlayLayer | undefined;
    if (cloudLayer && cloudLayer.url !== cloudImageUrl) {
      cloudLayer.setUrl(cloudImageUrl, cloudBounds);
    }
  }, [cloudImageUrl, cloudBounds, getLayerHub]);

  // 지도 SDK 초기화
  useEffect(() => {
    if (!clientId) {
      setLoading(false);
      setError("네이버 지도 API Client ID (ncpKeyId)가 설정되지 않았습니다.");
      return;
    }

    setLoading(true);
    setError(null);

    loadNaverMapScript(clientId)
      .then(() => {
        if (!mapElementRef.current || !window.naver?.maps) return;

        // 현재 유지되고 있는 위치 및 줌 배율 적용 (초기값 또는 이전 위치)
        const center = new window.naver.maps.LatLng(
          currentCenterRef.current.lat,
          currentCenterRef.current.lng
        );
        const zoom = currentZoomRef.current;

        // 지도 생성 기본 옵션
        const mapOptions = {
          center,
          zoom,
          minZoom: 0, // 전 세계 줌아웃 가능
          maxZoom: 19, // 최고 배율 상세 줌인 가능
          draggable: true,
          pinchZoom: true,
          scrollWheel: true,
          keyboardShortcuts: true,
          disableKineticPan: false,
          tileTransition: true,
          zoomControl: true,
          zoomControlOptions: {
            position: window.naver.maps.Position.RIGHT_CENTER,
            style: window.naver.maps.ZoomControlStyle.SMALL,
          },
          scaleControl: true,
          scaleControlOptions: {
            position: window.naver.maps.Position.BOTTOM_RIGHT,
          },
          logoControlOptions: {
            position: window.naver.maps.Position.BOTTOM_LEFT,
          },
          mapDataControl: false,
        };

        const map = new window.naver.maps.Map(mapElementRef.current, mapOptions);

        // 전 세계 무제한 탐색이 가능한 공식 OpenStreetMap(EPSG:3857, repeatX: true, 줌 0~19) 타일셋 등록
        const openStreetMapType = new window.naver.maps.ImageMapType({
          name: "OSM",
          minZoom: 0,
          maxZoom: 19,
          tileSize: new window.naver.maps.Size(256, 256),
          projection: window.naver.maps.EPSG3857,
          repeatX: true, // 360도 전 세계 무한 스크롤 허용
          tileSet: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
          provider: [
            {
              title: "OpenStreetMap",
              link: "https://www.openstreetmap.org/copyright",
            },
          ],
        });

        map.mapTypes.set("osm", openStreetMapType);

        // 초기 지도 타입 적용 (osm 기본값 -> 동아시아를 넘어서 전 세계 무제한 탐색)
        if (mapType === "osm") {
          map.setMapTypeId("osm");
        } else {
          const typeId = window.naver.maps.MapTypeId[mapType] || mapType;
          map.setMapTypeId(typeId);
        }

        mapInstanceRef.current = map;

        // 독립 분리된 레이어 관리자 허브에 지도 연결 및 초기화
        const hub = getLayerHub();
        hub.setMap(map);

        // 지도 이동 완료(idle) 시 화면 중심 마커 및 모든 오버레이 레이어 뷰포트 갱신, 위치/줌 상태 저장
        const idleListener = window.naver.maps.Event.addListener(map, "idle", () => {
          updateMarkers();
          getLayerHub().updateAllViewports();

          const c = map.getCenter();
          const z = map.getZoom();
          currentCenterRef.current = { lat: c.lat(), lng: c.lng() };
          currentZoomRef.current = z;
          if (onCenterChange) onCenterChange({ lat: c.lat(), lng: c.lng() });
          if (onZoomChange) onZoomChange(z);
        });

        // 창 크기 조절 대응
        const resizeListener = window.naver.maps.Event.addDOMListener(window, "resize", () => {
          map.autoResize();
        });

        setTimeout(() => {
          map.autoResize();
          updateMarkers();
          getLayerHub().updateAllViewports();
        }, 150);

        setLoading(false);

        return () => {
          window.naver.maps.Event.removeListener(idleListener);
          window.naver.maps.Event.removeListener(resizeListener);
        };
      })
      .catch((err) => {
        console.error("Naver Map init error:", err);
        setError(err.message || "지도를 불러오는 중 오류가 발생했습니다.");
        setLoading(false);
      });

    return () => {
      markersRef.current.forEach((m) => m.setMap(null));
      markersRef.current = [];
      layerHubRef.current?.detachMap();
      mapInstanceRef.current = null;
    };
  }, [clientId]);

  // 오버레이 On/Off 토글 및 레이어 종류 변경 반영 (지도 재생성 없이 레이어 가시성만 전환)
  useEffect(() => {
    const hub = getLayerHub();
    const isViirsVisible = showOverlay && (overlayType === "viirs" || overlayType === "both");
    const isNasaVisible = showOverlay && (overlayType === "nasa" || overlayType === "both");
    hub.setLayerVisibility("viirs", isViirsVisible);
    hub.setLayerVisibility("nasa", isNasaVisible);
    hub.setLayerVisibility("cloud", showCloudOverlay);
  }, [showOverlay, overlayType, showCloudOverlay, getLayerHub]);

  // 투명도 슬라이더 변경 시: 모든 등록 레이어의 투명도 일괄 갱신 (리로드 및 깜빡임 없음)
  useEffect(() => {
    const hub = getLayerHub();
    hub.setLayerOpacity("viirs", opacity);
    hub.setLayerOpacity("nasa", opacity);
  }, [opacity, getLayerHub]);

  // 구름 레이어 전용 투명도 갱신
  useEffect(() => {
    const hub = getLayerHub();
    hub.setLayerOpacity("cloud", cloudOpacity);
  }, [cloudOpacity, getLayerHub]);

  // 지도 타입 변경 (osm, NORMAL, HYBRID, TERRAIN) 시 이전 줌과 위치 유지
  useEffect(() => {
    if (!mapInstanceRef.current || !window.naver?.maps) return;
    const c = mapInstanceRef.current.getCenter();
    const z = mapInstanceRef.current.getZoom();
    if (mapType === "osm") {
      mapInstanceRef.current.setMapTypeId("osm");
    } else {
      const typeId = window.naver.maps.MapTypeId[mapType] || mapType;
      mapInstanceRef.current.setMapTypeId(typeId);
    }
    if (c && z !== undefined) {
      mapInstanceRef.current.setCenter(c);
      mapInstanceRef.current.setZoom(z);
    }
  }, [mapType]);

  return (
    <div className="relative w-full h-full">
      <div
        ref={mapElementRef}
        id="naver-map-container"
        className="w-full h-full bg-slate-950"
        style={{ width: "100%", height: "100%" }}
      />

      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 backdrop-blur-sm z-20 text-white">
          <div className="w-10 h-10 border-4 border-cyan-500/20 border-t-cyan-400 rounded-full animate-spin mb-3" />
          <p className="text-sm font-medium text-cyan-300 flex items-center gap-2">
            <Sparkles className="w-4 h-4 animate-bounce" />
            2025 광공해 및 청정 숙박 지도 로딩 중...
          </p>
        </div>
      )}

      {!loading && error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 backdrop-blur-md z-20 p-6 text-center text-white">
          <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-2xl mb-4 text-amber-400">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-bold mb-2">네이버 지도 로드 실패</h2>
          <p className="text-sm text-gray-400 max-w-md mb-2 leading-relaxed">
            {error}
          </p>
          <p className="text-xs text-gray-500">
            <code>.env</code> 파일의 <code>VITE_NAVER_MAP_CLIENT_ID</code> 및 NCP 콘솔 Web 서비스 URL을 확인해 주세요.
          </p>
        </div>
      )}
    </div>
  );
};
