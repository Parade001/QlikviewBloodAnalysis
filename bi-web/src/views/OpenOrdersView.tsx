import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Download,
  Layers,
  Search,
  Table2,
} from 'lucide-react';
import type { BiSkin, OpenOrderSliceRow } from '../bi-core/types';
import { formatCurrency, formatNumber } from '../bi-core/associativeEngine';
import { biApi } from '../bi-core/apiClient';
import { getSkinPalette } from '../components/skinStyles';

interface OpenOrdersViewProps {
  skin: BiSkin;
  rows: OpenOrderSliceRow[];
  canExportRaw: boolean;
  company: 'ALL' | 'SMI' | 'FFI';
  onSelectCompany: (company: 'ALL' | 'SMI' | 'FFI') => void;
}

type OpenViewMode = 'hierarchical' | 'flat';

interface RepGroup {
  salesRep: string;
  openDollars: number;
  openQty: number;
  complQty: number;
  schedQty: number;
  customers: Array<{
    customer: string;
    openDollars: number;
    openQty: number;
    complQty: number;
    schedQty: number;
    orders: Array<{
      orderNo: string;
      customerPo: string;
      orderDate: string;
      shipDate: string;
      schedStatus: string;
      openDollars: number;
      openQty: number;
      complQty: number;
      schedQty: number;
      hasAnomaly: boolean;
      lines: OpenOrderSliceRow[];
    }>;
  }>;
}

