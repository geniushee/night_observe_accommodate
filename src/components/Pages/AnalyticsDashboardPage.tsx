import React, { useCallback, useEffect, useState } from "react";
import type {
  AdminDashboardEnvironment,
  AdminDashboardWindow,
  AdminEventsDashboardResponse,
  AuthUser,
} from "../../types/mvp";
import { ApiError, fetchEventsDashboard, formatUtcToKst } from "../../utils/api";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldAlert,
  Users,
} from "lucide-react";

interface AnalyticsDashboardPageProps {
  user: AuthUser | null;
  onGoLogin: () => void;
  onBackToMap: () => void;
}

const WINDOW_OPTIONS: Array<{ value: AdminDashboardWindow; label: string }> = [
  { value: "1h", label: "1시간" },
  { value: "24h", label: "24시간" },
  { value: "7d", label: "7일" },
  { value: "30d", label: "30일" },
];

const ENV_OPTIONS: Array<{ value: AdminDashboardEnvironment; label: string }> = [
  { value: "all", label: "전체 환경" },
  { value: "development", label: "development" },
  { value: "staging", label: "staging" },
  { value: "production", label: "production" },
];

const RECENT_LIMIT = 20;
const AUTO_REFRESH_INTERVAL_MS = 30_000;

function formatJsonSummary(props: Record<string, unknown>): string {
  try {
    const str = JSON.stringify(props);
    return str === "{}" ? "-" : str;
  } catch {
    return "-";
  }
}

