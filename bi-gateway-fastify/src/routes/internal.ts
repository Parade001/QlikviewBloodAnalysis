import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { env } from '../config/env';
import { hanaPool } from '../plugins/hanaPool';
import { lazySliceService } from '../services/lazySliceService';
import { queryLruCache } from './query';

export async function internalRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/bi/health', async () => {
    return {
      status: 'ok',
      hana: hanaPool.getStatus(),
      timestamp: new Date().toISOString(),
    };
  });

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
    const result = lazySliceService.triggerRefresh('Internal ETL callback');
    return { ok: true, ...result };
  });
}
