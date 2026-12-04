import { memo, useEffect, useMemo, useState } from 'react';
import { Clock } from 'lucide-react';
import type {
  BiSkin,
  BiUserProfile,
  HanaSnapshotStatusInfo,
  HanaStatusInfo,
} from '../bi-core/types';
import { biApi } from '../bi-core/apiClient';
import { useBiI18n } from '../bi-core/I18nContext';
import {
  formatDateTimeForLocale,
  formatLiveClockForLocale,
  formatScheduleLabelForLocale,
  getLocalizedRoleTitle,
  translateHanaMessage,
} from '../bi-core/i18n';
import { getSkinPalette } from '../components/skinStyles';

interface HowToViewProps {
  skin: BiSkin;
  user: BiUserProfile;
  hanaStatus: HanaStatusInfo;
  batchId: string;
  etlDate: string;
  sliceWindowYears: string[];
}

type PingResult =
  | { kind: 'ok'; latencyMs: number; serverTimestamp?: string | null }
  | { kind: 'fail'; message: string }
  | { kind: 'error'; message: string };

type SyncResult =
  | {
      kind: 'ok';
      durationMs: number;
      salesLines: number;
      invoiceHeaders: number;
      openOrders: number;
      syncedAt?: string | null;
    }
  | { kind: 'skipped'; message?: string | null }
  | { kind: 'error'; message: string };

const LiveClockBadge = memo(function LiveClockBadge() {
  const { locale, tx } = useBiI18n();
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const liveClock = formatLiveClockForLocale(now, locale);
  return (
    <div
      data-testid="howto-live-clock"
      data-timezone={liveClock.timeZoneId}
      className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-slate-800 shadow-2xs"
      title={tx(
        '中文模式自动切换北京时间 (Asia/Shanghai)，英文模式自动切换芝加哥时间 (America/Chicago)',
        'English mode uses Chicago Time (America/Chicago); Chinese mode uses Beijing Time (Asia/Shanghai)',
      )}
    >
      <Clock className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
      <span className="font-medium text-slate-600">{liveClock.timeZoneLabel}:</span>
      <span className="font-mono font-semibold text-slate-900">{liveClock.dateTimeText}</span>
    </div>
  );
});

