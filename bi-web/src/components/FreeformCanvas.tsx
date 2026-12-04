import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  ArrowDownToLine,
  GripHorizontal,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  Pin,
  RotateCcw,
  StickyNote,
  Undo2,
  Unlock,
} from 'lucide-react';
import type {
  BiSkin,
  CanvasContextBridge,
  PanelContextCapabilities,
} from '../bi-core/types';
import {
  bringPanelToFront,
  buildScaledDefaultLayout,
  cascadePanels,
  cloneCanvasLayout,
  computeAnchoredDockRect,
  computeCanvasHeight,
  isLayoutCompatible,
  mergePersistedLayout,
  movePanel,
  popLayoutHistory,
  pushLayoutHistory,
  resizePanel,
  resizePanelBounds,
  sendPanelToBack,
  togglePanelMaximized,
  togglePanelMinimized,
  type CanvasLayoutMap,
  type CanvasPanelTemplate,
} from '../bi-core/canvasLayoutEngine';
import { exportPanelChartPng, printPanelById } from '../bi-core/exportHelpers';
import {
  QlikContextMenu,
  buildCanvasContextMenuItems,
  buildObjectContextMenuItems,
} from './QlikContextMenu';
import { getSkinPalette } from './skinStyles';
import { useBiI18n } from '../bi-core/I18nContext';

export interface FreeformPanelDef {
  id: string;
  title: string;
  /** 'panel' = standard titled window card; 'button-tile' = compact draggable/foldable/resizable action button */
  variant?: 'panel' | 'button-tile';
  /** Optional icon rendered inside button-tile (especially visible when folded into compact chip) */
  tileIcon?: ReactNode;
  /** Style classes applied to button-tile container (e.g. active/idle skin colors) */
  tileClassName?: string;
  /** Click action fired on button-tile when pointer didn't drag */
  onTileClick?: () => void;
  headerRight?: ReactNode;
  content: ReactNode;
  /** Optional class override for content container */
  bodyClassName?: string;
  /** Optional QlikView object-level right-click menu capabilities (Detach, Export, Fast Change) */
  contextCapabilities?: PanelContextCapabilities;
}

export interface FreeformAnchoredDock {
  anchorPanelId: string;
  height?: number;
  gapY?: number;
  minWidth?: number;
  maxWidth?: number;
  content: ReactNode;
}

interface FreeformCanvasProps {
  sheetId: string;
  skin: BiSkin;
  templates: CanvasPanelTemplate[];
  panels: FreeformPanelDef[];
  persistedLayout?: unknown;
  onPersistLayout?: (sheetId: string, layout: CanvasLayoutMap) => void;
  baseWidth?: number;
  minHeight?: number;
  anchoredDock?: FreeformAnchoredDock;
  contextBridge?: CanvasContextBridge;
}

type ContextMenuTarget =
  | { kind: 'canvas'; x: number; y: number }
  | { kind: 'object'; x: number; y: number; panelId: string };

interface CanvasContextMenuHostHandle {
  open: (target: ContextMenuTarget) => void;
  close: () => void;
}

interface CanvasContextMenuHostProps {
  sheetId: string;
  locked: boolean;
  gridSnap: boolean;
  layoutHistoryCount: number;
  panels: FreeformPanelDef[];
  layout: CanvasLayoutMap;
  noteCountsByPanel: Map<string, number>;
  contextBridge?: CanvasContextBridge;
  onToggleLock: () => void;
  onToggleGridSnap: () => void;
  onResetLayout: () => void;
  onCascadeLayout: () => void;
  onUndoLayout: () => void;
  onMinimizePanel: (panelId: string) => void;
}

/**
 * Isolated context-menu state host: opening, switching, hovering, or closing the QlikView
 * right-click menu re-renders ONLY this lightweight portal component — zero re-renders of
 * FreeformCanvas or any of its 18+ charts, tables, and filter cards.
 */
