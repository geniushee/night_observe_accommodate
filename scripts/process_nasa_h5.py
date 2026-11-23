import os
import math
import json
import time
import h5py
import numpy as np
from PIL import Image

def lat_to_merc(lat_deg):
    r = math.radians(lat_deg)
    return math.log(math.tan(math.pi / 4.0 + r / 2.0))

def merc_to_lat(merc):
    return math.degrees(2.0 * math.atan(math.exp(merc)) - math.pi / 2.0)

def process_nasa_h5():
    h5_filename = "VNP46A4.A2025001.h30v05.002.2026077004206.h5"
    h5_path = os.path.join("assets", h5_filename)
    if not os.path.exists(h5_path):
        raise FileNotFoundError(f"H5 파일을 찾을 수 없습니다: {h5_path}")

    print(f"[1/4] NASA Black Marble H5 로드 중: {h5_path}")
    t0 = time.time()
    
    with h5py.File(h5_path, "r") as f:
        grid_group = f["HDFEOS/GRIDS/VIIRS_Grid_DNB_2d/Data Fields"]
        # NearNadir_Composite_Snow_Free: 눈과 달빛, 구름 영향이 제거된 최상의 연간 청정 야간 발광량 데이터
        raw_data = grid_group["NearNadir_Composite_Snow_Free"][:]
        lat_arr = grid_group["lat"][:]
        lon_arr = grid_group["lon"][:]

    src_height, src_width = raw_data.shape
    print(f"  - 원본 형상: {src_width}x{src_height}, dtype: {raw_data.dtype}")
    
    LAT_MIN, LAT_MAX = float(lat_arr.min()), float(lat_arr.max())
    LON_MIN, LON_MAX = float(lon_arr.min()), float(lon_arr.max())
    # 타일 경계 정규화 (h30v05 = 30°N~40°N, 120°E~130°E)
    LAT_MIN, LAT_MAX = 30.0, 40.0
    LON_MIN, LON_MAX = 120.0, 130.0
    print(f"  - 좌표 범위: 위도 {LAT_MIN}°N ~ {LAT_MAX}°N, 경도 {LON_MIN}°E ~ {LON_MAX}°E")

    # 결측치 및 이상치 필터링 (NASA fill value: 65535, 음수)
    clean_data = np.nan_to_num(raw_data, nan=0.0)
    clean_data[clean_data < 0.0] = 0.0
    clean_data[clean_data > 65000.0] = 0.0

    print("[2/4] Web Mercator(EPSG:3857) 정밀 투영 변환...")
    # 원본 해상도: 2400 x 2400
    out_width = src_width  # 2400
    y_merc_min = lat_to_merc(LAT_MIN)
    y_merc_max = lat_to_merc(LAT_MAX)
    # Web Mercator 비선형성에 맞춘 세로 픽셀 계산
    out_height = int(round(out_width * (y_merc_max - y_merc_min) / math.radians(LON_MAX - LON_MIN)))
    print(f"  - 변환 목표 해상도: {out_width}x{out_height}")

    # Mercator Y 그리드 샘플링
    v_norm = np.linspace(0.0, 1.0, out_height)
    merc_ys = y_merc_max - v_norm * (y_merc_max - y_merc_min)
    sample_lats = np.array([merc_to_lat(my) for my in merc_ys])
    src_y_indices = np.clip(np.round((LAT_MAX - sample_lats) / (LAT_MAX - LAT_MIN) * (src_height - 1)).astype(np.int32), 0, src_height - 1)

    # Longitude X 그리드 샘플링 (선형)
    src_x_indices = np.clip(np.round(np.linspace(0, src_width - 1, out_width)).astype(np.int32), 0, src_width - 1)

    # 2D 인덱싱으로 고속 리샘플링
    warped_radiance = clean_data[np.ix_(src_y_indices, src_x_indices)]

    print("[3/4] NASA Black Marble 골든 앰버 컬러맵 & 투명 알파 채널 적용...")
    # 실제 발광량: 0.0 ~ 수백 nW/(cm^2*sr)
    # 로그 스케일 적용 (사람의 시각 및 위성 야간 조명 표준)
    # 0.2 nW 이하: 자연 밤하늘 / 칠흑 (완전 투명)
    # 0.2 ~ 5.0 nW: 시골 / 한적한 마을 (은은한 앰버)
    # 5.0 ~ 30.0 nW: 중소도시 / 교외 (따뜻한 황금빛)
    # 30.0 ~ 200+ nW: 대도시 도심 / 주요 고속도로 (눈부신 화이트 골드)
    
    rgba = np.zeros((out_height, out_width, 4), dtype=np.uint8)
    
    # 마스크 분할
    glow_mask = warped_radiance > 0.15
    rad = warped_radiance[glow_mask]

    # 로그 변환으로 다이나믹 레인지 압축
    log_rad = np.log10(rad + 1.0)
    norm = np.clip(log_rad / np.log10(300.0), 0.0, 1.0)  # 0.0 ~ 1.0 정규화

    # 색상 그라데이션 계산 (Black Marble Golden-Amber 팔레트)
    # 낮은 발광: 딥 앰버/오렌지 (200, 100, 20)
    # 중간 발광: 밝은 골드 (255, 190, 50)
    # 높은 발광: 화이트 골드/순백색 (255, 255, 220)
    r = np.clip(180 + norm * 75, 0, 255).astype(np.uint8)
    g = np.clip(80 + (norm ** 0.8) * 175, 0, 255).astype(np.uint8)
    b = np.clip((norm ** 2.2) * 230, 0, 255).astype(np.uint8)

    # 투명도: 빛 세기에 따라 부드럽게 점진 증가 (기저 지도 도로망 투과)
    alpha = np.clip(50 + (norm ** 0.5) * 190, 40, 240).astype(np.uint8)

    rgba[glow_mask, 0] = r
    rgba[glow_mask, 1] = g
    rgba[glow_mask, 2] = b
    rgba[glow_mask, 3] = alpha

    output_dir = "public/assets"
    os.makedirs(output_dir, exist_ok=True)
    out_png_path = os.path.join(output_dir, "nasa_viirs_2025_korea.png")
    out_meta_path = os.path.join(output_dir, "nasa_viirs_2025_korea_meta.json")

    print(f"[4/4] PNG 저장 및 메타데이터 작성 중: {out_png_path}...")
    pil_img = Image.fromarray(rgba, mode="RGBA")
    pil_img.save(out_png_path, format="PNG", optimize=True)

    meta = {
        "title": "NASA VIIRS Black Marble 2025 Annual Nighttime Lights",
        "product": "VNP46A4",
        "granule": h5_filename,
        "tile": "h30v05",
        "bounds": {
            "south": LAT_MIN,
            "north": LAT_MAX,
            "west": LON_MIN,
            "east": LON_MAX
        },
        "width": out_width,
        "height": out_height,
        "resolution": "500m (15 arc-seconds)",
        "unit": "nW/(cm^2*sr)",
        "fileSizeKb": round(os.path.getsize(out_png_path) / 1024, 1)
    }

    with open(out_meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)

    elapsed = time.time() - t0
    print(f"\n==========================================")
    print(f"H5 -> 투명 PNG 변환 완료! (소요 시간: {elapsed:.1f}초)")
    print(f"  - 출력 이미지: {out_png_path} ({out_width}x{out_height}, {meta['fileSizeKb']} KB)")
    print(f"  - 메타데이터: {out_meta_path}")
    print(f"==========================================")

if __name__ == "__main__":
    process_nasa_h5()
