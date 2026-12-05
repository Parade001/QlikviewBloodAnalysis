import fs from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { env } from '../config/env';
import { hanaPool, type HanaDualPoolManager } from '../plugins/hanaPool';
import {
  biDataEngine,
  computeFiscalFromDate,
  type HistoryMonthlyCubeRow,
  type InvoiceHeaderRecord,
  type OpenOrderRecord,
  type SalesLineRecord,
} from './biDataEngine';

export interface HanaSnapshotMeta {
  schemaVersion: number;
  batchId: string;
  syncedAt: string;
  reason: string;
  windowYears: string[];
  historyYears?: string[];
  durationMs: number;
  rowCounts: {
    salesLines: number;
    invoiceHeaders: number;
    openOrders: number;
    historyCubeRows?: number;
  };
}

export interface HanaSnapshotStatus {
  enabled: boolean;
  dataOrigin: 'hana-snapshot' | 'preview-mirror';
  hasDiskSnapshot: boolean;
  syncing: boolean;
  snapshotDir: string;
  scheduleLabel: string;
  nextScheduledAt: string | null;
  lastSyncedAt: string | null;
  lastSyncDurationMs: number | null;
  lastSyncReason: string | null;
  lastSyncError: string | null;
  windowYears: string[];
  rowCounts: {
    salesLines: number;
    invoiceHeaders: number;
    openOrders: number;
  };
  fallbackEnabled: boolean;
  fallbackCount: number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function asStr(v: unknown, fallback = ''): string {
  if (v === undefined || v === null) return fallback;
  return String(v).trim();
}

function asNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function asYesNo(v: unknown): 'Yes' | 'No' {
  const s = asStr(v).toLowerCase();
  return s === 'yes' || s === 'y' || s === '1' || s === 'true' ? 'Yes' : 'No';
}

function asCompany(v: unknown): 'SMI' | 'FFI' {
  const s = asStr(v).toUpperCase();
  return s === 'FFI' ? 'FFI' : 'SMI';
}

function asQuarter(v: unknown, fallbackMonth = 1): 'Q1' | 'Q2' | 'Q3' | 'Q4' {
  const s = asStr(v).toUpperCase();
  if (s === 'Q1' || s === 'Q2' || s === 'Q3' || s === 'Q4') return s;
  return fallbackMonth <= 3 ? 'Q1' : fallbackMonth <= 6 ? 'Q2' : fallbackMonth <= 9 ? 'Q3' : 'Q4';
}

function asIsoDate(v: unknown): string {
  if (!v) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = String(v).trim();
  return s.length >= 10 ? s.slice(0, 10) : s;
}

function mapHanaSalesLine(r: Record<string, unknown>): SalesLineRecord {
  const company = asCompany(r.COMPANY_CODE);
  const invoiceDate = asIsoDate(r.INVOICE_DATE);
  const yearNum = asNum(r.CALENDAR_YEAR) || Number(invoiceDate.slice(0, 4)) || new Date().getFullYear();
  const monthNum = asNum(r.CALENDAR_MONTH) || Number(invoiceDate.slice(5, 7)) || 1;
  const monthShort = asStr(r.MONTH_SHORT_NAME) || MONTHS[Math.max(0, Math.min(11, monthNum - 1))];
  const fallbackFiscal = computeFiscalFromDate(yearNum, monthNum);

  return {
    company,
    companyName: asStr(r.COMPANY_NAME, company === 'SMI' ? 'Southern Motion' : 'Fusion Furniture'),
    invoiceNo: asStr(r.INVOICE_NO),
    invoiceLineNo: asNum(r.INVOICE_LINE_NO) || 1,
    orderNo: asStr(r.ORDER_NO),
    invoiceDate,
    orderDate: asIsoDate(r.ORDER_DATE),
    requestDate: asIsoDate(r.REQUEST_DATE) || invoiceDate,
    year: String(yearNum),
    quarter: asQuarter(r.CALENDAR_QUARTER, monthNum),
    month: monthShort,
    monthNum,
    yearMonth: asStr(r.YEAR_MONTH, `${monthShort}-${yearNum}`),
    fiscalYear: asStr(r.FISCAL_YEAR, fallbackFiscal.fiscalYear),
    fiscalQuarter: asQuarter(r.FISCAL_QUARTER, monthNum),
    fiscalPeriod: asStr(r.FISCAL_PERIOD, fallbackFiscal.fiscalPeriod).padStart(2, '0'),
    customerKey: asStr(r.CUSTOMER_KEY),
    customerCode: asStr(r.CUSTOMER_CODE),
    customerName: asStr(r.CUSTOMER_NAME, 'Unmapped Customer'),
    customer: asStr(r.CUSTOMER_NAME_NUMBER) || `${asStr(r.CUSTOMER_NAME)} (${asStr(r.CUSTOMER_CODE)})`,
    customerGroup: asStr(r.CUSTOMER_GROUP_SFI || r.CUSTOMER_GROUP, 'Unassigned'),
    salesRep: asStr(r.SALES_REP_NAME, 'Unassigned Rep'),
    rsm: asStr(r.SALES_MANAGER_NAME, 'Unassigned Manager'),
    shipCity: asStr(r.SHIP_CITY),
    shipState: asStr(r.SHIP_STATE),
    shipZip: asStr(r.SHIP_ZIPCODE),
    customerPo: asStr(r.CUSTOMER_PO),
    orderCode: asStr(r.ORDER_CODE, 'STD'),
    loadNo: asStr(r.LOAD_NO),
    shipName: asStr(r.SHIP_NAME),
    shipMethod: asStr(r.SHIP_METHOD, 'Unknown'),
    productType: asStr(r.PRODUCT_TYPE_L1 || r.PRODUCT_TYPE_NAME, 'Unassigned'),
    productSubType: asStr(r.PRODUCT_TYPE_L2 || r.PRODUCT_TYPE_NAME, 'N/A'),
    styleGroup: asStr(r.STYLE_GROUP, 'Unassigned'),
    collection: asStr(r.STYLE_GROUP, 'Unassigned'),
    style: asStr(r.STYLE),
    coverType: asStr(r.COVER_TYPE_NAME, 'Unknown'),
    coverSubType: asStr(r.COVER_TYPE_NAME, 'Unknown'),
    covers: asStr(r.COVERS),
    configList: asStr(r.CONFIG_LIST),
    power: asYesNo(r.POWER_FLAG),
    powerPlus: asYesNo(r.POWER_PLUS_FLAG),
    powerHeadrest: asYesNo(r.POWER_HEADREST),
    memoryPower: asYesNo(r.POWER_MEMORY_FLAG),
    power220v: asYesNo(r.POWER_220V_FLAG),
    swivel: asYesNo(r.SWIVEL_FLAG),
    duckCommander: asYesNo(r.DUCK_COMMANDER_FLAG),
    iRecliner: asYesNo(r.I_RECLINER_FLAG),
    socozi: asYesNo(r.SOCOZI_FLAG),
    lumbar: asYesNo(r.LUMBAR_FLAG),
    wirelessPower: asYesNo(r.WIRELESS_POWER_FLAG),
    nextLevel: asYesNo(r.NEXT_LEVEL_FLAG),
    wirelessCharge: asYesNo(r.WIRELESS_CHARGE_FLAG),
    unitPrice: asNum(r.UNIT_PRICE),
    qtyShipped: asNum(r.QTY_SHIPPED),
    grossSales: asNum(r.GROSS_SALES),
    orderDiscountAmt: asNum(r.ORDER_DISCOUNT_AMT),
    netSaleAmt: asNum(r.NET_SALE_AMT),
    shippedSeats: asNum(r.SHIPPED_ITEM_VOLUME),
    materialCost: asNum(r.MATERIAL_COST),
    laborCost: asNum(r.LABOR_COST),
    otherCost: asNum(r.OTHER_COST),
    sgaCost: asNum(r.SGA_COST),
    totalCost: asNum(r.TOTAL_COST),
    grossMarginAmt: asNum(r.GROSS_MARGIN_AMT),
    isCreditMemo: asNum(r.IS_CREDIT_MEMO) === 1,
    isZeroDollarLine: asNum(r.IS_ZERO_DOLLAR_LINE) === 1,
  };
}

function mapHanaInvoiceHeader(r: Record<string, unknown>): InvoiceHeaderRecord {
  const company = asCompany(r.COMPANY_CODE);
  const invoiceDate = asIsoDate(r.INVOICE_DATE);
  const invYear = asNum(r.INVOICE_YEAR) || Number(invoiceDate.slice(0, 4)) || new Date().getFullYear();
  const invMonth = Number(invoiceDate.slice(5, 7)) || 1;
  const derivedFiscal = computeFiscalFromDate(invYear, invMonth);
  const customerName = asStr(r.CUSTOMER_NAME, 'Unmapped Customer');
  const customerCode = asStr(r.CUSTOMER_CODE);

  return {
    company,
    invoiceNo: asStr(r.INVOICE_NO),
    orderNo: asStr(r.ORDER_NO),
    invoiceYear: invYear,
    invoiceDate,
    orderDate: asIsoDate(r.ORDER_DATE),
    ordShipDate: asIsoDate(r.REQUEST_DATE) || invoiceDate,
    fiscalYear: asStr(r.FISCAL_YEAR, derivedFiscal.fiscalYear),
    fiscalQuarter: derivedFiscal.fiscalQuarter,
    fiscalPeriod: derivedFiscal.fiscalPeriod,
    customerKey: asStr(r.CUSTOMER_KEY),
    customerName,
    customer: customerCode ? `${customerName} (${customerCode})` : customerName,
    salesRep: asStr(r.SALES_REP_NAME, 'Unassigned Rep'),
    rsm: asStr(r.SALES_MANAGER_NAME, 'Unassigned Manager'),
    customerPo: asStr(r.CUSTOMER_PO),
    shipName: asStr(r.SHIP_NAME),
    shipCity: asStr(r.SHIP_CITY),
    shipState: asStr(r.SHIP_STATE),
    shipMethod: asStr(r.SHIP_METHOD, 'Unknown'),
    loadNo: asStr(r.LOAD_NO),
    invHdrNetSales: asNum(r.INV_HDR_NET_SALES),
    freightAmt: asNum(r.FREIGHT_AMT),
    fuelSurcharge: asNum(r.FUEL_SURCHARGE),
    detailLineCount: asNum(r.DETAIL_LINE_COUNT),
    totalQtyShipped: asNum(r.TOTAL_QTY_SHIPPED),
    detailNetSaleAmt: asNum(r.DETAIL_NET_SALE_AMT),
    detailTotalCost: asNum(r.DETAIL_TOTAL_COST),
    detailGrossMarginAmt: asNum(r.DETAIL_GROSS_MARGIN_AMT),
  };
}

function mapHanaOpenOrder(r: Record<string, unknown>): OpenOrderRecord {
  const company = asCompany(r.COMPANY_CODE);
  const orderDate = asIsoDate(r.ORDER_DATE);
  const ordYear = asStr(r.ORDER_YEAR) || orderDate.slice(0, 4) || String(new Date().getFullYear());
  const ordMonthNum = Number(orderDate.slice(5, 7)) || 1;
  const ordMonth = MONTHS[Math.max(0, Math.min(11, ordMonthNum - 1))];
  const schedDate = asIsoDate(r.SCHED_DATE);
  const schedStatus = asStr(r.SCHED_STATUS, '-');
  const lateVal = asStr(r.LATE_FLAG).toLowerCase();

  return {
    openOrderRowId: asStr(r.OPEN_ORDER_ROW_ID) || `${company}-${asStr(r.ORDER_NO)}-${asNum(r.ORDER_LINE_NO)}`,
    snapshotDate: asIsoDate(r.SNAPSHOT_DATE) || new Date().toISOString().slice(0, 10),
    company,
    orderNo: asStr(r.ORDER_NO),
    orderLineNo: asNum(r.ORDER_LINE_NO) || 1,
    orderDate,
    shipDate: asIsoDate(r.REQUEST_DATE),
    schedDate: schedDate || '-',
    schedStatus: schedStatus || '-',
    year: ordYear,
    orderQuarter: asQuarter('', ordMonthNum),
    orderMonth: ordMonth,
    fiscalYear: asStr(r.ORDER_FISCAL_YEAR),
    customerKey: asStr(r.CUSTOMER_KEY),
    customer: asStr(r.CUSTOMER_NAME_NUMBER) || asStr(r.CUSTOMER_NAME, 'Unmapped Customer'),
    customerName: asStr(r.CUSTOMER_NAME, 'Unmapped Customer'),
    customerGroup: asStr(r.CUSTOMER_GROUP_SFI, 'Unassigned'),
    salesRep: asStr(r.SALES_REP_NAME, 'Unassigned Rep'),
    rsm: asStr(r.SALES_MANAGER_NAME, 'Unassigned Manager'),
    shipCity: asStr(r.SHIP_CITY),
    shipState: asStr(r.SHIP_STATE),
    customerPo: asStr(r.CUSTOMER_PO),
    orderCode: asStr(r.ORDER_CODE, 'STD'),
    productType: asStr(r.PRODUCT_TYPE_NAME, 'Unassigned'),
    productSubType: asStr(r.PRODUCT_TYPE_NAME, 'Unassigned'),
    styleGroup: asStr(r.STYLE_GROUP, 'Unassigned'),
    collection: asStr(r.STYLE_GROUP, 'Unassigned'),
    style: asStr(r.STYLE),
    coverType: asStr(r.COVER_TYPE_NAME, 'Unknown'),
    coverSubType: asStr(r.COVER_TYPE_NAME, 'Unknown'),
    covers: asStr(r.COVERS),
    configList: asStr(r.CONFIG_LIST),
    power: asYesNo(r.POWER_FLAG),
    powerPlus: asYesNo(r.POWER_PLUS_FLAG),
    socozi: asYesNo(r.SOCOZI_FLAG),
    nextLevel: asYesNo(r.NEXT_LEVEL_FLAG),
    wirelessCharge: asYesNo(r.WIRELESS_CHARGE_FLAG),
    openDollars: asNum(r.OPEN_DOLLARS),
    openQty: asNum(r.QTY_OPEN),
    complQty: asNum(r.QTY_COMPLETE),
    schedQty: asNum(r.QTY_SCHEDULED),
    seats: asNum(r.ORDER_ITEM_VOLUME),
    lateFlag: lateVal === '1' || lateVal === 'y' || lateVal === 'yes' || lateVal === 'true',
    isNegativeScheduled: asNum(r.IS_NEGATIVE_SCHEDULED) === 1,
    isAbnormalOrderDate: asNum(r.IS_ABNORMAL_ORDER_DATE) === 1,
    orderLineTag1: asStr(r.SOLD_ORDER),
    orderLineTag2: asStr(r.ORDER_CODE),
  };
}

function mapHanaHistoryCubeRow(r: Record<string, unknown>): HistoryMonthlyCubeRow {
  const company = asCompany(r.COMPANY_CODE);
  const yearNum = asNum(r.CALENDAR_YEAR) || new Date().getFullYear();
  const monthNum = Math.max(1, Math.min(12, asNum(r.CALENDAR_MONTH) || 1));
  const monthShort = asStr(r.MONTH_SHORT_NAME) || MONTHS[monthNum - 1];
  const fallbackFiscal = computeFiscalFromDate(yearNum, monthNum);

  return {
    company,
    year: String(yearNum),
    quarter: asQuarter(r.CALENDAR_QUARTER, monthNum),
    month: monthShort,
    monthNum,
    fiscalYear: asStr(r.FISCAL_YEAR, fallbackFiscal.fiscalYear),
    fiscalQuarter: asQuarter(r.FISCAL_QUARTER, monthNum),
    fiscalPeriod: asStr(r.FISCAL_PERIOD, fallbackFiscal.fiscalPeriod).padStart(2, '0'),
    shipQty: asNum(r.SHIP_QTY),
    grossSales: asNum(r.GROSS_SALES),
    netSaleAmt: asNum(r.NET_SALE_AMT),
    shippedSeats: asNum(r.SHIP_SEATS),
    totalCost: asNum(r.TOTAL_COST),
    grossMarginAmt: asNum(r.GROSS_MARGIN_AMT),
  };
}

export class HanaSnapshotService {
  private readonly baseDir: string;
  private readonly pool: HanaDualPoolManager;
  private readonly onSnapshotSwapped?: () => void;

