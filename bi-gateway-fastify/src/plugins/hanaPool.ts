import { env } from '../config/env';

export interface HanaConnectionLike {
  connect?(params: Record<string, unknown>, cb: (err?: Error | null) => void): void;
  exec<T = Record<string, unknown>>(
    sql: string,
    params: unknown[],
    cb: (err?: Error | null, rows?: T[]) => void,
  ): void;
  disconnect(cb?: () => void): void;
}

export interface HanaPoolLike {
  getConnection(
    cb: (err?: Error | null, conn?: HanaConnectionLike) => void,
  ): void;
  clear(): void;
}

interface HanaClientModule {
  createPool(
    params?: Record<string, unknown>,
    poolProps?: Record<string, unknown>,
  ): HanaPoolLike;
}

export interface HanaQueryTelemetrySample {
  id: number;
  timestamp: string;
  kind: 'probe' | 'query' | 'write';
  sqlLabel: string;
  durationMs: number;
  ok: boolean;
  isSlow: boolean;
  error?: string;
}

export interface HanaPoolStatus {
  mode: 'hana' | 'preview-mirror';
  readPoolReady: boolean;
  writePoolReady: boolean;
  hostConfigured: boolean;
  verified: boolean;
  lastVerifiedAt: string | null;
  latencyMs: number | null;
  serverTimestamp: string | null;
  circuitState: 'CLOSED' | 'OPEN';
  consecutiveFailures: number;
  circuitThreshold: number;
  circuitRetryAfterSec: number;
  readPoolMax: number;
  maxConcurrentQueries: number;
  activeQueries: number;
  queuedQueries: number;
  peakConcurrentQueries: number;
  slowQueryThresholdMs: number;
  totalQueries: number;
  slowQueryCount: number;
  recentSamples: HanaQueryTelemetrySample[];
  lastError: string | null;
  message: string;
}

export interface HanaPingResult {
  ok: boolean;
  mode: 'hana' | 'preview-mirror';
  latencyMs: number;
  serverTimestamp: string | null;
  error?: string;
  status: HanaPoolStatus;
}

export class HanaCircuitOpenError extends Error {
  readonly statusCode = 503;
  readonly retryAfterSec: number;

  constructor(retryAfterSec: number) {
    super(
      `SAP HANA 熔断保护已触发，为避免压垮数据库已暂停直连请求，将在 ${retryAfterSec} 秒后自动恢复试探`,
    );
    this.name = 'HanaCircuitOpenError';
    this.retryAfterSec = retryAfterSec;
  }
}

export class HanaDualPoolManager {
  private clientModule: HanaClientModule | null = null;
  private readPool: HanaPoolLike | null = null;
  private snapshotPool: HanaPoolLike | null = null;
  private writePool: HanaPoolLike | null = null;
  private initAttempted = false;
  private lastError: string | null = null;

  // 真实握手验证状态（必须经 SELECT CURRENT_TIMESTAMP FROM DUMMY 才置 verified=true）
  private verified = false;
  private lastVerifiedAt: string | null = null;
  private lastLatencyMs: number | null = null;
  private serverTimestamp: string | null = null;

  // 低压防崩溃保护：并发排队信号量 + 连续失败熔断器 + 慢查询遥测环形缓冲
  private activeQueries = 0;
  private peakConcurrentQueries = 0;
  private waitQueue: Array<() => void> = [];
  private consecutiveFailures = 0;
  private circuitOpenUntil = 0;
  private readonly slowQueryThresholdMs = 1000;
  private sampleSeq = 0;
  private totalQueries = 0;
  private slowQueryCount = 0;
  private recentSamples: HanaQueryTelemetrySample[] = [];

