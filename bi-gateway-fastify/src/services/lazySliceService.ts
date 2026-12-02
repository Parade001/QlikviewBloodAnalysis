import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env';
import type { BiUserContext } from '../plugins/authGuard';
import { biDataEngine } from './biDataEngine';

export const ALLOWED_DATASETS = new Set(['sales_line_3y', 'sales_hdr_3y', 'open_orders'] as const);
export type SliceDatasetName = 'sales_line_3y' | 'sales_hdr_3y' | 'open_orders';

export interface SliceManifestItem {
  dataset: SliceDatasetName;
  etag: string;
  rowCount: number;
  estimatedBytes: number;
  costColumnsStripped: boolean;
}

class LazySliceService {
  private compileLocks = new Map<string, Promise<string>>();

  isValidDataset(name: string): name is SliceDatasetName {
    return ALLOWED_DATASETS.has(name as SliceDatasetName);
  }

  // 安全路径限制：确保生成的切片路径严格落在 SLICE_DIR 内部
  resolveSafeSlicePath(batchId: string, scopeKey: string, dataset: SliceDatasetName): string {
    const baseDir = path.resolve(env.SLICE_DIR);
    const safeBatch = batchId.replace(/[^a-zA-Z0-9_-]/g, '');
    const safeScope = scopeKey.replace(/[^a-zA-Z0-9_-]/g, '');
    const target = path.resolve(baseDir, 'user', safeBatch, safeScope, `${dataset}.json`);
    if (!target.startsWith(baseDir + path.sep)) {
      throw new Error('Slice path escapes configured SLICE_DIR');
    }
    return target;
  }

  getManifest(user: BiUserContext): {
    batchId: string;
    etlDate: string;
    scopeHash: string;
    canViewCost: boolean;
    windowYears: string[];
    datasets: SliceManifestItem[];
  } {
    const datasets: SliceDatasetName[] = ['sales_line_3y', 'sales_hdr_3y', 'open_orders'];
    const items = datasets.map((dataset) => {
      const rows = biDataEngine.getUserSliceDataset(user, dataset);
      const etag = crypto
        .createHash('sha1')
        .update(`${biDataEngine.batchId}:${user.scopeHash}:c${user.canViewCost ? 1 : 0}:${dataset}:${rows.length}`)
        .digest('hex')
        .slice(0, 16);
      return {
        dataset,
        etag,
        rowCount: rows.length,
        estimatedBytes: rows.length * 420,
        costColumnsStripped: !user.canViewCost,
      };
    });

    return {
      batchId: biDataEngine.batchId,
      etlDate: biDataEngine.etlDate,
      scopeHash: user.scopeHash,
      canViewCost: user.canViewCost,
      windowYears: biDataEngine.sliceWindowYears,
      datasets: items,
    };
  }

  // 并发防击穿锁：同用户/同权限/同批次并发请求合并为 1 次裁剪与原子写盘
  async ensureUserSlicePayload(
    user: BiUserContext,
    dataset: SliceDatasetName,
  ): Promise<{
    payload: unknown[];
    filePath: string;
    nginxInternalPath: string;
    etag: string;
  }> {
    const scopeKey = `${user.scopeHash}_c${user.canViewCost ? 1 : 0}`;
    const lockKey = `${biDataEngine.batchId}:${scopeKey}:${dataset}`;
    const filePath = this.resolveSafeSlicePath(biDataEngine.batchId, scopeKey, dataset);
    const payload = biDataEngine.getUserSliceDataset(user, dataset);

    let pending = this.compileLocks.get(lockKey);
    if (!pending) {
      pending = (async () => {
        await fs.mkdir(path.dirname(filePath), { recursive: true });
        const tmpPath = `${filePath}.tmp`;
        await fs.writeFile(tmpPath, JSON.stringify(payload), 'utf8');
        await fs.rename(tmpPath, filePath);
        return filePath;
      })().finally(() => {
        this.compileLocks.delete(lockKey);
      });
      this.compileLocks.set(lockKey, pending);
    }

    await pending;
    const etag = crypto
      .createHash('sha1')
      .update(`${lockKey}:${payload.length}`)
      .digest('hex')
      .slice(0, 16);

    return {
      payload,
      filePath,
      nginxInternalPath: `/internal-parquet/${biDataEngine.batchId}/${scopeKey}/${dataset}.parquet`,
      etag,
    };
  }

  triggerRefresh(reason: string): { batchId: string; etlDate: string; reason: string } {
    const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    biDataEngine.batchId = `${stamp}_REFRESH`;
    biDataEngine.etlDate = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
    return {
      batchId: biDataEngine.batchId,
      etlDate: biDataEngine.etlDate,
      reason,
    };
  }
}

export const lazySliceService = new LazySliceService();
