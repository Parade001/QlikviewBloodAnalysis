import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Download,
  FilterX,
  Layers,
  Search,
  Table2,
  X,
} from 'lucide-react';
import type {
  BiSkin,
  CanvasContextBridge,
  DimensionKey,
  OpenOrderSliceRow,
  SelectValueOptions,
  SelectionState,
} from '../bi-core/types';
import type { CanvasLayoutMap, CanvasPanelTemplate } from '../bi-core/canvasLayoutEngine';
import {
  filterOpenOrdersSlice,
  formatCurrency,
  formatNumber,
} from '../bi-core/associativeEngine';
import { extractSnapshot } from '../bi-core/selectionStore';
import { downloadCsv } from '../bi-core/exportHelpers';
import { biApi } from '../bi-core/apiClient';
import { useBiI18n } from '../bi-core/I18nContext';
import { FreeformCanvas, type FreeformPanelDef } from '../components/FreeformCanvas';
import {
  BrandWordmark,
  LEFT_RAIL_OFFSET_X,
  LEFT_RAIL_PANEL_TEMPLATES,
  UNIFIED_CANVAS_BASE_WIDTH,
} from '../components/LeftFilterRail';
import {
  ExcelColumnFilterHeader,
  type ColumnFilterOption,
  type ColumnSortDirection,
} from '../components/ExcelColumnFilterHeader';
import { getSkinPalette } from '../components/skinStyles';

interface OpenOrdersViewProps {
  skin: BiSkin;
  state: SelectionState;
  rows: OpenOrderSliceRow[];
  allScopedOpen: OpenOrderSliceRow[];
  canExportRaw: boolean;
  company: 'ALL' | 'SMI' | 'FFI';
  leftFilterPanels: FreeformPanelDef[];
  persistedLayout?: unknown;
  onPersistLayout?: (sheetId: string, layout: CanvasLayoutMap) => void;
  onSelectCompany: (company: 'ALL' | 'SMI' | 'FFI') => void;
  onSelectValue: (
    dim: DimensionKey,
    value: string,
    isExcludedGray: boolean,
    options?: SelectValueOptions,
  ) => void;
  onClearDim: (dim: DimensionKey) => void;
  contextBridge?: CanvasContextBridge;
  attachAllVersion?: number;
  onReportDetachedChange?: (key: string, detached: boolean) => void;
}

type OpenViewMode = 'hierarchical' | 'flat';

type OpenColKey =
  | 'company'
  | 'salesRep'
  | 'customer'
  | 'shipCity'
  | 'shipState'
  | 'shipDate'
  | 'orderDate'
  | 'orderNo'
  | 'customerPo'
  | 'style'
  | 'configList'
  | 'schedDate'
  | 'schedStatus'
  | 'late'
  | 'orderLineTag1'
  | 'orderLineTag2'
  | 'auditNote';

const GLOBAL_BACKED_COLS: Partial<Record<OpenColKey, DimensionKey>> = {
  company: 'company',
  salesRep: 'salesRep',
  customer: 'customer',
  shipCity: 'shipCity',
  shipState: 'shipState',
  style: 'style',
};

const COL_LABELS: Record<OpenColKey, string> = {
  company: 'Co',
  salesRep: 'Rep',
  customer: 'Customer',
  shipCity: 'City',
  shipState: 'St',
  shipDate: 'Ship Date',
  orderDate: 'Ord Date',
  orderNo: 'Order#',
  customerPo: 'Cust PO',
  style: 'Style',
  configList: 'Configuration',
  schedDate: 'Sched Date',
  schedStatus: 'Sched Status',
  late: 'Late',
  orderLineTag1: 'OrderLineTag1',
  orderLineTag2: 'OrderLineTag2',
  auditNote: 'Audit Note',
};

function getOpenColValue(r: OpenOrderSliceRow, col: OpenColKey): string {
  switch (col) {
    case 'company':
      return r.company;
    case 'salesRep':
      return r.salesRep;
    case 'customer':
      return r.customer;
    case 'shipCity':
      return r.shipCity;
    case 'shipState':
      return r.shipState;
    case 'shipDate':
      return r.shipDate;
    case 'orderDate':
      return r.orderDate;
    case 'orderNo':
      return r.orderNo;
    case 'customerPo':
      return r.customerPo;
    case 'style':
      return r.style;
    case 'configList':
      return r.configList;
    case 'schedDate':
      return r.schedDate;
    case 'schedStatus':
      return r.schedStatus;
    case 'late':
      return r.lateFlag ? 'yes' : 'no';
    case 'orderLineTag1':
      return r.orderLineTag1 || '-';
    case 'orderLineTag2':
      return r.orderLineTag2 || '-';
    case 'auditNote': {
      const notes: string[] = [];
      if (r.lateFlag) notes.push('LATE');
      if (r.isNegativeScheduled) notes.push('NEG_SCHED');
      if (r.isAbnormalOrderDate) notes.push('DATE_2066+');
      return notes.length > 0 ? notes.join(' · ') : 'OK';
    }
  }
}

interface RepGroup {
  salesRep: string;
  openDollars: number;
  openQty: number;
  complQty: number;
  schedQty: number;
  customers: Array<{
    customer: string;
    shipCity: string;
    shipState: string;
    openDollars: number;
    openQty: number;
    complQty: number;
    schedQty: number;
    orders: Array<{
      orderNo: string;
      customerPo: string;
      orderDate: string;
      shipDate: string;
      schedDate: string;
      schedStatus: string;
      lateFlag: boolean;
      openDollars: number;
      openQty: number;
      complQty: number;
      schedQty: number;
      hasAnomaly: boolean;
      lines: OpenOrderSliceRow[];
    }>;
  }>;
}