  async initialize(): Promise<HanaPoolStatus> {
    if (this.initAttempted) {
      return this.getStatus();
    }
    this.initAttempted = true;

    if (!env.IS_HANA_CONFIGURED) {
      return this.getStatus();
    }

    try {
      const moduleName = '@sap/hana-client';
      const mod = (await import(moduleName)) as unknown as {
        default?: HanaClientModule;
      } & HanaClientModule;
      this.clientModule = mod.default ?? mod;

      const serverNode = `${env.HANA_HOST}:${env.HANA_PORT}`;
      const baseParams: Record<string, unknown> = {
        serverNode,
        encrypt: env.HANA_ENCRYPT_BOOL ? 'true' : 'false',
        sslValidateCertificate: env.HANA_SSL_VALIDATE_CERT_BOOL ? 'true' : 'false',
        communicationTimeout: env.HANA_QUERY_TIMEOUT_MS,
      };
      if (env.HANA_DATABASE) {
        baseParams.databaseName = env.HANA_DATABASE;
      }

      // 低压连接池参数：默认最多 3 条只读连接 / 60s 空闲回收 / pingCheck 防 HANA 重启断连死连接
      this.readPool = this.clientModule.createPool(
        {
          ...baseParams,
          uid: env.HANA_RO_USER,
          pwd: env.HANA_RO_PASSWORD,
        },
        {
          maxConnectedOrPooled: env.HANA_READ_POOL_MAX,
          poolCapacity: Math.min(env.HANA_READ_POOL_IDLE, env.HANA_READ_POOL_MAX),
          maxPooledIdleTime: 60,
          pingCheck: true,
        },
      );

      // 独立快照拉取连接池：单连接上限 + 0 空闲常驻 + 独立长 socket 超时（默认 180s），
      // 避免大表拉取被交互只读池 15s communicationTimeout 误杀（[89012] Socket recv timeout），且拉完立即释放不占连接
      const snapshotSocketTimeoutMs = Math.max(
        env.HANA_QUERY_TIMEOUT_MS,
        env.HANA_SNAPSHOT_TIMEOUT_MS,
      );
      this.snapshotPool = this.clientModule.createPool(
        {
          ...baseParams,
          communicationTimeout: snapshotSocketTimeoutMs,
          uid: env.HANA_RO_USER,
          pwd: env.HANA_RO_PASSWORD,
        },
        {
          maxConnectedOrPooled: 1,
          poolCapacity: 0,
          maxPooledIdleTime: 15,
          pingCheck: true,
        },
      );

      if (env.IS_HANA_WRITE_CONFIGURED) {
        this.writePool = this.clientModule.createPool(
          {
            ...baseParams,
            uid: env.HANA_RW_USER,
            pwd: env.HANA_RW_PASSWORD,
          },
          {
            maxConnectedOrPooled: env.HANA_WRITE_POOL_MAX,
            poolCapacity: 1,
            maxPooledIdleTime: 30,
            pingCheck: true,
          },
        );
      }
      this.lastError = null;

      // 启动时执行 1 次轻量真握手（SELECT CURRENT_TIMESTAMP FROM DUMMY），避免“假连通”
      await this.verifyConnection();
    } catch (error) {
      this.lastError =
        error instanceof Error
          ? error.message
          : 'Unable to initialize @sap/hana-client pool';
      this.readPool = null;
      this.snapshotPool = null;
      this.writePool = null;
      this.verified = false;
    }

    return this.getStatus();
  }

  // 供单元测试注入自定义连接池验证 getConnection(callback)、并发限流、长超时快照池与熔断逻辑
  attachMockPoolsForTest(
    readPool: HanaPoolLike,
    writePool?: HanaPoolLike,
    snapshotPool?: HanaPoolLike,
  ): void {
    this.readPool = readPool;
    this.snapshotPool = snapshotPool ?? null;
    this.writePool = writePool ?? null;
    this.initAttempted = true;
    this.lastError = null;
    this.verified = false;
    this.consecutiveFailures = 0;
    this.circuitOpenUntil = 0;
    this.activeQueries = 0;
    this.peakConcurrentQueries = 0;
    this.waitQueue = [];
    this.totalQueries = 0;
    this.slowQueryCount = 0;
    this.recentSamples = [];
  }

