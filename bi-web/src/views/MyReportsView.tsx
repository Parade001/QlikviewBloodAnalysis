import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  BiSkin,
  CanvasContextBridge,
  DimensionKey,
  FilterSnapshot,
  MetricKey,
  SelectionState,
} from '../bi-core/types';
import type { CanvasLayoutMap, CanvasPanelTemplate } from '../bi-core/canvasLayoutEngine';
import { DIMENSION_LABELS, extractSnapshot } from '../bi-core/selectionStore';
import { formatCurrency, formatNumber, formatPercent } from '../bi-core/associativeEngine';
import { downloadCsv } from '../bi-core/exportHelpers';
import { biApi } from '../bi-core/apiClient';
import { FreeformCanvas, type FreeformPanelDef } from '../components/FreeformCanvas';
import {
  BrandWordmark,
  LEFT_RAIL_OFFSET_X,
  LEFT_RAIL_PANEL_TEMPLATES,
  UNIFIED_CANVAS_BASE_WIDTH,
} from '../components/LeftFilterRail';
import { getSkinPalette } from '../components/skinStyles';
import { useBiI18n } from '../bi-core/I18nContext';

interface MyReportsViewProps {
  skin: BiSkin;
  state: SelectionState;
  snapshot?: FilterSnapshot;
  canViewCost: boolean;
  canExportRaw: boolean;
  leftFilterPanels: FreeformPanelDef[];
  persistedLayout?: unknown;
  onPersistLayout?: (sheetId: string, layout: CanvasLayoutMap) => void;
  contextBridge?: CanvasContextBridge;
  attachAllVersion?: number;
  onReportDetachedChange?: (key: string, detached: boolean) => void;
}

const AD_HOC_DIMENSIONS: DimensionKey[] = [
  'company',
  'year',
  'quarter',
  'month',
  'fiscalYear',
  'fiscalPeriod',
  'salesRep',
  'rsm',
  'customer',
  'customerGroup',
  'productType',
  'productSubType',
  'styleGroup',
  'collection',
  'style',
  'coverType',
  'coverSubType',
  'covers',
  'shipState',
  'shipCity',
];

const CORE_METRICS: Array<{ key: MetricKey; label: string; format: 'currency' | 'number' | 'percent'; costOnly?: boolean }> = [
  { key: 'shipQty', label: 'Ship Qty', format: 'number' },
  { key: 'shipDollars', label: 'Ship Dollars', format: 'currency' },
  { key: 'shipSeats', label: 'Ship Seats', format: 'number' },
  { key: 'openQty', label: 'Open Qty', format: 'number' },
  { key: 'openDollars', label: 'Open Dollars', format: 'currency' },
  { key: 'openSeats', label: 'Open Seats', format: 'number' },
  { key: 'aup', label: 'AUP', format: 'currency' },
  { key: 'totalCost', label: 'Total Cost', format: 'currency', costOnly: true },
  { key: 'grossMarginAmt', label: 'Gross Margin $', format: 'currency', costOnly: true },
  { key: 'grossMarginPct', label: 'Gross Margin %', format: 'percent', costOnly: true },
];

const METRIC_META_MAP = new Map(CORE_METRICS.map((m) => [m.key, m]));
const INITIAL_RESULT_ROWS = 100;
const RESULT_ROWS_STEP = 200;

const DEFAULT_DIMS: DimensionKey[] = ['salesRep', 'styleGroup'];
const DEFAULT_METRICS: MetricKey[] = ['shipQty', 'shipDollars', 'openQty', 'openDollars', 'aup'];

const MY_REPORTS_TEMPLATES: CanvasPanelTemplate[] = [
  ...LEFT_RAIL_PANEL_TEMPLATES,
  { id: 'adhoc-dims', x: LEFT_RAIL_OFFSET_X, y: 0, w: 280, h: 694, minW: 185, minH: 240, zIndex: 5 },
  { id: 'adhoc-metrics', x: LEFT_RAIL_OFFSET_X + 292, y: 0, w: 196, h: 694, minW: 150, minH: 220, zIndex: 6 },
  { id: 'adhoc-result', x: LEFT_RAIL_OFFSET_X + 500, y: 0, w: 680, h: 694, minW: 340, minH: 260, zIndex: 7 },
];

