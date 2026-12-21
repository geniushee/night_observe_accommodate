import React, { useEffect, useRef, useState, useCallback } from "react";
import { loadNaverMapScript } from "../../utils/naverMapLoader";
import {
  fetchLayersConfig,
  fetchLightPollutionTiles,
  fetchViirsLatest,
  type AssetTileItem,
  type BboxQuery,
} from "../../utils/api";
import type { MapViewport } from "../../utils/staySearch";
import {
  MapLayerHub,
  DynamicTileListLayer,
  TiledGroundOverlayLayer,
  type LayerBounds,
} from "../../utils/mapLayerManager";
import type { StayItem } from "../../types/stay";
import type { ObservationSpot } from "../../types/mvp";
import { MOCK_SPOTS, MOCK_STAYS } from "../../data/mockData";
import {
  beginMapProgrammaticMove,
  notifyMapUserIdle,
  setMapInitialSnapshot,
} from "../../sdk/noa";
import { MockMapCanvas } from "./MockMapCanvas";
import {
  formatBortleDescription,
  formatBortleShort,
  getBortleMeta,
  getStayBortleGrade,
  isValidLpValue,
} from "../../utils/lightPollution";
import { Sparkles } from "lucide-react";

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface NaverMapProps {
  clientId: string;
  isVisible?: boolean;
  showOverlay: boolean;
  opacity: number;
  mapType: string;
  overlayType?: "viirs" | "nasa" | "both";
  showCloudOverlay?: boolean;
  cloudOpacity?: number;
  cloudImageUrl?: string;
  cloudBounds?: LayerBounds;
  cloudTiles?: AssetTileItem[];
  initialCenter?: { lat: number; lng: number };
  initialZoom?: number;
  stays?: StayItem[];
  onCenterChange?: (center: { lat: number; lng: number }) => void;
  onZoomChange?: (zoom: number) => void;
  onViewportChange?: (viewport: MapViewport) => void;
  onUpdateTop10Stays?: (stays: StayItem[]) => void;
  selectedStayId?: string | null;
  onSelectStay?: (stay: StayItem) => void;
  onSelectSpot?: (spot: ObservationSpot) => void;
  onLightPollutionStatusChange?: (available: boolean) => void;
}

