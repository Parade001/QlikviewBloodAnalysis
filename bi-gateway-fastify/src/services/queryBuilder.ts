import type { BiUserContext } from '../plugins/authGuard';

export interface FilterSpec {
  company?: 'ALL' | 'SMI' | 'FFI';
  include?: Record<string, string[]>;
  exclude?: Record<string, string[]>;
  searchText?: string;
}

export interface AggregateQueryInput {
  dimensions: string[];
  metrics: string[];
  filters: FilterSpec;
  shipAndOpen?: boolean;
  limit?: number;
}

export interface BuiltSqlQuery {
  sql: string;
  params: unknown[];
  projectedColumns: string[];
  strippedCostColumns: string[];
}

// 严格维度白名单：外部键 -> HANA 安全标识符
export const DIMENSION_ALLOWLIST: Record<string, { lineCol: string; openCol?: string; label: string }> = {
  company: { lineCol: 'COMPANY_CODE', openCol: 'COMPANY_CODE', label: 'Company' },
  year: { lineCol: 'CALENDAR_YEAR', openCol: 'ORDER_YEAR', label: 'Year' },
  quarter: { lineCol: 'CALENDAR_QUARTER', label: 'Quarter' },
  month: { lineCol: 'MONTH_SHORT_NAME', label: 'Month' },
  yearMonth: { lineCol: 'YEAR_MONTH', openCol: 'ORDER_YEAR_MONTH', label: 'Year/Month' },
  fiscalYear: { lineCol: 'FISCAL_YEAR', openCol: 'ORDER_FISCAL_YEAR', label: 'Fiscal Year' },
  fiscalQuarter: { lineCol: 'FISCAL_QUARTER', label: 'Fiscal Quarter' },
  fiscalPeriod: { lineCol: 'FISCAL_PERIOD', label: 'Fiscal Period' },
  customer: { lineCol: 'CUSTOMER_NAME_NUMBER', openCol: 'CUSTOMER_NAME_NUMBER', label: 'Customer' },
  customerGroup: { lineCol: 'CUSTOMER_GROUP_SFI', openCol: 'CUSTOMER_GROUP_SFI', label: 'SFI Cust Grp' },
  salesRep: { lineCol: 'SALES_REP_NAME', openCol: 'SALES_REP_NAME', label: 'Sales Rep' },
  rsm: { lineCol: 'SALES_MANAGER_NAME', openCol: 'SALES_MANAGER_NAME', label: 'RSM' },
  productType: { lineCol: 'PRODUCT_TYPE_L1', openCol: 'PRODUCT_TYPE_NAME', label: 'Prod Type' },
  productSubType: { lineCol: 'PRODUCT_SUB_TYPE', openCol: 'PRODUCT_SUB_TYPE', label: 'Prod SubType' },
  styleGroup: { lineCol: 'STYLE_GROUP', openCol: 'STYLE_GROUP', label: 'Group' },
  collection: { lineCol: 'COLLECTION_NAME', openCol: 'COLLECTION_NAME', label: 'Collection' },
  style: { lineCol: 'STYLE', openCol: 'STYLE', label: 'Style' },
  coverType: { lineCol: 'COVER_TYPE_NAME', openCol: 'COVER_TYPE_NAME', label: 'Cover Type' },
  coverSubType: { lineCol: 'COVER_SUB_TYPE', openCol: 'COVER_SUB_TYPE', label: 'Cover SubType' },
  covers: { lineCol: 'COVERS', openCol: 'COVERS', label: 'Covers' },
  shipCity: { lineCol: 'SHIP_CITY', openCol: 'SHIP_CITY', label: 'Ship City' },
  shipState: { lineCol: 'SHIP_STATE', openCol: 'SHIP_STATE', label: 'Ship State' },
  shipZip: { lineCol: 'SHIP_ZIPCODE', label: 'Ship ZipCode' },
  orderCode: { lineCol: 'ORDER_CODE', openCol: 'ORDER_CODE', label: 'Order Code' },
  orderDate: { lineCol: 'ORDER_DATE', openCol: 'ORDER_DATE', label: 'Order Date' },
  invoiceDate: { lineCol: 'INVOICE_DATE', label: 'Invoice Date' },
  power: { lineCol: 'POWER_FLAG', openCol: 'POWER_FLAG', label: 'Power' },
  powerPlus: { lineCol: 'POWER_PLUS_FLAG', openCol: 'POWER_PLUS_FLAG', label: 'Power Plus' },
  powerHeadrest: { lineCol: 'POWER_HEADREST', label: 'Power Headrest' },
  memoryPower: { lineCol: 'POWER_MEMORY_FLAG', label: 'Memory Power' },
  power220v: { lineCol: 'POWER_220V_FLAG', label: 'Power 220V' },
  swivel: { lineCol: 'SWIVEL_FLAG', label: 'Swivel' },
  duckCommander: { lineCol: 'DUCK_COMMANDER_FLAG', label: 'Duck Commander' },
  iRecliner: { lineCol: 'I_RECLINER_FLAG', label: 'iRecliner' },
  socozi: { lineCol: 'SOCOZI_FLAG', openCol: 'SOCOZI_FLAG', label: 'SoCozi' },
  lumbar: { lineCol: 'LUMBAR_FLAG', label: 'Lumbar' },
  wirelessPower: { lineCol: 'WIRELESS_POWER_FLAG', label: 'Wireless Power' },
  nextLevel: { lineCol: 'NEXT_LEVEL_FLAG', openCol: 'NEXT_LEVEL_FLAG', label: 'NextLevel' },
  wirelessCharge: { lineCol: 'WIRELESS_CHARGE_FLAG', openCol: 'WIRELESS_CHARGE_FLAG', label: 'Wireless Charge' },
};