  private schedulerTimer: ReturnType<typeof setTimeout> | null = null;
  private nextScheduledAt: string | null = null;
  private syncInFlight: Promise<{
    ok: boolean;
    meta?: HanaSnapshotMeta;
    error?: string;
  }> | null = null;
  private currentMeta: HanaSnapshotMeta | null = null;
  private hasHistoryCubeOnDisk = false;
  private lastSyncError: string | null = null;

  constructor(options?: {
    sliceDir?: string;
    pool?: HanaDualPoolManager;
    onSnapshotSwapped?: () => void;
  }) {
    this.baseDir = path.resolve(options?.sliceDir ?? env.SLICE_DIR);
    this.pool = options?.pool ?? hanaPool;
    this.onSnapshotSwapped = options?.onSnapshotSwapped;
  }

  // 安全路径边界校验：确保快照目录严格位于 SLICE_DIR 内部
  private resolveMasterFile(fileName: string): string {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '');
    const masterDir = path.resolve(this.baseDir, 'master');
    const target = path.resolve(masterDir, safeName);
    if (!target.startsWith(this.baseDir + path.sep)) {
      throw new Error('Snapshot path escapes configured SLICE_DIR');
    }
    return target;
  }

  private getWindowYears(): string[] {
    const currentYear = new Date().getFullYear();
    const count = Math.max(1, env.HANA_SNAPSHOT_YEARS);
    const years: string[] = [];
    for (let i = count - 1; i >= 0; i -= 1) {
      years.push(String(currentYear - i));
    }
    return years;
  }

