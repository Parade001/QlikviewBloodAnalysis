import {
  useCallback,
  useEffect,
  useRef,
  useState,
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
  RotateCcw,
  Unlock,
} from 'lucide-react';
import type { BiSkin } from '../bi-core/types';
import {
  bringPanelToFront,
  buildScaledDefaultLayout,
  cascadePanels,
  computeAnchoredDockRect,
  computeCanvasHeight,
  isLayoutCompatible,
  mergePersistedLayout,
  movePanel,
  resizePanel,
  resizePanelBounds,
  sendPanelToBack,
  togglePanelMaximized,
  togglePanelMinimized,
  type CanvasLayoutMap,
  type CanvasPanelTemplate,
} from '../bi-core/canvasLayoutEngine';
import { getSkinPalette } from './skinStyles';

export interface FreeformPanelDef {
  id: string;
  title: string;
  headerRight?: ReactNode;
  content: ReactNode;
  /** Optional class override for content container */
  bodyClassName?: string;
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
}

export function FreeformCanvas({
  sheetId,
  skin,
  templates,
  panels,
  persistedLayout,
  onPersistLayout,
  baseWidth = 1180,
  minHeight = 560,
  anchoredDock,
}: FreeformCanvasProps) {
  const palette = getSkinPalette(skin);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [canvasWidth, setCanvasWidth] = useState<number>(baseWidth);
  const [isDesktop, setIsDesktop] = useState<boolean>(
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [locked, setLocked] = useState<boolean>(false);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [layout, setLayout] = useState<CanvasLayoutMap>(() =>
    mergePersistedLayout(templates, persistedLayout, baseWidth, baseWidth),
  );

  const hasCustomizedRef = useRef(isLayoutCompatible(templates, persistedLayout));
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevSheetIdRef = useRef(sheetId);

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

  const updateLayout = useCallback(
    (updater: (prev: CanvasLayoutMap) => CanvasLayoutMap, markCustom = true) => {
      if (markCustom) hasCustomizedRef.current = true;
      setLayout((prev) => {
        const next = updater(prev);
        schedulePersist(next);
        return next;
      });
    },
    [schedulePersist],
  );

  // Drag state stored in ref to avoid re-renders on pointermove setup
  const interactionRef = useRef<{
    mode: 'drag' | 'resize-se' | 'resize-sw' | 'resize-e' | 'resize-w' | 'resize-s';
    id: string;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    startW: number;
    startH: number;
  } | null>(null);

  const startDrag = (id: string, e: ReactPointerEvent<HTMLElement>) => {
    if (locked || !isDesktop) return;
    const targetEl = e.target as HTMLElement;
    if (targetEl.closest('button, input, select, a, label')) return;

    const rect = layout[id];
    if (!rect || rect.maximized) return;

    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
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
    };
    updateLayout((prev) => bringPanelToFront(prev, id), false);
  };

  const startResize = (
    id: string,
    mode: 'resize-se' | 'resize-sw' | 'resize-e' | 'resize-w' | 'resize-s',
    e: ReactPointerEvent<HTMLElement>,
  ) => {
    if (locked || !isDesktop) return;
    const rect = layout[id];
    if (!rect || rect.maximized || rect.minimized) return;

    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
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
    };
    updateLayout((prev) => bringPanelToFront(prev, id), false);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const active = interactionRef.current;
    if (!active) return;

    const dx = e.clientX - active.startClientX;
    const dy = e.clientY - active.startClientY;
    const snap = !e.altKey;

    if (active.mode === 'drag') {
      hasCustomizedRef.current = true;
      setLayout((prev) =>
        movePanel(prev, active.id, active.startX + dx, active.startY + dy, {
          maxWidth: canvasWidth,
          snap,
        }),
      );
    } else if (active.mode === 'resize-w' || active.mode === 'resize-sw') {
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
    if (!interactionRef.current) return;
    interactionRef.current = null;
    setActiveDragId(null);
    setLayout((current) => {
      schedulePersist(current);
      return current;
    });
  };

  const handleCascade = () => {
    const orderedIds = panels.map((p) => p.id);
    updateLayout((prev) => cascadePanels(prev, canvasWidth, orderedIds), true);
  };

  const handleReset = () => {
    hasCustomizedRef.current = false;
    const fresh = buildScaledDefaultLayout(templates, canvasWidth, baseWidth);
    setLayout(fresh);
    schedulePersist(fresh);
  };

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

  // Mobile / tablet fallback: clean stacked cards
  if (!isDesktop) {
    return (
      <div className="space-y-3">
        {panels.map((panel) => (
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
            自由画布：所有筛选卡片、图表与表格均可拖动标题栏移动、边缘/四角拉伸、点击自动置顶层叠
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCascade}
            disabled={locked}
            data-testid={`canvas-cascade-${sheetId}`}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap"
            title="将当前页所有卡片与表格按层叠窗口方式斜向平铺"
          >
            <Layers className="h-3 w-3 text-blue-700" />
            一键层叠
          </button>

          <button
            type="button"
            onClick={handleReset}
            data-testid={`canvas-reset-${sheetId}`}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            title="还原默认对齐布局"
          >
            <RotateCcw className="h-3 w-3 text-slate-600" />
            重置排版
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
            title={locked ? '已锁定卡片位置，点击解锁拖拽' : '点击锁定当前布局防止误拖'}
          >
            {locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            {locked ? '布局已锁定' : '自由拖拽中'}
          </button>
        </div>
      </div>

      {/* Free-Form Z-Index Stackable Canvas */}
      <div
        ref={canvasRef}
        data-testid={`freeform-canvas-${sheetId}`}
        style={{ height: `${canvasHeight}px` }}
        className="relative w-full rounded border border-dashed border-slate-200/90 bg-slate-100/40"
      >
        {panels.map((panel) => {
          const rect = layout[panel.id];
          if (!rect) return null;

          const isDragging = activeDragId === panel.id;
          const isMax = Boolean(rect.maximized);
          const isMin = Boolean(rect.minimized);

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

          return (
            <section
              key={panel.id}
              data-panel-id={panel.id}
              data-z-index={isMax ? 900 : rect.zIndex}
              style={boxStyle}
              onPointerDown={() => {
                if (!isDragging) {
                  updateLayout((prev) => bringPanelToFront(prev, panel.id), false);
                }
              }}
              className={`absolute flex flex-col overflow-hidden ${palette.panelBorder} ${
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
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {panel.headerRight}

                  {!locked && (
                    <div className="flex items-center gap-0.5 ml-1 pl-1 border-l border-white/25">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateLayout((prev) => sendPanelToBack(prev, panel.id), true);
                        }}
                        aria-label={`置底 ${panel.title}`}
                        title="置于底层 (Send to Back)"
                        className="p-0.5 rounded hover:bg-black/20 transition-colors"
                      >
                        <ArrowDownToLine className="h-3 w-3" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateLayout((prev) => togglePanelMinimized(prev, panel.id), true);
                        }}
                        aria-label={isMin ? `展开 ${panel.title}` : `最小化 ${panel.title}`}
                        title={isMin ? '展开卡片' : '最小化折叠'}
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
                        aria-label={isMax ? `还原 ${panel.title}` : `最大化 ${panel.title}`}
                        title={isMax ? '还原尺寸' : '最大化铺满画布'}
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
                    aria-label={`从左侧调整 ${panel.title} 宽度`}
                    onPointerDown={(e) => startResize(panel.id, 'resize-w', e)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="absolute left-0 top-7 bottom-3 w-1.5 cursor-ew-resize hover:bg-blue-500/30"
                  />
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={`调整 ${panel.title} 宽度`}
                    onPointerDown={(e) => startResize(panel.id, 'resize-e', e)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="absolute right-0 top-7 bottom-3 w-1.5 cursor-ew-resize hover:bg-blue-500/30"
                  />
                  <div
                    role="separator"
                    aria-orientation="horizontal"
                    aria-label={`调整 ${panel.title} 高度`}
                    onPointerDown={(e) => startResize(panel.id, 'resize-s', e)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="absolute left-3 right-3 bottom-0 h-1.5 cursor-ns-resize hover:bg-blue-500/30"
                  />
                  <div
                    role="separator"
                    aria-label={`从左下角自由缩放 ${panel.title}`}
                    onPointerDown={(e) => startResize(panel.id, 'resize-sw', e)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="absolute left-0 bottom-0 h-3 w-3 cursor-nesw-resize hover:bg-blue-500/30"
                    title="从左下角拖拽缩放"
                  />
                  <div
                    data-resize-handle={panel.id}
                    role="separator"
                    aria-label={`自由缩放 ${panel.title}`}
                    onPointerDown={(e) => startResize(panel.id, 'resize-se', e)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="absolute right-0 bottom-0 h-3.5 w-3.5 cursor-nwse-resize flex items-end justify-end p-0.5 group"
                    title="拖拽缩放卡片/表格宽高"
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
    </div>
  );
}
