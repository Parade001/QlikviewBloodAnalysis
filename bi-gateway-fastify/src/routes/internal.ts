import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { env } from '../config/env';
import { authGuardHook } from '../plugins/authGuard';
import { hanaPool } from '../plugins/hanaPool';
import { hanaSnapshotService } from '../services/hanaSnapshotService';
import { lazySliceService } from '../services/lazySliceService';
import { queryLruCache } from './query';

export async function internalRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Querystring: { ping?: string } }>(
    '/api/v1/bi/health',
    async (request) => {
      const shouldPing =
        request.query?.ping === '1' || request.query?.ping === 'true';
      if (shouldPing) {
        const ping = await hanaPool.verifyConnection();
        return {
          status: 'ok',
          hana: ping.status,
          snapshot: hanaSnapshotService.getStatus(),
          ping: {
            ok: ping.ok,
            latencyMs: ping.latencyMs,
            serverTimestamp: ping.serverTimestamp,
            error: ping.error ?? null,
          },
          timestamp: new Date().toISOString(),
        };
      }
      return {
        status: 'ok',
        hana: hanaPool.getStatus(),
        snapshot: hanaSnapshotService.getStatus(),
        timestamp: new Date().toISOString(),
      };
    },
  );

  app.post('/api/v1/bi/health/ping', async () => {
    const ping = await hanaPool.verifyConnection();
    return {
      ok: ping.ok,
      mode: ping.mode,
      latencyMs: ping.latencyMs,
      serverTimestamp: ping.serverTimestamp,
      error: ping.error ?? null,
      hana: ping.status,
      snapshot: hanaSnapshotService.getStatus(),
      timestamp: new Date().toISOString(),
    };
  });

  // 仅管理员可手动触发一次 HANA -> 本地落盘快照同步（防普通用户频繁触发冲击 HANA）
  app.post(
    '/api/v1/bi/health/sync-snapshot',
    { preHandler: authGuardHook },
    async (request, reply) => {
      if (!request.biUser.canEditMasterData) {
        return reply.code(403).send({
          error: '仅管理员角色可手动触发 HANA 全量快照落盘，防止误操作冲击数据库',
        });
      }

      const result = await hanaSnapshotService.syncFromHana(
        `manual:${request.biUser.username}`,
      );
      if (result.ok) {
        queryLruCache.clear();
      }
      return {
        ok: result.ok,
        meta: result.meta ?? null,
        error: result.error ?? null,
        hana: hanaPool.getStatus(),
        snapshot: hanaSnapshotService.getStatus(),
        timestamp: new Date().toISOString(),
      };
    },
  );

  app.post('/internal/refresh-slices', async (request, reply) => {
    const ip = request.ip ?? '';
    const isLoopback = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
    const tokenHeader = String(request.headers['x-internal-token'] ?? '');

    if (env.INTERNAL_REFRESH_TOKEN) {
      const a = Buffer.from(tokenHeader);
      const b = Buffer.from(env.INTERNAL_REFRESH_TOKEN);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return reply.code(403).send({ error: 'Invalid internal refresh token' });
      }
    } else if (!isLoopback) {
      return reply.code(403).send({ error: 'Internal endpoint restricted to loopback interface' });
    }

    queryLruCache.clear();
    if (hanaPool.isLiveHanaReady() && env.HANA_SNAPSHOT_ENABLED_BOOL) {
      const syncRes = await hanaSnapshotService.syncFromHana('Internal ETL callback');
      return {
        ok: syncRes.ok,
        meta: syncRes.meta ?? null,
        error: syncRes.error ?? null,
        snapshot: hanaSnapshotService.getStatus(),
      };
    }

    const result = lazySliceService.triggerRefresh('Internal ETL callback');
    return { ok: true, ...result };
  });
}