const OPEN_ORDERS_TEMPLATES: CanvasPanelTemplate[] = [
  ...LEFT_RAIL_PANEL_TEMPLATES,
  { id: 'kpi-dollars', x: LEFT_RAIL_OFFSET_X, y: 0, w: 286, h: 108, minW: 170, minH: 92, zIndex: 5 },
  { id: 'kpi-qty', x: LEFT_RAIL_OFFSET_X + 298, y: 0, w: 286, h: 108, minW: 170, minH: 92, zIndex: 6 },
  { id: 'kpi-audit', x: LEFT_RAIL_OFFSET_X + 596, y: 0, w: 286, h: 108, minW: 180, minH: 92, zIndex: 7 },
  { id: 'kpi-search', x: LEFT_RAIL_OFFSET_X + 894, y: 0, w: 286, h: 108, minW: 170, minH: 92, zIndex: 8 },
  { id: 'open-grid', x: LEFT_RAIL_OFFSET_X, y: 118, w: 1180, h: 576, minW: 400, minH: 260, zIndex: 9 },
];

export function OpenOrdersView({
  skin,
  state,
  rows,
  allScopedOpen,
  canExportRaw,
  company,
  leftFilterPanels,
  persistedLayout,
  onPersistLayout,
  onSelectCompany,
  onSelectValue,
  onClearDim,
  contextBridge,
  attachAllVersion = 0,
  onReportDetachedChange,
}: OpenOrdersViewProps) {
  const palette = getSkinPalette(skin);
  const { tx } = useBiI18n();
  const [viewMode, setViewMode] = useState<OpenViewMode>('hierarchical');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyAnomalies, setOnlyAnomalies] = useState(false);
  const [localColFilters, setLocalColFilters] = useState<Partial<Record<OpenColKey, string[]>>>({});
  const [sortSpec, setSortSpec] = useState<{ col: OpenColKey; dir: 'asc' | 'desc' } | null>(null);
  const [collapsedReps, setCollapsedReps] = useState<Record<string, boolean>>({});
  const [collapsedOrders, setCollapsedOrders] = useState<Record<string, boolean>>({});
  const [exporting, setExporting] = useState(false);
  const [detachedRows, setDetachedRows] = useState<OpenOrderSliceRow[] | null>(null);

  useEffect(() => {
    if (attachAllVersion > 0) {
      setDetachedRows(null);
    }
  }, [attachAllVersion]);

  const effectiveSourceRows = detachedRows ?? rows;
  const snapshot = useMemo(
    () =>
      extractSnapshot({
        company: state.company,
        include: state.include,
        exclude: state.exclude,
      } as SelectionState),
    [state.company, state.include, state.exclude],
  );

  const applyLocalAndSearchFilters = (
    source: OpenOrderSliceRow[],
    excludeLocalCol?: OpenColKey,
  ) => {
    const q = searchQuery.trim().toLowerCase();
    return source.filter((r) => {
      if (onlyAnomalies && !(r.lateFlag || r.isNegativeScheduled || r.isAbnormalOrderDate)) {
        return false;
      }
      for (const [k, vals] of Object.entries(localColFilters)) {
        const col = k as OpenColKey;
        if (col === excludeLocalCol || !vals || vals.length === 0) continue;
        if (!vals.includes(getOpenColValue(r, col))) return false;
      }
      if (!q) return true;
      const hay = `${r.orderNo} ${r.customerPo} ${r.customer} ${r.salesRep} ${r.shipCity} ${r.shipState} ${r.style} ${r.covers} ${r.configList} ${r.orderLineTag1} ${r.orderLineTag2}`.toLowerCase();
      return hay.includes(q);
    });
  };

  const filtered = useMemo(() => {
    const list = applyLocalAndSearchFilters(effectiveSourceRows);
    if (sortSpec) {
      const mul = sortSpec.dir === 'asc' ? 1 : -1;
      return [...list].sort((a, b) =>
        getOpenColValue(a, sortSpec.col).localeCompare(getOpenColValue(b, sortSpec.col)) * mul,
      );
    }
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
  }, [effectiveSourceRows, searchQuery, onlyAnomalies, localColFilters, sortSpec, viewMode]);

  const getSelectedValuesForCol = (col: OpenColKey): string[] => {
    const globalDim = GLOBAL_BACKED_COLS[col];
    if (globalDim) {
      if (globalDim === 'company') {
        return state.company === 'ALL' ? [] : [state.company];
      }
      return state.include[globalDim] ?? [];
    }
    return localColFilters[col] ?? [];
  };

  // 计算任意列的类 Excel + QlikView 绿-白-灰下拉候选项
  const getOptionsForCol = (col: OpenColKey): ColumnFilterOption[] => {
    const globalDim = GLOBAL_BACKED_COLS[col];
    const selected = getSelectedValuesForCol(col);
    const selectedSet = new Set(selected);

    // 全部候选值集合（来自当前角色权限内的全量在手订单）
    const allCounts = new Map<string, number>();
    for (const r of allScopedOpen) {
      const val = getOpenColValue(r, col);
      allCounts.set(val, (allCounts.get(val) ?? 0) + 1);
    }

    // 除本列外，其它全部筛选条件命中后的「关联可选」行集
    let otherFilteredRows: OpenOrderSliceRow[];
    if (globalDim) {
      const snapWithoutSelf = {
        company: globalDim === 'company' ? ('ALL' as const) : snapshot.company,
        include: { ...snapshot.include },
        exclude: { ...snapshot.exclude },
      };
      if (globalDim !== 'company') {
        delete snapWithoutSelf.include[globalDim];
        delete snapWithoutSelf.exclude[globalDim];
      }
      const globallyFilteredWithoutSelf = filterOpenOrdersSlice(allScopedOpen, snapWithoutSelf);
      otherFilteredRows = applyLocalAndSearchFilters(globallyFilteredWithoutSelf);
    } else {
      otherFilteredRows = applyLocalAndSearchFilters(rows, col);
    }

    const possibleCounts = new Map<string, number>();
    for (const r of otherFilteredRows) {
      const val = getOpenColValue(r, col);
      possibleCounts.set(val, (possibleCounts.get(val) ?? 0) + 1);
    }

    const green: ColumnFilterOption[] = [];
    const white: ColumnFilterOption[] = [];
    const gray: ColumnFilterOption[] = [];

    const sortedKeys = Array.from(allCounts.keys()).sort((a, b) => a.localeCompare(b));
    for (const val of sortedKeys) {
      const pCount = possibleCounts.get(val) ?? 0;
      if (selectedSet.has(val)) {
        green.push({ value: val, count: pCount || allCounts.get(val) || 0, state: 'selected' });
      } else if (pCount > 0) {
        white.push({ value: val, count: pCount, state: 'possible' });
      } else {
        gray.push({ value: val, count: 0, state: 'excluded' });
      }
    }

    return [...green, ...white, ...gray];
  };

  const handleToggleColValue = (col: OpenColKey, value: string, isExcludedGray: boolean) => {
    const globalDim = GLOBAL_BACKED_COLS[col];
    if (globalDim) {
      onSelectValue(globalDim, value, isExcludedGray, { multi: true });
      return;
    }

    setLocalColFilters((prev) => {
      const current = prev[col] ?? [];
      const exists = current.includes(value);
      if (isExcludedGray) {
        // 点击灰色项：若仅本列互斥则直接替换为该值；若其它本地列冲突则一并放宽
        return { [col]: [value] };
      }
      const updated = exists ? current.filter((v) => v !== value) : [...current, value];
      const next = { ...prev };
      if (updated.length > 0) next[col] = updated;
      else delete next[col];
      return next;
    });
  };

  const handleSelectColValues = (col: OpenColKey, values: string[]) => {
    const globalDim = GLOBAL_BACKED_COLS[col];
    if (globalDim) {
      for (const v of values) {
        if (!getSelectedValuesForCol(col).includes(v)) {
          onSelectValue(globalDim, v, false, { multi: true });
        }
      }
      return;
    }
    setLocalColFilters((prev) => ({ ...prev, [col]: values }));
  };

  const handleClearCol = (col: OpenColKey) => {
    const globalDim = GLOBAL_BACKED_COLS[col];
    if (globalDim) {
      onClearDim(globalDim);
      return;
    }
    setLocalColFilters((prev) => {
      const next = { ...prev };
      delete next[col];
      return next;
    });
  };

  const handleSortCol = (col: OpenColKey, dir: ColumnSortDirection) => {
    setSortSpec(dir ? { col, dir } : null);
  };

  const activeLocalFilterEntries = useMemo(
    () =>
      (Object.entries(localColFilters) as Array<[OpenColKey, string[]]>).filter(
        ([, vals]) => vals && vals.length > 0,
      ),
    [localColFilters],
  );

  const renderFilterHeader = (
    col: OpenColKey,
    align: 'left' | 'right' | 'center' = 'left',
  ) => (
    <ExcelColumnFilterHeader
      label={COL_LABELS[col]}
      skin={skin}
      options={getOptionsForCol(col)}
      selectedValues={getSelectedValuesForCol(col)}
      sortDirection={sortSpec?.col === col ? sortSpec.dir : null}
      align={align}
      isGlobalSynced={Boolean(GLOBAL_BACKED_COLS[col])}
      onToggleValue={(val, isGray) => handleToggleColValue(col, val, isGray)}
      onSelectValues={(vals) => handleSelectColValues(col, vals)}
      onClear={() => handleClearCol(col)}
      onSortChange={(dir) => handleSortCol(col, dir)}
    />
  );

  const summary = useMemo(() => {
    let openDollars = 0;
    let openQty = 0;
    let complQty = 0;
    let schedQty = 0;
    let lateCount = 0;
    let negSchedCount = 0;
    let abnormalDateCount = 0;
    let minDollars = Infinity;
    let maxDollars = -Infinity;
    for (const r of filtered) {
      openDollars += r.openDollars;
      openQty += r.openQty;
      complQty += r.complQty;
      schedQty += r.schedQty;
      if (r.openDollars < minDollars) minDollars = r.openDollars;
      if (r.openDollars > maxDollars) maxDollars = r.openDollars;
      if (r.lateFlag) lateCount += 1;
      if (r.isNegativeScheduled) negSchedCount += 1;
      if (r.isAbnormalOrderDate) abnormalDateCount += 1;
    }
    return {
      openDollars,
      avgDollars: filtered.length > 0 ? openDollars / filtered.length : 0,
      minDollars: Number.isFinite(minDollars) ? minDollars : 0,
      maxDollars: Number.isFinite(maxDollars) ? maxDollars : 0,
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
            shipCity: string;
            shipState: string;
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
                schedDate: string;
                schedStatus: string;
                lateFlag: boolean;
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
        cust = {
          shipCity: r.shipCity,
          shipState: r.shipState,
          openDollars: 0,
          openQty: 0,
          complQty: 0,
          schedQty: 0,
          orderMap: new Map(),
        };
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
          schedDate: r.schedDate,
          schedStatus: r.schedStatus,
          lateFlag: r.lateFlag,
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
      if (r.lateFlag) ord.lateFlag = true;
      if (r.lateFlag || r.isNegativeScheduled || r.isAbnormalOrderDate) {
        ord.hasAnomaly = true;
      }
      ord.lines.push(r);
    }

    const reps = Array.from(repMap.entries()).map(([salesRep, rep]) => ({
      salesRep,
      openDollars: rep.openDollars,
      openQty: rep.openQty,
      complQty: rep.complQty,
      schedQty: rep.schedQty,
      customers: Array.from(rep.custMap.entries())
        .map(([customer, c]) => ({
          customer,
          shipCity: c.shipCity,
          shipState: c.shipState,
          openDollars: c.openDollars,
          openQty: c.openQty,
          complQty: c.complQty,
          schedQty: c.schedQty,
          orders: Array.from(c.orderMap.values()).sort((a, b) => {
            if (sortSpec?.col === 'orderNo') {
              return (
                a.orderNo.localeCompare(b.orderNo) * (sortSpec.dir === 'asc' ? 1 : -1)
              );
            }
            if (sortSpec?.col === 'orderDate') {
              return (
                a.orderDate.localeCompare(b.orderDate) * (sortSpec.dir === 'asc' ? 1 : -1)
              );
            }
            if (sortSpec?.col === 'shipDate') {
              return (
                a.shipDate.localeCompare(b.shipDate) * (sortSpec.dir === 'asc' ? 1 : -1)
              );
            }
            return b.openDollars - a.openDollars;
          }),
        }))
        .sort((a, b) => {
          if (sortSpec?.col === 'customer') {
            return (
              a.customer.localeCompare(b.customer) * (sortSpec.dir === 'asc' ? 1 : -1)
            );
          }
          if (sortSpec?.col === 'shipCity') {
            return (
              a.shipCity.localeCompare(b.shipCity) * (sortSpec.dir === 'asc' ? 1 : -1)
            );
          }
          if (sortSpec?.col === 'shipState') {
            return (
              a.shipState.localeCompare(b.shipState) * (sortSpec.dir === 'asc' ? 1 : -1)
            );
          }
          return b.openDollars - a.openDollars;
        }),
    }));

    return reps.sort((a, b) => {
      if (sortSpec?.col === 'salesRep') {
        return a.salesRep.localeCompare(b.salesRep) * (sortSpec.dir === 'asc' ? 1 : -1);
      }
      return b.openDollars - a.openDollars;
    });
  }, [filtered, sortSpec]);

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
          { header: 'City', key: 'shipCity', width: 14 },
          { header: 'St', key: 'shipState', width: 6 },
          { header: 'Order #', key: 'orderNo', width: 14 },
          { header: 'Line #', key: 'orderLineNo', width: 8 },
          { header: 'PO #', key: 'customerPo', width: 14 },
          { header: 'Order Date', key: 'orderDate', width: 13 },
          { header: 'Ship Date', key: 'shipDate', width: 13 },
          { header: 'Sched Date', key: 'schedDate', width: 13 },
          { header: 'Sched Status', key: 'schedStatus', width: 14 },
          { header: 'Style', key: 'style', width: 14 },
          { header: 'Configuration', key: 'configList', width: 24 },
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

  const canvasPanels: FreeformPanelDef[] = [
    ...leftFilterPanels,
    {
      id: 'kpi-dollars',
      title: 'Open Dollars',
      bodyClassName: 'p-2.5 flex flex-col justify-center',
      content: (
        <div>
          <div className="font-mono text-lg font-bold text-slate-900 tabular-nums">
            {formatCurrency(summary.openDollars)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            Avg {formatCurrency(summary.avgDollars)} · Max {formatCurrency(summary.maxDollars)}
          </div>
        </div>
      ),
    },
    {
      id: 'kpi-qty',
      title: 'Open Qty',
      bodyClassName: 'p-2.5 flex flex-col justify-center',
      content: (
        <div>
          <div className="font-mono text-lg font-bold text-slate-900 tabular-nums">
            {formatNumber(summary.openQty)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {filtered.length} lines · Compl {formatNumber(summary.complQty)} · Sched{' '}
            {formatNumber(summary.schedQty)}
          </div>
        </div>
      ),
    },
    {
      id: 'kpi-audit',
      title: tx('异常预警审计 (Audit Flags)', 'Audit Flags'),
      headerRight: (
        <label className="inline-flex items-center gap-1 text-[10px] cursor-pointer whitespace-nowrap">
          <input
            type="checkbox"
            checked={onlyAnomalies}
            onChange={(e) => setOnlyAnomalies(e.target.checked)}
          />
          {tx('仅看异常', 'Anomalies Only')}
        </label>
      ),
      bodyClassName: 'p-2.5 flex flex-col justify-center',
      content: (
        <div className="text-[11px] text-slate-700 tabular-nums space-y-1">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
            <span>
              {tx('逾期 Late: ', 'Late: ')}
              <strong className="font-mono text-amber-800">{summary.lateCount}</strong> ·{' '}
              {tx('负排产: ', 'Neg Sched: ')}
              <strong className="font-mono text-amber-800">{summary.negSchedCount}</strong>
            </span>
          </div>
          <div>
            {tx('异常日期 (2066+): ', 'Abnormal Date (2066+): ')}
            <strong className="font-mono text-red-700">{summary.abnormalDateCount}</strong>
          </div>
        </div>
      ),
    },
    {
      id: 'kpi-search',
      title: 'Search Open Order Information',
      bodyClassName: 'p-2.5 flex items-center',
      content: (
        <div className="relative w-full">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            id="open-order-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Order# / PO# / City / Style / Tag..."
            aria-label={tx('实时订单、PO、城市或Tag检索', 'Search orders, PO, city, style, or tags')}
            className="w-full rounded border border-slate-300 bg-white py-1.5 pl-7 pr-2 text-xs focus:border-blue-600 focus:outline-none"
          />
        </div>
      ),
    },
    {
      id: 'open-grid',
      title:
        viewMode === 'hierarchical'
          ? tx(
              'Open Orders（表头 ▼ 支持类 Excel 搜索筛选与排序）',
              'Open Orders (Click ▼ on headers for Excel-style filter & sort)',
            )
          : tx(
              'Open Orders (No Totals) — 无小计全字段平铺宽表（表头 ▼ 支持搜索筛选）',
              'Open Orders (No Totals) — Flat Wide Table (Header ▼ Filter & Sort)',
            ),
      headerRight: (
        <span className="text-[10px] opacity-90 tabular-nums whitespace-nowrap">
          {viewMode === 'hierarchical'
            ? `${groupedHierarchy.length} Reps · ${filtered.length} Lines`
            : `${filtered.length} rows`}
        </span>
      ),
      contextCapabilities: {
        panelTitle: 'Open Orders Grid',
        detachable: true,
        isDetached: Boolean(detachedRows),
        onToggleDetach: () => {
          if (detachedRows) {
            setDetachedRows(null);
            onReportDetachedChange?.('open-orders:open-grid', false);
            contextBridge?.onNotify(
              tx(
                '已恢复 Open Orders 明细表的全局筛选联动 (Attach)',
                'Re-attached Open Orders table to global filters (Attach)',
              ),
            );
          } else {
            setDetachedRows([...rows]);
            onReportDetachedChange?.('open-orders:open-grid', true);
            contextBridge?.onNotify(
              tx(
                '已冻结 Open Orders 明细表快照 (Detached)',
                'Detached Open Orders table snapshot (Detached)',
              ),
            );
          }
        },
        exportExcel: canExportRaw ? handleExportExcel : undefined,
        exportLabel: 'CSV',
        exportCsvOrImage: () => {
          downloadCsv(
            viewMode === 'flat' ? 'OpenOrders_Flat' : 'OpenOrders_Hierarchy',
            [
              { header: 'Company', key: 'company' },
              { header: 'Sales Rep', key: 'salesRep' },
              { header: 'Customer', key: 'customer' },
              { header: 'Order #', key: 'orderNo' },
              { header: 'PO #', key: 'customerPo' },
              { header: 'Order Date', key: 'orderDate' },
              { header: 'Ship Date', key: 'shipDate' },
              { header: 'Style', key: 'style' },
              { header: 'Open Dollars', key: 'openDollars' },
              { header: 'Open Qty', key: 'openQty' },
            ],
            filtered as unknown as Record<string, unknown>[],
          );
          contextBridge?.onNotify(
            tx('已导出 Open Orders UTF-8 CSV 文件', 'Exported Open Orders UTF-8 CSV'),
          );
        },
        fastChange: {
          currentType: viewMode === 'hierarchical' ? 'pivot' : 'table',
          allowedTypes: ['pivot', 'table'],
          onChange: (next) => {
            setViewMode(next === 'pivot' ? 'hierarchical' : 'flat');
            contextBridge?.onNotify(
              next === 'pivot'
                ? tx('已切换为分级透视视图 (Hierarchical)', 'Switched to Hierarchical Pivot Table')
                : tx('已切换为无小计平铺明细表 (Straight Table)', 'Switched to Flat Straight Table'),
            );
          },
        },
      },
      content: (
        <div className="flex flex-col h-full">
          {/* Active Local Column Filters Strip */}
          {(activeLocalFilterEntries.length > 0 || sortSpec) && (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-emerald-50/70 px-2.5 py-1 text-[11px] shrink-0">
              <span className="font-medium text-emerald-900">
                {tx('表头列筛选:', 'Column Filters:')}
              </span>
              {activeLocalFilterEntries.map(([col, vals]) => (
                <span
                  key={col}
                  className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-white px-1.5 py-0.5 text-[10px] text-slate-800"
                >
                  <strong>{COL_LABELS[col]}</strong>: {vals.length <= 2 ? vals.join(', ') : `${vals[0]} (+${vals.length - 1})`}
                  <button
                    type="button"
                    onClick={() => handleClearCol(col)}
                    aria-label={tx(`清除 ${COL_LABELS[col]} 筛选`, `Clear ${COL_LABELS[col]} filter`)}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
              {sortSpec && (
                <span className="inline-flex items-center gap-1 rounded border border-blue-200 bg-white px-1.5 py-0.5 text-[10px] text-blue-800">
                  {tx('排序:', 'Sort:')} {COL_LABELS[sortSpec.col]} {sortSpec.dir === 'asc' ? '↑' : '↓'}
                  <button
                    type="button"
                    onClick={() => setSortSpec(null)}
                    aria-label={tx('清除排序', 'Clear sort')}
                    className="text-blue-400 hover:text-red-600"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  setLocalColFilters({});
                  setSortSpec(null);
                }}
                className="ml-auto inline-flex items-center gap-1 text-[10px] font-medium text-red-700 hover:underline"
              >
                <FilterX className="h-3 w-3" />
                {tx('清除全部列筛选', 'Clear All Column Filters')}
              </button>
            </div>
          )}

          <div className="flex-1 min-h-0 overflow-auto">
            {viewMode === 'hierarchical' ? (
              <table className="w-full min-w-[1380px] text-[11px] border-collapse tabular-nums">
                <thead className="sticky top-0 z-10">
                  <tr className={palette.tableHeaderBg}>
                    <th className="px-1.5 py-1.5 text-left min-w-[116px] border-r border-slate-200/80">
                      {renderFilterHeader('salesRep')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[180px] border-r border-slate-200/80">
                      {renderFilterHeader('customer')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[96px] border-r border-slate-200/80">
                      {renderFilterHeader('shipCity')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[54px] border-r border-slate-200/80">
                      {renderFilterHeader('shipState')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[92px] border-r border-slate-200/80">
                      {renderFilterHeader('shipDate')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[92px] border-r border-slate-200/80">
                      {renderFilterHeader('orderDate')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[82px] border-r border-slate-200/80">
                      {renderFilterHeader('orderNo')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[104px] border-r border-slate-200/80">
                      {renderFilterHeader('customerPo')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[88px] border-r border-slate-200/80">
                      {renderFilterHeader('style')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[168px] border-r border-slate-200/80">
                      {renderFilterHeader('configList')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[88px] border-r border-slate-200/80">
                      {renderFilterHeader('schedDate')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[86px] border-r border-slate-200/80">
                      {renderFilterHeader('schedStatus')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[58px] border-r border-slate-200/80">
                      {renderFilterHeader('late')}
                    </th>
                    <th className="px-2 py-1.5 text-right whitespace-nowrap border-r border-slate-200/80">
                      Open $
                    </th>
                    <th className="px-2 py-1.5 text-right whitespace-nowrap border-r border-slate-200/80">
                      Open Qty
                    </th>
                    <th className="px-2 py-1.5 text-right whitespace-nowrap border-r border-slate-200/80">
                      Compl
                    </th>
                    <th className="px-2 py-1.5 text-right whitespace-nowrap">Sched</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr className="bg-slate-100 font-bold text-slate-900">
                    <td className="px-2 py-1.5" colSpan={13}>
                      Grand Total ({filtered.length} lines)
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono">
                      {formatCurrency(summary.openDollars)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono">
                      {formatNumber(summary.openQty)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono">
                      {formatNumber(summary.complQty)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono">
                      {formatNumber(summary.schedQty)}
                    </td>
                  </tr>

                  {groupedHierarchy.map((rep) => {
                    const repCollapsed = Boolean(collapsedReps[rep.salesRep]);
                    return (
                      <RepGroupRows
                        key={rep.salesRep}
                        rep={rep}
                        collapsed={repCollapsed}
                        collapsedOrders={collapsedOrders}
                        subtotalClass={palette.subtotalRowBg}
                        onToggleRep={() =>
                          setCollapsedReps((prev) => ({
                            ...prev,
                            [rep.salesRep]: !prev[rep.salesRep],
                          }))
                        }
                        onToggleOrder={(ordKey) =>
                          setCollapsedOrders((prev) => ({
                            ...prev,
                            [ordKey]: !prev[ordKey],
                          }))
                        }
                      />
                    );
                  })}

                  {groupedHierarchy.length === 0 && (
                    <tr>
                      <td colSpan={17} className="px-4 py-8 text-center text-slate-400">
                        {tx('当前筛选条件下无未清订单记录', 'No open order records match current filters')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full min-w-[1440px] text-[11px] border-collapse tabular-nums">
                <thead className="sticky top-0 z-10">
                  <tr className={palette.tableHeaderBg}>
                    <th className="px-1.5 py-1.5 text-left min-w-[54px] border-r border-slate-200/80">
                      {renderFilterHeader('company')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[92px] border-r border-slate-200/80">
                      {renderFilterHeader('orderNo')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[110px] border-r border-slate-200/80">
                      {renderFilterHeader('salesRep')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[164px] border-r border-slate-200/80">
                      {renderFilterHeader('customer')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[92px] border-r border-slate-200/80">
                      {renderFilterHeader('shipCity')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[52px] border-r border-slate-200/80">
                      {renderFilterHeader('shipState')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[90px] border-r border-slate-200/80">
                      {renderFilterHeader('orderDate')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[90px] border-r border-slate-200/80">
                      {renderFilterHeader('shipDate')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[84px] border-r border-slate-200/80">
                      {renderFilterHeader('style')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[152px] border-r border-slate-200/80">
                      {renderFilterHeader('configList')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[80px] border-r border-slate-200/80">
                      {renderFilterHeader('schedStatus')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[56px] border-r border-slate-200/80">
                      {renderFilterHeader('late')}
                    </th>
                    <th className="px-1.5 py-1.5 text-right whitespace-nowrap border-r border-slate-200/80">
                      Open $
                    </th>
                    <th className="px-1.5 py-1.5 text-right whitespace-nowrap border-r border-slate-200/80">
                      Open
                    </th>
                    <th className="px-1.5 py-1.5 text-right whitespace-nowrap border-r border-slate-200/80">
                      Compl
                    </th>
                    <th className="px-1.5 py-1.5 text-right whitespace-nowrap border-r border-slate-200/80">
                      Sched
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[110px] border-r border-slate-200/80">
                      {renderFilterHeader('orderLineTag1')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[110px] border-r border-slate-200/80">
                      {renderFilterHeader('orderLineTag2')}
                    </th>
                    <th className="px-1.5 py-1.5 text-left min-w-[92px]">
                      {renderFilterHeader('auditNote')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((r) => {
                    const hasWarn = r.lateFlag || r.isNegativeScheduled || r.isAbnormalOrderDate;
                    const auditText = getOpenColValue(r, 'auditNote');
                    return (
                      <tr
                        key={r.openOrderRowId}
                        className={hasWarn ? 'bg-amber-50/75 hover:bg-amber-50' : 'hover:bg-slate-50'}
                      >
                        <td className="px-1.5 py-1 font-mono font-semibold">{r.company}</td>
                        <td className="px-1.5 py-1 font-mono whitespace-nowrap">
                          {r.orderNo}-{r.orderLineNo}
                        </td>
                        <td className="px-1.5 py-1 whitespace-nowrap max-w-[116px] truncate" title={r.salesRep}>
                          {r.salesRep}
                        </td>
                        <td className="px-1.5 py-1 max-w-[164px] truncate" title={`${r.customer} (PO: ${r.customerPo})`}>
                          {r.customer}
                        </td>
                        <td className="px-1.5 py-1 whitespace-nowrap">{r.shipCity}</td>
                        <td className="px-1.5 py-1 font-mono whitespace-nowrap">{r.shipState}</td>
                        <td
                          className={`px-1.5 py-1 font-mono whitespace-nowrap ${
                            r.isAbnormalOrderDate ? 'font-bold text-red-700' : ''
                          }`}
                        >
                          {r.orderDate}
                        </td>
                        <td className="px-1.5 py-1 font-mono whitespace-nowrap">{r.shipDate}</td>
                        <td className="px-1.5 py-1 font-mono whitespace-nowrap">{r.style}</td>
                        <td className="px-1.5 py-1 max-w-[164px] truncate text-slate-600" title={r.configList}>
                          {r.configList}
                        </td>
                        <td className="px-1.5 py-1 font-mono text-center">{r.schedStatus}</td>
                        <td
                          className={`px-1.5 py-1 font-mono text-center ${
                            r.lateFlag ? 'font-semibold text-amber-800' : 'text-slate-500'
                          }`}
                        >
                          {r.lateFlag ? 'yes' : 'no'}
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
                          {auditText}
                        </td>
                      </tr>
                    );
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={19} className="px-4 py-8 text-center text-slate-400">
                        {tx('无匹配未清订单明细', 'No matching open order lines')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-2.5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1 min-w-[280px]">
          <BrandWordmark company={company} compact />
          <div className="min-w-0">
            <h1 className={`text-xl font-bold tracking-tight ${palette.headingText}`}>
              Open Orders
            </h1>
            <div className="text-[11px] text-slate-500 truncate">
              {tx(
                'ADS.V_FR_OPEN_ORDERS · 表头 ▼ 支持类 Excel 搜索筛选排序，并与左侧可拖拽筛选卡片双向联动',
                'ADS.V_FR_OPEN_ORDERS · Header ▼ supports Excel-style filter & sort synced with draggable left filter cards',
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              {tx('Open Orders (分级)', 'Open Orders (Grouped)')}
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
              {exporting ? tx('导出中...', 'Exporting...') : tx('导出 Excel', 'Export Excel')}
            </button>
          )}
        </div>
      </div>

      {/* Free-Form Canvas */}
      <FreeformCanvas
        sheetId="open-orders"
        skin={skin}
        templates={OPEN_ORDERS_TEMPLATES}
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

function RepGroupRows({
  rep,
  collapsed,
  collapsedOrders,
  subtotalClass,
  onToggleRep,
  onToggleOrder,
}: {
  rep: RepGroup;
  collapsed: boolean;
  collapsedOrders: Record<string, boolean>;
  subtotalClass: string;
  onToggleRep: () => void;
  onToggleOrder: (key: string) => void;
}) {
  return (
    <>
      <tr className={subtotalClass}>
        <td className="px-2 py-1.5" colSpan={13}>
          <button
            type="button"
            onClick={onToggleRep}
            className="inline-flex items-center gap-1.5 font-semibold text-slate-900 hover:text-blue-700"
          >
            {collapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            <span>{rep.salesRep}</span>
            <span className="font-normal text-slate-500">
              ({rep.customers.length} customers · Total)
            </span>
          </button>
        </td>
        <td className="px-2 py-1.5 text-right font-mono">{formatCurrency(rep.openDollars)}</td>
        <td className="px-2 py-1.5 text-right font-mono">{formatNumber(rep.openQty)}</td>
        <td className="px-2 py-1.5 text-right font-mono">{formatNumber(rep.complQty)}</td>
        <td className="px-2 py-1.5 text-right font-mono">{formatNumber(rep.schedQty)}</td>
      </tr>

      {!collapsed &&
        rep.customers.map((cust) => (
          <CustomerOrderRows
            key={`${rep.salesRep}-${cust.customer}`}
            repName={rep.salesRep}
            cust={cust}
            collapsedOrders={collapsedOrders}
            onToggleOrder={onToggleOrder}
          />
        ))}
    </>
  );
}

function CustomerOrderRows({
  repName,
  cust,
  collapsedOrders,
  onToggleOrder,
}: {
  repName: string;
  cust: RepGroup['customers'][number];
  collapsedOrders: Record<string, boolean>;
  onToggleOrder: (key: string) => void;
}) {
  return (
    <>
      {cust.orders.map((ord, ordIdx) => {
        const ordKey = `${repName}|${cust.customer}|${ord.orderNo}`;
        const isCollapsed = Boolean(collapsedOrders[ordKey]);
        return (
          <OrderRowBlock
            key={ordKey}
            repName={repName}
            customer={cust.customer}
            shipCity={cust.shipCity}
            shipState={cust.shipState}
            showCustomerMeta={ordIdx === 0}
            ord={ord}
            collapsed={isCollapsed}
            onToggle={() => onToggleOrder(ordKey)}
          />
        );
      })}
      <tr className="bg-slate-50/90 font-semibold text-slate-800 border-b border-slate-200">
        <td className="px-2 py-1 text-slate-400">{repName}</td>
        <td className="px-2 py-1" colSpan={12}>
          Total — {cust.customer} ({cust.orders.length} orders)
        </td>
        <td className="px-2 py-1 text-right font-mono">{formatCurrency(cust.openDollars)}</td>
        <td className="px-2 py-1 text-right font-mono">{formatNumber(cust.openQty)}</td>
        <td className="px-2 py-1 text-right font-mono">{formatNumber(cust.complQty)}</td>
        <td className="px-2 py-1 text-right font-mono">{formatNumber(cust.schedQty)}</td>
      </tr>
    </>
  );
}

function OrderRowBlock({
  repName,
  customer,
  shipCity,
  shipState,
  showCustomerMeta,
  ord,
  collapsed,
  onToggle,
}: {
  repName: string;
  customer: string;
  shipCity: string;
  shipState: string;
  showCustomerMeta: boolean;
  ord: RepGroup['customers'][number]['orders'][number];
  collapsed: boolean;
  onToggle: () => void;
}) {
  const { tx } = useBiI18n();
  return (
    <>
      {!collapsed &&
        ord.lines.map((line, lineIdx) => {
          const hasWarn = line.lateFlag || line.isNegativeScheduled || line.isAbnormalOrderDate;
          return (
            <tr
              key={line.openOrderRowId}
              className={
                hasWarn ? 'bg-amber-50/65 hover:bg-amber-50' : 'bg-white hover:bg-slate-50/80'
              }
            >
              <td className="px-2 py-1 text-slate-500 whitespace-nowrap">
                {showCustomerMeta && lineIdx === 0 ? repName : ''}
              </td>
              <td className="px-2 py-1 font-medium text-slate-900 max-w-[190px] truncate" title={customer}>
                {lineIdx === 0 ? customer : ''}
              </td>
              <td className="px-2 py-1 text-slate-700 whitespace-nowrap">
                {lineIdx === 0 ? shipCity : ''}
              </td>
              <td className="px-2 py-1 font-mono text-slate-700 whitespace-nowrap">
                {lineIdx === 0 ? shipState : ''}
              </td>
              <td className="px-2 py-1 font-mono text-slate-700 whitespace-nowrap">
                {lineIdx === 0 ? ord.shipDate : ''}
              </td>
              <td
                className={`px-2 py-1 font-mono whitespace-nowrap ${
                  line.isAbnormalOrderDate ? 'font-bold text-red-700' : 'text-slate-700'
                }`}
              >
                {lineIdx === 0 ? ord.orderDate : ''}
              </td>
              <td className="px-2 py-1 font-mono whitespace-nowrap">
                {lineIdx === 0 ? (
                  <button
                    type="button"
                    onClick={onToggle}
                    className="inline-flex items-center gap-0.5 text-blue-700 hover:underline"
                    title={tx('折叠/展开订单行', 'Collapse/expand order lines')}
                  >
                    <ChevronDown className="h-3 w-3 shrink-0" />
                    {ord.orderNo}
                  </button>
                ) : (
                  <span className="pl-3.5 text-slate-400">L{line.orderLineNo}</span>
                )}
              </td>
              <td className="px-2 py-1 font-mono text-slate-600 whitespace-nowrap">
                {lineIdx === 0 ? ord.customerPo : ''}
              </td>
              <td className="px-2 py-1 font-mono text-slate-800 whitespace-nowrap">
                {line.style}
              </td>
              <td
                className="px-2 py-1 text-slate-600 max-w-[180px] truncate"
                title={line.configList}
              >
                {line.configList}
              </td>
              <td className="px-2 py-1 font-mono text-slate-600 whitespace-nowrap">
                {line.schedDate}
              </td>
              <td className="px-2 py-1 font-mono text-center text-slate-700 whitespace-nowrap">
                {line.schedStatus}
              </td>
              <td
                className={`px-2 py-1 font-mono text-center whitespace-nowrap ${
                  line.lateFlag ? 'font-semibold text-amber-800' : 'text-slate-500'
                }`}
              >
                {line.lateFlag ? 'yes' : 'no'}
              </td>
              <td className="px-2 py-1 text-right font-mono">
                {formatCurrency(line.openDollars)}
              </td>
              <td className="px-2 py-1 text-right font-mono">{line.openQty}</td>
              <td className="px-2 py-1 text-right font-mono">{line.complQty}</td>
              <td
                className={`px-2 py-1 text-right font-mono ${
                  line.isNegativeScheduled ? 'font-bold text-red-700' : ''
                }`}
              >
                {line.schedQty}
              </td>
            </tr>
          );
        })}

      {/* Order Subtotal Row (matches QlikView Total row under each Order#) */}
      <tr className="bg-slate-50/50 text-slate-800 font-medium">
        <td className="px-2 py-1" colSpan={6} />
        <td className="px-2 py-1 font-mono" colSpan={7}>
          <button
            type="button"
            onClick={onToggle}
            className="inline-flex items-center gap-1 text-slate-800 hover:text-blue-700"
          >
            {collapsed ? (
              <ChevronRight className="h-3 w-3 shrink-0" />
            ) : (
              <ChevronDown className="h-3 w-3 shrink-0" />
            )}
            <span>
              Total ({ord.orderNo} · {ord.lines.length}L)
            </span>
          </button>
        </td>
        <td className="px-2 py-1 text-right font-mono">{formatCurrency(ord.openDollars)}</td>
        <td className="px-2 py-1 text-right font-mono">{formatNumber(ord.openQty)}</td>
        <td className="px-2 py-1 text-right font-mono">{formatNumber(ord.complQty)}</td>
        <td className="px-2 py-1 text-right font-mono">{formatNumber(ord.schedQty)}</td>
      </tr>
    </>
  );
}
