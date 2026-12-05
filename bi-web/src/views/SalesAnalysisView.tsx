import { memo, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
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
  CanvasContextBridge,
  DimensionKey,
  FastChangeVizType,
  FilterSnapshot,
  HistoryCubeRow,
  OpenOrderSliceRow,
  SalesLineSliceRow,
  SalesSubView,
  SelectValueOptions,
  SelectionState,
} from '../bi-core/types';
import {
  buildDimensionStateLookup,
  computeHistoryCubeSummary,
  computeSalesSummaryBundle,
  determineQueryRoute,
  formatCurrency,
  formatNumber,
  formatPercent,
  isCubeOnlyFilterSnapshot,
} from '../bi-core/associativeEngine';
import type { CanvasLayoutMap, CanvasPanelTemplate } from '../bi-core/canvasLayoutEngine';
import { extractSnapshot } from '../bi-core/selectionStore';
import { downloadCsv, exportPanelChartPng } from '../bi-core/exportHelpers';
import { biApi } from '../bi-core/apiClient';
import { useBiI18n } from '../bi-core/I18nContext';
import { FreeformCanvas, type FreeformPanelDef } from '../components/FreeformCanvas';
import {
  BrandWordmark,
  LEFT_RAIL_OFFSET_X,
  LEFT_RAIL_PANEL_TEMPLATES,
  UNIFIED_CANVAS_BASE_WIDTH,
} from '../components/LeftFilterRail';
import { getAssociativeCellClass, getSkinPalette } from '../components/skinStyles';
import { SalesSubViews } from './SalesSubViews';

interface SalesAnalysisViewProps {
  calendarMode: 'calendar' | 'fiscal';
  isActive?: boolean;
  state: SelectionState;
  snapshot?: FilterSnapshot;
  skin: BiSkin;
  canViewCost: boolean;
  canExportRaw: boolean;
  sliceWindowYears: string[];
  allYearsDict: string[];
  allFiscalYearsDict: string[];
  historyCube?: HistoryCubeRow[] | null;
  associativeMap: Record<DimensionKey, AssociativeItem[]>;
  filteredSales: SalesLineSliceRow[];
  filteredOpen: OpenOrderSliceRow[];
  allScopedSales: SalesLineSliceRow[];
  globalSearch: string;
  leftFilterPanels: FreeformPanelDef[];
  persistedLayout?: unknown;
  onPersistLayout?: (sheetId: string, layout: CanvasLayoutMap) => void;
  onGlobalSearchChange: (q: string) => void;
  onSelectCompany: (company: 'ALL' | 'SMI' | 'FFI') => void;
  onSelectValue: (
    dim: DimensionKey,
    value: string,
    isExcludedGray: boolean,
    options?: SelectValueOptions,
  ) => void;
  onExcludeFiscalPeriods9to12: () => void;
  onSelectSubView: (subView: SalesSubView) => void;
  onCycleDim: (total: number) => void;
  contextBridge?: CanvasContextBridge;
  attachAllVersion?: number;
  onReportDetachedChange?: (key: string, detached: boolean) => void;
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

const SUB_VIEW_TITLES: Record<SalesSubView, { zh: string; en: string }> = {
  'sales-analysis': { zh: 'Sales Analysis', en: 'Sales Analysis' },
  'customer-style-cover': {
    zh: 'Customer / Style / Cover（三层小计 · Ship + Open 零扇出 CTE）',
    en: 'Customer / Style / Cover (3-Level Subtotals · Zero Fan-Out CTE)',
  },
  'sales-over-time': {
    zh: 'Sales Over Time（多年度月度销售趋势）',
    en: 'Sales Over Time (Multi-Year Monthly Trend)',
  },
  'rep-product-mix': {
    zh: 'Rep Product Mix（业务员品类结构 & Overall AUP）',
    en: 'Rep Product Mix (Rep Category Mix & Overall AUP)',
  },
  'cover-type-share': { zh: 'Sales % by Cover Type', en: 'Sales % by Cover Type' },
  'top-10-groups': {
    zh: 'Top 10 Groups (Ship + Open Qty)',
    en: 'Top 10 Groups (Ship + Open Qty)',
  },
  placements: {
    zh: 'Placements（二维交叉矩阵）',
    en: 'Placements (2D Cross Matrix)',
  },
  'period-comparison': {
    zh: 'Period Comparison（同比对比 & 循环维度）',
    en: 'Period Comparison (YoY & Cyclic Dimension)',
  },
};

const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FISCAL_PERIODS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];

