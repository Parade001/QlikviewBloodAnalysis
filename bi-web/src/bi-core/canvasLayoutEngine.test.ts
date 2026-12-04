import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bringPanelToFront,
  buildScaledDefaultLayout,
  cascadePanels,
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
} from './canvasLayoutEngine';

const SAMPLE_TEMPLATES: CanvasPanelTemplate[] = [
  { id: 'chart', x: 0, y: 0, w: 780, h: 460, minW: 320, minH: 240 },
  { id: 'kpi', x: 792, y: 0, w: 388, h: 180, minW: 200, minH: 120 },
  { id: 'table', x: 792, y: 192, w: 388, h: 268, minW: 220, minH: 140 },
];

test('bringPanelToFront and sendPanelToBack manage z-index layering cleanly', () => {
  let layout = buildScaledDefaultLayout(SAMPLE_TEMPLATES, 1180, 1180);
  assert.equal(layout.chart.zIndex, 1);
  assert.equal(layout.kpi.zIndex, 2);
  assert.equal(layout.table.zIndex, 3);

  layout = bringPanelToFront(layout, 'chart');
  assert.ok(layout.chart.zIndex > layout.table.zIndex);

  // Calling bringPanelToFront on an already-top panel returns the exact same object reference (no-op)
  const sameRef = bringPanelToFront(layout, 'chart');
  assert.equal(sameRef, layout);

  layout = sendPanelToBack(layout, 'chart');
  assert.equal(layout.chart.zIndex, 1);
  assert.ok(layout.kpi.zIndex > 1);
  assert.ok(layout.table.zIndex > 1);
});

test('movePanel and resizePanel snap to 8px grid, clamp bounds, and promote to top z-index', () => {
  let layout = buildScaledDefaultLayout(SAMPLE_TEMPLATES, 1180, 1180);

  // Move chart overlapping kpi
  layout = movePanel(layout, 'chart', 213, 47, { maxWidth: 1180, snap: true });
  assert.equal(layout.chart.x, 216);
  assert.equal(layout.chart.y, 48);
  assert.ok(layout.chart.zIndex > layout.table.zIndex);

  // Clamp negative moves to 0
  layout = movePanel(layout, 'kpi', -50, -30, { maxWidth: 1180, snap: true });
  assert.equal(layout.kpi.x, 0);
  assert.equal(layout.kpi.y, 0);

  // Resize enforces minW / minH
  layout = resizePanel(layout, 'kpi', 90, 40, { maxWidth: 1180, snap: true });
  assert.equal(layout.kpi.w, 200);
  assert.equal(layout.kpi.h, 120);
});

test('resizePanelBounds supports left-edge resizing with anchored right edge and minW guard', () => {
  const initial = buildScaledDefaultLayout(SAMPLE_TEMPLATES, 1180, 1180);
  const rightEdge = initial.kpi.x + initial.kpi.w;

  // Stretch left edge 80px to the left -> x decreases, w increases, right edge stays anchored
  const expanded = resizePanelBounds(
    initial,
    'kpi',
    { x: initial.kpi.x - 80, w: initial.kpi.w + 80, h: 240, anchorRight: rightEdge },
    { maxWidth: 1180, snap: true },
  );
  assert.equal(expanded.kpi.x, 712);
  assert.equal(expanded.kpi.x + expanded.kpi.w, rightEdge);
  assert.equal(expanded.kpi.h, 240);

  // Attempting to collapse past minW stops at anchorRight - minW
  const clamped = resizePanelBounds(
    initial,
    'kpi',
    { x: rightEdge - 20, w: 20, h: 180, anchorRight: rightEdge },
    { maxWidth: 1180, snap: true },
  );
  assert.ok(clamped.kpi.w >= 200);
});

test('cascadePanels creates diagonal overlapping stack with ascending z-index', () => {
  const initial = buildScaledDefaultLayout(SAMPLE_TEMPLATES, 1180, 1180);
  const cascaded = cascadePanels(initial, 1180, ['chart', 'kpi', 'table']);

  assert.equal(cascaded.chart.x, 0);
  assert.equal(cascaded.chart.y, 0);
  assert.equal(cascaded.chart.zIndex, 1);

  assert.ok(cascaded.kpi.x > cascaded.chart.x);
  assert.ok(cascaded.kpi.y > cascaded.chart.y);
  assert.equal(cascaded.kpi.zIndex, 2);

  assert.ok(cascaded.table.x > cascaded.kpi.x);
  assert.ok(cascaded.table.y > cascaded.kpi.y);
  assert.equal(cascaded.table.zIndex, 3);
});

test('minimize, maximize, canvas height, and persisted layout merge work predictably', () => {
  let layout = buildScaledDefaultLayout(SAMPLE_TEMPLATES, 1180, 1180);
  layout = togglePanelMinimized(layout, 'table');
  assert.equal(layout.table.minimized, true);

  layout = togglePanelMaximized(layout, 'chart');
  assert.equal(layout.chart.maximized, true);
  assert.equal(layout.kpi.maximized, false);
  assert.ok(computeCanvasHeight(layout, 500) >= 680);

  const merged = mergePersistedLayout(
    SAMPLE_TEMPLATES,
    { kpi: { x: 100, y: 120, w: 300, h: 200, zIndex: 9 } },
    1180,
    1180,
  );
  assert.equal(merged.kpi.x, 100);
  assert.equal(merged.kpi.y, 120);
  assert.equal(merged.kpi.zIndex, 3); // normalized 1..3
  assert.equal(merged.chart.w, 780); // untouched panel keeps scaled default
});

