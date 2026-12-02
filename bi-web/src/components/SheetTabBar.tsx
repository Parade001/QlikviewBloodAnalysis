import type { BiSkin, BiTabId } from '../bi-core/types';
import { getSkinPalette } from './skinStyles';

interface SheetTabBarProps {
  activeSheet: BiTabId;
  allowedTabs: BiTabId[];
  skin: BiSkin;
  hasActiveFilters: boolean;
  onSelectSheet: (tab: BiTabId) => void;
}

const TAB_CATALOG: Array<{ id: BiTabId; label: string; showFilterIndicator?: boolean }> = [
  { id: 'how-to', label: 'How To' },
  { id: 'selections', label: 'Selections', showFilterIndicator: true },
  { id: 'sales', label: 'Sales', showFilterIndicator: true },
  { id: 'fiscal-sales', label: 'Fiscal Sales', showFilterIndicator: true },
  { id: 'open-orders', label: 'Open Orders', showFilterIndicator: true },
  { id: 'invoice-search', label: 'Invoice Search', showFilterIndicator: true },
  { id: 'my-reports', label: 'My Reports', showFilterIndicator: true },
  { id: 'master-data', label: 'Master Data (Admin)' },
];

export function SheetTabBar({
  activeSheet,
  allowedTabs,
  skin,
  hasActiveFilters,
  onSelectSheet,
}: SheetTabBarProps) {
  const palette = getSkinPalette(skin);
  const visibleTabs = TAB_CATALOG.filter((tab) => allowedTabs.includes(tab.id));

  return (
    <nav
      aria-label="BI 主页签导航"
      className="flex items-end gap-1 overflow-x-auto bg-slate-100 border-b border-slate-300 px-3 pt-1.5"
    >
      {visibleTabs.map((tab) => {
        const active = tab.id === activeSheet;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelectSheet(tab.id)}
            className={`inline-flex items-center gap-1.5 rounded-t px-3 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 -mb-px ${
              active ? palette.tabActive : palette.tabIdle
            }`}
          >
            <span>{tab.label}</span>
            {tab.showFilterIndicator && hasActiveFilters && (
              <span
                className="inline-block h-2 w-2 bg-[#22C55E]"
                title="已应用筛选条件"
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
    </nav>
  );
}
