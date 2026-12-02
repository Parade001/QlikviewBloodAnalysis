import type {
  AssociativeItem,
  DimensionKey,
  FilterSnapshot,
  OpenOrderSliceRow,
  SalesLineSliceRow,
} from './types';

export type QueryRoutingMode = 'MODE_A_SLICE' | 'MODE_B_LIVE_HANA';

// 判断当前筛选条件走 Mode A (近3年本地切片) 还是 Mode B (Fastify 实时直连 HANA)
export function determineQueryRoute(
  snapshot: FilterSnapshot,
  sliceWindowYears: string[],
  activeSheet: string,
): { mode: QueryRoutingMode; reason: string } {
  if (activeSheet === 'invoice-search') {
    return {
      mode: 'MODE_B_LIVE_HANA',
      reason: 'Invoice Search 强制走 Mode B 实时穿透 V_FR_INVOICE_SEARCH',
    };
  }

  const selectedYears = snapshot.include.year ?? [];
  if (selectedYears.some((y) => !sliceWindowYears.includes(y))) {
    return {
      mode: 'MODE_B_LIVE_HANA',
      reason: `所选年份包含超出近 3 年切片窗口的历史年度（${selectedYears.join(', ')}），自动切换 Mode B 实时查 HANA`,
    };
  }

  const selectedFiscalYears = snapshot.include.fiscalYear ?? [];
  const sliceFiscalSet = new Set([...sliceWindowYears, String(Number(sliceWindowYears[sliceWindowYears.length - 1] ?? 2026) + 1)]);
  if (selectedFiscalYears.some((fy) => !sliceFiscalSet.has(fy))) {
    return {
      mode: 'MODE_B_LIVE_HANA',
      reason: `所选财年超出近 3 年切片窗口，自动切换 Mode B 实时查 HANA`,
    };
  }

  return {
    mode: 'MODE_A_SLICE',
    reason: `近 3 年窗口（${sliceWindowYears.join('/')}）命中本地切片，15-40ms 毫秒级绿-白-灰关联`,
  };
}

export function getRowDimensionValue(row: SalesLineSliceRow, dim: DimensionKey): string {
  const val = (row as unknown as Record<string, unknown>)[dim];
  return val === undefined || val === null ? '' : String(val);
}

