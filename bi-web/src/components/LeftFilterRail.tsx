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
import {
  DIMENSION_LABELS,
  getActiveSelectionEntries,
} from '../bi-core/selectionStore';
import { getAssociativeCellClass, getSkinPalette } from './skinStyles';

interface LeftFilterRailProps {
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

function BrandWordmark({ company }: { company: 'ALL' | 'SMI' | 'FFI' }) {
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

export function LeftFilterRail({
  state,
  skin,
  associativeMap,
  onSelectValue,
  onClearDim,
  onToggleLockDim,
}: LeftFilterRailProps) {
  const palette = getSkinPalette(skin);
  const [customerSearch, setCustomerSearch] = useState('');
  const [expandedDim, setExpandedDim] = useState<DimensionKey | null>(null);
  const [dimSearch, setDimSearch] = useState('');

  const activeEntries = useMemo(() => getActiveSelectionEntries(state), [state]);
  const customerItems = associativeMap.customer ?? [];

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim();
    if (!q) return customerItems;
    const fuse = new Fuse(customerItems, {
      keys: ['value'],
      threshold: 0.35,
    });
    return fuse.search(q).map((r) => r.item);
  }, [customerItems, customerSearch]);

  const renderCollapsibleDimRow = ({ dim, depth, parentHint }: HierarchyDimItem) => {
    const items = associativeMap[dim] ?? [];
    const selectedVals = state.include[dim] ?? [];
    const possibleItems = items.filter((i) => i.state === 'possible');
    const inferredSingleVal =
      selectedVals.length === 0 && possibleItems.length === 1 ? possibleItems[0].value : null;
    const isExpanded = expandedDim === dim;
    const summaryText =
      selectedVals.length === 0
        ? ''
        : selectedVals.length === 1
          ? selectedVals[0]
          : `${selectedVals[0]} (+${selectedVals.length - 1})`;

    const filteredItems = isExpanded && dimSearch.trim()
      ? items.filter((item) =>
          item.value.toLowerCase().includes(dimSearch.trim().toLowerCase()),
        )
      : items;

    const indentPadding =
      depth === 0 ? 'pl-2' : depth === 1 ? 'pl-3.5' : depth === 2 ? 'pl-5' : depth === 3 ? 'pl-6' : 'pl-7';

    return (
      <div key={dim} className="border-b border-slate-200 last:border-b-0">
        <button
          type="button"
          onClick={() => {
            setExpandedDim((prev) => (prev === dim ? null : dim));
            setDimSearch('');
          }}
          aria-expanded={isExpanded}
          title={parentHint ? `${DIMENSION_LABELS[dim]}（子级，隶属 ${parentHint}）` : DIMENSION_LABELS[dim]}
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
            className={`max-w-[104px] truncate text-[11px] ${
              selectedVals.length > 0
                ? 'font-semibold text-emerald-700'
                : inferredSingleVal
                  ? 'text-slate-600 italic'
                  : 'text-slate-400'
            }`}
            title={inferredSingleVal ? `唯一关联值: ${inferredSingleVal}` : summaryText || undefined}
          >
            {summaryText || inferredSingleVal || `${items.filter((i) => i.state !== 'excluded').length}`}
          </span>
        </button>

        {isExpanded && (
          <div className="bg-slate-50 border-t border-slate-200 p-1.5">
            {items.length > 6 && (
              <input
                type="search"
                value={dimSearch}
                onChange={(e) => setDimSearch(e.target.value)}
                placeholder={`筛选 ${DIMENSION_LABELS[dim]}...`}
                aria-label={`筛选 ${DIMENSION_LABELS[dim]}`}
                className="mb-1 w-full rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] focus:border-blue-600 focus:outline-none"
              />
            )}
            <div className="max-h-36 overflow-y-auto border border-slate-200 bg-white divide-y divide-slate-100">
              {filteredItems.map((item) => (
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
              {filteredItems.length === 0 && (
                <div className="px-2 py-1.5 text-[11px] text-slate-400">无匹配项</div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      aria-label="左侧全局筛选栏"
      className="w-full lg:w-[244px] shrink-0 space-y-2.5 select-none"
    >
      {/* Dynamic SMI / Fusion Brand Logo */}
      <BrandWordmark company={state.company} />

      {/* Current Selections Box */}
      <section className={palette.panelBorder}>
        <div className={`px-2 py-1 text-[11px] flex items-center justify-between ${palette.panelHeader}`}>
          <span>Current Selections</span>
          <span className="tabular-nums opacity-90">{activeEntries.length}</span>
        </div>
        <div className="min-h-[82px] max-h-36 overflow-y-auto divide-y divide-slate-100 text-[11px]">
          {activeEntries.length === 0 ? (
            <div className="px-2 py-5 text-center text-slate-400">
              未应用任何筛选（全量范围）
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
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-slate-800">{entry.label}: </span>
                    <span
                      className={
                        entry.isExcluded ? 'text-amber-700 font-medium' : 'text-slate-700'
                      }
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
      </section>

      {/* Customer Name Fuse.js Instant Search Listbox */}
      <section className={palette.panelBorder}>
        <div className={`px-2 py-1 text-[11px] flex items-center justify-between ${palette.panelHeader}`}>
          <span>Customer Name</span>
          <span className="tabular-nums opacity-90">{filteredCustomers.length}</span>
        </div>
        <div className="relative border-b border-slate-200 bg-slate-50">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={customerSearch}
            onChange={(e) => setCustomerSearch(e.target.value)}
            placeholder="Fuse.js 模糊检索客户..."
            aria-label="模糊检索客户名称"
            className="w-full bg-transparent py-1 pl-6 pr-2 text-[11px] text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none"
          />
        </div>
        <div className="h-36 overflow-y-auto divide-y divide-slate-100">
          {filteredCustomers.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => onSelectValue('customer', item.value, item.state === 'excluded')}
              className={`block w-full px-2 py-1 text-left text-[11px] truncate transition-colors ${getAssociativeCellClass(
                item.state,
                skin,
              )}`}
              title={item.value}
            >
              {item.value}
            </button>
          ))}
        </div>
      </section>

      {/* Make Selections (22 parent-child hierarchical selectors) */}
      <section className={palette.panelBorder}>
        <div className={`px-2 py-1 text-[11px] flex items-center justify-between ${palette.panelHeader}`}>
          <span>Make Selections</span>
          <span className="text-[10px] opacity-90">{MAKE_SELECTION_DIMS.length} 维度</span>
        </div>
        <div className="max-h-[360px] overflow-y-auto">
          {MAKE_SELECTION_DIMS.map(renderCollapsibleDimRow)}
        </div>
      </section>

      {/* Locations */}
      <section className={palette.panelBorder}>
        <div className={`px-2 py-1 text-[11px] ${palette.panelHeader}`}>Locations</div>
        <div>{LOCATION_DIMS.map(renderCollapsibleDimRow)}</div>
      </section>
    </aside>
  );
}