  hasDiskSnapshot(): boolean {
    return this.currentMeta !== null;
  }

  hasDiskHistoryCube(): boolean {
    return this.hasHistoryCubeOnDisk;
  }

  private async fetchHistoryCubeFromHana(timeoutMs: number): Promise<HistoryMonthlyCubeRow[]> {
    const cubeSql = `
SELECT "COMPANY_CODE", "CALENDAR_YEAR", "CALENDAR_QUARTER", "CALENDAR_MONTH",
       "MONTH_SHORT_NAME", "FISCAL_YEAR", "FISCAL_QUARTER", "FISCAL_PERIOD",
       SUM("QTY_SHIPPED") AS "SHIP_QTY",
       SUM("GROSS_SALES") AS "GROSS_SALES",
       SUM("NET_SALE_AMT") AS "NET_SALE_AMT",
       SUM("SHIPPED_ITEM_VOLUME") AS "SHIP_SEATS",
       SUM("TOTAL_COST") AS "TOTAL_COST",
       SUM("GROSS_MARGIN_AMT") AS "GROSS_MARGIN_AMT"
FROM "ADS"."V_FR_SALES_LINE_DETAIL"
WHERE "CALENDAR_YEAR" IS NOT NULL
GROUP BY "COMPANY_CODE", "CALENDAR_YEAR", "CALENDAR_QUARTER", "CALENDAR_MONTH",
         "MONTH_SHORT_NAME", "FISCAL_YEAR", "FISCAL_QUARTER", "FISCAL_PERIOD"`;
    const raw = await this.pool.querySnapshot<Record<string, unknown>>(cubeSql, [], {
      timeoutMs,
    });
    const out: HistoryMonthlyCubeRow[] = [];
    for (let i = 0; i < raw.length; i += 1) {
      out.push(mapHanaHistoryCubeRow(raw[i]));
    }
    return out;
  }

