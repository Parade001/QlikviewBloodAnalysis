import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDimensionStateLookup,
  computeSalesSummaryBundle,
} from './associativeEngine';
import {
  areCanvasLayoutsEqual,
  buildScaledDefaultLayout,
  movePanel,
  type CanvasPanelTemplate,
} from './canvasLayoutEngine';
import type { SalesLineSliceRow } from './types';

function makeSalesRow(overrides: Partial<SalesLineSliceRow> = {}): SalesLineSliceRow {
  return {
    company: 'SMI',
    invoiceNo: 'INV-1001',
    invoiceDate: '2026-02-15',
    year: '2026',
    quarter: 'Q1',
    month: 'Feb',
    monthNum: 2,
    yearMonth: 'Feb-2026',
    fiscalYear: '2026',
    fiscalQuarter: 'Q4',
    fiscalPeriod: '11',
    customerKey: 'SMI-C1',
    customer: 'ACME FURNITURE',
    customerGroup: 'TOP-100',
    salesRep: 'Alex Morgan',
    rsm: 'Northeast Director',
    productType: 'Sofas',
    productSubType: 'Motion',
    styleGroup: 'GRP-A',
    collection: 'COL-1',
    style: 'ST-100',
    coverType: 'Leather',
    coverSubType: 'Top Grain',
    covers: 'L-100',
    shipCity: 'Chicago',
    shipState: 'IL',
    shipZip: '60601',
    orderCode: 'STD',
    orderNo: 'ORD-1001',
    qtyShipped: 2,
    netSaleAmt: 1200,
    seatsQty: 6,
    totalCost: 720,
    grossMarginAmt: 480,
    power: 'Yes',
    powerPlus: 'No',
    powerHeadrest: 'No',
    memoryPower: 'No',
    power220v: 'No',
    swivel: 'No',
    duckCommander: 'No',
    iRecliner: 'No',
    socozi: 'No',
    lumbar: 'No',
    wirelessPower: 'No',
    nextLevel: 'No',
    wirelessCharge: 'No',
    ...overrides,
  };
}

test('computeSalesSummaryBundle returns empty zeros for empty slice', () => {
  const res = computeSalesSummaryBundle([]);
  assert.deepEqual(res.kpi, { sum: 0, avg: 0, min: 0, max: 0, marginAmt: 0, marginPct: 0 });
  assert.equal(res.byCalendarYear.total, 0);
  assert.equal(res.byCalendarYear.rows.length, 0);
  assert.equal(res.byFiscalYear.total, 0);
  assert.equal(res.byFiscalYear.rows.length, 0);
});

test('computeSalesSummaryBundle computes KPI, calendar year, and fiscal year totals in one pass', () => {
  const rows: SalesLineSliceRow[] = [
    makeSalesRow({ year: '2025', fiscalYear: '2026', netSaleAmt: 1000, grossMarginAmt: 400 }),
    makeSalesRow({ year: '2025', fiscalYear: '2025', netSaleAmt: 500, grossMarginAmt: 150 }),
    makeSalesRow({ year: '2026', fiscalYear: '2026', netSaleAmt: -200, grossMarginAmt: -50 }),
  ];

  const bundle = computeSalesSummaryBundle(rows);
  assert.equal(bundle.kpi.sum, 1300);
  assert.ok(Math.abs(bundle.kpi.avg - 1300 / 3) < 1e-6);
  assert.equal(bundle.kpi.min, -200);
  assert.equal(bundle.kpi.max, 1000);
  assert.equal(bundle.kpi.marginAmt, 500);
  assert.ok(Math.abs(bundle.kpi.marginPct - 500 / 1300) < 1e-6);

  assert.deepEqual(bundle.byCalendarYear.rows, [
    { yr: '2025', sales: 1500 },
    { yr: '2026', sales: -200 },
  ]);
  assert.deepEqual(bundle.byFiscalYear.rows, [
    { yr: '2025', sales: 500 },
    { yr: '2026', sales: 800 },
  ]);
});

test('computeSalesSummaryBundle handles 50,000 rows within 100ms', () => {
  const sample = makeSalesRow();
  const rows: SalesLineSliceRow[] = new Array(50_000);
  for (let i = 0; i < rows.length; i++) {
    rows[i] = {
      ...sample,
      year: i % 3 === 0 ? '2024' : i % 3 === 1 ? '2025' : '2026',
      fiscalYear: i % 2 === 0 ? '2025' : '2026',
      netSaleAmt: (i % 50) * 100,
    };
  }
  const t0 = performance.now();
  const res = computeSalesSummaryBundle(rows);
  const elapsed = performance.now() - t0;
  assert.equal(res.byCalendarYear.rows.length, 3);
  assert.equal(res.byFiscalYear.rows.length, 2);
  assert.ok(elapsed < 100, `Expected <100ms for 50k rows, took ${elapsed.toFixed(1)}ms`);
});

test('areCanvasLayoutsEqual detects identical vs modified canvas layouts', () => {
  const templates: CanvasPanelTemplate[] = [
    { id: 'a', x: 0, y: 0, w: 300, h: 120, zIndex: 1 },
    { id: 'b', x: 320, y: 0, w: 400, h: 200, zIndex: 2 },
  ];
  const layout1 = buildScaledDefaultLayout(templates, 1400, 1400);
  const layout2 = buildScaledDefaultLayout(templates, 1400, 1400);
  assert.equal(areCanvasLayoutsEqual(layout1, layout2), true);

  const moved = movePanel(layout1, 'a', 80, 40, { maxWidth: 1400, snap: true });
  assert.equal(areCanvasLayoutsEqual(layout1, moved), false);
});

test('buildDimensionStateLookup maps associative item states in O(1)', () => {
  const map = buildDimensionStateLookup([
    { value: '2026', state: 'selected' },
    { value: '2025', state: 'possible' },
    { value: '2024', state: 'excluded' },
  ]);
  assert.equal(map.get('2026'), 'selected');
  assert.equal(map.get('2025'), 'possible');
  assert.equal(map.get('2024'), 'excluded');
  assert.equal(map.get('2020'), undefined);
});
