import os
import math
import json
import numpy as np
from PIL import Image

def process_east_asia():
    print("[1/4] 아시아 광공해 원본 로드 중...")
    asia_path = "assets/asia2025.png"
    Image.MAX_IMAGE_PIXELS = None
    src_img = Image.open(asia_path)
    print(f"  - 원본 크기: {src_img.size}, 모드: {src_img.mode}")

    # 원본 좌표계: Plate Carrée (EPSG:4326)
    # 범위: 위도 5.0°N ~ 75.0°N, 경도 60.0°E ~ 180.0°E
    AS_LAT_MIN, AS_LAT_MAX = 5.0, 75.0
    AS_LON_MIN, AS_LON_MAX = 60.0, 180.0
    SRC_PPD = 120.0  # pixels per degree

    # 동아시아 및 아시아 전역 커버 범위
    # 위도: 5.0°N ~ 70.0°N (70°N 이상은 극지방 왜곡 방지 및 실제 주거지 범위 고려)
    # 경도: 60.0°E ~ 160.0°E (중국, 몽골, 한국, 일본, 대만, 동남아, 인도 등 전역)
    # 만약 원본 전체 180°E까지 원한다면 180.0까지 확장 가능
    LAT_MIN, LAT_MAX = 5.0, 72.0
    LON_MIN, LON_MAX = 60.0, 160.0

    # 목표 출력 해상도 (웹 최적화: 30 pixels per degree -> 가로 3000px, 세로 약 2800px)
    TARGET_PPD = 30.0
    out_width = int(round((LON_MAX - LON_MIN) * TARGET_PPD))  # 3000 px

    # Web Mercator 변환
    def lat_to_merc(lat_deg):
        r = math.radians(lat_deg)
        return math.log(math.tan(math.pi / 4.0 + r / 2.0))

    def merc_to_lat(merc):
        return math.degrees(2.0 * math.atan(math.exp(merc)) - math.pi / 2.0)

    y_merc_min = lat_to_merc(LAT_MIN)
    y_merc_max = lat_to_merc(LAT_MAX)

    # Mercator 비선형성 반영 세로 해상도 계산
    out_height = int(round(out_width * (y_merc_max - y_merc_min) / math.radians(LON_MAX - LON_MIN)))
    print(f"[2/4] Web Mercator 투영 변환 및 리샘플링 ({out_width}x{out_height})...")

    v_norm = np.linspace(0.0, 1.0, out_height)
    merc_ys = y_merc_max - v_norm * (y_merc_max - y_merc_min)
    lats = np.array([merc_to_lat(my) for my in merc_ys])

    src_y_indices = np.clip(np.round((AS_LAT_MAX - lats) * SRC_PPD).astype(np.int32), 0, src_img.height - 1)
    u_norm = np.linspace(0.0, 1.0, out_width)
    lons = LON_MIN + u_norm * (LON_MAX - LON_MIN)
    src_x_indices = np.clip(np.round((lons - AS_LON_MIN) * SRC_PPD).astype(np.int32), 0, src_img.width - 1)

    min_sx, max_sx = src_x_indices.min(), src_x_indices.max()
    min_sy, max_sy = src_y_indices.min(), src_y_indices.max()
    crop_p = src_img.crop((min_sx, min_sy, max_sx + 1, max_sy + 1))
    crop_arr = np.array(crop_p)

    rel_y = src_y_indices - min_sy
    rel_x = src_x_indices - min_sx
    warped_p = crop_arr[np.ix_(rel_y, rel_x)]

    print("[3/4] 알파 채널(투명도) 최적화...")
    palette = src_img.getpalette()
    palette_rgb = [palette[i:i+3] for i in range(0, len(palette), 3)]

    rgba_img = np.zeros((out_height, out_width, 4), dtype=np.uint8)

    for idx in range(256):
        mask = (warped_p == idx)
        if not np.any(mask):
            continue
        rgb = palette_rgb[idx] if idx < len(palette_rgb) else [0, 0, 0]

        if idx == 0:
            alpha = 30   # 경계선
        elif idx == 1:
            alpha = 0    # 자연 밤하늘 / 칠흑 (완전 투명화)
        elif idx == 2:
            alpha = 75   # 극미세 광공해
        elif idx == 3:
            alpha = 120
        else:
            alpha = 180  # 주요 광공해 불빛 (반투명)

        rgba_img[mask, 0] = rgb[0]
        rgba_img[mask, 1] = rgb[1]
        rgba_img[mask, 2] = rgb[2]
        rgba_img[mask, 3] = alpha

    output_png = "public/assets/east_asia_lp2025.png"
    out_pil = Image.fromarray(rgba_img, mode="RGBA")
    out_pil.save(output_png, format="PNG", optimize=True)

    meta = {
        "title": "East Asia Light Pollution 2025 (VIIRS)",
        "source": "David J. Lorenz (VIIRS 2025)",
        "bounds": {
            "south": LAT_MIN,
            "north": LAT_MAX,
            "west": LON_MIN,
            "east": LON_MAX
        },
        "width": out_width,
        "height": out_height
    }
    output_meta = "public/assets/east_asia_lp2025_meta.json"
    with open(output_meta, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)

    print(f"[4/4] 완료!")
    print(f"  - 이미지: {output_png} ({out_width}x{out_height}, {os.path.getsize(output_png)/1024/1024:.2f} MB)")
    print(f"  - 메타데이터: {output_meta}")

if __name__ == "__main__":
    process_east_asia()
