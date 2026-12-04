import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  BarChart3,
  BookmarkMinus,
  BookmarkPlus,
  Check,
  ChevronRight,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Filter,
  FolderArchive,
  Info,
  LineChart,
  Lock,
  Mail,
  MessageSquarePlus,
  Minimize2,
  PieChart,
  Pin,
  PinOff,
  Printer,
  RotateCcw,
  Save,
  SlidersHorizontal,
  StickyNote,
  Table2,
  Trash2,
  Undo2,
  Unlock,
} from 'lucide-react';
import type { FastChangeVizType } from '../bi-core/types';

export interface QlikContextMenuAction {
  id: string;
  label: string;
  subLabel?: string;
  shortcut?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  checked?: boolean;
  danger?: boolean;
  dividerAfter?: boolean;
  onClick?: () => void;
  children?: QlikContextMenuAction[];
}

export interface QlikContextMenuProps {
  x: number;
  y: number;
  title?: string;
  items: QlikContextMenuAction[];
  onClose: () => void;
}

const FAST_CHANGE_META: Record<
  FastChangeVizType,
  { label: string; icon: React.ReactNode }
> = {
  table: { label: 'Straight Table (明细表)', icon: <Table2 className="h-3.5 w-3.5" /> },
  pivot: { label: 'Pivot Table (透视表)', icon: <Table2 className="h-3.5 w-3.5" /> },
  bar: { label: 'Bar Chart (柱状图)', icon: <BarChart3 className="h-3.5 w-3.5" /> },
  line: { label: 'Line Chart (折线图)', icon: <LineChart className="h-3.5 w-3.5" /> },
  pie: { label: 'Pie Chart (饼图)', icon: <PieChart className="h-3.5 w-3.5" /> },
};

export function buildCanvasContextMenuItems(opts: {
  canGoBack: boolean;
  canUndoLayout: boolean;
  hasClearState: boolean;
  hasActiveSelections: boolean;
  hasLockedSelections: boolean;
  showNotes: boolean;
  onProperties: () => void;
  onClear: () => void;
  onClearAllSelections: () => void;
  onSetClearState: () => void;
  onResetClearState: () => void;
  onBack: () => void;
  onUndoLayout: () => void;
  onLockAll: () => void;
  onUnlockAll: () => void;
  onSelections: () => void;
  onToggleNotes: () => void;
  onRepository: () => void;
  onAddBookmark: () => void;
  onRemoveBookmark: () => void;
  onMailBookmarkLink: () => void;
  onSupportInfo: () => void;
}): QlikContextMenuAction[] {
  return [
    {
      id: 'properties',
      label: 'Properties',
      subLabel: '工作表属性',
      icon: <SlidersHorizontal className="h-3.5 w-3.5" />,
      onClick: opts.onProperties,
      dividerAfter: true,
    },
    {
      id: 'clear',
      label: 'Clear',
      subLabel: opts.hasClearState ? '恢复基准' : '清除未锁定',
      shortcut: 'Ctrl+Shift+C',
      icon: <Eraser className="h-3.5 w-3.5" />,
      onClick: opts.onClear,
    },
    {
      id: 'clear-all',
      label: 'Clear All Selections',
      subLabel: '强制清空含锁定',
      icon: <Trash2 className="h-3.5 w-3.5" />,
      danger: true,
      onClick: opts.onClearAllSelections,
    },
    {
      id: 'set-clear-state',
      label: 'Set Clear State',
      subLabel: '设为清除基准',
      icon: <Save className="h-3.5 w-3.5" />,
      onClick: opts.onSetClearState,
    },
    {
      id: 'reset-clear-state',
      label: 'Reset Clear State',
      subLabel: '重置基准',
      icon: <RotateCcw className="h-3.5 w-3.5" />,
      disabled: !opts.hasClearState,
      onClick: opts.onResetClearState,
    },
    {
      id: 'back',
      label: 'Back',
      shortcut: 'Shift+←',
      icon: <ArrowLeft className="h-3.5 w-3.5" />,
      disabled: !opts.canGoBack,
      onClick: opts.onBack,
    },
    {
      id: 'undo-layout',
      label: 'Undo Layout',
      subLabel: '撤销布局',
      icon: <Undo2 className="h-3.5 w-3.5" />,
      disabled: !opts.canUndoLayout,
      onClick: opts.onUndoLayout,
      dividerAfter: true,
    },
    {
      id: 'lock-all',
      label: 'Lock All Selections',
      icon: <Lock className="h-3.5 w-3.5" />,
      disabled: !opts.hasActiveSelections,
      onClick: opts.onLockAll,
    },
    {
      id: 'unlock-all',
      label: 'Unlock All Selections',
      icon: <Unlock className="h-3.5 w-3.5" />,
      disabled: !opts.hasLockedSelections,
      onClick: opts.onUnlockAll,
    },
    {
      id: 'selections',
      label: 'Selections',
      subLabel: '当前筛选器',
      icon: <Filter className="h-3.5 w-3.5" />,
      onClick: opts.onSelections,
      dividerAfter: true,
    },
    {
      id: 'toggle-notes',
      label: 'Show/Hide Notes',
      subLabel: opts.showNotes ? '已显示' : '已隐藏',
      checked: opts.showNotes,
      icon: opts.showNotes ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />,
      onClick: opts.onToggleNotes,
    },
    {
      id: 'repository',
      label: 'Repository',
      subLabel: '工作区资源库',
      icon: <FolderArchive className="h-3.5 w-3.5" />,
      onClick: opts.onRepository,
    },
    {
      id: 'add-bookmark',
      label: 'Add Bookmark',
      subLabel: '添加书签',
      icon: <BookmarkPlus className="h-3.5 w-3.5" />,
      onClick: opts.onAddBookmark,
    },
    {
      id: 'remove-bookmark',
      label: 'Remove Bookmark',
      subLabel: '删除书签',
      icon: <BookmarkMinus className="h-3.5 w-3.5" />,
      onClick: opts.onRemoveBookmark,
    },
    {
      id: 'mail-bookmark',
      label: 'Mail with Bookmark as a Link',
      subLabel: '分享链接',
      icon: <Mail className="h-3.5 w-3.5" />,
      onClick: opts.onMailBookmarkLink,
      dividerAfter: true,
    },
    {
      id: 'support-info',
      label: 'Document Support Information',
      subLabel: '系统诊断',
      icon: <Info className="h-3.5 w-3.5" />,
      onClick: opts.onSupportInfo,
    },
  ];
}

