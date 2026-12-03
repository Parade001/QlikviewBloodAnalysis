import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

export interface HanaTelemetrySample {
  id: number;
  timestamp: string;
  kind: 'probe' | 'query' | 'write';
  sqlLabel: string;
  durationMs: number;
  ok: boolean;
  isSlow: boolean;
  error?: string;
}

export interface HanaHealthState {
  mode: 'hana' | 'preview-mirror';
  readPoolReady: boolean;
  writePoolReady: boolean;
  hostConfigured: boolean;
  verified: boolean;
  lastVerifiedAt: string | null;
  latencyMs: number | null;
  serverTimestamp: string | null;
  circuitState: 'CLOSED' | 'OPEN';
  consecutiveFailures: number;
  circuitThreshold: number;
  circuitRetryAfterSec: number;
  readPoolMax: number;
  maxConcurrentQueries: number;
  activeQueries: number;
  queuedQueries: number;
  peakConcurrentQueries: number;
  slowQueryThresholdMs: number;
  totalQueries: number;
  slowQueryCount: number;
  recentSamples: HanaTelemetrySample[];
  lastError: string | null;
  message: string;
}

export interface SnapshotHealthState {
  enabled: boolean;
  dataOrigin: 'hana-snapshot' | 'preview-mirror';
  hasDiskSnapshot: boolean;
  syncing: boolean;
  scheduleLabel: string;
  lastSyncedAt: string | null;
  rowCounts: {
    salesLines: number;
    invoiceHeaders: number;
    openOrders: number;
  };
  fallbackEnabled: boolean;
  fallbackCount: number;
}

interface HealthResponsePayload {
  status?: string;
  hana: HanaHealthState;
  snapshot?: SnapshotHealthState;
  ping?: {
    ok: boolean;
    latencyMs: number;
    serverTimestamp: string | null;
    error: string | null;
  };
  ok?: boolean;
  latencyMs?: number;
  serverTimestamp?: string | null;
  error?: string | null;
  timestamp: string;
}

type AutoPollSeconds = 0 | 30 | 60;
type SampleFilter = 'all' | 'slow';

function formatClockTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(11, 19) || iso;
  return d.toTimeString().slice(0, 8);
}

