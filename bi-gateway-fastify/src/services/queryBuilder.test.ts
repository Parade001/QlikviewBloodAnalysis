import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildParameterizedAggregateSql,
  stripCostFieldsFromRows,
} from './queryBuilder';
import { resolveUserContext } from '../plugins/authGuard';

test('queryBuilder rejects unknown/injected dimension names via strict allowlist', () => {
  const execUser = resolveUserContext('exec.finance')!;
  assert.throws(() => {
    buildParameterizedAggregateSql(
      {
        dimensions: ['customer; DROP TABLE DW.FACT_INVOICE_DETAIL;--'],
        metrics: ['shipDollars'],
        filters: {},
      },
      execUser,
    );
  }, /Disallowed dimension identifier/);
});

test('queryBuilder physically strips cost & margin metrics for sales rep (canViewCost=false)', () => {
  const repUser = resolveUserContext('rep.baker')!;
  const built = buildParameterizedAggregateSql(
    {
      dimensions: ['customer', 'style'],
      metrics: ['shipDollars', 'shipQty', 'totalCost', 'grossMarginAmt', 'grossMarginPct'],
      filters: {
        company: 'FFI',
        include: { year: ['2026'] },
      },
    },
    repUser,
  );

  assert.deepEqual(built.strippedCostColumns, ['TOTAL_COST', 'GROSS_MARGIN_AMT', 'GROSS_MARGIN_PCT']);
  assert.equal(built.sql.includes('TOTAL_COST'), false);
  assert.equal(built.sql.includes('GROSS_MARGIN_AMT'), false);
  assert.equal(built.sql.includes('V_FR_AUTH_USER_SCOPE'), true);
  // 验证全部条件参数化绑定，未直接拼接用户输入
  assert.equal(built.params[0], 'rep.baker');
  assert.equal(built.params[1], 'FFI');
  assert.equal(built.params[2], '2026');
});

test('queryBuilder builds zero-fanout Ship+Open FULL OUTER JOIN CTE with RBAC scope', () => {
  const execUser = resolveUserContext('exec.finance')!;
  const built = buildParameterizedAggregateSql(
    {
      dimensions: ['customerGroup', 'style', 'covers'],
      metrics: ['shipDollars', 'shipQty', 'openDollars', 'openQty'],
      filters: {
        company: 'FFI',
        include: { coverType: ['Fabric'] },
        exclude: { fiscalPeriod: ['09', '10', '11', '12'] },
      },
      shipAndOpen: true,
    },
    execUser,
  );

  assert.equal(built.sql.includes('WITH SHIP_AGG AS'), true);
  assert.equal(built.sql.includes('OPEN_AGG AS'), true);
  assert.equal(built.sql.includes('FULL OUTER JOIN OPEN_AGG O'), true);
  assert.equal(built.sql.includes('TOTAL_COST'), true);
  assert.equal(built.strippedCostColumns.length, 0);
});

test('stripCostFieldsFromRows removes cost/margin keys when canViewCost=false', () => {
  const sample = [
    {
      INVOICE_NO: '427192',
      NET_SALE_AMT: 285,
      TOTAL_COST: 190,
      GROSS_MARGIN_AMT: 95,
      MATERIAL_COST: 110,
    },
  ];
  const repRows = stripCostFieldsFromRows(sample, false);
  assert.deepEqual(repRows, [{ INVOICE_NO: '427192', NET_SALE_AMT: 285 }]);

  const execRows = stripCostFieldsFromRows(sample, true);
  assert.equal(execRows[0].TOTAL_COST, 190);
  assert.equal(execRows[0].GROSS_MARGIN_AMT, 95);
});
