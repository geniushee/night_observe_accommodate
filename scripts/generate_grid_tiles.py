import os
import math
import json
import time
import numpy as np
from PIL import Image

def generate_tiles():
    print("[1/3] 아시아 광공해 원본(asia2025.png) 로드...")
    asia_path = "assets/asia2025.png"
    if not os.path.exists(asia_path):
        raise FileNotFoundError(f"원본 파일을 찾을 수 없습니다: {asia_path}")

    Image.MAX_IMAGE_PIXELS = None
    src_img = Image.open(asia_path)
    print(f"  - 원본 크기: {src_img.size}, 모드: {src_img.mode}")

    palette = src_img.getpalette()
    palette_rgb = [palette[i:i+3] for i in range(0, 16*3, 3)]

    AS_LAT_MIN, AS_LAT_MAX = 5.0, 75.0
    AS_LON_MIN, AS_LON_MAX = 60.0, 180.0
    PPD = 120.0  # 100% 원본 무손실 120 pixels/degree

    out_dir = "public/assets/tiles"
    os.makedirs(out_dir, exist_ok=True)

    def lat_to_merc(lat_deg):
        r = math.radians(lat_deg)
        return math.log(math.tan(math.pi / 4.0 + r / 2.0))

    def merc_to_lat(merc):
        return math.degrees(2.0 * math.atan(math.exp(merc)) - math.pi / 2.0)

    # 10도 단위 격자
    TILE_SIZE = 10
    lat_steps = list(range(5, 75, TILE_SIZE))       # 5, 15, 25, 35, 45, 55, 65 (7개)
    lon_steps = list(range(60, 180, TILE_SIZE))     # 60, 70, ..., 170 (12개)
    total_tiles = len(lat_steps) * len(lon_steps)  # 84개

    print(f"[2/3] 10°x10° 무손실 타일 분할 시작 (총 {total_tiles}개 타일)...")
    manifest = {
        "tileSizeDeg": TILE_SIZE,
        "latMin": 5,
        "latMax": 75,
        "lonMin": 60,
        "lonMax": 180,
        "ppd": PPD,
        "tiles": {}
    }

    start_time = time.time()
    generated_count = 0
    empty_count = 0

    for lat_min in lat_steps:
        lat_max = lat_min + TILE_SIZE
        y_merc_min = lat_to_merc(lat_min)
        y_merc_max = lat_to_merc(lat_max)

        # Web Mercator 비선형성에 맞춘 세로 픽셀 높이
        out_width = int(round(TILE_SIZE * PPD))  # 1200 px
        out_height = int(round(out_width * (y_merc_max - y_merc_min) / math.radians(TILE_SIZE)))

        v_norm = np.linspace(0.0, 1.0, out_height)
        merc_ys = y_merc_max - v_norm * (y_merc_max - y_merc_min)
        lats = np.array([merc_to_lat(my) for my in merc_ys])
        src_y_indices = np.clip(np.round((AS_LAT_MAX - lats) * PPD).astype(np.int32), 0, src_img.height - 1)
        min_sy, max_sy = src_y_indices.min(), src_y_indices.max()
        rel_y = src_y_indices - min_sy

        for lon_min in lon_steps:
            lon_max = lon_min + TILE_SIZE
            tile_key = f"{lat_min}_{lon_min}"

            # 경도 샘플링
            u_norm = np.linspace(0.0, 1.0, out_width)
            lons = lon_min + u_norm * TILE_SIZE
            src_x_indices = np.clip(np.round((lons - AS_LON_MIN) * PPD).astype(np.int32), 0, src_img.width - 1)
            min_sx, max_sx = src_x_indices.min(), src_x_indices.max()
            rel_x = src_x_indices - min_sx

            # 원본 이미지에서 해당 타일 구역 크롭
            crop_p = src_img.crop((min_sx, min_sy, max_sx + 1, max_sy + 1))
            crop_arr = np.array(crop_p)

            # 광공해(인덱스 >= 2) 존재 여부 검사
            max_idx = crop_arr.max()
            if max_idx < 2:
                # 광공해가 아예 없는 순수 자연 밤하늘 또는 바다
                manifest["tiles"][tile_key] = {
                    "hasData": False,
                    "bounds": [lat_min, lat_max, lon_min, lon_max]
                }
                empty_count += 1
                continue

            # Web Mercator 투영 리샘플링
            warped_p = crop_arr[np.ix_(rel_y, rel_x)]

            # RGBA 알파 채널 생성
            rgba_img = np.zeros((out_height, out_width, 4), dtype=np.uint8)
            for idx in range(16):
                mask = (warped_p == idx)
                if not np.any(mask):
                    continue
                rgb = palette_rgb[idx]
                if idx == 0:
                    alpha = 30   # 경계선
                elif idx == 1:
                    alpha = 0    # 자연 밤하늘 / 투명
                elif idx == 2:
                    alpha = 75   # 극미세 광공해
                elif idx == 3:
                    alpha = 120  # 미세 광공해
                else:
                    alpha = 180  # 주요 광공해

                rgba_img[mask, 0] = rgb[0]
                rgba_img[mask, 1] = rgb[1]
                rgba_img[mask, 2] = rgb[2]
                rgba_img[mask, 3] = alpha

            tile_filename = f"tile_{tile_key}.png"
            tile_path = os.path.join(out_dir, tile_filename)

            out_pil = Image.fromarray(rgba_img, mode="RGBA")
            out_pil.save(tile_path, format="PNG", optimize=True)

            file_size_kb = os.path.getsize(tile_path) / 1024
            manifest["tiles"][tile_key] = {
                "hasData": True,
                "file": tile_filename,
                "bounds": [lat_min, lat_max, lon_min, lon_max],
                "width": out_width,
                "height": out_height,
                "sizeKb": round(file_size_kb, 1)
            }
            generated_count += 1
            print(f"  [생성 {generated_count:2d}] {tile_key} ({out_width}x{out_height}, {file_size_kb:.1f} KB)")

    print(f"[3/3] 매니페스트 저장 중...")
    manifest_path = os.path.join(out_dir, "tiles_manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)

    elapsed = time.time() - start_time
    print(f"\n==========================================")
    print(f"타일 생성 완료! 소요 시간: {elapsed:.1f}초")
    print(f"  - 생성된 타일: {generated_count}개")
    print(f"  - 빈 타일(광공해 0): {empty_count}개")
    print(f"  - 매니페스트: {manifest_path}")
    print(f"==========================================")

if __name__ == "__main__":
    generate_tiles()