export function HanaHealthPanel() {
  const [hana, setHana] = useState<HanaHealthState | null>(null);
  const [snapshot, setSnapshot] = useState<SnapshotHealthState | null>(null);
  const [loading, setLoading] = useState(true);
  const [probing, setProbing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [autoPollSec, setAutoPollSec] = useState<AutoPollSeconds>(0);
  const [sampleFilter, setSampleFilter] = useState<SampleFilter>('all');
  const [localProbes, setLocalProbes] = useState<HanaTelemetrySample[]>([]);
  const [selectedSampleId, setSelectedSampleId] = useState<number | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  const loadHealth = useCallback(async (withDummyPing: boolean) => {
    if (withDummyPing) {
      setProbing(true);
    }
    setFetchError(null);

    try {
      const started = performance.now();
      const res = await fetch(
        withDummyPing ? '/api/v1/bi/health/ping' : '/api/v1/bi/health',
        withDummyPing
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({}),
            }
          : undefined,
      );

      if (!res.ok) {
        throw new Error(`健康接口返回 HTTP ${res.status}`);
      }

      const data = (await res.json()) as HealthResponsePayload;
      setHana(data.hana);
      if (data.snapshot) setSnapshot(data.snapshot);
      setLastUpdatedAt(data.timestamp);

      // 当后端处于未配置 HANA 的镜像模式时，后端 recentSamples 为空，客户端仍如实记录本次探活结果供运维核查
      if (withDummyPing && data.hana.mode !== 'hana') {
        const elapsed = Math.max(1, Math.round(performance.now() - started));
        setLocalProbes((prev) => {
          const nextId = (prev[prev.length - 1]?.id ?? 0) + 1;
          const next: HanaTelemetrySample = {
            id: nextId,
            timestamp: data.timestamp,
            kind: 'probe',
            sqlLabel: 'SELECT 1 FROM DUMMY',
            durationMs: data.latencyMs ?? elapsed,
            ok: Boolean(data.ok),
            isSlow: (data.latencyMs ?? elapsed) >= (data.hana.slowQueryThresholdMs || 1000),
            error: data.error ?? data.hana.lastError ?? undefined,
          };
          return [...prev, next].slice(-24);
        });
      }
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : '无法获取 HANA 健康状态');
    } finally {
      setLoading(false);
      setProbing(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth(false);
  }, [loadHealth]);

  useEffect(() => {
    if (autoPollSec === 0) return;
    const timer = window.setInterval(() => {
      void loadHealth(true);
    }, autoPollSec * 1000);
    return () => window.clearInterval(timer);
  }, [autoPollSec, loadHealth]);

  const rawSamples = useMemo(() => {
    if (!hana) return [];
    return hana.recentSamples.length > 0 ? hana.recentSamples : localProbes;
  }, [hana, localProbes]);

  const visibleSamples = useMemo(() => {
    if (sampleFilter === 'slow') {
      return rawSamples.filter((s) => s.isSlow || !s.ok);
    }
    return rawSamples;
  }, [rawSamples, sampleFilter]);

  const latencySummary = useMemo(() => {
    if (rawSamples.length === 0) {
      return { avgMs: null, p95Ms: null, maxMs: null, slowCount: hana?.slowQueryCount ?? 0 };
    }
    const durations = rawSamples.map((s) => s.durationMs).sort((a, b) => a - b);
    const sum = durations.reduce((acc, v) => acc + v, 0);
    const p95Idx = Math.min(durations.length - 1, Math.floor(durations.length * 0.95));
    return {
      avgMs: Math.round(sum / durations.length),
      p95Ms: durations[p95Idx],
      maxMs: durations[durations.length - 1],
      slowCount: Math.max(
        hana?.slowQueryCount ?? 0,
        rawSamples.filter((s) => s.isSlow).length,
      ),
    };
  }, [rawSamples, hana]);

  const activeSample = useMemo(() => {
    if (visibleSamples.length === 0) return null;
    if (selectedSampleId !== null) {
      const found = visibleSamples.find((s) => s.id === selectedSampleId);
      if (found) return found;
    }
    return visibleSamples[visibleSamples.length - 1];
  }, [visibleSamples, selectedSampleId]);

  const slowThreshold = hana?.slowQueryThresholdMs ?? 1000;
  const maxConcurrent = Math.max(1, hana?.maxConcurrentQueries ?? 2);
  const readPoolMax = Math.max(1, hana?.readPoolMax ?? 3);
  const activeQueries = hana?.activeQueries ?? 0;
  const queuedQueries = hana?.queuedQueries ?? 0;
  const concurrencyPct = Math.min(100, Math.round((activeQueries / maxConcurrent) * 100));
  const poolWatermarkPct = Math.min(
    100,
    Math.round((Math.max(activeQueries, hana?.peakConcurrentQueries ?? 0) / readPoolMax) * 100),
  );

  // 计算 SVG 折线图坐标
  const chartGeometry = useMemo(() => {
    const width = 560;
    const height = 168;
    const padL = 44;
    const padR = 16;
    const padT = 16;
    const padB = 26;
    const innerW = width - padL - padR;
    const innerH = height - padT - padB;

    const maxSampleMs = visibleSamples.reduce((m, s) => Math.max(m, s.durationMs), 0);
    const yMax = Math.max(
      maxSampleMs * 1.25,
      maxSampleMs >= slowThreshold * 0.4 ? slowThreshold * 1.2 : Math.max(100, maxSampleMs * 1.5),
    );

    const toY = (ms: number) =>
      padT + innerH - Math.min(1, Math.max(0, ms / yMax)) * innerH;

    const points = visibleSamples.map((s, idx) => {
      const x =
        visibleSamples.length === 1
          ? padL + innerW / 2
          : padL + (idx / (visibleSamples.length - 1)) * innerW;
      const y = toY(s.durationMs);
      return { sample: s, x, y };
    });

    const linePath = points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const areaPath =
      points.length > 1
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
        : '';

    const thresholdY = slowThreshold <= yMax ? toY(slowThreshold) : null;
    const yTicks = [0, Math.round(yMax / 2), Math.round(yMax)];

    return {
      width,
      height,
      padL,
      padR,
      padT,
      padB,
      innerH,
      yMax,
      points,
      linePath,
      areaPath,
      thresholdY,
      yTicks,
      toY,
    };
  }, [visibleSamples, slowThreshold]);

  const handshakeStatus = useMemo(() => {
    if (!hana) {
      return {
        label: loading ? '加载中' : '状态未知',
        tone: 'text-slate-600',
        sub: '正在读取后端诊断接口',
      };
    }
    if (hana.mode !== 'hana') {
      return {
        label: '内置镜像模式（未直连 HANA）',
        tone: 'text-amber-700',
        sub: 'bi-gateway-fastify/.env 未配置 HANA 或驱动未加载',
      };
    }
    if (hana.verified && hana.circuitState === 'CLOSED') {
      return {
        label: 'SELECT 1 FROM DUMMY 已通过',
        tone: 'text-emerald-700',
        sub: `延迟 ${hana.latencyMs ?? 0}ms · HANA 时间 ${hana.serverTimestamp ?? 'OK'}`,
      };
    }
    return {
      label: 'DUMMY 探活未通过',
      tone: 'text-red-700',
      sub: hana.lastError ?? '请检查网络、端口或账号权限',
    };
  }, [hana, loading]);

  return (
    <section
      aria-label="HANA 实时健康面板"
      className="rounded-lg border border-slate-200 bg-white p-6"
    >
      {/* Panel Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-blue-700 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900">
              HANA 实时健康面板
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            基于 <code className="font-mono text-slate-700">SELECT 1 FROM DUMMY</code> 真握手探活，实时监控连接池水位、慢查询耗时趋势与熔断器状态（默认手动探活，避免给数据库增加额外负载）。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            role="group"
            aria-label="自动探活频率"
            className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
          >
            {([0, 30, 60] as AutoPollSeconds[]).map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setAutoPollSec(sec)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  autoPollSec === sec
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {sec === 0 ? '手动探活' : `每 ${sec}s`}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={probing}
            onClick={() => void loadHealth(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} />
            {probing ? '探活中...' : '执行 DUMMY 探活'}
          </button>
        </div>
      </div>

      {fetchError && (
        <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
          <div>
            <span className="font-semibold">诊断接口调用异常：</span>
            {fetchError}
          </div>
        </div>
      )}

      {/* 4-Column Operational Metrics Strip */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 border-b border-slate-200 pb-5 mb-5">
        {/* 1. Handshake Status */}
        <div className="sm:border-r border-slate-200 sm:pr-5">
          <div className="text-xs font-medium text-slate-500">真握手探活状态</div>
          <div className={`mt-1.5 flex items-center gap-1.5 text-sm font-semibold ${handshakeStatus.tone}`}>
            {hana?.mode === 'hana' && hana.verified && hana.circuitState === 'CLOSED' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : hana?.mode === 'hana' ? (
              <ShieldAlert className="h-4 w-4 shrink-0 text-red-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            )}
            <span className="truncate">{handshakeStatus.label}</span>
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums break-words">
            {handshakeStatus.sub}
          </div>
        </div>

        {/* 2. Pool & Concurrency Watermark */}
        <div className="lg:border-r border-slate-200 lg:pr-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>连接池与并发水位</span>
            <span className="font-mono tabular-nums text-slate-700">
              活跃 {activeQueries} / 限流 {maxConcurrent}
            </span>
          </div>
          <div className="mt-2 space-y-2">
            <div>
              <svg
                viewBox="0 0 100 6"
                preserveAspectRatio="none"
                className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
                role="img"
                aria-label={`并发水位 ${concurrencyPct}%`}
              >
                <rect
                  x="0"
                  y="0"
                  width={Math.max(concurrencyPct, activeQueries > 0 ? 12 : 0)}
                  height="6"
                  rx="3"
                  fill={
                    concurrencyPct >= 90
                      ? '#DC2626'
                      : concurrencyPct >= 50
                        ? '#D97706'
                        : '#1D4ED8'
                  }
                />
              </svg>
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                <span>只读池上限 {readPoolMax} 条</span>
                <span>历史峰值 {hana?.peakConcurrentQueries ?? 0} · 排队 {queuedQueries}</span>
              </div>
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              池水位占比 <span className="font-mono font-medium text-slate-700">{poolWatermarkPct}%</span> · 写池：
              {hana?.writePoolReady ? '就绪' : '未启用'}
            </div>
          </div>
        </div>

        {/* 3. Circuit Breaker State */}
        <div className="sm:border-r border-slate-200 sm:pr-5">
          <div className="text-xs font-medium text-slate-500">熔断器状态 (Circuit Breaker)</div>
          <div
            className={`mt-1.5 flex items-center gap-1.5 font-mono text-lg font-bold tabular-nums ${
              hana?.circuitState === 'OPEN' ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {hana?.circuitState === 'OPEN' ? (
              <ShieldAlert className="h-4 w-4 shrink-0 text-red-600" />
            ) : (
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            )}
            <span>
              {hana?.circuitState === 'OPEN'
                ? `OPEN · 剩 ${hana.circuitRetryAfterSec}s`
                : 'CLOSED · 正常放行'}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            连续失败 {hana?.consecutiveFailures ?? 0} / {hana?.circuitThreshold ?? 3} 次
            <span aria-hidden="true"> · </span>
            兜底 {snapshot?.fallbackCount ?? 0} 次
          </div>
        </div>

        {/* 4. Slow Query Latency Stats */}
        <div>
          <div className="text-xs font-medium text-slate-500">
            慢查询耗时指标（≥ {slowThreshold}ms）
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {latencySummary.p95Ms !== null ? `${latencySummary.p95Ms} ms` : '—'}
            <span className="ml-1.5 text-xs font-normal text-slate-500">P95</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            慢查询 <span className={latencySummary.slowCount > 0 ? 'font-semibold text-amber-700' : 'text-slate-700'}>{latencySummary.slowCount}</span> / 共 {Math.max(hana?.totalQueries ?? 0, rawSamples.length)} 次
            {latencySummary.maxMs !== null && (
              <>
                <span aria-hidden="true"> · </span>
                峰值 {latencySummary.maxMs}ms
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main Diagnostics Split: Latency Trend Chart + Recent Ops Table */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Slow Query & Probe Latency Trend */}
        <div className="lg:col-span-7 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">
                探活与查询耗时趋势（最近 {rawSamples.length} 次实测样本）
              </h3>
              <p className="text-[11px] text-slate-500">
                蓝色/绿色点为正常请求，琥珀色为慢查询（≥ {slowThreshold}ms），红色为失败或超时。
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setSampleFilter('all')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                  sampleFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                全部样本 ({rawSamples.length})
              </button>
              <button
                type="button"
                onClick={() => setSampleFilter('slow')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                  sampleFilter === 'slow'
                    ? 'bg-white text-amber-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                仅看慢/异常 ({rawSamples.filter((s) => s.isSlow || !s.ok).length})
              </button>
            </div>
          </div>

          {visibleSamples.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center">
              <div className="text-xs font-medium text-slate-700">
                {sampleFilter === 'slow'
                  ? '当前窗口内无慢查询或失败记录'
                  : '暂无探活与查询耗时样本'}
              </div>
              <p className="mt-1 text-[11px] text-slate-500 max-w-sm">
                {sampleFilter === 'slow'
                  ? `最近 ${rawSamples.length} 次执行耗时均低于 ${slowThreshold}ms 且未触发异常。`
                  : '点击右上角「执行 DUMMY 探活」立即向 SAP HANA 发起一次 SELECT 1 FROM DUMMY 真握手并记录基线耗时。'}
              </p>
              {sampleFilter === 'all' && (
                <button
                  type="button"
                  disabled={probing}
                  onClick={() => void loadHealth(true)}
                  className="mt-3 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  立即记录首次探活基线
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50/40 p-3">
              <svg
                viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
                className="w-full h-44 overflow-visible"
                role="img"
                aria-label="HANA 探活与慢查询耗时趋势图"
              >
                {/* Horizontal gridlines */}
                {chartGeometry.yTicks.map((tick) => {
                  const y = chartGeometry.toY(tick);
                  return (
                    <g key={tick}>
                      <line
                        x1={chartGeometry.padL}
                        x2={chartGeometry.width - chartGeometry.padR}
                        y1={y}
                        y2={y}
                        stroke="#E2E8F0"
                        strokeWidth="1"
                      />
                      <text
                        x={chartGeometry.padL - 6}
                        y={y + 3}
                        textAnchor="end"
                        className="fill-slate-400 text-[10px] font-mono"
                      >
                        {tick}ms
                      </text>
                    </g>
                  );
                })}

                {/* Slow query threshold reference line */}
                {chartGeometry.thresholdY !== null && (
                  <g>
                    <line
                      x1={chartGeometry.padL}
                      x2={chartGeometry.width - chartGeometry.padR}
                      y1={chartGeometry.thresholdY}
                      y2={chartGeometry.thresholdY}
                      stroke="#D97706"
                      strokeWidth="1"
                      strokeDasharray="4 3"
                    />
                    <text
                      x={chartGeometry.width - chartGeometry.padR}
                      y={chartGeometry.thresholdY - 4}
                      textAnchor="end"
                      className="fill-amber-700 text-[10px] font-mono"
                    >
                      慢查询阈值 {slowThreshold}ms
                    </text>
                  </g>
                )}

                {/* Area fill */}
                {chartGeometry.areaPath && (
                  <path d={chartGeometry.areaPath} fill="#1D4ED8" fillOpacity="0.08" />
                )}

                {/* Trend line */}
                {chartGeometry.points.length > 1 && (
                  <path
                    d={chartGeometry.linePath}
                    fill="none"
                    stroke="#1D4ED8"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}

                {/* Data points */}
                {chartGeometry.points.map(({ sample, x, y }) => {
                  const isSelected = activeSample?.id === sample.id;
                  const fill = !sample.ok
                    ? '#DC2626'
                    : sample.isSlow
                      ? '#D97706'
                      : '#16A34A';
                  return (
                    <g
                      key={sample.id}
                      onMouseEnter={() => setSelectedSampleId(sample.id)}
                      onClick={() => setSelectedSampleId(sample.id)}
                      className="cursor-pointer"
                    >
                      <circle cx={x} cy={y} r={isSelected ? 6 : 4} fill={fill} stroke="#FFFFFF" strokeWidth="1.5" />
                    </g>
                  );
                })}

                {/* X-axis start / end labels */}
                {chartGeometry.points.length > 0 && (
                  <>
                    <text
                      x={chartGeometry.padL}
                      y={chartGeometry.height - 6}
                      textAnchor="start"
                      className="fill-slate-400 text-[10px] font-mono"
                    >
                      {formatClockTime(chartGeometry.points[0].sample.timestamp)}
                    </text>
                    {chartGeometry.points.length > 1 && (
                      <text
                        x={chartGeometry.width - chartGeometry.padR}
                        y={chartGeometry.height - 6}
                        textAnchor="end"
                        className="fill-slate-400 text-[10px] font-mono"
                      >
                        {formatClockTime(
                          chartGeometry.points[chartGeometry.points.length - 1].sample.timestamp,
                        )}
                      </text>
                    )}
                  </>
                )}
              </svg>

              {/* Active Sample Readout */}
              {activeSample && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-[11px] text-slate-600 tabular-nums">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-slate-500">
                      {formatClockTime(activeSample.timestamp)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-medium text-slate-900">
                      {activeSample.sqlLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-mono font-semibold ${
                        !activeSample.ok
                          ? 'text-red-700'
                          : activeSample.isSlow
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {activeSample.durationMs} ms
                    </span>
                  </div>
                  <div className="truncate max-w-xs text-slate-500">
                    {activeSample.ok
                      ? activeSample.isSlow
                        ? '慢查询预警'
                        : '正常完成'
                      : activeSample.error ?? '执行失败'}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Compact Recent Execution Log */}
        <div className="lg:col-span-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-slate-900">最近探活与查询记录</h3>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              更新于 {formatClockTime(lastUpdatedAt)}
            </span>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 flex-1">
            <table className="w-full border-collapse text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-2.5 py-2 text-left font-semibold">时间</th>
                  <th className="px-2.5 py-2 text-left font-semibold">SQL 目标</th>
                  <th className="px-2.5 py-2 text-right font-semibold">耗时</th>
                  <th className="px-2.5 py-2 text-right font-semibold">结果</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleSamples.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-8 text-center text-xs text-slate-400">
                      暂无执行样本
                    </td>
                  </tr>
                ) : (
                  [...visibleSamples]
                    .reverse()
                    .slice(0, 6)
                    .map((s) => (
                      <tr
                        key={s.id}
                        onClick={() => setSelectedSampleId(s.id)}
                        className={`cursor-pointer hover:bg-slate-50 ${
                          activeSample?.id === s.id ? 'bg-blue-50/40' : ''
                        }`}
                      >
                        <td className="px-2.5 py-2 font-mono text-slate-500 whitespace-nowrap">
                          {formatClockTime(s.timestamp)}
                        </td>
                        <td className="px-2.5 py-2 font-mono text-slate-800 truncate max-w-[155px]" title={s.sqlLabel}>
                          {s.sqlLabel}
                        </td>
                        <td
                          className={`px-2.5 py-2 text-right font-mono font-medium whitespace-nowrap ${
                            !s.ok
                              ? 'text-red-700'
                              : s.isSlow
                                ? 'text-amber-700'
                                : 'text-slate-900'
                          }`}
                        >
                          {s.durationMs}ms
                        </td>
                        <td className="px-2.5 py-2 text-right whitespace-nowrap">
                          <span
                            className={
                              !s.ok
                                ? 'font-medium text-red-700'
                                : s.isSlow
                                  ? 'font-medium text-amber-700'
                                  : 'text-emerald-700'
                            }
                          >
                            {!s.ok ? '失败' : s.isSlow ? '慢查询' : '正常'}
                          </span>
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          </div>

          {snapshot && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 tabular-nums">
              <span>
                切片源：{snapshot.dataOrigin === 'hana-snapshot' ? 'HANA 本地落盘快照' : '内置镜像'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{snapshot.scheduleLabel}</span>
              <span aria-hidden="true">·</span>
              <span>
                上次落盘：{snapshot.lastSyncedAt ? formatClockTime(snapshot.lastSyncedAt) : '尚未落盘'}
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