test('mergePersistedLayout discards stale pre-rail layouts to avoid overlap when rail cards join canvas', () => {
  const unifiedTemplates: CanvasPanelTemplate[] = [
    { id: 'rail-current-selections', x: 0, y: 0, w: 244, h: 126, minW: 168, minH: 96 },
    { id: 'rail-customer-name', x: 0, y: 134, w: 244, h: 186, minW: 168, minH: 130 },
    { id: 'main-visual', x: 256, y: 0, w: 880, h: 500, minW: 400, minH: 240 },
  ];

  const staleOldLayout = {
    'main-visual': { x: 0, y: 94, w: 880, h: 508, zIndex: 4 },
  };
  assert.equal(isLayoutCompatible(unifiedTemplates, staleOldLayout), false);

  const upgraded = mergePersistedLayout(unifiedTemplates, staleOldLayout, 1436, 1436);
  assert.equal(upgraded['rail-current-selections'].x, 0);
  assert.equal(upgraded['main-visual'].x, 256);

  const compatibleSaved = {
    'rail-current-selections': { x: 40, y: 24, w: 300, h: 160, zIndex: 9 },
    'main-visual': { x: 256, y: 0, w: 880, h: 500, zIndex: 2 },
  };
  assert.equal(isLayoutCompatible(unifiedTemplates, compatibleSaved), true);
  const restored = mergePersistedLayout(unifiedTemplates, compatibleSaved, 1436, 1436);
  assert.equal(restored['rail-current-selections'].x, 40);
  assert.equal(restored['rail-current-selections'].w, 300);
  assert.ok(restored['rail-current-selections'].zIndex > restored['main-visual'].zIndex);
});

test('computeAnchoredDockRect centers dock directly under main-visual and clamps to canvas bounds', () => {
  const mainRect = {
    id: 'main-visual',
    x: 256,
    y: 94,
    w: 880,
    h: 508,
    zIndex: 8,
  };
  const dock = computeAnchoredDockRect(mainRect, 1436, {
    dockHeight: 78,
    gapY: 12,
    maxWidth: 820,
  });
  assert.ok(dock);
  assert.equal(dock.y, 94 + 508 + 12);
  assert.equal(dock.w, 820);
  // Horizontally centered under main-visual: center is 256 + 440 = 696 -> left = 696 - 410 = 286
  assert.equal(dock.x, 286);

  // When maximized, dock returns null so caller can render fallback footer cleanly
  assert.equal(computeAnchoredDockRect({ ...mainRect, maximized: true }, 1436), null);
});

test('individual subbtn-* tiles move, resize, fold independently and upgrade older layouts cleanly', () => {
  const templates: CanvasPanelTemplate[] = [
    { id: 'rail-current-selections', x: 0, y: 0, w: 244, h: 126, minW: 168, minH: 92 },
    { id: 'main-visual', x: 256, y: 94, w: 880, h: 508, minW: 360, minH: 260 },
    { id: 'subbtn-sales-analysis', x: 292, y: 614, w: 196, h: 36, minW: 112, minH: 30 },
    { id: 'subbtn-top-10-groups', x: 904, y: 658, w: 196, h: 36, minW: 112, minH: 30 },
  ];

  // Stale layout without subbtn-* keys is discarded so buttons land neatly under main-visual
  const preBtnLayout = {
    'rail-current-selections': { x: 0, y: 0, w: 244, h: 126, zIndex: 1 },
    'main-visual': { x: 256, y: 94, w: 880, h: 600, zIndex: 2 },
  };
  assert.equal(isLayoutCompatible(templates, preBtnLayout), false);

  let layout = mergePersistedLayout(templates, preBtnLayout, 1436, 1436);
  assert.equal(layout['main-visual'].h, 508);
  assert.equal(layout['subbtn-sales-analysis'].x, 292);
  assert.equal(layout['subbtn-sales-analysis'].y, 614);

  // Moving main-visual does NOT force subbtn-sales-analysis to move
  layout = movePanel(layout, 'main-visual', 320, 120, { maxWidth: 1436, snap: true });
  assert.equal(layout['subbtn-sales-analysis'].x, 292);
  assert.equal(layout['subbtn-sales-analysis'].y, 614);

  // Moving, resizing, and folding a single button tile works independently
  layout = movePanel(layout, 'subbtn-sales-analysis', 60, 220, { maxWidth: 1436, snap: true });
  layout = resizePanel(layout, 'subbtn-sales-analysis', 260, 48, { maxWidth: 1436, snap: true });
  layout = togglePanelMinimized(layout, 'subbtn-top-10-groups');

  assert.equal(layout['subbtn-sales-analysis'].x, 64);
  assert.equal(layout['subbtn-sales-analysis'].w, 264);
  assert.equal(layout['subbtn-top-10-groups'].minimized, true);
  assert.equal(layout['subbtn-sales-analysis'].minimized, false);
});

test('pushLayoutHistory and popLayoutHistory support multi-step Undo Layout with 20-step cap', () => {
  let layout = buildScaledDefaultLayout(SAMPLE_TEMPLATES, 1180, 1180);
  let history: CanvasLayoutMap[] = [];

  for (let i = 1; i <= 25; i++) {
    history = pushLayoutHistory(history, layout, 20);
    layout = movePanel(layout, 'chart', i * 8, i * 8, { maxWidth: 1180, snap: true });
  }

  // History capped at 20 steps
  assert.equal(history.length, 20);

  // Pop restores previous step (24 * 8 = 192)
  const popped = popLayoutHistory(history);
  assert.ok(popped.previous);
  assert.equal(popped.previous.chart.x, 192);
  assert.equal(popped.remaining.length, 19);

  // Empty pop returns null cleanly
  const empty = popLayoutHistory([]);
  assert.equal(empty.previous, null);
  assert.deepEqual(empty.remaining, []);
});