  // 若旧版磁盘快照尚未包含全历史月度预聚合立方，仅执行 1 条轻量 GROUP BY 补齐（返回 ~240 行，不重拉 20 万行明细）
  async syncHistoryCubeOnlyIfMissing(): Promise<{ ok: boolean; rowCount: number }> {
    if (!env.HANA_SNAPSHOT_ENABLED_BOOL || !this.pool.isLiveHanaReady() || this.hasHistoryCubeOnDisk) {
      return { ok: false, rowCount: 0 };
    }
    try {
      const pullTimeoutMs = Math.max(env.HANA_QUERY_TIMEOUT_MS, env.HANA_SNAPSHOT_TIMEOUT_MS);
      const cube = await this.fetchHistoryCubeFromHana(pullTimeoutMs);
      if (cube.length === 0) return { ok: false, rowCount: 0 };

      const masterDir = path.resolve(this.baseDir, 'master');
      await fs.mkdir(masterDir, { recursive: true });
      const finalPath = this.resolveMasterFile('history_monthly_cube.json.gz');
      const tmpPath = `${finalPath}.tmp`;
      await fs.writeFile(tmpPath, gzipSync(Buffer.from(JSON.stringify(cube))));
      await fs.rename(tmpPath, finalPath);

      biDataEngine.loadHistoryMonthlyCube(cube);
      this.hasHistoryCubeOnDisk = true;
      return { ok: true, rowCount: cube.length };
    } catch {
      return { ok: false, rowCount: 0 };
    }
  }

