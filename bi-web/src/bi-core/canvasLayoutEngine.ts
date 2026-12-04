export interface CanvasPanelRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  minW?: number;
  minH?: number;
  minimized?: boolean;
  maximized?: boolean;
}

export type CanvasLayoutMap = Record<string, CanvasPanelRect>;

export interface CanvasPanelTemplate {
  id: string;
  /** Fractional or reference coordinates based on baseWidth (default 1200px) */
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
  zIndex?: number;
}

export const SNAP_GRID_PX = 8;

export function snapToGrid(value: number, enabled = true): number {
  if (!enabled) return Math.round(value);
  return Math.round(value / SNAP_GRID_PX) * SNAP_GRID_PX;
}

/**
 * Scale reference template coordinates (designed for baseWidth) to the actual canvas width
 * so default layouts fill 100% of the viewport cleanly without overflow or gaps.
 */
export function buildScaledDefaultLayout(
  templates: CanvasPanelTemplate[],
  actualWidth: number,
  baseWidth = 1180,
): CanvasLayoutMap {
  const safeWidth = Math.max(760, actualWidth);
  const ratio = safeWidth / baseWidth;
  const map: CanvasLayoutMap = {};

  templates.forEach((tpl, idx) => {
    const minW = tpl.minW ?? 180;
    const minH = tpl.minH ?? 84;
    const scaledX = Math.round(tpl.x * ratio);
    const scaledW = Math.max(minW, Math.round(tpl.w * ratio));
    map[tpl.id] = {
      id: tpl.id,
      x: scaledX,
      y: tpl.y,
      w: Math.min(scaledW, safeWidth - scaledX),
      h: Math.max(minH, tpl.h),
      zIndex: tpl.zIndex ?? idx + 1,
      minW,
      minH,
      minimized: false,
      maximized: false,
    };
  });

  return map;
}

/**
 * Verify that a persisted layout matches the current sheet layout schema.
 * In particular, if the current templates include left-rail filter panels (`rail-*`)
 * but the saved layout predates unified left-rail canvases, discard the stale coordinates
 * so newly introduced rail panels never collide with old x=0 main panels.
 */
export function isLayoutCompatible(
  templates: CanvasPanelTemplate[],
  persisted: unknown,
): boolean {
  if (!persisted || typeof persisted !== 'object') return false;
  const raw = persisted as Record<string, unknown>;
  const rawKeys = Object.keys(raw);
  if (rawKeys.length === 0) return false;

  const templateHasRail = templates.some((t) => t.id.startsWith('rail-'));
  const persistedHasRail = rawKeys.some((k) => k.startsWith('rail-'));
  if (templateHasRail && !persistedHasRail) {
    return false;
  }

  const templateHasSubBtns = templates.some((t) => t.id.startsWith('subbtn-'));
  const persistedHasSubBtns = rawKeys.some((k) => k.startsWith('subbtn-'));
  if (templateHasSubBtns && !persistedHasSubBtns) {
    return false;
  }

  return templates.some((t) => Boolean(raw[t.id] && typeof raw[t.id] === 'object'));
}

/**
 * Merge a persisted layout from WEB_BI.USER_LAYOUT with current templates
 * so newly added panels always get valid defaults and removed panels are ignored.
 */
