/**
 * Map Layer Manager
 * 네이버 지도(v3)의 지상 래스터 오버레이(GroundOverlay 및 10° 타일셋)를
 * 독립적으로 등록, 갱신, 가시성/투명도 제어, 캐싱할 수 있는 통합 관리자 모듈
 */

export interface LayerBounds {
  south: number;
  north: number;
  west: number;
  east: number;
}

export interface MapLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  init: (map: any) => void;
  updateViewport: (map: any) => void;
  setOpacity: (opacity: number) => void;
  setVisible: (visible: boolean, map?: any) => void;
  destroy: () => void;
}

/**
 * 1. 단일 이미지 GroundOverlay 레이어 관리 클래스
 * (예: NASA 2025 Black Marble 위성 불빛 등)
 */
export class SingleGroundOverlayLayer implements MapLayer {
  id: string;
  name: string;
  url: string;
  bounds: LayerBounds;
  visible: boolean;
  opacity: number;
  private overlay: any = null;
  private map: any = null;

  constructor(options: {
    id: string;
    name: string;
    url: string;
    bounds: LayerBounds;
    visible?: boolean;
    opacity?: number;
  }) {
    this.id = options.id;
    this.name = options.name;
    this.url = options.url;
    this.bounds = options.bounds;
    this.visible = options.visible ?? false;
    this.opacity = options.opacity ?? 0.85;
  }

  init(map: any) {
    if (!map || !window.naver?.maps) return;
    this.map = map;
    if (!this.url) return;

    if (!this.overlay) {
      const latLngBounds = new window.naver.maps.LatLngBounds(
        new window.naver.maps.LatLng(this.bounds.south, this.bounds.west),
        new window.naver.maps.LatLng(this.bounds.north, this.bounds.east)
      );

      this.overlay = new window.naver.maps.GroundOverlay(
        this.url,
        latLngBounds,
        {
          opacity: this.opacity,
          clickable: false,
        }
      );
    }

    if (this.visible) {
      this.overlay.setMap(map);
    } else {
      this.overlay.setMap(null);
    }
  }

  updateViewport(map: any) {
    const targetMap = map || this.map;
    if (!this.overlay && targetMap) {
      this.init(targetMap);
    }
    if (this.visible && this.overlay && targetMap && this.overlay.getMap() !== targetMap) {
      this.overlay.setMap(targetMap);
    }
  }

  setOpacity(opacity: number) {
    this.opacity = opacity;
    if (this.overlay) {
      this.overlay.setOpacity(opacity);
    }
  }

  setVisible(visible: boolean, map?: any) {
    this.visible = visible;
    const targetMap = map || this.map;
    if (!this.overlay && targetMap) {
      this.init(targetMap);
    }
    if (this.overlay) {
      this.overlay.setMap(visible ? targetMap : null);
    }
  }

  setUrl(url: string, bounds?: LayerBounds) {
    this.url = url;
    if (bounds) this.bounds = bounds;
    if (this.overlay) {
      this.overlay.setMap(null);
      this.overlay = null;
    }
    if (this.map && this.visible) {
      this.init(this.map);
    }
  }

  destroy() {
    if (this.overlay) {
      this.overlay.setMap(null);
      this.overlay = null;
    }
    this.map = null;
  }
}

/**
 * 2. 10°x10° 무손실 분할 타일 오버레이 레이어 관리 클래스
 * (David J. Lorenz 2025 광공해 지리 격자 타일)
 */