export function buildObjectContextMenuItems(opts: {
  noteCount: number;
  detachable: boolean;
  isDetached: boolean;
  isMinimized: boolean;
  canExportExcel: boolean;
  canExportCsvOrImage: boolean;
  exportLabel?: string;
  fastChange?: {
    currentType: FastChangeVizType;
    allowedTypes: FastChangeVizType[];
    onChange: (next: FastChangeVizType) => void;
  };
  onAddNote: () => void;
  onViewNotes: () => void;
  onToggleDetach: () => void;
  onClearAllSelections: () => void;
  onPrint: () => void;
  onSendToExcel: () => void;
  onExport: () => void;
  onMinimize: () => void;
}): QlikContextMenuAction[] {
  const fastChangeChildren: QlikContextMenuAction[] = opts.fastChange
    ? opts.fastChange.allowedTypes.map((vizType) => ({
        id: `fast-change-${vizType}`,
        label: FAST_CHANGE_META[vizType].label,
        icon: FAST_CHANGE_META[vizType].icon,
        checked: opts.fastChange?.currentType === vizType,
        onClick: () => opts.fastChange?.onChange(vizType),
      }))
    : [];

  return [
    {
      id: 'notes',
      label: 'Notes',
      subLabel: opts.noteCount > 0 ? `${opts.noteCount} 条` : undefined,
      icon: <StickyNote className="h-3.5 w-3.5" />,
      children: [
        {
          id: 'notes-add',
          label: 'Add Note (添加批注)',
          icon: <MessageSquarePlus className="h-3.5 w-3.5" />,
          onClick: opts.onAddNote,
        },
        {
          id: 'notes-view',
          label: `View Notes (${opts.noteCount})`,
          icon: <StickyNote className="h-3.5 w-3.5" />,
          onClick: opts.onViewNotes,
        },
      ],
    },
    {
      id: 'detach',
      label: opts.isDetached ? 'Attach' : 'Detach',
      subLabel: opts.isDetached ? '恢复联动' : '冻结对比',
      icon: opts.isDetached ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />,
      disabled: !opts.detachable,
      onClick: opts.onToggleDetach,
    },
    {
      id: 'clear-all-obj',
      label: 'Clear All Selections',
      subLabel: '强制清空',
      icon: <Trash2 className="h-3.5 w-3.5" />,
      danger: true,
      onClick: opts.onClearAllSelections,
      dividerAfter: true,
    },
    {
      id: 'print',
      label: 'Print',
      subLabel: '单卡片打印',
      icon: <Printer className="h-3.5 w-3.5" />,
      onClick: opts.onPrint,
    },
    {
      id: 'send-to-excel',
      label: 'Send to Excel',
      subLabel: '.xlsx',
      icon: <FileSpreadsheet className="h-3.5 w-3.5" />,
      disabled: !opts.canExportExcel,
      onClick: opts.onSendToExcel,
    },
    {
      id: 'export',
      label: 'Export',
      subLabel: opts.exportLabel ?? 'CSV / PNG',
      icon: <Download className="h-3.5 w-3.5" />,
      disabled: !opts.canExportCsvOrImage,
      onClick: opts.onExport,
      dividerAfter: true,
    },
    {
      id: 'fast-change',
      label: 'Fast Change',
      subLabel: opts.fastChange ? '切换视图' : '仅图表/汇总',
      icon: <BarChart3 className="h-3.5 w-3.5" />,
      disabled: !opts.fastChange || fastChangeChildren.length === 0,
      children: fastChangeChildren.length > 0 ? fastChangeChildren : undefined,
    },
    {
      id: 'minimize',
      label: opts.isMinimized ? 'Restore' : 'Minimize',
      subLabel: opts.isMinimized ? '展开卡片' : '折叠最小化',
      icon: <Minimize2 className="h-3.5 w-3.5" />,
      onClick: opts.onMinimize,
    },
  ];
}

