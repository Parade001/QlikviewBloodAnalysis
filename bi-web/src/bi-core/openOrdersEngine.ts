import type { DimensionKey, FilterSnapshot, OpenOrderSliceRow } from './types';
import { filterOpenOrdersSlice } from './associativeEngine';
import type { ColumnFilterOption } from '../components/ExcelColumnFilterHeader';

export type OpenColKey =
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

export const GLOBAL_BACKED_OPEN_COLS: Partial<Record<OpenColKey, DimensionKey>> = {
  company: 'company',
  salesRep: 'salesRep',
  customer: 'customer',
  shipCity: 'shipCity',
  shipState: 'shipState',
  style: 'style',
};

export const OPEN_COL_LABELS: Record<OpenColKey, string> = {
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

export function getOpenColValue(r: OpenOrderSliceRow, col: OpenColKey): string {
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
      if (!r.lateFlag && !r.isNegativeScheduled && !r.isAbnormalOrderDate) return 'OK';
      const notes: string[] = [];
      if (r.lateFlag) notes.push('LATE');
      if (r.isNegativeScheduled) notes.push('NEG_SCHED');
      if (r.isAbnormalOrderDate) notes.push('DATE_2066+');
      return notes.join(' · ');
    }
  }
}

export interface LocalOpenFilterSpec {
  searchQuery: string;
  onlyAnomalies: boolean;
  localColFilters: Partial<Record<OpenColKey, string[]>>;
  excludeLocalCol?: OpenColKey;
}

/**
 * Pre-compiles local column filter sets outside the row loop so filtering
 * 50,000+ HANA open order lines runs in O(N) with zero per-row allocations.
 */