  private summarizeSqlLabel(sql: string): string {
    if (/FROM\s+DUMMY\b/i.test(sql)) {
      return 'SELECT 1 FROM DUMMY';
    }
    const tableMatch = sql.match(
      /(?:FROM|INTO|UPDATE)\s+"?([A-Za-z0-9_]+)"?\."?([A-Za-z0-9_]+)"?/i,
    );
    if (tableMatch) {
      return `${tableMatch[1].toUpperCase()}.${tableMatch[2].toUpperCase()}`;
    }
    return 'SAP HANA SQL';
  }

  private pushTelemetrySample(sample: Omit<HanaQueryTelemetrySample, 'id' | 'isSlow'>): void {
    this.sampleSeq += 1;
    this.totalQueries += 1;
    const isSlow = sample.durationMs >= this.slowQueryThresholdMs;
    if (isSlow) {
      this.slowQueryCount += 1;
    }
    this.recentSamples.push({
      ...sample,
      id: this.sampleSeq,
      isSlow,
    });
    if (this.recentSamples.length > 24) {
      this.recentSamples.splice(0, this.recentSamples.length - 24);
    }
  }

  private getCircuitState(): 'CLOSED' | 'OPEN' {
    if (this.circuitOpenUntil > Date.now()) {
      return 'OPEN';
    }
    return 'CLOSED';
  }

  getStatus(): HanaPoolStatus {
    const circuitState = this.getCircuitState();
    const circuitRetryAfterSec =
      circuitState === 'OPEN'
        ? Math.max(1, Math.ceil((this.circuitOpenUntil - Date.now()) / 1000))
        : 0;
    const baseMetrics = {
      verified: this.verified,
      lastVerifiedAt: this.lastVerifiedAt,
      latencyMs: this.lastLatencyMs,
      serverTimestamp: this.serverTimestamp,
      circuitState,
      consecutiveFailures: this.consecutiveFailures,
      circuitThreshold: env.HANA_CIRCUIT_BREAKER_THRESHOLD,
      circuitRetryAfterSec,
      readPoolMax: env.HANA_READ_POOL_MAX,
      maxConcurrentQueries: env.HANA_MAX_CONCURRENT_QUERIES,
      activeQueries: this.activeQueries,
      queuedQueries: this.waitQueue.length,
      peakConcurrentQueries: this.peakConcurrentQueries,
      slowQueryThresholdMs: this.slowQueryThresholdMs,
      totalQueries: this.totalQueries,
      slowQueryCount: this.slowQueryCount,
      recentSamples: [...this.recentSamples],
      lastError: this.lastError,
    };

    if (this.readPool) {
      const msg =
        circuitState === 'OPEN'
          ? `SAP HANA 熔断保护中（连续失败 ${this.consecutiveFailures} 次）：${this.lastError ?? '连接异常'}`
          : this.verified
            ? `SAP HANA 已通过真握手验证（${this.lastLatencyMs ?? 0}ms · 低压限流池 max=${env.HANA_READ_POOL_MAX} / 并发≤${env.HANA_MAX_CONCURRENT_QUERIES}）`
            : `SAP HANA 连接池已创建，但握手探活未通过：${this.lastError ?? '请点击探活或检查网络/账号/证书'}`;
      return {
        mode: 'hana',
        readPoolReady: true,
        writePoolReady: Boolean(this.writePool),
        hostConfigured: true,
        ...baseMetrics,
        message: msg,
      };
    }

    if (!env.IS_HANA_CONFIGURED) {
      return {
        mode: 'preview-mirror',
        readPoolReady: false,
        writePoolReady: false,
        hostConfigured: false,
        ...baseMetrics,
        message:
          'bi-gateway-fastify/.env 中的 SAP HANA 连接信息留空，当前自动运行内置 SMI/FFI 业务镜像数据引擎',
      };
    }

    return {
      mode: 'preview-mirror',
      readPoolReady: false,
      writePoolReady: false,
      hostConfigured: true,
      ...baseMetrics,
      message: `HANA 驱动初始化回退至镜像模式：${this.lastError ?? '请先安装 @sap/hana-client'}`,
    };
  }

