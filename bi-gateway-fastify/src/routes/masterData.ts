import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authGuardHook } from '../plugins/authGuard';
import { hanaPool } from '../plugins/hanaPool';
import { biDataEngine } from '../services/biDataEngine';
import { lazySliceService } from '../services/lazySliceService';
import { queryLruCache } from './query';

const fiscalRowSchema = z.object({
  calDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  fiscalYear: z.string().regex(/^\d{4}$/),
  fiscalQuarter: z.enum(['Q1', 'Q2', 'Q3', 'Q4']),
  fiscalPeriod: z.string().regex(/^(0[1-9]|1[0-2])$/),
});

const managerRowSchema = z.object({
  salesManagerId: z.string().trim().min(1).max(32),
  salesManagerName: z.string().trim().min(1).max(100),
  region: z.string().trim().min(1).max(80).default('North America'),
  isActive: z.number().int().min(0).max(1).default(1),
});

const repMappingRowSchema = z.object({
  companyCode: z.enum(['SMI', 'FFI']),
  salesRepCode: z.string().trim().min(1).max(32),
  salesRepName: z.string().trim().min(1).max(100),
  salesManagerId: z.string().trim().min(1).max(32),
  salesManagerName: z.string().trim().min(1).max(100),
});

export async function masterDataRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Params: { type: string } }>(
    '/api/v1/bi/master-data/:type',
    { preHandler: authGuardHook },
    async (request, reply) => {
      if (!request.biUser.canEditMasterData) {
        return reply.code(403).send({
          error: 'Only administrators with CAN_EDIT_MASTER_DATA=1 can access Master Data management',
        });
      }

      const { type } = request.params;
      if (type === 'fiscal-calendar') {
        return { type, rows: biDataEngine.masterFiscalCalendar };
      }
      if (type === 'sales-managers') {
        return { type, rows: biDataEngine.masterSalesManagers };
      }
      if (type === 'rep-mappings') {
        return { type, rows: biDataEngine.masterRepMappings };
      }
      return reply.code(404).send({ error: 'Unknown master-data type' });
    },
  );

  app.put<{ Params: { type: string } }>(
    '/api/v1/bi/master-data/:type',
    { preHandler: authGuardHook },
    async (request, reply) => {
      if (!request.biUser.canEditMasterData) {
        return reply.code(403).send({
          error: 'Forbidden: CAN_EDIT_MASTER_DATA=1 required',
        });
      }

      const { type } = request.params;
      const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
      const user = request.biUser;

      if (type === 'fiscal-calendar') {
        const parsed = fiscalRowSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.code(400).send({ error: 'Invalid fiscal calendar row', details: parsed.error.flatten() });
        }

        if (hanaPool.isLiveWriteReady()) {
          await hanaPool.executeWrite(
            `UPSERT "ODS"."EXCEL_FISCAL_CALENDAR" ("DATE", "FISCAL_YEAR", "FISCAL_QUARTER", "FISCAL_PERIOD", "UPDATED_BY", "UPDATED_AT")
             VALUES (?, ?, ?, ?, ?, CURRENT_UTCTIMESTAMP) WITH PRIMARY KEY`,
            [
              parsed.data.calDate,
              parsed.data.fiscalYear,
              parsed.data.fiscalQuarter,
              parsed.data.fiscalPeriod,
              user.username,
            ],
          );
          await hanaPool.executeWrite(`CALL "DW"."SP_BUILD_DIM_CALENDAR"()`);
        }

        const idx = biDataEngine.masterFiscalCalendar.findIndex(
          (r) => r.calDate === parsed.data.calDate,
        );
        const updatedRow = {
          ...parsed.data,
          sourceTrack: 'WEB_OVERRIDE' as const,
          updatedBy: user.username,
          updatedAt: now,
        };
        if (idx >= 0) biDataEngine.masterFiscalCalendar[idx] = updatedRow;
        else biDataEngine.masterFiscalCalendar.unshift(updatedRow);

        queryLruCache.clear();
        const refresh = lazySliceService.triggerRefresh(`MasterData fiscal-calendar by ${user.username}`);
        return { saved: true, row: updatedRow, refresh };
      }

      if (type === 'sales-managers') {
        const parsed = managerRowSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.code(400).send({ error: 'Invalid sales manager row', details: parsed.error.flatten() });
        }

        if (hanaPool.isLiveWriteReady()) {
          await hanaPool.executeWrite(
            `UPSERT "ODS"."EXCEL_SALES_MANAGERS" ("SALES_MANAGER_ID", "SALES_MANAGER_NAME", "IS_ACTIVE", "UPDATED_BY", "UPDATED_AT")
             VALUES (?, ?, ?, ?, CURRENT_UTCTIMESTAMP) WITH PRIMARY KEY`,
            [parsed.data.salesManagerId, parsed.data.salesManagerName, parsed.data.isActive, user.username],
          );
          await hanaPool.executeWrite(`CALL "DW"."SP_LOAD_DIM_SALES_REP"()`);
        }

        const idx = biDataEngine.masterSalesManagers.findIndex(
          (r) => r.salesManagerId === parsed.data.salesManagerId,
        );
        const updatedRow = {
          ...parsed.data,
          sourceTrack: 'WEB_OVERRIDE' as const,
          updatedBy: user.username,
          updatedAt: now,
        };
        if (idx >= 0) biDataEngine.masterSalesManagers[idx] = updatedRow;
        else biDataEngine.masterSalesManagers.unshift(updatedRow);

        queryLruCache.clear();
        const refresh = lazySliceService.triggerRefresh(`MasterData sales-managers by ${user.username}`);
        return { saved: true, row: updatedRow, refresh };
      }

      if (type === 'rep-mappings') {
        const parsed = repMappingRowSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.code(400).send({ error: 'Invalid rep mapping row', details: parsed.error.flatten() });
        }

        if (hanaPool.isLiveWriteReady()) {
          await hanaPool.executeWrite(
            `UPSERT "ODS"."EXCEL_SALES_MANAGERS_REPS" ("COMPANY_CODE", "SALES_REP_CODE", "SALES_REP_NAME", "SALES_MANAGER_ID", "UPDATED_BY", "UPDATED_AT")
             VALUES (?, ?, ?, ?, ?, CURRENT_UTCTIMESTAMP) WITH PRIMARY KEY`,
            [
              parsed.data.companyCode,
              parsed.data.salesRepCode,
              parsed.data.salesRepName,
              parsed.data.salesManagerId,
              user.username,
            ],
          );
          await hanaPool.executeWrite(`CALL "DW"."SP_LOAD_DIM_SALES_REP"()`);
        }

        const idx = biDataEngine.masterRepMappings.findIndex(
          (r) =>
            r.companyCode === parsed.data.companyCode &&
            r.salesRepCode === parsed.data.salesRepCode,
        );
        const updatedRow = {
          ...parsed.data,
          sourceTrack: 'WEB_OVERRIDE' as const,
          updatedBy: user.username,
          updatedAt: now,
        };
        if (idx >= 0) biDataEngine.masterRepMappings[idx] = updatedRow;
        else biDataEngine.masterRepMappings.unshift(updatedRow);

        queryLruCache.clear();
        const refresh = lazySliceService.triggerRefresh(`MasterData rep-mappings by ${user.username}`);
        return { saved: true, row: updatedRow, refresh };
      }

      return reply.code(404).send({ error: 'Unknown master-data type' });
    },
  );
}