function formatMetricValue(key: MetricKey, raw: unknown): string {
  const val = Number(raw ?? 0);
  const meta = METRIC_META_MAP.get(key);
  if (!meta) return String(val);
  if (meta.format === 'currency') return formatCurrency(val);
  if (meta.format === 'percent') return formatPercent(val);
  return formatNumber(val);
}

function MyReportsViewImpl({
  skin,
  state,
  snapshot: snapshotProp,
  canViewCost,
  canExportRaw,
  leftFilterPanels,
  persistedLayout,
  onPersistLayout,
  contextBridge,
  attachAllVersion = 0,
  onReportDetachedChange,
}: MyReportsViewProps) {
  const { tx } = useBiI18n();
  const palette = getSkinPalette(skin);
  const contextBridgeRef = useRef(contextBridge);
  contextBridgeRef.current = contextBridge;
  const [selectedDims, setSelectedDims] = useState<DimensionKey[]>(DEFAULT_DIMS);
  const [selectedMetrics, setSelectedMetrics] = useState<MetricKey[]>(DEFAULT_METRICS);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [visibleRowLimit, setVisibleRowLimit] = useState(INITIAL_RESULT_ROWS);
  const [sqlPreview, setSqlPreview] = useState('');
  const [engineUsed, setEngineUsed] = useState<'hana' | 'preview-mirror'>('preview-mirror');
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showSql, setShowSql] = useState(false);
  const [detachedResult, setDetachedResult] = useState<{
    rows: Record<string, unknown>[];
    dims: DimensionKey[];
    metrics: MetricKey[];
  } | null>(null);

  useEffect(() => {
    if (attachAllVersion > 0) {
      setDetachedResult(null);
    }
  }, [attachAllVersion]);

  const displayRows = detachedResult ? detachedResult.rows : rows;
  const displayDims = detachedResult ? detachedResult.dims : selectedDims;
  const displayMetrics = detachedResult ? detachedResult.metrics : selectedMetrics;

  const availableMetrics = useMemo(
    () => CORE_METRICS.filter((m) => canViewCost || !m.costOnly),
    [canViewCost],
  );

  useEffect(() => {
    if (!canViewCost) {
      setSelectedMetrics((prev) =>
        prev.filter((k) => !['totalCost', 'grossMarginAmt', 'grossMarginPct'].includes(k)),
      );
    }
  }, [canViewCost]);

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
  const includesOpenMetric = useMemo(
    () => selectedMetrics.some((m) => m === 'openQty' || m === 'openDollars' || m === 'openSeats'),
    [selectedMetrics],
  );

  useEffect(() => {
    if (selectedDims.length === 0 || selectedMetrics.length === 0) {
      setRows([]);
      setVisibleRowLimit(INITIAL_RESULT_ROWS);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    biApi
      .queryAggregate(
        {
          dimensions: selectedDims,
          metrics: selectedMetrics,
          filters: snapshot,
          shipAndOpen: includesOpenMetric,
          limit: 400,
        },
        controller.signal,
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setRows(res.rows);
        setVisibleRowLimit(INITIAL_RESULT_ROWS);
        setSqlPreview(res.sqlPreview);
        setEngineUsed(res.engine);
      })
      .catch(() => {
        // Ignore aborted
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [selectedDims, selectedMetrics, snapshot, includesOpenMetric]);

  const toggleDim = useCallback((dim: DimensionKey) => {
    setSelectedDims((prev) => {
      if (prev.includes(dim)) {
        if (prev.length === 1) return prev;
        return prev.filter((d) => d !== dim);
      }
      if (prev.length >= 6) return prev;
      return [...prev, dim];
    });
  }, []);

  const moveDim = useCallback((dim: DimensionKey, direction: -1 | 1) => {
    setSelectedDims((prev) => {
      const idx = prev.indexOf(dim);
      if (idx < 0) return prev;
      const target = idx + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  }, []);

  const toggleMetric = useCallback((metric: MetricKey) => {
    setSelectedMetrics((prev) => {
      if (prev.includes(metric)) {
        if (prev.length === 1) return prev;
        return prev.filter((m) => m !== metric);
      }
      return [...prev, metric];
    });
  }, []);

  const handleReset = useCallback(() => {
    setSelectedDims(DEFAULT_DIMS);
    setSelectedMetrics(DEFAULT_METRICS);
  }, []);

  const handleExport = useCallback(async () => {
    if (!canExportRaw || rows.length === 0) return;
    setExporting(true);
    try {
      const columns = [
        ...selectedDims.map((d) => ({ header: DIMENSION_LABELS[d], key: d, width: 22 })),
        ...selectedMetrics.map((m) => ({
          header: METRIC_META_MAP.get(m)?.label ?? m,
          key: m,
          width: 16,
        })),
      ];
      await biApi.downloadExcelStream({
        fileName: 'MyReports_AdHoc_Pivot',
        sheetName: 'AdHocReport',
        columns,
        rows,
      });
    } finally {
      setExporting(false);
    }
  }, [canExportRaw, rows, selectedDims, selectedMetrics]);

  const canvasPanels = useMemo<FreeformPanelDef[]>(() => [
    ...leftFilterPanels,
    {
      id: 'adhoc-dims',
      title: '1. Select Dimensions (20)',
      headerRight: (
        <span className="text-[10px] opacity-90 tabular-nums">{selectedDims.length}/6</span>
      ),
      bodyClassName: 'flex flex-col',
      content: (
        <>
          <div className="border-b border-slate-200 bg-slate-50 p-2 shrink-0">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
              {tx('已选列顺序（支持上下调序）', 'Selected Column Order (Move Up / Down)')}
            </div>
            <div className="space-y-1">
              {selectedDims.map((dim, idx) => (
                <div
                  key={dim}
                  className="flex items-center justify-between rounded bg-[#22C55E]/20 border border-emerald-400/60 px-2 py-1 text-xs"
                >
                  <span className="font-medium text-slate-900 truncate">
                    {idx + 1}. {DIMENSION_LABELS[dim]}
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveDim(dim, -1)}
                      aria-label={`Move ${DIMENSION_LABELS[dim]} up`}
                      className="p-0.5 text-slate-700 hover:bg-white rounded disabled:opacity-30"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === selectedDims.length - 1}
                      onClick={() => moveDim(dim, 1)}
                      aria-label={`Move ${DIMENSION_LABELS[dim]} down`}
                      className="p-0.5 text-slate-700 hover:bg-white rounded disabled:opacity-30"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100">
            {AD_HOC_DIMENSIONS.map((dim) => {
              const checked = selectedDims.includes(dim);
              return (
                <label
                  key={dim}
                  className={`flex items-center gap-2 px-2.5 py-1.5 text-xs cursor-pointer transition-colors ${
                    checked ? 'bg-emerald-50 font-semibold text-slate-900' : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleDim(dim)}
                  />
                  <span>{DIMENSION_LABELS[dim]}</span>
                </label>
              );
            })}
          </div>
        </>
      ),
    },
    {
      id: 'adhoc-metrics',
      title: '2. Metrics',
      headerRight: (
        <span className="text-[10px] opacity-90 tabular-nums">{selectedMetrics.length}</span>
      ),
      content: (
        <div>
          <div className="divide-y divide-slate-100">
            {availableMetrics.map((m) => {
              const checked = selectedMetrics.includes(m.key);
              return (
                <label
                  key={m.key}
                  className={`flex items-center gap-2 px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                    checked ? 'bg-emerald-50 font-semibold text-slate-900' : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleMetric(m.key)}
                  />
                  <span>{m.label}</span>
                </label>
              );
            })}
          </div>
          {!canViewCost && (
            <div className="border-t border-slate-200 bg-slate-50 p-2 text-[11px] text-slate-500">
              {tx(
                '当前角色 `CAN_VIEW_COST=0`，Total Cost 与 Gross Margin 指标已在服务端与前端双端剔除。',
                'Current role has `CAN_VIEW_COST=0`; Total Cost and Gross Margin metrics are stripped on both server and client.',
              )}
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'adhoc-result',
      title: `3. Dynamic Ad-hoc Result (${includesOpenMetric ? 'Ship + Open FULL OUTER JOIN' : 'Shipped Sales'})`,
      headerRight: (
        <span className="text-[10px] opacity-90 tabular-nums whitespace-nowrap">
          {loading
            ? tx('聚合计算中...', 'Aggregating...')
            : `${displayRows.length} rows · ${engineUsed === 'hana' ? 'SAP HANA Live' : 'HANA Mirror'}`}
        </span>
      ),
      contextCapabilities: {
        panelTitle: 'Ad-hoc Result Table',
        detachable: true,
        isDetached: Boolean(detachedResult),
        onToggleDetach: () => {
          if (detachedResult) {
            setDetachedResult(null);
            onReportDetachedChange?.('my-reports:adhoc-result', false);
            contextBridgeRef.current?.onNotify(
              tx(
                '已恢复 Ad-hoc 结果表的动态聚合联动 (Attach)',
                'Re-attached Ad-hoc result table to live aggregation (Attach)',
              ),
            );
          } else {
            setDetachedResult({
              rows: [...rows],
              dims: [...selectedDims],
              metrics: [...selectedMetrics],
            });
            onReportDetachedChange?.('my-reports:adhoc-result', true);
            contextBridgeRef.current?.onNotify(
              tx(
                '已冻结 Ad-hoc 聚合结果快照 (Detached)',
                'Detached Ad-hoc result table snapshot (Detached)',
              ),
            );
          }
        },
        exportExcel: canExportRaw ? handleExport : undefined,
        exportLabel: 'CSV',
        exportCsvOrImage: () => {
          const cols = [
            ...displayDims.map((d) => ({ header: DIMENSION_LABELS[d], key: d })),
            ...displayMetrics.map((m) => ({
              header: METRIC_META_MAP.get(m)?.label ?? m,
              key: m,
            })),
          ];
          downloadCsv('MyReports_AdHoc', cols, displayRows);
          contextBridgeRef.current?.onNotify(
            tx('已导出 Ad-hoc 透视表 CSV', 'Exported Ad-hoc pivot CSV'),
          );
        },
      },
      bodyClassName: 'flex flex-col',
      content: (
        <>
          {showSql && sqlPreview && (
            <div className="shrink-0 border-b border-slate-200 bg-slate-900 p-3 text-[11px] text-slate-100 font-mono overflow-x-auto max-h-56">
              <div className="text-slate-400 mb-1">
                {tx(
                  '-- Fastify 参数化白名单查询引擎自动生成（绝无 SQL 拼接注入风险）',
                  '-- Generated by Fastify parameterized allowlist query engine (zero SQL injection risk)',
                )}
              </div>
              <pre className="whitespace-pre-wrap">{sqlPreview}</pre>
            </div>
          )}

          <div className="flex-1 min-h-0 overflow-auto">
            <table className="w-full text-xs border-collapse tabular-nums">
              <thead className="sticky top-0 z-10">
                <tr className={palette.tableHeaderBg}>
                  {displayDims.map((dim) => (
                    <th key={dim} className="px-2.5 py-1.5 text-left whitespace-nowrap">
                      {DIMENSION_LABELS[dim]}
                    </th>
                  ))}
                  {displayMetrics.map((m) => (
                    <th key={m} className="px-2.5 py-1.5 text-right whitespace-nowrap">
                      {METRIC_META_MAP.get(m)?.label ?? m}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayRows.slice(0, visibleRowLimit).map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {displayDims.map((dim) => (
                      <td key={dim} className="px-2.5 py-1.5 font-medium text-slate-800 whitespace-nowrap">
                        {String(row[dim] ?? '-')}
                      </td>
                    ))}
                    {displayMetrics.map((m) => (
                      <td key={m} className="px-2.5 py-1.5 text-right font-mono text-slate-900 whitespace-nowrap">
                        {formatMetricValue(m, row[m])}
                      </td>
                    ))}
                  </tr>
                ))}

                {displayRows.length > visibleRowLimit && (
                  <tr>
                    <td
                      colSpan={displayDims.length + displayMetrics.length}
                      className="bg-slate-50 px-3 py-2 text-center"
                    >
                      <button
                        type="button"
                        onClick={() => setVisibleRowLimit((n) => n + RESULT_ROWS_STEP)}
                        className="rounded border border-blue-200 bg-white px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                      >
                        {tx(
                          `加载更多结果 (+${Math.min(RESULT_ROWS_STEP, displayRows.length - visibleRowLimit)}，剩余 ${displayRows.length - visibleRowLimit} 行)`,
                          `Show more rows (+${Math.min(RESULT_ROWS_STEP, displayRows.length - visibleRowLimit)}, ${displayRows.length - visibleRowLimit} left)`,
                        )}
                      </button>
                    </td>
                  </tr>
                )}

                {!loading && displayRows.length === 0 && (
                  <tr>
                    <td
                      colSpan={displayDims.length + displayMetrics.length}
                      className="px-4 py-8 text-center text-slate-400"
                    >
                      {tx('当前筛选条件下无聚合结果', 'No aggregated rows match the active filters')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      ),
    },
  ], [
    leftFilterPanels,
    selectedDims,
    selectedMetrics,
    availableMetrics,
    canViewCost,
    includesOpenMetric,
    loading,
    displayRows,
    displayDims,
    displayMetrics,
    visibleRowLimit,
    engineUsed,
    detachedResult,
    rows,
    canExportRaw,
    handleExport,
    showSql,
    sqlPreview,
    palette.tableHeaderBg,
    tx,
    moveDim,
    toggleDim,
    toggleMetric,
    onReportDetachedChange,
  ]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <BrandWordmark company={state.company} compact />
          <div className="min-w-0">
            <h1 className={`text-xl font-bold tracking-tight truncate ${palette.headingText}`}>
              {tx(
                'My Reports — 自助式透视报表构建器 (Ad-hoc Builder)',
                'My Reports — Self-Service Ad-hoc Pivot Builder',
              )}
            </h1>
            <div className="text-[11px] text-slate-500 truncate">
              {tx(
                '左侧筛选卡片与右侧三个透视配置/结果窗口全部支持自由拖拽、边缘拉伸、最小化与层叠放大',
                'Left filter rail and ad-hoc builder panels support freeform drag, resize, minimize, and cascading',
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSql((s) => !s)}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {showSql ? tx('隐藏 HANA SQL', 'Hide HANA SQL') : tx('查看生成 SQL', 'View Generated SQL')}
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>

          {canExportRaw && (
            <button
              type="button"
              disabled={exporting || rows.length === 0}
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-1.5 rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? tx('导出中...', 'Exporting...') : tx('导出 Excel', 'Export Excel')}
            </button>
          )}
        </div>
      </div>

      <FreeformCanvas
        sheetId="my-reports"
        skin={skin}
        templates={MY_REPORTS_TEMPLATES}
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

export const MyReportsView = memo(MyReportsViewImpl, (prev, next) => {
  return (
    prev.skin === next.skin &&
    prev.state.company === next.state.company &&
    prev.state.include === next.state.include &&
    prev.state.exclude === next.state.exclude &&
    prev.snapshot === next.snapshot &&
    prev.canViewCost === next.canViewCost &&
    prev.canExportRaw === next.canExportRaw &&
    prev.leftFilterPanels === next.leftFilterPanels &&
    prev.persistedLayout === next.persistedLayout &&
    prev.onPersistLayout === next.onPersistLayout &&
    prev.contextBridge === next.contextBridge &&
    prev.attachAllVersion === next.attachAllVersion &&
    prev.onReportDetachedChange === next.onReportDetachedChange
  );
});
