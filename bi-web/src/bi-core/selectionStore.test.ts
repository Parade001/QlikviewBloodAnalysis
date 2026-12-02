import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearAllUnlocked,
  createInitialSelectionState,
  goBackSelection,
  goForwardSelection,
  lockAllActiveSelections,
  setCompanySelection,
  toggleDimensionValue,
  toggleLockDimension,
  unlockAllSelections,
} from './selectionStore';
import {
  buildAssociativeList,
  determineQueryRoute,
} from './associativeEngine';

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
