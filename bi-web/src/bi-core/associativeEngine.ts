import type {
  AssociativeItem,
  DimensionKey,
  FilterSnapshot,
  OpenOrderSliceRow,
  SalesLineSliceRow,
} from './types';

import type { BiLocale } from './i18n';

export type QueryRoutingMode = 'MODE_A_SLICE' | 'MODE_B_LIVE_HANA';

// 判断当前筛选条件走 Mode A (近3年本地切片) 还是 Mode B (Fastify 实时直连 HANA)
export function determineQueryRoute(
  snapshot: FilterSnapshot,
  sliceWindowYears: string[],
  activeSheet: string,
  locale: BiLocale = 'zh',
): { mode: QueryRoutingMode; reason: string } {
  const isEn = locale === 'en';
  if (activeSheet === 'invoice-search') {
    return {
      mode: 'MODE_B_LIVE_HANA',
      reason: isEn
        ? 'Invoice Search routes directly via Mode B live query (V_FR_INVOICE_SEARCH)'
        : 'Invoice Search 强制走 Mode B 实时穿透 V_FR_INVOICE_SEARCH',
    };
  }

  const selectedYears = snapshot.include.year ?? [];
  if (selectedYears.some((y) => !sliceWindowYears.includes(y))) {
    return {
      mode: 'MODE_B_LIVE_HANA',
      reason: isEn
        ? `Selected years (${selectedYears.join(', ')}) exceed the 3-year local slice; routed to Mode B Live HANA`
        : `所选年份包含超出近 3 年切片窗口的历史年度（${selectedYears.join(', ')}），自动切换 Mode B 实时查 HANA`,
    };
  }

  const selectedFiscalYears = snapshot.include.fiscalYear ?? [];
  const sliceFiscalSet = new Set([
    ...sliceWindowYears,
    String(Number(sliceWindowYears[sliceWindowYears.length - 1] ?? 2026) + 1),
  ]);
  if (selectedFiscalYears.some((fy) => !sliceFiscalSet.has(fy))) {
    return {
      mode: 'MODE_B_LIVE_HANA',
      reason: isEn
        ? 'Selected fiscal years exceed the 3-year local slice; routed to Mode B Live HANA'
        : '所选财年超出近 3 年切片窗口，自动切换 Mode B 实时查 HANA',
    };
  }

  return {
    mode: 'MODE_A_SLICE',
    reason: isEn
      ? `3-year local slice hit (${sliceWindowYears.join('/')}) · 15–40ms associative filtering`
      : `近 3 年窗口（${sliceWindowYears.join('/')}）命中本地切片，15-40ms 毫秒级绿-白-灰关联`,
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

// 精准全局父子集合层级树（与 QlikView 数据模型及 HANA 维度血缘 1:1 对齐）
export const DIMENSION_HIERARCHIES: Record<string, DimensionKey[]> = {
  org: ['company', 'rsm', 'salesRep', 'customerGroup', 'customer'],
  product: ['company', 'productType', 'productSubType', 'styleGroup', 'collection', 'style'],
  cover: ['coverType', 'coverSubType', 'covers'],
  location: ['shipState', 'shipCity', 'shipZip'],
  calendar: ['year', 'quarter', 'month', 'yearMonth'],
  fiscal: ['fiscalYear', 'fiscalQuarter', 'fiscalPeriod'],
};

// 返回某维度在所有层级树中的后代维度（按父->子顺序去重）
export function getDescendantDimensions(dim: DimensionKey): DimensionKey[] {
  const out: DimensionKey[] = [];
  const seen = new Set<DimensionKey>();
  for (const chain of Object.values(DIMENSION_HIERARCHIES)) {
    const idx = chain.indexOf(dim);
    if (idx >= 0) {
      for (let i = idx + 1; i < chain.length; i++) {
        const d = chain[i];
        if (!seen.has(d)) {
          seen.add(d);
          out.push(d);
        }
      }
    }
  }
  return out;
}

// 返回某维度在所有层级树中的祖先维度（按近父->远祖顺序去重）
export function getAncestorDimensions(dim: DimensionKey): DimensionKey[] {
  const out: DimensionKey[] = [];
  const seen = new Set<DimensionKey>();
  for (const chain of Object.values(DIMENSION_HIERARCHIES)) {
    const idx = chain.indexOf(dim);
    if (idx > 0) {
      for (let i = idx - 1; i >= 0; i--) {
        const d = chain[i];
        if (!seen.has(d)) {
          seen.add(d);
          out.push(d);
        }
      }
    }
  }
  return out;
}

// 返回某维度直接父级（用于 UI 层级缩进与提示）
export function getParentDimension(dim: DimensionKey): DimensionKey | null {
  for (const chain of Object.values(DIMENSION_HIERARCHIES)) {
    const idx = chain.indexOf(dim);
    if (idx > 0) return chain[idx - 1];
  }
  return null;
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
  sliceWindowYears?: string[],
): Record<DimensionKey, AssociativeItem[]> {
  const result = {} as Record<DimensionKey, AssociativeItem[]>;
  const sliceYearSet = sliceWindowYears ? new Set(sliceWindowYears) : null;
  const sliceFiscalSet = sliceWindowYears
    ? new Set([
        ...sliceWindowYears,
        String(Number(sliceWindowYears[sliceWindowYears.length - 1] ?? 2026) + 1),
      ])
    : null;

  for (const dim of dimensions) {
    const allSet = new Set<string>(dictionaryFallback?.[dim] ?? []);
    const inSliceSet = new Set<string>();
    for (const row of allRows) {
      const v = getRowDimensionValue(row, dim);
      if (v) {
        allSet.add(v);
        inSliceSet.add(v);
      }
    }

    const filteredOther = filterSalesSlice(allRows, snapshot, dim);
    const explicitExcludes = new Set(snapshot.exclude[dim] ?? []);
    const possibleSet = new Set<string>();
    for (const row of filteredOther) {
      const v = getRowDimensionValue(row, dim);
      if (v && !explicitExcludes.has(v)) possibleSet.add(v);
    }

    // 超出近 3 年切片的历史年度（Mode B 实时 HANA）默认保持白色可选，避免误灰
    if (dim === 'year' && sliceYearSet) {
      for (const y of allSet) {
        if (!sliceYearSet.has(y) && !inSliceSet.has(y) && !explicitExcludes.has(y)) {
          possibleSet.add(y);
        }
      }
    } else if (dim === 'fiscalYear' && sliceFiscalSet) {
      for (const fy of allSet) {
        if (!sliceFiscalSet.has(fy) && !inSliceSet.has(fy) && !explicitExcludes.has(fy)) {
          possibleSet.add(fy);
        }
      }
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

function cloneSnapInternal(snap: FilterSnapshot): FilterSnapshot {
  const include: Partial<Record<DimensionKey, string[]>> = {};
  for (const [k, v] of Object.entries(snap.include)) {
    if (v && v.length > 0) include[k as DimensionKey] = [...v];
  }
  const exclude: Partial<Record<DimensionKey, string[]>> = {};
  for (const [k, v] of Object.entries(snap.exclude)) {
    if (v && v.length > 0) exclude[k as DimensionKey] = [...v];
  }
  return { company: snap.company, include, exclude };
}

function getSelectedValuesForDim(snap: FilterSnapshot, dim: DimensionKey): string[] {
  if (dim === 'company') {
    return snap.company === 'ALL' ? [] : [snap.company];
  }
  return snap.include[dim] ?? [];
}

function getActiveDimsExcluding(snap: FilterSnapshot, excludeDim: DimensionKey): DimensionKey[] {
  const dims = new Set<DimensionKey>();
  if (snap.company !== 'ALL' && excludeDim !== 'company') dims.add('company');
  for (const [k, v] of Object.entries(snap.include)) {
    if (k !== excludeDim && v && v.length > 0) dims.add(k as DimensionKey);
  }
  for (const [k, v] of Object.entries(snap.exclude)) {
    if (k !== excludeDim && v && v.length > 0) dims.add(k as DimensionKey);
  }
  return Array.from(dims);
}

function clearDimFromSnap(snap: FilterSnapshot, dim: DimensionKey): void {
  if (dim === 'company') {
    snap.company = 'ALL';
  } else {
    delete snap.include[dim];
    delete snap.exclude[dim];
  }
}

export interface HierarchyReconcileResult {
  snapshot: FilterSnapshot;
  prunedDims: DimensionKey[];
  blockedByLockedDims: DimensionKey[];
}

// 全局父子集合与联合冲突核对：
// 1. 当父级变更（含 Company/RSM/ProdType/Quarter/State 等）时，自动校验并裁剪不兼容的子级选中值；
// 2. 若仍发生多维联合冲突（交集为 0 行），按「后代 -> 同树兄弟/祖先 -> 跨树维度」顺序清理未锁定冲突；
// 3. 任何不兼容维度处于锁定状态时阻止切换，并返回 blockedByLockedDims 以闪烁提示。
export function reconcileSelectionHierarchy(
  allRows: SalesLineSliceRow[],
  candidateSnap: FilterSnapshot,
  changedDim: DimensionKey,
  lockedDims: DimensionKey[],
  sliceWindowYears?: string[],
): HierarchyReconcileResult {
  const next = cloneSnapInternal(candidateSnap);
  const prunedSet = new Set<DimensionKey>();
  const blockedSet = new Set<DimensionKey>();

  const targetVals = getSelectedValuesForDim(next, changedDim);
  const excludedTargetVals = changedDim === 'company' ? [] : next.exclude[changedDim] ?? [];
  if ((targetVals.length === 0 && excludedTargetVals.length === 0) || allRows.length === 0) {
    return { snapshot: next, prunedDims: [], blockedByLockedDims: [] };
  }

  // 针对超出近 3 年切片窗口的历史年度（Mode B），用日历/财年规则清理不兼容时间子集而不误伤非时间维度
  if (targetVals.length > 0 && sliceWindowYears && sliceWindowYears.length > 0) {
    const sliceYearSet = new Set(sliceWindowYears);
    const sliceFiscalSet = new Set([
      ...sliceWindowYears,
      String(Number(sliceWindowYears[sliceWindowYears.length - 1] ?? 2026) + 1),
    ]);
    const isHistoricalModeB =
      (changedDim === 'year' && targetVals.every((y) => !sliceYearSet.has(y))) ||
      (changedDim === 'fiscalYear' && targetVals.every((fy) => !sliceFiscalSet.has(fy)));

    if (isHistoricalModeB) {
      if (changedDim === 'year') {
        const yearSet = new Set(targetVals);
        const ymVals = next.include.yearMonth ?? [];
        if (ymVals.length > 0) {
          const kept = ymVals.filter((ym) => yearSet.has(ym.split('-')[1] ?? ''));
          if (kept.length !== ymVals.length) {
            if (lockedDims.includes('yearMonth')) blockedSet.add('yearMonth');
            else {
              if (kept.length > 0) next.include.yearMonth = kept;
              else delete next.include.yearMonth;
              prunedSet.add('yearMonth');
            }
          }
        }
        const fyVals = next.include.fiscalYear ?? [];
        if (fyVals.length > 0) {
          const validFys = new Set<string>();
          for (const y of targetVals) {
            validFys.add(y);
            validFys.add(String(Number(y) + 1));
          }
          const kept = fyVals.filter((fy) => validFys.has(fy));
          if (kept.length !== fyVals.length) {
            if (lockedDims.includes('fiscalYear')) blockedSet.add('fiscalYear');
            else {
              if (kept.length > 0) next.include.fiscalYear = kept;
              else delete next.include.fiscalYear;
              prunedSet.add('fiscalYear');
            }
          }
        }
      } else if (changedDim === 'fiscalYear') {
        const validCalYears = new Set<string>();
        for (const fy of targetVals) {
          validCalYears.add(fy);
          validCalYears.add(String(Number(fy) - 1));
        }
        const yVals = next.include.year ?? [];
        if (yVals.length > 0) {
          const kept = yVals.filter((y) => validCalYears.has(y));
          if (kept.length !== yVals.length) {
            if (lockedDims.includes('year')) blockedSet.add('year');
            else {
              if (kept.length > 0) next.include.year = kept;
              else delete next.include.year;
              prunedSet.add('year');
            }
          }
        }
      }

      if (blockedSet.size > 0) {
        return {
          snapshot: candidateSnap,
          prunedDims: [],
          blockedByLockedDims: Array.from(blockedSet),
        };
      }
      return {
        snapshot: next,
        prunedDims: Array.from(prunedSet),
        blockedByLockedDims: [],
      };
    }
  }

  // 在切片中找出满足 changedDim 的所有行
  const rowsMatchingChanged =
    targetVals.length > 0
      ? allRows.filter((row) => targetVals.includes(getRowDimensionValue(row, changedDim)))
      : allRows.filter((row) => !excludedTargetVals.includes(getRowDimensionValue(row, changedDim)));
  if (rowsMatchingChanged.length === 0) {
    return { snapshot: next, prunedDims: [], blockedByLockedDims: [] };
  }

  // 第一阶段：严格父子集合裁剪（仅保留属于当前父级范围内的子级值）
  const descendants = getDescendantDimensions(changedDim);
  for (const descDim of descendants) {
    const selectedDescVals = next.include[descDim];
    if (selectedDescVals && selectedDescVals.length > 0) {
      const validDescValues = new Set<string>();
      for (const row of rowsMatchingChanged) {
        const v = getRowDimensionValue(row, descDim);
        if (v) validDescValues.add(v);
      }
      const kept = selectedDescVals.filter((v) => validDescValues.has(v));
      if (kept.length !== selectedDescVals.length) {
        if (lockedDims.includes(descDim)) {
          blockedSet.add(descDim);
        } else {
          if (kept.length > 0) next.include[descDim] = kept;
          else delete next.include[descDim];
          prunedSet.add(descDim);
        }
      }
    }

    const excludedDescVals = next.exclude[descDim];
    if (excludedDescVals && excludedDescVals.length > 0) {
      const hasRemaining = rowsMatchingChanged.some(
        (row) => !excludedDescVals.includes(getRowDimensionValue(row, descDim)),
      );
      if (!hasRemaining) {
        if (lockedDims.includes(descDim)) {
          blockedSet.add(descDim);
        } else {
          delete next.exclude[descDim];
          prunedSet.add(descDim);
        }
      }
    }
  }

  if (blockedSet.size > 0) {
    return {
      snapshot: candidateSnap,
      prunedDims: [],
      blockedByLockedDims: Array.from(blockedSet),
    };
  }

  // 第二阶段：检查成对冲突 + 多维联合交集是否为 0 行
  if (filterSalesSlice(allRows, next).length === 0) {
    const activeOthers = getActiveDimsExcluding(next, changedDim);
    const descSet = new Set(descendants);
    const ancSet = new Set(getAncestorDimensions(changedDim));

    // 先检查与 changedDim 直接成对冲突的维度
    const pairwiseConflicts: DimensionKey[] = [];
    for (const dim of activeOthers) {
      if (dim === 'company') {
        if (!rowsMatchingChanged.some((r) => r.company === next.company)) {
          pairwiseConflicts.push('company');
        }
        continue;
      }
      const inc = next.include[dim];
      if (inc && inc.length > 0) {
        if (!rowsMatchingChanged.some((r) => inc.includes(getRowDimensionValue(r, dim)))) {
          pairwiseConflicts.push(dim);
          continue;
        }
      }
      const exc = next.exclude[dim];
      if (exc && exc.length > 0) {
        if (!rowsMatchingChanged.some((r) => !exc.includes(getRowDimensionValue(r, dim)))) {
          pairwiseConflicts.push(dim);
        }
      }
    }

    for (const cDim of pairwiseConflicts) {
      if (lockedDims.includes(cDim)) {
        blockedSet.add(cDim);
      } else {
        clearDimFromSnap(next, cDim);
        prunedSet.add(cDim);
      }
    }

    if (blockedSet.size > 0) {
      return {
        snapshot: candidateSnap,
        prunedDims: [],
        blockedByLockedDims: Array.from(blockedSet),
      };
    }

    // 若清除成对冲突后，多维联合交集仍为 0 行，则按「后代 -> 非祖先跨树 -> 祖先」顺序贪心解除联合冲突
    if (filterSalesSlice(allRows, next).length === 0) {
      const remainingOthers = getActiveDimsExcluding(next, changedDim).sort((a, b) => {
        const rank = (d: DimensionKey) => (descSet.has(d) ? 0 : !ancSet.has(d) ? 1 : 2);
        return rank(a) - rank(b);
      });

      for (const dim of remainingOthers) {
        if (lockedDims.includes(dim)) continue;
        clearDimFromSnap(next, dim);
        prunedSet.add(dim);
        if (filterSalesSlice(allRows, next).length > 0) {
          break;
        }
      }

      // 如果清理完所有未锁定维度仍然为 0 行，说明被已锁定维度联合锁死
      if (filterSalesSlice(allRows, next).length === 0) {
        const lockedRemaining = getActiveDimsExcluding(next, changedDim).filter((d) =>
          lockedDims.includes(d),
        );
        if (lockedRemaining.length > 0) {
          return {
            snapshot: candidateSnap,
            prunedDims: [],
            blockedByLockedDims: lockedRemaining,
          };
        }
      }
    }
  }

  return {
    snapshot: next,
    prunedDims: Array.from(prunedSet),
    blockedByLockedDims: [],
  };
}

// 检测点击灰色项时，究竟与哪些当前活跃筛选维度发生了冲突（包含成对冲突与联合冲突）
export function detectConflictingDimensions(
  allRows: SalesLineSliceRow[],
  snapshot: FilterSnapshot,
  targetDim: DimensionKey,
  targetValue: string,
): DimensionKey[] {
  const candidate = cloneSnapInternal(snapshot);
  if (targetDim === 'company') {
    candidate.company = targetValue === 'SMI' || targetValue === 'FFI' ? targetValue : 'ALL';
  } else {
    delete candidate.exclude[targetDim];
    candidate.include[targetDim] = [targetValue];
  }
  const reconciled = reconcileSelectionHierarchy(allRows, candidate, targetDim, []);
  return reconciled.prunedDims;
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
