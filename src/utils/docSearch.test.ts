import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DELIVERABLE_CATALOG,
  FFI_INVOICE_BENCHMARKS,
  OPEN_ORDERS_BENCHMARKS,
} from './migrationData';
import {
  compute2026ReconciliationBridge,
  computeFanOutOverstatement,
  computeOpenOrdersTotals,
  extractMarkdownHeadings,
  filterDeliverables,
  formatCurrency,
} from './docSearch';

test('extractMarkdownHeadings extracts h2 and h3 while ignoring fenced code blocks', () => {
  const sample = [
    '# Title',
    '## 一、核心发现',
    '```sql',
    '## Not a heading inside code',
    'SELECT * FROM ADS.V_FR_SALES_LINE_DETAIL;',
    '```',
    '### 1.1 `ADS.V_FR_SALES_LINE_DETAIL` 宽表',
  ].join('\n');

  const headings = extractMarkdownHeadings(sample);
  assert.equal(headings.length, 2);
  assert.equal(headings[0].level, 2);
  assert.equal(headings[0].text, '一、核心发现');
  assert.equal(headings[1].level, 3);
  assert.equal(headings[1].text, '1.1 ADS.V_FR_SALES_LINE_DETAIL 宽表');
});

test('filterDeliverables matches by role and full-text query', () => {
  const contentMap: Record<string, string> = {
    'dba-03': 'CREATE OR REPLACE VIEW ADS.V_FR_SALES_LINE_DETAIL AS SELECT ...',
    'dev-01': 'SELECT * FROM ADS.V_FR_SALES_LINE_DETAIL WHERE ...',
  };

  const matched = filterDeliverables(DELIVERABLE_CATALOG, contentMap, 'ADS.V_FR_SALES_LINE_DETAIL', 'all');
  assert.deepEqual(
    matched.map((m) => m.id),
    ['dba-03', 'dev-01'],
  );

  const dbaOnly = filterDeliverables(DELIVERABLE_CATALOG, contentMap, 'ADS.V_FR_SALES_LINE_DETAIL', 'dba');
  assert.deepEqual(
    dbaOnly.map((m) => m.id),
    ['dba-03'],
  );
});

test('2026 FFI Header vs Detail reconciliation bridge resolves to exact $0.00 residual', () => {
  const row2026 = FFI_INVOICE_BENCHMARKS.find((r) => r.year === 2026);
  if (!row2026) throw new Error('2026 benchmark row must exist');
  const bridge = compute2026ReconciliationBridge(row2026);
  assert.equal(bridge.totalGap, 886503.87);
  assert.equal(bridge.orderDiscountAmt, 485182.68);
  assert.equal(bridge.headerVsDetailGrossDiff, 401321.19);
  assert.equal(bridge.residual, 0);
});

test('2022 Fan-Out overstatement accurately quantifies 9.78x error', () => {
  const row2022 = FFI_INVOICE_BENCHMARKS.find((r) => r.year === 2022);
  if (!row2022) throw new Error('2022 benchmark row must exist');
  const over = computeFanOutOverstatement(row2022);
  assert.equal(over, 881782741.44);
  assert.equal(formatCurrency(row2022.trueHeaderNetSales), '$100,425,154.38');
});

test('OpenOrders combined totals equal verified SMI + FFI benchmark', () => {
  const totals = computeOpenOrdersTotals(OPEN_ORDERS_BENCHMARKS);
  assert.equal(totals.rowCount, 22391);
  assert.equal(totals.distinctOrders, 7694);
  assert.equal(totals.openDollars, 21924847.26);
  assert.equal(totals.qtyOpen, 71597);
});