export const HowToView = memo(function HowToView({
  skin,
  user,
  hanaStatus,
  batchId,
  etlDate,
  sliceWindowYears,
}: HowToViewProps) {
  const palette = getSkinPalette(skin);
  const { locale, tx } = useBiI18n();
  const [liveStatus, setLiveStatus] = useState<HanaStatusInfo>(hanaStatus);
  const [snapshotStatus, setSnapshotStatus] = useState<HanaSnapshotStatusInfo | null>(null);
  const [pinging, setPinging] = useState(false);
  const [syncingSnapshot, setSyncingSnapshot] = useState(false);
  const [pingResult, setPingResult] = useState<PingResult | null>(null);
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null);
  const mountTime = useMemo(() => new Date(), []);

  useEffect(() => {
    const controller = new AbortController();
    void biApi
      .getHealthDiagnostics(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setLiveStatus(res.hana);
        setSnapshotStatus(res.snapshot);
      })
      .catch(() => {
        // Keep initial bootstrap status if health endpoint is temporarily unreachable
      });
    return () => {
      controller.abort();
    };
  }, []);

  const handlePingHana = async () => {
    setPinging(true);
    setPingResult(null);
    try {
      const res = await biApi.pingHana();
      setLiveStatus(res.hana);
      if (res.snapshot) setSnapshotStatus(res.snapshot);
      if (res.ok) {
        setPingResult({
          kind: 'ok',
          latencyMs: res.latencyMs,
          serverTimestamp: res.serverTimestamp,
        });
      } else {
        setPingResult({
          kind: 'fail',
          message: res.error ?? res.hana.message,
        });
      }
    } catch (err) {
      setPingResult({
        kind: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setPinging(false);
    }
  };

  const handleSyncSnapshot = async () => {
    setSyncingSnapshot(true);
    setSyncResult(null);
    try {
      const res = await biApi.syncHanaSnapshot();
      setLiveStatus(res.hana);
      setSnapshotStatus(res.snapshot);
      if (res.ok && res.meta) {
        setSyncResult({
          kind: 'ok',
          durationMs: res.meta.durationMs,
          salesLines: res.meta.rowCounts.salesLines,
          invoiceHeaders: res.meta.rowCounts.invoiceHeaders,
          openOrders: res.meta.rowCounts.openOrders,
          syncedAt: res.meta.syncedAt,
        });
      } else {
        setSyncResult({
          kind: 'skipped',
          message: res.error,
        });
      }
    } catch (err) {
      setSyncResult({
        kind: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSyncingSnapshot(false);
    }
  };

  const timeZoneId = locale === 'en' ? 'America/Chicago' : 'Asia/Shanghai';
  const formattedEtlDate = formatDateTimeForLocale(etlDate, locale);
  const formattedLastVerified = liveStatus.lastVerifiedAt
    ? formatDateTimeForLocale(liveStatus.lastVerifiedAt, locale)
    : null;
  const formattedSchedule = formatScheduleLabelForLocale(
    locale,
    snapshotStatus?.nextScheduledAt,
    snapshotStatus?.scheduleLabel,
    mountTime,
    sliceWindowYears.length,
  );
  const formattedLastSync = formatDateTimeForLocale(snapshotStatus?.lastSyncedAt, locale, {
    fallback: tx('暂无本地 HANA 快照', 'No local HANA snapshot yet'),
  });
  const formattedNextSync = snapshotStatus?.nextScheduledAt
    ? formatDateTimeForLocale(snapshotStatus.nextScheduledAt, locale)
    : null;

  const pingFeedbackText = (() => {
    if (!pingResult) return null;
    if (pingResult.kind === 'ok') {
      const serverTs = formatDateTimeForLocale(pingResult.serverTimestamp, locale, {
        fallback: 'OK',
      });
      return tx(
        `SELECT 1 FROM DUMMY 真握手通过（${pingResult.latencyMs}ms）· HANA 时间: ${serverTs}`,
        `SELECT 1 FROM DUMMY handshake OK (${pingResult.latencyMs}ms) · HANA Time: ${serverTs}`,
      );
    }
    if (pingResult.kind === 'fail') {
      const msg = translateHanaMessage(pingResult.message, locale);
      return tx(`握手未通过：${msg}`, `Handshake failed: ${msg}`);
    }
    return tx(`探测请求失败：${pingResult.message}`, `Probe request failed: ${pingResult.message}`);
  })();

  const syncFeedbackText = (() => {
    if (!syncResult) return null;
    if (syncResult.kind === 'ok') {
      const tsSuffix = syncResult.syncedAt
        ? ` · ${formatDateTimeForLocale(syncResult.syncedAt, locale)}`
        : '';
      return tx(
        `落盘快照同步完成（${syncResult.durationMs}ms）· 明细 ${syncResult.salesLines.toLocaleString()} 行 / 抬头 ${syncResult.invoiceHeaders.toLocaleString()} 行 / 在手 ${syncResult.openOrders.toLocaleString()} 行${tsSuffix}`,
        `Disk snapshot synced (${syncResult.durationMs}ms) · Lines ${syncResult.salesLines.toLocaleString()} / Headers ${syncResult.invoiceHeaders.toLocaleString()} / Open ${syncResult.openOrders.toLocaleString()}${tsSuffix}`,
      );
    }
    if (syncResult.kind === 'skipped') {
      const msg = syncResult.message
        ? translateHanaMessage(syncResult.message, locale)
        : tx('已保留上一版可用快照', 'Previous snapshot retained');
      return tx(`未更新落盘快照：${msg}`, `Snapshot not updated: ${msg}`);
    }
    return tx(`快照触发失败：${syncResult.message}`, `Snapshot trigger failed: ${syncResult.message}`);
  })();

  const roleTitle = getLocalizedRoleTitle(user, locale);
  const localizedHanaMessage = translateHanaMessage(liveStatus.message, locale);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <h1 className={`text-xl font-bold tracking-tight ${palette.headingText}`}>
          {tx('How To & 数据口径说明', 'How To & Metric Governance')}
        </h1>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
          <LiveClockBadge />
          <div
            data-testid="howto-etl-time"
            data-timezone={timeZoneId}
            className="text-xs text-slate-500 tabular-nums"
          >
            {tx('ETL 批次', 'ETL Batch')}: {batchId} · {formattedEtlDate}
          </div>
        </div>
      </div>

      {/* Data Source, Handshake & Overnight Disk Snapshot Diagnostics */}
      <section className={palette.panelBorder}>
        <div className={`px-3 py-1.5 text-xs ${palette.panelHeader}`}>
          {tx(
            '数据源连接、低压熔断保护与凌晨落盘快照诊断面板',
            'Data Source Connection, Circuit Breaker & Overnight Snapshot Diagnostics',
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 text-xs">
          <div className="p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">
                {tx('① 真握手探活与连接池限流', '1. Live Handshake & Pool Throttling')}
              </span>
              <button
                type="button"
                data-testid="howto-ping-btn"
                disabled={pinging}
                onClick={() => void handlePingHana()}
                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {pinging
                  ? tx('探测中...', 'Probing...')
                  : tx('实时握手测试', 'Live Handshake Test')}
              </button>
            </div>
            <div className="font-semibold text-slate-900">
              {liveStatus.mode === 'hana'
                ? liveStatus.verified
                  ? tx(
                      'SAP HANA 直连模式（已通过 DUMMY 真握手）',
                      'SAP HANA Live Mode (DUMMY Handshake Verified)',
                    )
                  : tx(
                      'SAP HANA 连接池已就绪（待握手/异常）',
                      'SAP HANA Pool Ready (Unverified / Degraded)',
                    )
                : tx(
                    '内置镜像预览模式（HANA .env 留空待填）',
                    'Built-in Mirror Preview Mode (HANA .env Blank)',
                  )}
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {localizedHanaMessage}
              <br />
              {tx(
                `只读池上限 ${liveStatus.readPoolMax ?? 3} · 并发限流 ≤ ${liveStatus.maxConcurrentQueries ?? 2}（当前活跃 ${liveStatus.activeQueries ?? 0} / 排队 ${liveStatus.queuedQueries ?? 0}）· 熔断器：`,
                `Read Pool Max ${liveStatus.readPoolMax ?? 3} · Concurrency ≤ ${liveStatus.maxConcurrentQueries ?? 2} (Active ${liveStatus.activeQueries ?? 0} / Queued ${liveStatus.queuedQueries ?? 0}) · Circuit: `,
              )}
              <span
                className={
                  liveStatus.circuitState === 'OPEN'
                    ? 'font-semibold text-red-700'
                    : 'font-semibold text-emerald-700'
                }
              >
                {liveStatus.circuitState ?? 'CLOSED'}
              </span>
              {formattedLastVerified && (
                <>
                  <br />
                  <span data-testid="howto-verified-time" className="tabular-nums">
                    {tx('上次握手校验：', 'Last Verified: ')}
                    {formattedLastVerified}
                  </span>
                </>
              )}
            </p>
            {pingFeedbackText && (
              <div
                data-testid="howto-ping-feedback"
                className={`rounded px-2 py-1 text-[11px] ${
                  liveStatus.verified
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-amber-50 text-amber-900 border border-amber-200'
                }`}
              >
                {pingFeedbackText}
              </div>
            )}
          </div>

          <div className="p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">
                {tx('② 凌晨单次拉取落盘与崩库兜底', '2. Overnight Disk Snapshot & Fallback')}
              </span>
              {user.canEditMasterData && (
                <button
                  type="button"
                  disabled={syncingSnapshot || liveStatus.mode !== 'hana'}
                  onClick={() => void handleSyncSnapshot()}
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {syncingSnapshot
                    ? tx('拉取中...', 'Syncing...')
                    : tx('手动拉取落盘快照', 'Manual Snapshot Sync')}
                </button>
              )}
            </div>
            <div className="font-semibold text-slate-900">
              {snapshotStatus?.dataOrigin === 'hana-snapshot'
                ? tx(
                    '当前切片数据源：HANA 落盘快照（白天零 HANA 压力）',
                    'Active Slice Source: HANA Disk Snapshot (Zero Daytime HANA Load)',
                  )
                : tx(
                    '当前切片数据源：内置镜像（尚未拉取 HANA 落盘快照）',
                    'Active Slice Source: Built-in Mirror (No HANA Snapshot Yet)',
                  )}
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed tabular-nums">
              <span data-testid="howto-schedule-time">
                {tx('定时策略：', 'Sync Schedule: ')}
                {formattedSchedule}
              </span>
              <br />
              <span data-testid="howto-last-sync-time">
                {tx('上次落盘：', 'Last Snapshot: ')}
                {formattedLastSync}
              </span>
              {formattedNextSync && (
                <>
                  <br />
                  <span data-testid="howto-next-sync-time">
                    {tx('下次计划拉取：', 'Next Scheduled Sync: ')}
                    {formattedNextSync}
                  </span>
                </>
              )}
              {snapshotStatus && (
                <>
                  <br />
                  {tx(
                    `快照行数：明细 ${snapshotStatus.rowCounts.salesLines.toLocaleString()} / 抬头 ${snapshotStatus.rowCounts.invoiceHeaders.toLocaleString()} / 在手 ${snapshotStatus.rowCounts.openOrders.toLocaleString()} · 崩库兜底：${
                      snapshotStatus.fallbackEnabled
                        ? `已开启（已兜底 ${snapshotStatus.fallbackCount} 次）`
                        : '未开启'
                    }`,
                    `Snapshot Rows: Lines ${snapshotStatus.rowCounts.salesLines.toLocaleString()} / Headers ${snapshotStatus.rowCounts.invoiceHeaders.toLocaleString()} / Open ${snapshotStatus.rowCounts.openOrders.toLocaleString()} · Fallback: ${
                      snapshotStatus.fallbackEnabled
                        ? `Enabled (${snapshotStatus.fallbackCount} fallbacks)`
                        : 'Disabled'
                    }`,
                  )}
                </>
              )}
            </p>
            {syncFeedbackText && (
              <div className="rounded px-2 py-1 text-[11px] bg-slate-50 text-slate-800 border border-slate-200">
                {syncFeedbackText}
              </div>
            )}
          </div>

          <div className="p-3 space-y-1">
            <div className="text-slate-500">
              {tx('当前登录角色与双模式路由', 'Active Role & Dual-Mode Query Routing')}
            </div>
            <div className="font-semibold text-slate-900">
              {user.displayName} · {roleTitle}
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {tx('行级隔离：', 'Row-Level Scope: ')}
              <span className="font-mono">
                {user.scopeType} ({user.scopeValue})
              </span>{' '}
              · {tx('成本/毛利列：', 'Cost/Margin Columns: ')}
              {user.canViewCost
                ? tx('授权可见 (CAN_VIEW_COST=1)', 'Authorized (CAN_VIEW_COST=1)')
                : tx('服务端物理剔除 (CAN_VIEW_COST=0)', 'Stripped Server-Side (CAN_VIEW_COST=0)')}
              <br />
              {tx(
                `Mode A 切片 (${sliceWindowYears.join('/')}) 零压直出；Mode B 实时查 HANA 并在崩库/熔断时自动无缝降级到本地快照。`,
                `Mode A slices (${sliceWindowYears.join('/')}) run locally with zero DB load; Mode B queries HANA live with automatic snapshot fallback on circuit open.`,
              )}
            </p>
          </div>
        </div>
      </section>

      {/* Green-White-Gray Associative Rules */}
      <section className={palette.panelBorder}>
        <div className={`px-3 py-1.5 text-xs ${palette.panelHeader}`}>
          {tx(
            '01. QlikView 绿-白-灰关联引擎交互指南',
            '01. QlikView Green-White-Gray Associative Engine Guide',
          )}
        </div>
        <div className="p-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="border border-slate-200 p-3">
            <div className="flex items-center gap-2 font-semibold text-slate-900 mb-1.5">
              <span className="inline-block h-3.5 w-6 bg-[#22C55E] border border-emerald-700" />
              {tx('绿色（Selected · 已选中）', 'Green (Selected)')}
            </div>
            <p className="text-slate-600 leading-relaxed">
              {tx(
                '当前显式勾选的筛选值，自动置顶显示，并同步记录至左侧 Current Selections 与顶部历史栈（支持 Back / Forward 回退）。',
                'Explicitly selected filter values pin to the top and sync to Current Selections and the top history stack (Back / Forward).',
              )}
            </p>
          </div>
          <div className="border border-slate-200 p-3">
            <div className="flex items-center gap-2 font-semibold text-slate-900 mb-1.5">
              <span className="inline-block h-3.5 w-6 bg-white border border-slate-400" />
              {tx('白色（Possible · 关联可选）', 'White (Possible)')}
            </div>
            <p className="text-slate-600 leading-relaxed">
              {tx(
                '在当前其他维度筛选条件下存在真实业务记录的可选值，居中排列。点击可叠加多选。',
                'Associated values that have matching records under all other active filters appear in the middle. Click to refine or Ctrl/⌘-click to multi-select.',
              )}
            </p>
          </div>
          <div className="border border-slate-200 p-3">
            <div className="flex items-center gap-2 font-semibold text-slate-900 mb-1.5">
              <span className="inline-block h-3.5 w-6 bg-[#D1D5DB] border border-slate-400" />
              {tx('灰色（Excluded · 冲突沉底）', 'Gray (Excluded)')}
            </div>
            <p className="text-slate-600 leading-relaxed">
              {tx(
                '与当前筛选无交集的值不隐藏、沉底展示。直接点击灰色项会自动清除未锁定的冲突条件并选中；若冲突维度已 Lock，则闪烁锁定图标拦截。',
                'Values excluded by current filters stay visible at the bottom. Clicking a gray value clears unlocked conflicting filters; locked dimensions block changes with a flash.',
              )}
            </p>
          </div>
        </div>
      </section>

      {/* Metric Governance & Reconciliation */}
      <section className={palette.panelBorder}>
        <div className={`px-3 py-1.5 text-xs ${palette.panelHeader}`}>
          {tx(
            '02. 财务与业务核心指标口径边界（防扇出红线）',
            '02. Financial & Operational Metric Governance (Anti-Fan-Out Guardrails)',
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead>
              <tr className={palette.tableHeaderBg}>
                <th className="px-3 py-2 text-left font-semibold">
                  {tx('指标 / 视图', 'Metric / View')}
                </th>
                <th className="px-3 py-2 text-left font-semibold">
                  {tx('HANA 权威宽表', 'Authoritative HANA View')}
                </th>
                <th className="px-3 py-2 text-left font-semibold">
                  {tx('计算口径与工程约束', 'Calculation & Engineering Guardrail')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              <tr>
                <td className="px-3 py-2 font-medium text-slate-900">
                  {tx('Net Sale Amt (商品行净额)', 'Net Sale Amt (Line Net Sales)')}
                </td>
                <td className="px-3 py-2 font-mono text-slate-700">ADS.V_FR_SALES_LINE_DETAIL</td>
                <td className="px-3 py-2 text-slate-600">
                  {tx(
                    '行级商品净销售额，用于 Sales Analysis、Customer/Style/Cover、Rep Product Mix、My Reports。',
                    'Line-level merchandise net sales used across Sales Analysis, Customer/Style/Cover, Rep Product Mix, and My Reports.',
                  )}
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-medium text-slate-900">
                  {tx('InvHdrNetSales (抬头净额)', 'InvHdrNetSales (Invoice Header Net)')}
                </td>
                <td className="px-3 py-2 font-mono text-slate-700">ADS.V_FR_INVOICE_SEARCH</td>
                <td className="px-3 py-2 text-slate-600">
                  {tx(
                    '发票抬头汇总净额（含运费/附加费口径），严格与明细分离展示，严禁跨粒度直接 JOIN 导致翻倍扇出。',
                    'Invoice header net total (including freight & fuel surcharges), strictly separated from detail lines to prevent fan-out duplication.',
                  )}
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-medium text-slate-900">
                  AUP / % of $ / Gross Margin %
                </td>
                <td className="px-3 py-2 font-mono text-slate-700">
                  {tx('聚合后比率计算', 'Post-Aggregation Ratio')}
                </td>
                <td className="px-3 py-2 text-slate-600">
                  {tx('统一按 ', 'Always computed via ')}
                  <code className="bg-slate-100 px-1 rounded">
                    {tx('SUM(分子) / NULLIF(SUM(分母), 0)', 'SUM(num) / NULLIF(SUM(den), 0)')}
                  </code>
                  {tx(' 聚合计算，绝不对明细行直接求 AVG。', ' after aggregation—never AVG over raw lines.')}
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-medium text-slate-900">
                  {tx('Ship + Open 联合视图', 'Ship + Open Combined View')}
                </td>
                <td className="px-3 py-2 font-mono text-slate-700">
                  SHIP_AGG FULL OUTER JOIN OPEN_AGG
                </td>
                <td className="px-3 py-2 text-slate-600">
                  {tx(
                    '先分别按公共维度 GROUP BY 再外连接；发票日期筛选仅作用于 Ship，不误杀当前最新 Open Orders 快照。',
                    'Aggregates Ship and Open separately by shared dimensions before FULL OUTER JOIN; invoice date filters apply only to Ship so current backlog stays intact.',
                  )}
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-medium text-slate-900">
                  {tx('敏华财年规则 (Fiscal Calendar)', 'Fiscal Calendar Rules')}
                </td>
                <td className="px-3 py-2 font-mono text-slate-700">
                  ODS.V_MERGED_FISCAL_CALENDAR
                </td>
                <td className="px-3 py-2 text-slate-600">
                  {tx(
                    '精确兼容 FY2025（9 个月过渡期）与 FY2026 起 4 月 1 日起始财年（Period 01–12，Q1–Q4）。',
                    'Supports the 9-month FY2025 transition period and April 1 fiscal year start from FY2026 onward (Periods 01–12, Q1–Q4).',
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
});