export const AnalyticsDashboardPage: React.FC<AnalyticsDashboardPageProps> = ({
  user,
  onGoLogin,
  onBackToMap,
}) => {
  const [timeWindow, setTimeWindow] = useState<AdminDashboardWindow>("24h");
  const [environment, setEnvironment] = useState<AdminDashboardEnvironment>("all");
  const [autoRefresh, setAutoRefresh] = useState<boolean>(false);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  const [data, setData] = useState<AdminEventsDashboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(user && user.role === "ADMIN"));
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState<boolean>(false);
  const [unauthorized, setUnauthorized] = useState<boolean>(false);

  const isAdmin = Boolean(user && user.role === "ADMIN");

  const triggerReload = useCallback(() => {
    setLoading(true);
    setError(null);
    setRefreshTick((t) => t + 1);
  }, []);

  const handleChangeWindow = (next: AdminDashboardWindow) => {
    if (next === timeWindow) return;
    setTimeWindow(next);
    setLoading(true);
    setError(null);
  };

  const handleChangeEnvironment = (next: AdminDashboardEnvironment) => {
    if (next === environment) return;
    setEnvironment(next);
    setLoading(true);
    setError(null);
  };

  useEffect(() => {
    if (!isAdmin) return;

    const controller = new AbortController();
    fetchEventsDashboard(
      { window: timeWindow, environment, recentLimit: RECENT_LIMIT },
      controller.signal
    )
      .then((res) => {
        setData(res);
        setError(null);
        setForbidden(false);
        setUnauthorized(false);
      })
      .catch((err) => {
        if ((err as Error).name === "AbortError") return;
        if (err instanceof ApiError && err.status === 401) {
          setUnauthorized(true);
          return;
        }
        if (err instanceof ApiError && err.status === 403) {
          setForbidden(true);
          return;
        }
        setError(
          err instanceof Error ? err.message : "수집 대시보드 데이터를 불러오지 못했습니다."
        );
      })
      .finally(() => {
        setLoading(false);
      });

    return () => controller.abort();
  }, [isAdmin, timeWindow, environment, refreshTick]);

  useEffect(() => {
    if (!isAdmin || !autoRefresh || forbidden || unauthorized) return;
    const timer = window.setInterval(() => {
      setRefreshTick((t) => t + 1);
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isAdmin, autoRefresh, forbidden, unauthorized]);

  if (!user || unauthorized) {
    return (
      <div className="min-h-[calc(100vh-56px)] flex items-center justify-center px-4 py-10 pb-24 md:pb-10">
        <div className="w-full max-w-md p-6 md:p-8 rounded-2xl bg-[#0f1826] border border-white/[0.08] shadow-2xl text-center space-y-4">
          <p className="text-xs font-semibold text-[#67d7f7]">NOA Event Monitoring</p>
          <h1 className="text-xl font-bold text-white">로그인이 필요합니다</h1>
          <p className="text-xs md:text-sm text-slate-400 leading-relaxed">
            수집 현황 모니터링 대시보드는 관리자 계정으로 로그인한 뒤 이용할 수 있습니다.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={onGoLogin}
              className="flex-1 py-2.5 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs md:text-sm font-bold transition cursor-pointer"
            >
              로그인하기
            </button>
            <button
              type="button"
              onClick={onBackToMap}
              className="flex-1 py-2.5 rounded-xl bg-[#142033] hover:bg-[#1c2d47] text-slate-200 text-xs md:text-sm font-semibold border border-white/10 transition cursor-pointer"
            >
              지도로 돌아가기
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (user.role !== "ADMIN" || forbidden) {
    return (
      <div className="min-h-[calc(100vh-56px)] flex items-center justify-center px-4 py-10 pb-24 md:pb-10">
        <div className="w-full max-w-md p-6 md:p-8 rounded-2xl bg-[#0f1826] border border-rose-500/30 shadow-2xl text-center space-y-4">
          <div className="w-11 h-11 rounded-full bg-rose-950/60 border border-rose-500/35 text-rose-300 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold text-white">접근 권한이 없습니다</h1>
          <p className="text-xs md:text-sm text-slate-400 leading-relaxed">
            관리자(ADMIN) 권한이 필요합니다. 일반 계정에서는 NOA 로그 수집 대시보드를 열람할 수 없습니다.
          </p>
          <button
            type="button"
            onClick={onBackToMap}
            className="w-full py-2.5 rounded-xl bg-[#142033] hover:bg-[#1c2d47] text-slate-200 text-xs md:text-sm font-semibold border border-white/10 transition cursor-pointer"
          >
            지도로 돌아가기
          </button>
        </div>
      </div>
    );
  }

  const maxBucketTotal = data
    ? Math.max(1, ...data.timeline.map((b) => b.acceptedCount + b.anomalyCount))
    : 1;

  return (
    <div className="w-full max-w-6xl mx-auto px-4 md:px-6 pt-5 md:pt-8 pb-24 md:pb-14 space-y-6">
      {/* 헤더 및 컨트롤 바 */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#67d7f7]">ADMIN · NOA Telemetry</p>
          <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight mt-1">
            로그 수집 현황 대시보드
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {data
              ? `마지막 갱신: ${formatUtcToKst(data.generatedAt)} · 버킷 단위: ${data.filters.bucketUnit}`
              : "실시간 이벤트 수집·정규화·이상 탐지 모니터링"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 기간 필터 */}
          <div className="flex items-center bg-[#0f1826] border border-white/[0.08] rounded-xl p-1">
            {WINDOW_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleChangeWindow(opt.value)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  timeWindow === opt.value
                    ? "bg-[#62d9f7] text-[#07131e]"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* 환경 필터 */}
          <select
            aria-label="환경 필터"
            value={environment}
            onChange={(e) => handleChangeEnvironment(e.target.value as AdminDashboardEnvironment)}
            className="px-3 py-2 rounded-xl bg-[#0f1826] text-xs font-medium text-slate-200 border border-white/[0.08] focus:outline-none focus:border-[#62d9f7]"
          >
            {ENV_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-[#0f1826]">
                {opt.label}
              </option>
            ))}
          </select>

          {/* 30초 자동 갱신 토글 */}
          <button
            type="button"
            onClick={() => setAutoRefresh((prev) => !prev)}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
              autoRefresh
                ? "bg-[#14253b] text-[#7be2fb] border-[#62d9f7]/40"
                : "bg-[#0f1826] text-slate-400 border-white/[0.08] hover:text-white"
            }`}
          >
            30초 자동 갱신 {autoRefresh ? "켬" : "끔"}
          </button>

          {/* 수동 새로고침 */}
          <button
            type="button"
            onClick={triggerReload}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#142033] hover:bg-[#1c2d47] text-xs font-semibold text-slate-200 border border-white/10 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#62d9f7]" : ""}`} />
            새로고침
          </button>
        </div>
      </div>

      {/* 오류 배너 */}
      {error && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-950/45 border border-rose-500/35 flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-xs md:text-sm text-rose-200">{error}</p>
          <button
            type="button"
            onClick={triggerReload}
            className="px-3.5 py-1.5 rounded-lg bg-rose-900/70 hover:bg-rose-800/80 text-xs font-semibold text-white cursor-pointer"
          >
            다시 시도
          </button>
        </div>
      )}

      {/* 초기 로딩 스켈레톤 */}
      {loading && !data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-28 rounded-2xl bg-[#0f1826] border border-white/[0.06] animate-pulse"
              />
            ))}
          </div>
          <div className="h-64 rounded-2xl bg-[#0f1826] border border-white/[0.06] animate-pulse" />
        </div>
      ) : data ? (
        <>
          {/* 빈 상태 안내 */}
          {data.summary.totalEvents === 0 && (
            <div className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08] text-center text-xs md:text-sm text-slate-400">
              선택한 기간({timeWindow})·환경({environment})에 수집된 이벤트가 아직 없습니다.
            </div>
          )}

          {/* KPI 카드 4개 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <article className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>총 수집 이벤트</span>
                <Activity className="w-4 h-4 text-[#62d9f7]" />
              </div>
              <p className="text-2xl font-bold text-white font-mono">
                {data.summary.totalEvents.toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-400">
                기간: {timeWindow} · 환경: {environment}
              </p>
            </article>

            <article className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>고유 방문자 · 세션</span>
                <Users className="w-4 h-4 text-[#62d9f7]" />
              </div>
              <p className="text-2xl font-bold text-white font-mono">
                {data.summary.uniqueSessions.toLocaleString()}
                <span className="text-xs font-normal text-slate-400 ml-1">세션</span>
              </p>
              <p className="text-[11px] text-slate-400">
                익명 {data.summary.uniqueAnonymousUsers.toLocaleString()} · 회원{" "}
                {data.summary.uniqueLoggedInUsers.toLocaleString()}
              </p>
            </article>

            <article className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>정상 수집률 · 이상 건수</span>
                <AlertTriangle
                  className={`w-4 h-4 ${
                    data.summary.anomaliesTotal > 0 ? "text-amber-400" : "text-emerald-400"
                  }`}
                />
              </div>
              <div className="flex items-baseline gap-2">
                <p className="text-2xl font-bold text-white font-mono">
                  {data.summary.acceptanceRatePct !== null
                    ? `${data.summary.acceptanceRatePct.toFixed(1)}%`
                    : "-"}
                </p>
                <span
                  className={`text-xs font-semibold ${
                    data.summary.anomaliesTotal > 0 ? "text-rose-300" : "text-emerald-300"
                  }`}
                >
                  이상 {data.summary.anomaliesTotal}건
                </span>
              </div>
              <div className="flex flex-wrap gap-1 text-[10px] text-slate-300">
                <span className="px-1.5 py-0.5 rounded bg-[#142033]">
                  거절 {data.summary.rejectedCount}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#142033]">
                  충돌 {data.summary.conflictCount}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#142033]">
                  시계역전 {data.summary.clockSkewRejectedCount}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#142033]">
                  키제거 {data.summary.droppedKeysEventsCount}
                </span>
              </div>
            </article>

            <article className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>최근 수신 · 평균 지연</span>
                <Clock className="w-4 h-4 text-[#62d9f7]" />
              </div>
              <p className="text-sm font-bold text-white font-mono truncate">
                {data.summary.lastReceivedAt
                  ? formatUtcToKst(data.summary.lastReceivedAt)
                  : "수신 기록 없음"}
              </p>
              <p className="text-[11px] text-slate-400">
                평균 수집 지연:{" "}
                <span className="text-[#7be2fb] font-mono">
                  {data.summary.avgIngestLatencyMs !== null
                    ? `${Math.round(data.summary.avgIngestLatencyMs)} ms`
                    : "-"}
                </span>
              </p>
            </article>
          </div>

          {/* 시간대별 수집 추이 (순수 Tailwind + 경량 바 차트) */}
          <section className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm md:text-base font-bold text-white">시간대별 수집 추이</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  단위: {data.filters.bucketUnit} · 최대 버킷 합계 {maxBucketTotal.toLocaleString()}건
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#62d9f7]" />
                  정상 (accepted)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-rose-500" />
                  이상 (anomaly)
                </span>
              </div>
            </div>

            {data.timeline.length === 0 ? (
              <div className="h-36 flex items-center justify-center text-xs text-slate-500">
                시계열 버킷 데이터가 없습니다.
              </div>
            ) : (
              <div className="overflow-x-auto pb-2">
                <div className="min-w-[520px] h-44 flex items-end gap-1.5 pt-4 px-1 border-b border-white/[0.08]">
                  {data.timeline.map((bucket, idx) => {
                    const total = bucket.acceptedCount + bucket.anomalyCount;
                    const acceptedPct = (bucket.acceptedCount / maxBucketTotal) * 100;
                    const anomalyPct = (bucket.anomalyCount / maxBucketTotal) * 100;
                    const showLabel =
                      data.timeline.length <= 12 ||
                      idx === 0 ||
                      idx === data.timeline.length - 1 ||
                      idx % Math.ceil(data.timeline.length / 8) === 0;

                    return (
                      <div
                        key={bucket.bucketStart}
                        className="flex-1 min-w-[14px] h-full flex flex-col justify-end items-center group"
                        title={`${bucket.label} — 정상 ${bucket.acceptedCount}건 / 이상 ${bucket.anomalyCount}건`}
                      >
                        <div className="w-full max-w-[26px] h-[136px] flex flex-col justify-end gap-px">
                          {bucket.anomalyCount > 0 && (
                            <div
                              className="w-full bg-rose-500 rounded-t-xs transition-all"
                              style={{ height: `${Math.max(4, anomalyPct)}%` }}
                            />
                          )}
                          {bucket.acceptedCount > 0 && (
                            <div
                              className={`w-full bg-[#62d9f7] group-hover:bg-[#8be4fb] transition-all ${
                                bucket.anomalyCount === 0 ? "rounded-t-xs" : ""
                              }`}
                              style={{ height: `${Math.max(4, acceptedPct)}%` }}
                            />
                          )}
                          {total === 0 && <div className="w-full h-[2px] bg-white/[0.06]" />}
                        </div>
                        <span className="mt-1.5 text-[10px] text-slate-500 font-mono truncate max-w-full h-3.5">
                          {showLabel ? bucket.label : ""}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* 이벤트·버전 분포 + map_layer_change v2 + 이상 집계 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* 이벤트·버전 분포 */}
            <section className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-4">
              <h2 className="text-sm md:text-base font-bold text-white">이벤트 · 버전별 분포</h2>

              {data.byEvent.length === 0 ? (
                <p className="text-xs text-slate-400">집계된 이벤트가 없습니다.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-slate-400">
                        <th className="py-2 pr-3 font-medium">이벤트</th>
                        <th className="py-2 px-2 font-medium">서비스</th>
                        <th className="py-2 px-2 font-medium text-right">건수</th>
                        <th className="py-2 px-2 font-medium text-right">세션</th>
                        <th className="py-2 pl-2 font-medium w-24">비중</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {data.byEvent.map((row) => (
                        <tr key={`${row.eventName}-v${row.eventVersion}`}>
                          <td className="py-2.5 pr-3 font-mono text-slate-100 whitespace-nowrap">
                            {row.eventName}
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#16273d] text-[#7be2fb] text-[10px] font-semibold">
                              v{row.eventVersion}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 text-slate-400">{row.service}</td>
                          <td className="py-2.5 px-2 text-right font-mono text-white">
                            {row.count.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono text-slate-300">
                            {row.uniqueSessions.toLocaleString()}
                          </td>
                          <td className="py-2.5 pl-2">
                            <div className="flex items-center gap-1.5">
                              <div className="flex-1 h-1.5 rounded-full bg-[#142033] overflow-hidden">
                                <div
                                  className="h-full bg-[#62d9f7]"
                                  style={{ width: `${Math.min(100, Math.max(0, row.sharePct))}%` }}
                                />
                              </div>
                              <span className="text-[10px] font-mono text-slate-400 w-9 text-right">
                                {row.sharePct.toFixed(0)}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* map_layer_change v2 세부 분포 */}
              <div className="pt-3 border-t border-white/[0.08] space-y-2">
                <h3 className="text-xs font-semibold text-slate-300">
                  map_layer_change v2 세부 분포
                </h3>
                {data.mapLayerV2Breakdown.length === 0 ? (
                  <p className="text-[11px] text-slate-500">v2 레이어 변경 이력이 없습니다.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {data.mapLayerV2Breakdown.map((item) => (
                      <span
                        key={`${item.changeType}-${item.layerType}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#131f31] border border-white/[0.08] text-[11px] text-slate-200 font-mono"
                      >
                        <span className="text-[#7be2fb] font-semibold">{item.changeType}</span>
                        <span className="text-slate-500">·</span>
                        <span>{item.layerType}</span>
                        <span className="px-1.5 py-0.2 rounded bg-[#0b1320] text-white font-bold">
                          {item.count}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* 이상 · 오류 집계 */}
            <section className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm md:text-base font-bold text-white">이상 · 오류 집계</h2>
                {data.anomalies.length === 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-950/60 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    이상 없음
                  </span>
                )}
              </div>

              {data.anomalies.length === 0 ? (
                <div className="p-6 rounded-xl bg-[#0b1320] border border-white/[0.06] text-center text-xs text-slate-400">
                  선택한 기간 내에 거절·충돌·시계역전·미등록 키 제거 등 이상 징후가 없습니다.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-slate-400">
                        <th className="py-2 pr-2 font-medium">유형 / 코드</th>
                        <th className="py-2 px-2 font-medium">이벤트</th>
                        <th className="py-2 px-2 font-medium text-right">건수</th>
                        <th className="py-2 pl-2 font-medium">최근 발생</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {data.anomalies.map((anom, idx) => (
                        <tr key={`${anom.anomalyType}-${anom.errorCode}-${idx}`}>
                          <td className="py-2.5 pr-2">
                            <p className="font-semibold text-rose-300">{anom.anomalyType}</p>
                            <p className="text-[11px] font-mono text-slate-400">{anom.errorCode}</p>
                          </td>
                          <td className="py-2.5 px-2 font-mono text-slate-200">
                            {anom.eventName || "-"}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono font-bold text-white">
                            {anom.count.toLocaleString()}
                          </td>
                          <td className="py-2.5 pl-2 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                            {formatUtcToKst(anom.lastOccurredAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          {/* 최근 수집 이벤트 피드 (최신 20건) */}
          <section className="p-5 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm md:text-base font-bold text-white">
                최근 수집 이벤트 피드
              </h2>
              <span className="text-xs text-slate-400">최신 {data.recentEvents.length}건</span>
            </div>

            {data.recentEvents.length === 0 ? (
              <p className="text-xs text-slate-400">최근 수집된 이벤트가 없습니다.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-slate-400 whitespace-nowrap">
                      <th className="py-2 pr-3 font-medium">수신 시각 (KST)</th>
                      <th className="py-2 px-2 font-medium">이벤트</th>
                      <th className="py-2 px-2 font-medium">화면 / 기능</th>
                      <th className="py-2 px-2 font-medium">환경</th>
                      <th className="py-2 px-2 font-medium">사용자</th>
                      <th className="py-2 px-2 font-medium">tab/seq</th>
                      <th className="py-2 pl-2 font-medium">properties</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {data.recentEvents.map((ev) => {
                      const jsonSummary = formatJsonSummary(ev.properties);
                      return (
                        <tr key={ev.eventId} className="hover:bg-white/[0.02]">
                          <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-300 whitespace-nowrap">
                            {formatUtcToKst(ev.receivedAt)}
                          </td>
                          <td className="py-2.5 px-2 font-mono text-white whitespace-nowrap">
                            {ev.eventName}
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#16273d] text-[#7be2fb] text-[10px]">
                              v{ev.eventVersion}
                            </span>
                            {ev.droppedKeysCount > 0 && (
                              <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-950/70 text-amber-300 text-[10px]">
                                drop {ev.droppedKeysCount}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-slate-300 whitespace-nowrap">
                            <span className="font-mono">{ev.pageName}</span>
                            {ev.featureName && (
                              <span className="text-slate-500 font-mono"> · {ev.featureName}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded bg-[#142033] text-slate-300 text-[10px] font-mono">
                              {ev.environment}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold mr-1.5 ${
                                ev.isLoggedIn
                                  ? "bg-[#162b42] text-[#7be2fb]"
                                  : "bg-[#142033] text-slate-400"
                              }`}
                            >
                              {ev.isLoggedIn ? "회원" : "익명"}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400">
                              anon#{ev.anonymousIdShort}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                            T{ev.tabNo} / #{ev.sequenceNo}
                          </td>
                          <td
                            className="py-2.5 pl-2 font-mono text-[11px] text-slate-400 max-w-[240px] truncate"
                            title={jsonSummary}
                          >
                            {jsonSummary}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
};
