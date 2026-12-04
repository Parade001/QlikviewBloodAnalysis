import { useMemo, useState } from 'react';
import Fuse from 'fuse.js';
import {
  ChevronDown,
  ChevronRight,
  Lock,
  Search,
  Unlock,
  X,
} from 'lucide-react';
import type {
  AssociativeItem,
  BiSkin,
  DimensionKey,
  SelectValueOptions,
  SelectionState,
} from '../bi-core/types';
import type { CanvasPanelTemplate } from '../bi-core/canvasLayoutEngine';
import {
  DIMENSION_LABELS,
  getActiveSelectionEntries,
} from '../bi-core/selectionStore';
import { useBiI18n } from '../bi-core/I18nContext';
import type { FreeformPanelDef } from './FreeformCanvas';
import { getAssociativeCellClass, getSkinPalette } from './skinStyles';

export interface LeftFilterRailProps {
  state: SelectionState;
  skin: BiSkin;
  associativeMap: Record<DimensionKey, AssociativeItem[]>;
  onSelectValue: (
    dim: DimensionKey,
    value: string,
    isExcludedGray: boolean,
    options?: SelectValueOptions,
  ) => void;
  onClearDim: (dim: DimensionKey) => void;
  onToggleLockDim: (dim: DimensionKey) => void;
}

interface HierarchyDimItem {
  dim: DimensionKey;
  depth: number;
  parentHint?: string;
}

// 严格按父->子集合层级排列：Product 树 / Cover 树 / Org 树 / Options 属性
const MAKE_SELECTION_DIMS: HierarchyDimItem[] = [
  { dim: 'productType', depth: 0 },
  { dim: 'productSubType', depth: 1, parentHint: 'Prod Type' },
  { dim: 'styleGroup', depth: 2, parentHint: 'Prod SubType' },
  { dim: 'collection', depth: 3, parentHint: 'Group' },
  { dim: 'style', depth: 4, parentHint: 'Collection' },
  { dim: 'coverType', depth: 0 },
  { dim: 'coverSubType', depth: 1, parentHint: 'Cover Type' },
  { dim: 'covers', depth: 2, parentHint: 'Cover SubType' },
  { dim: 'rsm', depth: 0 },
  { dim: 'salesRep', depth: 1, parentHint: 'RSM' },
  { dim: 'customerGroup', depth: 2, parentHint: 'Sales Rep' },
  { dim: 'power', depth: 0 },
  { dim: 'powerPlus', depth: 0 },
  { dim: 'powerHeadrest', depth: 0 },
  { dim: 'memoryPower', depth: 0 },
  { dim: 'swivel', depth: 0 },
  { dim: 'iRecliner', depth: 0 },
  { dim: 'socozi', depth: 0 },
  { dim: 'lumbar', depth: 0 },
  { dim: 'wirelessPower', depth: 0 },
  { dim: 'nextLevel', depth: 0 },
  { dim: 'wirelessCharge', depth: 0 },
];

// Locations 严格按父->子顺序：State -> City
const LOCATION_DIMS: HierarchyDimItem[] = [
  { dim: 'shipState', depth: 0 },
  { dim: 'shipCity', depth: 1, parentHint: 'State' },
];

/** Unified FreeformCanvas constants for Sales, Fiscal Sales, Open Orders & My Reports */
export const LEFT_RAIL_OFFSET_X = 256;
export const UNIFIED_CANVAS_BASE_WIDTH = 1436;

/**
 * Default freeform positions for the left filter cards inside the unified canvas (x=0..244, y=0..694).
 * All 4 left cards (Current Selections, Customer Name, Make Selections, Locations) share the same
 * drag/resize/z-index canvas with right-side KPIs, charts, and tables.
 */
export const LEFT_RAIL_PANEL_TEMPLATES: CanvasPanelTemplate[] = [
  { id: 'rail-current-selections', x: 0, y: 0, w: 244, h: 126, minW: 168, minH: 92, zIndex: 1 },
  { id: 'rail-customer-name', x: 0, y: 134, w: 244, h: 186, minW: 168, minH: 124, zIndex: 2 },
  { id: 'rail-make-selections', x: 0, y: 328, w: 244, h: 266, minW: 168, minH: 136, zIndex: 3 },
  { id: 'rail-locations', x: 0, y: 602, w: 244, h: 92, minW: 168, minH: 80, zIndex: 4 },
];