// Unified 1436px layout combining Left Filter Cards (x=0..244) + Sales Analysis + 8 individual draggable sub-view buttons centered below main-visual
const SALES_CANVAS_TEMPLATES: CanvasPanelTemplate[] = [
  ...LEFT_RAIL_PANEL_TEMPLATES,
  { id: 'year-slicer', x: LEFT_RAIL_OFFSET_X, y: 0, w: 288, h: 86, minW: 190, minH: 76, zIndex: 5 },
  { id: 'quarter-slicer', x: LEFT_RAIL_OFFSET_X + 296, y: 0, w: 184, h: 86, minW: 136, minH: 72, zIndex: 6 },
  { id: 'month-slicer', x: LEFT_RAIL_OFFSET_X + 488, y: 0, w: 392, h: 86, minW: 220, minH: 76, zIndex: 7 },
  { id: 'main-visual', x: LEFT_RAIL_OFFSET_X, y: 94, w: 880, h: 508, minW: 360, minH: 260, zIndex: 8 },
  { id: 'sales-kpi', x: LEFT_RAIL_OFFSET_X + 892, y: 0, w: 288, h: 190, minW: 185, minH: 150, zIndex: 9 },
  { id: 'sales-by-year', x: LEFT_RAIL_OFFSET_X + 892, y: 198, w: 288, h: 156, minW: 185, minH: 110, zIndex: 10 },
  { id: 'year-month-grid', x: LEFT_RAIL_OFFSET_X + 892, y: 362, w: 288, h: 332, minW: 185, minH: 130, zIndex: 11 },
  // 8 individual sub-view buttons: default 2x4 grid centered directly below main-visual (x=292..1100, y=614..694)
  ...SUB_VIEW_BUTTONS.map((btn, idx) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    return {
      id: `subbtn-${btn.id}`,
      x: LEFT_RAIL_OFFSET_X + 36 + col * 204,
      y: 614 + row * 44,
      w: 196,
      h: 36,
      minW: 112,
      minH: 30,
      zIndex: 12 + idx,
    };
  }),
];

