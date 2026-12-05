import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { HanaDualPoolManager, hanaPool, type HanaPoolLike } from '../plugins/hanaPool';
import type { BiUserContext } from '../plugins/authGuard';
import { biDataEngine } from './biDataEngine';
import { HanaSnapshotService } from './hanaSnapshotService';

const ADMIN_USER: BiUserContext = {
  username: 'exec.finance',
  displayName: 'Sarah Chen',
  roleTitle: 'VP Finance',
  scopeType: 'ALL',
  scopeValue: 'ALL',
  scopeHash: 'admin_all',
  allowedCompanies: ['SMI', 'FFI'],
  allowedSalesReps: null,
  canViewCost: true,
  canExportRaw: true,
  canEditMasterData: true,
  tabs: ['how-to', 'sales', 'fiscal-sales', 'open-orders', 'invoice-search'],
};

function createMockHanaPool(opts?: {
  failAfterCalls?: number;
  queriedSalesYears?: number[];
}): HanaPoolLike {
  let callIndex = 0;
  return {
    getConnection(cb) {
      callIndex += 1;
      if (opts?.failAfterCalls && callIndex > opts.failAfterCalls) {
        cb(new Error('HANA OOM crash during pull'));
        return;
      }
      cb(null, {
        exec<T>(sql: string, params: unknown[], execCb: (err?: Error | null, rows?: T[]) => void) {
          if (/FROM DUMMY/i.test(sql)) {
            execCb(null, [{ OK: 1, HANA_NOW: '2026-12-02 03:00:05' } as unknown as T]);
            return;
          }
          if (/GROUP BY/i.test(sql) && /V_FR_SALES_LINE_DETAIL/i.test(sql)) {
            execCb(null, [
              {
                COMPANY_CODE: 'FFI',
                CALENDAR_YEAR: 2021,
                CALENDAR_QUARTER: 'Q2',
                CALENDAR_MONTH: 5,
                MONTH_SHORT_NAME: 'May',
                FISCAL_YEAR: '2022',
                FISCAL_QUARTER: 'Q1',
                FISCAL_PERIOD: '02',
                SHIP_QTY: 20,
                GROSS_SALES: 8500,
                NET_SALE_AMT: 8000,
                SHIP_SEATS: 60,
                TOTAL_COST: 5200,
                GROSS_MARGIN_AMT: 2800,
              } as unknown as T,
              {
                COMPANY_CODE: 'FFI',
                CALENDAR_YEAR: 2026,
                CALENDAR_QUARTER: 'Q4',
                CALENDAR_MONTH: 11,
                MONTH_SHORT_NAME: 'Nov',
                FISCAL_YEAR: '2027',
                FISCAL_QUARTER: 'Q3',
                FISCAL_PERIOD: '08',
                SHIP_QTY: 10,
                GROSS_SALES: 3200,
                NET_SALE_AMT: 3000,
                SHIP_SEATS: 30,
                TOTAL_COST: 2000,
                GROSS_MARGIN_AMT: 1000,
              } as unknown as T,
            ]);
            return;
          }
          if (/V_FR_SALES_LINE_DETAIL/i.test(sql)) {
            const queriedYear = Number(params[0]);
            opts?.queriedSalesYears?.push(queriedYear);
            if (queriedYear !== 2026) {
              execCb(null, []);
              return;
            }
            execCb(null, [
              {
                COMPANY_CODE: 'FFI',
                COMPANY_NAME: 'Fusion Furniture',
                INVOICE_NO: 'INV-90001',
                INVOICE_LINE_NO: 1,
                ORDER_NO: 'ORD-80001',
                INVOICE_DATE: '2026-11-15',
                ORDER_DATE: '2026-10-20',
                REQUEST_DATE: '2026-11-15',
                CALENDAR_YEAR: 2026,
                CALENDAR_QUARTER: 'Q4',
                CALENDAR_MONTH: 11,
                MONTH_SHORT_NAME: 'Nov',
                YEAR_MONTH: 'Nov-2026',
                FISCAL_YEAR: '2027',
                FISCAL_QUARTER: 'Q3',
                FISCAL_PERIOD: '08',
                CUSTOMER_KEY: 'FFI-3190',
                CUSTOMER_CODE: '3190',
                CUSTOMER_NAME: 'Raymour & Flanigan',
                CUSTOMER_NAME_NUMBER: 'Raymour & Flanigan (3190)',
                CUSTOMER_GROUP_SFI: 'Raymour & Flanigan',
                SALES_REP_NAME: 'Brad Pyne',
                SALES_MANAGER_NAME: 'Al Matthews',
                STYLE: '7004-15',
                STYLE_GROUP: '28',
                PRODUCT_TYPE_L1: 'Stationary',
                COVER_TYPE_NAME: 'Fabric',
                QTY_SHIPPED: 10,
                GROSS_SALES: 3200,
                ORDER_DISCOUNT_AMT: 200,
                NET_SALE_AMT: 3000,
                SHIPPED_ITEM_VOLUME: 30,
                TOTAL_COST: 2000,
                GROSS_MARGIN_AMT: 1000,
                IS_CREDIT_MEMO: 0,
                IS_ZERO_DOLLAR_LINE: 0,
              } as unknown as T,
            ]);
            return;
          }
          if (/V_FR_INVOICE_SEARCH/i.test(sql)) {
            const queriedYear = Number(params[0]);
            if (queriedYear !== 2026) {
              execCb(null, []);
              return;
            }
            execCb(null, [
              {
                COMPANY_CODE: 'FFI',
                INVOICE_NO: 'INV-90001',
                ORDER_NO: 'ORD-80001',
                INVOICE_YEAR: 2026,
                INVOICE_DATE: '2026-11-15',
                ORDER_DATE: '2026-10-20',
                REQUEST_DATE: '2026-11-15',
                FISCAL_YEAR: '2027',
                CUSTOMER_KEY: 'FFI-3190',
                CUSTOMER_CODE: '3190',
                CUSTOMER_NAME: 'Raymour & Flanigan',
                SALES_REP_NAME: 'Brad Pyne',
                SALES_MANAGER_NAME: 'Al Matthews',
                INV_HDR_NET_SALES: 3050,
                FREIGHT_AMT: 50,
                FUEL_SURCHARGE: 0,
                DETAIL_LINE_COUNT: 1,
                TOTAL_QTY_SHIPPED: 10,
                DETAIL_NET_SALE_AMT: 3000,
                DETAIL_TOTAL_COST: 2000,
                DETAIL_GROSS_MARGIN_AMT: 1000,
              } as unknown as T,
            ]);
            return;
          }
          if (/V_FR_OPEN_ORDERS_DETAIL/i.test(sql)) {
            execCb(null, [
              {
                OPEN_ORDER_ROW_ID: 'FFI-ORD-999-1',
                SNAPSHOT_DATE: '2026-12-02',
                COMPANY_CODE: 'FFI',
                ORDER_NO: 'ORD-999',
                ORDER_LINE_NO: 1,
                ORDER_DATE: '2026-11-28',
                ORDER_YEAR: 2026,
                ORDER_FISCAL_YEAR: '2027',
                CUSTOMER_KEY: 'FFI-3190',
                CUSTOMER_NAME: 'Raymour & Flanigan',
                CUSTOMER_NAME_NUMBER: 'Raymour & Flanigan (3190)',
                SALES_REP_NAME: 'Brad Pyne',
                SALES_MANAGER_NAME: 'Al Matthews',
                STYLE: '7004-15',
                OPEN_DOLLARS: 4500,
                QTY_OPEN: 15,
                QTY_COMPLETE: 0,
                QTY_SCHEDULED: 15,
                ORDER_ITEM_VOLUME: 45,
                LATE_FLAG: 'N',
                IS_NEGATIVE_SCHEDULED: 0,
                IS_ABNORMAL_ORDER_DATE: 0,
              } as unknown as T,
            ]);
            return;
          }
          execCb(null, []);
        },
        disconnect() {
          // noop
        },
      });
    },
    clear() {
      // noop
    },
  };
}

