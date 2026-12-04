import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownAZ, ArrowUpZA, Check, Filter, Search, X } from 'lucide-react';
import type { AssociativeColor, BiSkin } from '../bi-core/types';
import { useBiI18n } from '../bi-core/I18nContext';
import { getAssociativeCellClass } from './skinStyles';

export interface ColumnFilterOption {
  value: string;
  count: number;
  state: AssociativeColor;
}

export type ColumnSortDirection = 'asc' | 'desc' | null;

const INITIAL_OPTION_WINDOW = 100;
const OPTION_WINDOW_STEP = 200;
const EMPTY_OPTIONS: ColumnFilterOption[] = [];

interface ExcelColumnFilterHeaderProps {
  label: string;
  skin: BiSkin;
  /** Eager options list (optional when lazy getOptions is supplied) */
  options?: ColumnFilterOption[];
  /** Lazy options factory — invoked ONLY while the column filter popover is open */
  getOptions?: () => ColumnFilterOption[];
  /** Opaque token that invalidates lazy getOptions while the popover stays open */
  optionsVersion?: unknown;
  selectedValues: string[];
  sortDirection?: ColumnSortDirection;
  align?: 'left' | 'right' | 'center';
  isGlobalSynced?: boolean;
  onToggleValue: (value: string, isExcludedGray: boolean) => void;
  onSelectValues?: (values: string[]) => void;
  onClear: () => void;
  onSortChange?: (dir: ColumnSortDirection) => void;
}