export function BrandWordmark({
  company,
  compact = false,
}: {
  company: 'ALL' | 'SMI' | 'FFI';
  compact?: boolean;
}) {
  if (compact) {
    if (company === 'FFI') {
      return (
        <div className="rounded border border-slate-200 bg-white px-2.5 py-1 leading-tight shrink-0">
          <div className="text-sm font-bold tracking-tight text-slate-900">Fusion</div>
          <div className="text-[9px] tracking-[0.12em] text-slate-500">FURNITURE INC.</div>
        </div>
      );
    }
    if (company === 'SMI') {
      return (
        <div className="rounded border border-slate-200 bg-white px-2.5 py-1 leading-tight shrink-0">
          <div className="text-sm font-bold tracking-tight text-[#B91C1C]">Southern Motion</div>
          <div className="text-[9px] tracking-[0.1em] text-slate-500">RECLINING FURNITURE</div>
        </div>
      );
    }
    return (
      <div className="rounded border border-slate-200 bg-white px-2.5 py-1 leading-tight shrink-0">
        <div className="flex items-center gap-1.5 text-xs font-bold tracking-tight">
          <span className="text-[#B91C1C]">Southern Motion</span>
          <span className="text-slate-300">/</span>
          <span className="text-slate-900">Fusion</span>
        </div>
        <div className="text-[9px] text-slate-500">Dual-Company BI</div>
      </div>
    );
  }

  if (company === 'FFI') {
    return (
      <div className="py-2 px-3 bg-white border border-slate-200 text-center">
        <div className="text-xl font-bold tracking-tight text-slate-900 leading-none">
          Fusion
        </div>
        <div className="mt-1 text-[10px] tracking-[0.14em] text-slate-500">
          FURNITURE INC. · WHERE STYLE MEETS VALUE
        </div>
      </div>
    );
  }
  if (company === 'SMI') {
    return (
      <div className="py-2 px-3 bg-white border border-slate-200 text-center">
        <div className="text-xl font-bold tracking-tight text-[#B91C1C] leading-none">
          Southern Motion
        </div>
        <div className="mt-1 text-[10px] tracking-[0.12em] text-slate-500">
          RECLINING FURNITURE · AMERICA&apos;S BEST
        </div>
      </div>
    );
  }
  return (
    <div className="py-2 px-3 bg-white border border-slate-200 text-center">
      <div className="flex items-center justify-center gap-2 text-sm font-bold tracking-tight">
        <span className="text-[#B91C1C]">Southern Motion</span>
        <span className="text-slate-300">/</span>
        <span className="text-slate-900">Fusion</span>
      </div>
      <div className="mt-0.5 text-[10px] text-slate-500">
        Dual-Company Sales &amp; Backlog BI
      </div>
    </div>
  );
}

/**
 * Builds the 4 interactive left-rail filter cards as FreeformPanelDef[] so they can be
 * dragged, layered (z-index stacked), stretched from any edge, minimized, maximized,
 * cascaded, and persisted alongside right-side charts and tables.
 */
const INITIAL_LIST_WINDOW = 120;
const LIST_WINDOW_STEP = 200;