  isLiveHanaReady(): boolean {
    return Boolean(this.readPool);
  }

  isLiveWriteReady(): boolean {
    return Boolean(this.writePool);
  }

  async verifyConnection(): Promise<HanaPingResult> {
    if (!this.readPool) {
      return {
        ok: false,
        mode: 'preview-mirror',
        latencyMs: 0,
        serverTimestamp: null,
        error: this.lastError ?? 'SAP HANA 未配置或驱动未安装，当前为镜像模式',
        status: this.getStatus(),
      };
    }

    const started = Date.now();
    try {
      // 主动探活允许穿透熔断器试探恢复（执行标准 SELECT 1 + CURRENT_TIMESTAMP FROM DUMMY 真握手）
      const rows = await this.executeOnPool<{ OK?: number; HANA_NOW?: unknown }>(
        this.readPool,
        'SELECT 1 AS "OK", CURRENT_TIMESTAMP AS "HANA_NOW" FROM DUMMY',
        [],
        { bypassCircuitBreaker: true, kind: 'probe' },
      );
      const latencyMs = Date.now() - started;
      const rawTs = rows[0]?.HANA_NOW;
      this.verified = true;
      this.lastVerifiedAt = new Date().toISOString();
      this.lastLatencyMs = latencyMs;
      this.serverTimestamp = rawTs !== undefined && rawTs !== null ? String(rawTs) : null;
      this.lastError = null;
      this.consecutiveFailures = 0;
      this.circuitOpenUntil = 0;
      return {
        ok: true,
        mode: 'hana',
        latencyMs,
        serverTimestamp: this.serverTimestamp,
        status: this.getStatus(),
      };
    } catch (error) {
      const latencyMs = Date.now() - started;
      const errMsg = error instanceof Error ? error.message : String(error);
      this.verified = false;
      this.lastError = errMsg;
      return {
        ok: false,
        mode: 'hana',
        latencyMs,
        serverTimestamp: null,
        error: errMsg,
        status: this.getStatus(),
      };
    }
  }

