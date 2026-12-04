import type {
  BiTabId,
  DimensionKey,
  FilterSnapshot,
  SalesSubView,
  SelectionState,
} from './types';
import type { BiLocale } from './i18n';

export const DIMENSION_LABELS: Record<DimensionKey, string> = {
  company: 'Company',
  year: 'Year',
  quarter: 'Quarter',
  month: 'Month',
  yearMonth: 'Year/Month',
  fiscalYear: 'Fiscal Year',
  fiscalQuarter: 'Fiscal Quarter',
  fiscalPeriod: 'Fiscal Period',
  customer: 'Customer Name',
  customerGroup: 'SFI Cust Grp',
  salesRep: 'Sales Rep',
  rsm: 'RSM',
  productType: 'Prod Type',
  productSubType: 'Prod SubType',
  styleGroup: 'Group',
  collection: 'Collection',
  style: 'Style',
  coverType: 'Cover Type',
  coverSubType: 'Cover SubType',
  covers: 'Covers',
  shipCity: 'City',
  shipState: 'State',
  shipZip: 'Ship ZipCode',
  orderCode: 'Order Code',
  orderDate: 'Order Date',
  invoiceDate: 'Invoice Date',
  power: 'Power',
  powerPlus: 'Power Plus',
  powerHeadrest: 'Power Headrest',
  memoryPower: 'Memory Power',
  power220v: 'Power 220V',
  swivel: 'Swivel',
  duckCommander: 'Duck Commander',
  iRecliner: 'iRecliner',
  socozi: 'SoCozi',
  lumbar: 'Lumbar',
  wirelessPower: 'Wireless Power',
  nextLevel: 'NextLevel',
  wirelessCharge: 'Wireless Charge',
};

function joinDimNames(dims: DimensionKey[], locale: BiLocale): string {
  return dims.map((d) => DIMENSION_LABELS[d]).join(locale === 'en' ? ', ' : '、');
}

export function cloneSnapshot(snap: FilterSnapshot): FilterSnapshot {
  const include: Partial<Record<DimensionKey, string[]>> = {};
  for (const [k, v] of Object.entries(snap.include)) {
    if (v && v.length > 0) include[k as DimensionKey] = [...v];
  }
  const exclude: Partial<Record<DimensionKey, string[]>> = {};
  for (const [k, v] of Object.entries(snap.exclude)) {
    if (v && v.length > 0) exclude[k as DimensionKey] = [...v];
  }
  return {
    company: snap.company,
    include,
    exclude,
  };
}

export function createInitialSelectionState(): SelectionState {
  const initialSnap: FilterSnapshot = {
    company: 'ALL',
    include: {
      year: ['2026'],
    },
    exclude: {},
  };

  return {
    ...cloneSnapshot(initialSnap),
    locked: [],
    clearState: null,
    activeSheet: 'sales',
    activeSubView: 'sales-analysis',
    cyclicDimIndex: 0,
    history: [cloneSnapshot(initialSnap)],
    pointer: 0,
    notice: null,
    flashingLockedDims: [],
  };
}

function pushHistory(state: SelectionState, nextSnap: FilterSnapshot, notice: string | null = null): SelectionState {
  const cleanSnap = cloneSnapshot(nextSnap);
  const trimmedHistory = state.history.slice(0, state.pointer + 1);
  trimmedHistory.push(cleanSnap);
  // Keep up to 40 history steps
  const capped = trimmedHistory.length > 40 ? trimmedHistory.slice(trimmedHistory.length - 40) : trimmedHistory;
  return {
    ...state,
    ...cleanSnap,
    history: capped,
    pointer: capped.length - 1,
    notice,
    flashingLockedDims: [],
  };
}

export function extractSnapshot(state: SelectionState): FilterSnapshot {
  return cloneSnapshot({
    company: state.company,
    include: state.include,
    exclude: state.exclude,
  });
}

export interface HierarchyReconcileOutcome {
  snapshot: FilterSnapshot;
  prunedDims: DimensionKey[];
  blockedByLockedDims: DimensionKey[];
}

export type HierarchyReconciler = (
  candidate: FilterSnapshot,
  changedDim: DimensionKey,
  lockedDims: DimensionKey[],
) => HierarchyReconcileOutcome;

