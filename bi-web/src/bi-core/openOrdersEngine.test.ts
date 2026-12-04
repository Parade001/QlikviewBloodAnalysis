import test from 'node:test';
import assert from 'node:assert/strict';
import type { FilterSnapshot, OpenOrderSliceRow } from './types';
import {
  buildOpenOrdersHierarchy,
  computeOpenOrderColumnOptions,
  filterOpenOrdersLocal,
  sliceOpenOrdersHierarchy,
} from './openOrdersEngine';
import { createInitialSelectionState, setActiveSheet } from './selectionStore';

function makeSyntheticOpenOrders(count: number): OpenOrderSliceRow[] {
  const reps = ['Brad Pyne', 'Tom Mercer', 'Elena Vance', 'Marcus Cole', 'Linda Park'];
  const customers = [
    'Raymour & Flanigan (3201)',
    'Rooms To Go (1104)',
    'Ashley HomeStore (2208)',
    'Bob Discount Furniture (4401)',
    'Havertys (5502)',
  ];
  const cities = ['Abbeville', 'Albany', 'Austin', 'Dallas', 'Atlanta', 'Chicago', 'Miami'];
  const states = ['CT', 'NJ', 'TX', 'GA', 'IL', 'FL'];
  const styles = ['9772-RF', '28-15-RF', '1787', '4410-LS', '8820-SEC'];
  const statuses = ['Scheduled', 'In Production', 'Pending', 'Hold'];

  const rows: OpenOrderSliceRow[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const company: 'SMI' | 'FFI' = i % 2 === 0 ? 'SMI' : 'FFI';
    const rep = reps[i % reps.length];
    const customer = customers[i % customers.length];
    const orderNo = String(410000 + Math.floor(i / 2));
    rows[i] = {
      openOrderRowId: `OO-${i}`,
      snapshotDate: '2026-04-20',
      company,
      orderNo,
      orderLineNo: (i % 2) + 1,
      orderDate: `2026-04-${String((i % 28) + 1).padStart(2, '0')}`,
      shipDate: `2026-05-${String((i % 28) + 1).padStart(2, '0')}`,
      schedDate: i % 3 === 0 ? '' : `2026-05-${String((i % 20) + 1).padStart(2, '0')}`,
      schedStatus: statuses[i % statuses.length],
      year: '2026',
      orderQuarter: 'Q2',
      orderMonth: 'Apr',
      fiscalYear: '2026',
      customerKey: `CK-${i % customers.length}`,
      customer,
      customerName: customer,
      customerGroup: 'Regional',
      salesRep: rep,
      rsm: 'Al Henderson',
      shipCity: cities[i % cities.length],
      shipState: states[i % states.length],
      customerPo: `PO${250000 + Math.floor(i / 2)}`,
      orderCode: 'STD',
      productType: 'Motion',
      productSubType: 'Recliner',
      styleGroup: 'Group A',
      collection: 'Core',
      style: styles[i % styles.length],
      coverType: 'Fabric',
      coverSubType: 'Performance',
      covers: `Cover-${i % 15}`,
      configList: `Config-${i % 10}`,
      power: i % 2 === 0 ? 'Yes' : 'No',
      powerPlus: 'No',
      socozi: 'No',
      nextLevel: 'No',
      wirelessCharge: 'No',
      openDollars: 500 + (i % 50) * 25,
      openQty: 1 + (i % 4),
      complQty: 0,
      schedQty: i % 3 === 0 ? 0 : 1,
      seats: 1 + (i % 3),
      lateFlag: i % 7 === 0,
      isNegativeScheduled: false,
      isAbnormalOrderDate: false,
      orderLineTag1: '',
      orderLineTag2: '',
    };
  }
  return rows;
}

const EMPTY_SNAPSHOT: FilterSnapshot = {
  company: 'ALL',
  include: {},
  exclude: {},
};

test('setActiveSheet returns same reference when clicking already-active sheet with no notice', () => {
  const initial = createInitialSelectionState();
  const same = setActiveSheet(initial, initial.activeSheet);
  assert.equal(same, initial);

  const switched = setActiveSheet(initial, 'open-orders');
  assert.notEqual(switched, initial);
  assert.equal(switched.activeSheet, 'open-orders');
});