export function mergePersistedLayout(
  templates: CanvasPanelTemplate[],
  persisted: unknown,
  actualWidth: number,
  baseWidth = 1180,
): CanvasLayoutMap {
  const defaults = buildScaledDefaultLayout(templates, actualWidth, baseWidth);
  if (!isLayoutCompatible(templates, persisted)) return defaults;

  const raw = persisted as Record<string, Partial<CanvasPanelRect>>;
  const merged: CanvasLayoutMap = { ...defaults };

  for (const tpl of templates) {
    const saved = raw[tpl.id];
    if (!saved || typeof saved !== 'object') continue;
    const minW = tpl.minW ?? 180;
    const minH = tpl.minH ?? 84;
    const x = typeof saved.x === 'number' && Number.isFinite(saved.x) ? Math.max(0, saved.x) : defaults[tpl.id].x;
    const y = typeof saved.y === 'number' && Number.isFinite(saved.y) ? Math.max(0, saved.y) : defaults[tpl.id].y;
    const w = typeof saved.w === 'number' && Number.isFinite(saved.w) ? Math.max(minW, saved.w) : defaults[tpl.id].w;
    const h = typeof saved.h === 'number' && Number.isFinite(saved.h) ? Math.max(minH, saved.h) : defaults[tpl.id].h;
    const zIndex =
      typeof saved.zIndex === 'number' && Number.isFinite(saved.zIndex)
        ? Math.max(1, Math.round(saved.zIndex))
        : defaults[tpl.id].zIndex;

    merged[tpl.id] = {
      id: tpl.id,
      x,
      y,
      w,
      h,
      zIndex,
      minW,
      minH,
      minimized: Boolean(saved.minimized),
      maximized: false,
    };
  }

  return normalizeZIndices(merged);
}

export function normalizeZIndices(layout: CanvasLayoutMap): CanvasLayoutMap {
  const entries = Object.values(layout).sort((a, b) => a.zIndex - b.zIndex);
  const next: CanvasLayoutMap = {};
  entries.forEach((item, idx) => {
    next[item.id] = { ...item, zIndex: idx + 1 };
  });
  return next;
}

export function bringPanelToFront(layout: CanvasLayoutMap, id: string): CanvasLayoutMap {
  const target = layout[id];
  if (!target) return layout;

  const maxZ = Object.values(layout).reduce((max, item) => Math.max(max, item.zIndex), 0);
  if (target.zIndex === maxZ && maxZ < 500) {
    return layout;
  }

  const updated: CanvasLayoutMap = {
    ...layout,
    [id]: { ...target, zIndex: maxZ + 1 },
  };
  return maxZ >= 500 ? normalizeZIndices(updated) : updated;
}

export function sendPanelToBack(layout: CanvasLayoutMap, id: string): CanvasLayoutMap {
  const target = layout[id];
  if (!target) return layout;

  const next: CanvasLayoutMap = {};
  for (const [k, item] of Object.entries(layout)) {
    if (k === id) {
      next[k] = { ...item, zIndex: 1 };
    } else {
      next[k] = { ...item, zIndex: item.zIndex + 1 };
    }
  }
  return normalizeZIndices(next);
}

export function movePanel(
  layout: CanvasLayoutMap,
  id: string,
  nextX: number,
  nextY: number,
  options: { maxWidth?: number; snap?: boolean } = {},
): CanvasLayoutMap {
  const target = layout[id];
  if (!target) return layout;

  const snap = options.snap ?? true;
  const clampedX = Math.max(
    0,
    options.maxWidth ? Math.min(nextX, Math.max(0, options.maxWidth - 120)) : nextX,
  );
  const clampedY = Math.max(0, nextY);

  const promoted = bringPanelToFront(layout, id);
  return {
    ...promoted,
    [id]: {
      ...promoted[id],
      x: snapToGrid(clampedX, snap),
      y: snapToGrid(clampedY, snap),
    },
  };
}

export function resizePanel(
  layout: CanvasLayoutMap,
  id: string,
  nextW: number,
  nextH: number,
  options: { maxWidth?: number; snap?: boolean } = {},
): CanvasLayoutMap {
  const target = layout[id];
  if (!target) return layout;

  const snap = options.snap ?? true;
  const minW = target.minW ?? 180;
  const minH = target.minH ?? 84;
  const maxAllowedW = options.maxWidth ? Math.max(minW, options.maxWidth - target.x) : 4000;

  const clampedW = Math.min(maxAllowedW, Math.max(minW, nextW));
  const clampedH = Math.max(minH, nextH);

  const promoted = bringPanelToFront(layout, id);
  return {
    ...promoted,
    [id]: {
      ...promoted[id],
      w: snapToGrid(clampedW, snap),
      h: snapToGrid(clampedH, snap),
      minimized: false,
    },
  };
}

