import { env } from '../config/env';
import { hanaPool } from '../plugins/hanaPool';
import { biDataEngine } from './biDataEngine';
import { lazySliceService } from './lazySliceService';

class EtlWatermarkWatcher {
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastKnownLogId: string | null = null;

  start(): void {
    if (this.timer || !hanaPool.isLiveHanaReady()) return;

    this.timer = setInterval(() => {
      void this.pollOnce();
    }, env.ETL_POLL_INTERVAL_MS);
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
        lazySliceService.triggerRefresh(`HANA ETL_AUDIT_LOG #${latest}`);
        return { checked: true, refreshed: true, batchId: biDataEngine.batchId };
      }
      return { checked: true, refreshed: false, batchId: biDataEngine.batchId };
    } catch {
      return { checked: true, refreshed: false, batchId: biDataEngine.batchId };
    }
  }
}

export const etlWatcher = new EtlWatermarkWatcher();
