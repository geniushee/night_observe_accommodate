import React from "react";
import type { ObservationSpot, ReviewDraft } from "../../types/mvp";
import { NaverLocationPickerMap } from "../Map/NaverLocationPickerMap";

interface ReviewLocationPageProps {
  clientId: string;
  draft: ReviewDraft;
  spots: ObservationSpot[];
  onChangeDraft: (patch: Partial<ReviewDraft>) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ReviewLocationPage: React.FC<ReviewLocationPageProps> = ({
  clientId,
  draft,
  spots,
  onChangeDraft,
  onConfirm,
  onCancel,
}) => {
  const handleSelectSpot = (spotId: string) => {
    const spot = spots.find((s) => s.id === spotId);
    if (!spot) return;
    onChangeDraft({
      hasLocation: true,
      locationMode: "spot",
      spotId: spot.id,
      locationName: spot.name,
      regionShort: spot.regionShort,
      lat: spot.lat,
      lon: spot.lon,
    });
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 md:px-6 pt-5 md:pt-8 pb-24 md:pb-14">
      <div className="flex md:hidden items-center justify-between mb-4">
        <h1 className="text-lg font-bold text-white">관측 장소 선택</h1>
        <button
          onClick={onCancel}
          className="px-3 py-1.5 rounded-lg bg-[#142033] text-xs text-slate-300 border border-white/10 cursor-pointer"
        >
          닫기
        </button>
      </div>

      <div className="hidden md:block mb-6">
        <p className="text-xs font-semibold text-[#67d7f7]">위치 · 일시 선택</p>
        <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight mt-1">
          어디서, 언제 방문했나요?
        </h1>
        <p className="text-sm text-slate-400 mt-1.5">
          등록된 관측지를 선택하거나 지도에서 좌표를 지정하세요.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[1fr_1.05fr] gap-5 items-start">
        <div className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-2">위치 선택</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeDraft({ hasLocation: true, locationMode: "spot" })}
                className={`py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  draft.locationMode === "spot"
                    ? "bg-[#62d9f7] text-[#07131e]"
                    : "bg-[#142033] text-slate-300 border border-white/[0.08] hover:text-white"
                }`}
              >
                장소 선택
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeDraft({
                    hasLocation: true,
                    locationMode: "coordinate",
                    lat: draft.lat ?? 37.618,
                    lon: draft.lon ?? 128.372,
                  })
                }
                className={`py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  draft.locationMode === "coordinate"
                    ? "bg-[#62d9f7] text-[#07131e]"
                    : "bg-[#142033] text-slate-300 border border-white/[0.08] hover:text-white"
                }`}
              >
                지도 좌표 선택
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">장소명</label>
            {draft.locationMode === "spot" ? (
              <select
                value={draft.spotId}
                onChange={(e) => handleSelectSpot(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b1320] text-sm text-white border border-white/10 focus:outline-none focus:border-[#62d9f7]"
              >
                {spots.map((s) => (
                  <option key={s.id} value={s.id} className="bg-[#0b1320]">
                    {s.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={draft.locationName}
                onChange={(e) => onChangeDraft({ hasLocation: true, locationName: e.target.value })}
                placeholder="관측·방문 장소명을 입력하세요"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b1320] text-sm text-white border border-white/10 focus:outline-none focus:border-[#62d9f7]"
              />
            )}
            {draft.locationMode === "coordinate" && draft.lat !== null && draft.lon !== null && (
              <p className="text-[11px] text-[#67d7f7] mt-1.5 font-mono">
                선택 좌표: {draft.lat.toFixed(4)}, {draft.lon.toFixed(4)}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-1 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">시작 날짜</label>
              <input
                type="date"
                value={draft.observedStartDate}
                onChange={(e) => onChangeDraft({ observedStartDate: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b1320] text-sm text-white border border-white/10 focus:outline-none focus:border-[#62d9f7]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">시작 시각 · KST</label>
              <input
                type="time"
                value={draft.observedStartTime}
                onChange={(e) => onChangeDraft({ observedStartTime: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b1320] text-sm text-white border border-white/10 focus:outline-none focus:border-[#62d9f7]"
              />
            </div>
          </div>
        </div>

        <div className="p-4 md:p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-4">
          <NaverLocationPickerMap
            clientId={clientId}
            lat={draft.lat ?? 37.618}
            lon={draft.lon ?? 128.372}
            markerLabel={draft.locationName || "선택한 위치"}
            onChangePosition={({ lat, lon }) =>
              onChangeDraft({
                hasLocation: true,
                locationMode: "coordinate",
                lat,
                lon,
              })
            }
            heightClass="h-64 md:h-72"
          />

          <button
            onClick={onConfirm}
            className="w-full py-3 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-sm font-bold transition cursor-pointer"
          >
            이 장소 사용
          </button>
        </div>
      </div>
    </div>
  );
};