/**
 * Resize a panel from any edge/corner (including left `w` and bottom-left `sw` edges)
 * while preserving the anchored right edge when shrinking/expanding from the left.
 */
export function resizePanelBounds(
  layout: CanvasLayoutMap,
  id: string,
  bounds: { x: number; w: number; h: number; anchorRight?: number },
  options: { maxWidth?: number; snap?: boolean } = {},
): CanvasLayoutMap {
  const target = layout[id];
  if (!target) return layout;

  const snap = options.snap ?? true;
  const minW = target.minW ?? 168;
  const minH = target.minH ?? 80;

  let finalX = target.x;
  let finalW = bounds.w;

  if (typeof bounds.anchorRight === 'number') {
    const clampedX = Math.max(0, Math.min(bounds.x, bounds.anchorRight - minW));
    finalX = snapToGrid(clampedX, snap);
    finalW = Math.max(minW, bounds.anchorRight - finalX);
  } else {
    const maxAllowedW = options.maxWidth ? Math.max(minW, options.maxWidth - finalX) : 4000;
    finalW = snapToGrid(Math.min(maxAllowedW, Math.max(minW, bounds.w)), snap);
  }

  const finalH = snapToGrid(Math.max(minH, bounds.h), snap);
  const promoted = bringPanelToFront(layout, id);

  return {
    ...promoted,
    [id]: {
      ...promoted[id],
      x: finalX,
      w: finalW,
      h: finalH,
      minimized: false,
    },
  };
}

export function togglePanelMinimized(layout: CanvasLayoutMap, id: string): CanvasLayoutMap {
  const target = layout[id];
  if (!target) return layout;

  const promoted = bringPanelToFront(layout, id);
  return {
    ...promoted,
    [id]: {
      ...promoted[id],
      minimized: !target.minimized,
      maximized: false,
    },
  };
}

export function togglePanelMaximized(layout: CanvasLayoutMap, id: string): CanvasLayoutMap {
  const target = layout[id];
  if (!target) return layout;

  const willMaximize = !target.maximized;
  const next: CanvasLayoutMap = {};
  for (const [k, item] of Object.entries(layout)) {
    next[k] = {
      ...item,
      maximized: k === id ? willMaximize : false,
      minimized: k === id && willMaximize ? false : item.minimized,
    };
  }
  return bringPanelToFront(next, id);
}

/**
 * QlikView / Desktop MDI Auto-Cascade Stack:
 * Arranges all panels in a diagonal overlapping cascade with ascending z-index,
 * demonstrating free-form stacking & click-to-front switching immediately.
 */
export function cascadePanels(
  layout: CanvasLayoutMap,
  containerWidth: number,
  orderedIds?: string[],
): CanvasLayoutMap {
  const safeW = Math.max(760, containerWidth);
  const ids =
    orderedIds && orderedIds.length > 0
      ? orderedIds.filter((id) => Boolean(layout[id]))
      : Object.values(layout)
          .sort((a, b) => a.zIndex - b.zIndex)
          .map((item) => item.id);

  const stepX = 36;
  const stepY = 38;
  const maxCardW = Math.min(820, Math.max(460, Math.round(safeW * 0.68)));
  const next: CanvasLayoutMap = {};

  ids.forEach((id, idx) => {
    const item = layout[id];
    const x = Math.min(idx * stepX, Math.max(0, safeW - 360));
    const y = idx * stepY;
    const targetW = Math.min(Math.max(item.minW ?? 280, Math.min(item.w, maxCardW)), safeW - x);
    const targetH = Math.max(item.minH ?? 160, Math.min(item.h, 460));
    next[id] = {
      ...item,
      x: snapToGrid(x),
      y: snapToGrid(y),
      w: snapToGrid(targetW),
      h: snapToGrid(targetH),
      zIndex: idx + 1,
      minimized: false,
      maximized: false,
    };
  });

  return next;
}