export function setCompanySelection(
  state: SelectionState,
  company: 'ALL' | 'SMI' | 'FFI',
  reconcile?: HierarchyReconciler,
  locale: BiLocale = 'zh',
): SelectionState {
  const isEn = locale === 'en';
  if (state.locked.includes('company') && state.company !== company) {
    return {
      ...state,
      notice: isEn
        ? 'Company dimension is locked. Unlock it before switching companies.'
        : 'Company 维度已锁定，请先解锁后再切换公司',
      flashingLockedDims: ['company'],
    };
  }
  const candidate: FilterSnapshot = {
    ...extractSnapshot(state),
    company,
  };

  if (reconcile && company !== 'ALL') {
    const result = reconcile(candidate, 'company', state.locked);
    const companyLabel = company === 'FFI' ? 'Fusion' : 'Southern Motion';
    if (result.blockedByLockedDims.length > 0) {
      const names = joinDimNames(result.blockedByLockedDims, locale);
      return {
        ...state,
        notice: isEn
          ? `Cannot switch Company to "${companyLabel}": conflicts with locked child dimensions (${names}). Please unlock first.`
          : `无法切换 Company 为「${companyLabel}」：与已锁定子级维度（${names}）冲突，请先解锁`,
        flashingLockedDims: result.blockedByLockedDims,
      };
    }
    const prunedNotice =
      result.prunedDims.length > 0
        ? isEn
          ? `Switched Company to ${companyLabel} and cleared incompatible child filters (${joinDimNames(result.prunedDims, locale)}).`
          : `切换 Company 为 ${companyLabel}，已联动清除不兼容子级筛选（${joinDimNames(result.prunedDims, locale)}）`
        : null;
    return pushHistory(state, result.snapshot, prunedNotice);
  }

  return pushHistory(state, candidate);
}

export interface ToggleValueOptions {
  singleSelect?: boolean;
  multi?: boolean;
  isExcludedGray?: boolean;
  conflictingDims?: DimensionKey[];
  reconcile?: HierarchyReconciler;
  locale?: BiLocale;
}