export interface MetricDefinition {
  sqlExpr: string;
  alias: string;
  isCostSensitive: boolean;
  source: 'ship' | 'open' | 'ratio';
}

// 严格指标白名单（所有比率均为聚合后分子/分母，严禁对明细求均值）
export const METRIC_ALLOWLIST: Record<string, MetricDefinition> = {
  shipQty: { sqlExpr: 'SUM(V.QTY_SHIPPED)', alias: 'SHIP_QTY', isCostSensitive: false, source: 'ship' },
  shipDollars: { sqlExpr: 'SUM(V.NET_SALE_AMT)', alias: 'SHIP_DOLLARS', isCostSensitive: false, source: 'ship' },
  grossSales: { sqlExpr: 'SUM(V.GROSS_SALES)', alias: 'GROSS_SALES', isCostSensitive: false, source: 'ship' },
  shipSeats: { sqlExpr: 'SUM(V.SHIPPED_ITEM_VOLUME)', alias: 'SHIP_SEATS', isCostSensitive: false, source: 'ship' },
  aup: {
    sqlExpr: 'CASE WHEN SUM(V.QTY_SHIPPED) <> 0 THEN SUM(V.NET_SALE_AMT) / SUM(V.QTY_SHIPPED) ELSE 0 END',
    alias: 'AUP',
    isCostSensitive: false,
    source: 'ratio',
  },
  openQty: { sqlExpr: 'SUM(O.QTY_OPEN)', alias: 'OPEN_QTY', isCostSensitive: false, source: 'open' },
  openDollars: { sqlExpr: 'SUM(O.OPEN_DOLLARS)', alias: 'OPEN_DOLLARS', isCostSensitive: false, source: 'open' },
  openSeats: { sqlExpr: 'SUM(O.ORDER_ITEM_VOLUME)', alias: 'OPEN_SEATS', isCostSensitive: false, source: 'open' },
  totalCost: { sqlExpr: 'SUM(V.TOTAL_COST)', alias: 'TOTAL_COST', isCostSensitive: true, source: 'ship' },
  grossMarginAmt: { sqlExpr: 'SUM(V.GROSS_MARGIN_AMT)', alias: 'GROSS_MARGIN_AMT', isCostSensitive: true, source: 'ship' },
  grossMarginPct: {
    sqlExpr: 'CASE WHEN SUM(V.NET_SALE_AMT) <> 0 THEN SUM(V.GROSS_MARGIN_AMT) / SUM(V.NET_SALE_AMT) ELSE 0 END',
    alias: 'GROSS_MARGIN_PCT',
    isCostSensitive: true,
    source: 'ratio',
  },
};

export const COST_SENSITIVE_COLUMNS = new Set([
  'MATERIAL_COST',
  'LABOR_COST',
  'OTHER_COST',
  'SGA_COST',
  'TOTAL_COST',
  'GROSS_MARGIN_AMT',
  'GROSS_MARGIN_PCT',
  'DETAIL_TOTAL_COST',
  'DETAIL_GROSS_MARGIN_AMT',
]);

export function assertValidDimension(dimKey: string): { lineCol: string; openCol?: string; label: string } {
  const found = DIMENSION_ALLOWLIST[dimKey];
  if (!found) {
    throw new Error(`Disallowed dimension identifier: ${dimKey}`);
  }
  return found;
}

export function assertValidMetric(metricKey: string): MetricDefinition {
  const found = METRIC_ALLOWLIST[metricKey];
  if (!found) {
    throw new Error(`Disallowed metric identifier: ${metricKey}`);
  }
  return found;
}

