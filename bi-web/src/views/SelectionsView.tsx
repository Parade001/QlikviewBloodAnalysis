import { useState } from 'react';
import { Search } from 'lucide-react';
import type {
  AssociativeItem,
  BiSkin,
  DimensionKey,
  SelectionState,
} from '../bi-core/types';
import { getAssociativeCellClass, getSkinPalette } from '../components/skinStyles';

interface SelectionsViewProps {
  state: SelectionState;
  skin: BiSkin;
  associativeMap: Record<DimensionKey, AssociativeItem[]>;
  onSelectValue: (dim: DimensionKey, value: string, isExcludedGray: boolean) => void;
  onSelectCompany: (company: 'ALL' | 'SMI' | 'FFI') => void;
}

const OPTION_FLAGS: Array<{ dim: DimensionKey; label: string }> = [
  { dim: 'power', label: 'Power' },
  { dim: 'powerPlus', label: 'Power Plus' },
  { dim: 'powerHeadrest', label: 'Power Headrest' },
  { dim: 'memoryPower', label: 'Memory Power' },
  { dim: 'power220v', label: 'Power 220V' },
  { dim: 'swivel', label: 'Swivel' },
  { dim: 'duckCommander', label: 'Duck Commander' },
  { dim: 'iRecliner', label: 'iRecliner' },
  { dim: 'socozi', label: 'SoCozi' },
  { dim: 'lumbar', label: 'Lumbar' },
  { dim: 'wirelessPower', label: 'Wireless Power' },
  { dim: 'nextLevel', label: 'NextLevel' },
  { dim: 'wirelessCharge', label: 'Wireless Charge' },
];

interface ListBoxProps {
  title: string;
  dim: DimensionKey;
  items: AssociativeItem[];
  skin: BiSkin;
  heightClass?: string;
  onSelect: (dim: DimensionKey, value: string, isExcludedGray: boolean) => void;
}

function AssociativeListBox({
  title,
  dim,
  items,
  skin,
  heightClass = 'h-48',
  onSelect,
}: ListBoxProps) {
  const palette = getSkinPalette(skin);
  const [query, setQuery] = useState('');

  const visible = query.trim()
    ? items.filter((i) => i.value.toLowerCase().includes(query.trim().toLowerCase()))
    : items;

  return (
    <div className={palette.panelBorder}>
      <div className={`px-2 py-1 text-[11px] flex items-center justify-between ${palette.panelHeader}`}>
        <span>{title}</span>
        <span className="tabular-nums opacity-90">{visible.length}</span>
      </div>
      <div className="relative border-b border-slate-200 bg-slate-50">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`筛选 ${title}...`}
          aria-label={`筛选 ${title}`}
          className="w-full bg-transparent py-1 pl-6 pr-2 text-[11px] focus:bg-white focus:outline-none"
        />
      </div>
      <div className={`${heightClass} overflow-y-auto divide-y divide-slate-100`}>
        {visible.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => onSelect(dim, item.value, item.state === 'excluded')}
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
    </div>
  );
}