export function OpenOrdersView({
  skin,
  rows,
  canExportRaw,
  company,
  onSelectCompany,
}: OpenOrdersViewProps) {
  const palette = getSkinPalette(skin);
  const [viewMode, setViewMode] = useState<OpenViewMode>('hierarchical');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyAnomalies, setOnlyAnomalies] = useState(false);
  const [collapsedReps, setCollapsedReps] = useState<Record<string, boolean>>({});
  const [expandedOrders, setExpandedOrders] = useState<Record<string, boolean>>({});
  const [exporting, setExporting] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (onlyAnomalies && !(r.lateFlag || r.isNegativeScheduled || r.isAbnormalOrderDate)) {
        return false;
      }
      if (!q) return true;
      const hay = `${r.orderNo} ${r.customerPo} ${r.customer} ${r.salesRep} ${r.style} ${r.covers} ${r.orderLineTag1} ${r.orderLineTag2}`.toLowerCase();
      return hay.includes(q);
    });
    if (viewMode === 'flat') {
      return [...list].sort((a, b) => {
        const scoreA =
          (a.isAbnormalOrderDate ? 4 : 0) +
          (a.isNegativeScheduled ? 2 : 0) +
          (a.lateFlag ? 1 : 0);
        const scoreB =
          (b.isAbnormalOrderDate ? 4 : 0) +
          (b.isNegativeScheduled ? 2 : 0) +
          (b.lateFlag ? 1 : 0);
        if (scoreB !== scoreA) return scoreB - scoreA;
        return b.openDollars - a.openDollars;
      });
    }
    return list;
  }, [rows, searchQuery, onlyAnomalies, viewMode]);

  const summary = useMemo(() => {
    let openDollars = 0;
    let openQty = 0;
    let complQty = 0;
    let schedQty = 0;
    let lateCount = 0;
    let negSchedCount = 0;
    let abnormalDateCount = 0;
    for (const r of filtered) {
      openDollars += r.openDollars;
      openQty += r.openQty;
      complQty += r.complQty;
      schedQty += r.schedQty;
      if (r.lateFlag) lateCount += 1;
      if (r.isNegativeScheduled) negSchedCount += 1;
      if (r.isAbnormalOrderDate) abnormalDateCount += 1;
    }
    return {
      openDollars,
      openQty,
      complQty,
      schedQty,
      lateCount,
      negSchedCount,
      abnormalDateCount,
      totalAnomalies: lateCount + negSchedCount + abnormalDateCount,
    };
  }, [filtered]);

  const groupedHierarchy = useMemo<RepGroup[]>(() => {
    const repMap = new Map<
      string,
      {
        openDollars: number;
        openQty: number;
        complQty: number;
        schedQty: number;
        custMap: Map<
          string,
          {
            openDollars: number;
            openQty: number;
            complQty: number;
            schedQty: number;
            orderMap: Map<
              string,
              {
                orderNo: string;
                customerPo: string;
                orderDate: string;
                shipDate: string;
                schedStatus: string;
                openDollars: number;
                openQty: number;
                complQty: number;
                schedQty: number;
                hasAnomaly: boolean;
                lines: OpenOrderSliceRow[];
              }
            >;
          }
        >;
      }
    >();

    for (const r of filtered) {
      let rep = repMap.get(r.salesRep);
      if (!rep) {
        rep = { openDollars: 0, openQty: 0, complQty: 0, schedQty: 0, custMap: new Map() };
        repMap.set(r.salesRep, rep);
      }
      rep.openDollars += r.openDollars;
      rep.openQty += r.openQty;
      rep.complQty += r.complQty;
      rep.schedQty += r.schedQty;

      let cust = rep.custMap.get(r.customer);
      if (!cust) {
        cust = { openDollars: 0, openQty: 0, complQty: 0, schedQty: 0, orderMap: new Map() };
        rep.custMap.set(r.customer, cust);
      }
      cust.openDollars += r.openDollars;
      cust.openQty += r.openQty;
      cust.complQty += r.complQty;
      cust.schedQty += r.schedQty;

      let ord = cust.orderMap.get(r.orderNo);
      if (!ord) {
        ord = {
          orderNo: r.orderNo,
          customerPo: r.customerPo,
          orderDate: r.orderDate,
          shipDate: r.shipDate,
          schedStatus: r.schedStatus,
          openDollars: 0,
          openQty: 0,
          complQty: 0,
          schedQty: 0,
          hasAnomaly: false,
          lines: [],
        };
        cust.orderMap.set(r.orderNo, ord);
      }
      ord.openDollars += r.openDollars;
      ord.openQty += r.openQty;
      ord.complQty += r.complQty;
      ord.schedQty += r.schedQty;
      if (r.lateFlag || r.isNegativeScheduled || r.isAbnormalOrderDate) {
        ord.hasAnomaly = true;
      }
      ord.lines.push(r);
    }

    return Array.from(repMap.entries())
      .map(([salesRep, rep]) => ({
        salesRep,
        openDollars: rep.openDollars,
        openQty: rep.openQty,
        complQty: rep.complQty,
        schedQty: rep.schedQty,
        customers: Array.from(rep.custMap.entries())
          .map(([customer, c]) => ({
            customer,
            openDollars: c.openDollars,
            openQty: c.openQty,
            complQty: c.complQty,
            schedQty: c.schedQty,
            orders: Array.from(c.orderMap.values()).sort((a, b) => b.openDollars - a.openDollars),
          }))
          .sort((a, b) => b.openDollars - a.openDollars),
      }))
      .sort((a, b) => b.openDollars - a.openDollars);
  }, [filtered]);

  const handleExportExcel = async () => {
    if (!canExportRaw || filtered.length === 0) return;
    setExporting(true);
    try {
      await biApi.downloadExcelStream({
        fileName: viewMode === 'flat' ? 'OpenOrders_NoTotals' : 'OpenOrders_Hierarchy',
        sheetName: 'OpenOrders',
        columns: [
          { header: 'Company', key: 'company', width: 10 },
          { header: 'Sales Rep', key: 'salesRep', width: 20 },
          { header: 'Customer', key: 'customer', width: 30 },
          { header: 'Order #', key: 'orderNo', width: 14 },
          { header: 'Line #', key: 'orderLineNo', width: 8 },
          { header: 'PO #', key: 'customerPo', width: 14 },
          { header: 'Order Date', key: 'orderDate', width: 13 },
          { header: 'Ship Date', key: 'shipDate', width: 13 },
          { header: 'Sched Status', key: 'schedStatus', width: 14 },
          { header: 'Style', key: 'style', width: 14 },
          { header: 'Cover', key: 'covers', width: 18 },
          { header: 'Open Dollars', key: 'openDollars', width: 14 },
          { header: 'Open Qty', key: 'openQty', width: 10 },
          { header: 'Compl Qty', key: 'complQty', width: 10 },
          { header: 'Sched Qty', key: 'schedQty', width: 10 },
          { header: 'OrderLineTag1', key: 'orderLineTag1', width: 16 },
          { header: 'OrderLineTag2', key: 'orderLineTag2', width: 16 },
        ],
        rows: filtered as unknown as Record<string, unknown>[],
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className={`text-xl font-bold tracking-tight ${palette.headingText}`}>
            Open Orders Backlog
          </h1>
          <div className="text-[11px] text-slate-500">
            ADS.V_FR_OPEN_ORDERS · 支持分级汇总（Rep → Customer → Order）与无小计平铺宽表（含 OrderLineTag1/2 与异常审计）
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Dual View Toggle */}
          <div className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('hierarchical')}
              className={`inline-flex items-center gap-1 rounded-xs px-2.5 py-1 font-medium whitespace-nowrap transition-colors ${
                viewMode === 'hierarchical'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Open Orders (分级)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('flat')}
              className={`inline-flex items-center gap-1 rounded-xs px-2.5 py-1 font-medium whitespace-nowrap transition-colors ${
                viewMode === 'flat'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Open Orders (No Totals)
            </button>
          </div>

          {/* Company quick switch */}
          <div className="inline-flex rounded border border-slate-300 bg-white text-xs overflow-hidden">
            {(['ALL', 'SMI', 'FFI'] as const).map((co) => (
              <button
                key={co}
                type="button"
                onClick={() => onSelectCompany(co)}
                className={`px-2 py-1 font-medium border-r last:border-r-0 border-slate-200 whitespace-nowrap ${
                  company === co ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {co === 'ALL' ? 'All' : co}
              </button>
            ))}
          </div>

          {canExportRaw && (
            <button
              type="button"
              disabled={exporting || filtered.length === 0}
              onClick={() => void handleExportExcel()}
              className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-slate-600" />
              {exporting ? '导出中...' : '导出 Excel'}
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip + Search Bar */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-stretch">
        <div className={`${palette.panelBorder} md:col-span-3 p-2.5`}>
          <div className="text-[11px] font-medium text-slate-500">Open Dollars (未清金额)</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-slate-900 tabular-nums">
            {formatCurrency(summary.openDollars)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {filtered.length} open lines
          </div>
        </div>

        <div className={`${palette.panelBorder} md:col-span-3 p-2.5`}>
          <div className="text-[11px] font-medium text-slate-500">Open Qty / Compl / Sched</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-slate-900 tabular-nums">
            {formatNumber(summary.openQty)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            Compl {formatNumber(summary.complQty)} · Sched {formatNumber(summary.schedQty)}
          </div>
        </div>

        <div className={`${palette.panelBorder} md:col-span-3 p-2.5`}>
          <div className="flex items-center justify-between text-[11px] font-medium text-amber-800">
            <span className="inline-flex items-center gap-1">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              异常预警审计 (Audit Flags)
            </span>
            <label className="inline-flex items-center gap-1 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyAnomalies}
                onChange={(e) => setOnlyAnomalies(e.target.checked)}
              />
              仅看异常
            </label>
          </div>
          <div className="mt-1 text-[11px] text-slate-700 tabular-nums space-y-0.5">
            <div>
              逾期 Late: <strong className="font-mono text-amber-800">{summary.lateCount}</strong> · 负排产 NegSched:{' '}
              <strong className="font-mono text-amber-800">{summary.negSchedCount}</strong>
            </div>
            <div>
              异常日期 (2066+): <strong className="font-mono text-red-700">{summary.abnormalDateCount}</strong>
            </div>
          </div>
        </div>

        <div className={`${palette.panelBorder} md:col-span-3 p-2.5 flex flex-col justify-between`}>
          <label htmlFor="open-order-search" className="text-[11px] font-medium text-slate-600">
            实时订单/PO/Tag 检索
          </label>
          <div className="relative mt-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              id="open-order-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Order# / PO# / Customer / Tag..."
              className="w-full rounded border border-slate-300 bg-white py-1.5 pl-7 pr-2 text-xs focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Main Open Orders Grid */}
      {viewMode === 'hierarchical' ? (
        <section className={palette.panelBorder}>
          <div className={`px-3 py-1.5 text-xs flex items-center justify-between ${palette.panelHeader}`}>
            <span>Open Orders — 分级汇总表 (Sales Rep → Customer → Order#)</span>
            <span className="text-[11px] opacity-90 tabular-nums">
              {groupedHierarchy.length} Reps · {filtered.length} Lines
            </span>
          </div>
          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-xs border-collapse tabular-nums">
              <thead className="sticky top-0 z-10">
                <tr className={palette.tableHeaderBg}>
                  <th className="px-2.5 py-1.5 text-left min-w-[240px]">Sales Rep / Customer / Order#</th>
                  <th className="px-2.5 py-1.5 text-left">PO #</th>
                  <th className="px-2.5 py-1.5 text-left">Order Date</th>
                  <th className="px-2.5 py-1.5 text-left">Ship Date</th>
                  <th className="px-2.5 py-1.5 text-left">Sched Status</th>
                  <th className="px-2.5 py-1.5 text-right">Open Dollars</th>
                  <th className="px-2.5 py-1.5 text-right">Open Qty</th>
                  <th className="px-2.5 py-1.5 text-right">Compl Qty</th>
                  <th className="px-2.5 py-1.5 text-right">Sched Qty</th>
                  <th className="px-2.5 py-1.5 text-left">Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {/* Grand Total */}
                <tr className="bg-slate-100 font-bold text-slate-900">
                  <td className="px-2.5 py-1.5" colSpan={5}>
                    Grand Total
                  </td>
                  <td className="px-2.5 py-1.5 text-right font-mono">{formatCurrency(summary.openDollars)}</td>
                  <td className="px-2.5 py-1.5 text-right font-mono">{formatNumber(summary.openQty)}</td>
                  <td className="px-2.5 py-1.5 text-right font-mono">{formatNumber(summary.complQty)}</td>
                  <td className="px-2.5 py-1.5 text-right font-mono">{formatNumber(summary.schedQty)}</td>
                  <td className="px-2.5 py-1.5 text-[11px] text-slate-600">{summary.totalAnomalies} 预警</td>
                </tr>

                {groupedHierarchy.map((rep) => {
                  const repCollapsed = Boolean(collapsedReps[rep.salesRep]);
                  return (
                    <RepGroupRows
                      key={rep.salesRep}
                      rep={rep}
                      collapsed={repCollapsed}
                      expandedOrders={expandedOrders}
                      subtotalClass={palette.subtotalRowBg}
                      onToggleRep={() =>
                        setCollapsedReps((prev) => ({
                          ...prev,
                          [rep.salesRep]: !prev[rep.salesRep],
                        }))
                      }
                      onToggleOrder={(ordKey) =>
                        setExpandedOrders((prev) => ({
                          ...prev,
                          [ordKey]: !prev[ordKey],
                        }))
                      }
                    />
                  );
                })}

                {groupedHierarchy.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-slate-400">
                      当前筛选条件下无未清订单记录
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        /* Flat View: Open Orders (No Totals) */
        <section className={palette.panelBorder}>
          <div className={`px-3 py-1.5 text-xs flex items-center justify-between ${palette.panelHeader}`}>
            <span>Open Orders (No Totals) — 无小计全字段平铺宽表</span>
            <span className="text-[11px] opacity-90 tabular-nums">{filtered.length} rows</span>
          </div>
          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-[11px] border-collapse tabular-nums">
              <thead className="sticky top-0 z-10">
                <tr className={palette.tableHeaderBg}>
                  <th className="px-1.5 py-1.5 text-left whitespace-nowrap">Co</th>
                  <th className="px-1.5 py-1.5 text-left whitespace-nowrap">Order# / L</th>
                  <th className="px-1.5 py-1.5 text-left whitespace-nowrap">Sales Rep</th>
                  <th className="px-1.5 py-1.5 text-left whitespace-nowrap">Customer</th>
                  <th className="px-1.5 py-1.5 text-left whitespace-nowrap">Order Date</th>
                  <th className="px-1.5 py-1.5 text-left whitespace-nowrap">Style / Cover</th>
                  <th className="px-1.5 py-1.5 text-right whitespace-nowrap">Open $</th>
                  <th className="px-1.5 py-1.5 text-right whitespace-nowrap">Open</th>
                  <th className="px-1.5 py-1.5 text-right whitespace-nowrap">Compl</th>
                  <th className="px-1.5 py-1.5 text-right whitespace-nowrap">Sched</th>
                  <th className="px-1.5 py-1.5 text-left whitespace-nowrap">OrderLineTag1</th>
                  <th className="px-1.5 py-1.5 text-left whitespace-nowrap">OrderLineTag2</th>
                  <th className="px-1.5 py-1.5 text-left whitespace-nowrap">Audit Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r) => {
                  const hasWarn = r.lateFlag || r.isNegativeScheduled || r.isAbnormalOrderDate;
                  const notes: string[] = [];
                  if (r.lateFlag) notes.push('LATE');
                  if (r.isNegativeScheduled) notes.push('NEG_SCHED');
                  if (r.isAbnormalOrderDate) notes.push('DATE_2066+');
                  return (
                    <tr
                      key={r.openOrderRowId}
                      className={hasWarn ? 'bg-amber-50/75 hover:bg-amber-50' : 'hover:bg-slate-50'}
                    >
                      <td className="px-1.5 py-1 font-mono font-semibold">{r.company}</td>
                      <td className="px-1.5 py-1 font-mono whitespace-nowrap">
                        {r.orderNo}-{r.orderLineNo}
                      </td>
                      <td className="px-1.5 py-1 whitespace-nowrap max-w-[104px] truncate" title={r.salesRep}>
                        {r.salesRep}
                      </td>
                      <td className="px-1.5 py-1 max-w-[140px] truncate" title={`${r.customer} (PO: ${r.customerPo})`}>
                        {r.customer}
                      </td>
                      <td
                        className={`px-1.5 py-1 font-mono whitespace-nowrap ${
                          r.isAbnormalOrderDate ? 'font-bold text-red-700' : ''
                        }`}
                      >
                        {r.orderDate}
                      </td>
                      <td className="px-1.5 py-1 max-w-[136px] truncate" title={`${r.style} · ${r.covers}`}>
                        {r.style} · <span className="text-slate-500">{r.covers}</span>
                      </td>
                      <td className="px-1.5 py-1 text-right font-mono font-medium">
                        {formatCurrency(r.openDollars)}
                      </td>
                      <td className="px-1.5 py-1 text-right font-mono">{r.openQty}</td>
                      <td className="px-1.5 py-1 text-right font-mono">{r.complQty}</td>
                      <td
                        className={`px-1.5 py-1 text-right font-mono ${
                          r.isNegativeScheduled ? 'font-bold text-red-700' : ''
                        }`}
                      >
                        {r.schedQty}
                      </td>
                      <td className="px-1.5 py-1 font-mono text-slate-700 whitespace-nowrap">
                        {r.orderLineTag1 || '-'}
                      </td>
                      <td className="px-1.5 py-1 font-mono text-slate-700 whitespace-nowrap">
                        {r.orderLineTag2 || '-'}
                      </td>
                      <td className="px-1.5 py-1 font-medium text-amber-800 whitespace-nowrap">
                        {notes.length > 0 ? notes.join(' · ') : 'OK'}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={13} className="px-4 py-8 text-center text-slate-400">
                      无匹配未清订单明细
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function RepGroupRows({
  rep,
  collapsed,
  expandedOrders,
  subtotalClass,
  onToggleRep,
  onToggleOrder,
}: {
  rep: RepGroup;
  collapsed: boolean;
  expandedOrders: Record<string, boolean>;
  subtotalClass: string;
  onToggleRep: () => void;
  onToggleOrder: (key: string) => void;
}) {
  return (
    <>
      <tr className={subtotalClass}>
        <td className="px-2.5 py-1.5" colSpan={5}>
          <button
            type="button"
            onClick={onToggleRep}
            className="inline-flex items-center gap-1.5 font-semibold text-slate-900 hover:text-blue-700"
          >
            {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            <span>Rep: {rep.salesRep}</span>
            <span className="font-normal text-slate-500">({rep.customers.length} customers)</span>
          </button>
        </td>
        <td className="px-2.5 py-1.5 text-right font-mono">{formatCurrency(rep.openDollars)}</td>
        <td className="px-2.5 py-1.5 text-right font-mono">{formatNumber(rep.openQty)}</td>
        <td className="px-2.5 py-1.5 text-right font-mono">{formatNumber(rep.complQty)}</td>
        <td className="px-2.5 py-1.5 text-right font-mono">{formatNumber(rep.schedQty)}</td>
        <td className="px-2.5 py-1.5 text-[11px] text-slate-500">Subtotal</td>
      </tr>

      {!collapsed &&
        rep.customers.map((cust) => (
          <CustomerOrderRows
            key={`${rep.salesRep}-${cust.customer}`}
            repName={rep.salesRep}
            cust={cust}
            expandedOrders={expandedOrders}
            onToggleOrder={onToggleOrder}
          />
        ))}
    </>
  );
}

function CustomerOrderRows({
  repName,
  cust,
  expandedOrders,
  onToggleOrder,
}: {
  repName: string;
  cust: RepGroup['customers'][number];
  expandedOrders: Record<string, boolean>;
  onToggleOrder: (key: string) => void;
}) {
  return (
    <>
      <tr className="bg-white font-medium text-slate-800">
        <td className="pl-7 pr-2.5 py-1" colSpan={5}>
          {cust.customer}
        </td>
        <td className="px-2.5 py-1 text-right font-mono">{formatCurrency(cust.openDollars)}</td>
        <td className="px-2.5 py-1 text-right font-mono">{formatNumber(cust.openQty)}</td>
        <td className="px-2.5 py-1 text-right font-mono">{formatNumber(cust.complQty)}</td>
        <td className="px-2.5 py-1 text-right font-mono">{formatNumber(cust.schedQty)}</td>
        <td className="px-2.5 py-1 text-[11px] text-slate-400">{cust.orders.length} ord</td>
      </tr>

      {cust.orders.map((ord) => {
        const ordKey = `${repName}|${cust.customer}|${ord.orderNo}`;
        const isExpanded = Boolean(expandedOrders[ordKey]);
        return (
          <OrderRowBlock
            key={ordKey}
            ord={ord}
            expanded={isExpanded}
            onToggle={() => onToggleOrder(ordKey)}
          />
        );
      })}
    </>
  );
}

function OrderRowBlock({
  ord,
  expanded,
  onToggle,
}: {
  ord: RepGroup['customers'][number]['orders'][number];
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr
        className={
          ord.hasAnomaly ? 'bg-amber-50/70 hover:bg-amber-50' : 'hover:bg-slate-50/80'
        }
      >
        <td className="pl-11 pr-2.5 py-1">
          <button
            type="button"
            onClick={onToggle}
            className="inline-flex items-center gap-1 font-mono text-blue-700 hover:underline"
          >
            {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            {ord.orderNo}
            <span className="text-[10px] font-sans text-slate-500">({ord.lines.length}L)</span>
          </button>
        </td>
        <td className="px-2.5 py-1 font-mono text-slate-600">{ord.customerPo}</td>
        <td className="px-2.5 py-1 font-mono">{ord.orderDate}</td>
        <td className="px-2.5 py-1 font-mono">{ord.shipDate}</td>
        <td className="px-2.5 py-1 text-slate-700">{ord.schedStatus}</td>
        <td className="px-2.5 py-1 text-right font-mono">{formatCurrency(ord.openDollars)}</td>
        <td className="px-2.5 py-1 text-right font-mono">{formatNumber(ord.openQty)}</td>
        <td className="px-2.5 py-1 text-right font-mono">{formatNumber(ord.complQty)}</td>
        <td className="px-2.5 py-1 text-right font-mono">{formatNumber(ord.schedQty)}</td>
        <td className="px-2.5 py-1 text-[11px] font-medium text-amber-800">
          {ord.hasAnomaly ? '异常预警' : 'Normal'}
        </td>
      </tr>

      {expanded &&
        ord.lines.map((line) => (
          <tr key={line.openOrderRowId} className="bg-slate-50/70 text-[11px] text-slate-700">
            <td className="pl-16 pr-2.5 py-1" colSpan={2}>
              L{line.orderLineNo} · {line.style} / {line.covers}
            </td>
            <td className="px-2.5 py-1 font-mono" colSpan={2}>
              Tag1: {line.orderLineTag1 || '-'} · Tag2: {line.orderLineTag2 || '-'}
            </td>
            <td className="px-2.5 py-1">{line.configList}</td>
            <td className="px-2.5 py-1 text-right font-mono">{formatCurrency(line.openDollars)}</td>
            <td className="px-2.5 py-1 text-right font-mono">{line.openQty}</td>
            <td className="px-2.5 py-1 text-right font-mono">{line.complQty}</td>
            <td
              className={`px-2.5 py-1 text-right font-mono ${
                line.isNegativeScheduled ? 'font-bold text-red-700' : ''
              }`}
            >
              {line.schedQty}
            </td>
            <td className="px-2.5 py-1 text-amber-800">
              {[
                line.lateFlag ? 'Late' : null,
                line.isNegativeScheduled ? 'NegSched' : null,
                line.isAbnormalOrderDate ? 'Date2066+' : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'OK'}
            </td>
          </tr>
        ))}
    </>
  );
}