export function filterOpenOrdersLocal(
  source: OpenOrderSliceRow[],
  spec: LocalOpenFilterSpec,
): OpenOrderSliceRow[] {
  const q = spec.searchQuery.trim().toLowerCase();
  const compiledFilters: Array<[OpenColKey, Set<string>]> = [];
  for (const [k, vals] of Object.entries(spec.localColFilters)) {
    const col = k as OpenColKey;
    if (col === spec.excludeLocalCol || !vals || vals.length === 0) continue;
    compiledFilters.push([col, new Set(vals)]);
  }

  if (!spec.onlyAnomalies && compiledFilters.length === 0 && !q) {
    return source;
  }

  const out: OpenOrderSliceRow[] = [];
  for (let i = 0; i < source.length; i++) {
    const r = source[i];
    if (spec.onlyAnomalies && !(r.lateFlag || r.isNegativeScheduled || r.isAbnormalOrderDate)) {
      continue;
    }

    let matched = true;
    for (let f = 0; f < compiledFilters.length; f++) {
      const [col, allowedSet] = compiledFilters[f];
      if (!allowedSet.has(getOpenColValue(r, col))) {
        matched = false;
        break;
      }
    }
    if (!matched) continue;

    if (q) {
      const hay = `${r.orderNo} ${r.customerPo} ${r.customer} ${r.salesRep} ${r.shipCity} ${r.shipState} ${r.style} ${r.covers} ${r.configList} ${r.orderLineTag1} ${r.orderLineTag2}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }

    out.push(r);
  }
  return out;
}

/**
 * Lazily computes Excel-style + QlikView green/white/gray distinct options
 * for ONE column on demand (only when the user opens that column's popover).
 */
export function computeOpenOrderColumnOptions(params: {
  col: OpenColKey;
  allScopedOpen: OpenOrderSliceRow[];
  globallyFilteredOpen: OpenOrderSliceRow[];
  snapshot: FilterSnapshot;
  selectedValues: string[];
  searchQuery: string;
  onlyAnomalies: boolean;
  localColFilters: Partial<Record<OpenColKey, string[]>>;
}): ColumnFilterOption[] {
  const {
    col,
    allScopedOpen,
    globallyFilteredOpen,
    snapshot,
    selectedValues,
    searchQuery,
    onlyAnomalies,
    localColFilters,
  } = params;
  const globalDim = GLOBAL_BACKED_OPEN_COLS[col];
  const selectedSet = new Set(selectedValues);

  const allCounts = new Map<string, number>();
  for (let i = 0; i < allScopedOpen.length; i++) {
    const val = getOpenColValue(allScopedOpen[i], col);
    allCounts.set(val, (allCounts.get(val) ?? 0) + 1);
  }

  let otherFilteredRows: OpenOrderSliceRow[];
  if (globalDim) {
    const snapWithoutSelf: FilterSnapshot = {
      company: globalDim === 'company' ? 'ALL' : snapshot.company,
      include: { ...snapshot.include },
      exclude: { ...snapshot.exclude },
    };
    if (globalDim !== 'company') {
      delete snapWithoutSelf.include[globalDim];
      delete snapWithoutSelf.exclude[globalDim];
    }
    const globallyFilteredWithoutSelf = filterOpenOrdersSlice(allScopedOpen, snapWithoutSelf);
    otherFilteredRows = filterOpenOrdersLocal(globallyFilteredWithoutSelf, {
      searchQuery,
      onlyAnomalies,
      localColFilters,
    });
  } else {
    otherFilteredRows = filterOpenOrdersLocal(globallyFilteredOpen, {
      searchQuery,
      onlyAnomalies,
      localColFilters,
      excludeLocalCol: col,
    });
  }

  const possibleCounts = new Map<string, number>();
  for (let i = 0; i < otherFilteredRows.length; i++) {
    const val = getOpenColValue(otherFilteredRows[i], col);
    possibleCounts.set(val, (possibleCounts.get(val) ?? 0) + 1);
  }

  const green: ColumnFilterOption[] = [];
  const white: ColumnFilterOption[] = [];
  const gray: ColumnFilterOption[] = [];

  const sortedKeys = Array.from(allCounts.keys()).sort((a, b) => a.localeCompare(b));
  for (let i = 0; i < sortedKeys.length; i++) {
    const val = sortedKeys[i];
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
}

export interface OpenOrderHierarchyOrder {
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

export interface OpenOrderHierarchyCustomer {
  customer: string;
  shipCity: string;
  shipState: string;
  openDollars: number;
  openQty: number;
  complQty: number;
  schedQty: number;
  orders: OpenOrderHierarchyOrder[];
}

export interface OpenOrderRepGroup {
  salesRep: string;
  openDollars: number;
  openQty: number;
  complQty: number;
  schedQty: number;
  totalLines: number;
  customers: OpenOrderHierarchyCustomer[];
}

export function buildOpenOrdersHierarchy(
  filtered: OpenOrderSliceRow[],
  sortSpec: { col: OpenColKey; dir: 'asc' | 'desc' } | null,
): OpenOrderRepGroup[] {
  const repMap = new Map<
    string,
    {
      openDollars: number;
      openQty: number;
      complQty: number;
      schedQty: number;
      totalLines: number;
      custMap: Map<
        string,
        {
          shipCity: string;
          shipState: string;
          openDollars: number;
          openQty: number;
          complQty: number;
          schedQty: number;
          orderMap: Map<string, OpenOrderHierarchyOrder>;
        }
      >;
    }
  >();

  for (let i = 0; i < filtered.length; i++) {
    const r = filtered[i];
    let rep = repMap.get(r.salesRep);
    if (!rep) {
      rep = {
        openDollars: 0,
        openQty: 0,
        complQty: 0,
        schedQty: 0,
        totalLines: 0,
        custMap: new Map(),
      };
      repMap.set(r.salesRep, rep);
    }
    rep.openDollars += r.openDollars;
    rep.openQty += r.openQty;
    rep.complQty += r.complQty;
    rep.schedQty += r.schedQty;
    rep.totalLines += 1;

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

  const mul = sortSpec?.dir === 'asc' ? 1 : -1;

  const reps: OpenOrderRepGroup[] = Array.from(repMap.entries()).map(([salesRep, rep]) => ({
    salesRep,
    openDollars: rep.openDollars,
    openQty: rep.openQty,
    complQty: rep.complQty,
    schedQty: rep.schedQty,
    totalLines: rep.totalLines,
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
          if (sortSpec?.col === 'orderNo') return a.orderNo.localeCompare(b.orderNo) * mul;
          if (sortSpec?.col === 'orderDate') return a.orderDate.localeCompare(b.orderDate) * mul;
          if (sortSpec?.col === 'shipDate') return a.shipDate.localeCompare(b.shipDate) * mul;
          return b.openDollars - a.openDollars;
        }),
      }))
      .sort((a, b) => {
        if (sortSpec?.col === 'customer') return a.customer.localeCompare(b.customer) * mul;
        if (sortSpec?.col === 'shipCity') return a.shipCity.localeCompare(b.shipCity) * mul;
        if (sortSpec?.col === 'shipState') return a.shipState.localeCompare(b.shipState) * mul;
        return b.openDollars - a.openDollars;
      }),
  }));

  return reps.sort((a, b) => {
    if (sortSpec?.col === 'salesRep') return a.salesRep.localeCompare(b.salesRep) * mul;
    return b.openDollars - a.openDollars;
  });
}

/**
 * Slices a Rep -> Customer -> Order hierarchy to at most `maxVisibleLines` order lines
 * so large HANA open-order snapshots never inject tens of thousands of DOM rows at once,
 * while keeping every rep/customer/order subtotal mathematically accurate for its group.
 */
export function sliceOpenOrdersHierarchy(
  groups: OpenOrderRepGroup[],
  maxVisibleLines: number,
): {
  visibleGroups: OpenOrderRepGroup[];
  renderedLines: number;
  hiddenLines: number;
  hiddenGroupsCount: number;
} {
  if (groups.length === 0) {
    return { visibleGroups: [], renderedLines: 0, hiddenLines: 0, hiddenGroupsCount: 0 };
  }

  let totalLines = 0;
  for (let i = 0; i < groups.length; i++) {
    totalLines += groups[i].totalLines;
  }

  if (totalLines <= maxVisibleLines) {
    return {
      visibleGroups: groups,
      renderedLines: totalLines,
      hiddenLines: 0,
      hiddenGroupsCount: 0,
    };
  }

  const visibleGroups: OpenOrderRepGroup[] = [];
  let renderedLines = 0;
  let hiddenGroupsCount = 0;

  for (let i = 0; i < groups.length; i++) {
    const rep = groups[i];
    if (renderedLines >= maxVisibleLines && visibleGroups.length > 0) {
      hiddenGroupsCount += 1;
      continue;
    }

    if (renderedLines + rep.totalLines <= maxVisibleLines) {
      visibleGroups.push(rep);
      renderedLines += rep.totalLines;
      continue;
    }

    // Partially include this rep up to the line budget
    const slicedCustomers: OpenOrderHierarchyCustomer[] = [];
    for (let cIdx = 0; cIdx < rep.customers.length; cIdx++) {
      const cust = rep.customers[cIdx];
      if (renderedLines >= maxVisibleLines && slicedCustomers.length > 0) break;

      const slicedOrders: OpenOrderHierarchyOrder[] = [];
      for (let oIdx = 0; oIdx < cust.orders.length; oIdx++) {
        const ord = cust.orders[oIdx];
        if (renderedLines >= maxVisibleLines && slicedOrders.length > 0) break;
        slicedOrders.push(ord);
        renderedLines += ord.lines.length;
      }

      if (slicedOrders.length > 0) {
        slicedCustomers.push({
          ...cust,
          orders: slicedOrders,
        });
      }
    }

    if (slicedCustomers.length > 0) {
      visibleGroups.push({
        ...rep,
        customers: slicedCustomers,
      });
    }
  }

  return {
    visibleGroups,
    renderedLines,
    hiddenLines: Math.max(0, totalLines - renderedLines),
    hiddenGroupsCount,
  };
}
