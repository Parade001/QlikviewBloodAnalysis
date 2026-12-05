import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearAllIncludingLocked,
  clearAllUnlocked,
  createInitialSelectionState,
  goBackSelection,
  goForwardSelection,
  lockAllActiveSelections,
  resetClearState,
  setClearState,
  setCompanySelection,
  toggleDimensionValue,
  toggleLockDimension,
  unlockAllSelections,
} from './selectionStore';
import {
  buildAssociativeList,
  computeHistoryCubeSummary,
  computeLocalAssociativeMap,
  determineQueryRoute,
  getDescendantDimensions,
  isCubeOnlyFilterSnapshot,
  reconcileSelectionHierarchy,
} from './associativeEngine';
import { buildCsvString } from './exportHelpers';
import type { HistoryCubeRow, SalesLineSliceRow } from './types';

function makeMockRow(overrides: Partial<SalesLineSliceRow>): SalesLineSliceRow {
  return {
    company: 'FFI',
    companyName: 'Fusion Furniture',
    invoiceNo: '415001',
    invoiceLineNo: 1,
    orderNo: '408001',
    invoiceDate: '2026-01-15',
    orderDate: '2025-12-15',
    year: '2026',
    quarter: 'Q1',
    month: 'Jan',
    monthNum: 1,
    yearMonth: 'Jan-2026',
    fiscalYear: '2026',
    fiscalQuarter: 'Q4',
    fiscalPeriod: '10',
    customerKey: 'FFI-3190',
    customerCode: '3190',
    customerName: 'Raymour & Flanigan Furniture (Suf)',
    customer: 'Raymour & Flanigan Furniture (Suf) (3190)',
    customerGroup: 'Raymour & Flanigan',
    salesRep: 'Brad Pyne',
    rsm: 'Al Matthews',
    shipCity: 'Suffern',
    shipState: 'NY',
    shipZip: '10901',
    customerPo: 'PO-1',
    orderCode: 'STD',
    productType: 'Stationary',
    productSubType: 'Sofa',
    styleGroup: '28',
    collection: 'LUX 7000 HOGAN',
    style: '7004-15',
    coverType: 'Fabric',
    coverSubType: 'Fabric - Fabric',
    covers: 'Hobnob Cotton',
    configList: 'Hobnob Cotton | Manual',
    power: 'No',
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
    unitPrice: 300,
    qtyShipped: 10,
    grossSales: 3000,
    orderDiscountAmt: 60,
    netSaleAmt: 2940,
    shippedSeats: 30,
    ...overrides,
  };
}

test('SelectionStore supports history back/forward and lock protection', () => {
  let state = createInitialSelectionState();
  state = setCompanySelection(state, 'FFI');
  assert.equal(state.company, 'FFI');

  state = toggleDimensionValue(state, 'coverType', 'Fabric');
  assert.deepEqual(state.include.coverType, ['Fabric']);

  // Back should undo Cover Type selection
  state = goBackSelection(state);
  assert.equal(state.include.coverType, undefined);
  assert.equal(state.company, 'FFI');

  // Forward should restore Cover Type selection
  state = goForwardSelection(state);
  assert.deepEqual(state.include.coverType, ['Fabric']);

  // Lock active selections and attempt Clear All Unlocked
  state = lockAllActiveSelections(state);
  assert.equal(state.locked.includes('company'), true);
  assert.equal(state.locked.includes('coverType'), true);

  state = clearAllUnlocked(state);
  // Locked selections survive clearAllUnlocked
  assert.equal(state.company, 'FFI');
  assert.deepEqual(state.include.coverType, ['Fabric']);

  state = unlockAllSelections(state);
  state = clearAllUnlocked(state);
  assert.equal(state.company, 'ALL');
  assert.equal(state.include.coverType, undefined);
});

test('SelectionStore auto-clears unlocked conflicts when clicking excluded gray item, but blocks locked conflicts', () => {
  let state = createInitialSelectionState();
  state = setCompanySelection(state, 'FFI');
  state = toggleDimensionValue(state, 'coverType', 'Fabric');

  // Clicking a gray item conflicting with unlocked 'company' auto-clears company
  const resolved = toggleDimensionValue(state, 'coverType', 'Leather', {
    isExcludedGray: true,
    conflictingDims: ['company'],
  });
  assert.equal(resolved.company, 'ALL');
  assert.deepEqual(resolved.include.coverType, ['Leather']);
  assert.ok(resolved.notice?.includes('已自动清除冲突筛选'));

  // Locking 'company' blocks gray conflict switch and flashes 'company'
  const lockedState = toggleLockDimension(state, 'company');
  const blocked = toggleDimensionValue(lockedState, 'coverType', 'Leather', {
    isExcludedGray: true,
    conflictingDims: ['company'],
  });
  assert.equal(blocked.company, 'FFI');
  assert.deepEqual(blocked.flashingLockedDims, ['company']);
});

