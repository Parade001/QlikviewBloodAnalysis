import { env } from '../config/env';
import { hanaPool } from '../plugins/hanaPool';
import { biDataEngine } from './biDataEngine';
import { hanaSnapshotService } from './hanaSnapshotService';
import { lazySliceService } from './lazySliceService';
import { queryLruCache } from '../routes/query';

class EtlWatermarkWatcher {
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastKnownLogId: string | null = null;

  start(): void {
    if (this.timer || !hanaPool.isLiveHanaReady()) return;

    this.timer = setInterval(() => {
      void this.pollOnce();
    }, env.ETL_POLL_INTERVAL_MS);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async pollOnce(): Promise<{ checked: boolean; refreshed: boolean; batchId: string }> {
    if (!hanaPool.isLiveHanaReady()) {
      return { checked: false, refreshed: false, batchId: biDataEngine.batchId };
    }

    // 熔断开启期间暂停轮询，避免对异常中的 HANA 造成额外负担
    if (hanaPool.getStatus().circuitState === 'OPEN') {
      return { checked: false, refreshed: false, batchId: biDataEngine.batchId };
    }

    try {
      const rows = await hanaPool.queryRead<{ LOG_ID: string | number; EXEC_END_TIME?: string }>(
        `SELECT TOP 1 LOG_ID, EXEC_END_TIME
         FROM "DW"."ETL_AUDIT_LOG"
         WHERE STEP_NAME = 'SP_RUN_DAILY_ETL_DONE' AND STATUS = 'SUCCESS'
         ORDER BY LOG_ID DESC`,
      );
      const latest = rows[0]?.LOG_ID ? String(rows[0].LOG_ID) : null;
      if (latest && latest !== this.lastKnownLogId) {
        this.lastKnownLogId = latest;
        if (env.HANA_SNAPSHOT_ENABLED_BOOL) {
          const syncRes = await hanaSnapshotService.syncFromHana(`HANA ETL_AUDIT_LOG #${latest}`);
          if (syncRes.ok) {
            queryLruCache.clear();
          }
        } else {
          lazySliceService.triggerRefresh(`HANA ETL_AUDIT_LOG #${latest}`);
          queryLruCache.clear();
        }
        return { checked: true, refreshed: true, batchId: biDataEngine.batchId };
      }
      return { checked: true, refreshed: false, batchId: biDataEngine.batchId };
    } catch {
      return { checked: true, refreshed: false, batchId: biDataEngine.batchId };
    }
  }
}

export const etlWatcher = new EtlWatermarkWatcher();