const CanvasContextMenuHost = forwardRef<CanvasContextMenuHostHandle, CanvasContextMenuHostProps>(
  function CanvasContextMenuHost(props, ref) {
    const { locale, tx } = useBiI18n();
    const [contextMenu, setContextMenu] = useState<ContextMenuTarget | null>(null);
    const propsRef = useRef(props);
    propsRef.current = props;

    useImperativeHandle(
      ref,
      () => ({
        open: (target) => setContextMenu(target),
        close: () => setContextMenu(null),
      }),
      [],
    );

    const handleClose = useCallback(() => {
      setContextMenu(null);
    }, []);

    const activeContextMenu = useMemo(() => {
      const p = propsRef.current;
      const contextBridge = p.contextBridge;
      if (!contextMenu || !contextBridge) return null;

      if (contextMenu.kind === 'canvas') {
        const items = buildCanvasContextMenuItems({
          locale,
          canGoBack: contextBridge.canGoBack,
          canUndoLayout: p.layoutHistoryCount > 0,
          hasClearState: contextBridge.hasClearState,
          hasActiveSelections: contextBridge.hasActiveSelections,
          hasLockedSelections: contextBridge.hasLockedSelections,
          showNotes: contextBridge.showNotes,
          onProperties: () =>
            contextBridge.onOpenProperties({
              sheetId: p.sheetId,
              sheetTitle: contextBridge.sheetTitle,
              locked: p.locked,
              gridSnap: p.gridSnap,
              onToggleLock: p.onToggleLock,
              onToggleGridSnap: p.onToggleGridSnap,
              onResetLayout: p.onResetLayout,
              onCascadeLayout: p.onCascadeLayout,
            }),
          onClear: contextBridge.onClearUnlocked,
          onClearAllSelections: contextBridge.onClearAllIncludingLocked,
          onSetClearState: contextBridge.onSetClearState,
          onResetClearState: contextBridge.onResetClearState,
          onBack: contextBridge.onGoBack,
          onUndoLayout: p.onUndoLayout,
          onLockAll: contextBridge.onLockAll,
          onUnlockAll: contextBridge.onUnlockAll,
          onSelections: contextBridge.onOpenSelectionsQuickView,
          onToggleNotes: contextBridge.onToggleShowNotes,
          onRepository: contextBridge.onOpenRepository,
          onAddBookmark: contextBridge.onOpenAddBookmark,
          onRemoveBookmark: contextBridge.onOpenRemoveBookmark,
          onMailBookmarkLink: contextBridge.onMailBookmarkLink,
          onSupportInfo: contextBridge.onOpenSupportInfo,
        });

        return {
          title: `Sheet Menu · ${contextBridge.sheetTitle}`,
          items,
        };
      }

      const panel = p.panels.find((item) => item.id === contextMenu.panelId);
      if (!panel) return null;
      const rect = p.layout[panel.id];
      const caps = panel.contextCapabilities;
      const panelTitle = caps?.panelTitle ?? panel.title;
      const noteCount = p.noteCountsByPanel.get(panel.id) ?? 0;

      const handleDefaultExport = () => {
        if (caps?.exportCsvOrImage) {
          void caps.exportCsvOrImage();
          return;
        }
        const ok = exportPanelChartPng(panel.id, `${p.sheetId}_${panel.id}`);
        if (ok) {
          contextBridge.onNotify(
            tx(`已导出图表高清 PNG：${panelTitle}`, `Exported chart PNG: ${panelTitle}`),
          );
        } else {
          contextBridge.onNotify(
            tx(
              '当前对象不含可导出的图表画布或数据表',
              'This object has no exportable chart canvas or data table',
            ),
          );
        }
      };

      const items = buildObjectContextMenuItems({
        locale,
        noteCount,
        detachable: Boolean(caps?.detachable && caps?.onToggleDetach),
        isDetached: Boolean(caps?.isDetached),
        isMinimized: Boolean(rect?.minimized),
        canExportExcel: Boolean(caps?.exportExcel),
        canExportCsvOrImage: Boolean(caps?.exportCsvOrImage) || panel.variant !== 'button-tile',
        exportLabel: caps?.exportLabel ?? 'CSV / PNG',
        fastChange: caps?.fastChange,
        onAddNote: () => contextBridge.onOpenNotesForPanel(panel.id, panelTitle, 'add'),
        onViewNotes: () => contextBridge.onOpenNotesForPanel(panel.id, panelTitle, 'view'),
        onToggleDetach: () => caps?.onToggleDetach?.(),
        onClearAllSelections: contextBridge.onClearAllIncludingLocked,
        onPrint: () => {
          const ok = printPanelById(panel.id);
          if (!ok) {
            contextBridge.onNotify(
              tx('无法定位打印对象', 'Unable to locate target object to print'),
            );
          }
        },
        onSendToExcel: () => {
          if (caps?.exportExcel) {
            void caps.exportExcel();
          }
        },
        onExport: handleDefaultExport,
        onMinimize: () => p.onMinimizePanel(panel.id),
      });

      return {
        title: `Object · ${panelTitle}`,
        items,
      };
    }, [contextMenu, locale, tx]);

    if (!contextMenu || !activeContextMenu) return null;

    return (
      <QlikContextMenu
        x={contextMenu.x}
        y={contextMenu.y}
        title={activeContextMenu.title}
        items={activeContextMenu.items}
        onClose={handleClose}
      />
    );
  },
);