test('Single-select mode replaces Year/Quarter/Month while multi mode still allows multi-select', () => {
  let state = createInitialSelectionState();
  assert.deepEqual(state.include.year, ['2026']);

  // Clicking 2025 in singleSelect mode replaces 2026 instead of accumulating
  state = toggleDimensionValue(state, 'year', '2025', { singleSelect: true });
  assert.deepEqual(state.include.year, ['2025']);

  // Clicking sole selected 2025 again clears it
  state = toggleDimensionValue(state, 'year', '2025', { singleSelect: true });
  assert.equal(state.include.year, undefined);

  // Clicking Q1 then Q2 replaces Q1 with Q2
  state = toggleDimensionValue(state, 'quarter', 'Q1', { singleSelect: true });
  assert.deepEqual(state.include.quarter, ['Q1']);
  state = toggleDimensionValue(state, 'quarter', 'Q2', { singleSelect: true });
  assert.deepEqual(state.include.quarter, ['Q2']);

  // Ctrl+Click (multi: true) still supports multi-select
  state = toggleDimensionValue(state, 'quarter', 'Q3', { multi: true });
  assert.deepEqual(state.include.quarter, ['Q2', 'Q3']);

  // Normal single-select click after multi-select collapses back to single value
  state = toggleDimensionValue(state, 'quarter', 'Q4', { singleSelect: true });
  assert.deepEqual(state.include.quarter, ['Q4']);
});

test('Parent-child hierarchy reconciliation prunes incompatible children and respects locks', () => {
  const rows: SalesLineSliceRow[] = [
    makeMockRow({
      company: 'FFI',
      rsm: 'Al Matthews',
      salesRep: 'Brad Pyne',
      customer: 'Raymour (3190)',
      productType: 'Stationary',
      style: '7004-15',
      quarter: 'Q1',
      month: 'Jan',
      yearMonth: 'Jan-2026',
    }),
    makeMockRow({
      company: 'FFI',
      rsm: 'Phillip Gough',
      salesRep: 'House',
      customer: 'Wayfair (3857)',
      productType: 'Stationary',
      style: '7004-15',
      quarter: 'Q2',
      month: 'Apr',
      yearMonth: 'Apr-2026',
    }),
    makeMockRow({
      company: 'SMI',
      rsm: 'Al Matthews',
      salesRep: 'Hank Butler',
      customer: 'AFW (1954)',
      productType: 'Motion',
      style: '1008-12',
      coverType: 'Leather',
      quarter: 'Q1',
      month: 'Jan',
      yearMonth: 'Jan-2026',
    }),
  ];

  const reconcile = (cand: Parameters<typeof reconcileSelectionHierarchy>[1], dim: Parameters<typeof reconcileSelectionHierarchy>[2], locked: Parameters<typeof reconcileSelectionHierarchy>[3]) =>
    reconcileSelectionHierarchy(rows, cand, dim, locked, ['2024', '2025', '2026']);

  // Verify hierarchy descendants ordering
  assert.ok(getDescendantDimensions('company').includes('productType'));
  assert.ok(getDescendantDimensions('rsm').includes('salesRep'));
  assert.ok(getDescendantDimensions('quarter').includes('month'));
  assert.ok(getDescendantDimensions('shipState').includes('shipCity'));

  // 1) Switching Company from SMI -> FFI prunes SMI-only children (productType=Motion, style=1008-12)
  let state = createInitialSelectionState();
  state = setCompanySelection(state, 'SMI', reconcile);
  state = toggleDimensionValue(state, 'productType', 'Motion', { reconcile });
  state = toggleDimensionValue(state, 'style', '1008-12', { reconcile });
  state = setCompanySelection(state, 'FFI', reconcile);
  assert.equal(state.company, 'FFI');
  assert.equal(state.include.productType, undefined);
  assert.equal(state.include.style, undefined);

  // 2) Switching Quarter Q1 -> Q2 prunes incompatible child Month=Jan
  state = toggleDimensionValue(state, 'quarter', 'Q1', { singleSelect: true, reconcile });
  state = toggleDimensionValue(state, 'month', 'Jan', { singleSelect: true, reconcile });
  assert.deepEqual(state.include.month, ['Jan']);
  state = toggleDimensionValue(state, 'quarter', 'Q2', { singleSelect: true, reconcile });
  assert.deepEqual(state.include.quarter, ['Q2']);
  assert.equal(state.include.month, undefined);

  // 3) Switching RSM prunes incompatible SalesRep & Customer
  state = toggleDimensionValue(state, 'rsm', 'Al Matthews', { singleSelect: true, reconcile });
  state = toggleDimensionValue(state, 'salesRep', 'Brad Pyne', { reconcile });
  state = toggleDimensionValue(state, 'rsm', 'Phillip Gough', { singleSelect: true, reconcile });
  assert.deepEqual(state.include.rsm, ['Phillip Gough']);
  assert.equal(state.include.salesRep, undefined);

  // 4) Locked child blocks incompatible parent switch
  state = setCompanySelection(state, 'SMI', reconcile);
  state = toggleDimensionValue(state, 'productType', 'Motion', { reconcile });
  state = toggleLockDimension(state, 'productType');
  const blocked = setCompanySelection(state, 'FFI', reconcile);
  assert.equal(blocked.company, 'SMI');
  assert.deepEqual(blocked.flashingLockedDims, ['productType']);

  // 5) Mode B historical year (2022) stays possible in associative map and preserves coverType on switch
  const assoc = computeLocalAssociativeMap(
    rows,
    { company: 'ALL', include: { year: ['2026'] }, exclude: {} },
    ['year'],
    { year: ['2022', '2024', '2025', '2026'] },
    ['2024', '2025', '2026'],
  );
  const yr2022 = assoc.year.find((i) => i.value === '2022');
  assert.equal(yr2022?.state, 'possible');

  let histState = createInitialSelectionState();
  histState = toggleDimensionValue(histState, 'coverType', 'Fabric', { reconcile });
  histState = toggleDimensionValue(histState, 'yearMonth', 'Jan-2026', { singleSelect: true, reconcile });
  histState = toggleDimensionValue(histState, 'year', '2022', { singleSelect: true, reconcile });
  assert.deepEqual(histState.include.year, ['2022']);
  assert.deepEqual(histState.include.coverType, ['Fabric']);
  assert.equal(histState.include.yearMonth, undefined);
});

