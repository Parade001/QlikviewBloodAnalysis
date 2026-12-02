import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  GitCompare,
  Grid2x2,
  Layers,
  PieChart,
  Search,
  Table2,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import type {
  AssociativeItem,
  BiSkin,
  DimensionKey,
  OpenOrderSliceRow,
  SalesLineSliceRow,
  SalesSubView,
  SelectionState,
} from '../bi-core/types';
import {
  determineQueryRoute,
  formatCurrency,
  formatPercent,
} from '../bi-core/associativeEngine';
import { extractSnapshot } from '../bi-core/selectionStore';
import { biApi } from '../bi-core/apiClient';
import { getAssociativeCellClass, getSkinPalette } from '../components/skinStyles';
import { SalesSubViews } from './SalesSubViews';

interface SalesAnalysisViewProps {
  calendarMode: 'calendar' | 'fiscal';
  state: SelectionState;
  skin: BiSkin;
  canViewCost: boolean;
  canExportRaw: boolean;
  sliceWindowYears: string[];
  allYearsDict: string[];
  allFiscalYearsDict: string[];
  associativeMap: Record<DimensionKey, AssociativeItem[]>;
  filteredSales: SalesLineSliceRow[];
  filteredOpen: OpenOrderSliceRow[];
  allScopedSales: SalesLineSliceRow[];
  globalSearch: string;
  onGlobalSearchChange: (q: string) => void;
  onSelectCompany: (company: 'ALL' | 'SMI' | 'FFI') => void;
  onSelectValue: (dim: DimensionKey, value: string, isExcludedGray: boolean) => void;
  onExcludeFiscalPeriods9to12: () => void;
  onSelectSubView: (subView: SalesSubView) => void;
  onCycleDim: (total: number) => void;
}

const SUB_VIEW_BUTTONS: Array<{
  id: SalesSubView;
  label: string;
  icon: typeof PieChart;
}> = [
  { id: 'sales-analysis', label: 'Sales Analysis', icon: PieChart },
  { id: 'customer-style-cover', label: 'Customer / Style / Cover', icon: Layers },
  { id: 'period-comparison', label: 'Period Comparison', icon: GitCompare },
  { id: 'sales-over-time', label: 'Sales Over Time', icon: TrendingUp },
  { id: 'rep-product-mix', label: 'Rep Product Mix', icon: BarChart3 },
  { id: 'cover-type-share', label: 'Sales % by Cover Type', icon: Table2 },
  { id: 'placements', label: 'Placements', icon: Grid2x2 },
  { id: 'top-10-groups', label: 'Top 10 Groups', icon: Trophy },
];

const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FISCAL_PERIODS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];