export function toggleDimensionValue(
  state: SelectionState,
  dim: DimensionKey,
  value: string,
  options: ToggleValueOptions = {},
): SelectionState {
  const locale: BiLocale = options.locale ?? 'zh';
  const isEn = locale === 'en';

  if (dim === 'company') {
    const nextCompany =
      value === 'SMI' || value === 'FFI'
        ? state.company === value
          ? 'ALL'
          : value
        : 'ALL';
    return setCompanySelection(state, nextCompany, options.reconcile, locale);
  }

  if (state.locked.includes(dim)) {
    return {
      ...state,
      notice: isEn
        ? `${DIMENSION_LABELS[dim]} is locked. Unlock it before modifying filters.`
        : `${DIMENSION_LABELS[dim]} 已锁定，请先解锁再修改筛选`,
      flashingLockedDims: [dim],
    };
  }

  const next = extractSnapshot(state);

  if (options.isExcludedGray && options.conflictingDims && options.conflictingDims.length > 0) {
    const lockedConflicts = options.conflictingDims.filter((d) => state.locked.includes(d));
    if (lockedConflicts.length > 0) {
      const names = joinDimNames(lockedConflicts, locale);
      return {
        ...state,
        notice: isEn
          ? `Cannot select "${value}": conflicts with locked dimensions (${names}). Please unlock first.`
          : `无法选择「${value}」：与已锁定维度（${names}）冲突，请先解锁`,
        flashingLockedDims: lockedConflicts,
      };
    }

    const clearedNames: string[] = [];
    for (const conflictDim of options.conflictingDims) {
      if (conflictDim === 'company') {
        next.company = 'ALL';
        clearedNames.push('Company');
      } else {
        delete next.include[conflictDim];
        delete next.exclude[conflictDim];
        clearedNames.push(DIMENSION_LABELS[conflictDim]);
      }
    }
    delete next.exclude[dim];
    next.include[dim] = [value];
    return pushHistory(
      state,
      next,
      isEn
        ? `Cleared conflicting filters (${clearedNames.join(', ')}) and selected ${DIMENSION_LABELS[dim]}: ${value}`
        : `已自动清除冲突筛选（${clearedNames.join('、')}）并选中 ${DIMENSION_LABELS[dim]}: ${value}`,
    );
  }

  const current = next.include[dim] ?? [];
  const exists = current.includes(value);

  if (next.exclude[dim]?.includes(value)) {
    const remEx = next.exclude[dim]!.filter((v) => v !== value);
    if (remEx.length > 0) next.exclude[dim] = remEx;
    else delete next.exclude[dim];
  }

  if (options.singleSelect && !options.multi) {
    if (exists && current.length === 1) {
      delete next.include[dim];
    } else {
      delete next.exclude[dim];
      next.include[dim] = [value];
    }
  } else if (options.multi) {
    const updated = exists ? current.filter((v) => v !== value) : [...current, value];
    if (updated.length > 0) next.include[dim] = updated;
    else delete next.include[dim];
  } else {
    if (exists && current.length === 1) {
      delete next.include[dim];
    } else if (exists) {
      next.include[dim] = current.filter((v) => v !== value);
    } else {
      next.include[dim] = [...current, value];
    }
  }

  if (options.reconcile && (next.include[dim]?.length ?? 0) > 0) {
    const reconciled = options.reconcile(next, dim, state.locked);
    if (reconciled.blockedByLockedDims.length > 0) {
      const names = joinDimNames(reconciled.blockedByLockedDims, locale);
      return {
        ...state,
        notice: isEn
          ? `Cannot select "${value}": conflicts with locked dimensions (${names}). Please unlock first.`
          : `无法选择「${value}」：与已锁定维度（${names}）冲突，请先解锁`,
        flashingLockedDims: reconciled.blockedByLockedDims,
      };
    }
    const notice =
      reconciled.prunedDims.length > 0
        ? isEn
          ? `Cleared incompatible associative filters (${joinDimNames(reconciled.prunedDims, locale)}).`
          : `已联动清除不兼容关联筛选（${joinDimNames(reconciled.prunedDims, locale)}）`
        : null;
    return pushHistory(state, reconciled.snapshot, notice);
  }

  return pushHistory(state, next);
}

export function setDimensionExclusion(
  state: SelectionState,
  dim: DimensionKey,
  excludedValues: string[],
  reconcile?: HierarchyReconciler,
  locale: BiLocale = 'zh',
): SelectionState {
  const isEn = locale === 'en';
  if (state.locked.includes(dim)) {
    return {
      ...state,
      notice: isEn
        ? `${DIMENSION_LABELS[dim]} is locked. Cannot apply NOT exclusion.`
        : `${DIMENSION_LABELS[dim]} 已锁定，无法设置 NOT 反选`,
      flashingLockedDims: [dim],
    };
  }
  const next = extractSnapshot(state);
  delete next.include[dim];
  if (excludedValues.length > 0) {
    next.exclude[dim] = [...excludedValues];
  } else {
    delete next.exclude[dim];
  }
  if (reconcile && excludedValues.length > 0) {
    const reconciled = reconcile(next, dim, state.locked);
    if (reconciled.blockedByLockedDims.length > 0) {
      const names = joinDimNames(reconciled.blockedByLockedDims, locale);
      return {
        ...state,
        notice: isEn
          ? `Cannot apply NOT exclusion: conflicts with locked dimensions (${names}). Please unlock first.`
          : `无法设置 NOT 反选：与已锁定维度（${names}）冲突，请先解锁`,
        flashingLockedDims: reconciled.blockedByLockedDims,
      };
    }
    return pushHistory(state, reconciled.snapshot);
  }
  return pushHistory(state, next);
}

export function clearDimension(
  state: SelectionState,
  dim: DimensionKey,
  locale: BiLocale = 'zh',
): SelectionState {
  if (state.locked.includes(dim)) {
    return {
      ...state,
      notice:
        locale === 'en'
          ? `${DIMENSION_LABELS[dim]} is locked. Unlock it first.`
          : `${DIMENSION_LABELS[dim]} 已锁定，请先解锁`,
      flashingLockedDims: [dim],
    };
  }
  const next = extractSnapshot(state);
  if (dim === 'company') {
    next.company = 'ALL';
  } else {
    delete next.include[dim];
    delete next.exclude[dim];
  }
  return pushHistory(state, next);
}