function SalesAnalysisViewImpl({
  calendarMode,
  isActive = true,
  state,
  snapshot: snapshotProp,
  skin,
  canViewCost,
  canExportRaw,
  sliceWindowYears,
  allYearsDict,
  allFiscalYearsDict,
  historyCube = null,
  associativeMap,
  filteredSales,
  filteredOpen,
  allScopedSales,
  globalSearch,
  leftFilterPanels,
  persistedLayout,
  onPersistLayout,
  onGlobalSearchChange,
  onSelectCompany,
  onSelectValue,
  onExcludeFiscalPeriods9to12,
  onSelectSubView,
  onCycleDim,
  contextBridge,
  attachAllVersion = 0,
  onReportDetachedChange,
}: SalesAnalysisViewProps) {
  const palette = getSkinPalette(skin);
  const { locale, tx } = useBiI18n();
  const [modeBYearSummary, setModeBYearSummary] = useState<{
    kpi: { sum: number; avg: number; min: number; max: number; marginAmt: number; marginPct: number };
    byYear: { total: number; rows: Array<{ yr: string; sales: number }> };
  } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [flashingTileKey, setFlashingTileKey] = useState<string | null>(null);
  const [mainFastChangeType, setMainFastChangeType] = useState<FastChangeVizType>('pie');
  const [detachedMain, setDetachedMain] = useState<{
    filteredSales: SalesLineSliceRow[];
    filteredOpen: OpenOrderSliceRow[];
  } | null>(null);
  const [detachedKpi, setDetachedKpi] = useState<{
    sum: number;
    avg: number;
    min: number;
    max: number;
    marginAmt: number;
    marginPct: number;
  } | null>(null);
  const [detachedByYear, setDetachedByYear] = useState<{
    total: number;
    rows: Array<{ yr: string; sales: number }>;
  } | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  const sheetId = calendarMode === 'fiscal' ? 'fiscal-sales' : 'sales';
  const sheetIdRef = useRef(sheetId);
  sheetIdRef.current = sheetId;
  const calendarModeRef = useRef(calendarMode);
  calendarModeRef.current = calendarMode;
  const contextBridgeRef = useRef(contextBridge);
  contextBridgeRef.current = contextBridge;
  const txRef = useRef(tx);
  txRef.current = tx;

  useEffect(() => {
    if (attachAllVersion > 0) {
      setDetachedMain(null);
      setDetachedKpi(null);
      setDetachedByYear(null);
    }
  }, [attachAllVersion]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const triggerBriefHighlight = useCallback((dim: DimensionKey, val: string) => {
    const key = `${dim}:${val}`;
    setFlashingTileKey(key);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setFlashingTileKey((cur) => (cur === key ? null : cur));
      flashTimerRef.current = null;
    }, 320);
  }, []);

  // QlikView 风格单选切换 + 短暂高亮过渡（同时保留 Ctrl/⌘+点击 触发后端 SQL IN 多选）
  const handleSingleSelectTimeClick = useCallback(
    (e: MouseEvent, dim: DimensionKey, val: string, isExcludedGray: boolean) => {
      const isMulti = e.ctrlKey || e.metaKey;
      triggerBriefHighlight(dim, val);
      onSelectValue(dim, val, isExcludedGray, {
        singleSelect: !isMulti,
        multi: isMulti,
      });
    },
    [triggerBriefHighlight, onSelectValue],
  );

  const fallbackSnapshot = useMemo(
    () =>
      extractSnapshot({
        company: state.company,
        include: state.include,
        exclude: state.exclude,
      } as SelectionState),
    [state.company, state.include, state.exclude],
  );
  const snapshot = snapshotProp ?? fallbackSnapshot;
  const routeInfo = useMemo(
    () => determineQueryRoute(snapshot, sliceWindowYears, sheetId, locale),
    [snapshot, sliceWindowYears, sheetId, locale],
  );
  const handleQuickFilter = useCallback(
    (dim: DimensionKey, val: string) => onSelectValue(dim, val, false),
    [onSelectValue],
  );

  const isModeB = routeInfo.mode === 'MODE_B_LIVE_HANA';
  const yearDim: DimensionKey = calendarMode === 'fiscal' ? 'fiscalYear' : 'year';
  const quarterDim: DimensionKey = calendarMode === 'fiscal' ? 'fiscalQuarter' : 'quarter';
  const periodDim: DimensionKey = calendarMode === 'fiscal' ? 'fiscalPeriod' : 'month';
  const yearList = calendarMode === 'fiscal' ? allFiscalYearsDict : allYearsDict;
  const periodList = calendarMode === 'fiscal' ? FISCAL_PERIODS : MONTHS;

  // 贪心零压快路径：纯时间/公司筛选时，直接用 ~240 行全历史预聚合立方在 0ms 内算出全历史年度汇总与 KPI（0 次 HANA 查询）
  const canUseLocalHistoryCube = useMemo(
    () =>
      Boolean(
        historyCube &&
          historyCube.length > 0 &&
          isCubeOnlyFilterSnapshot(snapshot, globalSearch),
      ),
    [historyCube, snapshot, globalSearch],
  );

  const cubeSummary = useMemo(
    () =>
      canUseLocalHistoryCube && historyCube
        ? computeHistoryCubeSummary(historyCube, snapshot)
        : null,
    [canUseLocalHistoryCube, historyCube, snapshot],
  );

  // 仅当进入历史年度 Mode B 且叠加了客户/款式/业务员等非时间筛选时，发 1 条聚合 SQL 获取 KPI + Sales by Year
  useEffect(() => {
    if (!isActive || !isModeB || canUseLocalHistoryCube) {
      setModeBYearSummary(null);
      return;
    }

    const controller = new AbortController();
    biApi
      .queryAggregate(
        {
          dimensions: [yearDim],
          metrics: ['shipDollars', 'shipQty', 'totalCost', 'grossMarginAmt'],
          filters: {
            ...snapshot,
            ...(globalSearch.trim() ? { searchText: globalSearch.trim() } : {}),
          },
          limit: 50,
        },
        controller.signal,
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        let sum = 0;
        let marginAmt = 0;
        let min = Infinity;
        let max = -Infinity;
        const rows: Array<{ yr: string; sales: number }> = [];
        for (const r of res.rows) {
          const yr = String(r[yearDim] ?? '');
          const sales = Number(r.shipDollars ?? 0);
          const margin = Number(r.grossMarginAmt ?? 0);
          if (!yr) continue;
          sum += sales;
          marginAmt += margin;
          if (sales < min) min = sales;
          if (sales > max) max = sales;
          rows.push({ yr, sales });
        }
        rows.sort((a, b) => a.yr.localeCompare(b.yr));
        setModeBYearSummary({
          kpi: {
            sum,
            avg: rows.length > 0 ? sum / rows.length : 0,
            min: Number.isFinite(min) ? min : 0,
            max: Number.isFinite(max) ? max : 0,
            marginAmt,
            marginPct: sum !== 0 ? marginAmt / sum : 0,
          },
          byYear: { total: sum, rows },
        });
      })
      .catch(() => {
        // Ignore aborted requests
      });

    return () => controller.abort();
  }, [isActive, isModeB, canUseLocalHistoryCube, yearDim, snapshot, globalSearch]);

  // Single-pass summary bundle for Mode A local 3-year slice
  const salesSummary = useMemo(
    () => computeSalesSummaryBundle(filteredSales),
    [filteredSales],
  );

  // 未选定单个近 3 年份且无非时间筛选时，右侧年度表直接展示全历史年度；选了历史年份则优先走 0ms 立方或 Mode B 聚合
  const hasExplicitYearSelection =
    (snapshot.include.year?.length ?? 0) > 0 || (snapshot.include.fiscalYear?.length ?? 0) > 0;
  const useCubeForByYear = Boolean(cubeSummary && (isModeB || !hasExplicitYearSelection));
  const useCubeForKpi = Boolean(cubeSummary && isModeB);

  const kpiStats = useCubeForKpi
    ? cubeSummary!.kpi
    : isModeB && modeBYearSummary
      ? modeBYearSummary.kpi
      : salesSummary.kpi;

  const salesByYearRows = useCubeForByYear
    ? calendarMode === 'fiscal'
      ? cubeSummary!.byFiscalYear
      : cubeSummary!.byCalendarYear
    : isModeB && modeBYearSummary
      ? modeBYearSummary.byYear
      : calendarMode === 'fiscal'
        ? salesSummary.byFiscalYear
        : salesSummary.byCalendarYear;

  // O(1) dimension state lookups (replaces repeated O(N) Array.find inside button loops)
  const yearStateLookup = useMemo(
    () => buildDimensionStateLookup(associativeMap[yearDim]),
    [associativeMap, yearDim],
  );
  const quarterStateLookup = useMemo(
    () => buildDimensionStateLookup(associativeMap[quarterDim]),
    [associativeMap, quarterDim],
  );
  const periodStateLookup = useMemo(
    () => buildDimensionStateLookup(associativeMap[periodDim]),
    [associativeMap, periodDim],
  );

  const yearMonthItems = associativeMap.yearMonth ?? [];

  const handleExportExcel = useCallback(async () => {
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
        fileName: `${calendarModeRef.current === 'fiscal' ? 'FiscalSales' : 'SalesAnalysis'}_${state.activeSubView}`,
        sheetName: 'SalesData',
        columns,
        rows: filteredSales.slice(0, 5000) as unknown as Record<string, unknown>[],
      });
    } finally {
      setExporting(false);
    }
  }, [canExportRaw, canViewCost, filteredSales, state.activeSubView]);

  const effectiveMainSales = detachedMain ? detachedMain.filteredSales : filteredSales;
  const effectiveMainOpen = detachedMain ? detachedMain.filteredOpen : filteredOpen;
  const effectiveKpi = detachedKpi ?? kpiStats;
  const effectiveByYear = detachedByYear ?? salesByYearRows;

  const toggleDetachMain = useCallback(() => {
    const curSheet = sheetIdRef.current;
    setDetachedMain((prev) => {
      if (prev) {
        onReportDetachedChange?.(`${curSheet}:main-visual`, false);
        contextBridgeRef.current?.onNotify(
          txRef.current(
            '已恢复主视图的全局筛选联动 (Attach)',
            'Re-attached main visual to global filters (Attach)',
          ),
        );
        return null;
      }
      onReportDetachedChange?.(`${curSheet}:main-visual`, true);
      contextBridgeRef.current?.onNotify(
        txRef.current(
          '已冻结主视图当前快照 (Detached)，可继续切换其它筛选并排对比',
          'Detached main visual snapshot (Detached) for side-by-side filter comparison',
        ),
      );
      return {
        filteredSales: [...filteredSales],
        filteredOpen: [...filteredOpen],
      };
    });
  }, [filteredSales, filteredOpen, onReportDetachedChange]);

  const toggleDetachKpi = useCallback(() => {
    const curSheet = sheetIdRef.current;
    setDetachedKpi((prev) => {
      if (prev) {
        onReportDetachedChange?.(`${curSheet}:sales-kpi`, false);
        contextBridgeRef.current?.onNotify(
          txRef.current('已恢复 Sales KPI 卡片联动 (Attach)', 'Re-attached Sales KPI card (Attach)'),
        );
        return null;
      }
      onReportDetachedChange?.(`${curSheet}:sales-kpi`, true);
      contextBridgeRef.current?.onNotify(
        txRef.current(
          '已冻结 Sales KPI 卡片快照 (Detached)',
          'Detached Sales KPI card snapshot (Detached)',
        ),
      );
      return { ...kpiStats };
    });
  }, [kpiStats, onReportDetachedChange]);

  const toggleDetachByYear = useCallback(() => {
    const curSheet = sheetIdRef.current;
    setDetachedByYear((prev) => {
      if (prev) {
        onReportDetachedChange?.(`${curSheet}:sales-by-year`, false);
        contextBridgeRef.current?.onNotify(
          txRef.current(
            '已恢复 Sales by Year 联动 (Attach)',
            'Re-attached Sales by Year card (Attach)',
          ),
        );
        return null;
      }
      onReportDetachedChange?.(`${curSheet}:sales-by-year`, true);
      contextBridgeRef.current?.onNotify(
        txRef.current(
          '已冻结 Sales by Year 快照 (Detached)',
          'Detached Sales by Year snapshot (Detached)',
        ),
      );
      return {
        total: salesByYearRows.total,
        rows: salesByYearRows.rows.map((r) => ({ ...r })),
      };
    });
  }, [salesByYearRows, onReportDetachedChange]);

  const flashClassFor = useCallback(
    (dim: DimensionKey, val: string) =>
      flashingTileKey === `${dim}:${val}`
        ? 'ring-2 ring-emerald-400 bg-[#4ADE80]! text-slate-950! font-bold scale-[1.04] z-10 relative shadow-xs'
        : '',
    [flashingTileKey],
  );

  // Calendar-dependent panels (only these 4 update when toggling Sales <-> Fiscal Sales)
  const yearSlicerPanel = useMemo<FreeformPanelDef>(() => {
    const selectedYears = state.include[yearDim];
    return {
      id: 'year-slicer',
      title: calendarMode === 'fiscal' ? 'Fiscal Year' : 'Year',
      headerRight: (
        <span
          className="text-[9px] opacity-80 whitespace-nowrap"
          title={tx(
            '单击单选替换 · Ctrl/⌘+点击可多选',
            'Click to single-select · Ctrl/⌘+Click for multi-select',
          )}
        >
          {tx('单选', 'Single')}
        </span>
      ),
      content: (
        <div className="flex flex-wrap gap-px bg-slate-200 p-px">
          {yearList.map((yr) => {
            const st =
              yearStateLookup.get(yr) ?? (selectedYears?.includes(yr) ? 'selected' : 'possible');
            return (
              <button
                key={yr}
                type="button"
                onClick={(e) => handleSingleSelectTimeClick(e, yearDim, yr, st === 'excluded')}
                title={tx(
                  '单击单选切换（含高亮过渡）· Ctrl/⌘+点击多选',
                  'Click to single-select · Ctrl/⌘+Click to multi-select',
                )}
                className={`px-2 py-1 text-[11px] font-mono transition-all duration-200 ${getAssociativeCellClass(
                  st,
                  skin,
                )} ${flashClassFor(yearDim, yr)}`}
              >
                {yr}
              </button>
            );
          })}
        </div>
      ),
    };
  }, [
    calendarMode,
    yearDim,
    yearList,
    yearStateLookup,
    state.include,
    skin,
    tx,
    handleSingleSelectTimeClick,
    flashClassFor,
  ]);

  const quarterSlicerPanel = useMemo<FreeformPanelDef>(() => {
    const selectedQuarters = state.include[quarterDim];
    return {
      id: 'quarter-slicer',
      title: calendarMode === 'fiscal' ? 'Fiscal Quarter' : 'Quarter',
      headerRight: (
        <span
          className="text-[9px] opacity-80 whitespace-nowrap"
          title={tx(
            '单击单选替换 · Ctrl/⌘+点击可多选',
            'Click to single-select · Ctrl/⌘+Click for multi-select',
          )}
        >
          {tx('单选', 'Single')}
        </span>
      ),
      content: (
        <div className="grid grid-cols-4 gap-px bg-slate-200 p-px">
          {QUARTERS.map((q) => {
            const st =
              quarterStateLookup.get(q) ??
              (selectedQuarters?.includes(q) ? 'selected' : 'possible');
            return (
              <button
                key={q}
                type="button"
                onClick={(e) => handleSingleSelectTimeClick(e, quarterDim, q, st === 'excluded')}
                title={tx(
                  '单击单选切换（含高亮过渡）· Ctrl/⌘+点击多选',
                  'Click to single-select · Ctrl/⌘+Click to multi-select',
                )}
                className={`py-1 text-center text-[11px] font-mono transition-all duration-200 ${getAssociativeCellClass(
                  st,
                  skin,
                )} ${flashClassFor(quarterDim, q)}`}
              >
                {q}
              </button>
            );
          })}
        </div>
      ),
    };
  }, [
    calendarMode,
    quarterDim,
    quarterStateLookup,
    state.include,
    skin,
    tx,
    handleSingleSelectTimeClick,
    flashClassFor,
  ]);

  const monthSlicerPanel = useMemo<FreeformPanelDef>(() => {
    const selectedPeriods = state.include[periodDim];
    const excludedPeriods = state.exclude[periodDim];
    const hasActiveExclude =
      (excludedPeriods?.length ?? 0) > 0 && (selectedPeriods?.length ?? 0) === 0;

    return {
      id: 'month-slicer',
      title: calendarMode === 'fiscal' ? 'Fiscal Period (01–12)' : 'Month',
      headerRight:
        calendarMode === 'fiscal' ? (
          <button
            type="button"
            onClick={onExcludeFiscalPeriods9to12}
            className="text-[10px] underline hover:opacity-90 whitespace-nowrap"
            title={tx(
              '模拟 QlikView 常用反选：NOT 09, 10, 11, 12（再次点击取消）',
              'QlikView-style exclusion: NOT 09, 10, 11, 12 (click again to clear)',
            )}
          >
            {(state.exclude.fiscalPeriod?.length ?? 0) > 0
              ? tx('取消 NOT 09-12', 'Clear NOT 09-12')
              : 'NOT 09-12'}
          </button>
        ) : (
          <span
            className="text-[9px] opacity-80 whitespace-nowrap"
            title={tx(
              '单击单选替换 · Ctrl/⌘+点击可多选',
              'Click to single-select · Ctrl/⌘+Click for multi-select',
            )}
          >
            {tx('单选', 'Single')}
          </span>
        ),
      content: (
        <div className="grid grid-cols-6 gap-px bg-slate-200 p-px">
          {periodList.map((p) => {
            const isExcludedNot = excludedPeriods?.includes(p);
            const rawState =
              periodStateLookup.get(p) ?? (selectedPeriods?.includes(p) ? 'selected' : 'possible');
            const st = isExcludedNot
              ? 'excluded'
              : hasActiveExclude && rawState === 'possible'
                ? 'selected'
                : rawState;
            return (
              <button
                key={p}
                type="button"
                onClick={(e) => handleSingleSelectTimeClick(e, periodDim, p, st === 'excluded')}
                title={tx(
                  '单击单选切换（含高亮过渡）· Ctrl/⌘+点击多选',
                  'Click to single-select · Ctrl/⌘+Click to multi-select',
                )}
                className={`py-1 text-center text-[11px] font-mono transition-all duration-200 ${getAssociativeCellClass(
                  st,
                  skin,
                )} ${flashClassFor(periodDim, p)}`}
              >
                {p}
              </button>
            );
          })}
        </div>
      ),
    };
  }, [
    calendarMode,
    periodDim,
    periodList,
    periodStateLookup,
    state.include,
    state.exclude,
    skin,
    tx,
    onExcludeFiscalPeriods9to12,
    handleSingleSelectTimeClick,
    flashClassFor,
  ]);

  const salesByYearPanel = useMemo<FreeformPanelDef>(
    () => ({
      id: 'sales-by-year',
      title: calendarMode === 'fiscal' ? 'Sales by Fiscal Year' : 'Sales by Year',
      contextCapabilities: {
        panelTitle: calendarMode === 'fiscal' ? 'Sales by Fiscal Year' : 'Sales by Year',
        detachable: true,
        isDetached: Boolean(detachedByYear),
        onToggleDetach: toggleDetachByYear,
        exportExcel: canExportRaw
          ? async () => {
              await biApi.downloadExcelStream({
                fileName: `${sheetIdRef.current}_SalesByYear`,
                sheetName: 'SalesByYear',
                columns: [
                  {
                    header: calendarMode === 'fiscal' ? 'Fiscal Year' : 'Year',
                    key: 'yr',
                    width: 14,
                  },
                  { header: 'Net Sales', key: 'sales', width: 18 },
                ],
                rows: effectiveByYear.rows as unknown as Record<string, unknown>[],
              });
            }
          : undefined,
        exportLabel: 'CSV',
        exportCsvOrImage: () => {
          downloadCsv(
            `${sheetIdRef.current}_sales_by_year`,
            [
              { header: calendarMode === 'fiscal' ? 'Fiscal Year' : 'Year', key: 'yr' },
              { header: 'Net Sales', key: 'sales' },
            ],
            effectiveByYear.rows as unknown as Record<string, unknown>[],
          );
          contextBridgeRef.current?.onNotify(
            txRef.current('已导出年度销售汇总 CSV', 'Exported Sales by Year CSV'),
          );
        },
      },
      content: (
        <table className="w-full text-xs border-collapse tabular-nums">
          <thead className="sticky top-0">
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
                {formatCurrency(effectiveByYear.total)}
              </td>
            </tr>
            {effectiveByYear.rows.map((r) => (
              <tr key={r.yr} className="hover:bg-slate-50">
                <td className="px-2.5 py-1 font-mono">
                  <button
                    type="button"
                    onClick={(e) => handleSingleSelectTimeClick(e, yearDim, r.yr, false)}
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
      ),
    }),
    [
      calendarMode,
      yearDim,
      detachedByYear,
      toggleDetachByYear,
      canExportRaw,
      effectiveByYear,
      palette.tableHeaderBg,
      handleSingleSelectTimeClick,
    ],
  );

  // Calendar-invariant panels: keep EXACT same object identity across Sales <-> Fiscal Sales switches!
  const mainVisualPanel = useMemo<FreeformPanelDef>(
    () => ({
      id: 'main-visual',
      title: SUB_VIEW_TITLES[state.activeSubView][locale],
      headerRight: (
        <span className="text-[10px] opacity-90 tabular-nums whitespace-nowrap">
          {isModeB
            ? tx('Mode B 全历史聚合', 'Mode B Full History')
            : `${formatNumber(effectiveMainSales.length)} lines`}
        </span>
      ),
      contextCapabilities: {
        panelTitle: SUB_VIEW_TITLES[state.activeSubView][locale],
        detachable: true,
        isDetached: Boolean(detachedMain),
        onToggleDetach: toggleDetachMain,
        exportExcel: canExportRaw ? handleExportExcel : undefined,
        exportLabel: 'PNG / CSV',
        exportCsvOrImage: () => {
          const curSheet = sheetIdRef.current;
          const exportedPng = exportPanelChartPng('main-visual', `${curSheet}_${state.activeSubView}`);
          if (exportedPng) {
            contextBridgeRef.current?.onNotify(
              txRef.current('已导出主图表高清 PNG 图片', 'Exported main chart PNG image'),
            );
            return;
          }
          downloadCsv(
            `${curSheet}_${state.activeSubView}`,
            [
              { header: 'Company', key: 'company' },
              { header: 'Invoice #', key: 'invoiceNo' },
              { header: 'Invoice Date', key: 'invoiceDate' },
              { header: 'Customer', key: 'customer' },
              { header: 'Sales Rep', key: 'salesRep' },
              { header: 'Style', key: 'style' },
              { header: 'Cover Type', key: 'coverType' },
              { header: 'Ship Qty', key: 'qtyShipped' },
              { header: 'Net Sales', key: 'netSaleAmt' },
            ],
            effectiveMainSales.slice(0, 5000) as unknown as Record<string, unknown>[],
          );
          contextBridgeRef.current?.onNotify(
            txRef.current('已导出 UTF-8 CSV 明细文件', 'Exported UTF-8 CSV details'),
          );
        },
        fastChange:
          state.activeSubView === 'sales-analysis'
            ? {
                currentType: mainFastChangeType,
                allowedTypes: ['pie', 'bar', 'table', 'pivot'],
                onChange: (next) => {
                  setMainFastChangeType(next);
                  contextBridgeRef.current?.onNotify(
                    txRef.current(
                      `已通过 Fast Change 切换视图类型：${next.toUpperCase()}`,
                      `Switched view via Fast Change: ${next.toUpperCase()}`,
                    ),
                  );
                },
              }
            : undefined,
      },
      content: (
        <SalesSubViews
          subView={state.activeSubView}
          skin={skin}
          canViewCost={canViewCost}
          filteredSales={effectiveMainSales}
          filteredOpen={effectiveMainOpen}
          allScopedSales={allScopedSales}
          cyclicDimIndex={state.cyclicDimIndex}
          isModeB={isModeB}
          isActive={isActive}
          snapshot={snapshot}
          globalSearch={globalSearch}
          cubeSummary={cubeSummary}
          fastChangeType={mainFastChangeType}
          onCycleDim={onCycleDim}
          onQuickFilter={handleQuickFilter}
          embedded
        />
      ),
    }),
    [
      state.activeSubView,
      state.cyclicDimIndex,
      locale,
      tx,
      isModeB,
      isActive,
      snapshot,
      globalSearch,
      cubeSummary,
      effectiveMainSales,
      effectiveMainOpen,
      allScopedSales,
      detachedMain,
      toggleDetachMain,
      canExportRaw,
      handleExportExcel,
      mainFastChangeType,
      skin,
      canViewCost,
      onCycleDim,
      handleQuickFilter,
    ],
  );

  const salesKpiPanel = useMemo<FreeformPanelDef>(
    () => ({
      id: 'sales-kpi',
      title: 'Sales',
      contextCapabilities: {
        panelTitle: 'Sales KPI Summary',
        detachable: true,
        isDetached: Boolean(detachedKpi),
        onToggleDetach: toggleDetachKpi,
        exportLabel: 'CSV',
        exportCsvOrImage: () => {
          downloadCsv(
            `${sheetIdRef.current}_kpi_summary`,
            [
              { header: 'Metric', key: 'metric' },
              { header: 'Value', key: 'value' },
            ],
            [
              { metric: 'Sum', value: effectiveKpi.sum },
              { metric: 'Average', value: effectiveKpi.avg },
              { metric: 'Min', value: effectiveKpi.min },
              { metric: 'Max', value: effectiveKpi.max },
              ...(canViewCost ? [{ metric: 'Gross Margin %', value: effectiveKpi.marginPct }] : []),
            ],
          );
          contextBridgeRef.current?.onNotify(
            txRef.current('已导出 Sales KPI 汇总 CSV', 'Exported Sales KPI summary CSV'),
          );
        },
      },
      content: (
        <dl className="divide-y divide-slate-100 text-xs tabular-nums">
          <div className="flex justify-between px-2.5 py-1.5">
            <dt className="text-slate-600">Sum</dt>
            <dd className="font-mono font-bold text-slate-900">
              {formatCurrency(effectiveKpi.sum)}
            </dd>
          </div>
          <div className="flex justify-between px-2.5 py-1.5">
            <dt className="text-slate-600">Average</dt>
            <dd className="font-mono text-slate-800">{formatCurrency(effectiveKpi.avg)}</dd>
          </div>
          <div className="flex justify-between px-2.5 py-1.5">
            <dt className="text-slate-600">Min</dt>
            <dd className="font-mono text-slate-800">{formatCurrency(effectiveKpi.min)}</dd>
          </div>
          <div className="flex justify-between px-2.5 py-1.5">
            <dt className="text-slate-600">Max</dt>
            <dd className="font-mono text-slate-800">{formatCurrency(effectiveKpi.max)}</dd>
          </div>
          {canViewCost && (
            <div className="flex justify-between px-2.5 py-1.5 bg-emerald-50/60">
              <dt className="text-emerald-800 font-medium">Gross Margin %</dt>
              <dd className="font-mono font-semibold text-emerald-800">
                {formatPercent(effectiveKpi.marginPct)}
              </dd>
            </div>
          )}
        </dl>
      ),
    }),
    [detachedKpi, toggleDetachKpi, effectiveKpi, canViewCost],
  );

  const yearMonthPanel = useMemo<FreeformPanelDef>(
    () => ({
      id: 'year-month-grid',
      title: 'Year/Month',
      headerRight: (
        <span className="text-[10px] opacity-90 tabular-nums">{yearMonthItems.length}</span>
      ),
      content: (
        <div className="grid grid-cols-3 gap-px bg-slate-200 p-px">
          {yearMonthItems.slice(0, 36).map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={(e) =>
                handleSingleSelectTimeClick(e, 'yearMonth', item.value, item.state === 'excluded')
              }
              title={tx(
                '单击单选切换 · Ctrl/⌘+点击多选',
                'Click to single-select · Ctrl/⌘+Click to multi-select',
              )}
              className={`px-1.5 py-1 text-[10px] font-mono text-center truncate transition-all duration-200 ${getAssociativeCellClass(
                item.state,
                skin,
              )} ${flashClassFor('yearMonth', item.value)}`}
            >
              {item.value}
            </button>
          ))}
        </div>
      ),
    }),
    [yearMonthItems, skin, tx, handleSingleSelectTimeClick, flashClassFor],
  );

  const subViewButtonPanels = useMemo<FreeformPanelDef[]>(
    () =>
      SUB_VIEW_BUTTONS.map<FreeformPanelDef>((btn) => {
        const Icon = btn.icon;
        const isCurrentSubView = state.activeSubView === btn.id;
        return {
          id: `subbtn-${btn.id}`,
          title: btn.label,
          variant: 'button-tile',
          tileIcon: <Icon className="h-3.5 w-3.5 shrink-0" />,
          tileClassName: isCurrentSubView ? palette.subViewBtnActive : palette.subViewBtnIdle,
          onTileClick: () => onSelectSubView(btn.id),
          content: null,
        };
      }),
    [state.activeSubView, palette.subViewBtnActive, palette.subViewBtnIdle, onSelectSubView],
  );

  const canvasPanels = useMemo<FreeformPanelDef[]>(
    () => [
      ...leftFilterPanels,
      yearSlicerPanel,
      quarterSlicerPanel,
      monthSlicerPanel,
      mainVisualPanel,
      salesKpiPanel,
      salesByYearPanel,
      yearMonthPanel,
      ...subViewButtonPanels,
    ],
    [
      leftFilterPanels,
      yearSlicerPanel,
      quarterSlicerPanel,
      monthSlicerPanel,
      mainVisualPanel,
      salesKpiPanel,
      salesByYearPanel,
      yearMonthPanel,
      subViewButtonPanels,
    ],
  );

  return (
    <div className="space-y-2.5">
      {/* Header Row: Brand + Title + Company Selector + Global Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <BrandWordmark company={state.company} compact />
          <div className="min-w-0">
            <h1 className={`text-xl font-bold tracking-tight truncate ${palette.headingText}`}>
              {calendarMode === 'fiscal' ? 'Fiscal Calendar - Sales Analysis' : 'Sales Analysis'}
            </h1>
            <div className="text-[11px] text-slate-500 truncate">
              {routeInfo.mode === 'MODE_B_LIVE_HANA'
                ? tx('Mode B (Fastify 实时聚合)', 'Mode B (Fastify Live Aggregation)')
                : tx('Mode A (近 3 年切片关联)', 'Mode A (3-Year Associative Slice)')}{' '}
              · {routeInfo.reason}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Company Toggle Box */}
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
              placeholder={tx('搜索客户 / 款式...', 'Search customer / style...')}
              aria-label={tx('全局检索销售数据', 'Global sales search')}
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
              {exporting ? tx('导出中...', 'Exporting...') : tx('流式 Excel', 'Export Excel')}
            </button>
          )}
        </div>
      </div>

      {/* Free-Form Draggable, Resizable, Z-Index Stackable Canvas */}
      <FreeformCanvas
        sheetId={sheetId}
        skin={skin}
        templates={SALES_CANVAS_TEMPLATES}
        panels={canvasPanels}
        persistedLayout={persistedLayout}
        onPersistLayout={onPersistLayout}
        baseWidth={UNIFIED_CANVAS_BASE_WIDTH}
        minHeight={704}
        contextBridge={contextBridge}
      />
    </div>
  );
}