  getScheduleLabel(): string {
    const hh = String(env.HANA_SNAPSHOT_CRON_HOUR).padStart(2, '0');
    const mm = String(env.HANA_SNAPSHOT_CRON_MINUTE).padStart(2, '0');
    return `每日 ${hh}:${mm} 低峰单次拉取（近 ${env.HANA_SNAPSHOT_YEARS} 年）`;
  }

  getStatus(): HanaSnapshotStatus {
    return {
      enabled: env.HANA_SNAPSHOT_ENABLED_BOOL,
      dataOrigin: biDataEngine.dataOrigin,
      hasDiskSnapshot: this.currentMeta !== null,
      syncing: this.syncInFlight !== null,
      snapshotDir: path.resolve(this.baseDir, 'master'),
      scheduleLabel: this.getScheduleLabel(),
      nextScheduledAt: this.nextScheduledAt,
      lastSyncedAt: this.currentMeta?.syncedAt ?? null,
      lastSyncDurationMs: this.currentMeta?.durationMs ?? null,
      lastSyncReason: this.currentMeta?.reason ?? null,
      lastSyncError: this.lastSyncError,
      windowYears: this.currentMeta?.windowYears ?? biDataEngine.sliceWindowYears,
      rowCounts: {
        salesLines: biDataEngine.salesLines.length,
        invoiceHeaders: biDataEngine.invoiceHeaders.length,
        openOrders: biDataEngine.openOrders.length,
      },
      fallbackEnabled: env.HANA_FALLBACK_TO_SNAPSHOT_BOOL,
      fallbackCount: biDataEngine.fallbackServeCount,
    };
  }

  // 启动时优先加载上次落盘的 HANA 快照（零 HANA 压力，即使 HANA 此时宕机也能秒级可用）
  async hydrateFromDisk(): Promise<{ loaded: boolean; meta: HanaSnapshotMeta | null }> {
    if (!env.HANA_SNAPSHOT_ENABLED_BOOL) {
      return { loaded: false, meta: null };
    }

    try {
      const metaPath = this.resolveMasterFile('snapshot-meta.json');
      const rawMeta = await fs.readFile(metaPath, 'utf8');
      const meta = JSON.parse(rawMeta) as HanaSnapshotMeta;

      const [salesGz, headersGz, openGz, cubeGz] = await Promise.all([
        fs.readFile(this.resolveMasterFile('sales_lines.json.gz')),
        fs.readFile(this.resolveMasterFile('invoice_headers.json.gz')),
        fs.readFile(this.resolveMasterFile('open_orders.json.gz')),
        fs.readFile(this.resolveMasterFile('history_monthly_cube.json.gz')).catch(() => null),
      ]);

      const salesLines = JSON.parse(gunzipSync(salesGz).toString('utf8')) as SalesLineRecord[];
      const invoiceHeaders = JSON.parse(
        gunzipSync(headersGz).toString('utf8'),
      ) as InvoiceHeaderRecord[];
      const openOrders = JSON.parse(gunzipSync(openGz).toString('utf8')) as OpenOrderRecord[];
      const historyMonthlyCube = cubeGz
        ? (JSON.parse(gunzipSync(cubeGz).toString('utf8')) as HistoryMonthlyCubeRow[])
        : undefined;

      biDataEngine.loadExternalSnapshot({
        salesLines,
        invoiceHeaders,
        openOrders,
        historyMonthlyCube,
        batchId: meta.batchId,
        etlDate: `${meta.syncedAt.replace('T', ' ').slice(0, 19)} UTC`,
        windowYears: meta.windowYears,
      });

      this.currentMeta = meta;
      this.hasHistoryCubeOnDisk = Boolean(historyMonthlyCube && historyMonthlyCube.length > 0);
      this.lastSyncError = null;
      this.onSnapshotSwapped?.();
      return { loaded: true, meta };
    } catch {
      return { loaded: false, meta: null };
    }
  }