export function clearAllUnlocked(
  state: SelectionState,
  locale: BiLocale = 'zh',
): SelectionState {
  const isEn = locale === 'en';
  const baseline = state.clearState ? cloneSnapshot(state.clearState) : null;
  const next = extractSnapshot(state);

  if (!state.locked.includes('company')) {
    next.company = baseline ? baseline.company : 'ALL';
  }

  for (const dim of Object.keys(next.include) as DimensionKey[]) {
    if (!state.locked.includes(dim)) delete next.include[dim];
  }
  for (const dim of Object.keys(next.exclude) as DimensionKey[]) {
    if (!state.locked.includes(dim)) delete next.exclude[dim];
  }

  if (baseline) {
    for (const [dimKey, vals] of Object.entries(baseline.include)) {
      const dim = dimKey as DimensionKey;
      if (!state.locked.includes(dim) && vals && vals.length > 0) {
        next.include[dim] = [...vals];
      }
    }
    for (const [dimKey, vals] of Object.entries(baseline.exclude)) {
      const dim = dimKey as DimensionKey;
      if (!state.locked.includes(dim) && vals && vals.length > 0) {
        next.exclude[dim] = [...vals];
      }
    }
  }

  const notice = baseline
    ? state.locked.length > 0
      ? isEn
        ? 'Restored custom Clear State baseline (locked filters preserved).'
        : '已恢复至自定义 Clear State 基准（已保留锁定条件）'
      : isEn
        ? 'Restored custom Clear State baseline.'
        : '已恢复至自定义 Clear State 基准'
    : state.locked.length > 0
      ? isEn
        ? 'Cleared all unlocked filters (locked filters preserved).'
        : '已清除全部未锁定筛选（已保留锁定条件）'
      : isEn
        ? 'Cleared all active filters.'
        : '已清除全部筛选条件';

  return pushHistory(state, next, notice);
}

export function clearAllIncludingLocked(
  state: SelectionState,
  locale: BiLocale = 'zh',
): SelectionState {
  const emptySnap: FilterSnapshot = {
    company: 'ALL',
    include: {},
    exclude: {},
  };
  const nextState = pushHistory(
    { ...state, locked: [] },
    emptySnap,
    locale === 'en'
      ? 'Force-cleared all selections (including locked dimensions).'
      : '已强制清空全部筛选条件（含已锁定维度）',
  );
  return {
    ...nextState,
    locked: [],
  };
}

export function setClearState(
  state: SelectionState,
  locale: BiLocale = 'zh',
): SelectionState {
  const snap = extractSnapshot(state);
  return {
    ...state,
    clearState: snap,
    notice:
      locale === 'en'
        ? 'Saved current filters as Clear State baseline (Clear will restore this state).'
        : '已将当前筛选组合设为 Clear State 基准（执行 Clear 时将自动回到此状态）',
    flashingLockedDims: [],
  };
}

export function resetClearState(
  state: SelectionState,
  locale: BiLocale = 'zh',
): SelectionState {
  return {
    ...state,
    clearState: null,
    notice:
      locale === 'en'
        ? 'Reset Clear State baseline (Clear will remove all unlocked filters).'
        : '已重置 Clear State 基准（Clear 将恢复为清空全部未锁定条件）',
    flashingLockedDims: [],
  };
}

export function hydrateClearState(
  state: SelectionState,
  snapshot: FilterSnapshot | null,
): SelectionState {
  return {
    ...state,
    clearState: snapshot ? cloneSnapshot(snapshot) : null,
  };
}

export function lockAllActiveSelections(
  state: SelectionState,
  locale: BiLocale = 'zh',
): SelectionState {
  const activeDims = new Set<DimensionKey>(state.locked);
  if (state.company !== 'ALL') activeDims.add('company');
  for (const d of Object.keys(state.include) as DimensionKey[]) {
    if ((state.include[d]?.length ?? 0) > 0) activeDims.add(d);
  }
  for (const d of Object.keys(state.exclude) as DimensionKey[]) {
    if ((state.exclude[d]?.length ?? 0) > 0) activeDims.add(d);
  }
  const isEn = locale === 'en';
  return {
    ...state,
    locked: Array.from(activeDims),
    notice:
      activeDims.size > 0
        ? isEn
          ? `Locked ${activeDims.size} active filter(s).`
          : `已锁定 ${activeDims.size} 项当前筛选条件`
        : isEn
          ? 'No active filters to lock.'
          : '当前无可锁定的筛选条件',
    flashingLockedDims: [],
  };
}

