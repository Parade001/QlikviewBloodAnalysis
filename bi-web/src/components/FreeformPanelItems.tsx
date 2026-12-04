import {
  memo,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowDownToLine,
  GripHorizontal,
  Maximize2,
  Minimize2,
  Pin,
  StickyNote,
} from 'lucide-react';
import type { CanvasPanelRect } from '../bi-core/canvasLayoutEngine';
import type { SkinPalette } from './skinStyles';
import type { FreeformPanelDef } from './FreeformCanvas';

export type ResizeMode = 'resize-se' | 'resize-sw' | 'resize-e' | 'resize-w' | 'resize-s';

export interface FreeformButtonTileProps {
  panel: FreeformPanelDef;
  rect: CanvasPanelRect;
  isDragging: boolean;
  locked: boolean;
  palette: SkinPalette;
  tx: (zh: string, en: string) => string;
  onStartTileInteraction: (panel: FreeformPanelDef, e: ReactPointerEvent<HTMLElement>) => void;
  onStartResize: (id: string, mode: ResizeMode, e: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onSendToBack: (id: string, recordUndo: boolean) => void;
  onToggleMinimize: (id: string, recordUndo: boolean) => void;
}

export const FreeformButtonTile = memo(function FreeformButtonTile({
  panel,
  rect,
  isDragging,
  locked,
  palette,
  tx,
  onStartTileInteraction,
  onStartResize,
  onPointerMove,
  onPointerUp,
  onSendToBack,
  onToggleMinimize,
}: FreeformButtonTileProps) {
  const isMin = Boolean(rect.minimized);
  const tileBoxStyle = {
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    width: isMin ? '62px' : `${rect.w}px`,
    height: isMin ? '28px' : `${rect.h}px`,
    zIndex: rect.zIndex,
  };

  return (
    <div
      data-panel-id={panel.id}
      data-panel-variant="button-tile"
      data-minimized={isMin ? 'true' : 'false'}
      data-z-index={rect.zIndex}
      style={tileBoxStyle}
      className={`group/tile absolute flex items-center rounded-xs overflow-hidden select-none [contain:layout_style] transition-shadow ${
        panel.tileClassName ?? palette.subViewBtnIdle
      } ${isDragging ? 'shadow-xl ring-2 ring-blue-500/70' : 'shadow-xs hover:shadow-md'}`}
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
        onPointerDown={(e) => onStartTileInteraction(panel, e)}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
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
                onSendToBack(panel.id, false);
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
              onToggleMinimize(panel.id, false);
            }}
            aria-label={
              isMin
                ? tx(`展开 ${panel.title}`, `Expand ${panel.title}`)
                : tx(`折叠 ${panel.title}`, `Collapse ${panel.title}`)
            }
            title={isMin ? tx('展开按钮', 'Expand button') : tx('折叠为小图标', 'Collapse to icon')}
            className="p-0.5 rounded hover:bg-black/25 transition-colors"
          >
            {isMin ? <Maximize2 className="h-2.5 w-2.5" /> : <Minimize2 className="h-2.5 w-2.5" />}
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
            onPointerDown={(e) => onStartResize(panel.id, 'resize-w', e)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="absolute left-0 top-0 bottom-2 w-1 cursor-ew-resize hover:bg-white/40"
          />
          <div
            data-tile-control="true"
            role="separator"
            aria-orientation="vertical"
            aria-label={tx(`调整 ${panel.title} 宽度`, `Resize ${panel.title} width`)}
            onPointerDown={(e) => onStartResize(panel.id, 'resize-e', e)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="absolute right-0 top-0 bottom-2 w-1 cursor-ew-resize hover:bg-white/40"
          />
          <div
            data-tile-control="true"
            role="separator"
            aria-orientation="horizontal"
            aria-label={tx(`调整 ${panel.title} 高度`, `Resize ${panel.title} height`)}
            onPointerDown={(e) => onStartResize(panel.id, 'resize-s', e)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="absolute left-2 right-2 bottom-0 h-1 cursor-ns-resize hover:bg-white/40"
          />
          <div
            data-tile-control="true"
            data-resize-handle={panel.id}
            role="separator"
            aria-label={tx(`自由缩放 ${panel.title}`, `Resize ${panel.title}`)}
            onPointerDown={(e) => onStartResize(panel.id, 'resize-se', e)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="absolute right-0 bottom-0 h-2.5 w-2.5 cursor-nwse-resize"
            title={tx('拖拽缩放按钮宽高', 'Drag to resize button')}
          />
        </>
      )}
    </div>
  );
});

export interface FreeformPanelCardProps {
  panel: FreeformPanelDef;
  rect: CanvasPanelRect;
  canvasHeight: number;
  isDragging: boolean;
  locked: boolean;
  palette: SkinPalette;
  panelNoteCount: number;
  showNotes: boolean;
  tx: (zh: string, en: string) => string;
  onBringToFront: (id: string) => void;
  onStartDrag: (id: string, e: ReactPointerEvent<HTMLElement>) => void;
  onStartResize: (id: string, mode: ResizeMode, e: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onSendToBack: (id: string, recordUndo: boolean) => void;
  onToggleMinimize: (id: string, recordUndo: boolean) => void;
  onToggleMaximize: (id: string) => void;
  onObjectContextMenu: (panelId: string, e: ReactMouseEvent<HTMLElement>) => void;
  onOpenNotesForPanel?: (panelId: string, panelTitle: string, mode: 'view' | 'add') => void;
}

export const FreeformPanelCard = memo(function FreeformPanelCard({
  panel,
  rect,
  canvasHeight,
  isDragging,
  locked,
  palette,
  panelNoteCount,
  showNotes,
  tx,
  onBringToFront,
  onStartDrag,
  onStartResize,
  onPointerMove,
  onPointerUp,
  onSendToBack,
  onToggleMinimize,
  onToggleMaximize,
  onObjectContextMenu,
  onOpenNotesForPanel,
}: FreeformPanelCardProps) {
  const isMax = Boolean(rect.maximized);
  const isMin = Boolean(rect.minimized);
  const isDetached = Boolean(panel.contextCapabilities?.isDetached);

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
      data-panel-id={panel.id}
      data-z-index={isMax ? 900 : rect.zIndex}
      data-detached={isDetached ? 'true' : 'false'}
      style={boxStyle}
      onContextMenu={(e) => onObjectContextMenu(panel.id, e)}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        if (!isDragging) {
          onBringToFront(panel.id);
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
        onPointerDown={(e) => onStartDrag(panel.id, e)}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => {
          if (!locked) {
            onToggleMaximize(panel.id);
          }
        }}
        className={`px-2 py-1 text-[11px] flex items-center justify-between gap-2 shrink-0 select-none ${
          palette.panelHeader
        } ${!locked && !isMax ? 'cursor-grab active:cursor-grabbing' : ''}`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {!locked && <GripHorizontal className="h-3 w-3 opacity-75 shrink-0" aria-hidden="true" />}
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
          {showNotes && panelNoteCount > 0 && onOpenNotesForPanel && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenNotesForPanel(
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
                  onSendToBack(panel.id, true);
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
                  onToggleMinimize(panel.id, true);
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
                  onToggleMaximize(panel.id);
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
        <div className={`flex-1 min-h-0 overflow-auto bg-white ${panel.bodyClassName ?? ''}`}>
          {panel.content}
        </div>
      )}

      {/* Resize Handles */}
      {!locked && !isMax && !isMin && (
        <>
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={tx(`从左侧调整 ${panel.title} 宽度`, `Resize ${panel.title} width from left`)}
            onPointerDown={(e) => onStartResize(panel.id, 'resize-w', e)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="absolute left-0 top-7 bottom-3 w-1.5 cursor-ew-resize hover:bg-blue-500/30"
          />
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={tx(`调整 ${panel.title} 宽度`, `Resize ${panel.title} width`)}
            onPointerDown={(e) => onStartResize(panel.id, 'resize-e', e)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="absolute right-0 top-7 bottom-3 w-1.5 cursor-ew-resize hover:bg-blue-500/30"
          />
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label={tx(`调整 ${panel.title} 高度`, `Resize ${panel.title} height`)}
            onPointerDown={(e) => onStartResize(panel.id, 'resize-s', e)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="absolute left-3 right-3 bottom-0 h-1.5 cursor-ns-resize hover:bg-blue-500/30"
          />
          <div
            role="separator"
            aria-label={tx(`从左下角自由缩放 ${panel.title}`, `Resize ${panel.title} from bottom-left`)}
            onPointerDown={(e) => onStartResize(panel.id, 'resize-sw', e)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="absolute left-0 bottom-0 h-3 w-3 cursor-nesw-resize hover:bg-blue-500/30"
            title={tx('从左下角拖拽缩放', 'Drag bottom-left corner to resize')}
          />
          <div
            data-resize-handle={panel.id}
            role="separator"
            aria-label={tx(`自由缩放 ${panel.title}`, `Resize ${panel.title}`)}
            onPointerDown={(e) => onStartResize(panel.id, 'resize-se', e)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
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
});