export function SalesAnalysisView({
  calendarMode,
  state,
  skin,
  canViewCost,
  canExportRaw,
  sliceWindowYears,
  allYearsDict,
  allFiscalYearsDict,
  associativeMap,
  filteredSales,
  filteredOpen,
  allScopedSales,
  globalSearch,
  onGlobalSearchChange,
  onSelectCompany,
  onSelectValue,
  onExcludeFiscalPeriods9to12,
  onSelectSubView,
  onCycleDim,
}: SalesAnalysisViewProps) {
  const palette = getSkinPalette(skin);
  const [modeBSeriesRows, setModeBSeriesRows] = useState<Record<string, unknown>[] | null>(null);
  const [exporting, setExporting] = useState(false);

  const snapshot = useMemo(() => extractSnapshot(state), [state]);
  const routeInfo = useMemo(
    () => determineQueryRoute(snapshot, sliceWindowYears, state.activeSheet),
    [snapshot, sliceWindowYears, state.activeSheet],
  );

  // 当选择超出 3 年历史窗口或查看 Sales Over Time 全历史趋势时，通过 Fastify Mode B 实时聚合
  useEffect(() => {
    const shouldFetchModeB =
      routeInfo.mode === 'MODE_B_LIVE_HANA' || state.activeSubView === 'sales-over-time';
    if (!shouldFetchModeB) {
      setModeBSeriesRows(null);
      return;
    }

    const controller = new AbortController();
    biApi
      .queryAggregate(
        {
          dimensions: ['year', 'month'],
          metrics: ['shipDollars', 'shipQty'],
          filters: snapshot,
          limit: 500,
        },
        controller.signal,
      )
      .then((res) => setModeBSeriesRows(res.rows))
      .catch(() => {
        // Ignore aborted requests
      });

    return () => controller.abort();
  }, [routeInfo.mode, state.activeSubView, snapshot]);

  // Right KPI Box stats
  const kpiStats = useMemo(() => {
    if (filteredSales.length === 0) {
      return { sum: 0, avg: 0, min: 0, max: 0, marginAmt: 0, marginPct: 0 };
    }
    let sum = 0;
    let marginAmt = 0;
    let min = Infinity;
    let max = -Infinity;
    for (const r of filteredSales) {
      sum += r.netSaleAmt;
      marginAmt += r.grossMarginAmt ?? 0;
      if (r.netSaleAmt < min) min = r.netSaleAmt;
      if (r.netSaleAmt > max) max = r.netSaleAmt;
    }
    return {
      sum,
      avg: sum / filteredSales.length,
      min: Number.isFinite(min) ? min : 0,
      max: Number.isFinite(max) ? max : 0,
      marginAmt,
      marginPct: sum !== 0 ? marginAmt / sum : 0,
    };
  }, [filteredSales]);

  // Right Sales by Year / Fiscal Year table
  const salesByYearRows = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;
    for (const r of filteredSales) {
      const k = calendarMode === 'fiscal' ? r.fiscalYear : r.year;
      map.set(k, (map.get(k) ?? 0) + r.netSaleAmt);
      total += r.netSaleAmt;
    }
    return {
      total,
      rows: Array.from(map.entries())
        .map(([yr, sales]) => ({ yr, sales }))
        .sort((a, b) => a.yr.localeCompare(b.yr)),
    };
  }, [filteredSales, calendarMode]);

  const yearMonthItems = associativeMap.yearMonth ?? [];

  const getDimItemState = (dim: DimensionKey, val: string) => {
    const found = associativeMap[dim]?.find((i) => i.value === val);
    if (found) return found.state;
    const isSel = state.include[dim]?.includes(val);
    return isSel ? 'selected' : 'possible';
  };

  const handleExportExcel = async () => {
    if (!canExportRaw || filteredSales.length === 0) return;
    setExporting(true);
    try {
      const columns = [
        { header: 'Company', key: 'company', width: 10 },
        { header: 'Invoice #', key: 'invoiceNo', width: 14 },
        { header: 'Invoice Date', key: 'invoiceDate', width: 14 },
        { header: 'Fiscal Year', key: 'fiscalYear', width: 12 },
        { header: 'Customer', key: 'customer', width: 32 },
        { header: 'Sales Rep', key: 'salesRep', width: 20 },
        { header: 'Style', key: 'style', width: 14 },
        { header: 'Cover Type', key: 'coverType', width: 16 },
        { header: 'Ship Qty', key: 'qtyShipped', width: 12 },
        { header: 'Net Sales', key: 'netSaleAmt', width: 16 },
        ...(canViewCost
          ? [
              { header: 'Total Cost', key: 'totalCost', width: 16 },
              { header: 'Gross Margin', key: 'grossMarginAmt', width: 16 },
            ]
          : []),
      ];

      await biApi.downloadExcelStream({
        fileName: `${calendarMode === 'fiscal' ? 'FiscalSales' : 'SalesAnalysis'}_${state.activeSubView}`,
        sheetName: 'SalesData',
        columns,
        rows: filteredSales.slice(0, 5000) as unknown as Record<string, unknown>[],
      });
    } finally {
      setExporting(false);
    }
  };

  const yearDim: DimensionKey = calendarMode === 'fiscal' ? 'fiscalYear' : 'year';
  const quarterDim: DimensionKey = calendarMode === 'fiscal' ? 'fiscalQuarter' : 'quarter';
  const periodDim: DimensionKey = calendarMode === 'fiscal' ? 'fiscalPeriod' : 'month';
  const yearList = calendarMode === 'fiscal' ? allFiscalYearsDict : allYearsDict;
  const periodList = calendarMode === 'fiscal' ? FISCAL_PERIODS : MONTHS;

  return (
    <div className="space-y-3">
      {/* Header Row: Title + Company Selector + Global Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className={`text-xl font-bold tracking-tight ${palette.headingText}`}>
            {calendarMode === 'fiscal' ? 'Fiscal Calendar - Sales Analysis' : 'Sales Analysis'}
          </h1>
          <div className="text-[11px] text-slate-500">
            {routeInfo.mode === 'MODE_B_LIVE_HANA' ? 'Mode B (Fastify 实时聚合)' : 'Mode A (近 3 年切片关联)'} · {routeInfo.reason}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Company Toggle Box matching QlikView top-right */}
          <div className={`${palette.panelBorder} min-w-[210px]`}>
            <div className={`px-2 py-0.5 text-[10px] ${palette.panelHeader}`}>Company</div>
            <div className="grid grid-cols-2 divide-x divide-slate-200 text-xs">
              {(
                [
                  { code: 'SMI', label: 'Southern Motion' },
                  { code: 'FFI', label: 'Fusion' },
                ] as const
              ).map((co) => {
                const st =
                  state.company === co.code
                    ? 'selected'
                    : state.company === 'ALL'
                      ? 'possible'
                      : 'excluded';
                return (
                  <button
                    key={co.code}
                    type="button"
                    onClick={() => onSelectCompany(state.company === co.code ? 'ALL' : co.code)}
                    className={`px-2.5 py-1 text-center transition-colors whitespace-nowrap ${getAssociativeCellClass(
                      st,
                      skin,
                    )}`}
                  >
                    {co.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search box */}
          <div className="relative w-48">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={globalSearch}
              onChange={(e) => onGlobalSearchChange(e.target.value)}
              placeholder="Search customer / style..."
              aria-label="全局检索销售数据"
              className="w-full rounded border border-slate-300 bg-white py-1.5 pl-8 pr-2 text-xs focus:border-blue-600 focus:outline-none"
            />
          </div>

          {canExportRaw && (
            <button
              type="button"
              disabled={exporting || filteredSales.length === 0}
              onClick={() => void handleExportExcel()}
              className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-slate-600" />
              {exporting ? '导出中...' : '流式 Excel'}
            </button>
          )}
        </div>
      </div>

      {/* Main Content + Right KPI Rail */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
        {/* Left/Center 9 Columns: Time Slicers + Active Chart/Table + Bottom 8-View Bar */}
        <div className="xl:col-span-9 space-y-3">
          {/* Time Slicer Strip (Calendar Year/Qtr/Month OR Fiscal Year/Qtr/Period) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
            {/* Year / Fiscal Year */}
            <div className={`${palette.panelBorder} md:col-span-4`}>
              <div className={`px-2 py-0.5 text-[11px] ${palette.panelHeader}`}>
                {calendarMode === 'fiscal' ? 'Fiscal Year' : 'Year'}
              </div>
              <div className="flex flex-wrap gap-px bg-slate-200 p-px">
                {yearList.map((yr) => {
                  const st = getDimItemState(yearDim, yr);
                  return (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => onSelectValue(yearDim, yr, st === 'excluded')}
                      className={`px-2 py-1 text-[11px] font-mono transition-colors ${getAssociativeCellClass(
                        st,
                        skin,
                      )}`}
                    >
                      {yr}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quarter / Fiscal Quarter */}
            <div className={`${palette.panelBorder} md:col-span-2`}>
              <div className={`px-2 py-0.5 text-[11px] ${palette.panelHeader}`}>
                {calendarMode === 'fiscal' ? 'Fiscal Quarter' : 'Quarter'}
              </div>
              <div className="grid grid-cols-4 gap-px bg-slate-200 p-px">
                {QUARTERS.map((q) => {
                  const st = getDimItemState(quarterDim, q);
                  return (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onSelectValue(quarterDim, q, st === 'excluded')}
                      className={`py-1 text-center text-[11px] font-mono transition-colors ${getAssociativeCellClass(
                        st,
                        skin,
                      )}`}
                    >
                      {q}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Month / Fiscal Period */}
            <div className={`${palette.panelBorder} md:col-span-6`}>
              <div className={`px-2 py-0.5 text-[11px] flex items-center justify-between ${palette.panelHeader}`}>
                <span>{calendarMode === 'fiscal' ? 'Fiscal Period (01–12)' : 'Month'}</span>
                {calendarMode === 'fiscal' && (
                  <button
                    type="button"
                    onClick={onExcludeFiscalPeriods9to12}
                    className="text-[10px] underline hover:opacity-90"
                    title="模拟 QlikView 常用反选：NOT 09, 10, 11, 12"
                  >
                    NOT 09-12
                  </button>
                )}
              </div>
              <div className="grid grid-cols-6 sm:grid-cols-12 gap-px bg-slate-200 p-px">
                {periodList.map((p) => {
                  const isExcludedNot = state.exclude[periodDim]?.includes(p);
                  const st = isExcludedNot ? 'excluded' : getDimItemState(periodDim, p);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => onSelectValue(periodDim, p, st === 'excluded')}
                      className={`py-1 text-center text-[11px] font-mono transition-colors ${getAssociativeCellClass(
                        st,
                        skin,
                      )}`}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Primary Active Visualization / Pivot View */}
          <SalesSubViews
            subView={state.activeSubView}
            skin={skin}
            canViewCost={canViewCost}
            filteredSales={filteredSales}
            filteredOpen={filteredOpen}
            allScopedSales={allScopedSales}
            cyclicDimIndex={state.cyclicDimIndex}
            modeBSeriesRows={modeBSeriesRows}
            onCycleDim={onCycleDim}
            onQuickFilter={(dim, val) => onSelectValue(dim, val, false)}
          />

          {/* Bottom 8 Sub-View Switcher Buttons matching QlikView red button deck */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            {SUB_VIEW_BUTTONS.map((btn) => {
              const Icon = btn.icon;
              const isActive = state.activeSubView === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => onSelectSubView(btn.id)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xs px-2.5 py-1.5 text-xs transition-colors whitespace-nowrap ${
                    isActive ? palette.subViewBtnActive : palette.subViewBtnIdle
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{btn.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right 3 Columns: Sales KPI Card + Sales by Year + Year/Month Matrix */}
        <div className="xl:col-span-3 space-y-3">
          {/* Sales Summary Box */}
          <div className={palette.panelBorder}>
            <div className={`px-2.5 py-1 text-xs ${palette.panelHeader}`}>Sales</div>
            <dl className="divide-y divide-slate-100 text-xs tabular-nums">
              <div className="flex justify-between px-2.5 py-1.5">
                <dt className="text-slate-600">Sum</dt>
                <dd className="font-mono font-bold text-slate-900">{formatCurrency(kpiStats.sum)}</dd>
              </div>
              <div className="flex justify-between px-2.5 py-1.5">
                <dt className="text-slate-600">Average</dt>
                <dd className="font-mono text-slate-800">{formatCurrency(kpiStats.avg)}</dd>
              </div>
              <div className="flex justify-between px-2.5 py-1.5">
                <dt className="text-slate-600">Min</dt>
                <dd className="font-mono text-slate-800">{formatCurrency(kpiStats.min)}</dd>
              </div>
              <div className="flex justify-between px-2.5 py-1.5">
                <dt className="text-slate-600">Max</dt>
                <dd className="font-mono text-slate-800">{formatCurrency(kpiStats.max)}</dd>
              </div>
              {canViewCost && (
                <div className="flex justify-between px-2.5 py-1.5 bg-emerald-50/60">
                  <dt className="text-emerald-800 font-medium">Gross Margin %</dt>
                  <dd className="font-mono font-semibold text-emerald-800">
                    {formatPercent(kpiStats.marginPct)}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {/* Sales by Year / Fiscal Year */}
          <div className={palette.panelBorder}>
            <div className={`px-2.5 py-1 text-xs ${palette.panelHeader}`}>
              {calendarMode === 'fiscal' ? 'Sales by Fiscal Year' : 'Sales by Year'}
            </div>
            <table className="w-full text-xs border-collapse tabular-nums">
              <thead>
                <tr className={palette.tableHeaderBg}>
                  <th className="px-2.5 py-1 text-left">
                    {calendarMode === 'fiscal' ? 'Fiscal Year' : 'Year'}
                  </th>
                  <th className="px-2.5 py-1 text-right">Net Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="bg-slate-50 font-bold text-slate-900">
                  <td className="px-2.5 py-1">Total</td>
                  <td className="px-2.5 py-1 text-right font-mono">
                    {formatCurrency(salesByYearRows.total)}
                  </td>
                </tr>
                {salesByYearRows.rows.map((r) => (
                  <tr key={r.yr} className="hover:bg-slate-50">
                    <td className="px-2.5 py-1 font-mono">
                      <button
                        type="button"
                        onClick={() => onSelectValue(yearDim, r.yr, false)}
                        className="hover:text-blue-700 hover:underline"
                      >
                        {r.yr}
                      </button>
                    </td>
                    <td className="px-2.5 py-1 text-right font-mono">{formatCurrency(r.sales)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Year/Month Associative Grid */}
          <div className={palette.panelBorder}>
            <div className={`px-2.5 py-1 text-xs flex items-center justify-between ${palette.panelHeader}`}>
              <span>Year/Month</span>
              <span className="text-[10px] opacity-90">{yearMonthItems.length}</span>
            </div>
            <div className="max-h-56 overflow-y-auto grid grid-cols-3 gap-px bg-slate-200 p-px">
              {yearMonthItems.slice(0, 36).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => onSelectValue('yearMonth', item.value, item.state === 'excluded')}
                  className={`px-1.5 py-1 text-[10px] font-mono text-center truncate transition-colors ${getAssociativeCellClass(
                    item.state,
                    skin,
                  )}`}
                >
                  {item.value}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
