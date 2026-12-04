import { memo } from 'react';
import type { BiSkin, BiTabId } from '../bi-core/types';
import { getSheetTabLabel } from '../bi-core/i18n';
import { useBiI18n } from '../bi-core/I18nContext';
import { getSkinPalette } from './skinStyles';

interface SheetTabBarProps {
  activeSheet: BiTabId;
  allowedTabs: BiTabId[];
  skin: BiSkin;
  hasActiveFilters: boolean;
  onSelectSheet: (tab: BiTabId) => void;
}

const TAB_CATALOG: Array<{ id: BiTabId; showFilterIndicator?: boolean }> = [
  { id: 'how-to' },
  { id: 'selections', showFilterIndicator: true },
  { id: 'sales', showFilterIndicator: true },
  { id: 'fiscal-sales', showFilterIndicator: true },
  { id: 'open-orders', showFilterIndicator: true },
  { id: 'invoice-search', showFilterIndicator: true },
  { id: 'my-reports', showFilterIndicator: true },
  { id: 'master-data' },
];

export const SheetTabBar = memo(function SheetTabBar({
  activeSheet,
  allowedTabs,
  skin,
  hasActiveFilters,
  onSelectSheet,
}: SheetTabBarProps) {
  const { locale, tx } = useBiI18n();
  const palette = getSkinPalette(skin);
  const visibleTabs = TAB_CATALOG.filter((tab) => allowedTabs.includes(tab.id));

  return (
    <nav
      aria-label={tx('BI 主页签导航', 'BI Main Sheet Navigation')}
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
            <span>{getSheetTabLabel(tab.id, locale)}</span>
            {tab.showFilterIndicator && hasActiveFilters && (
              <span
                className="inline-block h-2 w-2 bg-[#22C55E]"
                title={tx('已应用筛选条件', 'Active filters applied')}
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
    </nav>
  );
});