export const ExcelColumnFilterHeader = memo(function ExcelColumnFilterHeader({
  label,
  skin,
  options,
  getOptions,
  optionsVersion,
  selectedValues,
  sortDirection = null,
  align = 'left',
  isGlobalSynced = false,
  onToggleValue,
  onSelectValues,
  onClear,
  onSortChange,
}: ExcelColumnFilterHeaderProps) {
  const { tx } = useBiI18n();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_OPTION_WINDOW);
  const [pos, setPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 248,
  });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const getOptionsRef = useRef(getOptions);
  getOptionsRef.current = getOptions;

  const activeCount = selectedValues.length;
  const isActive = activeCount > 0;

  const updatePopoverPosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popWidth = 256;
    const popMaxHeight = 360;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    let left = rect.left;
    if (left + popWidth > viewportW - 12) {
      left = Math.max(12, viewportW - popWidth - 12);
    }

    let top = rect.bottom + 3;
    if (top + popMaxHeight > viewportH - 12 && rect.top > popMaxHeight + 12) {
      top = Math.max(12, rect.top - popMaxHeight - 3);
    }

    setPos({ top, left, width: popWidth });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePopoverPosition();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);

    const handleOutsideMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    const handleWindowResizeOrScroll = (e: Event) => {
      if (e.type === 'scroll' && popoverRef.current?.contains(e.target as Node)) {
        return;
      }
      updatePopoverPosition();
    };

    document.addEventListener('mousedown', handleOutsideMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleWindowResizeOrScroll);
    window.addEventListener('scroll', handleWindowResizeOrScroll, true);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('mousedown', handleOutsideMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleWindowResizeOrScroll);
      window.removeEventListener('scroll', handleWindowResizeOrScroll, true);
    };
  }, [open]);

  // Compute distinct column options ONLY when popover is actually open
  const resolvedOptions = useMemo<ColumnFilterOption[]>(() => {
    if (!open) return EMPTY_OPTIONS;
    if (getOptionsRef.current) {
      return getOptionsRef.current();
    }
    return options ?? EMPTY_OPTIONS;
  }, [open, options, optionsVersion]);

  const filteredOptions = useMemo(() => {
    if (!open) return EMPTY_OPTIONS;
    const q = search.trim().toLowerCase();
    return q
      ? resolvedOptions.filter((o) => o.value.toLowerCase().includes(q))
      : resolvedOptions;
  }, [open, resolvedOptions, search]);

  const possibleCount = useMemo(() => {
    if (!open) return 0;
    let count = 0;
    for (let i = 0; i < resolvedOptions.length; i++) {
      if (resolvedOptions[i].state !== 'excluded') count++;
    }
    return count;
  }, [open, resolvedOptions]);

  const visibleOptions =
    filteredOptions.length > visibleLimit
      ? filteredOptions.slice(0, visibleLimit)
      : filteredOptions;
  const remainingOptions = filteredOptions.length - visibleOptions.length;

  const alignClass =
    align === 'right'
      ? 'justify-end'
      : align === 'center'
        ? 'justify-center'
        : 'justify-between';

  return (
    <div className="inline-flex w-full items-center">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          setSearch('');
          setVisibleLimit(INITIAL_OPTION_WINDOW);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={tx(
          `点击筛选 / 排序「${label}」${isGlobalSynced ? '（与全局 Selections 联动）' : ''}`,
          `Filter / Sort "${label}"${isGlobalSynced ? ' (Synced with global Selections)' : ''}`,
        )}
        className={`group flex w-full items-center gap-1 ${alignClass} rounded-xs px-1 py-0.5 text-left transition-colors ${
          isActive
            ? 'bg-emerald-100/90 text-emerald-950 font-semibold'
            : open
              ? 'bg-slate-200/80 text-slate-950'
              : 'hover:bg-slate-200/70 text-slate-900'
        }`}
      >
        <span className="truncate leading-tight">{label}</span>
        <span className="inline-flex items-center gap-0.5 shrink-0">
          {sortDirection === 'asc' && (
            <span className="text-[9px] font-bold text-blue-700" aria-label={tx('升序', 'Ascending')}>
              ↑
            </span>
          )}
          {sortDirection === 'desc' && (
            <span className="text-[9px] font-bold text-blue-700" aria-label={tx('降序', 'Descending')}>
              ↓
            </span>
          )}
          {isActive ? (
            <span className="inline-flex items-center gap-0.5 rounded-xs bg-emerald-600 px-1 py-px text-[9px] font-mono text-white leading-none">
              <Filter className="h-2.5 w-2.5" />
              {activeCount}
            </span>
          ) : (
            <span
              className={`text-[9px] leading-none transition-colors ${
                open ? 'text-slate-900' : 'text-slate-500 group-hover:text-slate-800'
              }`}
              aria-hidden="true"
            >
              ▼
            </span>
          )}
        </span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={tx(`${label} 表头筛选`, `${label} column filter`)}
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              width: pos.width,
              zIndex: 9999,
            }}
            className="rounded border border-slate-300 bg-white shadow-xl text-xs text-slate-800 select-none overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-100 px-2.5 py-1.5">
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 truncate">{label}</div>
                <div className="text-[10px] text-slate-500">
                  {isGlobalSynced
                    ? tx('全局联动筛选 · 绿/白/灰', 'Global Synced · Green/White/Gray')
                    : tx('表头列筛选 · 类 Excel', 'Excel-style Column Filter')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={tx('关闭筛选框', 'Close filter popover')}
                className="rounded p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Search Input */}
            <div className="p-2 border-b border-slate-200 bg-slate-50/70">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setVisibleLimit(INITIAL_OPTION_WINDOW);
                  }}
                  placeholder={tx(`搜索 ${label}...`, `Search ${label}...`)}
                  aria-label={tx(`搜索 ${label}`, `Search ${label}`)}
                  className="w-full rounded border border-slate-300 bg-white py-1 pl-7 pr-6 text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setVisibleLimit(INITIAL_OPTION_WINDOW);
                    }}
                    aria-label={tx('清空搜索词', 'Clear search')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {/* Sort & Quick Actions */}
              <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px]">
                <div className="inline-flex items-center gap-1">
                  {onSortChange && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onSortChange(sortDirection === 'asc' ? null : 'asc')
                        }
                        className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 transition-colors ${
                          sortDirection === 'asc'
                            ? 'border-blue-600 bg-blue-50 text-blue-800 font-semibold'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <ArrowDownAZ className="h-3 w-3" />
                        {tx('升序', 'Asc')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSortChange(sortDirection === 'desc' ? null : 'desc')
                        }
                        className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 transition-colors ${
                          sortDirection === 'desc'
                            ? 'border-blue-600 bg-blue-50 text-blue-800 font-semibold'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <ArrowUpZA className="h-3 w-3" />
                        {tx('降序', 'Desc')}
                      </button>
                    </>
                  )}
                </div>

                <div className="inline-flex items-center gap-1.5">
                  {onSelectValues && search.trim().length > 0 && filteredOptions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectValues(filteredOptions.map((o) => o.value));
                      }}
                      className="text-blue-700 hover:underline font-medium"
                    >
                      {tx('全选命中', 'Select Matches')}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!isActive}
                    onClick={() => {
                      onClear();
                    }}
                    className="text-red-700 hover:underline disabled:text-slate-300 disabled:no-underline font-medium"
                  >
                    {tx('清除筛选', 'Clear')}
                  </button>
                </div>
              </div>
            </div>

            {/* Distinct Values List */}
            <div
              role="listbox"
              aria-multiselectable="true"
              className="max-h-56 overflow-y-auto divide-y divide-slate-100 bg-white"
            >
              {visibleOptions.map((opt) => {
                const isSelected = opt.state === 'selected';
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => onToggleValue(opt.value, opt.state === 'excluded')}
                    className={`flex w-full items-center justify-between gap-2 px-2.5 py-1 text-left text-[11px] transition-colors ${getAssociativeCellClass(
                      opt.state,
                      skin,
                    )}`}
                    title={opt.value}
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0 flex-1">
                      <span
                        className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-xs border ${
                          isSelected
                            ? 'border-emerald-800 bg-emerald-700 text-white'
                            : 'border-slate-300 bg-white/90 text-transparent'
                        }`}
                      >
                        <Check className="h-2.5 w-2.5" />
                      </span>
                      <span className="truncate">{opt.value || tx('(空白)', '(Blank)')}</span>
                    </span>
                    <span className="font-mono text-[10px] opacity-70 tabular-nums shrink-0">
                      {opt.count}
                    </span>
                  </button>
                );
              })}

              {remainingOptions > 0 && (
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + OPTION_WINDOW_STEP)}
                  className="block w-full bg-slate-50 px-2.5 py-1.5 text-center text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                >
                  {tx(
                    `加载更多 (+${Math.min(OPTION_WINDOW_STEP, remainingOptions)}，剩余 ${remainingOptions})`,
                    `Show more (+${Math.min(OPTION_WINDOW_STEP, remainingOptions)}, ${remainingOptions} left)`,
                  )}
                </button>
              )}

              {filteredOptions.length === 0 && (
                <div className="px-3 py-5 text-center text-[11px] text-slate-400">
                  {tx('无匹配值', 'No matching values')}
                </div>
              )}
            </div>

            {/* Footer Status */}
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] text-slate-500 tabular-nums">
              <span>
                {tx('已选', 'Selected')} <strong className="text-slate-800">{activeCount}</strong> ·{' '}
                {tx('可选', 'Possible')}{' '}
                <strong className="text-slate-800">{possibleCount}</strong> / {resolvedOptions.length}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-slate-700"
              >
                {tx('完成', 'Done')}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
});