export class TiledGroundOverlayLayer implements MapLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  private manifestUrl: string;
  private tileBaseUrl: string;
  private manifest: any = null;
  private tileCache: Map<string, any> = new Map();
  private bufferDeg: number;
  private map: any = null;

  constructor(options: {
    id: string;
    name: string;
    manifestUrl: string;
    tileBaseUrl?: string;
    visible?: boolean;
    opacity?: number;
    bufferDeg?: number;
  }) {
    this.id = options.id;
    this.name = options.name;
    this.manifestUrl = options.manifestUrl;
    this.tileBaseUrl = (
      options.tileBaseUrl ||
      options.manifestUrl.substring(0, options.manifestUrl.lastIndexOf("/"))
    ).replace(/\/$/, "");
    this.visible = options.visible ?? true;
    this.opacity = options.opacity ?? 0.85;
    this.bufferDeg = options.bufferDeg ?? 10;
  }

  async init(map: any) {
    this.map = map;
    if (!this.manifest) {
      try {
        const res = await fetch(this.manifestUrl);
        if (!res.ok) return;
        this.manifest = await res.json();
      } catch {
        return;
      }
    }
    if (this.visible && (map || this.map)) {
      this.updateViewport(map || this.map);
    }
  }

  updateViewport(map: any) {
    const targetMap = map || this.map;
    if (!targetMap || !window.naver?.maps || !this.manifest) return;

    if (!this.visible) {
      this.tileCache.forEach((overlay) => {
        if (overlay.getMap() !== null) overlay.setMap(null);
      });
      return;
    }

    const mapBounds = targetMap.getBounds();
    const sw = mapBounds.getSW();
    const ne = mapBounds.getNE();

    // 뷰포트 + 1타일 사전 버퍼 영역
    const vMinLat = Math.min(sw.lat(), ne.lat()) - this.bufferDeg;
    const vMaxLat = Math.max(sw.lat(), ne.lat()) + this.bufferDeg;
    const vMinLon = Math.min(sw.lng(), ne.lng()) - this.bufferDeg;
    const vMaxLon = Math.max(sw.lng(), ne.lng()) + this.bufferDeg;

    // 커버리지(위도 5~75, 경도 60~180) 외부는 타일 미표시
    if (vMaxLat < 5 || vMinLat > 75) {
      this.tileCache.forEach((overlay) => overlay.setMap(null));
      return;
    }

    const step = this.manifest.tileSizeDeg || 10;
    const startLat = Math.max(this.manifest.latMin, Math.floor((vMinLat - 5) / step) * step + 5);
    const endLat = Math.min(this.manifest.latMax - step, Math.floor((vMaxLat - 5) / step) * step + 5);
    const startLon = Math.max(this.manifest.lonMin, Math.floor(vMinLon / step) * step);
    const endLon = Math.min(this.manifest.lonMax - step, Math.floor(vMaxLon / step) * step);

    const neededKeys = new Set<string>();

    for (let lat = startLat; lat <= endLat; lat += step) {
      for (let lon = startLon; lon <= endLon; lon += step) {
        const key = `${lat}_${lon}`;
        const tileInfo = this.manifest.tiles[key];
        if (tileInfo && tileInfo.hasData) {
          neededKeys.add(key);
        }
      }
    }

    // 1. 필요한 타일: 캐시에 있으면 재사용, 없으면 생성
    neededKeys.forEach((key) => {
      let overlay = this.tileCache.get(key);
      if (!overlay) {
        const tileInfo = this.manifest.tiles[key];
        if (!tileInfo) return;
        const [latMin, latMax, lonMin, lonMax] = tileInfo.bounds;
        const tileBounds = new window.naver.maps.LatLngBounds(
          new window.naver.maps.LatLng(latMin, lonMin),
          new window.naver.maps.LatLng(latMax, lonMax)
        );
        overlay = new window.naver.maps.GroundOverlay(
          `${this.tileBaseUrl}/${tileInfo.file}`,
          tileBounds,
          {
            opacity: this.opacity,
            clickable: false,
          }
        );
        this.tileCache.set(key, overlay);
      }

      overlay.setOpacity(this.opacity);
      if (overlay.getMap() !== targetMap) {
        overlay.setMap(targetMap);
      }
    });

    // 2. 버퍼 밖으로 벗어난 타일: 메모리에서 삭제하지 않고 지도 표시만 해제(setMap(null))
    this.tileCache.forEach((overlay, key) => {
      if (!neededKeys.has(key)) {
        if (overlay.getMap() !== null) {
          overlay.setMap(null);
        }
      }
    });
  }

  setOpacity(opacity: number) {
    this.opacity = opacity;
    this.tileCache.forEach((overlay) => {
      overlay.setOpacity(opacity);
    });
  }

  setVisible(visible: boolean, map?: any) {
    this.visible = visible;
    const targetMap = map || this.map;
    if (visible) {
      if (!this.manifest && targetMap) {
        this.init(targetMap);
      } else if (targetMap) {
        this.updateViewport(targetMap);
      }
    } else {
      this.tileCache.forEach((overlay) => {
        if (overlay.getMap() !== null) overlay.setMap(null);
      });
    }
  }

  destroy() {
    this.tileCache.forEach((overlay) => {
      overlay.setMap(null);
    });
    this.tileCache.clear();
    this.manifest = null;
    this.map = null;
  }
}

export interface DynamicTileDescriptor {
  key: string;
  url: string;
  bounds: LayerBounds;
}

