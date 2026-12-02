import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authGuardHook } from '../plugins/authGuard';
import { createSanitizedExcelStream } from '../services/streamExportService';

const exportBodySchema = z.object({
  fileName: z.string().min(1).max(80).default('SMI_FFI_BI_Export'),
  sheetName: z.string().min(1).max(31).default('Report'),
  columns: z
    .array(
      z.object({
        header: z.string().min(1).max(60),
        key: z.string().min(1).max(60),
        width: z.number().min(8).max(60).optional(),
      }),
    )
    .min(1)
    .max(40),
  rows: z.array(z.record(z.string(), z.unknown())).max(200000),
});

export async function exportRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/v1/bi/export/stream',
    { preHandler: authGuardHook },
    async (request, reply) => {
      if (!request.biUser.canExportRaw) {
        return reply.code(403).send({ error: 'Current user policy forbids raw Excel export' });
      }

      const parsed = exportBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid export payload' });
      }

      const safeFile = parsed.data.fileName.replace(/[^a-zA-Z0-9_-]/g, '_');
      const stream = await createSanitizedExcelStream({
        sheetName: parsed.data.sheetName,
        columns: parsed.data.columns,
        rows: parsed.data.rows,
        user: request.biUser,
      });

      reply.header(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      reply.header('Content-Disposition', `attachment; filename="${safeFile}.xlsx"`);
      return reply.send(stream);
    },
  );
}
