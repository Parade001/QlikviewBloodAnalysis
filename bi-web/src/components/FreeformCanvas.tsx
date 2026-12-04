import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  GripHorizontal,
  Layers,
  Lock,
  RotateCcw,
  Undo2,
  Unlock,
} from 'lucide-react';
import type {
  BiSkin,
  BiTabId,
  CanvasContextBridge,
  PanelContextCapabilities,
} from '../bi-core/types';
import { getSheetTabLabel } from '../bi-core/i18n';
import {
  areCanvasLayoutsEqual,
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
import {
  FreeformButtonTile,
  FreeformPanelCard,
  type ResizeMode,
} from './FreeformPanelItems';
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
        const resolvedSheetTitle =
          getSheetTabLabel(p.sheetId as BiTabId, locale) || contextBridge.sheetTitle;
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
              sheetTitle: resolvedSheetTitle,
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
          title: `Sheet Menu · ${resolvedSheetTitle}`,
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
  const lastObservedWidthRef = useRef<number>(baseWidth);
  const resizeRafRef = useRef<number | null>(null);

  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const layoutHistoryRef = useRef(layoutHistory);
  layoutHistoryRef.current = layoutHistory;
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  const isDesktopRef = useRef(isDesktop);
  isDesktopRef.current = isDesktop;
  const gridSnapRef = useRef(gridSnap);
  gridSnapRef.current = gridSnap;
  const canvasWidthRef = useRef(canvasWidth);
  canvasWidthRef.current = canvasWidth;
  const contextBridgeRef = useRef(contextBridge);
  contextBridgeRef.current = contextBridge;
  const panelsRef = useRef(panels);
  panelsRef.current = panels;
  const templatesRef = useRef(templates);
  templatesRef.current = templates;
  const baseWidthRef = useRef(baseWidth);
  baseWidthRef.current = baseWidth;

  // Track responsive canvas container width
  useEffect(() => {
    const updateBreakpoint = () => {
      const next = window.innerWidth >= 1024;
      setIsDesktop((prev) => (prev === next ? prev : next));
    };
    updateBreakpoint();
    window.addEventListener('resize', updateBreakpoint);
    return () => window.removeEventListener('resize', updateBreakpoint);
  }, []);

  useLayoutEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const applyWidth = (rawW: number) => {
      const w = Math.round(rawW);
      if (w < 400) return;
      if (Math.abs(w - lastObservedWidthRef.current) < 2) return;
      lastObservedWidthRef.current = w;
      canvasWidthRef.current = w;
      setCanvasWidth((prev) => (prev === w ? prev : w));
      if (!hasCustomizedRef.current) {
        const nextLayout = buildScaledDefaultLayout(templates, w, baseWidth);
        setLayout((prev) => {
          if (areCanvasLayoutsEqual(prev, nextLayout)) return prev;
          layoutRef.current = nextLayout;
          return nextLayout;
        });
      }
    };

    applyWidth(el.clientWidth);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      const w = entry.contentRect.width;
      if (w < 400) return;
      if (resizeRafRef.current !== null) {
        window.cancelAnimationFrame(resizeRafRef.current);
      }
      resizeRafRef.current = window.requestAnimationFrame(() => {
        resizeRafRef.current = null;
        applyWidth(w);
      });
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (resizeRafRef.current !== null) {
        window.cancelAnimationFrame(resizeRafRef.current);
        resizeRafRef.current = null;
      }
    };
  }, [templates, baseWidth]);

  // Reload layout only when switching sheets AND layout actually differs
  useEffect(() => {
    if (prevSheetIdRef.current !== sheetId) {
      prevSheetIdRef.current = sheetId;
      hasCustomizedRef.current = isLayoutCompatible(templates, persistedLayout);
      const nextLayout = mergePersistedLayout(
        templates,
        persistedLayout,
        canvasWidthRef.current,
        baseWidth,
      );
      if (!areCanvasLayoutsEqual(layoutRef.current, nextLayout)) {
        layoutRef.current = nextLayout;
        setLayout(nextLayout);
      }
      if (layoutHistoryRef.current.length > 0) {
        layoutHistoryRef.current = [];
        setLayoutHistory([]);
      }
      contextMenuHostRef.current?.close();
    }
  }, [sheetId, persistedLayout, templates, baseWidth]);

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
    contextBridgeRef.current?.onNotify(
      tx('已撤销上一步画布布局调整', 'Undid last canvas layout change'),
    );
  }, [schedulePersist, tx]);

  // Drag state stored in ref to avoid re-renders on pointermove setup
  const interactionRef = useRef<{
    mode: 'drag' | 'tile-drag' | ResizeMode;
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

  const handleBringToFront = useCallback(
    (id: string) => {
      updateLayout((prev) => bringPanelToFront(prev, id), false);
    },
    [updateLayout],
  );

  const handleSendToBack = useCallback(
    (id: string, recordUndo: boolean) => {
      updateLayout((prev) => sendPanelToBack(prev, id), true, recordUndo);
    },
    [updateLayout],
  );

  const handleToggleMinimize = useCallback(
    (id: string, recordUndo: boolean) => {
      updateLayout((prev) => togglePanelMinimized(prev, id), true, recordUndo);
    },
    [updateLayout],
  );

  const handleToggleMaximize = useCallback(
    (id: string) => {
      updateLayout((prev) => togglePanelMaximized(prev, id), false);
    },
    [updateLayout],
  );

  const startDrag = useCallback(
    (id: string, e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0 || lockedRef.current || !isDesktopRef.current) return;
      const targetEl = e.target as HTMLElement;
      if (targetEl.closest('button, input, select, a, label')) return;

      const curLayout = layoutRef.current;
      const rect = curLayout[id];
      if (!rect || rect.maximized) return;

      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      preDragSnapshotRef.current = cloneCanvasLayout(curLayout);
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
    },
    [updateLayout],
  );

  const startTileInteraction = useCallback(
    (panel: FreeformPanelDef, e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      const targetEl = e.target as HTMLElement;
      if (targetEl.closest('[data-tile-control="true"]')) return;

      const curLayout = layoutRef.current;
      const rect = curLayout[panel.id];
      if (!rect) return;

      if (lockedRef.current || !isDesktopRef.current) {
        panel.onTileClick?.();
        return;
      }

      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      preDragSnapshotRef.current = cloneCanvasLayout(curLayout);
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
    },
    [],
  );

  const startResize = useCallback(
    (id: string, mode: ResizeMode, e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0 || lockedRef.current || !isDesktopRef.current) return;
      const curLayout = layoutRef.current;
      const rect = curLayout[id];
      if (!rect || rect.maximized || rect.minimized) return;

      e.preventDefault();
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      preDragSnapshotRef.current = cloneCanvasLayout(curLayout);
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
    },
    [updateLayout],
  );

  const handlePointerMove = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const active = interactionRef.current;
    if (!active) return;

    const dx = e.clientX - active.startClientX;
    const dy = e.clientY - active.startClientY;
    const snap = gridSnapRef.current && !e.altKey;
    const maxWidth = canvasWidthRef.current;

    if (active.mode === 'tile-drag') {
      if (!active.moved && Math.hypot(dx, dy) < 4) return;
      if (!active.moved) {
        active.moved = true;
        setActiveDragId(active.id);
      }
      hasCustomizedRef.current = true;
      setLayout((prev) => {
        const next = movePanel(prev, active.id, active.startX + dx, active.startY + dy, {
          maxWidth,
          snap,
        });
        layoutRef.current = next;
        return next;
      });
      return;
    }

    if (active.mode === 'drag') {
      if (!active.moved && Math.hypot(dx, dy) >= 2) {
        active.moved = true;
      }
      hasCustomizedRef.current = true;
      setLayout((prev) => {
        const next = movePanel(prev, active.id, active.startX + dx, active.startY + dy, {
          maxWidth,
          snap,
        });
        layoutRef.current = next;
        return next;
      });
    } else if (active.mode === 'resize-w' || active.mode === 'resize-sw') {
      if (!active.moved && Math.hypot(dx, dy) >= 2) {
        active.moved = true;
      }
      const anchorRight = active.startX + active.startW;
      const nextX = active.startX + dx;
      const nextW = anchorRight - nextX;
      const nextH = active.mode === 'resize-sw' ? active.startH + dy : active.startH;
      hasCustomizedRef.current = true;
      setLayout((prev) => {
        const next = resizePanelBounds(
          prev,
          active.id,
          { x: nextX, w: nextW, h: nextH, anchorRight },
          { maxWidth, snap },
        );
        layoutRef.current = next;
        return next;
      });
    } else {
      if (!active.moved && Math.hypot(dx, dy) >= 2) {
        active.moved = true;
      }
      const nextW = active.mode === 'resize-s' ? active.startW : active.startW + dx;
      const nextH = active.mode === 'resize-e' ? active.startH : active.startH + dy;
      hasCustomizedRef.current = true;
      setLayout((prev) => {
        const next = resizePanel(prev, active.id, nextW, nextH, {
          maxWidth,
          snap,
        });
        layoutRef.current = next;
        return next;
      });
    }
  }, []);

  const handlePointerUp = useCallback(() => {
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
      setLayoutHistory((h) => {
        const next = pushLayoutHistory(h, snapBefore, 20);
        layoutHistoryRef.current = next;
        return next;
      });
    }
    preDragSnapshotRef.current = null;
    schedulePersist(layoutRef.current);
  }, [schedulePersist]);

  const handleCascade = useCallback(() => {
    const orderedIds = panelsRef.current.map((p) => p.id);
    updateLayout((prev) => cascadePanels(prev, canvasWidthRef.current, orderedIds), true, true);
  }, [updateLayout]);

  const handleReset = useCallback(() => {
    const snap = layoutRef.current;
    setLayoutHistory((h) => {
      const next = pushLayoutHistory(h, snap, 20);
      layoutHistoryRef.current = next;
      return next;
    });
    hasCustomizedRef.current = false;
    const fresh = buildScaledDefaultLayout(
      templatesRef.current,
      canvasWidthRef.current,
      baseWidthRef.current,
    );
    layoutRef.current = fresh;
    setLayout(fresh);
    schedulePersist(fresh);
  }, [schedulePersist]);

  const handleToggleLock = useCallback(() => {
    setLocked((prev) => !prev);
  }, []);

  const handleToggleGridSnap = useCallback(() => {
    setGridSnap((prev) => !prev);
  }, []);

  const handleCanvasContextMenu = useCallback((e: ReactMouseEvent<HTMLDivElement>) => {
    if (!contextBridgeRef.current) return;
    e.preventDefault();
    contextMenuHostRef.current?.open({ kind: 'canvas', x: e.clientX, y: e.clientY });
  }, []);

  const handleObjectContextMenu = useCallback(
    (panelId: string, e: ReactMouseEvent<HTMLElement>) => {
      if (!contextBridgeRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      contextMenuHostRef.current?.open({ kind: 'object', x: e.clientX, y: e.clientY, panelId });
    },
    [],
  );

  const handleOpenNotesForPanel = useCallback(
    (panelId: string, panelTitle: string, mode: 'view' | 'add') => {
      contextBridgeRef.current?.onOpenNotesForPanel(panelId, panelTitle, mode);
    },
    [],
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
  }, [contextBridge?.notes, sheetId]);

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

          if (panel.variant === 'button-tile') {
            return (
              <FreeformButtonTile
                key={panel.id}
                panel={panel}
                rect={rect}
                isDragging={isDragging}
                locked={locked}
                palette={palette}
                tx={tx}
                onStartTileInteraction={startTileInteraction}
                onStartResize={startResize}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onSendToBack={handleSendToBack}
                onToggleMinimize={handleToggleMinimize}
              />
            );
          }

          return (
            <FreeformPanelCard
              key={panel.id}
              panel={panel}
              rect={rect}
              canvasHeight={canvasHeight}
              isDragging={isDragging}
              locked={locked}
              palette={palette}
              panelNoteCount={noteCountsByPanel.get(panel.id) ?? 0}
              showNotes={Boolean(contextBridge?.showNotes)}
              tx={tx}
              onBringToFront={handleBringToFront}
              onStartDrag={startDrag}
              onStartResize={startResize}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onSendToBack={handleSendToBack}
              onToggleMinimize={handleToggleMinimize}
              onToggleMaximize={handleToggleMaximize}
              onObjectContextMenu={handleObjectContextMenu}
              onOpenNotesForPanel={handleOpenNotesForPanel}
            />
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
        onToggleLock={handleToggleLock}
        onToggleGridSnap={handleToggleGridSnap}
        onResetLayout={handleReset}
        onCascadeLayout={handleCascade}
        onUndoLayout={handleUndoLayout}
        onMinimizePanel={handleMinimizePanel}
      />
    </div>
  );
});
