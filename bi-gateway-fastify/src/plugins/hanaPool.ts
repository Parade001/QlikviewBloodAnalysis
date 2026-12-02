import { env } from '../config/env';

export interface HanaConnectionLike {
  connect(params: Record<string, unknown>, cb: (err?: Error | null) => void): void;
  exec<T = Record<string, unknown>>(
    sql: string,
    params: unknown[],
    cb: (err?: Error | null, rows?: T[]) => void,
  ): void;
  disconnect(cb?: () => void): void;
}

interface HanaPoolLike {
  getConnection(params: Record<string, unknown>): HanaConnectionLike;
  clear(): void;
}

interface HanaClientModule {
  createPool(
    params?: Record<string, unknown>,
    poolProps?: Record<string, unknown>,
  ): HanaPoolLike;
}

export interface HanaPoolStatus {
  mode: 'hana' | 'preview-mirror';
  readPoolReady: boolean;
  writePoolReady: boolean;
  hostConfigured: boolean;
  message: string;
}

class HanaDualPoolManager {
  private clientModule: HanaClientModule | null = null;
  private readPool: HanaPoolLike | null = null;
  private writePool: HanaPoolLike | null = null;
  private initAttempted = false;
  private lastError: string | null = null;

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
      const mod = (await import(moduleName)) as unknown as { default?: HanaClientModule } & HanaClientModule;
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

      this.readPool = this.clientModule.createPool(
        {
          ...baseParams,
          uid: env.HANA_RO_USER,
          pwd: env.HANA_RO_PASSWORD,
        },
        { maxConnectedOrPooled: 12, poolCapacity: 10 },
      );

      if (env.IS_HANA_WRITE_CONFIGURED) {
        this.writePool = this.clientModule.createPool(
          {
            ...baseParams,
            uid: env.HANA_RW_USER,
            pwd: env.HANA_RW_PASSWORD,
          },
          { maxConnectedOrPooled: 4, poolCapacity: 4 },
        );
      }
      this.lastError = null;
    } catch (error) {
      this.lastError =
        error instanceof Error
          ? error.message
          : 'Unable to initialize @sap/hana-client pool';
      this.readPool = null;
      this.writePool = null;
    }

    return this.getStatus();
  }

  getStatus(): HanaPoolStatus {
    if (this.readPool) {
      return {
        mode: 'hana',
        readPoolReady: true,
        writePoolReady: Boolean(this.writePool),
        hostConfigured: true,
        message: 'Connected to SAP HANA dual pool (readPool + writePool)',
      };
    }

    if (!env.IS_HANA_CONFIGURED) {
      return {
        mode: 'preview-mirror',
        readPoolReady: false,
        writePoolReady: false,
        hostConfigured: false,
        message:
          'bi-gateway-fastify/.env 中的 SAP HANA 连接信息留空，当前自动运行内置 SMI/FFI 业务镜像数据引擎',
      };
    }

    return {
      mode: 'preview-mirror',
      readPoolReady: false,
      writePoolReady: false,
      hostConfigured: true,
      message: `HANA 驱动初始化回退至镜像模式：${this.lastError ?? '请先在 bi-gateway-fastify 安装 @sap/hana-client'}`,
    };
  }

  isLiveHanaReady(): boolean {
    return Boolean(this.readPool);
  }

  isLiveWriteReady(): boolean {
    return Boolean(this.writePool);
  }

  async queryRead<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    if (!this.readPool) {
      throw new Error('SAP HANA readPool is not connected');
    }
    return this.executeOnPool<T>(this.readPool, sql, params);
  }

  async executeWrite<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    if (!this.writePool) {
      throw new Error('SAP HANA writePool is not connected');
    }
    return this.executeOnPool<T>(this.writePool, sql, params);
  }

  private executeOnPool<T>(
    pool: HanaPoolLike,
    sql: string,
    params: unknown[],
  ): Promise<T[]> {
    return new Promise((resolve, reject) => {
      const conn = pool.getConnection({});
      const timer = setTimeout(() => {
        try {
          conn.disconnect();
        } catch {
          // ignore disconnect errors on timeout
        }
        reject(new Error(`SAP HANA query timeout after ${env.HANA_QUERY_TIMEOUT_MS}ms`));
      }, env.HANA_QUERY_TIMEOUT_MS);

      conn.exec<T>(sql, params, (err, rows) => {
        clearTimeout(timer);
        try {
          conn.disconnect();
        } catch {
          // ignore disconnect errors
        }
        if (err) {
          reject(err);
          return;
        }
        resolve(rows ?? []);
      });
    });
  }

  async close(): Promise<void> {
    this.readPool?.clear();
    this.writePool?.clear();
    this.readPool = null;
    this.writePool = null;
  }
}

export const hanaPool = new HanaDualPoolManager();
