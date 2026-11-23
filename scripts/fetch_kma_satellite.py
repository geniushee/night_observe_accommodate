#!/usr/bin/env python3
"""
기상청 천리안 2A호 (GEO-KOMPSAT-2A / GK2A) 실시간 위성영상 수집 및 전처리 스크립트
- 공공데이터포털 "기상청_위성영상 조회서비스" (SatlitImgInfoService/getInsightSatlit) 연동
- JSON 응답 내 'satImgC-file' 배열/문자열 파싱 지원
- 10분 주기 최신 적외선(ir105) 구름 위성사진 수집
- 네이버 지도(EPSG:3857) 오버레이용 알파 채널(투명도) 마스킹 처리 (지표면/해수면 투명화, 구름만 반투명 화이트/소프트블루 추출)
- 최신본(latest_cloud.png) 및 관측 리뷰용 아카이브(archive/gk2a_*.png) 동시 보관
- 차후 Apache Airflow DAG / Cron 배치 작업으로 즉시 이관 가능하도록 모듈화
"""

import os
import sys
import json
import math
import re
import argparse
from datetime import datetime, timezone, timedelta
import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET

try:
    from PIL import Image, ImageDraw, ImageFilter
    import numpy as np
except ImportError:
    print("Pillow와 numpy가 필요합니다. 'uv run --with pillow --with numpy python scripts/fetch_kma_satellite.py' 형태로 실행하세요.")

# 한반도 영역 (ko) 표준 좌표 바운딩 박스
KO_BOUNDS = {
    "south": 28.0,
    "north": 44.0,
    "west": 120.0,
    "east": 134.0,
}

# 동아시아 영역 (ea) 좌표 바운딩 박스
EA_BOUNDS = {
    "south": 12.0,
    "north": 52.0,
    "west": 105.0,
    "east": 155.0,
}