test('filterOpenOrdersLocal + computeOpenOrderColumnOptions preserve green/white/gray associative states', () => {
  const allRows = makeSyntheticOpenOrders(60);
  const filtered = filterOpenOrdersLocal(allRows, {
    localColFilters: { late: ['yes'] },
    searchQuery: '',
    onlyAnomalies: false,
  });

  assert.ok(filtered.length > 0);
  assert.ok(filtered.every((r) => r.lateFlag === true));

  const lateOpts = computeOpenOrderColumnOptions({
    col: 'late',
    allScopedOpen: allRows,
    globallyFilteredOpen: allRows,
    snapshot: EMPTY_SNAPSHOT,
    selectedValues: ['yes'],
    searchQuery: '',
    onlyAnomalies: false,
    localColFilters: { late: ['yes'] },
  });
  const yesOpt = lateOpts.find((o) => o.value === 'yes');
  const noOpt = lateOpts.find((o) => o.value === 'no');
  assert.equal(yesOpt?.state, 'selected');
  assert.equal(noOpt?.state, 'possible');

  const repOpts = computeOpenOrderColumnOptions({
    col: 'salesRep',
    allScopedOpen: allRows,
    globallyFilteredOpen: allRows.filter((r) => r.salesRep === 'Brad Pyne'),
    snapshot: { company: 'ALL', include: { salesRep: ['Brad Pyne'] }, exclude: {} },
    selectedValues: ['Brad Pyne'],
    searchQuery: '',
    onlyAnomalies: false,
    localColFilters: {},
  });
  const brad = repOpts.find((o) => o.value === 'Brad Pyne');
  assert.equal(brad?.state, 'selected');
  assert.equal(repOpts[0].value, 'Brad Pyne');
});

test('sliceOpenOrdersHierarchy caps rendered lines while keeping rep/customer/order subtotals exact', () => {
  const rows = makeSyntheticOpenOrders(500);
  const fullTree = buildOpenOrdersHierarchy(rows, null);
  const totalLines = fullTree.reduce((acc, rep) => acc + rep.totalLines, 0);
  assert.equal(totalLines, 500);

  const sliced = sliceOpenOrdersHierarchy(fullTree, 150);
  assert.ok(sliced.renderedLines >= 150 && sliced.renderedLines <= 155);
  assert.equal(sliced.renderedLines + sliced.hiddenLines, 500);

  // First rep's subtotal dollars must remain identical to the unsliced hierarchy subtotal
  assert.equal(sliced.visibleGroups[0].openDollars, fullTree[0].openDollars);
  assert.equal(sliced.visibleGroups[0].openQty, fullTree[0].openQty);
});

test('50,000-row OpenOrders lazy filter + hierarchy slice stays fast (<350ms)', () => {
  const rows = makeSyntheticOpenOrders(50_000);

  const t0 = performance.now();
  const filtered = filterOpenOrdersLocal(rows, {
    localColFilters: { schedStatus: ['Scheduled', 'In Production'] },
    searchQuery: '',
    onlyAnomalies: false,
  });
  const tree = buildOpenOrdersHierarchy(filtered, null);
  const sliced = sliceOpenOrdersHierarchy(tree, 150);
  const singleColOptions = computeOpenOrderColumnOptions({
    col: 'shipCity',
    allScopedOpen: rows,
    globallyFilteredOpen: rows,
    snapshot: EMPTY_SNAPSHOT,
    selectedValues: [],
    searchQuery: '',
    onlyAnomalies: false,
    localColFilters: { schedStatus: ['Scheduled', 'In Production'] },
  });
  const elapsedMs = performance.now() - t0;

  assert.equal(filtered.length, 25_000);
  assert.ok(sliced.renderedLines >= 150 && sliced.renderedLines <= 155);
  assert.equal(sliced.renderedLines + sliced.hiddenLines, 25_000);
  assert.ok(singleColOptions.length > 0);
  assert.ok(
    elapsedMs < 350,
    `Expected 50k-row OpenOrders filter + lazy options + hierarchy slice < 350ms, got ${elapsedMs.toFixed(1)}ms`,
  );
});
