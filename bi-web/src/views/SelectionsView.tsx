import { memo, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type {
  AssociativeItem,
  BiSkin,
  CanvasContextBridge,
  DimensionKey,
  SelectValueOptions,
  SelectionState,
} from '../bi-core/types';
import type { CanvasLayoutMap, CanvasPanelTemplate } from '../bi-core/canvasLayoutEngine';
import { useBiI18n } from '../bi-core/I18nContext';
import { FreeformCanvas, type FreeformPanelDef } from '../components/FreeformCanvas';
import { getAssociativeCellClass, getSkinPalette } from '../components/skinStyles';

interface SelectionsViewProps {
  state: SelectionState;
  skin: BiSkin;
  associativeMap: Record<DimensionKey, AssociativeItem[]>;
  persistedLayout?: unknown;
  onPersistLayout?: (sheetId: string, layout: CanvasLayoutMap) => void;
  onSelectValue: (
    dim: DimensionKey,
    value: string,
    isExcludedGray: boolean,
    options?: SelectValueOptions,
  ) => void;
  onSelectCompany: (company: 'ALL' | 'SMI' | 'FFI') => void;
  contextBridge?: CanvasContextBridge;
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

const SELECTIONS_TEMPLATES: CanvasPanelTemplate[] = [
  // Col 1
  { id: 'sel-customer', x: 0, y: 0, w: 336, h: 276, minW: 200, minH: 140, zIndex: 1 },
  { id: 'sel-rep', x: 0, y: 286, w: 336, h: 196, minW: 200, minH: 120, zIndex: 2 },
  { id: 'sel-rsm', x: 0, y: 492, w: 336, h: 148, minW: 200, minH: 100, zIndex: 3 },
  // Col 2
  { id: 'sel-company', x: 348, y: 0, w: 336, h: 96, minW: 190, minH: 88, zIndex: 4 },
  { id: 'sel-prod-type', x: 348, y: 106, w: 336, h: 168, minW: 190, minH: 120, zIndex: 5 },
  { id: 'sel-group', x: 348, y: 284, w: 336, h: 170, minW: 190, minH: 120, zIndex: 6 },
  { id: 'sel-style', x: 348, y: 464, w: 336, h: 176, minW: 190, minH: 120, zIndex: 7 },
  // Col 3
  { id: 'sel-cover-type', x: 696, y: 0, w: 336, h: 144, minW: 190, minH: 110, zIndex: 8 },
  { id: 'sel-covers', x: 696, y: 154, w: 336, h: 204, minW: 190, minH: 130, zIndex: 9 },
  { id: 'sel-options', x: 696, y: 368, w: 336, h: 272, minW: 210, minH: 160, zIndex: 10 },
  // Col 4
  { id: 'sel-cover-sub', x: 1044, y: 0, w: 336, h: 204, minW: 190, minH: 130, zIndex: 11 },
  { id: 'sel-collection', x: 1044, y: 214, w: 336, h: 206, minW: 190, minH: 130, zIndex: 12 },
  { id: 'sel-state', x: 1044, y: 430, w: 336, h: 210, minW: 190, minH: 130, zIndex: 13 },
];

const LISTBOX_INITIAL_LIMIT = 100;
const LISTBOX_LIMIT_STEP = 200;

const ListBoxBody = memo(function ListBoxBody({
  title,
  dim,
  items,
  skin,
  onSelect,
}: {
  title: string;
  dim: DimensionKey;
  items: AssociativeItem[];
  skin: BiSkin;
  onSelect: (
    dim: DimensionKey,
    value: string,
    isExcludedGray: boolean,
    options?: SelectValueOptions,
  ) => void;
}) {
  const [query, setQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(LISTBOX_INITIAL_LIMIT);
  const { tx } = useBiI18n();
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => i.value.toLowerCase().includes(q));
  }, [items, query]);
  const sliced = visible.length > visibleLimit ? visible.slice(0, visibleLimit) : visible;
  const remaining = visible.length - sliced.length;

  return (
    <div className="flex flex-col h-full">
      <div className="relative border-b border-slate-200 bg-slate-50 shrink-0">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVisibleLimit(LISTBOX_INITIAL_LIMIT);
          }}
          placeholder={tx(`筛选 ${title}...`, `Filter ${title}...`)}
          aria-label={tx(`筛选 ${title}`, `Filter ${title}`)}
          className="w-full bg-transparent py-1 pl-6 pr-2 text-[11px] focus:bg-white focus:outline-none"
        />
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100">
        {sliced.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={(e) =>
              onSelect(dim, item.value, item.state === 'excluded', {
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
        {remaining > 0 && (
          <button
            type="button"
            onClick={() => setVisibleLimit((n) => n + LISTBOX_LIMIT_STEP)}
            className="block w-full bg-slate-50 px-2 py-1.5 text-center text-[11px] font-medium text-blue-700 hover:bg-blue-50"
          >
            {tx(
              `加载更多 (+${Math.min(LISTBOX_LIMIT_STEP, remaining)}，剩余 ${remaining})`,
              `Show more (+${Math.min(LISTBOX_LIMIT_STEP, remaining)}, ${remaining} left)`,
            )}
          </button>
        )}
      </div>
    </div>
  );
});

function SelectionsViewImpl({
  state,
  skin,
  associativeMap,
  persistedLayout,
  onPersistLayout,
  onSelectValue,
  onSelectCompany,
  contextBridge,
}: SelectionsViewProps) {
  const palette = getSkinPalette(skin);
  const { tx } = useBiI18n();

  const canvasPanels = useMemo<FreeformPanelDef[]>(() => {
    const makeListPanel = (
      id: string,
      title: string,
      dim: DimensionKey,
      hierarchyNote?: string,
    ): FreeformPanelDef => {
      const items = associativeMap[dim] ?? [];
      let possibleCount = 0;
      for (let i = 0; i < items.length; i++) {
        if (items[i].state !== 'excluded') possibleCount++;
      }
      return {
        id,
        title,
        headerRight: (
          <span className="text-[10px] opacity-90 tabular-nums whitespace-nowrap">
            {hierarchyNote ? `${hierarchyNote} · ` : ''}
            {possibleCount}/{items.length}
          </span>
        ),
        content: (
          <ListBoxBody
            title={title}
            dim={dim}
            items={items}
            skin={skin}
            onSelect={onSelectValue}
          />
        ),
      };
    };

    return [
      makeListPanel('sel-customer', 'Customer Name', 'customer', tx('子级: Rep', 'Child of: Rep')),
      makeListPanel('sel-rep', 'Rep Name', 'salesRep', tx('子级: RSM', 'Child of: RSM')),
      makeListPanel('sel-rsm', 'Director (RSM)', 'rsm', tx('父级', 'Parent')),
    {
      id: 'sel-company',
      title: 'Company',
      headerRight: <span className="text-[10px] opacity-90">{tx('根父级', 'Root')}</span>,
      content: (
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
                onClick={() => onSelectCompany(state.company === co.code ? 'ALL' : co.code)}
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
      ),
    },
    makeListPanel('sel-prod-type', 'Product Type', 'productType', tx('子级: Company', 'Child of: Company')),
    makeListPanel('sel-group', 'Group', 'styleGroup', tx('子级: Prod', 'Child of: Prod')),
    makeListPanel('sel-style', 'Style', 'style', tx('子级: Collection', 'Child of: Collection')),
    makeListPanel('sel-cover-type', 'Cover Type', 'coverType', tx('父级', 'Parent')),
    makeListPanel('sel-covers', 'Covers', 'covers', tx('子级: Sub Cat', 'Child of: Sub Cat')),
    {
      id: 'sel-options',
      title: tx('Options (功能选配)', 'Options'),
      headerRight: <span className="text-[10px] opacity-90">{tx('13 项', '13 items')}</span>,
      content: (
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
      ),
    },
      makeListPanel('sel-cover-sub', 'Cover Type Sub Cat', 'coverSubType', tx('子级: Cover', 'Child of: Cover')),
      makeListPanel('sel-collection', 'Collection', 'collection', tx('子级: Group', 'Child of: Group')),
      makeListPanel('sel-state', 'Ship State', 'shipState', tx('父级: 区域', 'Parent: Region')),
    ];
  }, [associativeMap, state.company, state.include, skin, tx, onSelectValue, onSelectCompany]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-2">
        <h1 className={`text-xl font-bold tracking-tight ${palette.headingText}`}>
          {tx('Selections — 多维绿-白-灰关联选择器', 'Selections — Associative Multi-Dimension Selector')}
        </h1>
        <div className="text-xs text-slate-500">
          {tx(
            '绿 = 已选置顶 · 白 = 关联可选 · 灰 = 冲突沉底（切换父级自动核对并裁剪不兼容子级集合）',
            'Green = Selected (pinned) · White = Possible · Gray = Excluded (changing a parent automatically prunes incompatible child selections)',
          )}
        </div>
      </div>

      <FreeformCanvas
        sheetId="selections"
        skin={skin}
        templates={SELECTIONS_TEMPLATES}
        panels={canvasPanels}
        persistedLayout={persistedLayout}
        onPersistLayout={onPersistLayout}
        baseWidth={1380}
        minHeight={656}
        contextBridge={contextBridge}
      />
    </div>
  );
}

export const SelectionsView = memo(SelectionsViewImpl, (prev, next) => {
  return (
    prev.state.company === next.state.company &&
    prev.state.include === next.state.include &&
    prev.skin === next.skin &&
    prev.associativeMap === next.associativeMap &&
    prev.persistedLayout === next.persistedLayout &&
    prev.onPersistLayout === next.onPersistLayout &&
    prev.onSelectValue === next.onSelectValue &&
    prev.onSelectCompany === next.onSelectCompany &&
    prev.contextBridge === next.contextBridge
  );
});
