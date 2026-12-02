import type { FastifyInstance } from 'fastify';
import { env } from '../config/env';
import { authGuardHook } from '../plugins/authGuard';
import { lazySliceService } from '../services/lazySliceService';

export async function slicesRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/api/v1/bi/slices/manifest',
    { preHandler: authGuardHook },
    async (request) => {
      return lazySliceService.getManifest(request.biUser);
    },
  );

  app.get<{ Params: { datasetFile: string } }>(
    '/api/v1/bi/slices/:datasetFile',
    { preHandler: authGuardHook },
    async (request, reply) => {
      const rawName = request.params.datasetFile.replace(/\.(parquet|json)$/i, '');
      if (!lazySliceService.isValidDataset(rawName)) {
        return reply.code(400).send({ error: 'Unsupported slice dataset name' });
      }

      const slice = await lazySliceService.ensureUserSlicePayload(request.biUser, rawName);

      reply.header('ETag', `"${slice.etag}"`);
      reply.header('X-BI-Cost-Stripped', request.biUser.canViewCost ? '0' : '1');
      reply.header('X-BI-Scope-Hash', request.biUser.scopeHash);

      if (env.USE_NGINX_X_ACCEL_BOOL && request.params.datasetFile.endsWith('.parquet')) {
        reply.header('X-Accel-Redirect', slice.nginxInternalPath);
        return reply.code(200).send();
      }

      return {
        dataset: rawName,
        etag: slice.etag,
        scopeHash: request.biUser.scopeHash,
        costColumnsStripped: !request.biUser.canViewCost,
        rowCount: slice.payload.length,
        rows: slice.payload,
      };
    },
  );
}