export function unlockAllSelections(
  state: SelectionState,
  locale: BiLocale = 'zh',
): SelectionState {
  return {
    ...state,
    locked: [],
    notice: locale === 'en' ? 'Unlocked all active filters.' : '已解除全部筛选锁定',
    flashingLockedDims: [],
  };
}

export function toggleLockDimension(state: SelectionState, dim: DimensionKey): SelectionState {
  const isLocked = state.locked.includes(dim);
  return {
    ...state,
    locked: isLocked ? state.locked.filter((d) => d !== dim) : [...state.locked, dim],
    flashingLockedDims: [],
  };
}

export function goBackSelection(state: SelectionState): SelectionState {
  if (state.pointer <= 0) return state;
  const nextPtr = state.pointer - 1;
  return {
    ...state,
    ...cloneSnapshot(state.history[nextPtr]),
    pointer: nextPtr,
    notice: null,
    flashingLockedDims: [],
  };
}

export function goForwardSelection(state: SelectionState): SelectionState {
  if (state.pointer >= state.history.length - 1) return state;
  const nextPtr = state.pointer + 1;
  return {
    ...state,
    ...cloneSnapshot(state.history[nextPtr]),
    pointer: nextPtr,
    notice: null,
    flashingLockedDims: [],
  };
}

export function applyBookmarkSnapshot(
  state: SelectionState,
  snapshot: FilterSnapshot,
  bookmarkName: string,
  locale: BiLocale = 'zh',
): SelectionState {
  return pushHistory(
    state,
    snapshot,
    locale === 'en' ? `Applied bookmark: ${bookmarkName}` : `已应用书签：${bookmarkName}`,
  );
}

export function setActiveSheet(state: SelectionState, sheet: BiTabId): SelectionState {
  if (state.activeSheet === sheet && state.notice === null) return state;
  return { ...state, activeSheet: sheet, notice: null };
}

export function setActiveSubView(state: SelectionState, subView: SalesSubView): SelectionState {
  return { ...state, activeSubView: subView, notice: null };
}

export function cyclePeriodDimension(state: SelectionState, totalDims: number): SelectionState {
  return {
    ...state,
    cyclicDimIndex: (state.cyclicDimIndex + 1) % totalDims,
  };
}

export interface ActiveSelectionEntry {
  dim: DimensionKey;
  label: string;
  displayValue: string;
  isExcluded: boolean;
  isLocked: boolean;
}

export function getActiveSelectionEntries(state: SelectionState): ActiveSelectionEntry[] {
  const entries: ActiveSelectionEntry[] = [];
  if (state.company !== 'ALL') {
    entries.push({
      dim: 'company',
      label: 'Company',
      displayValue: state.company === 'FFI' ? 'Fusion' : 'Southern Motion',
      isExcluded: false,
      isLocked: state.locked.includes('company'),
    });
  }
  for (const [dimKey, values] of Object.entries(state.include)) {
    if (!values || values.length === 0) continue;
    const dim = dimKey as DimensionKey;
    entries.push({
      dim,
      label: DIMENSION_LABELS[dim] ?? dim,
      displayValue: values.length <= 3 ? values.join(', ') : `${values.slice(0, 2).join(', ')} (+${values.length - 2})`,
      isExcluded: false,
      isLocked: state.locked.includes(dim),
    });
  }
  for (const [dimKey, values] of Object.entries(state.exclude)) {
    if (!values || values.length === 0) continue;
    const dim = dimKey as DimensionKey;
    entries.push({
      dim,
      label: DIMENSION_LABELS[dim] ?? dim,
      displayValue: `NOT ${values.join(', ')}`,
      isExcluded: true,
      isLocked: state.locked.includes(dim),
    });
  }
  return entries;
}