export function computeCanvasHeight(layout: CanvasLayoutMap, minHeight = 620): number {
  let maxBottom = minHeight;
  for (const item of Object.values(layout)) {
    if (item.maximized) {
      maxBottom = Math.max(maxBottom, 680);
      continue;
    }
    const effectiveH = item.minimized ? 34 : item.h;
    maxBottom = Math.max(maxBottom, item.y + effectiveH + 16);
  }
  return maxBottom;
}

export interface AnchoredDockRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Computes a horizontally centered dock rect directly below an anchor panel (e.g. the 8 sub-view
 * buttons centered under `main-visual`), clamped cleanly within the canvas width.
 */
export function computeAnchoredDockRect(
  anchor: CanvasPanelRect | undefined,
  canvasWidth: number,
  options: {
    dockHeight?: number;
    gapY?: number;
    minWidth?: number;
    maxWidth?: number;
  } = {},
): AnchoredDockRect | null {
  if (!anchor || anchor.maximized) return null;

  const dockHeight = options.dockHeight ?? 78;
  const gapY = options.gapY ?? 12;
  const minWidth = options.minWidth ?? 540;
  const maxWidth = options.maxWidth ?? 820;

  const safeCanvasW = Math.max(320, canvasWidth);
  const desiredW = Math.min(Math.max(anchor.w, minWidth), maxWidth);
  const w = Math.min(desiredW, Math.max(280, safeCanvasW - 16));

  const anchorCenterX = anchor.x + anchor.w / 2;
  const rawX = anchorCenterX - w / 2;
  const x = Math.round(Math.max(8, Math.min(rawX, safeCanvasW - w - 8)));

  const anchorBottom = anchor.y + (anchor.minimized ? 30 : anchor.h);
  const y = Math.round(anchorBottom + gapY);

  return { x, y, w: Math.round(w), h: dockHeight };
}

export function cloneCanvasLayout(layout: CanvasLayoutMap): CanvasLayoutMap {
  const copy: CanvasLayoutMap = {};
  for (const [k, rect] of Object.entries(layout)) {
    copy[k] = { ...rect };
  }
  return copy;
}

export function pushLayoutHistory(
  history: CanvasLayoutMap[],
  snapshot: CanvasLayoutMap,
  maxSteps = 20,
): CanvasLayoutMap[] {
  const next = [...history, cloneCanvasLayout(snapshot)];
  return next.length > maxSteps ? next.slice(next.length - maxSteps) : next;
}

export function popLayoutHistory(history: CanvasLayoutMap[]): {
  previous: CanvasLayoutMap | null;
  remaining: CanvasLayoutMap[];
} {
  if (history.length === 0) {
    return { previous: null, remaining: [] };
  }
  const previous = cloneCanvasLayout(history[history.length - 1]);
  return {
    previous,
    remaining: history.slice(0, -1),
  };
}

/**
 * Shallow-structural equality check for two CanvasLayoutMap objects.
 * Prevents redundant setLayout() calls when switching between sheets that share
 * identical default layouts (e.g. Sales <-> Fiscal Sales) or when ResizeObserver
 * reports sub-pixel float jitter at the same rounded width.
 */
export function areCanvasLayoutsEqual(a: CanvasLayoutMap, b: CanvasLayoutMap): boolean {
  if (a === b) return true;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;

  for (let i = 0; i < keysA.length; i++) {
    const k = keysA[i];
    const ra = a[k];
    const rb = b[k];
    if (!rb) return false;
    if (
      ra.x !== rb.x ||
      ra.y !== rb.y ||
      ra.w !== rb.w ||
      ra.h !== rb.h ||
      ra.zIndex !== rb.zIndex ||
      Boolean(ra.minimized) !== Boolean(rb.minimized) ||
      Boolean(ra.maximized) !== Boolean(rb.maximized)
    ) {
      return false;
    }
  }
  return true;
}

