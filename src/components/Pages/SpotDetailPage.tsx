import React from "react";
import {
  OBSERVATION_CATEGORY_LABELS,
  type ObservationItem,
  type ObservationSpot,
} from "../../types/mvp";
import { formatUtcToKst } from "../../utils/api";
import { renderSimpleMarkdown } from "../../utils/markdownLite";
import { ExternalLink } from "lucide-react";

interface SpotDetailPageProps {
  spot: ObservationSpot;
  observations: ObservationItem[];
  onWriteReviewForSpot: (spot: ObservationSpot) => void;
  onViewNearbyStays: () => void;
  onSelectObservation?: (obs: ObservationItem) => void;
}

export const SpotDetailPage: React.FC<SpotDetailPageProps> = ({
  spot,
  observations,
  onWriteReviewForSpot,
  onViewNearbyStays,
  onSelectObservation,
}) => {
  // 해당 관측지명/지역명 또는 좌표 인근(약 0.25도 이내)의 공개 후기 필터링, 없으면 최신 공개 후기 표시
  const matched = observations.filter((obs) => {
    if (obs.status !== "PUBLISHED") return false;
    const locMatch =
      (obs.locationName && obs.locationName.includes(spot.shortName.replace(" 관측지", ""))) ||
      (obs.regionTag && spot.region.includes(obs.regionTag));
    const coordMatch =
      obs.lat !== null &&
      obs.lat !== undefined &&
      obs.lon !== null &&
      obs.lon !== undefined &&
      Math.abs(obs.lat - spot.lat) <= 0.25 &&
      Math.abs(obs.lon - spot.lon) <= 0.25;
    return Boolean(locMatch || coordMatch);
  });

  const displayList = matched.length > 0 ? matched : observations.filter((o) => o.status === "PUBLISHED").slice(0, 5);
  const isFallbackLatest = matched.length === 0 && displayList.length > 0;

  return (
    <div className="w-full max-w-5xl mx-auto px-4 md:px-6 pt-6 pb-24 md:pb-14">
      <div className="grid grid-cols-1 md:grid-cols-[1fr_320px] gap-6 items-start">
        <div className="space-y-5">
          <div>
            <p className="text-xs font-medium text-[#67d7f7]">관측지 상세</p>
            <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight mt-1">
              {spot.name}
            </h1>
            <p className="text-xs md:text-sm text-slate-400 mt-2">{spot.description}</p>
          </div>

          <section className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08]">
            <h2 className="text-sm font-bold text-white">현장 접근</h2>
            <div className="mt-3 space-y-1.5 text-xs md:text-sm text-slate-300">
              <p>
                {spot.accessInfo.nightAccess}
                <span className="mx-2 text-slate-600">·</span>
                {spot.accessInfo.parking}
              </p>
              <p className="text-slate-400">
                {spot.accessInfo.lightCondition}
                <span className="mx-2 text-slate-600">·</span>
                {spot.accessInfo.lastVerified}
              </p>
            </div>
          </section>

          <section className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">
                {isFallbackLatest ? "최근 등록된 관측 · 여행 후기" : "이 지역 관측 후기"}
              </h2>
              <span className="text-[11px] text-slate-400">{displayList.length}건</span>
            </div>

            {displayList.length === 0 ? (
              <p className="text-xs md:text-sm text-slate-400 mt-3">
                아직 등록된 후기가 없어요. 첫 번째 기록을 남겨보세요.
              </p>
            ) : (
              <div className="mt-3.5 space-y-4">
                {displayList.map((item) => (
                  <article
                    key={item.id}
                    className="p-4 rounded-xl bg-[#131f31] border border-white/[0.06] space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                      <span className="px-2 py-0.5 rounded bg-[#182d46] text-[#7be2fb] font-semibold">
                        {item.category ? OBSERVATION_CATEGORY_LABELS[item.category] : "관측 기록"}
                      </span>
                      <span>{formatUtcToKst(item.observedStartAt)}</span>
                      {item.author?.nickname && (
                        <>
                          <span>·</span>
                          <span className="text-slate-200 font-medium">{item.author.nickname}</span>
                        </>
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-white">{item.title}</h3>

                    {item.media && item.media.length > 0 ? (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {item.media.map((m) => (
                          <img
                            key={m.id}
                            src={m.url}
                            alt={item.title}
                            className="w-full h-28 object-cover rounded-lg border border-white/10"
                          />
                        ))}
                      </div>
                    ) : (
                      item.coverMediaUrl && (
                        <div className="relative w-full sm:w-56 h-32 rounded-lg overflow-hidden border border-white/10">
                          <img
                            src={item.coverMediaUrl}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                          {(item.mediaCount || 0) > 1 && (
                            <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[10px] text-white font-semibold">
                              +{(item.mediaCount || 0) - 1}
                            </span>
                          )}
                        </div>
                      )
                    )}

                    {item.content && renderSimpleMarkdown(item.content)}

                    {onSelectObservation && (
                      <div>
                        <button
                          type="button"
                          onClick={() => onSelectObservation(item)}
                          className="text-xs font-medium text-[#67d7f7] hover:text-[#8be4fb] transition cursor-pointer"
                        >
                          상세 · 사진 전체 보기
                        </button>
                      </div>
                    )}

                    {(item.externalUrl || (item.author?.blogs && item.author.blogs.length > 0)) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {item.externalUrl && (
                          <a
                            href={item.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#16273d] text-[11px] font-semibold text-[#7be2fb] hover:text-white border border-[#67d7f7]/25"
                          >
                            <ExternalLink className="w-3 h-3" />
                            원문 블로그 보기
                          </a>
                        )}
                        {item.author?.blogs?.map((b) => (
                          <a
                            key={b.id}
                            href={b.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0f1826] text-[11px] text-slate-300 hover:text-white border border-white/10"
                          >
                            {b.label}
                          </a>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="p-4 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-3 md:sticky md:top-20">
          <div className="w-full h-52 rounded-xl bg-[#0b1320] border border-white/10 flex flex-col items-center justify-center text-xs text-slate-400 gap-1">
            <span className="font-semibold text-white">{spot.shortName}</span>
            <span>{spot.bortleName}</span>
          </div>

          <button
            type="button"
            onClick={() => onWriteReviewForSpot(spot)}
            className="w-full py-3 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs md:text-sm font-bold transition cursor-pointer"
          >
            이 장소 후기 쓰기
          </button>

          <button
            type="button"
            onClick={onViewNearbyStays}
            className="w-full py-3 rounded-xl bg-[#142033] hover:bg-[#1b2b42] text-slate-200 text-xs md:text-sm font-semibold border border-white/10 transition cursor-pointer"
          >
            주변 숙소 보기
          </button>
        </aside>
      </div>
    </div>
  );
};