export const QlikContextMenu: React.FC<QlikContextMenuProps> = ({
  x,
  y,
  title,
  items,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [openSubmenuId, setOpenSubmenuId] = useState<string | null>(null);
  const [flipSubmenuLeft, setFlipSubmenuLeft] = useState(false);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 8;

    let left = x;
    let top = y;
    if (left + rect.width + pad > vw) {
      left = Math.max(pad, vw - rect.width - pad);
    }
    if (top + rect.height + pad > vh) {
      top = Math.max(pad, vh - rect.height - pad);
    }
    setPos({ left, top });
    setFlipSubmenuLeft(left + rect.width + 220 > vw);
  }, [x, y, items.length]);

  useEffect(() => {
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const handleWindowBlur = () => onClose();

    window.addEventListener('mousedown', handleMouseDown, true);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown, true);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [onClose]);

  const menuEl = (
    <div
      ref={menuRef}
      role="menu"
      data-testid="qlik-context-menu"
      style={{ left: pos.left, top: pos.top, zIndex: 10000 }}
      className="fixed min-w-[248px] max-w-[300px] select-none rounded-md border border-slate-300 bg-white py-1 text-[12px] text-slate-800 shadow-[0_12px_32px_rgba(15,23,42,0.22)]"
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {title && (
        <div className="border-b border-slate-100 bg-slate-50/90 px-3 py-1.5 text-[10.5px] font-semibold tracking-wide text-slate-500">
          {title}
        </div>
      )}

      {items.map((item) => {
        const hasChildren = Boolean(item.children && item.children.length > 0);
        const isSubOpen = hasChildren && openSubmenuId === item.id;

        return (
          <React.Fragment key={item.id}>
            <div
              className="relative"
              onMouseEnter={() => {
                if (hasChildren && !item.disabled) {
                  setOpenSubmenuId(item.id);
                } else {
                  setOpenSubmenuId(null);
                }
              }}
            >
              <button
                type="button"
                role="menuitem"
                data-menu-id={item.id}
                disabled={item.disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  if (item.disabled) return;
                  if (hasChildren) {
                    setOpenSubmenuId((prev) => (prev === item.id ? null : item.id));
                    return;
                  }
                  onClose();
                  item.onClick?.();
                }}
                className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-colors ${
                  item.disabled
                    ? 'cursor-not-allowed text-slate-300'
                    : item.danger
                      ? 'text-rose-700 hover:bg-rose-50'
                      : 'text-slate-800 hover:bg-[#edf4ff] hover:text-[#1d4ed8]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center ${
                      item.disabled
                        ? 'text-slate-300'
                        : item.danger
                          ? 'text-rose-600'
                          : 'text-slate-500'
                    }`}
                  >
                    {item.icon}
                  </span>
                  <span className="truncate font-medium">{item.label}</span>
                  {item.checked && (
                    <Check className="h-3 w-3 shrink-0 text-emerald-600" />
                  )}
                </span>

                <span className="flex shrink-0 items-center gap-1.5 text-[10px] text-slate-400">
                  {item.shortcut ? (
                    <span className="font-mono text-[10px] text-slate-400">{item.shortcut}</span>
                  ) : item.subLabel ? (
                    <span>{item.subLabel}</span>
                  ) : null}
                  {hasChildren && <ChevronRight className="h-3 w-3 text-slate-400" />}
                </span>
              </button>

              {isSubOpen && item.children && (
                <div
                  role="menu"
                  data-testid={`qlik-submenu-${item.id}`}
                  className={`absolute top-0 z-10 min-w-[196px] rounded-md border border-slate-300 bg-white py-1 shadow-[0_10px_28px_rgba(15,23,42,0.2)] ${
                    flipSubmenuLeft ? 'right-full mr-1' : 'left-full ml-1'
                  }`}
                >
                  {item.children.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      role="menuitem"
                      data-menu-id={sub.id}
                      disabled={sub.disabled}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (sub.disabled) return;
                        onClose();
                        sub.onClick?.();
                      }}
                      className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[12px] transition-colors ${
                        sub.disabled
                          ? 'cursor-not-allowed text-slate-300'
                          : 'text-slate-800 hover:bg-[#edf4ff] hover:text-[#1d4ed8]'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center text-slate-500">
                          {sub.icon}
                        </span>
                        <span className="truncate">{sub.label}</span>
                      </span>
                      {sub.checked && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {item.dividerAfter && <div className="my-1 border-t border-slate-200/80" />}
          </React.Fragment>
        );
      })}
    </div>
  );

  return createPortal(menuEl, document.body);
};
