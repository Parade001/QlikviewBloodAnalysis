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
  onSelectValue: (dim: DimensionKey, value: string, isExcludedGray: boolean) => void;
  onClearDim: (dim: DimensionKey) => void;
  onToggleLockDim: (dim: DimensionKey) => void;
}

const MAKE_SELECTION_DIMS: DimensionKey[] = [
  'productType',
  'productSubType',
  'styleGroup',
  'collection',
  'style',
  'coverType',
  'coverSubType',
  'covers',
  'salesRep',
  'rsm',
  'power',
  'powerPlus',
  'powerHeadrest',
  'memoryPower',
  'swivel',
  'iRecliner',
  'socozi',
  'lumbar',
  'wirelessPower',
  'nextLevel',
  'wirelessCharge',
];

const LOCATION_DIMS: DimensionKey[] = ['shipCity', 'shipState'];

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

  const renderCollapsibleDimRow = (dim: DimensionKey) => {
    const items = associativeMap[dim] ?? [];
    const selectedVals = state.include[dim] ?? [];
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

    return (
      <div key={dim} className="border-b border-slate-200 last:border-b-0">
        <button
          type="button"
          onClick={() => {
            setExpandedDim((prev) => (prev === dim ? null : dim));
            setDimSearch('');
          }}
          aria-expanded={isExpanded}
          className="flex w-full items-center justify-between gap-1 px-2 py-1 text-left text-[11px] hover:bg-slate-50 transition-colors"
        >
          <span className="inline-flex items-center gap-1 font-medium text-slate-800 truncate">
            {isExpanded ? (
              <ChevronDown className="h-3 w-3 shrink-0 text-slate-500" />
            ) : (
              <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
            )}
            <span className="truncate">{DIMENSION_LABELS[dim]}</span>
          </span>
          <span
            className={`max-w-[104px] truncate text-[11px] ${
              selectedVals.length > 0 ? 'font-semibold text-emerald-700' : 'text-slate-400'
            }`}
          >
            {summaryText || `${items.filter((i) => i.state !== 'excluded').length}`}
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
                  onClick={() => onSelectValue(dim, item.value, item.state === 'excluded')}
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

      {/* Make Selections (21 collapsible multi-selectors) */}
      <section className={palette.panelBorder}>
        <div className={`px-2 py-1 text-[11px] flex items-center justify-between ${palette.panelHeader}`}>
          <span>Make Selections</span>
          <span className="text-[10px] opacity-90">21 维度</span>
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
