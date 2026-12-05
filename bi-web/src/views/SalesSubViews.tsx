import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import type {
  BiSkin,
  DimensionKey,
  FastChangeVizType,
  FilterSnapshot,
  OpenOrderSliceRow,
  SalesLineSliceRow,
  SalesSubView,
} from '../bi-core/types';
import {
  formatCurrency,
  formatNumber,
  formatPercent,
  type HistoryCubeSummaryBundle,
} from '../bi-core/associativeEngine';
import { biApi } from '../bi-core/apiClient';
import { useBiI18n } from '../bi-core/I18nContext';
import { EChartPanel } from '../components/EChartPanel';
import { getSkinPalette } from '../components/skinStyles';

interface SalesSubViewsProps {
  subView: SalesSubView;
  skin: BiSkin;
  canViewCost: boolean;
  filteredSales: SalesLineSliceRow[];
  filteredOpen: OpenOrderSliceRow[];
  allScopedSales: SalesLineSliceRow[];
  cyclicDimIndex: number;
  isModeB?: boolean;
  isActive?: boolean;
  snapshot?: FilterSnapshot;
  globalSearch?: string;
  cubeSummary?: HistoryCubeSummaryBundle | null;
  fastChangeType?: FastChangeVizType;
  onCycleDim: (total: number) => void;
  onQuickFilter: (dim: DimensionKey, value: string) => void;
  embedded?: boolean;
}

const PIE_COLORS = [
  '#4A6B2F', '#78B191', '#7A9A3E', '#5B7F4A', '#6D8C2B',
  '#4D3B68', '#6B8E23', '#2E7D32', '#1B5E20', '#145A32',
  '#D4AC0D', '#0B5345', '#D7A1A1', '#A3B899', '#8E9B74', '#7C98B6',
];

const MONTHS_ORDER = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const PERIOD_CYCLIC_DIMS: Array<{ key: DimensionKey; label: string }> = [
  { key: 'productType', label: 'Product Type' },
  { key: 'coverType', label: 'Cover Type' },
  { key: 'salesRep', label: 'Sales Rep' },
  { key: 'customerGroup', label: 'Customer Group' },
];

const EMPTY_OPTION: EChartsOption = {};

const INITIAL_COVER_ROWS = 120;
const COVER_ROWS_STEP = 200;
const INITIAL_REP_GROUPS = 25;
const REP_GROUPS_STEP = 40;
const INITIAL_PLACEMENT_REPS = 40;
const PLACEMENT_REPS_STEP = 60;
const INITIAL_PERIOD_ROWS = 80;
const PERIOD_ROWS_STEP = 150;

