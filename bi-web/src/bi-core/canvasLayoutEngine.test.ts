import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bringPanelToFront,
  buildScaledDefaultLayout,
  cascadePanels,
  computeCanvasHeight,
  mergePersistedLayout,
  movePanel,
  resizePanel,
  sendPanelToBack,
  togglePanelMaximized,
  togglePanelMinimized,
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