test('Associative list sorts Green (selected) -> White (possible) -> Gray (excluded)', () => {
  const list = buildAssociativeList(
    ['Bonded Leather', 'Duralux', 'Fabric', 'Leather'],
    new Set(['Duralux', 'Fabric']),
    ['Fabric'],
  );

  assert.deepEqual(
    list.map((i) => `${i.value}:${i.state}`),
    [
      'Fabric:selected',
      'Duralux:possible',
      'Bonded Leather:excluded',
      'Leather:excluded',
    ],
  );
});

test('Query router picks Mode A for 3-year window and Mode B for >3y history or Invoice Search', () => {
  const modeA = determineQueryRoute(
    { company: 'FFI', include: { year: ['2026'] }, exclude: {} },
    ['2024', '2025', '2026'],
    'sales',
  );
  assert.equal(modeA.mode, 'MODE_A_SLICE');

  const modeBHistory = determineQueryRoute(
    { company: 'ALL', include: { year: ['2021', '2026'] }, exclude: {} },
    ['2024', '2025', '2026'],
    'sales',
  );
  assert.equal(modeBHistory.mode, 'MODE_B_LIVE_HANA');

  const modeBInvoice = determineQueryRoute(
    { company: 'FFI', include: { year: ['2026'] }, exclude: {} },
    ['2024', '2025', '2026'],
    'invoice-search',
  );
  assert.equal(modeBInvoice.mode, 'MODE_B_LIVE_HANA');
});