export const FreeformCanvas = memo(function FreeformCanvas({
  sheetId,
  skin,
  templates,
  panels,
  persistedLayout,
  onPersistLayout,
  baseWidth = 1180,
  minHeight = 560,
  anchoredDock,
  contextBridge,
}: FreeformCanvasProps) {
  const { tx } = useBiI18n();
  const palette = getSkinPalette(skin);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const contextMenuHostRef = useRef<CanvasContextMenuHostHandle | null>(null);
  const [canvasWidth, setCanvasWidth] = useState<number>(baseWidth);
  const [isDesktop, setIsDesktop] = useState<boolean>(
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [locked, setLocked] = useState<boolean>(false);
  const [gridSnap, setGridSnap] = useState<boolean>(true);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [layout, setLayout] = useState<CanvasLayoutMap>(() =>
    mergePersistedLayout(templates, persistedLayout, baseWidth, baseWidth),
  );
  const [layoutHistory, setLayoutHistory] = useState<CanvasLayoutMap[]>([]);

  const hasCustomizedRef = useRef(isLayoutCompatible(templates, persistedLayout));
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevSheetIdRef = useRef(sheetId);
  const preDragSnapshotRef = useRef<CanvasLayoutMap | null>(null);

  // Track responsive canvas container width
  useEffect(() => {
    const updateBreakpoint = () => {
      setIsDesktop(window.innerWidth >= 1024);
    };
    updateBreakpoint();
    window.addEventListener('resize', updateBreakpoint);
    return () => window.removeEventListener('resize', updateBreakpoint);
  }, []);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const handleWidth = (w: number) => {
      if (w < 400) return;
      setCanvasWidth(w);
      if (!hasCustomizedRef.current) {
        setLayout(buildScaledDefaultLayout(templates, w, baseWidth));
      }
    };

    handleWidth(el.clientWidth);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        handleWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [templates, baseWidth]);

  // Reload layout when switching sheets or persistedLayout updates from bootstrap
  useEffect(() => {
    if (prevSheetIdRef.current !== sheetId) {
      prevSheetIdRef.current = sheetId;
      hasCustomizedRef.current = isLayoutCompatible(templates, persistedLayout);
      setLayout(mergePersistedLayout(templates, persistedLayout, canvasWidth, baseWidth));
      setLayoutHistory([]);
      contextMenuHostRef.current?.close();
    }
  }, [sheetId, persistedLayout, templates, canvasWidth, baseWidth]);

  const schedulePersist = useCallback(
    (nextLayout: CanvasLayoutMap) => {
      if (!onPersistLayout) return;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        onPersistLayout(sheetId, nextLayout);
      }, 450);
    },
    [onPersistLayout, sheetId],
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const layoutHistoryRef = useRef(layoutHistory);
  layoutHistoryRef.current = layoutHistory;

  const updateLayout = useCallback(
    (
      updater: (prev: CanvasLayoutMap) => CanvasLayoutMap,
      markCustom = true,
      recordUndo = false,
    ) => {
      const prev = layoutRef.current;
      const next = updater(prev);
      if (next === prev) return;
      if (markCustom) hasCustomizedRef.current = true;
      layoutRef.current = next;
      if (recordUndo) {
        const nextHist = pushLayoutHistory(layoutHistoryRef.current, prev, 20);
        layoutHistoryRef.current = nextHist;
        setLayoutHistory(nextHist);
      }
      setLayout(next);
      schedulePersist(next);
    },
    [schedulePersist],
  );

  const handleUndoLayout = useCallback(() => {
    const { previous, remaining } = popLayoutHistory(layoutHistoryRef.current);
    if (!previous) return;
    hasCustomizedRef.current = true;
    layoutHistoryRef.current = remaining;
    layoutRef.current = previous;
    setLayoutHistory(remaining);
    setLayout(previous);
    schedulePersist(previous);
    contextBridge?.onNotify(tx('已撤销上一步画布布局调整', 'Undid last canvas layout change'));
  }, [schedulePersist, contextBridge, tx]);

  // Drag state stored in ref to avoid re-renders on pointermove setup
  const interactionRef = useRef<{
    mode: 'drag' | 'tile-drag' | 'resize-se' | 'resize-sw' | 'resize-e' | 'resize-w' | 'resize-s';
    id: string;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    startW: number;
    startH: number;
    moved: boolean;
    onTileClick?: () => void;
  } | null>(null);

  const startDrag = (id: string, e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || locked || !isDesktop) return;
    const targetEl = e.target as HTMLElement;
    if (targetEl.closest('button, input, select, a, label')) return;

    const rect = layout[id];
    if (!rect || rect.maximized) return;

    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    preDragSnapshotRef.current = cloneCanvasLayout(layout);
    setActiveDragId(id);
    interactionRef.current = {
      mode: 'drag',
      id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: rect.x,
      startY: rect.y,
      startW: rect.w,
      startH: rect.h,
      moved: false,
    };
    updateLayout((prev) => bringPanelToFront(prev, id), false);
  };

  const startTileInteraction = (
    panel: FreeformPanelDef,
    e: ReactPointerEvent<HTMLElement>,
  ) => {
    if (e.button !== 0) return;
    const targetEl = e.target as HTMLElement;
    if (targetEl.closest('[data-tile-control="true"]')) return;

    const rect = layout[panel.id];
    if (!rect) return;

    if (locked || !isDesktop) {
      panel.onTileClick?.();
      return;
    }

    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    preDragSnapshotRef.current = cloneCanvasLayout(layout);
    interactionRef.current = {
      mode: 'tile-drag',
      id: panel.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: rect.x,
      startY: rect.y,
      startW: rect.w,
      startH: rect.h,
      moved: false,
      onTileClick: panel.onTileClick,
    };
  };

  const startResize = (
    id: string,
    mode: 'resize-se' | 'resize-sw' | 'resize-e' | 'resize-w' | 'resize-s',
    e: ReactPointerEvent<HTMLElement>,
  ) => {
    if (e.button !== 0 || locked || !isDesktop) return;
    const rect = layout[id];
    if (!rect || rect.maximized || rect.minimized) return;

    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    preDragSnapshotRef.current = cloneCanvasLayout(layout);
    setActiveDragId(id);
    interactionRef.current = {
      mode,
      id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: rect.x,
      startY: rect.y,
      startW: rect.w,
      startH: rect.h,
      moved: false,
    };
    updateLayout((prev) => bringPanelToFront(prev, id), false);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const active = interactionRef.current;
    if (!active) return;

    const dx = e.clientX - active.startClientX;
    const dy = e.clientY - active.startClientY;
    const snap = gridSnap && !e.altKey;

    if (active.mode === 'tile-drag') {
      if (!active.moved && Math.hypot(dx, dy) < 4) return;
      if (!active.moved) {
        active.moved = true;
        setActiveDragId(active.id);
      }
      hasCustomizedRef.current = true;
      setLayout((prev) =>
        movePanel(prev, active.id, active.startX + dx, active.startY + dy, {
          maxWidth: canvasWidth,
          snap,
        }),
      );
      return;
    }

    if (active.mode === 'drag') {
      if (!active.moved && Math.hypot(dx, dy) >= 2) {
        active.moved = true;
      }
      hasCustomizedRef.current = true;
      setLayout((prev) =>
        movePanel(prev, active.id, active.startX + dx, active.startY + dy, {
          maxWidth: canvasWidth,
          snap,
        }),
      );
    } else if (active.mode === 'resize-w' || active.mode === 'resize-sw') {
      if (!active.moved && Math.hypot(dx, dy) >= 2) {
        active.moved = true;
      }
      const anchorRight = active.startX + active.startW;
      const nextX = active.startX + dx;
      const nextW = anchorRight - nextX;
      const nextH = active.mode === 'resize-sw' ? active.startH + dy : active.startH;
      hasCustomizedRef.current = true;
      setLayout((prev) =>
        resizePanelBounds(
          prev,
          active.id,
          { x: nextX, w: nextW, h: nextH, anchorRight },
          { maxWidth: canvasWidth, snap },
        ),
      );
    } else {
      if (!active.moved && Math.hypot(dx, dy) >= 2) {
        active.moved = true;
      }
      const nextW = active.mode === 'resize-s' ? active.startW : active.startW + dx;
      const nextH = active.mode === 'resize-e' ? active.startH : active.startH + dy;
      hasCustomizedRef.current = true;
      setLayout((prev) =>
        resizePanel(prev, active.id, nextW, nextH, {
          maxWidth: canvasWidth,
          snap,
        }),
      );
    }
  };

  const handlePointerUp = () => {
    const active = interactionRef.current;
    if (!active) return;
    interactionRef.current = null;
    setActiveDragId(null);

    if (active.mode === 'tile-drag' && !active.moved) {
      preDragSnapshotRef.current = null;
      active.onTileClick?.();
      return;
    }

    if (active.moved && preDragSnapshotRef.current) {
      const snapBefore = preDragSnapshotRef.current;
      setLayoutHistory((h) => pushLayoutHistory(h, snapBefore, 20));
    }
    preDragSnapshotRef.current = null;

    setLayout((current) => {
      schedulePersist(current);
      return current;
    });
  };

  const handleCascade = () => {
    const orderedIds = panels.map((p) => p.id);
    updateLayout((prev) => cascadePanels(prev, canvasWidth, orderedIds), true, true);
  };

  const handleReset = () => {
    setLayoutHistory((h) => pushLayoutHistory(h, layout, 20));
    hasCustomizedRef.current = false;
    const fresh = buildScaledDefaultLayout(templates, canvasWidth, baseWidth);
    setLayout(fresh);
    schedulePersist(fresh);
  };

  const handleCanvasContextMenu = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      if (!contextBridge) return;
      e.preventDefault();
      contextMenuHostRef.current?.open({ kind: 'canvas', x: e.clientX, y: e.clientY });
    },
    [contextBridge],
  );

  const handleObjectContextMenu = useCallback(
    (panelId: string, e: ReactMouseEvent<HTMLElement>) => {
      if (!contextBridge) return;
      e.preventDefault();
      e.stopPropagation();
      contextMenuHostRef.current?.open({ kind: 'object', x: e.clientX, y: e.clientY, panelId });
    },
    [contextBridge],
  );

  const noteCountsByPanel = useMemo(() => {
    const map = new Map<string, number>();
    if (!contextBridge) return map;
    for (const note of contextBridge.notes) {
      if (note.sheetId === sheetId) {
        map.set(note.panelId, (map.get(note.panelId) ?? 0) + 1);
      }
    }
    return map;
  }, [contextBridge, sheetId]);

  const handleMinimizePanel = useCallback(
    (panelId: string) => {
      updateLayout((prev) => togglePanelMinimized(prev, panelId), true, true);
    },
    [updateLayout],
  );

  const dockRect = anchoredDock
    ? computeAnchoredDockRect(layout[anchoredDock.anchorPanelId], canvasWidth, {
        dockHeight: anchoredDock.height,
        gapY: anchoredDock.gapY,
        minWidth: anchoredDock.minWidth,
        maxWidth: anchoredDock.maxWidth,
      })
    : null;

  const baseCanvasHeight = computeCanvasHeight(layout, minHeight);
  const canvasHeight = dockRect
    ? Math.max(baseCanvasHeight, dockRect.y + dockRect.h + 12)
    : baseCanvasHeight;

  // Mobile / tablet fallback: clean stacked cards + grouped button tiles
  if (!isDesktop) {
    const regularPanels = panels.filter((p) => p.variant !== 'button-tile');
    const buttonTiles = panels.filter((p) => p.variant === 'button-tile');
    return (
      <div className="space-y-3">
        {regularPanels.map((panel) => (
          <section key={panel.id} className={palette.panelBorder}>
            <div
              className={`px-2.5 py-1 text-xs flex items-center justify-between gap-2 ${palette.panelHeader}`}
            >
              <span className="truncate">{panel.title}</span>
              {panel.headerRight}
            </div>
            <div className={panel.bodyClassName ?? ''}>{panel.content}</div>
          </section>
        ))}
        {buttonTiles.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {buttonTiles.map((tile) => (
              <button
                key={tile.id}
                type="button"
                onClick={() => tile.onTileClick?.()}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xs px-2.5 py-2 text-xs transition-colors whitespace-nowrap ${
                  tile.tileClassName ?? ''
                }`}
              >
                {tile.tileIcon}
                <span className="truncate">{tile.title}</span>
              </button>
            ))}
          </div>
        )}
        {anchoredDock && <div>{anchoredDock.content}</div>}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {/* Compact Canvas Layering Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600">
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span className="truncate">
            {tx(
              '自由画布：支持拖动移动、边缘拉伸、点击置顶，以及空白区 / 卡片内右键 QlikView 菜单',
              'Freeform Canvas: Drag to move, resize edges, bring to front, or right-click sheet/cards for QlikView menus',
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {layoutHistory.length > 0 && (
            <button
              type="button"
              onClick={handleUndoLayout}
              data-testid={`canvas-undo-${sheetId}`}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
              title={tx('撤销上一步画布排版改动 (Undo Layout)', 'Undo last canvas layout change')}
            >
              <Undo2 className="h-3 w-3 text-slate-600" />
              {tx(`撤销布局 (${layoutHistory.length})`, `Undo Layout (${layoutHistory.length})`)}
            </button>
          )}

          <button
            type="button"
            onClick={handleCascade}
            disabled={locked}
            data-testid={`canvas-cascade-${sheetId}`}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap"
            title={tx(
              '将当前页所有卡片与表格按层叠窗口方式斜向平铺',
              'Arrange all cards and tables in a diagonal cascade',
            )}
          >
            <Layers className="h-3 w-3 text-blue-700" />
            {tx('一键层叠', 'Cascade')}
          </button>

          <button
            type="button"
            onClick={handleReset}
            data-testid={`canvas-reset-${sheetId}`}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            title={tx('还原默认对齐布局', 'Restore default aligned layout')}
          >
            <RotateCcw className="h-3 w-3 text-slate-600" />
            {tx('重置排版', 'Reset Layout')}
          </button>

          <button
            type="button"
            onClick={() => setLocked((prev) => !prev)}
            data-testid={`canvas-lock-${sheetId}`}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
              locked
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
            title={
              locked
                ? tx('已锁定卡片位置，点击解锁拖拽', 'Layout is locked; click to unlock drag/resize')
                : tx('点击锁定当前布局防止误拖', 'Lock current layout to prevent accidental dragging')
            }
          >
            {locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            {locked ? tx('布局已锁定', 'Layout Locked') : tx('自由拖拽中', 'Free Drag')}
          </button>
        </div>
      </div>

      {/* Free-Form Z-Index Stackable Canvas */}
      <div
        ref={canvasRef}
        data-testid={`freeform-canvas-${sheetId}`}
        onContextMenu={handleCanvasContextMenu}
        style={{ height: `${canvasHeight}px` }}
        className="relative w-full rounded border border-dashed border-slate-200/90 bg-slate-100/40"
      >
        {panels.map((panel) => {
          const rect = layout[panel.id];
          if (!rect) return null;

          const isDragging = activeDragId === panel.id;
          const isMax = Boolean(rect.maximized);
          const isMin = Boolean(rect.minimized);

          // Compact draggable / foldable / resizable button-tile widget (e.g. Sales 8 sub-view buttons)
          if (panel.variant === 'button-tile') {
            const tileBoxStyle = {
              left: `${rect.x}px`,
              top: `${rect.y}px`,
              width: isMin ? '62px' : `${rect.w}px`,
              height: isMin ? '28px' : `${rect.h}px`,
              zIndex: rect.zIndex,
            };

            return (
              <div
                key={panel.id}
                data-panel-id={panel.id}
                data-panel-variant="button-tile"
                data-minimized={isMin ? 'true' : 'false'}
                data-z-index={rect.zIndex}
                style={tileBoxStyle}
                className={`group/tile absolute flex items-center rounded-xs overflow-hidden select-none [contain:layout_style] transition-shadow ${
                  panel.tileClassName ?? palette.subViewBtnIdle
                } ${
                  isDragging
                    ? 'shadow-xl ring-2 ring-blue-500/70'
                    : 'shadow-xs hover:shadow-md'
                }`}
              >
                <div
                  data-drag-handle={panel.id}
                  role="button"
                  tabIndex={0}
                  aria-label={panel.title}
                  title={
                    isMin
                      ? tx(
                          `${panel.title}（已折叠 · 点击切换视图或拖拽移动，点击右侧按钮展开）`,
                          `${panel.title} (Collapsed · click to switch view, drag to move, or expand on right)`,
                        )
                      : tx(
                          `${panel.title}（点击切换视图 · 按住拖拽自由移动 · 右侧可折叠/置底）`,
                          `${panel.title} (Click to switch view · hold to drag · fold or send to back on right)`,
                        )
                  }
                  onPointerDown={(e) => startTileInteraction(panel, e)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      panel.onTileClick?.();
                    }
                  }}
                  className={`flex-1 min-w-0 h-full flex items-center ${
                    isMin ? 'justify-start pl-2.5 pr-6' : 'justify-center gap-1.5 pl-5 pr-8'
                  } text-xs ${!locked ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}`}
                >
                  {!locked && !isMin && (
                    <GripHorizontal
                      className="absolute left-1.5 top-1/2 -translate-y-1/2 h-3 w-3 opacity-55 group-hover/tile:opacity-100 pointer-events-none"
                      aria-hidden="true"
                    />
                  )}
                  {panel.tileIcon}
                  {!isMin && <span className="truncate">{panel.title}</span>}
                </div>

                {/* Compact Fold & Send-to-Back Controls */}
                {!locked && (
                  <div
                    data-tile-control="true"
                    className={`absolute right-0.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 transition-opacity ${
                      isMin
                        ? 'opacity-90'
                        : 'opacity-45 group-hover/tile:opacity-100 focus-within:opacity-100'
                    }`}
                  >
                    {!isMin && (
                      <button
                        type="button"
                        data-tile-control="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateLayout((prev) => sendPanelToBack(prev, panel.id), true);
                        }}
                        aria-label={tx(`置底 ${panel.title}`, `Send ${panel.title} to back`)}
                        title={tx('置于底层', 'Send to back')}
                        className="p-0.5 rounded hover:bg-black/25 transition-colors"
                      >
                        <ArrowDownToLine className="h-2.5 w-2.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      data-tile-control="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateLayout((prev) => togglePanelMinimized(prev, panel.id), true);
                      }}
                      aria-label={
                        isMin
                          ? tx(`展开 ${panel.title}`, `Expand ${panel.title}`)
                          : tx(`折叠 ${panel.title}`, `Collapse ${panel.title}`)
                      }
                      title={isMin ? tx('展开按钮', 'Expand button') : tx('折叠为小图标', 'Collapse to icon')}
                      className="p-0.5 rounded hover:bg-black/25 transition-colors"
                    >
                      {isMin ? (
                        <Maximize2 className="h-2.5 w-2.5" />
                      ) : (
                        <Minimize2 className="h-2.5 w-2.5" />
                      )}
                    </button>
                  </div>
                )}

                {/* Edge & Corner Resize Handles for Button Tile */}
                {!locked && !isMin && (
                  <>
                    <div
                      data-tile-control="true"
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={tx(`从左侧调整 ${panel.title} 宽度`, `Resize ${panel.title} width from left`)}
                      onPointerDown={(e) => startResize(panel.id, 'resize-w', e)}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      className="absolute left-0 top-0 bottom-2 w-1 cursor-ew-resize hover:bg-white/40"
                    />
                    <div
                      data-tile-control="true"
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={tx(`调整 ${panel.title} 宽度`, `Resize ${panel.title} width`)}
                      onPointerDown={(e) => startResize(panel.id, 'resize-e', e)}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      className="absolute right-0 top-0 bottom-2 w-1 cursor-ew-resize hover:bg-white/40"
                    />
                    <div
                      data-tile-control="true"
                      role="separator"
                      aria-orientation="horizontal"
                      aria-label={tx(`调整 ${panel.title} 高度`, `Resize ${panel.title} height`)}
                      onPointerDown={(e) => startResize(panel.id, 'resize-s', e)}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      className="absolute left-2 right-2 bottom-0 h-1 cursor-ns-resize hover:bg-white/40"
                    />
                    <div
                      data-tile-control="true"
                      data-resize-handle={panel.id}
                      role="separator"
                      aria-label={tx(`自由缩放 ${panel.title}`, `Resize ${panel.title}`)}
                      onPointerDown={(e) => startResize(panel.id, 'resize-se', e)}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      className="absolute right-0 bottom-0 h-2.5 w-2.5 cursor-nwse-resize"
                      title={tx('拖拽缩放按钮宽高', 'Drag to resize button')}
                    />
                  </>
                )}
              </div>
            );
          }

          const boxStyle = isMax
            ? {
                left: '4px',
                top: '4px',
                width: 'calc(100% - 8px)',
                height: `${Math.max(canvasHeight - 8, 640)}px`,
                zIndex: 900,
              }
            : {
                left: `${rect.x}px`,
                top: `${rect.y}px`,
                width: `${rect.w}px`,
                height: isMin ? '30px' : `${rect.h}px`,
                zIndex: rect.zIndex,
              };

          const panelNoteCount = noteCountsByPanel.get(panel.id) ?? 0;
          const isDetached = Boolean(panel.contextCapabilities?.isDetached);

          return (
            <section
              key={panel.id}
              data-panel-id={panel.id}
              data-z-index={isMax ? 900 : rect.zIndex}
              data-detached={isDetached ? 'true' : 'false'}
              style={boxStyle}
              onContextMenu={(e) => handleObjectContextMenu(panel.id, e)}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                if (!isDragging) {
                  updateLayout((prev) => bringPanelToFront(prev, panel.id), false);
                }
              }}
              className={`absolute flex flex-col overflow-hidden [contain:layout_style] ${palette.panelBorder} ${
                isDetached ? 'ring-2 ring-amber-400/90' : ''
              } ${
                isDragging
                  ? 'shadow-xl ring-2 ring-blue-500/50 select-none'
                  : 'shadow-xs hover:shadow-md transition-shadow'
              }`}
            >
              {/* Draggable Window Titlebar */}
              <div
                data-drag-handle={panel.id}
                onPointerDown={(e) => startDrag(panel.id, e)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onDoubleClick={() => {
                  if (!locked) {
                    updateLayout((prev) => togglePanelMaximized(prev, panel.id), false);
                  }
                }}
                className={`px-2 py-1 text-[11px] flex items-center justify-between gap-2 shrink-0 select-none ${
                  palette.panelHeader
                } ${!locked && !isMax ? 'cursor-grab active:cursor-grabbing' : ''}`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {!locked && (
                    <GripHorizontal className="h-3 w-3 opacity-75 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate font-semibold">{panel.title}</span>
                  {isDetached && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        panel.contextCapabilities?.onToggleDetach?.();
                      }}
                      data-testid={`detached-badge-${panel.id}`}
                      title={tx(
                        '已冻结对比（不随筛选变化），点击恢复联动 (Attach)',
                        'Detached snapshot (frozen from filters); click to re-attach',
                      )}
                      className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-300 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-950 hover:bg-amber-200"
                    >
                      <Pin className="h-2.5 w-2.5" />
                      Detached
                    </button>
                  )}
                  {contextBridge?.showNotes && panelNoteCount > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        contextBridge.onOpenNotesForPanel(
                          panel.id,
                          panel.contextCapabilities?.panelTitle ?? panel.title,
                          'view',
                        );
                      }}
                      data-testid={`notes-badge-${panel.id}`}
                      title={tx(
                        `查看 ${panelNoteCount} 条协同批注`,
                        `View ${panelNoteCount} collaborative note(s)`,
                      )}
                      className="inline-flex shrink-0 items-center gap-0.5 rounded bg-yellow-200 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-900 hover:bg-yellow-100"
                    >
                      <StickyNote className="h-2.5 w-2.5 text-amber-800" />
                      {panelNoteCount}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {panel.headerRight}

                  {!locked && (
                    <div className="flex items-center gap-0.5 ml-1 pl-1 border-l border-white/25">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateLayout((prev) => sendPanelToBack(prev, panel.id), true, true);
                        }}
                        aria-label={tx(`置底 ${panel.title}`, `Send ${panel.title} to back`)}
                        title={tx('置于底层 (Send to Back)', 'Send to Back')}
                        className="p-0.5 rounded hover:bg-black/20 transition-colors"
                      >
                        <ArrowDownToLine className="h-3 w-3" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateLayout((prev) => togglePanelMinimized(prev, panel.id), true, true);
                        }}
                        aria-label={
                          isMin
                            ? tx(`展开 ${panel.title}`, `Expand ${panel.title}`)
                            : tx(`最小化 ${panel.title}`, `Minimize ${panel.title}`)
                        }
                        title={isMin ? tx('展开卡片', 'Expand card') : tx('最小化折叠', 'Minimize card')}
                        className="p-0.5 rounded hover:bg-black/20 transition-colors"
                      >
                        <Minimize2 className="h-3 w-3" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateLayout((prev) => togglePanelMaximized(prev, panel.id), false);
                        }}
                        aria-label={
                          isMax
                            ? tx(`还原 ${panel.title}`, `Restore ${panel.title}`)
                            : tx(`最大化 ${panel.title}`, `Maximize ${panel.title}`)
                        }
                        title={isMax ? tx('还原尺寸', 'Restore size') : tx('最大化铺满画布', 'Maximize to canvas')}
                        className="p-0.5 rounded hover:bg-black/20 transition-colors"
                      >
                        <Maximize2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Scrollable / Auto-Sized Panel Body */}
              {!isMin && (
                <div
                  className={`flex-1 min-h-0 overflow-auto bg-white ${panel.bodyClassName ?? ''}`}
                >
                  {panel.content}
                </div>
              )}

              {/* Resize Handles (Left edge, Right edge, Bottom edge, Bottom-Left & Bottom-Right corners) */}
              {!locked && !isMax && !isMin && (
                <>
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={tx(`从左侧调整 ${panel.title} 宽度`, `Resize ${panel.title} width from left`)}
                    onPointerDown={(e) => startResize(panel.id, 'resize-w', e)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="absolute left-0 top-7 bottom-3 w-1.5 cursor-ew-resize hover:bg-blue-500/30"
                  />
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={tx(`调整 ${panel.title} 宽度`, `Resize ${panel.title} width`)}
                    onPointerDown={(e) => startResize(panel.id, 'resize-e', e)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="absolute right-0 top-7 bottom-3 w-1.5 cursor-ew-resize hover:bg-blue-500/30"
                  />
                  <div
                    role="separator"
                    aria-orientation="horizontal"
                    aria-label={tx(`调整 ${panel.title} 高度`, `Resize ${panel.title} height`)}
                    onPointerDown={(e) => startResize(panel.id, 'resize-s', e)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="absolute left-3 right-3 bottom-0 h-1.5 cursor-ns-resize hover:bg-blue-500/30"
                  />
                  <div
                    role="separator"
                    aria-label={tx(`从左下角自由缩放 ${panel.title}`, `Resize ${panel.title} from bottom-left`)}
                    onPointerDown={(e) => startResize(panel.id, 'resize-sw', e)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="absolute left-0 bottom-0 h-3 w-3 cursor-nesw-resize hover:bg-blue-500/30"
                    title={tx('从左下角拖拽缩放', 'Drag bottom-left corner to resize')}
                  />
                  <div
                    data-resize-handle={panel.id}
                    role="separator"
                    aria-label={tx(`自由缩放 ${panel.title}`, `Resize ${panel.title}`)}
                    onPointerDown={(e) => startResize(panel.id, 'resize-se', e)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="absolute right-0 bottom-0 h-3.5 w-3.5 cursor-nwse-resize flex items-end justify-end p-0.5 group"
                    title={tx('拖拽缩放卡片/表格宽高', 'Drag corner to resize card/table')}
                  >
                    <svg
                      viewBox="0 0 10 10"
                      className="h-2.5 w-2.5 text-slate-400 group-hover:text-blue-600"
                      aria-hidden="true"
                    >
                      <path
                        d="M9 1L1 9M9 5L5 9"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>
                </>
              )}
            </section>
          );
        })}

        {/* Anchored Dock centered directly below target panel (e.g. 8 sub-view buttons under main-visual) */}
        {anchoredDock && dockRect && (
          <div
            data-testid={`canvas-dock-${anchoredDock.anchorPanelId}`}
            style={{
              left: `${dockRect.x}px`,
              top: `${dockRect.y}px`,
              width: `${dockRect.w}px`,
              zIndex: 5,
            }}
            className="absolute"
          >
            {anchoredDock.content}
          </div>
        )}
      </div>

      {/* Fallback when anchor panel is maximized so the dock stays reachable */}
      {anchoredDock && !dockRect && (
        <div className="max-w-[820px] mx-auto pt-1">{anchoredDock.content}</div>
      )}

      {/* Isolated Dual-Layer QlikView Right-Click Context Menu Portal */}
      <CanvasContextMenuHost
        ref={contextMenuHostRef}
        sheetId={sheetId}
        locked={locked}
        gridSnap={gridSnap}
        layoutHistoryCount={layoutHistory.length}
        panels={panels}
        layout={layout}
        noteCountsByPanel={noteCountsByPanel}
        contextBridge={contextBridge}
        onToggleLock={() => setLocked((prev) => !prev)}
        onToggleGridSnap={() => setGridSnap((prev) => !prev)}
        onResetLayout={handleReset}
        onCascadeLayout={handleCascade}
        onUndoLayout={handleUndoLayout}
        onMinimizePanel={handleMinimizePanel}
      />
    </div>
  );
});