def load_env_service_key() -> str:
    """루트 .env 파일에서 기상청 인증키 로드"""
    env_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
    if not os.path.exists(env_path):
        return ""

    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line.startswith("#") or not line:
                continue
            if line.startswith("VITE_KMA_SERVICE_KEY="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
            if line.startswith("KMA_SERVICE_KEY="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    return ""


def process_cloud_mask(raw_img: Image.Image, threshold: int = 125) -> Image.Image:
    """
    적외선(IR 10.5µm) 흑백 영상에서 구름 영역만 반투명 화이트/소프트블루로 추출하고
    지표면/해수면(구름 없는 맑은 하늘) 및 외곽 배경(0)은 투명(Alpha=0)으로 마스킹
    """
    img_gray = raw_img.convert("L")
    arr = np.array(img_gray, dtype=np.float32)

    h, w = arr.shape
    rgba = np.zeros((h, w, 4), dtype=np.uint8)

    # 구름 색상: 약간의 천문 야간 블루 틴트가 섞인 소프트 화이트 (RGB: 232, 244, 255)
    rgba[..., 0] = 232
    rgba[..., 1] = 244
    rgba[..., 2] = 255

    # 외곽 우주 배경(0) 및 맑은 지표면(<= threshold)은 완전 투명(0)
    cloud_mask = (arr > threshold)

    # 임계값 초과 구름 밀도에 따라 부드러운 알파 채널 비선형 전이 (최대 투명도 230)
    cloud_intensity = np.clip((arr - threshold) / (255.0 - threshold), 0.0, 1.0)
    alpha = (np.power(cloud_intensity, 1.3) * 230.0).astype(np.uint8)
    rgba[..., 3] = np.where(cloud_mask, alpha, 0)

    result = Image.fromarray(rgba, "RGBA")
    # 경계선 블러를 주어 부드럽게 지도와 블렌딩
    result = result.filter(ImageFilter.GaussianBlur(radius=1.2))
    return result


def generate_mock_satellite_image(area: str = "ko") -> Image.Image:
    """
    API 키가 없거나 오프라인 테스트 시에 사용할 시뮬레이션 구름 레이어 생성
    """
    w, h = 1024, 1024
    np.random.seed(42)
    y, x = np.ogrid[:h, :w]
    cloud_belt = np.sin((x * 0.005 + y * 0.007) * math.pi) * 0.5 + 0.5
    cloud_blobs = np.sin(x * 0.02) * np.cos(y * 0.02) * 0.3
    
    combined = np.clip(cloud_belt * 0.7 + cloud_blobs * 0.3, 0.0, 1.0)
    raw_gray = (combined * 255).astype(np.uint8)
    raw_img = Image.fromarray(raw_gray, "L").filter(ImageFilter.GaussianBlur(radius=30))
    
    return process_cloud_mask(raw_img, threshold=110)


def extract_url_and_time(item_dict: dict) -> tuple[str, str]:
    """
    KMA API item 딕셔너리에서 이미지 URL 및 관측 시간 추출
    기상청 API 필드 'satImgC-file' (배열 또는 문자열) 지원
    """
    # 1. 파일 URL 추출 (기상청 표준 필드명: satImgC-file)
    files = (
        item_dict.get("satImgC-file")
        or item_dict.get("satImgC_file")
        or item_dict.get("file-path")
        or item_dict.get("img-url")
        or item_dict.get("filePath")
    )

    img_url = ""
    if isinstance(files, list):
        for f in files:
            if isinstance(f, str) and (f.startswith("http://") or f.startswith("https://")):
                # .png 파일 우선 채택
                img_url = f
                if f.endswith(".png") and not f.endswith(".srv.png"):
                    break
        if not img_url and len(files) > 0 and isinstance(files[0], str):
            img_url = files[0]
    elif isinstance(files, str):
        img_url = files.strip()

    # 2. 관측 시간 추출
    obs_time_str = str(
        item_dict.get("obs-time")
        or item_dict.get("obsTime")
        or item_dict.get("tm")
        or ""
    )

    # URL 파일명에서 UTC 타임스탬프 역산 (예: gk2a_ami_le1b_ir105_ko020lc_202611220000.png)
    if not obs_time_str and img_url:
        match = re.search(r"(\d{12})\.png", img_url)
        if match:
            utc_str = match.group(1)
            try:
                utc_dt = datetime.strptime(utc_str, "%Y%m%d%H%M").replace(tzinfo=timezone.utc)
                kst_dt = utc_dt.astimezone(timezone(timedelta(hours=9)))
                obs_time_str = kst_dt.strftime("%Y-%m-%d %H:%M KST")
            except Exception:
                obs_time_str = utc_str

    return img_url, obs_time_str


def fetch_direct_from_kma_repository(area: str = "ko", data_type: str = "ir105") -> tuple[bytes, str, str]:
    """
    기상청 공공데이터 API 지연/오류 시 실시간 천리안 2A호 공식 리포지토리에서
    직전 10분 단위 최신 위성 이미지 직접 탐색 및 다운로드 (고가용성 Fallback)
    """
    now = datetime.now(timezone.utc)
    base_minute = (now.minute // 10) * 10
    current_slot = now.replace(minute=base_minute, second=0, microsecond=0)
    area_code = area.upper()

    print(f"[Direct KMA] 최신 10분 주기 위성 슬롯 실시간 탐색 중... ({area_code}, {data_type})")
    for offset_slots in range(0, 12):  # 최근 2시간 범위에서 최신 슬롯 탐색
        slot = current_slot - timedelta(minutes=offset_slots * 10)
        ts = slot.strftime("%Y%m%d%H%M")
        url = f"https://www.weather.go.kr/w/repositary/image/sat/gk2a/{area_code}/gk2a_ami_le1b_{data_type}_{area.lower()}020lc_{ts}.png"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (StarlightStay/1.0)"})
            with urllib.request.urlopen(req, timeout=4) as r:
                data = r.read()
                # 정상 관측 영상은 > 100KB (오류/자리표시 이미지는 ~4KB)
                if len(data) > 100000:
                    kst_str = slot.astimezone(timezone(timedelta(hours=9))).strftime("%Y-%m-%d %H:%M KST")
                    return data, kst_str, url
        except Exception:
            continue

    raise RuntimeError("최신 천리안 2A호 위성 영상을 다운로드할 수 없습니다.")


def fetch_from_kma_api(service_key: str, area: str = "ko", data_type: str = "ir105") -> tuple[bytes, str, str]:
    """
    공공데이터포털 SatlitImgInfoService/getInsightSatlit 호출
    반환: (이미지 바이너리, 관측시간 문자열, 이미지 소스 URL)
    """
    endpoint = "http://apis.data.go.kr/1360000/SatlitImgInfoService/getInsightSatlit"
    now_utc = datetime.now(timezone.utc)
    time_str = now_utc.strftime("%Y%m%d")

    params = {
        "serviceKey": service_key,
        "pageNo": "1",
        "numOfRows": "10",
        "dataType": "JSON",
        "sat": "gk2a",
        "data": data_type,
        "area": area,
        "time": time_str,
    }

    req_url = f"{endpoint}?{urllib.parse.urlencode(params)}"
    print(f"[KMA OpenAPI] 위성 데이터 메타데이터 요청 중... ({area.upper()}, {data_type})")
    
    img_url = ""
    obs_time_str = ""

    try:
        req = urllib.request.Request(req_url, headers={"User-Agent": "StarlightStay-Batch/1.0"})
        with urllib.request.urlopen(req, timeout=8) as resp:
            resp_data = resp.read()

        data = json.loads(resp_data.decode("utf-8"))
        items = (
            data.get("response", {})
            .get("body", {})
            .get("items", {})
            .get("item", [])
        )
        if isinstance(items, dict):
            items = [items]

        if items:
            latest = items[-1]
            img_url, obs_time_str = extract_url_and_time(latest)
    except Exception as e:
        print(f"[KMA OpenAPI] 파싱 중 안내: {e}")

    # OpenAPI 응답에서 URL을 확보하지 못한 경우 (공공데이터포털 지연 등) -> 공식 리포지토리 직접 탐색
    if not img_url:
        print("[안내] OpenAPI 메타데이터 지연으로 천리안 2A호 공식 최신 리포지토리로 직접 연동합니다.")
        return fetch_direct_from_kma_repository(area, data_type)

    print(f"[KMA API] 최신 위성 이미지 다운로드 중: {img_url}")
    img_req = urllib.request.Request(img_url, headers={"User-Agent": "StarlightStay-Batch/1.0"})
    with urllib.request.urlopen(img_req, timeout=15) as img_resp:
        img_bytes = img_resp.read()

    return img_bytes, obs_time_str, img_url


def main():
    parser = argparse.ArgumentParser(description="기상청 천리안 2A호 위성 구름 영상 수집기")
    parser.add_argument("--key", type=str, default="", help="공공데이터포털 서비스키")
    parser.add_argument("--area", type=str, default="ko", choices=["ko", "ea"], help="관측 영역 (ko: 한반도, ea: 동아시아)")
    parser.add_argument("--data", type=str, default="ir105", help="자료 구분 (ir105: 10.5µm 적외선 구름)")
    parser.add_argument("--mock", action="store_true", help="오프라인 테스트용 시뮬레이션 구름 레이어 생성")
    parser.add_argument("--output-dir", type=str, default="public/assets/satellite", help="결과 저장 폴더")
    args = parser.parse_args()

    workspace_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    output_dir = os.path.join(workspace_root, args.output_dir)
    archive_dir = os.path.join(output_dir, "archive")
    os.makedirs(output_dir, exist_ok=True)
    os.makedirs(archive_dir, exist_ok=True)

    service_key = args.key or load_env_service_key()

    bounds = KO_BOUNDS if args.area == "ko" else EA_BOUNDS
    source_url = ""

    if args.mock:
        print("[테스트 모드] 시뮬레이션 위성 구름 레이어를 생성합니다.")
        processed_img = generate_mock_satellite_image(args.area)
        obs_display_time = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d %H:%M KST") + " (시뮬레이션)"
    else:
        try:
            img_bytes, obs_time, source_url = fetch_from_kma_api(service_key, args.area, args.data)
            import io
            raw_img = Image.open(io.BytesIO(img_bytes))
            processed_img = process_cloud_mask(raw_img)
            obs_display_time = obs_time
        except Exception as e:
            print(f"[오류 발생] 위성 데이터 수집 실패: {e}")
            print("[안내] 대체용 시뮬레이션 구름 레이어를 생성합니다.")
            processed_img = generate_mock_satellite_image(args.area)
            obs_display_time = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d %H:%M KST") + " (Fallback)"

    # 1. 최신 이미지 저장 (프론트엔드 실시간 오버레이용)
    latest_png_path = os.path.join(output_dir, "latest_cloud.png")
    processed_img.save(latest_png_path, "PNG", optimize=True)
    print(f"✅ 최신 구름 영상 저장 완료: {latest_png_path} ({processed_img.size[0]}x{processed_img.size[1]} px)")

    # 2. 아카이브 이미지 저장 (차후 관측 리뷰 및 히스토리 조회용)
    # obs_display_time에서 타임스탬프 추출
    clean_ts = re.sub(r"[^0-9]", "", obs_display_time)[:12] or datetime.now(timezone.utc).strftime("%Y%m%d%H%M")
    archive_filename = f"gk2a_{args.area}_{clean_ts}.png"
    archive_png_path = os.path.join(archive_dir, archive_filename)
    processed_img.save(archive_png_path, "PNG", optimize=True)
    print(f"📦 관측 리뷰용 아카이브 저장 완료: {archive_png_path}")

    # 3. 메타데이터 JSON 생성
    meta = {
        "source": "KMA GK2A (천리안 2A호)",
        "channel": f"{args.data} (적외선 10.5µm 야간 구름 관측)",
        "area": args.area,
        "areaName": "한반도 고해상도" if args.area == "ko" else "동아시아",
        "observationTime": obs_display_time,
        "sourceUrl": source_url,
        "bounds": bounds,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "latestImagePath": "/assets/satellite/latest_cloud.png",
        "archiveImagePath": f"/assets/satellite/archive/{archive_filename}",
    }
    meta_path = os.path.join(output_dir, "latest_cloud_meta.json")
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    print(f"📄 메타데이터 저장 완료: {meta_path}")
    print(f"✨ 천리안 2A호 위성 구름 레이어 준비 완료 (관측 시각: {obs_display_time})")


if __name__ == "__main__":
    main()