export const SalesSubViews = memo(function SalesSubViews({
  subView,
  skin,
  canViewCost,
  filteredSales,
  filteredOpen,
  allScopedSales,
  cyclicDimIndex,
  isModeB = false,
  isActive = true,
  snapshot,
  globalSearch = '',
  cubeSummary = null,
  fastChangeType,
  onCycleDim,
  onQuickFilter,
  embedded = false,
}: SalesSubViewsProps) {
  const palette = getSkinPalette(skin);
  const { tx } = useBiI18n();
  const [innerSalesTab, setInnerSalesTab] = useState<'pie' | 'best-table' | 'best-graph' | 'year-qtr'>('pie');
  const [periodTab, setPeriodTab] = useState<'dollars' | 'qty' | 'pct'>('dollars');
  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(new Set());
  const [expandedPlacementGroups, setExpandedPlacementGroups] = useState<Set<string>>(new Set());
  const [coverRowLimit, setCoverRowLimit] = useState(INITIAL_COVER_ROWS);
  const [repGroupLimit, setRepGroupLimit] = useState(INITIAL_REP_GROUPS);
  const [placementRepLimit, setPlacementRepLimit] = useState(INITIAL_PLACEMENT_REPS);
  const [periodRowLimit, setPeriodRowLimit] = useState(INITIAL_PERIOD_ROWS);
  const [modeBData, setModeBData] = useState<{
    key: string;
    rows: Record<string, unknown>[];
  } | null>(null);
  const [loadingModeB, setLoadingModeB] = useState(false);

  const selectedPeriodCurrentYear = useMemo(() => {
    const picked = snapshot?.include.year?.[0];
    if (picked && /^\d{4}$/.test(picked)) return picked;
    return '2026';
  }, [snapshot]);
  const selectedPeriodPrevYear = String(Number(selectedPeriodCurrentYear) - 1);

  // 贪心按需 Mode B 聚合：仅在当前展示的活跃子视图无法由 0ms 预聚合立方满足时，发 1 条轻量 GROUP BY SQL（带 AbortController 与服务端 30 分钟 LRU+并发去重）
  useEffect(() => {
    if (!isActive || !snapshot) {
      setModeBData(null);
      setLoadingModeB(false);
      return;
    }

    const searchText = globalSearch.trim() || undefined;
    const baseFilters = {
      ...snapshot,
      ...(searchText ? { searchText } : {}),
    };

    // 1) Sales Over Time：若无非时间筛选且已有 0ms 预聚合立方，0 次网络/HANA 查询；否则发 1 条 ['year','month'] 聚合查全历史
    if (subView === 'sales-over-time') {
      if (cubeSummary) {
        setModeBData(null);
        setLoadingModeB(false);
        return;
      }
      const controller = new AbortController();
      setLoadingModeB(true);
      biApi
        .queryAggregate(
          {
            dimensions: ['year', 'month'],
            metrics: ['shipDollars', 'shipQty'],
            filters: baseFilters,
            limit: 500,
          },
          controller.signal,
        )
        .then((res) => {
          if (!controller.signal.aborted) {
            setModeBData({ key: 'sot', rows: res.rows });
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!controller.signal.aborted) setLoadingModeB(false);
        });
      return () => controller.abort();
    }

    if (!isModeB) {
      setModeBData(null);
      setLoadingModeB(false);
      return;
    }

    // 2) Sales Analysis -> Year/Qtr：若已有 0ms 预聚合立方，0 次查询
    if (subView === 'sales-analysis' && innerSalesTab === 'year-qtr' && cubeSummary) {
      setModeBData(null);
      setLoadingModeB(false);
      return;
    }

    let queryKey = '';
    let req: Parameters<typeof biApi.queryAggregate>[0] | null = null;

    if (subView === 'sales-analysis' && innerSalesTab === 'pie') {
      queryKey = 'pie';
      req = {
        dimensions: ['customer'],
        metrics: ['shipDollars'],
        filters: baseFilters,
        limit: 100,
      };
    } else if (
      subView === 'sales-analysis' &&
      (innerSalesTab === 'best-table' || innerSalesTab === 'best-graph')
    ) {
      queryKey = 'best';
      req = {
        dimensions: ['style', 'productType', 'coverType'],
        metrics: canViewCost
          ? ['shipQty', 'shipDollars', 'totalCost', 'grossMarginAmt']
          : ['shipQty', 'shipDollars'],
        filters: baseFilters,
        limit: 50,
      };
    } else if (subView === 'sales-analysis' && innerSalesTab === 'year-qtr') {
      queryKey = 'year-qtr';
      req = {
        dimensions: ['year', 'quarter'],
        metrics: ['shipDollars'],
        filters: baseFilters,
        limit: 100,
      };
    } else if (subView === 'customer-style-cover') {
      queryKey = 'csc';
      req = {
        dimensions: ['customer', 'style', 'covers'],
        metrics: ['shipQty', 'shipDollars', 'openQty', 'openDollars'],
        filters: baseFilters,
        shipAndOpen: true,
        limit: 300,
      };
    } else if (subView === 'rep-product-mix') {
      queryKey = 'rep-mix';
      req = {
        dimensions: ['salesRep', 'productType'],
        metrics: canViewCost
          ? ['shipQty', 'shipDollars', 'grossMarginAmt']
          : ['shipQty', 'shipDollars'],
        filters: baseFilters,
        limit: 300,
      };
    } else if (subView === 'cover-type-share') {
      queryKey = 'cover';
      req = {
        dimensions: ['coverType'],
        metrics: ['shipDollars', 'shipQty'],
        filters: baseFilters,
        limit: 50,
      };
    } else if (subView === 'top-10-groups') {
      queryKey = 'top10';
      req = {
        dimensions: ['salesRep', 'styleGroup', 'covers'],
        metrics: ['shipQty', 'openQty'],
        filters: baseFilters,
        shipAndOpen: true,
        limit: 60,
      };
    } else if (subView === 'placements') {
      queryKey = 'placements';
      req = {
        dimensions: ['salesRep', 'styleGroup', 'collection'],
        metrics: ['shipQty'],
        filters: baseFilters,
        limit: 300,
      };
    } else if (subView === 'period-comparison') {
      const dimDef = PERIOD_CYCLIC_DIMS[cyclicDimIndex % PERIOD_CYCLIC_DIMS.length];
      queryKey = `period:${dimDef.key}`;
      const periodInclude = { ...baseFilters.include, year: [selectedPeriodCurrentYear, selectedPeriodPrevYear] };
      delete periodInclude.month;
      delete periodInclude.quarter;
      req = {
        dimensions: ['year', 'month', dimDef.key],
        metrics: ['shipDollars', 'shipQty'],
        filters: {
          ...baseFilters,
          include: periodInclude,
        },
        limit: 1000,
      };
    }

    if (!req) {
      setModeBData(null);
      setLoadingModeB(false);
      return;
    }

    const controller = new AbortController();
    setLoadingModeB(true);
    biApi
      .queryAggregate(req, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setModeBData({ key: queryKey, rows: res.rows });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoadingModeB(false);
      });

    return () => controller.abort();
  }, [
    isActive,
    isModeB,
    subView,
    innerSalesTab,
    cyclicDimIndex,
    snapshot,
    globalSearch,
    cubeSummary,
    canViewCost,
    selectedPeriodCurrentYear,
    selectedPeriodPrevYear,
  ]);

  useEffect(() => {
    setCoverRowLimit(INITIAL_COVER_ROWS);
    setRepGroupLimit(INITIAL_REP_GROUPS);
    setPlacementRepLimit(INITIAL_PLACEMENT_REPS);
    setPeriodRowLimit(INITIAL_PERIOD_ROWS);
  }, [subView, filteredSales, allScopedSales, cyclicDimIndex]);

  useEffect(() => {
    if (!fastChangeType || subView !== 'sales-analysis') return;
    if (fastChangeType === 'pie') setInnerSalesTab('pie');
    else if (fastChangeType === 'bar') setInnerSalesTab('best-graph');
    else if (fastChangeType === 'table') setInnerSalesTab('best-table');
    else if (fastChangeType === 'pivot') setInnerSalesTab('year-qtr');
  }, [fastChangeType, subView]);

  const toggleCollapse = (key: string) => {
    setCollapsedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const togglePlacementGroup = (group: string) => {
    setExpandedPlacementGroups((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  };

  const handlePieClick = useCallback(
    (p: { name?: string }) => {
      if (p.name && p.name !== 'Others') {
        onQuickFilter('customer', p.name);
      }
    },
    [onQuickFilter],
  );

  const handleBestSellerClick = useCallback(
    (p: { name?: string }) => {
      if (p.name) onQuickFilter('style', p.name);
    },
    [onQuickFilter],
  );

  const handleSalesOverTimeClick = useCallback(
    (p: { name?: string }) => {
      if (p.name && MONTHS_ORDER.includes(p.name)) {
        onQuickFilter('month', p.name);
      }
    },
    [onQuickFilter],
  );

  // 1) Sales Analysis (Lazy: only compute active inner tab)
  const customerTop15 = useMemo(() => {
    if (subView !== 'sales-analysis' || innerSalesTab !== 'pie') {
      return { items: [] as Array<{ name: string; value: number }>, total: 0 };
    }
    const map = new Map<string, number>();
    let total = 0;
    if (isModeB && modeBData?.key === 'pie') {
      for (const r of modeBData.rows) {
        const cust = String(r.customer ?? 'Unknown');
        const amt = Number(r.shipDollars ?? 0);
        map.set(cust, (map.get(cust) ?? 0) + amt);
        total += amt;
      }
    } else {
      for (const r of filteredSales) {
        map.set(r.customer, (map.get(r.customer) ?? 0) + r.netSaleAmt);
        total += r.netSaleAmt;
      }
    }
    const sorted = Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
    const top = sorted.slice(0, 15).map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }));
    const othersSum = sorted.slice(15).reduce((acc, [, v]) => acc + v, 0);
    if (othersSum > 0) {
      top.push({ name: 'Others', value: Math.round(othersSum * 100) / 100 });
    }
    return { items: top, total: Math.round(total * 100) / 100 };
  }, [subView, innerSalesTab, filteredSales, isModeB, modeBData]);

  const bestSellers = useMemo(() => {
    if (
      subView !== 'sales-analysis' ||
      (innerSalesTab !== 'best-table' && innerSalesTab !== 'best-graph')
    ) {
      return [] as Array<{
        style: string;
        productType: string;
        coverType: string;
        qty: number;
        sales: number;
        cost: number;
        margin: number;
      }>;
    }
    if (isModeB && modeBData?.key === 'best') {
      return modeBData.rows
        .map((r) => ({
          style: String(r.style ?? ''),
          productType: String(r.productType ?? ''),
          coverType: String(r.coverType ?? ''),
          qty: Number(r.shipQty ?? 0),
          sales: Number(r.shipDollars ?? 0),
          cost: Number(r.totalCost ?? 0),
          margin: Number(r.grossMarginAmt ?? 0),
        }))
        .sort((a, b) => b.sales - a.sales)
        .slice(0, 15);
    }
    const map = new Map<string, { style: string; productType: string; coverType: string; qty: number; sales: number; cost: number; margin: number }>();
    for (const r of filteredSales) {
      const key = `${r.style}||${r.coverType}`;
      let entry = map.get(key);
      if (!entry) {
        entry = { style: r.style, productType: r.productType, coverType: r.coverType, qty: 0, sales: 0, cost: 0, margin: 0 };
        map.set(key, entry);
      }
      entry.qty += r.qtyShipped;
      entry.sales += r.netSaleAmt;
      entry.cost += r.totalCost ?? 0;
      entry.margin += r.grossMarginAmt ?? 0;
    }
    return Array.from(map.values()).sort((a, b) => b.sales - a.sales).slice(0, 15);
  }, [subView, innerSalesTab, filteredSales, isModeB, modeBData]);

  const salesByYearQtr = useMemo(() => {
    if (subView !== 'sales-analysis' || innerSalesTab !== 'year-qtr') {
      return [] as Array<{ year: string; Q1: number; Q2: number; Q3: number; Q4: number; total: number }>;
    }
    if (cubeSummary && cubeSummary.byYearQuarter.length > 0) {
      return cubeSummary.byYearQuarter;
    }
    if (isModeB && modeBData?.key === 'year-qtr') {
      const map = new Map<string, { year: string; Q1: number; Q2: number; Q3: number; Q4: number; total: number }>();
      for (const r of modeBData.rows) {
        const yr = String(r.year ?? '');
        const q = String(r.quarter ?? '') as 'Q1' | 'Q2' | 'Q3' | 'Q4';
        const amt = Number(r.shipDollars ?? 0);
        if (!yr) continue;
        let row = map.get(yr);
        if (!row) {
          row = { year: yr, Q1: 0, Q2: 0, Q3: 0, Q4: 0, total: 0 };
          map.set(yr, row);
        }
        if (q === 'Q1' || q === 'Q2' || q === 'Q3' || q === 'Q4') {
          row[q] += amt;
        }
        row.total += amt;
      }
      return Array.from(map.values()).sort((a, b) => b.year.localeCompare(a.year));
    }
    const map = new Map<string, { year: string; Q1: number; Q2: number; Q3: number; Q4: number; total: number }>();
    for (const r of filteredSales) {
      let row = map.get(r.year);
      if (!row) {
        row = { year: r.year, Q1: 0, Q2: 0, Q3: 0, Q4: 0, total: 0 };
        map.set(r.year, row);
      }
      row[r.quarter] += r.netSaleAmt;
      row.total += r.netSaleAmt;
    }
    return Array.from(map.values()).sort((a, b) => b.year.localeCompare(a.year));
  }, [subView, innerSalesTab, filteredSales, cubeSummary, isModeB, modeBData]);

  const pieOption = useMemo<EChartsOption>(() => {
    if (subView !== 'sales-analysis' || innerSalesTab !== 'pie') return EMPTY_OPTION;
    return {
      animationDuration: 180,
      animationDurationUpdate: 120,
      color: PIE_COLORS,
      tooltip: {
        trigger: 'item',
        formatter: (p: unknown) => {
          const param = p as { name: string; value: number; percent: number };
          return `<div style="font-size:12px"><strong>${param.name}</strong><br/>Net Sales: ${formatCurrency(param.value)} (${param.percent}%)</div>`;
        },
      },
      series: [
        {
          name: 'Net Sales by Customer',
          type: 'pie',
          radius: ['0%', '78%'],
          center: ['50%', '52%'],
          label: { show: false },
          itemStyle: { borderColor: '#ffffff', borderWidth: 1 },
          data: customerTop15.items,
        },
      ],
    };
  }, [subView, innerSalesTab, customerTop15]);

  const bestSellersChartOption = useMemo<EChartsOption>(() => {
    if (subView !== 'sales-analysis' || innerSalesTab !== 'best-graph') return EMPTY_OPTION;
    return {
      animationDuration: 180,
      animationDurationUpdate: 120,
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 90, right: 24, top: 20, bottom: 30 },
      xAxis: {
        type: 'value',
        axisLabel: { fontSize: 11, formatter: (v: number) => `$${(v / 1000).toFixed(0)}k` },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: bestSellers.slice(0, 10).map((b) => b.style),
        axisLabel: { fontSize: 11 },
      },
      series: [
        {
          name: 'Net Sales',
          type: 'bar',
          data: bestSellers.slice(0, 10).map((b) => Math.round(b.sales)),
          itemStyle: { color: skin === 'classic-red' ? '#DC0000' : '#1D4ED8' },
        },
      ],
    };
  }, [subView, innerSalesTab, bestSellers, skin]);

  // 2) Customer / Style / Cover 3-level Ship + Open Pivot
  const customerStyleCoverTree = useMemo(() => {
    if (subView !== 'customer-style-cover') return [];
    interface CoverNode {
      covers: string;
      shipQty: number;
      shipDollars: number;
      openQty: number;
      openDollars: number;
    }
    interface StyleNode {
      style: string;
      covers: Map<string, CoverNode>;
      shipQty: number;
      shipDollars: number;
      openQty: number;
      openDollars: number;
    }
    interface CustomerNode {
      customer: string;
      styles: Map<string, StyleNode>;
      shipQty: number;
      shipDollars: number;
      openQty: number;
      openDollars: number;
    }

    const custMap = new Map<string, CustomerNode>();
    const ensurePath = (customer: string, style: string, covers: string) => {
      let cNode = custMap.get(customer);
      if (!cNode) {
        cNode = { customer, styles: new Map(), shipQty: 0, shipDollars: 0, openQty: 0, openDollars: 0 };
        custMap.set(customer, cNode);
      }
      let sNode = cNode.styles.get(style);
      if (!sNode) {
        sNode = { style, covers: new Map(), shipQty: 0, shipDollars: 0, openQty: 0, openDollars: 0 };
        cNode.styles.set(style, sNode);
      }
      let cvNode = sNode.covers.get(covers);
      if (!cvNode) {
        cvNode = { covers, shipQty: 0, shipDollars: 0, openQty: 0, openDollars: 0 };
        sNode.covers.set(covers, cvNode);
      }
      return { cNode, sNode, cvNode };
    };

    if (isModeB && modeBData?.key === 'csc') {
      for (const r of modeBData.rows) {
        const { cNode, sNode, cvNode } = ensurePath(
          String(r.customer ?? 'Unknown'),
          String(r.style ?? ''),
          String(r.covers ?? ''),
        );
        const sq = Number(r.shipQty ?? 0);
        const sd = Number(r.shipDollars ?? 0);
        const oq = Number(r.openQty ?? 0);
        const od = Number(r.openDollars ?? 0);
        cNode.shipQty += sq;
        cNode.shipDollars += sd;
        cNode.openQty += oq;
        cNode.openDollars += od;
        sNode.shipQty += sq;
        sNode.shipDollars += sd;
        sNode.openQty += oq;
        sNode.openDollars += od;
        cvNode.shipQty += sq;
        cvNode.shipDollars += sd;
        cvNode.openQty += oq;
        cvNode.openDollars += od;
      }
    } else {
      for (const r of filteredSales) {
        const { cNode, sNode, cvNode } = ensurePath(r.customer, r.style, r.covers);
        cNode.shipQty += r.qtyShipped;
        cNode.shipDollars += r.netSaleAmt;
        sNode.shipQty += r.qtyShipped;
        sNode.shipDollars += r.netSaleAmt;
        cvNode.shipQty += r.qtyShipped;
        cvNode.shipDollars += r.netSaleAmt;
      }
      for (const o of filteredOpen) {
        const { cNode, sNode, cvNode } = ensurePath(o.customer, o.style, o.covers);
        cNode.openQty += o.openQty;
        cNode.openDollars += o.openDollars;
        sNode.openQty += o.openQty;
        sNode.openDollars += o.openDollars;
        cvNode.openQty += o.openQty;
        cvNode.openDollars += o.openDollars;
      }
    }

    return Array.from(custMap.values())
      .sort((a, b) => b.shipDollars - a.shipDollars)
      .slice(0, 12)
      .map((cust) => ({
        customer: cust.customer,
        shipQty: cust.shipQty,
        shipDollars: cust.shipDollars,
        openQty: cust.openQty,
        openDollars: cust.openDollars,
        styleList: Array.from(cust.styles.values())
          .sort((a, b) => b.shipDollars - a.shipDollars)
          .map((st) => ({
            style: st.style,
            shipQty: st.shipQty,
            shipDollars: st.shipDollars,
            openQty: st.openQty,
            openDollars: st.openDollars,
            coverList: Array.from(st.covers.values()).sort(
              (a, b) => b.shipDollars - a.shipDollars,
            ),
          })),
      }));
  }, [subView, filteredSales, filteredOpen, isModeB, modeBData]);

  // 3) Sales Over Time (Multi-Year Monthly Line Chart: 0ms all-years cube first, Mode B SQL when non-time filters active)
  const salesOverTimeOption = useMemo<EChartsOption>(() => {
    if (subView !== 'sales-over-time') return EMPTY_OPTION;
    const yearMonthMap = new Map<string, Map<string, number>>();
    const sourceRows =
      cubeSummary && cubeSummary.byYearMonthRows.length > 0
        ? cubeSummary.byYearMonthRows
        : modeBData?.key === 'sot' && modeBData.rows.length > 0
          ? modeBData.rows
          : null;

    if (sourceRows) {
      for (const r of sourceRows) {
        const yr = String(r.year ?? '');
        const mo = String(r.month ?? '');
        const val = Number(r.shipDollars ?? 0);
        if (!yr || !mo) continue;
        if (!yearMonthMap.has(yr)) yearMonthMap.set(yr, new Map());
        const mMap = yearMonthMap.get(yr)!;
        mMap.set(mo, (mMap.get(mo) ?? 0) + val);
      }
    } else {
      for (const r of filteredSales) {
        if (!yearMonthMap.has(r.year)) yearMonthMap.set(r.year, new Map());
        const mMap = yearMonthMap.get(r.year)!;
        mMap.set(r.month, (mMap.get(r.month) ?? 0) + r.netSaleAmt);
      }
    }

    const years = Array.from(yearMonthMap.keys()).sort((a, b) => b.localeCompare(a));
    const lineColors = ['#2563EB', '#D97706', '#16A34A', '#DC2626', '#7C3AED', '#0891B2', '#475569', '#EA580C', '#0F766E', '#BE123C'];

    return {
      animationDuration: 180,
      animationDurationUpdate: 120,
      color: lineColors,
      tooltip: {
        trigger: 'axis',
        valueFormatter: (val) => formatCurrency(Number(val ?? 0)),
      },
      legend: {
        right: 12,
        top: 12,
        orient: 'vertical',
        textStyle: { fontSize: 11 },
      },
      grid: { left: 78, right: 86, top: 28, bottom: 32 },
      xAxis: {
        type: 'category',
        data: MONTHS_ORDER,
        axisLabel: { fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        axisLabel: {
          fontSize: 11,
          formatter: (v: number) => `$${(v / 1000).toFixed(0)}k`,
        },
      },
      series: years.map((yr) => ({
        name: yr,
        type: 'line',
        smooth: false,
        symbolSize: 5,
        data: MONTHS_ORDER.map((m) => {
          const val = yearMonthMap.get(yr)?.get(m);
          return val !== undefined ? Math.round(val * 100) / 100 : null;
        }),
      })),
    };
  }, [subView, filteredSales, cubeSummary, modeBData]);

  // 4) Rep Product Mix (with Overall AUP & Gross Margin % when canViewCost=true)
  const repProductMix = useMemo(() => {
    if (subView !== 'rep-product-mix') {
      return {
        groups: [] as Array<{
          rep: string;
          types: Array<{ productType: string; qty: number; sales: number; margin: number }>;
          totalQty: number;
          totalSales: number;
          totalMargin: number;
        }>,
        overallAup: 0,
      };
    }
    let overallSales = 0;
    let overallQty = 0;

    interface PtRow {
      productType: string;
      qty: number;
      sales: number;
      margin: number;
    }
    interface RepGroup {
      rep: string;
      types: PtRow[];
      totalQty: number;
      totalSales: number;
      totalMargin: number;
    }

    const repMap = new Map<string, Map<string, PtRow>>();
    if (isModeB && modeBData?.key === 'rep-mix') {
      for (const r of modeBData.rows) {
        const rep = String(r.salesRep ?? 'Unassigned');
        const pt = String(r.productType ?? 'Unassigned');
        const qty = Number(r.shipQty ?? 0);
        const sales = Number(r.shipDollars ?? 0);
        const margin = Number(r.grossMarginAmt ?? 0);
        overallSales += sales;
        overallQty += qty;
        let ptMap = repMap.get(rep);
        if (!ptMap) {
          ptMap = new Map();
          repMap.set(rep, ptMap);
        }
        let item = ptMap.get(pt);
        if (!item) {
          item = { productType: pt, qty: 0, sales: 0, margin: 0 };
          ptMap.set(pt, item);
        }
        item.qty += qty;
        item.sales += sales;
        item.margin += margin;
      }
    } else {
      for (const r of filteredSales) {
        overallSales += r.netSaleAmt;
        overallQty += r.qtyShipped;
        let ptMap = repMap.get(r.salesRep);
        if (!ptMap) {
          ptMap = new Map();
          repMap.set(r.salesRep, ptMap);
        }
        let item = ptMap.get(r.productType);
        if (!item) {
          item = { productType: r.productType, qty: 0, sales: 0, margin: 0 };
          ptMap.set(r.productType, item);
        }
        item.qty += r.qtyShipped;
        item.sales += r.netSaleAmt;
        item.margin += r.grossMarginAmt ?? 0;
      }
    }

    const overallAup = overallQty !== 0 ? overallSales / overallQty : 0;
    const groups: RepGroup[] = Array.from(repMap.entries())
      .map(([rep, ptMap]) => {
        const types = Array.from(ptMap.values()).sort((a, b) => b.sales - a.sales);
        const totalQty = types.reduce((s, t) => s + t.qty, 0);
        const totalSales = types.reduce((s, t) => s + t.sales, 0);
        const totalMargin = types.reduce((s, t) => s + t.margin, 0);
        return { rep, types, totalQty, totalSales, totalMargin };
      })
      .sort((a, b) => a.rep.localeCompare(b.rep));

    return { groups, overallAup };
  }, [subView, filteredSales, isModeB, modeBData]);

  // 5) Sales % by Cover Type
  const coverTypeShare = useMemo(() => {
    if (subView !== 'cover-type-share') {
      return {
        total: 0,
        rows: [] as Array<{ coverType: string; sales: number; qty: number; pct: number }>,
      };
    }
    const map = new Map<string, { coverType: string; sales: number; qty: number }>();
    let total = 0;
    if (isModeB && modeBData?.key === 'cover') {
      for (const r of modeBData.rows) {
        const ct = String(r.coverType ?? 'Unknown');
        const sales = Number(r.shipDollars ?? 0);
        const qty = Number(r.shipQty ?? 0);
        total += sales;
        const cur = map.get(ct) ?? { coverType: ct, sales: 0, qty: 0 };
        cur.sales += sales;
        cur.qty += qty;
        map.set(ct, cur);
      }
    } else {
      for (const r of filteredSales) {
        total += r.netSaleAmt;
        const cur = map.get(r.coverType) ?? { coverType: r.coverType, sales: 0, qty: 0 };
        cur.sales += r.netSaleAmt;
        cur.qty += r.qtyShipped;
        map.set(r.coverType, cur);
      }
    }
    return {
      total,
      rows: Array.from(map.values())
        .map((r) => ({ ...r, pct: total !== 0 ? r.sales / total : 0 }))
        .sort((a, b) => b.sales - a.sales),
    };
  }, [subView, filteredSales, isModeB, modeBData]);

  // 6) Top 10 Groups (Rep Name / Group / Covers / Ship + Open Qty)
  const top10Groups = useMemo(() => {
    if (subView !== 'top-10-groups') {
      return {
        rows: [] as Array<{ rep: string; group: string; covers: string; qty: number }>,
        totalQty: 0,
      };
    }
    const map = new Map<string, { rep: string; group: string; covers: string; qty: number }>();
    if (isModeB && modeBData?.key === 'top10') {
      for (const r of modeBData.rows) {
        const rep = String(r.salesRep ?? '');
        const group = String(r.styleGroup ?? '');
        const covers = String(r.covers ?? '');
        const qty = Number(r.shipQty ?? 0) + Number(r.openQty ?? 0);
        const k = `${rep}||${group}||${covers}`;
        const cur = map.get(k) ?? { rep, group, covers, qty: 0 };
        cur.qty += qty;
        map.set(k, cur);
      }
    } else {
      for (const r of filteredSales) {
        const k = `${r.salesRep}||${r.styleGroup}||${r.covers}`;
        const cur = map.get(k) ?? { rep: r.salesRep, group: r.styleGroup, covers: r.covers, qty: 0 };
        cur.qty += r.qtyShipped;
        map.set(k, cur);
      }
      for (const o of filteredOpen) {
        const k = `${o.salesRep}||${o.styleGroup}||${o.covers}`;
        const cur = map.get(k) ?? { rep: o.salesRep, group: o.styleGroup, covers: o.covers, qty: 0 };
        cur.qty += o.openQty;
        map.set(k, cur);
      }
    }
    const rows = Array.from(map.values()).sort((a, b) => b.qty - a.qty);
    const totalQty = rows.reduce((acc, r) => acc + r.qty, 0);
    return { rows: rows.slice(0, 30), totalQty };
  }, [subView, filteredSales, filteredOpen, isModeB, modeBData]);

  // 7) Placements (2D Cross-tab Rep Name x Group with expandable GroupCollection — single-pass O(N))
  const placementsMatrix = useMemo(() => {
    if (subView !== 'placements') {
      return {
        groups: [] as string[],
        reps: [] as string[],
        groupCollections: new Map<string, string[]>(),
        cellStats: new Map<string, { qty: number; customers: Set<string> }>(),
      };
    }
    const groupSet = new Set<string>();
    const repSet = new Set<string>();
    const groupCollectionSets = new Map<string, Set<string>>();
    const cellStats = new Map<string, { qty: number; customers: Set<string> }>();

    if (isModeB && modeBData?.key === 'placements') {
      for (const r of modeBData.rows) {
        const rep = String(r.salesRep ?? '');
        const group = String(r.styleGroup ?? '');
        const col = String(r.collection ?? group);
        const qty = Number(r.shipQty ?? 0);
        if (!rep || !group) continue;
        groupSet.add(group);
        repSet.add(rep);

        let colSet = groupCollectionSets.get(group);
        if (!colSet) {
          colSet = new Set();
          groupCollectionSets.set(group, colSet);
        }
        colSet.add(col);

        const kGroup = `${rep}||${group}`;
        let curG = cellStats.get(kGroup);
        if (!curG) {
          curG = { qty: 0, customers: new Set<string>() };
          cellStats.set(kGroup, curG);
        }
        curG.qty += qty;

        const kCol = `${rep}||${group}||${col}`;
        let curC = cellStats.get(kCol);
        if (!curC) {
          curC = { qty: 0, customers: new Set<string>() };
          cellStats.set(kCol, curC);
        }
        curC.qty += qty;
      }
    } else {
      for (const r of filteredSales) {
        groupSet.add(r.styleGroup);
        repSet.add(r.salesRep);

        let colSet = groupCollectionSets.get(r.styleGroup);
        if (!colSet) {
          colSet = new Set();
          groupCollectionSets.set(r.styleGroup, colSet);
        }
        colSet.add(r.collection);

        const kGroup = `${r.salesRep}||${r.styleGroup}`;
        let curG = cellStats.get(kGroup);
        if (!curG) {
          curG = { qty: 0, customers: new Set<string>() };
          cellStats.set(kGroup, curG);
        }
        curG.qty += r.qtyShipped;
        curG.customers.add(r.customerKey);

        const kCol = `${r.salesRep}||${r.styleGroup}||${r.collection}`;
        let curC = cellStats.get(kCol);
        if (!curC) {
          curC = { qty: 0, customers: new Set<string>() };
          cellStats.set(kCol, curC);
        }
        curC.qty += r.qtyShipped;
        curC.customers.add(r.customerKey);
      }
    }

    const groups = Array.from(groupSet).sort().slice(0, 6);
    const reps = Array.from(repSet).sort();
    const groupCollections = new Map<string, string[]>();
    for (const g of groups) {
      groupCollections.set(g, Array.from(groupCollectionSets.get(g) ?? []).sort());
    }

    return { groups, reps, groupCollections, cellStats };
  }, [subView, filteredSales, isModeB, modeBData]);

  // 8) Period Comparison (YTD vs Previous YTD with cyclic dimension switcher — supports historical years in Mode B)
  const periodComparison = useMemo(() => {
    const dimDef = PERIOD_CYCLIC_DIMS[cyclicDimIndex % PERIOD_CYCLIC_DIMS.length];
    const currentYear = selectedPeriodCurrentYear;
    const prevYear = selectedPeriodPrevYear;
    const focusMonth = 'Jul';

    interface CompRow {
      label: string;
      currMthSales: number;
      prevMthSales: number;
      currYtdSales: number;
      prevYtdSales: number;
      currMthQty: number;
      prevMthQty: number;
      currYtdQty: number;
      prevYtdQty: number;
    }

    const zeroTotals = {
      currMthSales: 0,
      prevMthSales: 0,
      currYtdSales: 0,
      prevYtdSales: 0,
      currMthQty: 0,
      prevMthQty: 0,
      currYtdQty: 0,
      prevYtdQty: 0,
    };

    if (subView !== 'period-comparison') {
      return { dimDef, rows: [] as CompRow[], totals: zeroTotals, currentYear, prevYear, focusMonth };
    }

    const map = new Map<string, CompRow>();
    if (isModeB && modeBData?.key === `period:${dimDef.key}`) {
      for (const r of modeBData.rows) {
        const yr = String(r.year ?? '');
        const mo = String(r.month ?? '');
        const moIdx = MONTHS_ORDER.indexOf(mo);
        if ((yr !== currentYear && yr !== prevYear) || moIdx < 0 || moIdx > 6) continue;
        const label = String(r[dimDef.key] ?? 'Unknown');
        const sales = Number(r.shipDollars ?? 0);
        const qty = Number(r.shipQty ?? 0);
        let entry = map.get(label);
        if (!entry) {
          entry = { label, ...zeroTotals };
          map.set(label, entry);
        }
        if (yr === currentYear) {
          entry.currYtdSales += sales;
          entry.currYtdQty += qty;
          if (mo === focusMonth) {
            entry.currMthSales += sales;
            entry.currMthQty += qty;
          }
        } else {
          entry.prevYtdSales += sales;
          entry.prevYtdQty += qty;
          if (mo === focusMonth) {
            entry.prevMthSales += sales;
            entry.prevMthQty += qty;
          }
        }
      }
    } else {
      for (const r of allScopedSales) {
        if (r.year !== currentYear && r.year !== prevYear) continue;
        const label = String((r as unknown as Record<string, unknown>)[dimDef.key] ?? 'Unknown');
        let entry = map.get(label);
        if (!entry) {
          entry = { label, ...zeroTotals };
          map.set(label, entry);
        }

        if (r.year === currentYear && r.monthNum <= 7) {
          entry.currYtdSales += r.netSaleAmt;
          entry.currYtdQty += r.qtyShipped;
          if (r.month === focusMonth) {
            entry.currMthSales += r.netSaleAmt;
            entry.currMthQty += r.qtyShipped;
          }
        } else if (r.year === prevYear && r.monthNum <= 7) {
          entry.prevYtdSales += r.netSaleAmt;
          entry.prevYtdQty += r.qtyShipped;
          if (r.month === focusMonth) {
            entry.prevMthSales += r.netSaleAmt;
            entry.prevMthQty += r.qtyShipped;
          }
        }
      }
    }

    const rows = Array.from(map.values()).sort((a, b) => b.currYtdSales - a.currYtdSales);
    const totals = rows.reduce(
      (acc, r) => ({
        currMthSales: acc.currMthSales + r.currMthSales,
        prevMthSales: acc.prevMthSales + r.prevMthSales,
        currYtdSales: acc.currYtdSales + r.currYtdSales,
        prevYtdSales: acc.prevYtdSales + r.prevYtdSales,
        currMthQty: acc.currMthQty + r.currMthQty,
        prevMthQty: acc.prevMthQty + r.prevMthQty,
        currYtdQty: acc.currYtdQty + r.currYtdQty,
        prevYtdQty: acc.prevYtdQty + r.prevYtdQty,
      }),
      { ...zeroTotals },
    );

    return { dimDef, rows, totals, currentYear, prevYear, focusMonth };
  }, [
    subView,
    allScopedSales,
    cyclicDimIndex,
    isModeB,
    modeBData,
    selectedPeriodCurrentYear,
    selectedPeriodPrevYear,
  ]);

  if (subView === 'sales-analysis') {
    return (
      <div className={embedded ? 'h-full flex flex-col' : palette.panelBorder}>
        {!embedded && (
          <div className={`px-2.5 py-1 text-xs flex items-center justify-between ${palette.panelHeader}`}>
            <span>Sales Analysis</span>
            <span className="text-[11px] opacity-90 tabular-nums">
              {formatNumber(filteredSales.length)} lines
            </span>
          </div>
        )}

        {/* 4 Inner QlikView Container Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-slate-300 bg-slate-100 text-xs">
          {(
            [
              { id: 'pie', label: 'Net Sales by Customer' },
              { id: 'best-table', label: 'Best Sellers' },
              { id: 'best-graph', label: 'Best Sellers - Graph' },
              { id: 'year-qtr', label: 'Sales by Year/Qtr' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setInnerSalesTab(t.id)}
              className={`px-2.5 py-1.5 text-center border-r border-slate-200 last:border-r-0 transition-colors truncate ${
                innerSalesTab === t.id
                  ? 'bg-white text-slate-900 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {innerSalesTab === 'pie' && (
          <div className="p-3">
            <div className="text-center text-sm font-bold text-slate-900 tabular-nums mb-2">
              Customer Sales: {formatCurrency(customerTop15.total)}
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-center">
              <div className="xl:col-span-6">
                <EChartPanel
                  option={pieOption}
                  height={330}
                  onItemClick={handlePieClick}
                />
              </div>
              <div className="xl:col-span-6 overflow-x-auto">
                <table className="w-full text-[11px] tabular-nums border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-1 text-left font-medium">
                        {tx('Customer (点击反选筛选)', 'Customer (Click to filter)')}
                      </th>
                      <th className="py-1 text-right font-medium">Net Sales</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {customerTop15.items.map((item, idx) => (
                      <tr key={item.name} className="hover:bg-slate-50">
                        <td className="py-1 pr-2">
                          <button
                            type="button"
                            disabled={item.name === 'Others'}
                            onClick={() => onQuickFilter('customer', item.name)}
                            className="inline-flex items-center gap-1.5 text-left hover:text-blue-700 disabled:hover:text-slate-700 truncate max-w-[260px]"
                          >
                            <span
                              className="inline-block h-2.5 w-2.5 shrink-0"
                              style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.name}</span>
                          </button>
                        </td>
                        <td className="py-1 text-right font-mono text-slate-800 whitespace-nowrap">
                          {formatCurrency(item.value)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {innerSalesTab === 'best-table' && (
          <div className="overflow-x-auto max-h-[390px] overflow-y-auto">
            <table className="w-full text-xs border-collapse tabular-nums">
              <thead className="sticky top-0">
                <tr className={palette.tableHeaderBg}>
                  <th className="px-2.5 py-1.5 text-left">Style</th>
                  <th className="px-2.5 py-1.5 text-left">Product Type</th>
                  <th className="px-2.5 py-1.5 text-left">Cover Type</th>
                  <th className="px-2.5 py-1.5 text-right">Ship Qty</th>
                  <th className="px-2.5 py-1.5 text-right">Net Sales</th>
                  <th className="px-2.5 py-1.5 text-right">AUP</th>
                  {canViewCost && <th className="px-2.5 py-1.5 text-right">Gross Margin %</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bestSellers.map((row) => (
                  <tr key={`${row.style}-${row.coverType}`} className="hover:bg-slate-50">
                    <td className="px-2.5 py-1.5 font-mono font-medium">
                      <button
                        type="button"
                        onClick={() => onQuickFilter('style', row.style)}
                        className="hover:text-blue-700 hover:underline"
                      >
                        {row.style}
                      </button>
                    </td>
                    <td className="px-2.5 py-1.5">{row.productType}</td>
                    <td className="px-2.5 py-1.5">{row.coverType}</td>
                    <td className="px-2.5 py-1.5 text-right font-mono">{formatNumber(row.qty)}</td>
                    <td className="px-2.5 py-1.5 text-right font-mono">{formatCurrency(row.sales)}</td>
                    <td className="px-2.5 py-1.5 text-right font-mono">
                      {formatCurrency(row.qty ? row.sales / row.qty : 0)}
                    </td>
                    {canViewCost && (
                      <td className="px-2.5 py-1.5 text-right font-mono text-emerald-700">
                        {formatPercent(row.sales ? row.margin / row.sales : 0)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {innerSalesTab === 'best-graph' && (
          <div className="p-3">
            <EChartPanel
              option={bestSellersChartOption}
              height={340}
              onItemClick={handleBestSellerClick}
            />
          </div>
        )}

        {innerSalesTab === 'year-qtr' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse tabular-nums">
              <thead>
                <tr className={palette.tableHeaderBg}>
                  <th className="px-3 py-2 text-left">Year</th>
                  <th className="px-3 py-2 text-right">Q1</th>
                  <th className="px-3 py-2 text-right">Q2</th>
                  <th className="px-3 py-2 text-right">Q3</th>
                  <th className="px-3 py-2 text-right">Q4</th>
                  <th className="px-3 py-2 text-right">Total Net Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {salesByYearQtr.map((r) => (
                  <tr key={r.year} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono font-semibold">{r.year}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatCurrency(r.Q1)}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatCurrency(r.Q2)}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatCurrency(r.Q3)}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatCurrency(r.Q4)}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold">{formatCurrency(r.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (subView === 'customer-style-cover') {
    let totalCoverRows = 0;
    for (const cust of customerStyleCoverTree) {
      for (const st of cust.styleList) {
        totalCoverRows += st.coverList.length;
      }
    }
    let remainingBudget = coverRowLimit;
    let shownCoverRows = 0;
    const slicedTree = customerStyleCoverTree
      .map((cust) => {
        if (remainingBudget <= 0) return null;
        const custCollapsed = collapsedKeys.has(`c:${cust.customer}`);
        if (custCollapsed) {
          return { ...cust, styleList: [] as typeof cust.styleList };
        }
        const nextStyles: typeof cust.styleList = [];
        for (const st of cust.styleList) {
          if (remainingBudget <= 0) break;
          const styleKey = `s:${cust.customer}:${st.style}`;
          if (collapsedKeys.has(styleKey)) {
            nextStyles.push({ ...st, coverList: [] });
            continue;
          }
          if (st.coverList.length <= remainingBudget) {
            nextStyles.push(st);
            remainingBudget -= st.coverList.length;
            shownCoverRows += st.coverList.length;
          } else {
            nextStyles.push({ ...st, coverList: st.coverList.slice(0, remainingBudget) });
            shownCoverRows += remainingBudget;
            remainingBudget = 0;
          }
        }
        return { ...cust, styleList: nextStyles };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);
    const hiddenCoverRows = Math.max(0, totalCoverRows - shownCoverRows);

    return (
      <div className={embedded ? 'h-full flex flex-col' : palette.panelBorder}>
        {!embedded && (
          <div className={`px-2.5 py-1 text-xs flex items-center justify-between ${palette.panelHeader}`}>
            <span>
              {tx(
                'Customer / Style / Cover（三层小计 · Ship + Open 零扇出 CTE）',
                'Customer / Style / Cover (3-Level Subtotals · Zero Fan-Out CTE)',
              )}
            </span>
            <span className="text-[11px] opacity-90">Top 12 Customers</span>
          </div>
        )}
        <div className={embedded ? 'overflow-auto flex-1' : 'overflow-x-auto max-h-[420px] overflow-y-auto'}>
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead className="sticky top-0 z-10">
              <tr className={palette.tableHeaderBg}>
                <th className="px-2 py-1.5 text-left">Customer</th>
                <th className="px-2 py-1.5 text-left">Style</th>
                <th className="px-2 py-1.5 text-left">Covers</th>
                <th className="px-2 py-1.5 text-right">Ship Qty</th>
                <th className="px-2 py-1.5 text-right">Ship $</th>
                <th className="px-2 py-1.5 text-right">Open Qty</th>
                <th className="px-2 py-1.5 text-right">Open $</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {slicedTree.map((cust) => {
                const custCollapsed = collapsedKeys.has(`c:${cust.customer}`);
                return (
                  <FragmentGroup key={cust.customer}>
                    {!custCollapsed &&
                      cust.styleList.map((st, sIdx) => {
                        const styleKey = `s:${cust.customer}:${st.style}`;
                        const styleCollapsed = collapsedKeys.has(styleKey);
                        return (
                          <FragmentGroup key={styleKey}>
                            {!styleCollapsed &&
                              st.coverList.map((cv, cvIdx) => (
                                <tr key={`${styleKey}:${cv.covers}`} className="hover:bg-slate-50">
                                  <td className="px-2 py-1 font-medium text-slate-900">
                                    {sIdx === 0 && cvIdx === 0 ? (
                                      <button
                                        type="button"
                                        onClick={() => toggleCollapse(`c:${cust.customer}`)}
                                        className="inline-flex items-center gap-1 hover:text-blue-700"
                                      >
                                        <ChevronDown className="h-3 w-3 shrink-0" />
                                        <span className="truncate max-w-[180px]">{cust.customer}</span>
                                      </button>
                                    ) : null}
                                  </td>
                                  <td className="px-2 py-1 font-mono text-slate-800">
                                    {cvIdx === 0 ? (
                                      <button
                                        type="button"
                                        onClick={() => toggleCollapse(styleKey)}
                                        className="inline-flex items-center gap-1 hover:text-blue-700"
                                      >
                                        <ChevronDown className="h-3 w-3 shrink-0" />
                                        {st.style}
                                      </button>
                                    ) : null}
                                  </td>
                                  <td className="px-2 py-1 text-slate-700 truncate max-w-[220px]" title={cv.covers}>
                                    {cv.covers}
                                  </td>
                                  <td className="px-2 py-1 text-right font-mono">{formatNumber(cv.shipQty)}</td>
                                  <td className="px-2 py-1 text-right font-mono">{formatCurrency(cv.shipDollars)}</td>
                                  <td className="px-2 py-1 text-right font-mono">{formatNumber(cv.openQty)}</td>
                                  <td className="px-2 py-1 text-right font-mono">{formatCurrency(cv.openDollars)}</td>
                                </tr>
                              ))}
                            <tr className="bg-slate-50/80 font-semibold text-slate-800">
                              <td className="px-2 py-1">
                                {styleCollapsed && sIdx === 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => toggleCollapse(`c:${cust.customer}`)}
                                    className="inline-flex items-center gap-1"
                                  >
                                    <ChevronDown className="h-3 w-3" />
                                    {cust.customer}
                                  </button>
                                ) : null}
                              </td>
                              <td className="px-2 py-1 font-mono">
                                {styleCollapsed ? (
                                  <button
                                    type="button"
                                    onClick={() => toggleCollapse(styleKey)}
                                    className="inline-flex items-center gap-1 text-blue-700"
                                  >
                                    <ChevronRight className="h-3 w-3" />
                                    {st.style}
                                  </button>
                                ) : null}
                              </td>
                              <td className="px-2 py-1">Style Total</td>
                              <td className="px-2 py-1 text-right font-mono">{formatNumber(st.shipQty)}</td>
                              <td className="px-2 py-1 text-right font-mono">{formatCurrency(st.shipDollars)}</td>
                              <td className="px-2 py-1 text-right font-mono">{formatNumber(st.openQty)}</td>
                              <td className="px-2 py-1 text-right font-mono">{formatCurrency(st.openDollars)}</td>
                            </tr>
                          </FragmentGroup>
                        );
                      })}
                    <tr className="bg-slate-100 font-bold text-slate-900 border-b-2 border-slate-300">
                      <td className="px-2 py-1.5">
                        {custCollapsed ? (
                          <button
                            type="button"
                            onClick={() => toggleCollapse(`c:${cust.customer}`)}
                            className="inline-flex items-center gap-1 text-blue-700"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                            {cust.customer}
                          </button>
                        ) : (
                          'Customer Total'
                        )}
                      </td>
                      <td className="px-2 py-1.5" colSpan={2}>
                        {custCollapsed ? 'Customer Total' : cust.customer}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono">{formatNumber(cust.shipQty)}</td>
                      <td className="px-2 py-1.5 text-right font-mono">{formatCurrency(cust.shipDollars)}</td>
                      <td className="px-2 py-1.5 text-right font-mono">{formatNumber(cust.openQty)}</td>
                      <td className="px-2 py-1.5 text-right font-mono">{formatCurrency(cust.openDollars)}</td>
                    </tr>
                  </FragmentGroup>
                );
              })}
              {hiddenCoverRows > 0 && (
                <tr>
                  <td colSpan={7} className="bg-slate-50 px-3 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => setCoverRowLimit((n) => n + COVER_ROWS_STEP)}
                      className="rounded border border-blue-200 bg-white px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                    >
                      {tx(
                        `加载更多面料明细 (+${Math.min(COVER_ROWS_STEP, hiddenCoverRows)}，剩余 ${hiddenCoverRows} 行)`,
                        `Show more cover rows (+${Math.min(COVER_ROWS_STEP, hiddenCoverRows)}, ${hiddenCoverRows} left)`,
                      )}
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (subView === 'sales-over-time') {
    return (
      <div className={embedded ? 'h-full flex flex-col' : palette.panelBorder}>
        {!embedded && (
          <div className={`px-2.5 py-1 text-xs flex items-center justify-between ${palette.panelHeader}`}>
            <span>{tx('Sales Over Time（多年度月度销售趋势）', 'Sales Over Time (Multi-Year Monthly Trend)')}</span>
            <span className="text-[11px] opacity-90">
              {cubeSummary
                ? tx('全历史预聚合立方（0ms）', 'Full-History Cube (0ms)')
                : modeBData?.key === 'sot'
                  ? tx('Mode B 全历史实时聚合', 'Mode B Full History Live')
                  : tx('Mode A 近 3 年切片', 'Mode A 3-Year Slice')}
            </span>
          </div>
        )}
        <div className="p-3 flex-1 min-h-[280px] relative">
          {loadingModeB && (
            <div className="absolute right-3 top-2 z-10 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] text-blue-700">
              {tx('Mode B 聚合加载中...', 'Loading Mode B aggregate...')}
            </div>
          )}
          <EChartPanel
            option={salesOverTimeOption}
            height={embedded ? '100%' : 360}
            onItemClick={handleSalesOverTimeClick}
          />
        </div>
      </div>
    );
  }

  if (subView === 'rep-product-mix') {
    const visibleRepGroups = repProductMix.groups.slice(0, repGroupLimit);
    const hiddenRepGroups = repProductMix.groups.length - visibleRepGroups.length;
    return (
      <div className={embedded ? 'h-full flex flex-col' : palette.panelBorder}>
        {!embedded && (
          <div className={`px-2.5 py-1 text-xs flex items-center justify-between ${palette.panelHeader}`}>
            <span>
              {tx(
                'Rep Product Mix（业务员品类结构 & Overall AUP 对标）',
                'Rep Product Mix (Rep Category Mix & Overall AUP Benchmark)',
              )}
            </span>
            <span className="text-[11px] tabular-nums opacity-90">
              Overall AUP: {formatCurrency(repProductMix.overallAup)}
            </span>
          </div>
        )}
        <div className={embedded ? 'overflow-auto flex-1' : 'overflow-x-auto max-h-[420px] overflow-y-auto'}>
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead className="sticky top-0 z-10">
              <tr className={palette.tableHeaderBg}>
                <th className="px-2.5 py-1.5 text-left">Sales Rep</th>
                <th className="px-2.5 py-1.5 text-left">Product Type</th>
                <th className="px-2.5 py-1.5 text-right">Ship Qty</th>
                <th className="px-2.5 py-1.5 text-right">Ship $</th>
                <th className="px-2.5 py-1.5 text-right">% of $</th>
                <th className="px-2.5 py-1.5 text-right">AUP</th>
                <th className="px-2.5 py-1.5 text-right">Overall AUP</th>
                {canViewCost && <th className="px-2.5 py-1.5 text-right">Gross Margin %</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleRepGroups.map((grp) => (
                <FragmentGroup key={grp.rep}>
                  {grp.types.map((t, idx) => (
                    <tr key={`${grp.rep}-${t.productType}`} className="hover:bg-slate-50">
                      <td className="px-2.5 py-1 font-medium text-slate-900">
                        {idx === 0 ? grp.rep : ''}
                      </td>
                      <td className="px-2.5 py-1">{t.productType}</td>
                      <td className="px-2.5 py-1 text-right font-mono">{formatNumber(t.qty)}</td>
                      <td className="px-2.5 py-1 text-right font-mono">{formatCurrency(t.sales)}</td>
                      <td className="px-2.5 py-1 text-right font-mono">
                        {formatPercent(grp.totalSales ? t.sales / grp.totalSales : 0)}
                      </td>
                      <td className="px-2.5 py-1 text-right font-mono">
                        {formatCurrency(t.qty ? t.sales / t.qty : 0)}
                      </td>
                      <td className="px-2.5 py-1 text-right font-mono text-slate-500">
                        {formatCurrency(repProductMix.overallAup)}
                      </td>
                      {canViewCost && (
                        <td className="px-2.5 py-1 text-right font-mono text-emerald-700">
                          {formatPercent(t.sales ? t.margin / t.sales : 0)}
                        </td>
                      )}
                    </tr>
                  ))}
                  <tr className={palette.subtotalRowBg}>
                    <td className="px-2.5 py-1" />
                    <td className="px-2.5 py-1">Total</td>
                    <td className="px-2.5 py-1 text-right font-mono">{formatNumber(grp.totalQty)}</td>
                    <td className="px-2.5 py-1 text-right font-mono">{formatCurrency(grp.totalSales)}</td>
                    <td className="px-2.5 py-1 text-right font-mono">100.0%</td>
                    <td className="px-2.5 py-1 text-right font-mono">
                      {formatCurrency(grp.totalQty ? grp.totalSales / grp.totalQty : 0)}
                    </td>
                    <td className="px-2.5 py-1 text-right font-mono">
                      {formatCurrency(repProductMix.overallAup)}
                    </td>
                    {canViewCost && (
                      <td className="px-2.5 py-1 text-right font-mono text-emerald-800">
                        {formatPercent(grp.totalSales ? grp.totalMargin / grp.totalSales : 0)}
                      </td>
                    )}
                  </tr>
                </FragmentGroup>
              ))}
              {hiddenRepGroups > 0 && (
                <tr>
                  <td colSpan={canViewCost ? 8 : 7} className="bg-slate-50 px-3 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => setRepGroupLimit((n) => n + REP_GROUPS_STEP)}
                      className="rounded border border-blue-200 bg-white px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                    >
                      {tx(
                        `加载更多业务员分组 (+${Math.min(REP_GROUPS_STEP, hiddenRepGroups)}，剩余 ${hiddenRepGroups})`,
                        `Show more reps (+${Math.min(REP_GROUPS_STEP, hiddenRepGroups)}, ${hiddenRepGroups} left)`,
                      )}
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (subView === 'cover-type-share') {
    return (
      <div className={embedded ? 'h-full flex flex-col' : palette.panelBorder}>
        {!embedded && (
          <div className={`px-2.5 py-1 text-xs ${palette.panelHeader}`}>
            Sales % by Cover Type
          </div>
        )}
        <div className="p-4 max-w-xl">
          <table className="w-full text-xs border-collapse tabular-nums border border-slate-200">
            <thead>
              <tr className={palette.tableHeaderBg}>
                <th className="px-3 py-2 text-left">Cover Type</th>
                <th className="px-3 py-2 text-right">Ship Qty</th>
                <th className="px-3 py-2 text-right">Net Sales</th>
                <th className="px-3 py-2 text-right">% Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="bg-slate-100 font-bold text-slate-900">
                <td className="px-3 py-2">Total</td>
                <td className="px-3 py-2 text-right font-mono">
                  {formatNumber(coverTypeShare.rows.reduce((s, r) => s + r.qty, 0))}
                </td>
                <td className="px-3 py-2 text-right font-mono">
                  {formatCurrency(coverTypeShare.total)}
                </td>
                <td className="px-3 py-2 text-right font-mono">100.00%</td>
              </tr>
              {coverTypeShare.rows.map((r) => (
                <tr key={r.coverType} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-medium">
                    <button
                      type="button"
                      onClick={() => onQuickFilter('coverType', r.coverType)}
                      className="hover:text-blue-700 hover:underline"
                    >
                      {r.coverType}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-right font-mono">{formatNumber(r.qty)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatCurrency(r.sales)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatPercent(r.pct, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (subView === 'top-10-groups') {
    return (
      <div className={embedded ? 'h-full flex flex-col' : palette.panelBorder}>
        {!embedded && (
          <div className={`px-2.5 py-1 text-xs flex items-center justify-between ${palette.panelHeader}`}>
            <span>Top 10 Groups (Ship + Open Qty)</span>
            <span className="tabular-nums opacity-90">Total Qty: {formatNumber(top10Groups.totalQty)}</span>
          </div>
        )}
        <div className={embedded ? 'overflow-auto flex-1' : 'overflow-x-auto max-h-[420px] overflow-y-auto'}>
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead className="sticky top-0 z-10">
              <tr className={palette.tableHeaderBg}>
                <th className="px-2.5 py-1.5 text-left">Rep Name</th>
                <th className="px-2.5 py-1.5 text-left">Group</th>
                <th className="px-2.5 py-1.5 text-left">Covers</th>
                <th className="px-2.5 py-1.5 text-right">Ship + Open Qty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="bg-slate-100 font-bold text-slate-900">
                <td className="px-2.5 py-1.5" colSpan={3}>Total (All Filtered Groups)</td>
                <td className="px-2.5 py-1.5 text-right font-mono">{formatNumber(top10Groups.totalQty)}</td>
              </tr>
              {top10Groups.rows.map((r, idx) => (
                <tr key={`${r.rep}-${r.group}-${r.covers}-${idx}`} className="hover:bg-slate-50">
                  <td className="px-2.5 py-1.5">{r.rep}</td>
                  <td className="px-2.5 py-1.5 font-mono">{r.group}</td>
                  <td className="px-2.5 py-1.5 truncate max-w-[260px]" title={r.covers}>{r.covers}</td>
                  <td className="px-2.5 py-1.5 text-right font-mono font-semibold">{formatNumber(r.qty)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (subView === 'placements') {
    const visiblePlacementReps = placementsMatrix.reps.slice(0, placementRepLimit);
    const hiddenPlacementReps = placementsMatrix.reps.length - visiblePlacementReps.length;
    const totalPlacementCols =
      1 +
      placementsMatrix.groups.reduce((sum, grp) => {
        const isExp = expandedPlacementGroups.has(grp);
        const cols = isExp ? placementsMatrix.groupCollections.get(grp) ?? [] : [];
        return sum + (isExp ? Math.max(1, cols.length) * 2 : 2);
      }, 0);

    return (
      <div className={embedded ? 'h-full flex flex-col' : palette.panelBorder}>
        {!embedded && (
          <div className={`px-2.5 py-1 text-xs flex items-center justify-between ${palette.panelHeader}`}>
            <span>
              {tx(
                'Placements（二维交叉矩阵 · 点击列头 + 展开 GroupCollection）',
                'Placements (2D Cross Matrix · Click + to expand GroupCollection)',
              )}
            </span>
            <span className="text-[11px] opacity-90">{placementsMatrix.groups.length} Groups</span>
          </div>
        )}
        <div className={embedded ? 'overflow-auto flex-1' : 'overflow-x-auto max-h-[420px] overflow-y-auto'}>
          <table className="w-full text-[11px] border-collapse tabular-nums">
            <thead className="sticky top-0 z-10">
              <tr className={palette.tableHeaderBg}>
                <th className="px-2 py-1.5 text-left border-r border-slate-200" rowSpan={2}>
                  Rep Name
                </th>
                {placementsMatrix.groups.map((grp) => {
                  const isExp = expandedPlacementGroups.has(grp);
                  const cols = isExp ? placementsMatrix.groupCollections.get(grp) ?? [] : [];
                  return (
                    <th
                      key={grp}
                      colSpan={isExp ? Math.max(1, cols.length) * 2 : 2}
                      className="px-2 py-1 text-center border-r border-slate-200"
                    >
                      <button
                        type="button"
                        onClick={() => togglePlacementGroup(grp)}
                        className="inline-flex items-center gap-1 font-mono font-bold hover:text-blue-700"
                      >
                        <span>{isExp ? '−' : '+'}</span>
                        <span>Group {grp}</span>
                      </button>
                    </th>
                  );
                })}
              </tr>
              <tr className="bg-slate-50 border-b border-slate-300 text-[10px] text-slate-600">
                {placementsMatrix.groups.map((grp) => {
                  const isExp = expandedPlacementGroups.has(grp);
                  if (!isExp) {
                    return (
                      <FragmentGroup key={`${grp}-hdr`}>
                        <th className="px-1.5 py-1 text-right">Qty</th>
                        <th className="px-1.5 py-1 text-right border-r border-slate-200">Cust</th>
                      </FragmentGroup>
                    );
                  }
                  const cols = placementsMatrix.groupCollections.get(grp) ?? [];
                  return cols.map((colName) => (
                    <FragmentGroup key={`${grp}-${colName}-hdr`}>
                      <th className="px-1.5 py-1 text-right" title={colName}>
                        {colName.slice(0, 10)} Qty
                      </th>
                      <th className="px-1.5 py-1 text-right border-r border-slate-200">Cust</th>
                    </FragmentGroup>
                  ));
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visiblePlacementReps.map((rep) => (
                <tr key={rep} className="hover:bg-slate-50">
                  <td className="px-2 py-1 font-medium text-slate-900 border-r border-slate-200 whitespace-nowrap">
                    {rep}
                  </td>
                  {placementsMatrix.groups.map((grp) => {
                    const isExp = expandedPlacementGroups.has(grp);
                    if (!isExp) {
                      const stat = placementsMatrix.cellStats.get(`${rep}||${grp}`);
                      return (
                        <FragmentGroup key={`${rep}-${grp}`}>
                          <td className="px-1.5 py-1 text-right font-mono">
                            {stat ? formatNumber(stat.qty) : '-'}
                          </td>
                          <td className="px-1.5 py-1 text-right font-mono border-r border-slate-200 text-slate-600">
                            {stat ? stat.customers.size : '-'}
                          </td>
                        </FragmentGroup>
                      );
                    }
                    const cols = placementsMatrix.groupCollections.get(grp) ?? [];
                    return cols.map((colName) => {
                      const stat = placementsMatrix.cellStats.get(`${rep}||${grp}||${colName}`);
                      return (
                        <FragmentGroup key={`${rep}-${grp}-${colName}`}>
                          <td className="px-1.5 py-1 text-right font-mono">
                            {stat ? formatNumber(stat.qty) : '-'}
                          </td>
                          <td className="px-1.5 py-1 text-right font-mono border-r border-slate-200 text-slate-600">
                            {stat ? stat.customers.size : '-'}
                          </td>
                        </FragmentGroup>
                      );
                    });
                  })}
                </tr>
              ))}
              {hiddenPlacementReps > 0 && (
                <tr>
                  <td colSpan={totalPlacementCols} className="bg-slate-50 px-3 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => setPlacementRepLimit((n) => n + PLACEMENT_REPS_STEP)}
                      className="rounded border border-blue-200 bg-white px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                    >
                      {tx(
                        `加载更多业务员 (+${Math.min(PLACEMENT_REPS_STEP, hiddenPlacementReps)}，剩余 ${hiddenPlacementReps})`,
                        `Show more reps (+${Math.min(PLACEMENT_REPS_STEP, hiddenPlacementReps)}, ${hiddenPlacementReps} left)`,
                      )}
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 8) Period Comparison
  const calcDiff = (curr: number, prev: number) => (prev !== 0 ? (curr - prev) / Math.abs(prev) : null);
  const diffColor = (ratio: number | null) => {
    if (ratio === null) return 'text-slate-400';
    return ratio >= 0 ? 'text-emerald-700 font-semibold' : 'text-red-600 font-semibold';
  };

  return (
    <div className={embedded ? 'h-full flex flex-col' : palette.panelBorder}>
      {!embedded ? (
        <div className={`px-2.5 py-1 text-xs flex items-center justify-between ${palette.panelHeader}`}>
          <span>
            {tx(
              'Period Comparison（同比对比 & 循环维度切换器）',
              'Period Comparison (YoY & Cyclic Dimension)',
            )}
          </span>
          <button
            type="button"
            onClick={() => onCycleDim(PERIOD_CYCLIC_DIMS.length)}
            className="inline-flex items-center gap-1 rounded bg-white/15 px-2 py-0.5 text-[11px] hover:bg-white/25 transition-colors"
          >
            <RefreshCw className="h-3 w-3" />
            {tx('维度：', 'Dim: ')}
            {periodComparison.dimDef.label}
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
          <span className="text-slate-600">
            {tx('当前循环维度：', 'Cyclic Dimension: ')}
            {periodComparison.dimDef.label}
          </span>
          <button
            type="button"
            onClick={() => onCycleDim(PERIOD_CYCLIC_DIMS.length)}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800 hover:bg-slate-100 transition-colors"
          >
            <RefreshCw className="h-3 w-3" />
            {tx('切换维度', 'Cycle Dimension')}
          </button>
        </div>
      )}

      {/* 3 Period Comparison Sub-Tabs */}
      <div className="grid grid-cols-3 border-b border-slate-300 bg-slate-100 text-xs">
        {(
          [
            { id: 'dollars', label: 'YTD v Previous YTD ($$)' },
            { id: 'qty', label: 'YTD v Previous YTD (Qty)' },
            { id: 'pct', label: 'YTD v Previous YTD (% of $)' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setPeriodTab(t.id)}
            className={`px-2.5 py-1.5 text-center border-r border-slate-200 last:border-r-0 transition-colors ${
              periodTab === t.id
                ? 'bg-white text-slate-900 font-semibold'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
        <table className="w-full text-xs border-collapse tabular-nums">
          <thead>
            <tr className={palette.tableHeaderBg}>
              <th className="px-3 py-1.5 text-left">{periodComparison.dimDef.label}</th>
              <th className="px-3 py-1.5 text-right">{periodComparison.currentYear} {periodComparison.focusMonth}</th>
              <th className="px-3 py-1.5 text-right">{periodComparison.prevYear} {periodComparison.focusMonth}</th>
              <th className="px-3 py-1.5 text-right">Mth Diff</th>
              <th className="px-3 py-1.5 text-right">{periodComparison.currentYear} YTD</th>
              <th className="px-3 py-1.5 text-right">{periodComparison.prevYear} YTD</th>
              <th className="px-3 py-1.5 text-right">YTD Diff</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {/* Total Row */}
            {(() => {
              const t = periodComparison.totals;
              const cm = periodTab === 'qty' ? t.currMthQty : t.currMthSales;
              const pm = periodTab === 'qty' ? t.prevMthQty : t.prevMthSales;
              const cy = periodTab === 'qty' ? t.currYtdQty : t.currYtdSales;
              const py = periodTab === 'qty' ? t.prevYtdQty : t.prevYtdSales;
              const md = calcDiff(cm, pm);
              const yd = calcDiff(cy, py);
              const fmt = (v: number) =>
                periodTab === 'qty' ? formatNumber(v) : periodTab === 'pct' ? '100.0%' : formatCurrency(v);
              return (
                <tr className="bg-slate-100 font-bold text-slate-900">
                  <td className="px-3 py-1.5">Total</td>
                  <td className="px-3 py-1.5 text-right font-mono">{fmt(cm)}</td>
                  <td className="px-3 py-1.5 text-right font-mono">{fmt(pm)}</td>
                  <td className={`px-3 py-1.5 text-right font-mono ${diffColor(md)}`}>
                    {md === null ? '-' : formatPercent(md)}
                  </td>
                  <td className="px-3 py-1.5 text-right font-mono">{fmt(cy)}</td>
                  <td className="px-3 py-1.5 text-right font-mono">{fmt(py)}</td>
                  <td className={`px-3 py-1.5 text-right font-mono ${diffColor(yd)}`}>
                    {yd === null ? '-' : formatPercent(yd)}
                  </td>
                </tr>
              );
            })()}
            {periodComparison.rows.slice(0, periodRowLimit).map((r) => {
              const t = periodComparison.totals;
              const cm = periodTab === 'qty' ? r.currMthQty : r.currMthSales;
              const pm = periodTab === 'qty' ? r.prevMthQty : r.prevMthSales;
              const cy = periodTab === 'qty' ? r.currYtdQty : r.currYtdSales;
              const py = periodTab === 'qty' ? r.prevYtdQty : r.prevYtdSales;
              const md = calcDiff(cm, pm);
              const yd = calcDiff(cy, py);
              const fmt = (v: number, denom: number) =>
                periodTab === 'qty'
                  ? formatNumber(v)
                  : periodTab === 'pct'
                    ? formatPercent(denom ? v / denom : 0)
                    : formatCurrency(v);
              return (
                <tr key={r.label} className="hover:bg-slate-50">
                  <td className="px-3 py-1.5 font-medium">{r.label}</td>
                  <td className="px-3 py-1.5 text-right font-mono">{fmt(cm, t.currMthSales)}</td>
                  <td className="px-3 py-1.5 text-right font-mono">{fmt(pm, t.prevMthSales)}</td>
                  <td className={`px-3 py-1.5 text-right font-mono ${diffColor(md)}`}>
                    {md === null ? '-' : formatPercent(md)}
                  </td>
                  <td className="px-3 py-1.5 text-right font-mono">{fmt(cy, t.currYtdSales)}</td>
                  <td className="px-3 py-1.5 text-right font-mono">{fmt(py, t.prevYtdSales)}</td>
                  <td className={`px-3 py-1.5 text-right font-mono ${diffColor(yd)}`}>
                    {yd === null ? '-' : formatPercent(yd)}
                  </td>
                </tr>
              );
            })}
            {periodComparison.rows.length > periodRowLimit && (
              <tr>
                <td colSpan={7} className="bg-slate-50 px-3 py-2 text-center">
                  <button
                    type="button"
                    onClick={() => setPeriodRowLimit((n) => n + PERIOD_ROWS_STEP)}
                    className="rounded border border-blue-200 bg-white px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                  >
                    {tx(
                      `加载更多对比项 (+${Math.min(PERIOD_ROWS_STEP, periodComparison.rows.length - periodRowLimit)}，剩余 ${periodComparison.rows.length - periodRowLimit})`,
                      `Show more rows (+${Math.min(PERIOD_ROWS_STEP, periodComparison.rows.length - periodRowLimit)}, ${periodComparison.rows.length - periodRowLimit} left)`,
                    )}
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
});

function FragmentGroup({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
