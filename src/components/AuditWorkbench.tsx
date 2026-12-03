import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Database, ShieldAlert, ArrowRight } from 'lucide-react';
import {
  FFI_INVOICE_BENCHMARKS,
  MANWAHCRM_READY_TABLES,
  MISSING_ASSETS,
  OPEN_ORDERS_BENCHMARKS,
} from '../utils/migrationData';
import {
  compute2026ReconciliationBridge,
  computeFanOutOverstatement,
  computeOpenOrdersTotals,
  formatCurrency,
  formatInteger,
  formatPercent,
} from '../utils/docSearch';
import { HanaHealthPanel } from './HanaHealthPanel';

const STORAGE_KEY = 'sm_ffi_missing_assets_checked_v1';

interface AuditWorkbenchProps {
  onOpenDeliverable: (docId: string) => void;
}

export function AuditWorkbench({ onOpenDeliverable }: AuditWorkbenchProps) {
  const [simulateFanOut, setSimulateFanOut] = useState(false);
  const [checkedAssets, setCheckedAssets] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? (JSON.parse(saved) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(checkedAssets));
    } catch {
      // Storage unavailable
    }
  }, [checkedAssets]);

  const row2026 = FFI_INVOICE_BENCHMARKS.find((r) => r.year === 2026)!;
  const bridge2026 = useMemo(() => compute2026ReconciliationBridge(row2026), [row2026]);
  const openTotals = useMemo(() => computeOpenOrdersTotals(OPEN_ORDERS_BENCHMARKS), []);

  const completedAssetCount = MISSING_ASSETS.filter((a) => checkedAssets[a.id]).length;

  const toggleAsset = (id: string) => {
    setCheckedAssets((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-8">
      {/* Top KPI Summary Strip */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-200 pb-4 mb-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">实测黄金对账基准与排雷工作台</h1>
            <p className="mt-1 text-sm text-slate-600">
              所有数值均直接基于本仓库 16 份原始业务 CSV（数据快照截至 2026-08-29）精确计算，作为 SAP HANA 列存数仓入仓与帆软上线 UAT 验收的唯一基准。
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span>精度门槛 ≤ $0.01</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onOpenDeliverable('analyst-02')}
              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
            >
              查看 UAT 对账 SQL
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="border-r-0 sm:border-r border-slate-200 pr-0 sm:pr-5">
            <div className="text-xs font-medium text-slate-500">2026 FFI 抬头净额 vs 明细净额对账残差</div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
              {formatCurrency(bridge2026.residual)}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              $886,503.87 差异已 100% 拆解对平
            </div>
          </div>

          <div className="border-r-0 lg:border-r border-slate-200 pr-0 lg:pr-5">
            <div className="text-xs font-medium text-slate-500">Outer Join 抬头扇出最大虚增倍数</div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-red-700 tabular-nums">
              9.78x
            </div>
            <div className="mt-1 text-xs text-slate-500">
              2022 FFI $1.00亿 → 误算为 $9.82亿
            </div>
          </div>

          <div className="border-r-0 sm:border-r border-slate-200 pr-0 sm:pr-5">
            <div className="text-xs font-medium text-slate-500">双公司在手未结订单总额 (OpenDollars)</div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {formatCurrency(openTotals.openDollars)}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              {formatInteger(openTotals.distinctOrders)} 笔唯一订单 · {formatInteger(openTotals.qtyOpen)} 件未发
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500">FFI_Style 主键重复去重基数</div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-amber-700 tabular-nums">
              27,409 / 29,661
            </div>
            <div className="mt-1 text-xs text-slate-500">
              拦截 689 组重复款号（最高 13 倍翻倍）
            </div>
          </div>
        </div>
      </section>

      {/* Live SAP HANA Operations Health Panel */}
      <HanaHealthPanel />

      {/* Section 1: FFI 2022-2026 Golden Benchmarks + Interactive Fan-Out Simulator */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              01. FFI 2022–2026 发票双口径黄金对账表（含扇出陷阱实时模拟）
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              对比安全分表后的真实抬头净额（DW.FACT_INVOICE_HEADER）与沿用原 QlikView Outer Join 直接 SUM 的虚增灾难。
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 shrink-0">
            <button
              type="button"
              onClick={() => setSimulateFanOut(false)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                !simulateFanOut
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              正确架构：物理分表口径
            </button>
            <button
              type="button"
              onClick={() => setSimulateFanOut(true)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                simulateFanOut
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-red-700'
              }`}
            >
              模拟错误：Outer Join 扇出
            </button>
          </div>
        </div>

        {simulateFanOut && (
          <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
            <div>
              <strong className="font-semibold">警告：当前展示“错误宽表直接 SUM 抬头净额”的实测后果。</strong>
              原脚本将 Header 与 Detail 按 (InvoiceNo, OrderNo) 做 Outer Join，导致每张发票的抬头金额在每行明细重复 3~10 次。
              在 SAP HANA 列存数仓中，必须使用独立的 <code className="font-mono">ADS.V_FR_SALES_INVOICE_HEADER</code> 汇总抬头指标！
            </div>
          </div>
        )}

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                <th className="px-2.5 py-2.5 text-left font-semibold whitespace-nowrap">年份</th>
                <th className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">明细行</th>
                <th className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">发票数</th>
                <th className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">发货件数</th>
                <th className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">
                  明细净额
                  <div className="text-[10px] font-normal text-slate-500">NET_SALE_AMT</div>
                </th>
                <th className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">
                  总成本
                  <div className="text-[10px] font-normal text-slate-500">TOTAL_COST</div>
                </th>
                <th className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">毛利率</th>
                <th className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">
                  {simulateFanOut ? (
                    <span className="text-red-700">
                      错误抬头净额
                      <div className="text-[10px] font-normal text-red-600">Outer Join 扇出</div>
                    </span>
                  ) : (
                    <span>
                      真实抬头净额
                      <div className="text-[10px] font-normal text-slate-500">INV_HDR_NET_SALES</div>
                    </span>
                  )}
                </th>
                <th className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">
                  {simulateFanOut ? '虚增倍数' : '燃油附加费'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {FFI_INVOICE_BENCHMARKS.map((row) => {
                const overstatement = computeFanOutOverstatement(row);
                return (
                  <tr key={row.year} className="hover:bg-slate-50/80">
                    <td className="px-2.5 py-2.5 font-semibold text-slate-900">
                      {row.year}
                      {row.note && (
                        <div className="text-[11px] font-normal text-amber-700 max-w-[140px] leading-snug">{row.note}</div>
                      )}
                    </td>
                    <td className="px-2.5 py-2.5 text-right text-slate-700 whitespace-nowrap">{formatInteger(row.detailRows)}</td>
                    <td className="px-2.5 py-2.5 text-right text-slate-700 whitespace-nowrap">
                      {formatInteger(row.headerInvoices)}
                      {row.orphanHeaders !== null && (
                        <div className="text-[10px] text-slate-400">孤儿 {row.orphanHeaders}</div>
                      )}
                    </td>
                    <td className="px-2.5 py-2.5 text-right text-slate-700 whitespace-nowrap">{formatInteger(row.qtyShipped)}</td>
                    <td className="px-2.5 py-2.5 text-right font-medium text-slate-900 whitespace-nowrap">
                      {formatCurrency(row.detailNetSaleAmt)}
                    </td>
                    <td className="px-2.5 py-2.5 text-right text-slate-700 whitespace-nowrap">{formatCurrency(row.totalCost)}</td>
                    <td className="px-2.5 py-2.5 text-right font-medium text-slate-800 whitespace-nowrap">
                      {formatPercent(row.grossMarginPct)}
                    </td>
                    <td
                      className={`px-2.5 py-2.5 text-right font-mono font-semibold whitespace-nowrap ${
                        simulateFanOut && row.naiveJoinInflatedHeaderNet !== null
                          ? 'bg-red-50 text-red-700'
                          : 'text-blue-700'
                      }`}
                    >
                      {simulateFanOut
                        ? formatCurrency(row.naiveJoinInflatedHeaderNet)
                        : formatCurrency(row.trueHeaderNetSales)}
                    </td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                      {simulateFanOut ? (
                        row.fanOutMultiplier !== null ? (
                          <div className="font-semibold text-red-700">
                            {row.fanOutMultiplier.toFixed(2)}x
                            <div className="text-[10px] font-normal text-red-600">
                              +{formatCurrency(overstatement)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )
                      ) : (
                        <span className="text-slate-700">{formatCurrency(row.fuelSurcharge)}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* 2026 Exact $0.00 Reconciliation Bridge */}
        <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-xs font-semibold text-slate-900">
              2026 FFI 抬头净额 vs 明细净额差额精确归因桥（9,280 笔匹配发票 + 111 笔 $0 孤儿抬头）
            </h3>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              对账残差：{formatCurrency(bridge2026.residual)} (完全对平)
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs tabular-nums">
            <div className="rounded border border-slate-200 bg-white p-3">
              <div className="text-slate-500">抬头净额 (InvHdrNetSales)</div>
              <div className="mt-1 font-mono font-semibold text-slate-900">
                {formatCurrency(bridge2026.headerNetSales)}
              </div>
            </div>
            <div className="rounded border border-slate-200 bg-white p-3">
              <div className="text-slate-500">明细净额 (NetSaleAmt)</div>
              <div className="mt-1 font-mono font-semibold text-slate-900">
                {formatCurrency(bridge2026.detailNetSaleAmt)}
              </div>
            </div>
            <div className="rounded border border-slate-200 bg-white p-3">
              <div className="text-slate-500">总口径差额 (Header - Detail)</div>
              <div className="mt-1 font-mono font-semibold text-amber-700">
                {formatCurrency(bridge2026.totalGap)}
              </div>
            </div>
            <div className="rounded border border-slate-200 bg-white p-3">
              <div className="text-slate-500">归因 1：明细订单折扣 (抬头未扣)</div>
              <div className="mt-1 font-mono font-semibold text-blue-700">
                {formatCurrency(bridge2026.orderDiscountAmt)}
              </div>
            </div>
            <div className="rounded border border-slate-200 bg-white p-3">
              <div className="text-slate-500">归因 2：抬头非库存项/杂项差</div>
              <div className="mt-1 font-mono font-semibold text-blue-700">
                {formatCurrency(bridge2026.headerVsDetailGrossDiff)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: SMI & FFI OpenOrders Real Benchmark */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-1">
          02. SMI &amp; FFI 双公司在手未结订单基准（2026-08-29 快照）
        </h2>
        <p className="text-xs text-slate-500 mb-4">
          对应帆软报表 <code className="font-mono text-slate-700">03_OpenOrders_Backlog.cpt</code> 顶部汇总卡验收数字。
        </p>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                <th className="px-3.5 py-2.5 text-left font-semibold">公司</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">总行数</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">唯一订单数</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">客户数</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">未结金额 (OpenDollars)</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">QtyOpen</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">QtyComplete</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">QtyScheduled</th>
                <th className="px-3.5 py-2.5 text-left font-semibold">已发现脏数据与拦截规则</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {OPEN_ORDERS_BENCHMARKS.map((r) => (
                <tr key={r.companyCode} className="hover:bg-slate-50/80">
                  <td className="px-3.5 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                    {r.companyCode}
                    <div className="text-[11px] font-normal text-slate-500">{r.companyName}</div>
                  </td>
                  <td className="px-3.5 py-2.5 text-right">{formatInteger(r.rowCount)}</td>
                  <td className="px-3.5 py-2.5 text-right">{formatInteger(r.distinctOrders)}</td>
                  <td className="px-3.5 py-2.5 text-right">{formatInteger(r.distinctCustomers)}</td>
                  <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-slate-900">
                    {formatCurrency(r.openDollars)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right">{formatInteger(r.qtyOpen)}</td>
                  <td className="px-3.5 py-2.5 text-right">{formatInteger(r.qtyComplete)}</td>
                  <td className="px-3.5 py-2.5 text-right">{formatInteger(r.qtyScheduled)}</td>
                  <td className="px-3.5 py-2.5 text-amber-800">{r.anomalyNote}</td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-semibold text-slate-900">
                <td className="px-3.5 py-2.5">双公司合计</td>
                <td className="px-3.5 py-2.5 text-right">{formatInteger(openTotals.rowCount)}</td>
                <td className="px-3.5 py-2.5 text-right">{formatInteger(openTotals.distinctOrders)}</td>
                <td className="px-3.5 py-2.5 text-right">{formatInteger(openTotals.distinctCustomers)}</td>
                <td className="px-3.5 py-2.5 text-right font-mono text-blue-700">
                  {formatCurrency(openTotals.openDollars)}
                </td>
                <td className="px-3.5 py-2.5 text-right">{formatInteger(openTotals.qtyOpen)}</td>
                <td className="px-3.5 py-2.5 text-right">{formatInteger(openTotals.qtyComplete)}</td>
                <td className="px-3.5 py-2.5 text-right">{formatInteger(openTotals.qtyScheduled)}</td>
                <td className="px-3.5 py-2.5 text-slate-600 font-normal">
                  上线验收须与顶部 KPI 卡逐位对平
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 3: SAP HANA MANWAHCRM 14 Ready Source Tables */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Database className="h-4 w-4 text-blue-700" />
              03. SAP HANA <code className="font-mono text-sm">MANWAHCRM</code> 14 张已建源表与零拷贝适配映射（Java 后端已就绪）
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              全部 14 张 ERP 贴源表均已由 Java 后端建表，数仓通过 <code className="font-mono">ODS.V_SRC_*</code> 视图直连读取并执行 <code className="font-mono">UAT-00</code> 前置查数核验。
            </p>
          </div>
          <div className="text-xs font-medium text-emerald-700 tabular-nums">
            已就绪 {MANWAHCRM_READY_TABLES.length} / 14 张（SMI 7 张 · FFI 7 张）
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                <th className="px-3.5 py-2 text-left font-semibold">公司域</th>
                <th className="px-3.5 py-2 text-left font-semibold">MANWAHCRM 物理表名</th>
                <th className="px-3.5 py-2 text-left font-semibold">数仓零拷贝适配视图</th>
                <th className="px-3.5 py-2 text-left font-semibold">业务职责</th>
                <th className="px-3.5 py-2 text-left font-semibold">状态</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {MANWAHCRM_READY_TABLES.map((t) => (
                <tr key={t.tableName} className="hover:bg-slate-50/80">
                  <td className="px-3.5 py-2 font-mono font-semibold text-slate-700">{t.domain}</td>
                  <td className="px-3.5 py-2 font-mono font-semibold text-slate-900">
                    MANWAHCRM.{t.tableName}
                  </td>
                  <td className="px-3.5 py-2 font-mono text-blue-700">{t.adapterView}</td>
                  <td className="px-3.5 py-2 text-slate-600">{t.roleDesc}</td>
                  <td className="px-3.5 py-2 text-emerald-700 font-medium whitespace-nowrap">
                    已建表就绪
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 4: Remaining 4 Non-ERP Items Checklist */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              04. 剩余待补与待核验清单（4 项非 ERP 配置及历史年份核查）
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              14 张核心 ERP 源表已就绪；仅需完成以下 4 项手工配置导入与历史年份核验即可全链路切换（本地自动保存勾选进度）。
            </p>
          </div>
          <div className="text-xs font-medium text-slate-700 tabular-nums">
            已完成 <span className="font-mono font-bold text-blue-700">{completedAssetCount}</span> / {MISSING_ASSETS.length} 项
          </div>
        </div>

        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
          {MISSING_ASSETS.map((item) => {
            const done = Boolean(checkedAssets[item.id]);
            return (
              <label
                key={item.id}
                className={`flex items-start gap-3.5 px-4 py-3.5 cursor-pointer transition-colors hover:bg-slate-50 ${
                  done ? 'bg-slate-50/70' : 'bg-white'
                }`}
              >
                <input
                  type="checkbox"
                  checked={done}
                  onChange={() => toggleAsset(item.id)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        item.priority === 'P0' ? 'text-red-700' : 'text-amber-700'
                      }`}
                    >
                      [{item.priority}]
                    </span>
                    <span className={`text-sm font-medium ${done ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                      {item.assetName}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="text-xs text-slate-500">计划：{item.targetDay}</span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="text-xs text-slate-500">{item.owner}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono text-slate-600">{item.sourcePath}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" />
                      {item.impact}
                    </span>
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      </section>
    </div>
  );
}
