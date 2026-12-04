import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HanaCircuitOpenError,
  HanaDualPoolManager,
  type HanaConnectionLike,
  type HanaPoolLike,
} from './hanaPool';
import { env } from '../config/env';

test('pool.getConnection is invoked with callback function and releases connection via disconnect()', async () => {
  const manager = new HanaDualPoolManager();
  let getConnectionArgType = '';
  let disconnectCount = 0;

  const mockPool: HanaPoolLike = {
    getConnection(cb) {
      getConnectionArgType = typeof cb;
      if (typeof cb !== 'function') {
        throw new TypeError("Invalid parameter 1 for function 'getConnection([callback])'");
      }
      const conn: HanaConnectionLike = {
        exec<T>(sql: string, params: unknown[], execCb: (err?: Error | null, rows?: T[]) => void) {
          assert.equal(sql, 'SELECT 1 AS "OK" FROM DUMMY');
          assert.deepEqual(params, []);
          execCb(null, [{ OK: 1 } as unknown as T]);
        },
        disconnect() {
          disconnectCount += 1;
        },
      };
      cb(null, conn);
    },
    clear() {
      // noop
    },
  };

  manager.attachMockPoolsForTest(mockPool);
  const rows = await manager.queryRead<{ OK: number }>('SELECT 1 AS "OK" FROM DUMMY', []);

  assert.equal(getConnectionArgType, 'function');
  assert.deepEqual(rows, [{ OK: 1 }]);
  assert.equal(disconnectCount, 1);
  assert.equal(manager.getStatus().verified, true);
});