export const SalesAnalysisView = memo(SalesAnalysisViewImpl, (prev, next) => {
  // When kept mounted in background and staying hidden, skip all unnecessary reconciliations
  if (prev.isActive === false && next.isActive === false) {
    return true;
  }
  return (
    prev.isActive === next.isActive &&
    prev.calendarMode === next.calendarMode &&
    prev.state.company === next.state.company &&
    prev.state.include === next.state.include &&
    prev.state.exclude === next.state.exclude &&
    prev.state.activeSubView === next.state.activeSubView &&
    prev.state.cyclicDimIndex === next.state.cyclicDimIndex &&
    prev.snapshot === next.snapshot &&
    prev.skin === next.skin &&
    prev.canViewCost === next.canViewCost &&
    prev.canExportRaw === next.canExportRaw &&
    prev.sliceWindowYears === next.sliceWindowYears &&
    prev.allYearsDict === next.allYearsDict &&
    prev.allFiscalYearsDict === next.allFiscalYearsDict &&
    prev.historyCube === next.historyCube &&
    prev.associativeMap === next.associativeMap &&
    prev.filteredSales === next.filteredSales &&
    prev.filteredOpen === next.filteredOpen &&
    prev.allScopedSales === next.allScopedSales &&
    prev.globalSearch === next.globalSearch &&
    prev.leftFilterPanels === next.leftFilterPanels &&
    prev.persistedLayout === next.persistedLayout &&
    prev.onPersistLayout === next.onPersistLayout &&
    prev.onGlobalSearchChange === next.onGlobalSearchChange &&
    prev.onSelectCompany === next.onSelectCompany &&
    prev.onSelectValue === next.onSelectValue &&
    prev.onExcludeFiscalPeriods9to12 === next.onExcludeFiscalPeriods9to12 &&
    prev.onSelectSubView === next.onSelectSubView &&
    prev.onCycleDim === next.onCycleDim &&
    prev.contextBridge === next.contextBridge &&
    prev.attachAllVersion === next.attachAllVersion &&
    prev.onReportDetachedChange === next.onReportDetachedChange
  );
});
