import { useEffect, useState } from 'react';
import type {
  BiSkin,
  BiUserProfile,
  HanaSnapshotStatusInfo,
  HanaStatusInfo,
} from '../bi-core/types';
import { biApi } from '../bi-core/apiClient';
import { getSkinPalette } from '../components/skinStyles';

interface HowToViewProps {
  skin: BiSkin;
  user: BiUserProfile;
  hanaStatus: HanaStatusInfo;
  batchId: string;
  etlDate: string;
  sliceWindowYears: string[];
}

export function HowToView({
  skin,
  user,
  hanaStatus,
  batchId,
  etlDate,
  sliceWindowYears,
}: HowToViewProps) {
  const palette = getSkinPalette(skin);
  const [liveStatus, setLiveStatus] = useState<HanaStatusInfo>(hanaStatus);
  const [snapshotStatus, setSnapshotStatus] = useState<HanaSnapshotStatusInfo | null>(null);
  const [pinging, setPinging] = useState(false);
  const [syncingSnapshot, setSyncingSnapshot] = useState(false);
  const [pingFeedback, setPingFeedback] = useState<string | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void biApi
      .getHealthDiagnostics()
      .then((res) => {
        if (!active) return;
        setLiveStatus(res.hana);
        setSnapshotStatus(res.snapshot);
      })
      .catch(() => {
        // Keep initial bootstrap status if health endpoint is temporarily unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const handlePingHana = async () => {
    setPinging(true);
    setPingFeedback(null);
    try {
      const res = await biApi.pingHana();
      setLiveStatus(res.hana);
      if (res.snapshot) setSnapshotStatus(res.snapshot);
      if (res.ok) {
        setPingFeedback(
          `SELECT 1 FROM DUMMY 真握手通过（${res.latencyMs}ms）· HANA 时间: ${res.serverTimestamp ?? 'OK'}`,
        );
      } else {
        setPingFeedback(`握手未通过：${res.error ?? res.hana.message}`);
      }
    } catch (err) {
      setPingFeedback(
        `探测请求失败：${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setPinging(false);
    }
  };

  const handleSyncSnapshot = async () => {
    setSyncingSnapshot(true);
    setSyncFeedback(null);
    try {
      const res = await biApi.syncHanaSnapshot();
      setLiveStatus(res.hana);
      setSnapshotStatus(res.snapshot);
      if (res.ok && res.meta) {
        setSyncFeedback(
          `落盘快照同步完成（${res.meta.durationMs}ms）· 明细 ${res.meta.rowCounts.salesLines.toLocaleString()} 行 / 抬头 ${res.meta.rowCounts.invoiceHeaders.toLocaleString()} 行 / 在手 ${res.meta.rowCounts.openOrders.toLocaleString()} 行`,
        );
      } else {
        setSyncFeedback(`未更新落盘快照：${res.error ?? '已保留上一版可用快照'}`);
      }
    } catch (err) {
      setSyncFeedback(
        `快照触发失败：${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setSyncingSnapshot(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-2">
        <h1 className={`text-xl font-bold tracking-tight ${palette.headingText}`}>
          How To &amp; 数据口径说明
        </h1>
        <div className="text-xs text-slate-500 tabular-nums">
          ETL Batch: {batchId} · {etlDate}
        </div>
      </div>

      {/* Data Source, Handshake & Overnight Disk Snapshot Diagnostics */}
      <section className={palette.panelBorder}>
        <div className={`px-3 py-1.5 text-xs ${palette.panelHeader}`}>
          数据源连接、低压熔断保护与凌晨落盘快照诊断面板
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 text-xs">
          <div className="p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">① 真握手探活与连接池限流</span>
              <button
                type="button"
                disabled={pinging}
                onClick={() => void handlePingHana()}
                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {pinging ? '探测中...' : '实时握手测试'}
              </button>
            </div>
            <div className="font-semibold text-slate-900">
              {liveStatus.mode === 'hana'
                ? liveStatus.verified
                  ? 'SAP HANA 直连模式（已通过 DUMMY 真握手）'
                  : 'SAP HANA 连接池已就绪（待握手/异常）'
                : '内置镜像预览模式（HANA .env 留空待填）'}
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {liveStatus.message}
              <br />
              只读池上限 {liveStatus.readPoolMax ?? 3} · 并发限流 ≤{' '}
              {liveStatus.maxConcurrentQueries ?? 2}（当前活跃 {liveStatus.activeQueries ?? 0} / 排队{' '}
              {liveStatus.queuedQueries ?? 0}）· 熔断器：
              <span
                className={
                  liveStatus.circuitState === 'OPEN'
                    ? 'font-semibold text-red-700'
                    : 'font-semibold text-emerald-700'
                }
              >
                {liveStatus.circuitState ?? 'CLOSED'}
              </span>
            </p>
            {pingFeedback && (
              <div
                className={`rounded px-2 py-1 text-[11px] ${
                  liveStatus.verified
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-amber-50 text-amber-900 border border-amber-200'
                }`}
              >
                {pingFeedback}
              </div>
            )}
          </div>

          <div className="p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">② 凌晨单次拉取落盘与崩库兜底</span>
              {user.canEditMasterData && (
                <button
                  type="button"
                  disabled={syncingSnapshot || liveStatus.mode !== 'hana'}
                  onClick={() => void handleSyncSnapshot()}
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {syncingSnapshot ? '拉取中...' : '手动拉取落盘快照'}
                </button>
              )}
            </div>
            <div className="font-semibold text-slate-900">
              {snapshotStatus?.dataOrigin === 'hana-snapshot'
                ? '当前切片数据源：HANA 落盘快照（白天零 HANA 压力）'
                : '当前切片数据源：内置镜像（尚未拉取 HANA 落盘快照）'}
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              定时策略：{snapshotStatus?.scheduleLabel ?? '每日 03:00 低峰单次拉取（近 3 年）'}
              <br />
              上次落盘：{snapshotStatus?.lastSyncedAt ? snapshotStatus.lastSyncedAt.replace('T', ' ').slice(0, 19) + ' UTC' : '暂无本地 HANA 快照'}
              {snapshotStatus && (
                <>
                  <br />
                  快照行数：明细 {snapshotStatus.rowCounts.salesLines.toLocaleString()} / 抬头{' '}
                  {snapshotStatus.rowCounts.invoiceHeaders.toLocaleString()} / 在手{' '}
                  {snapshotStatus.rowCounts.openOrders.toLocaleString()} · 崩库兜底：
                  {snapshotStatus.fallbackEnabled ? `已开启（已兜底 ${snapshotStatus.fallbackCount} 次）` : '未开启'}
                </>
              )}
            </p>
            {syncFeedback && (
              <div className="rounded px-2 py-1 text-[11px] bg-slate-50 text-slate-800 border border-slate-200">
                {syncFeedback}
              </div>
            )}
          </div>

          <div className="p-3 space-y-1">
            <div className="text-slate-500">当前登录角色与双模式路由</div>
            <div className="font-semibold text-slate-900">
              {user.displayName} · {user.roleTitle}
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              行级隔离：<span className="font-mono">{user.scopeType} ({user.scopeValue})</span> · 成本/毛利列：
              {user.canViewCost ? '授权可见 (CAN_VIEW_COST=1)' : '服务端物理剔除 (CAN_VIEW_COST=0)'}
              <br />
              Mode A 切片 ({sliceWindowYears.join('/')}) 零压直出；Mode B 实时查 HANA 并在崩库/熔断时自动无缝降级到本地快照。
            </p>
          </div>
        </div>
      </section>

      {/* Green-White-Gray Associative Rules */}
      <section className={palette.panelBorder}>
        <div className={`px-3 py-1.5 text-xs ${palette.panelHeader}`}>
          01. QlikView 绿-白-灰关联引擎交互指南
        </div>
        <div className="p-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="border border-slate-200 p-3">
            <div className="flex items-center gap-2 font-semibold text-slate-900 mb-1.5">
              <span className="inline-block h-3.5 w-6 bg-[#22C55E] border border-emerald-700" />
              绿色（Selected · 已选中）
            </div>
            <p className="text-slate-600 leading-relaxed">
              当前显式勾选的筛选值，自动置顶显示，并同步记录至左侧 Current Selections 与顶部历史栈（支持 Back / Forward 回退）。
            </p>
          </div>
          <div className="border border-slate-200 p-3">
            <div className="flex items-center gap-2 font-semibold text-slate-900 mb-1.5">
              <span className="inline-block h-3.5 w-6 bg-white border border-slate-400" />
              白色（Possible · 关联可选）
            </div>
            <p className="text-slate-600 leading-relaxed">
              在当前其他维度筛选条件下存在真实业务记录的可选值，居中排列。点击可叠加多选。
            </p>
          </div>
          <div className="border border-slate-200 p-3">
            <div className="flex items-center gap-2 font-semibold text-slate-900 mb-1.5">
              <span className="inline-block h-3.5 w-6 bg-[#D1D5DB] border border-slate-400" />
              灰色（Excluded · 冲突沉底）
            </div>
            <p className="text-slate-600 leading-relaxed">
              与当前筛选无交集的值不隐藏、沉底展示。直接点击灰色项会自动清除未锁定的冲突条件并选中；若冲突维度已 Lock，则闪烁锁定图标拦截。
            </p>
          </div>
        </div>
      </section>

      {/* Metric Governance & Reconciliation */}
      <section className={palette.panelBorder}>
        <div className={`px-3 py-1.5 text-xs ${palette.panelHeader}`}>
          02. 财务与业务核心指标口径边界（防扇出红线）
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead>
              <tr className={palette.tableHeaderBg}>
                <th className="px-3 py-2 text-left font-semibold">指标 / 视图</th>
                <th className="px-3 py-2 text-left font-semibold">HANA 权威宽表</th>
                <th className="px-3 py-2 text-left font-semibold">计算口径与工程约束</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              <tr>
                <td className="px-3 py-2 font-medium text-slate-900">Net Sale Amt (商品行净额)</td>
                <td className="px-3 py-2 font-mono text-slate-700">ADS.V_FR_SALES_LINE_DETAIL</td>
                <td className="px-3 py-2 text-slate-600">
                  行级商品净销售额，用于 Sales Analysis、Customer/Style/Cover、Rep Product Mix、My Reports。
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-medium text-slate-900">InvHdrNetSales (抬头净额)</td>
                <td className="px-3 py-2 font-mono text-slate-700">ADS.V_FR_INVOICE_SEARCH</td>
                <td className="px-3 py-2 text-slate-600">
                  发票抬头汇总净额（含运费/附加费口径），严格与明细分离展示，严禁跨粒度直接 JOIN 导致翻倍扇出。
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-medium text-slate-900">AUP / % of $ / Gross Margin %</td>
                <td className="px-3 py-2 font-mono text-slate-700">聚合后比率计算</td>
                <td className="px-3 py-2 text-slate-600">
                  统一按 <code className="bg-slate-100 px-1 rounded">SUM(分子) / NULLIF(SUM(分母), 0)</code> 聚合计算，绝不对明细行直接求 AVG。
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-medium text-slate-900">Ship + Open 联合视图</td>
                <td className="px-3 py-2 font-mono text-slate-700">SHIP_AGG FULL OUTER JOIN OPEN_AGG</td>
                <td className="px-3 py-2 text-slate-600">
                  先分别按公共维度 GROUP BY 再外连接；发票日期筛选仅作用于 Ship，不误杀当前最新 Open Orders 快照。
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-medium text-slate-900">敏华财年规则 (Fiscal Calendar)</td>
                <td className="px-3 py-2 font-mono text-slate-700">ODS.V_MERGED_FISCAL_CALENDAR</td>
                <td className="px-3 py-2 text-slate-600">
                  精确兼容 FY2025（9 个月过渡期）与 FY2026 起 4 月 1 日起始财年（Period 01–12，Q1–Q4）。
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