export function SelectionsView({
  state,
  skin,
  associativeMap,
  onSelectValue,
  onSelectCompany,
}: SelectionsViewProps) {
  const palette = getSkinPalette(skin);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-2">
        <h1 className={`text-xl font-bold tracking-tight ${palette.headingText}`}>
          Selections — 多维绿-白-灰关联选择器
        </h1>
        <div className="text-xs text-slate-500">
          绿 = 已选置顶 · 白 = 关联可选 · 灰 = 冲突沉底（点击自动解除未锁定冲突）
        </div>
      </div>

      {/* 4-column grid faithfully mirroring selections.png */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 items-start">
        {/* Column 1: Customer Name, Rep Name, Director */}
        <div className="space-y-3">
          <AssociativeListBox
            title="Customer Name"
            dim="customer"
            items={associativeMap.customer ?? []}
            skin={skin}
            heightClass="h-56"
            onSelect={onSelectValue}
          />
          <AssociativeListBox
            title="Rep Name"
            dim="salesRep"
            items={associativeMap.salesRep ?? []}
            skin={skin}
            heightClass="h-36"
            onSelect={onSelectValue}
          />
          <AssociativeListBox
            title="Director (RSM)"
            dim="rsm"
            items={associativeMap.rsm ?? []}
            skin={skin}
            heightClass="h-28"
            onSelect={onSelectValue}
          />
        </div>

        {/* Column 2: Company, Product Type, Group, Style */}
        <div className="space-y-3">
          <div className={palette.panelBorder}>
            <div className={`px-2 py-1 text-[11px] ${palette.panelHeader}`}>Company</div>
            <div className="divide-y divide-slate-100">
              {(
                [
                  { code: 'SMI', label: 'Southern Motion' },
                  { code: 'FFI', label: 'Fusion' },
                ] as const
              ).map((co) => {
                const cellState =
                  state.company === co.code
                    ? 'selected'
                    : state.company === 'ALL'
                      ? 'possible'
                      : 'excluded';
                return (
                  <button
                    key={co.code}
                    type="button"
                    onClick={() =>
                      onSelectCompany(state.company === co.code ? 'ALL' : co.code)
                    }
                    className={`block w-full px-2.5 py-1.5 text-left text-xs transition-colors ${getAssociativeCellClass(
                      cellState,
                      skin,
                    )}`}
                  >
                    {co.label}
                  </button>
                );
              })}
            </div>
          </div>

          <AssociativeListBox
            title="Product Type"
            dim="productType"
            items={associativeMap.productType ?? []}
            skin={skin}
            heightClass="h-40"
            onSelect={onSelectValue}
          />
          <AssociativeListBox
            title="Group"
            dim="styleGroup"
            items={associativeMap.styleGroup ?? []}
            skin={skin}
            heightClass="h-36"
            onSelect={onSelectValue}
          />
          <AssociativeListBox
            title="Style"
            dim="style"
            items={associativeMap.style ?? []}
            skin={skin}
            heightClass="h-36"
            onSelect={onSelectValue}
          />
        </div>

        {/* Column 3: Cover Type, Covers, Options (13 Boolean Flags) */}
        <div className="space-y-3">
          <AssociativeListBox
            title="Cover Type"
            dim="coverType"
            items={associativeMap.coverType ?? []}
            skin={skin}
            heightClass="h-28"
            onSelect={onSelectValue}
          />
          <AssociativeListBox
            title="Covers"
            dim="covers"
            items={associativeMap.covers ?? []}
            skin={skin}
            heightClass="h-44"
            onSelect={onSelectValue}
          />

          {/* 13 Boolean Options Panel */}
          <div className={palette.panelBorder}>
            <div className={`px-2 py-1 text-[11px] flex items-center justify-between ${palette.panelHeader}`}>
              <span>Options (功能选配)</span>
              <span className="text-[10px] opacity-90">13 项</span>
            </div>
            <div className="divide-y divide-slate-100">
              {OPTION_FLAGS.map((opt) => {
                const selected = state.include[opt.dim]?.includes('Yes') ?? false;
                const items = associativeMap[opt.dim] ?? [];
                const yesItem = items.find((i) => i.value === 'Yes');
                const isExcluded = yesItem?.state === 'excluded';
                return (
                  <div
                    key={opt.dim}
                    className={`flex items-center justify-between px-2.5 py-1 text-[11px] ${
                      selected
                        ? 'bg-emerald-50 text-emerald-950 font-semibold'
                        : isExcluded
                          ? 'bg-slate-100 text-slate-400'
                          : 'bg-white text-slate-800'
                    }`}
                  >
                    <span>{opt.label}</span>
                    <button
                      type="button"
                      onClick={() => onSelectValue(opt.dim, 'Yes', isExcluded)}
                      aria-pressed={selected}
                      className={`px-2 py-0.5 text-[10px] border rounded transition-colors ${
                        selected
                          ? 'bg-[#22C55E] border-emerald-700 text-slate-950 font-semibold'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {selected ? 'Yes ✓' : 'Select'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Column 4: Cover Type Sub Cat, Collection, Ship State */}
        <div className="space-y-3">
          <AssociativeListBox
            title="Cover Type Sub Cat"
            dim="coverSubType"
            items={associativeMap.coverSubType ?? []}
            skin={skin}
            heightClass="h-44"
            onSelect={onSelectValue}
          />
          <AssociativeListBox
            title="Collection"
            dim="collection"
            items={associativeMap.collection ?? []}
            skin={skin}
            heightClass="h-44"
            onSelect={onSelectValue}
          />
          <AssociativeListBox
            title="Ship State"
            dim="shipState"
            items={associativeMap.shipState ?? []}
            skin={skin}
            heightClass="h-44"
            onSelect={onSelectValue}
          />
        </div>
      </div>
    </div>
  );
}