test('Set Clear State, Reset Clear State, and Clear All Including Locked follow QlikView semantics', () => {
  let state = createInitialSelectionState();
  state = setCompanySelection(state, 'FFI');
  // Initial state already has year=['2026']; switch to 2025 as our Clear State baseline
  state = toggleDimensionValue(state, 'year', '2025', { singleSelect: true });
  state = setClearState(state);
  assert.equal(state.clearState?.company, 'FFI');
  assert.deepEqual(state.clearState?.include.year, ['2025']);

  // Change year + add extra filters + lock coverType
  state = toggleDimensionValue(state, 'year', '2026', { singleSelect: true });
  state = toggleDimensionValue(state, 'coverType', 'Fabric');
  state = toggleLockDimension(state, 'coverType');
  state = toggleDimensionValue(state, 'quarter', 'Q2', { singleSelect: true });

  // Clear (clearAllUnlocked) restores baseline (FFI + 2025) while preserving locked coverType and removing unlocked quarter
  state = clearAllUnlocked(state);
  assert.equal(state.company, 'FFI');
  assert.deepEqual(state.include.year, ['2025']);
  assert.deepEqual(state.include.coverType, ['Fabric']);
  assert.equal(state.include.quarter, undefined);

  // Clear All Selections (clearAllIncludingLocked) forces wipe of ALL selections and locks
  state = clearAllIncludingLocked(state);
  assert.equal(state.company, 'ALL');
  assert.deepEqual(state.include, {});
  assert.deepEqual(state.locked, []);

  // Reset Clear State removes baseline so future Clear clears to empty
  state = setCompanySelection(state, 'SMI');
  state = resetClearState(state);
  assert.equal(state.clearState, null);
  state = clearAllUnlocked(state);
  assert.equal(state.company, 'ALL');
  assert.deepEqual(state.include, {});
});

test('buildCsvString adds UTF-8 BOM, escapes quotes, and guards spreadsheet formulas', () => {
  const csv = buildCsvString(
    [
      { header: 'Customer', key: 'customer' },
      { header: 'Note', key: 'note' },
    ],
    [{ customer: 'A-Z "Furn", Inc', note: '=SUM(A1:A2)' }],
  );
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.ok(csv.includes('"A-Z ""Furn"", Inc"'));
  assert.ok(csv.includes("'=SUM(A1:A2)"));
});

test('single-pass computeLocalAssociativeMap handles multi-dim include, exclude, company, and historical Mode B years', () => {
  const rows: SalesLineSliceRow[] = [
    makeMockRow({
      company: 'FFI',
      year: '2026',
      quarter: 'Q1',
      month: 'Jan',
      coverType: 'Fabric',
      productType: 'Stationary',
    }),
    makeMockRow({
      company: 'FFI',
      year: '2026',
      quarter: 'Q2',
      month: 'Apr',
      coverType: 'Duralux',
      productType: 'Stationary',
    }),
    makeMockRow({
      company: 'SMI',
      year: '2026',
      quarter: 'Q1',
      month: 'Jan',
      coverType: 'Leather',
      productType: 'Motion',
    }),
    makeMockRow({
      company: 'SMI',
      year: '2025',
      quarter: 'Q3',
      month: 'Jul',
      coverType: 'Leather',
      productType: 'Motion',
    }),
  ];

  // Filter: company=FFI, quarter=Q1, exclude coverType=['Duralux']
  const map = computeLocalAssociativeMap(
    rows,
    {
      company: 'FFI',
      include: { quarter: ['Q1'] },
      exclude: { coverType: ['Duralux'] },
    },
    ['company', 'year', 'quarter', 'coverType', 'productType'],
    { year: ['2022', '2024', '2025', '2026'] },
    ['2024', '2025', '2026'],
  );

  // Company: FFI selected, SMI possible (since SMI has Q1 rows without Duralux)
  assert.deepEqual(
    map.company.map((i) => `${i.value}:${i.state}`),
    ['FFI:selected', 'SMI:possible'],
  );

  // Quarter: Q1 selected; Q2 excluded because the only FFI Q2 row has coverType=Duralux (excluded); Q3 excluded because it's SMI
  assert.deepEqual(
    map.quarter.map((i) => `${i.value}:${i.state}`),
    ['Q1:selected', 'Q2:excluded', 'Q3:excluded'],
  );

  // CoverType: Fabric possible (matches FFI + Q1); Duralux & Leather excluded
  assert.deepEqual(
    map.coverType.map((i) => `${i.value}:${i.state}`),
    ['Fabric:possible', 'Duralux:excluded', 'Leather:excluded'],
  );

  // ProductType: Stationary possible; Motion excluded (SMI only)
  assert.deepEqual(
    map.productType.map((i) => `${i.value}:${i.state}`),
    ['Stationary:possible', 'Motion:excluded'],
  );

  // Year: 2026 possible (matches FFI+Q1), 2022 possible (Mode B historical), 2025 excluded (SMI only)
  assert.equal(map.year.find((i) => i.value === '2026')?.state, 'possible');
  assert.equal(map.year.find((i) => i.value === '2022')?.state, 'possible');
  assert.equal(map.year.find((i) => i.value === '2025')?.state, 'excluded');
});