test('verifyConnection executes DUMMY timestamp handshake and marks status verified', async () => {
  const manager = new HanaDualPoolManager();
  let executedSql = '';

  const mockPool: HanaPoolLike = {
    getConnection(cb) {
      cb(null, {
        exec<T>(sql: string, _params: unknown[], execCb: (err?: Error | null, rows?: T[]) => void) {
          executedSql = sql;
          execCb(null, [{ HANA_NOW: '2026-12-02 10:30:00.1230000' } as unknown as T]);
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

  manager.attachMockPoolsForTest(mockPool);
  const ping = await manager.verifyConnection();

  assert.equal(ping.ok, true);
  assert.equal(ping.mode, 'hana');
  assert.equal(ping.serverTimestamp, '2026-12-02 10:30:00.1230000');
  assert.match(executedSql, /SELECT 1 AS "OK", CURRENT_TIMESTAMP AS "HANA_NOW" FROM DUMMY/i);
  assert.equal(ping.status.verified, true);
  assert.equal(ping.status.circuitState, 'CLOSED');
  assert.equal(ping.status.totalQueries, 1);
  assert.equal(ping.status.peakConcurrentQueries, 1);
  assert.equal(ping.status.recentSamples.length, 1);
  assert.equal(ping.status.recentSamples[0]?.sqlLabel, 'SELECT 1 FROM DUMMY');
  assert.equal(ping.status.recentSamples[0]?.kind, 'probe');
});

test('concurrency semaphore caps in-flight SQL to HANA_MAX_CONCURRENT_QUERIES', async () => {
  const manager = new HanaDualPoolManager();
  let inFlight = 0;
  let peakInFlight = 0;

  const mockPool: HanaPoolLike = {
    getConnection(cb) {
      cb(null, {
        exec<T>(_sql: string, params: unknown[], execCb: (err?: Error | null, rows?: T[]) => void) {
          inFlight += 1;
          peakInFlight = Math.max(peakInFlight, inFlight);
          setTimeout(() => {
            inFlight -= 1;
            execCb(null, [{ IDX: params[0] } as unknown as T]);
          }, 25);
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

  manager.attachMockPoolsForTest(mockPool);
  const results = await Promise.all(
    [1, 2, 3, 4, 5].map((n) => manager.queryRead<{ IDX: number }>('SELECT ? AS IDX FROM DUMMY', [n])),
  );

  assert.equal(results.length, 5);
  assert.ok(
    peakInFlight <= env.HANA_MAX_CONCURRENT_QUERIES,
    `Expected peak concurrency <= ${env.HANA_MAX_CONCURRENT_QUERIES}, got ${peakInFlight}`,
  );
  assert.equal(manager.getStatus().activeQueries, 0);
  assert.equal(manager.getStatus().queuedQueries, 0);
});

test('circuit breaker opens after consecutive failures and recovers via verifyConnection()', async () => {
  const manager = new HanaDualPoolManager();
  let shouldFail = true;
  let getConnectionCalls = 0;

  const mockPool: HanaPoolLike = {
    getConnection(cb) {
      getConnectionCalls += 1;
      if (shouldFail) {
        cb(new Error('HANA connection reset by peer'));
        return;
      }
      cb(null, {
        exec<T>(_sql: string, _params: unknown[], execCb: (err?: Error | null, rows?: T[]) => void) {
          execCb(null, [{ HANA_NOW: '2026-12-02 10:35:00' } as unknown as T]);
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

  manager.attachMockPoolsForTest(mockPool);

  for (let i = 0; i < env.HANA_CIRCUIT_BREAKER_THRESHOLD; i += 1) {
    await assert.rejects(() => manager.queryRead('SELECT 1 FROM DUMMY'), /connection reset/i);
  }

  assert.equal(manager.getStatus().circuitState, 'OPEN');
  const callsBeforeBlocked = getConnectionCalls;

  // 熔断开启后，常规查询应直接被拦截，不再撞击 HANA
  await assert.rejects(
    () => manager.queryRead('SELECT 1 FROM DUMMY'),
    (err: unknown) => err instanceof HanaCircuitOpenError && err.statusCode === 503,
  );
  assert.equal(getConnectionCalls, callsBeforeBlocked);

  // 主动探活恢复后，熔断器关闭
  shouldFail = false;
  const ping = await manager.verifyConnection();
  assert.equal(ping.ok, true);
  assert.equal(manager.getStatus().circuitState, 'CLOSED');
  assert.equal(manager.getStatus().consecutiveFailures, 0);
});

test('querySnapshot routes bulk pulls to dedicated snapshotPool instead of interactive readPool', async () => {
  const manager = new HanaDualPoolManager();
  let readCalls = 0;
  let snapshotCalls = 0;

  const readPool: HanaPoolLike = {
    getConnection(cb) {
      readCalls += 1;
      cb(null, {
        exec<T>(_sql: string, _params: unknown[], execCb: (err?: Error | null, rows?: T[]) => void) {
          execCb(null, [{ SRC: 'read' } as unknown as T]);
        },
        disconnect() {},
      });
    },
    clear() {},
  };

  const snapshotPool: HanaPoolLike = {
    getConnection(cb) {
      snapshotCalls += 1;
      cb(null, {
        exec<T>(_sql: string, _params: unknown[], execCb: (err?: Error | null, rows?: T[]) => void) {
          execCb(null, [{ SRC: 'snapshot' } as unknown as T]);
        },
        disconnect() {},
      });
    },
    clear() {},
  };

  manager.attachMockPoolsForTest(readPool, undefined, snapshotPool);
  const snapRows = await manager.querySnapshot<{ SRC: string }>(
    'SELECT * FROM "ADS"."V_FR_SALES_LINE_DETAIL" WHERE "CALENDAR_YEAR" = ? LIMIT ?',
    [2026, 1000],
  );
  const readRows = await manager.queryRead<{ SRC: string }>('SELECT 1 FROM DUMMY', []);

  assert.deepEqual(snapRows, [{ SRC: 'snapshot' }]);
  assert.deepEqual(readRows, [{ SRC: 'read' }]);
  assert.equal(snapshotCalls, 1);
  assert.equal(readCalls, 1);
});