test('syncFromHana persists gzipped snapshot atomically, hydrates from disk, and survives mid-pull HANA crashes', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hana-snap-test-'));
  const origSales = biDataEngine.salesLines;
  const origHeaders = biDataEngine.invoiceHeaders;
  const origOpen = biDataEngine.openOrders;
  const origCube = biDataEngine.historyMonthlyCube;
  const origBatch = biDataEngine.batchId;
  const origEtlDate = biDataEngine.etlDate;
  const origOrigin = biDataEngine.dataOrigin;

  try {
    const testPool = new HanaDualPoolManager();
    const queriedSalesYears: number[] = [];
    const readProbePool = createMockHanaPool();
    const dedicatedSnapPool = createMockHanaPool({ queriedSalesYears });
    testPool.attachMockPoolsForTest(readProbePool, undefined, dedicatedSnapPool);
    const svc = new HanaSnapshotService({ sliceDir: tmpDir, pool: testPool });

    const syncRes = await svc.syncFromHana('unit-test-overnight');
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.meta?.rowCounts.salesLines, 1);
    assert.equal(syncRes.meta?.rowCounts.invoiceHeaders, 1);
    assert.equal(syncRes.meta?.rowCounts.openOrders, 1);
    assert.deepEqual(queriedSalesYears, [2026, 2025, 2024]);
    assert.equal(biDataEngine.dataOrigin, 'hana-snapshot');
    assert.equal(biDataEngine.salesLines[0]?.invoiceNo, 'INV-90001');

    // Verify files exist on disk under master/ (including all-history cube)
    const metaRaw = await fs.readFile(path.join(tmpDir, 'master', 'snapshot-meta.json'), 'utf8');
    const meta = JSON.parse(metaRaw) as { rowCounts: { salesLines: number } };
    assert.equal(meta.rowCounts.salesLines, 1);
    const cubeFileStat = await fs.stat(path.join(tmpDir, 'master', 'history_monthly_cube.json.gz'));
    assert.ok(cubeFileStat.size > 0);
    assert.deepEqual(biDataEngine.getAllCalendarYears(ADMIN_USER), ['2021', '2026']);

    // Simulate server restart hydrating purely from disk with NO live HANA pool
    biDataEngine.salesLines = [];
    biDataEngine.historyMonthlyCube = [];
    biDataEngine.dataOrigin = 'preview-mirror';
    const coldPool = new HanaDualPoolManager();
    const coldSvc = new HanaSnapshotService({ sliceDir: tmpDir, pool: coldPool });
    const hydrated = await coldSvc.hydrateFromDisk();
    assert.equal(hydrated.loaded, true);
    assert.equal(coldSvc.hasDiskHistoryCube(), true);
    assert.equal(biDataEngine.dataOrigin, 'hana-snapshot');
    assert.equal(biDataEngine.salesLines.length, 1);
    assert.equal(biDataEngine.salesLines[0]?.netSaleAmt, 3000);
    assert.equal(biDataEngine.historyMonthlyCube.length, 2);
    assert.deepEqual(biDataEngine.getAllCalendarYears(ADMIN_USER), ['2021', '2026']);

    // Simulate HANA crashing mid-pull (fails on 3rd SQL call): old snapshot stays intact!
    const crashPool = new HanaDualPoolManager();
    crashPool.attachMockPoolsForTest(createMockHanaPool({ failAfterCalls: 2 }));
    const crashSvc = new HanaSnapshotService({ sliceDir: tmpDir, pool: crashPool });
    await crashSvc.hydrateFromDisk();
    const failedSync = await crashSvc.syncFromHana('crash-test');
    assert.equal(failedSync.ok, false);
    assert.match(failedSync.error ?? '', /HANA OOM crash/i);
    assert.equal(biDataEngine.salesLines.length, 1);
    assert.equal(biDataEngine.salesLines[0]?.invoiceNo, 'INV-90001');

    // Simulate daytime HANA crash:
    // (a) Pure company/time historical rollup hits zero-HANA history-cube-cache directly (0 HANA calls!)
    hanaPool.attachMockPoolsForTest({
      getConnection(cb) {
        cb(new Error('HANA socket closed unexpectedly'));
      },
      clear() {
        // noop
      },
    });
    const cubeFastRes = await biDataEngine.runAggregateQuery(
      {
        dimensions: ['year'],
        metrics: ['shipDollars', 'shipQty'],
        filters: { company: 'FFI' },
      },
      ADMIN_USER,
    );
    assert.equal(cubeFastRes.engine, 'history-cube-cache');
    assert.equal(Boolean(cubeFastRes.degraded), false);
    assert.equal(cubeFastRes.rows.length, 2);
    assert.equal(
      cubeFastRes.rows.find((r) => r.year === '2021')?.shipDollars,
      8000,
    );

    // (b) Non-cube dimension (customer) attempts HANA and seamlessly falls back to local HANA snapshot!
    const fallbackRes = await biDataEngine.runAggregateQuery(
      {
        dimensions: ['customer'],
        metrics: ['shipDollars', 'shipQty'],
        filters: { company: 'FFI' },
      },
      ADMIN_USER,
    );
    assert.equal(fallbackRes.engine, 'hana-snapshot-fallback');
    assert.equal(fallbackRes.degraded, true);
    assert.match(fallbackRes.fallbackReason ?? '', /socket closed/i);
    assert.equal(fallbackRes.rows.length, 1);
    assert.equal(fallbackRes.rows[0]?.shipDollars, 3000);
  } finally {
    await hanaPool.close();
    biDataEngine.salesLines = origSales;
    biDataEngine.invoiceHeaders = origHeaders;
    biDataEngine.openOrders = origOpen;
    biDataEngine.historyMonthlyCube = origCube;
    biDataEngine.batchId = origBatch;
    biDataEngine.etlDate = origEtlDate;
    biDataEngine.dataOrigin = origOrigin;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('syncFromHana handles >150,000 rows in a single year chunk without V8 call stack overflow', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hana-snap-large-'));
  const origSales = biDataEngine.salesLines;
  const origHeaders = biDataEngine.invoiceHeaders;
  const origOpen = biDataEngine.openOrders;
  const origCube = biDataEngine.historyMonthlyCube;
  const origBatch = biDataEngine.batchId;
  const origEtlDate = biDataEngine.etlDate;
  const origOrigin = biDataEngine.dataOrigin;

  try {
    const LARGE_COUNT = 150_000;
    const sampleRow = {
      COMPANY_CODE: 'FFI',
      COMPANY_NAME: 'Fusion Furniture',
      INVOICE_NO: 'INV-BIG-1',
      INVOICE_LINE_NO: 1,
      ORDER_NO: 'ORD-BIG-1',
      INVOICE_DATE: '2026-11-15',
      ORDER_DATE: '2026-10-20',
      REQUEST_DATE: '2026-11-15',
      CALENDAR_YEAR: 2026,
      CALENDAR_QUARTER: 'Q4',
      CALENDAR_MONTH: 11,
      MONTH_SHORT_NAME: 'Nov',
      YEAR_MONTH: 'Nov-2026',
      FISCAL_YEAR: '2027',
      FISCAL_QUARTER: 'Q3',
      FISCAL_PERIOD: '08',
      CUSTOMER_KEY: 'FFI-3190',
      CUSTOMER_CODE: '3190',
      CUSTOMER_NAME: 'Raymour & Flanigan',
      CUSTOMER_NAME_NUMBER: 'Raymour & Flanigan (3190)',
      CUSTOMER_GROUP_SFI: 'Raymour & Flanigan',
      SALES_REP_NAME: 'Brad Pyne',
      SALES_MANAGER_NAME: 'Al Matthews',
      STYLE: '7004-15',
      STYLE_GROUP: '28',
      PRODUCT_TYPE_L1: 'Stationary',
      COVER_TYPE_NAME: 'Fabric',
      QTY_SHIPPED: 1,
      GROSS_SALES: 100,
      ORDER_DISCOUNT_AMT: 0,
      NET_SALE_AMT: 100,
      SHIPPED_ITEM_VOLUME: 1,
      TOTAL_COST: 60,
      GROSS_MARGIN_AMT: 40,
      IS_CREDIT_MEMO: 0,
      IS_ZERO_DOLLAR_LINE: 0,
    };

    const largePool: HanaPoolLike = {
      getConnection(cb) {
        cb(null, {
          exec<T>(sql: string, params: unknown[], execCb: (err?: Error | null, rows?: T[]) => void) {
            if (/FROM DUMMY/i.test(sql)) {
              execCb(null, [{ OK: 1, HANA_NOW: '2026-12-04 16:30:00' } as unknown as T]);
              return;
            }
            if (/V_FR_SALES_LINE_DETAIL/i.test(sql) && Number(params[0]) === 2026) {
              const rows = new Array(LARGE_COUNT).fill(sampleRow) as unknown as T[];
              execCb(null, rows);
              return;
            }
            execCb(null, []);
          },
          disconnect() {},
        });
      },
      clear() {},
    };

    const poolMgr = new HanaDualPoolManager();
    poolMgr.attachMockPoolsForTest(largePool, undefined, largePool);
    const svc = new HanaSnapshotService({ sliceDir: tmpDir, pool: poolMgr });

    const res = await svc.syncFromHana('large-chunk-stack-test');
    assert.equal(res.ok, true);
    assert.equal(res.meta?.rowCounts.salesLines, LARGE_COUNT);
    assert.equal(biDataEngine.salesLines.length, LARGE_COUNT);
  } finally {
    biDataEngine.salesLines = origSales;
    biDataEngine.invoiceHeaders = origHeaders;
    biDataEngine.openOrders = origOpen;
    biDataEngine.historyMonthlyCube = origCube;
    biDataEngine.batchId = origBatch;
    biDataEngine.etlDate = origEtlDate;
    biDataEngine.dataOrigin = origOrigin;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