/**
 * 2-1. API 응답 타일 배열 기반 동적 오버레이 레이어 관리 클래스
 * (/api/assets/light-pollution/tiles, /api/assets/viirs/latest, /api/assets/satellite/latest 공용)
 */
export class DynamicTileListLayer implements MapLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  private tiles: DynamicTileDescriptor[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private overlayCache: Map<string, any> = new Map();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private map: any = null;

  constructor(options: {
    id: string;
    name: string;
    visible?: boolean;
    opacity?: number;
  }) {
    this.id = options.id;
    this.name = options.name;
    this.visible = options.visible ?? false;
    this.opacity = options.opacity ?? 0.85;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  init(map: any) {
    this.map = map;
    this.syncOverlays();
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  updateViewport(map: any) {
    if (map) this.map = map;
    this.syncOverlays();
  }

  setTiles(tiles: DynamicTileDescriptor[]) {
    this.tiles = tiles;
    this.syncOverlays();
  }

  private syncOverlays() {
    if (!this.map || !window.naver?.maps) return;

    if (!this.visible) {
      this.overlayCache.forEach((overlay) => {
        if (overlay.getMap() !== null) overlay.setMap(null);
      });
      return;
    }

    const activeKeys = new Set<string>();

    this.tiles.forEach((tile) => {
      if (!tile.url) return;
      const cacheKey = `${tile.key}::${tile.url}`;
      activeKeys.add(cacheKey);

      let overlay = this.overlayCache.get(cacheKey);
      if (!overlay) {
        const latLngBounds = new window.naver.maps.LatLngBounds(
          new window.naver.maps.LatLng(tile.bounds.south, tile.bounds.west),
          new window.naver.maps.LatLng(tile.bounds.north, tile.bounds.east)
        );
        overlay = new window.naver.maps.GroundOverlay(tile.url, latLngBounds, {
          opacity: this.opacity,
          clickable: false,
        });
        this.overlayCache.set(cacheKey, overlay);
      }

      overlay.setOpacity(this.opacity);
      if (overlay.getMap() !== this.map) {
        overlay.setMap(this.map);
      }
    });

    // 현재 타일 목록에 없는 오버레이는 지도에서 제거하고 캐시 정리
    this.overlayCache.forEach((overlay, key) => {
      if (!activeKeys.has(key)) {
        overlay.setMap(null);
        this.overlayCache.delete(key);
      }
    });
  }

  setOpacity(opacity: number) {
    this.opacity = opacity;
    this.overlayCache.forEach((overlay) => {
      overlay.setOpacity(opacity);
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setVisible(visible: boolean, map?: any) {
    this.visible = visible;
    if (map !== undefined) this.map = map;
    this.syncOverlays();
  }

  destroy() {
    this.overlayCache.forEach((overlay) => {
      overlay.setMap(null);
    });
    this.overlayCache.clear();
    this.tiles = [];
    this.map = null;
  }
}

/**
 * 3. 통합 레이어 허브 (MapLayerHub)
 * 지도에 올라가는 여러 오버레이 레이어들을 중앙에서 일괄 통제
 */
export class MapLayerHub {
  private layers: Map<string, MapLayer> = new Map();
  private map: any = null;

  setMap(map: any) {
    this.map = map;
    this.layers.forEach((layer) => {
      layer.init(map);
      if (layer.visible) {
        layer.setVisible(true, map);
      }
    });
  }

  detachMap() {
    this.layers.forEach((layer) => {
      layer.setVisible(false, null);
    });
    this.map = null;
  }

  registerLayer(layer: MapLayer) {
    this.layers.set(layer.id, layer);
    if (this.map) {
      layer.init(this.map);
      if (layer.visible) {
        layer.setVisible(true, this.map);
      }
    }
  }

  getLayer(id: string): MapLayer | undefined {
    return this.layers.get(id);
  }

  updateAllViewports() {
    if (!this.map) return;
    this.layers.forEach((layer) => {
      if (layer.visible) {
        layer.updateViewport(this.map);
      }
    });
  }

  setLayerVisibility(id: string, visible: boolean) {
    const layer = this.layers.get(id);
    if (layer) {
      layer.setVisible(visible, this.map);
    }
  }

  setLayerOpacity(id: string, opacity: number) {
    const layer = this.layers.get(id);
    if (layer) {
      layer.setOpacity(opacity);
    }
  }

  destroyAll() {
    this.layers.forEach((layer) => layer.destroy());
    this.layers.clear();
    this.map = null;
  }
}