export const NaverMap: React.FC<NaverMapProps> = ({
  clientId,
  isVisible = true,
  showOverlay,
  opacity,
  mapType,
  overlayType = "viirs",
  showCloudOverlay = false,
  cloudOpacity = 0.75,
  cloudImageUrl,
  cloudBounds,
  cloudTiles,
  initialCenter = { lat: 37.75, lng: 128.35 },
  initialZoom = 7,
  stays = [],
  onCenterChange,
  onZoomChange,
  onViewportChange,
  selectedStayId,
  onSelectStay,
  onSelectSpot,
  onLightPollutionStatusChange,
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
  const isVisibleRef = useRef<boolean>(isVisible);
  isVisibleRef.current = isVisible;

  // 독립된 레이어 관리자 허브 (타일셋, NASA Black Marble 등 모든 오버레이 레이어 총괄)
  const layerHubRef = useRef<MapLayerHub | null>(null);

  const getLayerHub = useCallback(() => {
    if (!layerHubRef.current) {
      const hub = new MapLayerHub();

      // 1. 천문 광공해 모델 (/api/assets/light-pollution/tiles 동적 타일)
      hub.registerLayer(
        new DynamicTileListLayer({
          id: "viirs",
          name: "VIIRS 2025 천문 광공해 모델",
          visible: showOverlay && (overlayType === "viirs" || overlayType === "both"),
          opacity,
        })
      );

      // 2. NASA 2025 Black Marble 실측 야간 위성 불빛 (/api/assets/viirs/latest 동적 타일)
      hub.registerLayer(
        new DynamicTileListLayer({
          id: "nasa",
          name: "NASA 2025 Black Marble 위성 불빛",
          visible: showOverlay && (overlayType === "nasa" || overlayType === "both"),
          opacity,
        })
      );

      // 3. 기상청 천리안 2A호 실시간 위성 구름 레이어 (/api/assets/satellite/latest 동적 타일)
      hub.registerLayer(
        new DynamicTileListLayer({
          id: "cloud",
          name: "기상청 천리안 2A호 실시간 구름",
          visible: showCloudOverlay,
          opacity: cloudOpacity,
        })
      );

      layerHubRef.current = hub;
    }
    return layerHubRef.current;
  }, []); // 안정적인 참조 유지 (의존성 비워 지도 재생성 차단)

  const layersAbortRef = useRef<AbortController | null>(null);
  const lpUnavailableRef = useRef(false);
  const lpFallbackCheckedRef = useRef(false);
  const onLightPollutionStatusChangeRef = useRef(onLightPollutionStatusChange);
  useEffect(() => {
    onLightPollutionStatusChangeRef.current = onLightPollutionStatusChange;
  }, [onLightPollutionStatusChange]);

  // 뷰포트 영역 기준 /api/assets/light-pollution/tiles 및 /api/assets/viirs/latest 갱신
  const updateViewportAssets = useCallback(async () => {
    const map = mapInstanceRef.current;
    if (!map || !window.naver?.maps) return;

    const bounds = map.getBounds();
    if (!bounds) return;
    const sw = bounds.getSW();
    const ne = bounds.getNE();
    const bbox: BboxQuery = {
      south: Math.min(sw.lat(), ne.lat()),
      north: Math.max(sw.lat(), ne.lat()),
      west: Math.min(sw.lng(), ne.lng()),
      east: Math.max(sw.lng(), ne.lng()),
    };

    layersAbortRef.current?.abort();
    const controller = new AbortController();
    layersAbortRef.current = controller;

    const hub = getLayerHub();

    // 1) NASA VIIRS 최신 타일 (/api/assets/viirs/latest)
    fetchViirsLatest(bbox, controller.signal)
      .then((res) => {
        const nasaLayer = hub.getLayer("nasa") as DynamicTileListLayer | undefined;
        if (nasaLayer && res.tiles.length > 0) {
          nasaLayer.setTiles(
            res.tiles.map((t) => ({
              key: t.assetKey,
              url: t.url,
              bounds: t.bounds,
            }))
          );
        }
      })
      .catch(() => {
        // 취소되거나 미가용 시 기존 타일 유지
      });

    // 2) 천문 광공해 타일 (/api/assets/light-pollution/tiles -> 미게시 시 /api/layers/config 폴백 1회 확인)
    if (lpUnavailableRef.current) return;

    fetchLightPollutionTiles(bbox, controller.signal)
      .then((res) => {
        const lpLayer = hub.getLayer("viirs") as DynamicTileListLayer | undefined;
        if (lpLayer && res.tiles.length > 0) {
          lpLayer.setTiles(
            res.tiles.map((t) => ({
              key: t.assetKey,
              url: t.url,
              bounds: t.bounds,
            }))
          );
          onLightPollutionStatusChangeRef.current?.(true);
        }
      })
      .catch(async (err) => {
        if ((err as Error).name === "AbortError" || lpFallbackCheckedRef.current) return;
        lpFallbackCheckedRef.current = true;
        try {
          const cfg = await fetchLayersConfig(controller.signal);
          if (cfg.viirs?.manifestPath) {
            const manifestRes = await fetch(cfg.viirs.manifestPath, {
              signal: controller.signal,
            });
            if (manifestRes.ok && !hub.getLayer("viirs_manifest_fallback")) {
              const currentLp = hub.getLayer("viirs");
              hub.registerLayer(
                new TiledGroundOverlayLayer({
                  id: "viirs_manifest_fallback",
                  name: "VIIRS 2025 매니페스트 폴백",
                  manifestUrl: cfg.viirs.manifestPath,
                  tileBaseUrl: cfg.viirs.tileBasePath,
                  visible: currentLp?.visible ?? false,
                  opacity: currentLp?.opacity ?? 0.85,
                })
              );
              onLightPollutionStatusChangeRef.current?.(true);
              return;
            }
          }
        } catch {
          // 폴백 조회 실패 시 미게시 상태로 처리
        }
        // 타일 API와 대체 매니페스트 모두 404이면 반복 요청 중단 및 상태 알림
        lpUnavailableRef.current = true;
        onLightPollutionStatusChangeRef.current?.(false);
      });
  }, [getLayerHub]);

  // 부모 상태 및 콜백 참조를 ref로 보관하여 불필요한 useEffect/지도 재초기화 방지
  const onSelectStayRef = useRef(onSelectStay);
  onSelectStayRef.current = onSelectStay;

  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;

  const onCenterChangeRef = useRef(onCenterChange);
  onCenterChangeRef.current = onCenterChange;

  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;

  const staysCacheRef = useRef<Map<string, StayItem>>(new Map());
  const hasInitialIdleRef = useRef<boolean>(false);

  const [mapReady, setMapReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reportViewport = useCallback(() => {
    if (!isVisibleRef.current) return;
    const map = mapInstanceRef.current;
    if (!map || !window.naver?.maps) return;
    const c = map.getCenter();
    const z = map.getZoom();
    if (!c) return;
    const lat = c.lat();
    const lng = c.lng();
    const boundsObj = map.getBounds();
    const bounds = boundsObj
      ? {
          south: Math.min(boundsObj.getSW().lat(), boundsObj.getNE().lat()),
          north: Math.max(boundsObj.getSW().lat(), boundsObj.getNE().lat()),
          west: Math.min(boundsObj.getSW().lng(), boundsObj.getNE().lng()),
          east: Math.max(boundsObj.getSW().lng(), boundsObj.getNE().lng()),
        }
      : undefined;

    currentCenterRef.current = { lat, lng };
    currentZoomRef.current = z;
    onViewportChangeRef.current?.({ center: { lat, lng }, zoom: z, bounds });
  }, []);

  // 제어된 `stays` prop 기반으로 마커 동기화 (지도 이동 시 자동 재조회/초기화 없음)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!mapReady || !map || !window.naver?.maps) return;

    // 기존 인포윈도우 및 마커들 지도에서 제거
    if (infoWindowRef.current) {
      infoWindowRef.current.close?.();
    }
    markersRef.current.forEach((m) => m.setMap(null));
    markersRef.current = [];
    staysCacheRef.current.clear();

    const visibleStays = stays.slice(0, 150);
    visibleStays.forEach((s) => staysCacheRef.current.set(s.id, s));

    visibleStays.forEach((stay, index) => {
      const rank = index + 1;
      const isSelected = selectedStayId === stay.id;
      const bortleGrade = getStayBortleGrade(stay);
      const bortleMeta = getBortleMeta(bortleGrade, stay.lpValue);
      const bortleShort = formatBortleShort(stay);
      const shortTitle = stay.title.length > 9 ? stay.title.slice(0, 9) + "..." : stay.title;
      const dotBorder = bortleMeta.swatchBorder ? `border: 1px solid ${bortleMeta.swatchBorder};` : "";
      const borderColor = isSelected ? "#67d7f7" : "#00e5ff";
      const bgStyle = isSelected ? "rgba(8, 47, 73, 0.98)" : "rgba(15, 23, 42, 0.95)";

      // 커스텀 HTML 마커 아이콘 디자인
      const markerHtml = `
        <div style="
          display: flex;
          align-items: center;
          gap: 4px;
          background: ${bgStyle};
          color: white;
          padding: 4px 8px 4px 4px;
          border-radius: 9999px;
          border: ${isSelected ? "2px" : "1.5px"} solid ${borderColor};
          box-shadow: 0 4px 12px rgba(0,0,0,0.5), 0 0 10px rgba(0,229,255,${isSelected ? "0.65" : "0.35"});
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
            min-width: 20px;
            height: 20px;
            padding: 0 4px;
            background: #00e5ff;
            color: #0f172a;
            font-size: 11px;
            font-weight: 800;
            border-radius: 9999px;
          ">${rank}</span>
          <span style="font-size: 11px; font-weight: 600; color: #f1f5f9; padding-right: 2px;">
            ${escapeHtml(shortTitle)}
          </span>
          <span style="display: inline-flex; align-items: center; gap: 3px; font-size: 9px; color: #00e5ff; font-weight: bold; background: rgba(0,229,255,0.12); padding: 1px 5px; border-radius: 4px;">
            <span style="width: 6px; height: 6px; border-radius: 9999px; background: ${bortleMeta.swatchHex}; ${dotBorder} display: inline-block;"></span>
            ${escapeHtml(bortleShort)}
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
        zIndex: isSelected ? 300 : Math.max(10, 200 - index),
      });

      // 마커 클릭 시 인포윈도우 오픈
      window.naver.maps.Event.addListener(marker, "click", () => {
        onSelectStayRef.current?.(stay);

        const imgUrl = stay.firstImage || stay.firstimage || "";
        const imgTag = imgUrl
          ? `<div style="position: relative; width: 100%;">
              <img src="${escapeHtml(imgUrl)}" referrerpolicy="no-referrer" onerror="this.style.display='none'; if (this.nextElementSibling) this.nextElementSibling.style.display='flex';" style="width: 100%; height: 110px; object-fit: cover; border-radius: 8px 8px 0 0; display: block;" alt="${escapeHtml(stay.title)}" />
              <div style="display: none; width: 100%; height: 70px; background: #1e293b; align-items: center; justify-content: center; color: #64748b; font-size: 11px;">사진 정보 없음</div>
            </div>`
          : `<div style="width: 100%; height: 70px; background: #1e293b; display: flex; align-items: center; justify-content: center; color: #64748b; font-size: 11px;">사진 정보 없음</div>`;

        const naverSearchUrl =
          stay.naverMapUrl && stay.naverMapUrl.startsWith("https://")
            ? stay.naverMapUrl
            : `https://map.naver.com/p/search/${encodeURIComponent(stay.title)}`;

        const bortleDesc = formatBortleDescription(stay);
        const metricBadges: string[] = [];
        if (stay.skyScore !== null && stay.skyScore !== undefined) {
          metricBadges.push(`밤하늘 ${Math.round(stay.skyScore)}점`);
        }
        if (isValidLpValue(stay.lpValue)) {
          metricBadges.push(`광공해 ${stay.lpValue}/15`);
        }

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
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 4px;">
                <span style="display: inline-flex; align-items: center; gap: 4px; font-size: 10px; color: #00e5ff; font-weight: bold; background: rgba(0,229,255,0.15); padding: 2px 6px; border-radius: 4px; max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                  <span style="width: 6px; height: 6px; border-radius: 9999px; background: ${bortleMeta.swatchHex}; ${dotBorder} flex-shrink: 0;"></span>
                  ${escapeHtml(bortleShort)}
                </span>
                ${
                  stay.distanceKm !== undefined
                    ? `<span style="font-size: 11px; color: #94a3b8; white-space: nowrap;">중심에서 ${stay.distanceKm}km</span>`
                    : ""
                }
              </div>
              <p style="font-size: 10px; color: #94a3b8; margin: 0 0 6px 0; line-height: 1.35;">${escapeHtml(bortleDesc)}${metricBadges.length > 0 ? ` · ${escapeHtml(metricBadges.join(" · "))}` : ""}</p>
              <h4 style="font-size: 14px; font-weight: bold; margin: 0 0 4px 0; color: #f8fafc;">${escapeHtml(stay.title)}</h4>
              <p style="font-size: 11px; color: #cbd5e1; margin: 0 0 6px 0; line-height: 1.4;">${escapeHtml(stay.addr1)}</p>
              ${
                stay.tel
                  ? `<p style="font-size: 11px; color: #38bdf8; margin: 0 0 10px 0;">📞 <a href="tel:${escapeHtml(stay.tel)}" style="color: #38bdf8; text-decoration: none;">${escapeHtml(stay.tel)}</a></p>`
                  : ""
              }
              <div style="display: flex; gap: 6px;">
                <a href="${escapeHtml(naverSearchUrl)}" target="_blank" rel="noreferrer" style="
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
  }, [stays, mapReady, selectedStayId]);

  // 숨김(상세/목록 화면)에서 지도로 복귀할 때 이전 위치·줌·레이어 복원
  const wasVisibleRef = useRef<boolean>(isVisible);
  useEffect(() => {
    const wasVisible = wasVisibleRef.current;
    wasVisibleRef.current = isVisible;
    if (!mapReady || !isVisible || wasVisible) return;
    const map = mapInstanceRef.current;
    if (!map || !window.naver?.maps) return;

    const savedCenter = { ...currentCenterRef.current };
    const savedZoom = currentZoomRef.current;

    const rafId = window.requestAnimationFrame(() => {
      if (!mapInstanceRef.current || !isVisibleRef.current) return;
      const el = mapElementRef.current;
      beginMapProgrammaticMove();
      if (el && el.offsetWidth > 0 && el.offsetHeight > 0) {
        mapInstanceRef.current.autoResize?.();
      }
      const targetPos = new window.naver.maps.LatLng(savedCenter.lat, savedCenter.lng);
      mapInstanceRef.current.setCenter?.(targetPos);
      mapInstanceRef.current.setZoom?.(savedZoom);
      getLayerHub().updateAllViewports();
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [isVisible, mapReady, getLayerHub]);

  // 서버 최신 구름 타일(/api/assets/satellite/latest) 또는 단일 이미지 동기화
  useEffect(() => {
    const cloudLayer = getLayerHub().getLayer("cloud") as DynamicTileListLayer | undefined;
    if (!cloudLayer) return;

    if (cloudTiles && cloudTiles.length > 0) {
      cloudLayer.setTiles(
        cloudTiles.map((t) => ({
          key: t.assetKey,
          url: t.url,
          bounds: t.bounds,
        }))
      );
    } else if (cloudImageUrl) {
      cloudLayer.setTiles([
        {
          key: "cloud-single",
          url: cloudImageUrl,
          bounds: cloudBounds || { south: 20.0, north: 50.0, west: 100.0, east: 150.0 },
        },
      ]);
    }
  }, [cloudTiles, cloudImageUrl, cloudBounds, getLayerHub]);

  // 지도 SDK 초기화
  useEffect(() => {
    if (!clientId) {
      setLoading(false);
      setError("네이버 지도 API Client ID (ncpKeyId)가 설정되지 않았습니다.");
      return;
    }

    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let idleListener: any = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let centerChangedListener: any = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let zoomChangedListener: any = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let resizeListener: any = null;
    let initTimer: number | null = null;

    setLoading(true);
    setError(null);

    loadNaverMapScript(clientId)
      .then(() => {
        if (cancelled || !mapElementRef.current || !window.naver?.maps) return;

        // 기존 인스턴스가 남아있다면 먼저 정리해 컨트롤 중복 생성 방지
        if (mapInstanceRef.current) {
          mapInstanceRef.current.destroy?.();
          mapInstanceRef.current = null;
        }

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
        setMapReady(true);

        // 독립 분리된 레이어 관리자 허브에 지도 연결 및 초기화
        const hub = getLayerHub();
        hub.setMap(map);

        // 드래그/줌 도중 화면을 벗어나더라도 최신 위치·줌을 즉시 보존
        centerChangedListener = window.naver.maps.Event.addListener(map, "center_changed", () => {
          if (!isVisibleRef.current) return;
          const c = map.getCenter();
          if (c) {
            currentCenterRef.current = { lat: c.lat(), lng: c.lng() };
          }
        });
        zoomChangedListener = window.naver.maps.Event.addListener(map, "zoom_changed", () => {
          if (!isVisibleRef.current) return;
          const z = map.getZoom();
          if (typeof z === "number" && Number.isFinite(z)) {
            currentZoomRef.current = z;
          }
        });

        // 지도 이동 완료(idle) 시 오버레이 레이어 뷰포트만 갱신하고 숙소 목록은 자동 초기화하지 않음
        hasInitialIdleRef.current = false;
        idleListener = window.naver.maps.Event.addListener(map, "idle", () => {
          if (!isVisibleRef.current) return;
          updateViewportAssets();
          getLayerHub().updateAllViewports();

          const c = map.getCenter();
          const z = map.getZoom();
          const lat = c.lat();
          const lng = c.lng();
          reportViewport();
          if (!hasInitialIdleRef.current) {
            hasInitialIdleRef.current = true;
            setMapInitialSnapshot({ lat, lng, zoom: z });
          } else {
            notifyMapUserIdle({ lat, lng, zoom: z });
          }
          onCenterChangeRef.current?.({ lat, lng });
          onZoomChangeRef.current?.(z);
        });

        // 창 크기 조절 대응 (숨김 상태에서는 0x0 리사이즈 방지)
        resizeListener = window.naver.maps.Event.addDOMListener(window, "resize", () => {
          if (!isVisibleRef.current) return;
          const el = mapElementRef.current;
          if (el && el.offsetWidth > 0 && el.offsetHeight > 0) {
            map.autoResize();
          }
        });

        initTimer = window.setTimeout(() => {
          if (cancelled || !mapInstanceRef.current || !isVisibleRef.current) return;
          map.autoResize();
          updateViewportAssets();
          getLayerHub().updateAllViewports();
          reportViewport();
        }, 150);

        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("Naver Map init error:", err);
        setError(err.message || "지도를 불러오는 중 오류가 발생했습니다.");
        setLoading(false);
      });

    return () => {
      cancelled = true;
      setMapReady(false);
      if (initTimer !== null) {
        window.clearTimeout(initTimer);
      }
      layersAbortRef.current?.abort();
      if (idleListener && window.naver?.maps) {
        window.naver.maps.Event.removeListener(idleListener);
      }
      if (centerChangedListener && window.naver?.maps) {
        window.naver.maps.Event.removeListener(centerChangedListener);
      }
      if (zoomChangedListener && window.naver?.maps) {
        window.naver.maps.Event.removeListener(zoomChangedListener);
      }
      if (resizeListener && window.naver?.maps) {
        window.naver.maps.Event.removeListener(resizeListener);
      }
      if (infoWindowRef.current) {
        infoWindowRef.current.close();
        infoWindowRef.current = null;
      }
      markersRef.current.forEach((m) => m.setMap(null));
      markersRef.current = [];
      layerHubRef.current?.detachMap();
      if (mapInstanceRef.current) {
        mapInstanceRef.current.destroy?.();
        mapInstanceRef.current = null;
      }
    };
  }, [clientId]);

  // 오버레이 On/Off 토글 및 레이어 종류 변경 반영 (지도 재생성 없이 레이어 가시성만 전환)
  useEffect(() => {
    const hub = getLayerHub();
    const isViirsVisible = showOverlay && (overlayType === "viirs" || overlayType === "both");
    const isNasaVisible = showOverlay && (overlayType === "nasa" || overlayType === "both");
    hub.setLayerVisibility("viirs", isViirsVisible);
    hub.setLayerVisibility("viirs_manifest_fallback", isViirsVisible);
    hub.setLayerVisibility("nasa", isNasaVisible);
    hub.setLayerVisibility("cloud", showCloudOverlay);
  }, [showOverlay, overlayType, showCloudOverlay, getLayerHub]);

  // 투명도 슬라이더 변경 시: 모든 등록 레이어의 투명도 일괄 갱신 (리로드 및 깜빡임 없음)
  useEffect(() => {
    const hub = getLayerHub();
    hub.setLayerOpacity("viirs", opacity);
    hub.setLayerOpacity("viirs_manifest_fallback", opacity);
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

  // API 키 미설정 또는 SDK 로드 실패 시 MVP 인터랙티브 개념 지도 표시
  if (!clientId || (!loading && error)) {
    return (
      <MockMapCanvas
        stays={MOCK_STAYS}
        spots={MOCK_SPOTS}
        showOverlay={showOverlay}
        opacity={opacity}
        overlayType={overlayType}
        showCloudOverlay={showCloudOverlay}
        cloudOpacity={cloudOpacity}
        mapType={mapType}
        selectedStayId={selectedStayId ?? null}
        onSelectStay={(stay) => onSelectStay?.(stay)}
        onSelectSpot={(spot) => onSelectSpot?.(spot)}
      />
    );
  }

  return (
    <div className="relative w-full h-full">
      <div
        ref={mapElementRef}
        id="naver-map-container"
        className="w-full h-full bg-[#08101c]"
        style={{ width: "100%", height: "100%" }}
      />

      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#08101c]/80 backdrop-blur-sm z-20 text-white">
          <div className="w-10 h-10 border-4 border-cyan-500/20 border-t-cyan-400 rounded-full animate-spin mb-3" />
          <p className="text-sm font-medium text-cyan-300 flex items-center gap-2">
            <Sparkles className="w-4 h-4 animate-bounce" />
            2025 광공해 및 청정 숙박 지도 로딩 중...
          </p>
        </div>
      )}
    </div>
  );
};