  async queryRead<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
    options?: { timeoutMs?: number; bypassCircuitBreaker?: boolean },
  ): Promise<T[]> {
    if (!this.readPool) {
      throw new Error('SAP HANA readPool is not connected');
    }
    return this.executeOnPool<T>(this.readPool, sql, params, options);
  }

  // 专用于大表落盘快照拉取：走独立长 communicationTimeout 连接池（默认 180s），不阻塞交互池
  async querySnapshot<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
    options?: { timeoutMs?: number; bypassCircuitBreaker?: boolean },
  ): Promise<T[]> {
    const targetPool = this.snapshotPool ?? this.readPool;
    if (!targetPool) {
      throw new Error('SAP HANA snapshotPool is not connected');
    }
    const timeoutMs =
      options?.timeoutMs ?? Math.max(env.HANA_QUERY_TIMEOUT_MS, env.HANA_SNAPSHOT_TIMEOUT_MS);
    return this.executeOnPool<T>(targetPool, sql, params, {
      ...options,
      timeoutMs,
    });
  }

  async executeWrite<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    if (!this.writePool) {
      throw new Error('SAP HANA writePool is not connected');
    }
    return this.executeOnPool<T>(this.writePool, sql, params, { kind: 'write' });
  }

  private acquireSlot(): Promise<void> {
    if (this.activeQueries < env.HANA_MAX_CONCURRENT_QUERIES) {
      this.activeQueries += 1;
      this.peakConcurrentQueries = Math.max(this.peakConcurrentQueries, this.activeQueries);
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      this.waitQueue.push(() => {
        this.activeQueries += 1;
        this.peakConcurrentQueries = Math.max(this.peakConcurrentQueries, this.activeQueries);
        resolve();
      });
    });
  }

  private releaseSlot(): void {
    this.activeQueries = Math.max(0, this.activeQueries - 1);
    const next = this.waitQueue.shift();
    if (next) next();
  }

  private recordFailure(err: Error): void {
    this.lastError = err.message;
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= env.HANA_CIRCUIT_BREAKER_THRESHOLD) {
      this.circuitOpenUntil = Date.now() + env.HANA_CIRCUIT_BREAKER_COOLDOWN_MS;
    }
  }

  private recordSuccess(latencyMs: number): void {
    this.consecutiveFailures = 0;
    this.circuitOpenUntil = 0;
    this.lastError = null;
    this.verified = true;
    this.lastVerifiedAt = new Date().toISOString();
    this.lastLatencyMs = latencyMs;
  }

  private async executeOnPool<T>(
    pool: HanaPoolLike,
    sql: string,
    params: unknown[],
    options?: {
      bypassCircuitBreaker?: boolean;
      timeoutMs?: number;
      kind?: 'probe' | 'query' | 'write';
    },
  ): Promise<T[]> {
    if (!options?.bypassCircuitBreaker && this.circuitOpenUntil > Date.now()) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((this.circuitOpenUntil - Date.now()) / 1000),
      );
      throw new HanaCircuitOpenError(retryAfterSec);
    }

    await this.acquireSlot();
    const started = Date.now();
    const effectiveTimeoutMs = options?.timeoutMs ?? env.HANA_QUERY_TIMEOUT_MS;

    try {
      const rows = await new Promise<T[]>((resolve, reject) => {
        let settled = false;
        let acquiredConn: HanaConnectionLike | null = null;

        const safeReleaseConn = () => {
          if (!acquiredConn) return;
          const c = acquiredConn;
          acquiredConn = null;
          try {
            c.disconnect();
          } catch {
            // ignore disconnect errors when returning pooled connection
          }
        };

        const finish = (err: Error | null, result?: T[]) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          safeReleaseConn();
          if (err) reject(err);
          else resolve(result ?? []);
        };

        const timer = setTimeout(() => {
          finish(
            new Error(`SAP HANA query timeout after ${effectiveTimeoutMs}ms`),
          );
        }, effectiveTimeoutMs);

        // 正确调用 @sap/hana-client ConnectionPool.getConnection(callback)（严禁传 {} 对象！）
        try {
          pool.getConnection((connErr, conn) => {
            if (connErr || !conn) {
              finish(
                connErr instanceof Error
                  ? connErr
                  : new Error(String(connErr ?? 'Unable to acquire HANA pooled connection')),
              );
              return;
            }
            if (settled) {
              try {
                conn.disconnect();
              } catch {
                // ignore late release after timeout
              }
              return;
            }
            acquiredConn = conn;
            conn.exec<T>(sql, params, (execErr, resultRows) => {
              if (execErr) {
                finish(execErr instanceof Error ? execErr : new Error(String(execErr)));
                return;
              }
              finish(null, resultRows ?? []);
            });
          });
        } catch (syncErr) {
          finish(syncErr instanceof Error ? syncErr : new Error(String(syncErr)));
        }
      });

      const durationMs = Date.now() - started;
      this.recordSuccess(durationMs);
      this.pushTelemetrySample({
        timestamp: new Date().toISOString(),
        kind: options?.kind ?? 'query',
        sqlLabel: this.summarizeSqlLabel(sql),
        durationMs,
        ok: true,
      });
      return rows;
    } catch (error) {
      const durationMs = Date.now() - started;
      const err = error instanceof Error ? error : new Error(String(error));
      this.recordFailure(err);
      this.pushTelemetrySample({
        timestamp: new Date().toISOString(),
        kind: options?.kind ?? 'query',
        sqlLabel: this.summarizeSqlLabel(sql),
        durationMs,
        ok: false,
        error: err.message,
      });
      throw err;
    } finally {
      this.releaseSlot();
    }
  }

  async close(): Promise<void> {
    this.readPool?.clear();
    this.snapshotPool?.clear();
    this.writePool?.clear();
    this.readPool = null;
    this.snapshotPool = null;
    this.writePool = null;
    this.verified = false;
    this.waitQueue = [];
    this.activeQueries = 0;
  }
}

export const hanaPool = new HanaDualPoolManager();