test('Mode B historical year selection does not falsely gray out quarter, month, or customer filters', () => {
  const rows: SalesLineSliceRow[] = [
    makeMockRow({
      company: 'FFI',
      year: '2026',
      quarter: 'Q1',
      month: 'Jan',
      customer: 'Raymour (3190)',
      salesRep: 'Brad Pyne',
    }),
    makeMockRow({
      company: 'SMI',
      year: '2025',
      quarter: 'Q3',
      month: 'Jul',
      customer: 'AFW (1954)',
      salesRep: 'Hank Butler',
    }),
  ];

  // Selecting historical year 2021 (outside 2024-2026 slice window) with company=FFI
  const map = computeLocalAssociativeMap(
    rows,
    {
      company: 'FFI',
      include: { year: ['2021'] },
      exclude: {},
    },
    ['year', 'quarter', 'month', 'customer', 'salesRep'],
    { year: ['2021', '2024', '2025', '2026'] },
    ['2024', '2025', '2026'],
  );

  assert.equal(map.year.find((i) => i.value === '2021')?.state, 'selected');
  assert.equal(map.quarter.find((i) => i.value === 'Q1')?.state, 'possible');
  assert.equal(map.month.find((i) => i.value === 'Jan')?.state, 'possible');
  assert.equal(map.customer.find((i) => i.value === 'Raymour (3190)')?.state, 'possible');
  // SMI-only customer stays excluded because company=FFI still applies
  assert.equal(map.customer.find((i) => i.value === 'AFW (1954)')?.state, 'excluded');
});

test('computeHistoryCubeSummary and isCubeOnlyFilterSnapshot aggregate all historical years accurately', () => {
  const cube: HistoryCubeRow[] = [
    {
      company: 'FFI',
      year: '2020',
      quarter: 'Q1',
      month: 'Feb',
      monthNum: 2,
      fiscalYear: '2020',
      fiscalQuarter: 'Q4',
      fiscalPeriod: '11',
      shipQty: 100,
      grossSales: 52000,
      netSaleAmt: 50000,
      shippedSeats: 300,
      totalCost: 30000,
      grossMarginAmt: 20000,
    },
    {
      company: 'SMI',
      year: '2020',
      quarter: 'Q2',
      month: 'May',
      monthNum: 5,
      fiscalYear: '2021',
      fiscalQuarter: 'Q1',
      fiscalPeriod: '02',
      shipQty: 40,
      grossSales: 21000,
      netSaleAmt: 20000,
      shippedSeats: 120,
      totalCost: 14000,
      grossMarginAmt: 6000,
    },
    {
      company: 'FFI',
      year: '2026',
      quarter: 'Q4',
      month: 'Nov',
      monthNum: 11,
      fiscalYear: '2027',
      fiscalQuarter: 'Q3',
      fiscalPeriod: '08',
      shipQty: 50,
      grossSales: 31000,
      netSaleAmt: 30000,
      shippedSeats: 150,
      totalCost: 18000,
      grossMarginAmt: 12000,
    },
  ];

  assert.equal(isCubeOnlyFilterSnapshot({ company: 'FFI', include: { year: ['2020'] }, exclude: {} }, ''), true);
  assert.equal(
    isCubeOnlyFilterSnapshot({ company: 'FFI', include: { year: ['2020'], customer: ['Raymour (3190)'] }, exclude: {} }, ''),
    false,
  );
  assert.equal(isCubeOnlyFilterSnapshot({ company: 'ALL', include: {}, exclude: {} }, 'Raymour'), false);

  // All companies, all years
  const allSummary = computeHistoryCubeSummary(cube, { company: 'ALL', include: {}, exclude: {} });
  assert.equal(allSummary.kpi.sum, 100000);
  assert.equal(allSummary.totalQty, 190);
  assert.deepEqual(allSummary.byCalendarYear.rows, [
    { yr: '2020', sales: 70000 },
    { yr: '2026', sales: 30000 },
  ]);

  // Filter FFI + exclude 2026
  const ffi2020 = computeHistoryCubeSummary(cube, {
    company: 'FFI',
    include: {},
    exclude: { year: ['2026'] },
  });
  assert.equal(ffi2020.kpi.sum, 50000);
  assert.equal(ffi2020.kpi.marginAmt, 20000);
  assert.equal(ffi2020.byYearQuarter.length, 1);
  assert.equal(ffi2020.byYearQuarter[0]?.Q1, 50000);
});



