import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { env } from './config/env';
import { hanaPool } from './plugins/hanaPool';
import { etlWatcher } from './services/etlWatcher';
import { hanaSnapshotService } from './services/hanaSnapshotService';
import { authRoutes } from './routes/auth';
import { bootstrapRoutes } from './routes/bootstrap';
import { slicesRoutes } from './routes/slices';
import { queryLruCache, queryRoutes } from './routes/query';
import { invoicesRoutes } from './routes/invoices';
import { exportRoutes } from './routes/export';
import { workspaceRoutes } from './routes/workspace';
import { masterDataRoutes } from './routes/masterData';
import { internalRoutes } from './routes/internal';

export async function createBiGatewayApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: env.NODE_ENV === 'production',
    bodyLimit: 10 * 1024 * 1024,
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'same-site' },
  });

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || env.CORS_ORIGIN_LIST.includes(origin)) {
        cb(null, true);
        return;
      }
      cb(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  });

  // 1) 启动优先加载本地落盘 HANA 快照（0ms 无 HANA 压力，即使 HANA 此时宕机也能立即服务）
  await hanaSnapshotService.hydrateFromDisk();

  // 2) 初始化低压双连接池 + 执行 1 次 SELECT 1 FROM DUMMY 真握手
  const hanaStatus = await hanaPool.initialize();

  // 3) 若首次部署尚无本地落盘快照且 HANA 真握手通过，后台低并发单次拉取一份初始落盘快照
  if (
    hanaPool.isLiveHanaReady() &&
    hanaStatus.verified &&
    env.HANA_SNAPSHOT_ENABLED_BOOL &&
    env.HANA_SNAPSHOT_SYNC_ON_BOOT_BOOL &&
    !hanaSnapshotService.hasDiskSnapshot()
  ) {
    void hanaSnapshotService.syncFromHana('initial-boot-sync').then((res) => {
      if (res.ok) queryLruCache.clear();
    });
  } else if (
    hanaPool.isLiveHanaReady() &&
    hanaStatus.verified &&
    env.HANA_SNAPSHOT_ENABLED_BOOL &&
    hanaSnapshotService.hasDiskSnapshot() &&
    !hanaSnapshotService.hasDiskHistoryCube()
  ) {
    // 已有旧版 3 年落盘快照但缺全历史月度汇总立方：仅补拉 1 条轻量 GROUP BY（~240 行），即刻解锁全历史年份
    void hanaSnapshotService.syncHistoryCubeOnlyIfMissing().then((res) => {
      if (res.ok) queryLruCache.clear();
    });
  }

  // 4) 启动每日凌晨低峰单次拉取定时任务（默认 03:00）与低频 ETL 水位检测
  hanaSnapshotService.startScheduler();
  etlWatcher.start();

  await app.register(internalRoutes);
  await app.register(authRoutes);
  await app.register(bootstrapRoutes);
  await app.register(slicesRoutes);
  await app.register(queryRoutes);
  await app.register(invoicesRoutes);
  await app.register(exportRoutes);
  await app.register(workspaceRoutes);
  await app.register(masterDataRoutes);

  app.setErrorHandler((error, _request, reply) => {
    const err = error as { statusCode?: number; message?: string };
    const statusCode = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    reply.code(statusCode).send({
      error: statusCode >= 500 ? 'Internal BI Gateway Error' : err.message ?? 'Request failed',
    });
  });

  app.addHook('onClose', async () => {
    hanaSnapshotService.stopScheduler();
    etlWatcher.stop();
    await hanaPool.close();
  });

  return app;
}