export function filterSalesSlice(
  rows: SalesLineSliceRow[],
  snapshot: FilterSnapshot,
  excludeDim?: DimensionKey,
  globalSearch?: string,
): SalesLineSliceRow[] {
  const q = globalSearch?.trim().toLowerCase() ?? '';
  return rows.filter((row) => {
    if (snapshot.company !== 'ALL' && excludeDim !== 'company') {
      if (row.company !== snapshot.company) return false;
    }
    for (const [k, vals] of Object.entries(snapshot.include)) {
      const dim = k as DimensionKey;
      if (dim === excludeDim || !vals || vals.length === 0) continue;
      if (!vals.includes(getRowDimensionValue(row, dim))) return false;
    }
    for (const [k, vals] of Object.entries(snapshot.exclude)) {
      const dim = k as DimensionKey;
      if (dim === excludeDim || !vals || vals.length === 0) continue;
      if (vals.includes(getRowDimensionValue(row, dim))) return false;
    }
    if (q) {
      const hay = `${row.customer} ${row.salesRep} ${row.style} ${row.covers} ${row.styleGroup} ${row.invoiceNo} ${row.orderNo} ${row.shipCity}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

const OPEN_FILTERABLE_DIMS = new Set<DimensionKey>([
  'company',
  'customer',
  'customerGroup',
  'salesRep',
  'rsm',
  'productType',
  'productSubType',
  'styleGroup',
  'collection',
  'style',
  'coverType',
  'coverSubType',
  'covers',
  'shipCity',
  'shipState',
  'orderCode',
  'power',
  'powerPlus',
  'socozi',
  'nextLevel',
  'wirelessCharge',
]);

export function filterOpenOrdersSlice(
  rows: OpenOrderSliceRow[],
  snapshot: FilterSnapshot,
  searchText?: string,
): OpenOrderSliceRow[] {
  const q = searchText?.trim().toLowerCase() ?? '';
  return rows.filter((row) => {
    if (snapshot.company !== 'ALL' && row.company !== snapshot.company) return false;
    for (const [k, vals] of Object.entries(snapshot.include)) {
      const dim = k as DimensionKey;
      if (!OPEN_FILTERABLE_DIMS.has(dim) || !vals || vals.length === 0) continue;
      const val = String((row as unknown as Record<string, unknown>)[dim] ?? '');
      if (!vals.includes(val)) return false;
    }
    for (const [k, vals] of Object.entries(snapshot.exclude)) {
      const dim = k as DimensionKey;
      if (!OPEN_FILTERABLE_DIMS.has(dim) || !vals || vals.length === 0) continue;
      const val = String((row as unknown as Record<string, unknown>)[dim] ?? '');
      if (vals.includes(val)) return false;
    }
    if (q) {
      const hay = `${row.orderNo} ${row.customerPo} ${row.customer} ${row.salesRep} ${row.style} ${row.covers} ${row.shipCity} ${row.orderLineTag1} ${row.orderLineTag2}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

// 核心“绿-白-灰”三色关联排序：Selected(绿)置顶 -> Possible(白)居中 -> Excluded(灰)沉底
export function buildAssociativeList(
  allValues: string[],
  possibleValues: Set<string>,
  selectedValues: string[],
): AssociativeItem[] {
  const selectedSet = new Set(selectedValues);
  const green: AssociativeItem[] = [];
  const white: AssociativeItem[] = [];
  const gray: AssociativeItem[] = [];

  for (const value of allValues) {
    if (selectedSet.has(value)) {
      green.push({ value, state: 'selected' });
    } else if (possibleValues.has(value)) {
      white.push({ value, state: 'possible' });
    } else {
      gray.push({ value, state: 'excluded' });
    }
  }

  return [...green, ...white, ...gray];
}

// 批量计算所有可见维度的绿-白-灰状态（避免 N+1，一次遍历或单次调用完成）
export function computeLocalAssociativeMap(
  allRows: SalesLineSliceRow[],
  snapshot: FilterSnapshot,
  dimensions: DimensionKey[],
  dictionaryFallback?: Partial<Record<DimensionKey, string[]>>,
): Record<DimensionKey, AssociativeItem[]> {
  const result = {} as Record<DimensionKey, AssociativeItem[]>;

  for (const dim of dimensions) {
    const allSet = new Set<string>(dictionaryFallback?.[dim] ?? []);
    for (const row of allRows) {
      const v = getRowDimensionValue(row, dim);
      if (v) allSet.add(v);
    }

    const filteredOther = filterSalesSlice(allRows, snapshot, dim);
    const possibleSet = new Set<string>();
    for (const row of filteredOther) {
      const v = getRowDimensionValue(row, dim);
      if (v) possibleSet.add(v);
    }

    const selected =
      dim === 'company'
        ? snapshot.company === 'ALL'
          ? []
          : [snapshot.company]
        : snapshot.include[dim] ?? [];

    const sortedAll = Array.from(allSet).sort((a, b) => compareDimensionValues(dim, a, b));
    result[dim] = buildAssociativeList(sortedAll, possibleSet, selected);
  }

  return result;
}

const MONTH_ORDER: Record<string, number> = {
  Jan: 1,
  Feb: 2,
  Mar: 3,
  Apr: 4,
  May: 5,
  Jun: 6,
  Jul: 7,
  Aug: 8,
  Sep: 9,
  Oct: 10,
  Nov: 11,
  Dec: 12,
};

function compareDimensionValues(dim: DimensionKey, a: string, b: string): number {
  if (dim === 'month') {
    return (MONTH_ORDER[a] ?? 99) - (MONTH_ORDER[b] ?? 99);
  }
  if (dim === 'yearMonth') {
    const [mA, yA] = a.split('-');
    const [mB, yB] = b.split('-');
    const yearDiff = Number(yB ?? 0) - Number(yA ?? 0);
    if (yearDiff !== 0) return yearDiff;
    return (MONTH_ORDER[mA ?? ''] ?? 99) - (MONTH_ORDER[mB ?? ''] ?? 99);
  }
  return a.localeCompare(b);
}

// 检测点击灰色项时，究竟与哪些当前活跃筛选维度发生了冲突
export function detectConflictingDimensions(
  allRows: SalesLineSliceRow[],
  snapshot: FilterSnapshot,
  targetDim: DimensionKey,
  targetValue: string,
): DimensionKey[] {
  const rowsWithTarget = allRows.filter(
    (r) => getRowDimensionValue(r, targetDim) === targetValue,
  );
  if (rowsWithTarget.length === 0) return [];

  const conflicts: DimensionKey[] = [];
  if (snapshot.company !== 'ALL' && targetDim !== 'company') {
    const matchesCompany = rowsWithTarget.some((r) => r.company === snapshot.company);
    if (!matchesCompany) conflicts.push('company');
  }

  for (const [k, vals] of Object.entries(snapshot.include)) {
    const dim = k as DimensionKey;
    if (dim === targetDim || !vals || vals.length === 0) continue;
    const matches = rowsWithTarget.some((r) => vals.includes(getRowDimensionValue(r, dim)));
    if (!matches) conflicts.push(dim);
  }

  for (const [k, vals] of Object.entries(snapshot.exclude)) {
    const dim = k as DimensionKey;
    if (dim === targetDim || !vals || vals.length === 0) continue;
    const matches = rowsWithTarget.some((r) => !vals.includes(getRowDimensionValue(r, dim)));
    if (!matches) conflicts.push(dim);
  }

  return conflicts;
}

export function formatCurrency(amount: number, decimals = 2): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return amount < 0 ? `($${formatted})` : `$${formatted}`;
}

export function formatNumber(val: number, decimals = 0): string {
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatPercent(ratio: number, decimals = 1): string {
  return `${(ratio * 100).toFixed(decimals)}%`;
}