  // 串行单次拉取 HANA（并发=1，不叠加撞击 HANA）并原子写盘；若中途 HANA 崩溃则保留上一版有效快照
  async syncFromHana(reason = 'scheduled-overnight'): Promise<{
    ok: boolean;
    meta?: HanaSnapshotMeta;
    error?: string;
  }> {
    if (!env.HANA_SNAPSHOT_ENABLED_BOOL) {
      return { ok: false, error: 'HANA disk snapshot is disabled via HANA_SNAPSHOT_ENABLED=false' };
    }
    if (!this.pool.isLiveHanaReady()) {
      return { ok: false, error: 'SAP HANA 连接池未就绪（当前为镜像模式），无法拉取快照' };
    }

    if (this.syncInFlight) {
      return this.syncInFlight;
    }

    const runner = (async () => {
      const started = Date.now();
      const windowYears = this.getWindowYears();
      // 按年份倒序分年串行拉取（优先保障最新年份完整，单次 SQL 扫描量降至 1/N，大幅降低 HANA 内存峰值与超时风险）
      const yearsDesc = windowYears.map((y) => Number(y)).sort((a, b) => b - a);
      const maxRows = env.HANA_SNAPSHOT_MAX_ROWS;
      const pullTimeoutMs = Math.max(env.HANA_QUERY_TIMEOUT_MS, env.HANA_SNAPSHOT_TIMEOUT_MS);
      const breatheBetweenChunks = async () => {
        if (env.NODE_ENV === 'test') return;
        await new Promise((resolve) => setTimeout(resolve, 150));
      };

      try {
        // 先跑 1 次轻量真握手确认 HANA 存活，避免对假死库发大查询
        const ping = await this.pool.verifyConnection();
        if (!ping.ok) {
          throw new Error(ping.error ?? 'SAP HANA 握手未通过，跳过本次拉取并保留旧快照');
        }

        // 1/3 按年份分片串行拉取近 N 年出货明细宽表（走长超时 snapshotPool，避免 15s socket recv 超时）
        const salesSqlByYear = `
SELECT "COMPANY_CODE", "COMPANY_NAME", "INVOICE_NO", "INVOICE_LINE_NO", "ORDER_NO",
       "INVOICE_DATE", "ORDER_DATE", "REQUEST_DATE",
       "CALENDAR_YEAR", "CALENDAR_QUARTER", "CALENDAR_MONTH", "MONTH_SHORT_NAME", "YEAR_MONTH",
       "FISCAL_YEAR", "FISCAL_QUARTER", "FISCAL_PERIOD",
       "CUSTOMER_KEY", "CUSTOMER_CODE", "CUSTOMER_NAME", "CUSTOMER_NAME_NUMBER",
       "CUSTOMER_GROUP", "CUSTOMER_GROUP_SFI", "SALES_REP_NAME", "SALES_MANAGER_NAME",
       "SHIP_CITY", "SHIP_STATE", "SHIP_ZIPCODE", "CUSTOMER_PO", "ORDER_CODE", "LOAD_NO",
       "SHIP_NAME", "SHIP_METHOD", "PRODUCT_TYPE_NAME", "PRODUCT_TYPE_L1", "PRODUCT_TYPE_L2",
       "STYLE_GROUP", "STYLE", "COVER_TYPE_NAME", "COVERS", "CONFIG_LIST", "POWER_HEADREST",
       "POWER_FLAG", "POWER_PLUS_FLAG", "POWER_MEMORY_FLAG", "POWER_220V_FLAG",
       "SWIVEL_FLAG", "DUCK_COMMANDER_FLAG", "I_RECLINER_FLAG", "SOCOZI_FLAG",
       "LUMBAR_FLAG", "WIRELESS_POWER_FLAG", "NEXT_LEVEL_FLAG", "WIRELESS_CHARGE_FLAG",
       "UNIT_PRICE", "QTY_SHIPPED", "GROSS_SALES", "ORDER_DISCOUNT_AMT", "NET_SALE_AMT",
       "SHIPPED_ITEM_VOLUME", "MATERIAL_COST", "LABOR_COST", "OTHER_COST", "SGA_COST",
       "TOTAL_COST", "GROSS_MARGIN_AMT", "IS_CREDIT_MEMO", "IS_ZERO_DOLLAR_LINE"
FROM "ADS"."V_FR_SALES_LINE_DETAIL"
WHERE "CALENDAR_YEAR" = ?
LIMIT ?`;

        // 逐行循环映射写入（严禁使用 push(...chunk) 展开超过 ~12万行会触发 V8 Maximum call stack size exceeded，同时避免保留双份原始大数组）
        const salesLines: SalesLineRecord[] = [];
        for (const year of yearsDesc) {
          const remaining = maxRows - salesLines.length;
          if (remaining <= 0) break;
          const chunk = await this.pool.querySnapshot<Record<string, unknown>>(
            salesSqlByYear,
            [year, remaining],
            { timeoutMs: pullTimeoutMs },
          );
          for (let i = 0; i < chunk.length; i += 1) {
            salesLines.push(mapHanaSalesLine(chunk[i]));
          }
          await breatheBetweenChunks();
        }

        // 2/3 按年份分片串行拉取近 N 年零扇出发票抬头宽表
        const headersSqlByYear = `
SELECT "COMPANY_CODE", "INVOICE_NO", "ORDER_NO", "INVOICE_YEAR",
       "INVOICE_DATE", "ORDER_DATE", "REQUEST_DATE", "FISCAL_YEAR",
       "CUSTOMER_KEY", "CUSTOMER_CODE", "CUSTOMER_NAME", "SALES_REP_NAME", "SALES_MANAGER_NAME",
       "CUSTOMER_PO", "SHIP_NAME", "SHIP_CITY", "SHIP_STATE", "SHIP_METHOD", "LOAD_NO",
       "INV_HDR_NET_SALES", "FREIGHT_AMT", "FUEL_SURCHARGE",
       "DETAIL_LINE_COUNT", "TOTAL_QTY_SHIPPED", "DETAIL_NET_SALE_AMT",
       "DETAIL_TOTAL_COST", "DETAIL_GROSS_MARGIN_AMT"
FROM "ADS"."V_FR_INVOICE_SEARCH"
WHERE "INVOICE_YEAR" = ?
LIMIT ?`;

        const invoiceHeaders: InvoiceHeaderRecord[] = [];
        for (const year of yearsDesc) {
          const remaining = maxRows - invoiceHeaders.length;
          if (remaining <= 0) break;
          const chunk = await this.pool.querySnapshot<Record<string, unknown>>(
            headersSqlByYear,
            [year, remaining],
            { timeoutMs: pullTimeoutMs },
          );
          for (let i = 0; i < chunk.length; i += 1) {
            invoiceHeaders.push(mapHanaInvoiceHeader(chunk[i]));
          }
          await breatheBetweenChunks();
        }

        // 3/3 串行拉取当前在手未出货订单快照
        const openSql = `
SELECT "OPEN_ORDER_ROW_ID", "SNAPSHOT_DATE", "COMPANY_CODE", "ORDER_NO", "ORDER_LINE_NO",
       "ORDER_DATE", "ORDER_YEAR", "ORDER_FISCAL_YEAR", "REQUEST_DATE", "SCHED_DATE",
       "CUSTOMER_KEY", "CUSTOMER_NAME", "CUSTOMER_NAME_NUMBER", "CUSTOMER_GROUP_SFI",
       "SALES_REP_NAME", "SALES_MANAGER_NAME", "CUSTOMER_PO", "SHIP_CITY", "SHIP_STATE",
       "ORDER_CODE", "SOLD_ORDER", "SCHED_STATUS", "LATE_FLAG",
       "STYLE", "STYLE_GROUP", "PRODUCT_TYPE_NAME", "COVER_TYPE_NAME", "CONFIG_LIST", "COVERS",
       "POWER_FLAG", "POWER_PLUS_FLAG", "SOCOZI_FLAG", "NEXT_LEVEL_FLAG", "WIRELESS_CHARGE_FLAG",
       "OPEN_DOLLARS", "QTY_OPEN", "QTY_COMPLETE", "QTY_SCHEDULED", "ORDER_ITEM_VOLUME",
       "IS_NEGATIVE_SCHEDULED", "IS_ABNORMAL_ORDER_DATE"
FROM "ADS"."V_FR_OPEN_ORDERS_DETAIL"
LIMIT ?`;

        const rawOpen = await this.pool.querySnapshot<Record<string, unknown>>(
          openSql,
          [maxRows],
          { timeoutMs: pullTimeoutMs },
        );
        const openOrders: OpenOrderRecord[] = [];
        for (let i = 0; i < rawOpen.length; i += 1) {
          openOrders.push(mapHanaOpenOrder(rawOpen[i]));
        }

        // 4/4 轻量拉取全历史月度汇总立方（单条 GROUP BY 仅 ~240 行，赋予前端全历史年份字典与 0ms 趋势/年度汇总，不增加明细体积）
        let historyMonthlyCube: HistoryMonthlyCubeRow[] = [];
        try {
          await breatheBetweenChunks();
          historyMonthlyCube = await this.fetchHistoryCubeFromHana(pullTimeoutMs);
        } catch {
          // 软降级：若汇总查询异常不阻断主快照，由 loadExternalSnapshot 自动从 3 年明细派生
          historyMonthlyCube = [];
        }

        const historyYears = Array.from(
          new Set([
            ...windowYears,
            ...historyMonthlyCube.map((r) => r.year).filter(Boolean),
          ]),
        ).sort();

        const syncedAt = new Date().toISOString();
        const stamp = syncedAt.replace(/[-:TZ.]/g, '').slice(0, 14);
        const batchId = `${stamp}_HANA_SNAP`;
        const durationMs = Date.now() - started;

        const meta: HanaSnapshotMeta = {
          schemaVersion: 2,
          batchId,
          syncedAt,
          reason,
          windowYears,
          historyYears,
          durationMs,
          rowCounts: {
            salesLines: salesLines.length,
            invoiceHeaders: invoiceHeaders.length,
            openOrders: openOrders.length,
            historyCubeRows: historyMonthlyCube.length,
          },
        };

        // 原子压缩落盘：先写 .tmp 再 rename，避免半成品破坏历史可用快照
        const masterDir = path.resolve(this.baseDir, 'master');
        await fs.mkdir(masterDir, { recursive: true });

        const writeAtomic = async (fileName: string, content: Buffer | string) => {
          const finalPath = this.resolveMasterFile(fileName);
          const tmpPath = `${finalPath}.tmp`;
          await fs.writeFile(tmpPath, content);
          await fs.rename(tmpPath, finalPath);
        };

        await writeAtomic('sales_lines.json.gz', gzipSync(Buffer.from(JSON.stringify(salesLines))));
        await writeAtomic(
          'invoice_headers.json.gz',
          gzipSync(Buffer.from(JSON.stringify(invoiceHeaders))),
        );
        await writeAtomic('open_orders.json.gz', gzipSync(Buffer.from(JSON.stringify(openOrders))));
        if (historyMonthlyCube.length > 0) {
          await writeAtomic(
            'history_monthly_cube.json.gz',
            gzipSync(Buffer.from(JSON.stringify(historyMonthlyCube))),
          );
        }
        await writeAtomic('snapshot-meta.json', JSON.stringify(meta, null, 2));

        // 全部落盘成功后才原子切换内存数据引擎
        biDataEngine.loadExternalSnapshot({
          salesLines,
          invoiceHeaders,
          openOrders,
          historyMonthlyCube,
          batchId,
          etlDate: `${syncedAt.replace('T', ' ').slice(0, 19)} UTC`,
          windowYears,
        });

        this.currentMeta = meta;
        this.hasHistoryCubeOnDisk = historyMonthlyCube.length > 0;
        this.lastSyncError = null;
        this.onSnapshotSwapped?.();

        return { ok: true, meta };
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        this.lastSyncError = msg;
        return { ok: false, error: msg };
      } finally {
        this.syncInFlight = null;
      }
    })();

    this.syncInFlight = runner;
    return runner;
  }

