import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { env } from './config/env';
import { hanaPool } from './plugins/hanaPool';
import { etlWatcher } from './services/etlWatcher';
import { authRoutes } from './routes/auth';
import { bootstrapRoutes } from './routes/bootstrap';
import { slicesRoutes } from './routes/slices';
import { queryRoutes } from './routes/query';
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

  await hanaPool.initialize();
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
    etlWatcher.stop();
    await hanaPool.close();
  });

  return app;
}