export function stripCostFieldsFromRows<T extends Record<string, unknown>>(
  rows: T[],
  canViewCost: boolean,
): T[] {
  if (canViewCost) return rows;
  return rows.map((row) => {
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      if (!COST_SENSITIVE_COLUMNS.has(k.toUpperCase())) {
        cleaned[k] = v;
      }
    }
    return cleaned as T;
  });
}

function appendWhereClauses(
  filters: FilterSpec,
  tableAlias: string,
  useOpenCols: boolean,
  params: unknown[],
): string[] {
  const clauses: string[] = [];

  if (filters.company && filters.company !== 'ALL') {
    clauses.push(`${tableAlias}."COMPANY_CODE" = ?`);
    params.push(filters.company);
  }

  for (const [dimKey, values] of Object.entries(filters.include ?? {})) {
    if (!values || values.length === 0) continue;
    const def = assertValidDimension(dimKey);
    const col = useOpenCols ? def.openCol : def.lineCol;
    if (!col) continue;
    const placeholders = values.map(() => '?').join(', ');
    clauses.push(`${tableAlias}."${col}" IN (${placeholders})`);
    for (let i = 0; i < values.length; i += 1) {
      params.push(values[i]);
    }
  }

  for (const [dimKey, values] of Object.entries(filters.exclude ?? {})) {
    if (!values || values.length === 0) continue;
    const def = assertValidDimension(dimKey);
    const col = useOpenCols ? def.openCol : def.lineCol;
    if (!col) continue;
    const placeholders = values.map(() => '?').join(', ');
    clauses.push(`${tableAlias}."${col}" NOT IN (${placeholders})`);
    for (let i = 0; i < values.length; i += 1) {
      params.push(values[i]);
    }
  }

  return clauses;
}

