import type { FastifyInstance } from 'fastify';
import { authGuardHook } from '../plugins/authGuard';
import { hanaPool } from '../plugins/hanaPool';
import { biDataEngine } from '../services/biDataEngine';
import { hanaSnapshotService } from '../services/hanaSnapshotService';

export async function bootstrapRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/api/v1/bi/bootstrap',
    { preHandler: authGuardHook },
    async (request) => {
      const user = request.biUser;
      const scopedLines = biDataEngine.getScopedSalesLines(user);

      const distinct = (fn: (r: (typeof scopedLines)[number]) => string) =>
        Array.from(new Set(scopedLines.map(fn).filter(Boolean))).sort();

      const visibleBookmarks = biDataEngine.bookmarks.filter(
        (b) => b.isShared || b.username === user.username,
      );

      const userLayouts: Record<string, unknown> = {};
      for (const [key, val] of biDataEngine.layouts.entries()) {
        if (key.startsWith(`${user.username}:`)) {
          userLayouts[key.slice(user.username.length + 1)] = val;
        }
      }

      return {
        user,
        hanaStatus: hanaPool.getStatus(),
        snapshotStatus: hanaSnapshotService.getStatus(),
        batchId: biDataEngine.batchId,
        etlDate: biDataEngine.etlDate,
        sliceWindowYears: biDataEngine.sliceWindowYears,
        historyCube: biDataEngine.getScopedHistoryCube(user),
        bookmarks: visibleBookmarks,
        layouts: userLayouts,
        dictionaries: {
          companies: user.allowedCompanies,
          years: biDataEngine.getAllCalendarYears(user),
          quarters: ['Q1', 'Q2', 'Q3', 'Q4'],
          months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
          fiscalYears: biDataEngine.getAllFiscalYears(user),
          fiscalQuarters: ['Q1', 'Q2', 'Q3', 'Q4'],
          fiscalPeriods: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'],
          customers: distinct((r) => r.customer),
          salesReps: distinct((r) => r.salesRep),
          rsms: distinct((r) => r.rsm),
          productTypes: distinct((r) => r.productType),
          coverTypes: distinct((r) => r.coverType),
          styleGroups: distinct((r) => r.styleGroup),
          states: distinct((r) => r.shipState),
        },
      };
    },
  );
}