  private computeNextDelayMs(now = new Date()): { delayMs: number; nextRunIso: string } {
    const next = new Date(now.getTime());
    next.setHours(env.HANA_SNAPSHOT_CRON_HOUR, env.HANA_SNAPSHOT_CRON_MINUTE, 0, 0);
    if (next.getTime() <= now.getTime() + 1000) {
      next.setDate(next.getDate() + 1);
    }
    return {
      delayMs: Math.max(1000, next.getTime() - now.getTime()),
      nextRunIso: next.toISOString(),
    };
  }

  // 注册每日凌晨低峰单次拉取定时器（默认 03:00）
  startScheduler(): void {
    if (!env.HANA_SNAPSHOT_ENABLED_BOOL || !this.pool.isLiveHanaReady()) return;
    this.stopScheduler();

    const scheduleNext = () => {
      const { delayMs, nextRunIso } = this.computeNextDelayMs();
      this.nextScheduledAt = nextRunIso;
      this.schedulerTimer = setTimeout(() => {
        void this.syncFromHana('scheduled-overnight').finally(() => {
          if (this.schedulerTimer) {
            scheduleNext();
          }
        });
      }, delayMs);
      this.schedulerTimer.unref?.();
    };

    scheduleNext();
  }

  stopScheduler(): void {
    if (this.schedulerTimer) {
      clearTimeout(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.nextScheduledAt = null;
  }
}

export const hanaSnapshotService = new HanaSnapshotService();