export function buildParameterizedAggregateSql(
  input: AggregateQueryInput,
  user: BiUserContext,
): BuiltSqlQuery {
  const dims = input.dimensions.map((d) => ({ key: d, ...assertValidDimension(d) }));
  const strippedCostColumns: string[] = [];
  const allowedMetrics: Array<{ key: string; def: MetricDefinition }> = [];

  for (const mKey of input.metrics) {
    const def = assertValidMetric(mKey);
    if (def.isCostSensitive && !user.canViewCost) {
      strippedCostColumns.push(def.alias);
      continue;
    }
    allowedMetrics.push({ key: mKey, def });
  }

  if (allowedMetrics.length === 0) {
    allowedMetrics.push({ key: 'shipDollars', def: METRIC_ALLOWLIST.shipDollars });
  }

  const limit = Math.min(Math.max(input.limit ?? 500, 1), 10000);
  const params: unknown[] = [];

  if (input.shipAndOpen) {
    const commonDims = dims.filter((d) => Boolean(d.openCol));
    const shipDimSelect = commonDims.map((d) => `V."${d.lineCol}"`).join(', ');
    const openDimSelect = commonDims.map((d) => `O."${d.openCol}"`).join(', ');
    const shipGroupBy = commonDims.map((_, idx) => `${idx + 1}`).join(', ');

    const shipWhere = appendWhereClauses(input.filters, 'V', false, params);
    const openWhere = appendWhereClauses(input.filters, 'O', true, params);

    const joinPredicates = commonDims
      .map((d) => `S."${d.lineCol}" = O."${d.openCol}"`)
      .join(' AND ');

    const finalDimCols = commonDims
      .map((d) => `COALESCE(S."${d.lineCol}", O."${d.openCol}") AS "${d.lineCol}"`)
      .join(', ');

    const sql = `
WITH SHIP_AGG AS (
  SELECT ${shipDimSelect ? `${shipDimSelect}, ` : ''}
         SUM(V."NET_SALE_AMT") AS SHIP_DOLLARS,
         SUM(V."QTY_SHIPPED") AS SHIP_QTY,
         SUM(V."SHIPPED_ITEM_VOLUME") AS SHIP_SEATS${
           user.canViewCost ? ', SUM(V."TOTAL_COST") AS TOTAL_COST, SUM(V."GROSS_MARGIN_AMT") AS GROSS_MARGIN_AMT' : ''
         }
  FROM "ADS"."V_FR_SALES_LINE_DETAIL" V
  INNER JOIN "ADS"."V_FR_AUTH_USER_SCOPE" AUTH
    ON AUTH."CUSTOMER_KEY" = V."CUSTOMER_KEY" AND AUTH."FINE_USERNAME" = ?
  ${shipWhere.length ? `WHERE ${shipWhere.join(' AND ')}` : ''}
  ${shipGroupBy ? `GROUP BY ${shipGroupBy}` : ''}
),
OPEN_AGG AS (
  SELECT ${openDimSelect ? `${openDimSelect}, ` : ''}
         SUM(O."OPEN_DOLLARS") AS OPEN_DOLLARS,
         SUM(O."QTY_OPEN") AS OPEN_QTY,
         SUM(O."ORDER_ITEM_VOLUME") AS OPEN_SEATS
  FROM "ADS"."V_FR_OPEN_ORDERS_DETAIL" O
  INNER JOIN "ADS"."V_FR_AUTH_USER_SCOPE" AUTH
    ON AUTH."CUSTOMER_KEY" = O."CUSTOMER_KEY" AND AUTH."FINE_USERNAME" = ?
  ${openWhere.length ? `WHERE ${openWhere.join(' AND ')}` : ''}
  ${shipGroupBy ? `GROUP BY ${shipGroupBy}` : ''}
)
SELECT ${finalDimCols ? `${finalDimCols}, ` : ''}
       COALESCE(S.SHIP_DOLLARS, 0) AS SHIP_DOLLARS,
       COALESCE(S.SHIP_QTY, 0) AS SHIP_QTY,
       COALESCE(S.SHIP_SEATS, 0) AS SHIP_SEATS,
       COALESCE(O.OPEN_DOLLARS, 0) AS OPEN_DOLLARS,
       COALESCE(O.OPEN_QTY, 0) AS OPEN_QTY,
       COALESCE(O.OPEN_SEATS, 0) AS OPEN_SEATS,
       CASE WHEN COALESCE(S.SHIP_QTY, 0) <> 0 THEN S.SHIP_DOLLARS / S.SHIP_QTY ELSE 0 END AS AUP${
         user.canViewCost
           ? ', COALESCE(S.TOTAL_COST, 0) AS TOTAL_COST, COALESCE(S.GROSS_MARGIN_AMT, 0) AS GROSS_MARGIN_AMT'
           : ''
       }
FROM SHIP_AGG S
FULL OUTER JOIN OPEN_AGG O
  ON ${joinPredicates || '1 = 1'}
ORDER BY SHIP_DOLLARS DESC
LIMIT ?`.trim();

    // 插入两个 AUTH.FINE_USERNAME 参数到对应 CTE 的最前面（在各自 WHERE 之前）
    const shipParamsCount = shipWhere.length ? params.length - (openWhere.length ? countPlaceholders(openWhere) : 0) : 0;
    const orderedParams: unknown[] = [
      user.username,
      ...params.slice(0, shipParamsCount),
      user.username,
      ...params.slice(shipParamsCount),
      limit,
    ];

    return {
      sql,
      params: orderedParams,
      projectedColumns: [
        ...commonDims.map((d) => d.lineCol),
        'SHIP_DOLLARS',
        'SHIP_QTY',
        'SHIP_SEATS',
        'OPEN_DOLLARS',
        'OPEN_QTY',
        'OPEN_SEATS',
        'AUP',
        ...(user.canViewCost ? ['TOTAL_COST', 'GROSS_MARGIN_AMT'] : []),
      ],
      strippedCostColumns,
    };
  }

  // 单事实表聚合（ADS.V_FR_SALES_LINE_DETAIL）
  const dimSelects = dims.map((d) => `V."${d.lineCol}"`);
  const metricSelects = allowedMetrics
    .filter((m) => m.def.source !== 'open')
    .map((m) => `${m.def.sqlExpr} AS "${m.def.alias}"`);

  const whereClauses = appendWhereClauses(input.filters, 'V', false, params);
  const groupByClause = dims.length ? `GROUP BY ${dims.map((_, i) => i + 1).join(', ')}` : '';
  const sql = `
SELECT ${[...dimSelects, ...metricSelects].join(', ')}
FROM "ADS"."V_FR_SALES_LINE_DETAIL" V
INNER JOIN "ADS"."V_FR_AUTH_USER_SCOPE" AUTH
  ON AUTH."CUSTOMER_KEY" = V."CUSTOMER_KEY" AND AUTH."FINE_USERNAME" = ?
${whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : ''}
${groupByClause}
ORDER BY "${allowedMetrics[0].def.alias}" DESC
LIMIT ?`.trim();

  return {
    sql,
    params: [user.username, ...params, limit],
    projectedColumns: [
      ...dims.map((d) => d.lineCol),
      ...allowedMetrics.filter((m) => m.def.source !== 'open').map((m) => m.def.alias),
    ],
    strippedCostColumns,
  };
}

function countPlaceholders(clauses: string[]): number {
  return clauses.reduce((acc, clause) => acc + (clause.match(/\?/g)?.length ?? 0), 0);
}