export function useLeftFilterPanels({
  state,
  skin,
  associativeMap,
  onSelectValue,
  onClearDim,
  onToggleLockDim,
}: LeftFilterRailProps): FreeformPanelDef[] {
  const { tx } = useBiI18n();
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerVisibleLimit, setCustomerVisibleLimit] = useState(INITIAL_LIST_WINDOW);
  const [expandedDim, setExpandedDim] = useState<DimensionKey | null>(null);
  const [dimSearch, setDimSearch] = useState('');
  const [dimVisibleLimit, setDimVisibleLimit] = useState(INITIAL_LIST_WINDOW);

  const activeEntries = useMemo(
    () =>
      getActiveSelectionEntries({
        company: state.company,
        include: state.include,
        exclude: state.exclude,
        locked: state.locked,
      } as SelectionState),
    [state.company, state.include, state.exclude, state.locked],
  );
  const customerItems = associativeMap.customer ?? [];

  // Only build Fuse index lazily when substring search returns no hits for a non-empty query
  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim();
    if (!q) return customerItems;
    const lower = q.toLowerCase();
    const substringHits: AssociativeItem[] = [];
    for (let i = 0; i < customerItems.length; i++) {
      if (customerItems[i].value.toLowerCase().includes(lower)) {
        substringHits.push(customerItems[i]);
      }
    }
    if (substringHits.length > 0 || q.length < 2) {
      return substringHits;
    }
    const fuse = new Fuse(customerItems, {
      keys: ['value'],
      threshold: 0.35,
    });
    return fuse.search(q).map((r) => r.item);
  }, [customerItems, customerSearch]);

  const currentSelectionsPanel = useMemo<FreeformPanelDef>(
    () => ({
      id: 'rail-current-selections',
      title: tx('Current Selections 当前筛选', 'Current Selections'),
      headerRight: (
        <span className="text-[10px] tabular-nums opacity-90">{activeEntries.length}</span>
      ),
      bodyClassName: 'flex flex-col overflow-hidden select-none',
      content: (
        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100 text-[11px]">
          {activeEntries.length === 0 ? (
            <div className="px-2 py-5 text-center text-slate-400">
              {tx('未应用任何筛选（全量范围）', 'No active filters (Full scope)')}
            </div>
          ) : (
            activeEntries.map((entry) => {
              const isFlashing = state.flashingLockedDims.includes(entry.dim);
              return (
                <div
                  key={`${entry.dim}-${entry.isExcluded ? 'ex' : 'in'}`}
                  className={`flex items-center justify-between gap-1 px-2 py-1 ${
                    isFlashing ? 'bg-amber-100' : 'bg-white'
                  }`}
                >
                  <div className="min-w-0 flex-1 truncate">
                    <span className="font-semibold text-slate-800">{entry.label}: </span>
                    <span
                      className={
                        entry.isExcluded ? 'text-amber-700 font-medium' : 'text-slate-700'
                      }
                      title={entry.displayValue}
                    >
                      {entry.displayValue}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleLockDim(entry.dim)}
                      aria-label={entry.isLocked ? `Unlock ${entry.label}` : `Lock ${entry.label}`}
                      className={`p-0.5 rounded hover:bg-slate-100 ${
                        entry.isLocked ? 'text-amber-600' : 'text-slate-400'
                      }`}
                    >
                      {entry.isLocked ? (
                        <Lock className="h-3 w-3" />
                      ) : (
                        <Unlock className="h-3 w-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onClearDim(entry.dim)}
                      aria-label={`Clear ${entry.label}`}
                      className="p-0.5 rounded text-slate-400 hover:bg-slate-100 hover:text-red-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ),
    }),
    [activeEntries, state.flashingLockedDims, tx, onToggleLockDim, onClearDim],
  );

  const customerNamePanel = useMemo<FreeformPanelDef>(() => {
    const visibleCustomers =
      filteredCustomers.length > customerVisibleLimit
        ? filteredCustomers.slice(0, customerVisibleLimit)
        : filteredCustomers;
    const remainingCount = filteredCustomers.length - visibleCustomers.length;

    return {
      id: 'rail-customer-name',
      title: tx('Customer Name 客户列表', 'Customer Name'),
      headerRight: (
        <span className="text-[10px] tabular-nums opacity-90">{filteredCustomers.length}</span>
      ),
      bodyClassName: 'flex flex-col overflow-hidden select-none',
      content: (
        <>
          <div className="relative border-b border-slate-200 bg-slate-50 shrink-0">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={customerSearch}
              onChange={(e) => {
                setCustomerSearch(e.target.value);
                setCustomerVisibleLimit(INITIAL_LIST_WINDOW);
              }}
              placeholder={tx('模糊检索客户...', 'Fuzzy search customers...')}
              aria-label={tx('模糊检索客户名称', 'Fuzzy search customer names')}
              className="w-full bg-transparent py-1 pl-6 pr-2 text-[11px] text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100">
            {visibleCustomers.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={(e) =>
                  onSelectValue('customer', item.value, item.state === 'excluded', {
                    multi: e.ctrlKey || e.metaKey,
                  })
                }
                className={`block w-full px-2 py-1 text-left text-[11px] truncate transition-colors ${getAssociativeCellClass(
                  item.state,
                  skin,
                )}`}
                title={item.value}
              >
                {item.value}
              </button>
            ))}
            {remainingCount > 0 && (
              <button
                type="button"
                onClick={() => setCustomerVisibleLimit((n) => n + LIST_WINDOW_STEP)}
                className="block w-full bg-slate-50 px-2 py-1.5 text-center text-[11px] font-medium text-blue-700 hover:bg-blue-50 transition-colors"
              >
                {tx(
                  `加载更多 (+${Math.min(LIST_WINDOW_STEP, remainingCount)}，剩余 ${remainingCount})`,
                  `Show more (+${Math.min(LIST_WINDOW_STEP, remainingCount)}, ${remainingCount} left)`,
                )}
              </button>
            )}
            {filteredCustomers.length === 0 && (
              <div className="px-2 py-4 text-center text-[11px] text-slate-400">
                {tx('无匹配客户', 'No matching customers')}
              </div>
            )}
          </div>
        </>
      ),
    };
  }, [filteredCustomers, customerVisibleLimit, customerSearch, skin, tx, onSelectValue]);

  const renderCollapsibleDimList = useMemo(() => {
    return (dims: HierarchyDimItem[]) =>
      dims.map(({ dim, depth, parentHint }) => {
        const items = associativeMap[dim] ?? [];
        const selectedVals = state.include[dim] ?? [];
        let possibleCount = 0;
        let nonExcludedCount = 0;
        let singlePossibleVal: string | null = null;
        for (let i = 0; i < items.length; i++) {
          const st = items[i].state;
          if (st !== 'excluded') nonExcludedCount++;
          if (st === 'possible') {
            possibleCount++;
            if (possibleCount === 1) singlePossibleVal = items[i].value;
          }
        }
        const inferredSingleVal =
          selectedVals.length === 0 && possibleCount === 1 ? singlePossibleVal : null;
        const isExpanded = expandedDim === dim;
        const summaryText =
          selectedVals.length === 0
            ? ''
            : selectedVals.length === 1
              ? selectedVals[0]
              : `${selectedVals[0]} (+${selectedVals.length - 1})`;

        const trimmedSearch = isExpanded ? dimSearch.trim().toLowerCase() : '';
        const filteredItems = isExpanded
          ? trimmedSearch
            ? items.filter((item) => item.value.toLowerCase().includes(trimmedSearch))
            : items
          : [];
        const visibleItems =
          filteredItems.length > dimVisibleLimit
            ? filteredItems.slice(0, dimVisibleLimit)
            : filteredItems;
        const remainingItems = filteredItems.length - visibleItems.length;

        const indentPadding =
          depth === 0
            ? 'pl-2'
            : depth === 1
              ? 'pl-3.5'
              : depth === 2
                ? 'pl-5'
                : depth === 3
                  ? 'pl-6'
                  : 'pl-7';

        return (
          <div key={dim} className="border-b border-slate-200 last:border-b-0">
            <button
              type="button"
              onClick={() => {
                setExpandedDim((prev) => (prev === dim ? null : dim));
                setDimSearch('');
                setDimVisibleLimit(INITIAL_LIST_WINDOW);
              }}
              aria-expanded={isExpanded}
              title={
                parentHint
                  ? tx(
                      `${DIMENSION_LABELS[dim]}（子级，隶属 ${parentHint}）`,
                      `${DIMENSION_LABELS[dim]} (child of ${parentHint})`,
                    )
                  : DIMENSION_LABELS[dim]
              }
              className={`flex w-full items-center justify-between gap-1 ${indentPadding} pr-2 py-1 text-left text-[11px] hover:bg-slate-50 transition-colors`}
            >
              <span className="inline-flex items-center gap-1 font-medium text-slate-800 truncate">
                {isExpanded ? (
                  <ChevronDown className="h-3 w-3 shrink-0 text-slate-500" />
                ) : (
                  <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
                )}
                {depth > 0 && <span className="text-[9px] text-slate-400 select-none">└</span>}
                <span className="truncate">{DIMENSION_LABELS[dim]}</span>
              </span>
              <span
                className={`max-w-[46%] truncate text-[11px] shrink-0 ${
                  selectedVals.length > 0
                    ? 'font-semibold text-emerald-700'
                    : inferredSingleVal
                      ? 'text-slate-600 italic'
                      : 'text-slate-400'
                }`}
                title={
                  inferredSingleVal
                    ? tx(
                        `唯一关联值: ${inferredSingleVal}`,
                        `Single possible value: ${inferredSingleVal}`,
                      )
                    : summaryText || undefined
                }
              >
                {summaryText || inferredSingleVal || `${nonExcludedCount}`}
              </span>
            </button>

            {isExpanded && (
              <div className="bg-slate-50 border-t border-slate-200 p-1.5">
                {items.length > 6 && (
                  <input
                    type="search"
                    value={dimSearch}
                    onChange={(e) => {
                      setDimSearch(e.target.value);
                      setDimVisibleLimit(INITIAL_LIST_WINDOW);
                    }}
                    placeholder={tx(
                      `筛选 ${DIMENSION_LABELS[dim]}...`,
                      `Filter ${DIMENSION_LABELS[dim]}...`,
                    )}
                    aria-label={tx(
                      `筛选 ${DIMENSION_LABELS[dim]}`,
                      `Filter ${DIMENSION_LABELS[dim]}`,
                    )}
                    className="mb-1 w-full rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] focus:border-blue-600 focus:outline-none"
                  />
                )}
                <div className="max-h-40 overflow-y-auto border border-slate-200 bg-white divide-y divide-slate-100">
                  {visibleItems.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={(e) =>
                        onSelectValue(dim, item.value, item.state === 'excluded', {
                          multi: e.ctrlKey || e.metaKey,
                        })
                      }
                      className={`block w-full px-2 py-1 text-left text-[11px] truncate transition-colors ${getAssociativeCellClass(
                        item.state,
                        skin,
                      )}`}
                    >
                      {item.value}
                    </button>
                  ))}
                  {remainingItems > 0 && (
                    <button
                      type="button"
                      onClick={() => setDimVisibleLimit((n) => n + LIST_WINDOW_STEP)}
                      className="block w-full bg-slate-50 px-2 py-1 text-center text-[10.5px] font-medium text-blue-700 hover:bg-blue-50"
                    >
                      {tx(
                        `加载更多 (+${Math.min(LIST_WINDOW_STEP, remainingItems)}，剩余 ${remainingItems})`,
                        `Show more (+${Math.min(LIST_WINDOW_STEP, remainingItems)}, ${remainingItems} left)`,
                      )}
                    </button>
                  )}
                  {filteredItems.length === 0 && (
                    <div className="px-2 py-1.5 text-[11px] text-slate-400">
                      {tx('无匹配项', 'No matches')}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      });
  }, [associativeMap, state.include, expandedDim, dimSearch, dimVisibleLimit, skin, tx, onSelectValue]);

  const makeSelectionsPanel = useMemo<FreeformPanelDef>(
    () => ({
      id: 'rail-make-selections',
      title: tx('Make Selections 维度筛选', 'Make Selections'),
      headerRight: (
        <span className="text-[10px] opacity-90 whitespace-nowrap">
          {tx(`${MAKE_SELECTION_DIMS.length} 维度`, `${MAKE_SELECTION_DIMS.length} dims`)}
        </span>
      ),
      bodyClassName: 'flex flex-col overflow-hidden select-none',
      content: (
        <div className="flex-1 min-h-0 overflow-y-auto">
          {renderCollapsibleDimList(MAKE_SELECTION_DIMS)}
        </div>
      ),
    }),
    [renderCollapsibleDimList, tx],
  );

  const locationsPanel = useMemo<FreeformPanelDef>(
    () => ({
      id: 'rail-locations',
      title: tx('Locations 区域', 'Locations'),
      headerRight: <span className="text-[10px] opacity-90">State / City</span>,
      bodyClassName: 'flex flex-col overflow-hidden select-none',
      content: (
        <div className="flex-1 min-h-0 overflow-y-auto">
          {renderCollapsibleDimList(LOCATION_DIMS)}
        </div>
      ),
    }),
    [renderCollapsibleDimList, tx],
  );

  return useMemo<FreeformPanelDef[]>(
    () => [currentSelectionsPanel, customerNamePanel, makeSelectionsPanel, locationsPanel],
    [currentSelectionsPanel, customerNamePanel, makeSelectionsPanel, locationsPanel],
  );
}

export function LeftFilterRail(props: LeftFilterRailProps) {
  const { tx } = useBiI18n();
  const palette = getSkinPalette(props.skin);
  const panels = useLeftFilterPanels(props);

  return (
    <aside
      aria-label={tx('左侧全局筛选栏', 'Left global filter rail')}
      className="w-full lg:w-[244px] shrink-0 space-y-2.5 select-none"
    >
      <BrandWordmark company={props.state.company} />
      {panels.map((panel) => (
        <section key={panel.id} className={palette.panelBorder}>
          <div className={`px-2 py-1 text-[11px] flex items-center justify-between ${palette.panelHeader}`}>
            <span>{panel.title}</span>
            {panel.headerRight}
          </div>
          <div className="max-h-56 flex flex-col">{panel.content}</div>
        </section>
      ))}
    </aside>
  );
}
