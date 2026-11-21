import type { DeliverableMeta, InvoiceBenchmarkRow, OpenOrderBenchmarkRow, RoleId } from './migrationData';

export interface TocHeading {
  id: string;
  level: 2 | 3;
  text: string;
}

export interface ReconciliationBridge2026 {
  headerNetSales: number;
  detailNetSaleAmt: number;
  detailGrossSales: number;
  orderDiscountAmt: number;
  headerVsDetailGrossDiff: number;
  totalGap: number;
  residual: number;
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`*_~[\]()]/g, '')
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-');
}

export function extractMarkdownHeadings(markdown: string): TocHeading[] {
  const headings: TocHeading[] = [];
  let inFence = false;
  const lines = markdown.split(/\r?\n/);

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const match = /^(#{2,3})\s+(.+)$/.exec(line.trim());
    if (match) {
      const level = match[1].length as 2 | 3;
      const cleanText = match[2]
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .trim();
      headings.push({
        id: slugifyHeading(cleanText),
        level,
        text: cleanText,
      });
    }
  }
  return headings;
}

export function filterDeliverables(
  items: DeliverableMeta[],
  contentMap: Record<string, string>,
  query: string,
  roleFilter: RoleId | 'all',
): DeliverableMeta[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (roleFilter !== 'all' && item.roleId !== roleFilter) {
      return false;
    }
    if (!q) return true;
    const rawContent = (contentMap[item.id] ?? '').toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.summary.toLowerCase().includes(q) ||
      item.roleLabel.toLowerCase().includes(q) ||
      item.filePath.toLowerCase().includes(q) ||
      rawContent.includes(q)
    );
  });
}

export function compute2026ReconciliationBridge(row: InvoiceBenchmarkRow): ReconciliationBridge2026 {
  const detailNet = row.detailNetSaleAmt ?? 0;
  const detailGross = row.grossSales ?? 0;
  const orderDisc = row.orderDiscountAmt ?? 0;
  const headerNet = row.trueHeaderNetSales;
  const totalGap = round2(headerNet - detailNet);
  const headerVsDetailGrossDiff = round2(headerNet - detailGross);
  const residual = round2(totalGap - (orderDisc + headerVsDetailGrossDiff));
  return {
    headerNetSales: headerNet,
    detailNetSaleAmt: detailNet,
    detailGrossSales: detailGross,
    orderDiscountAmt: orderDisc,
    headerVsDetailGrossDiff,
    totalGap,
    residual,
  };
}

export function computeOpenOrdersTotals(rows: OpenOrderBenchmarkRow[]) {
  return rows.reduce(
    (acc, r) => ({
      rowCount: acc.rowCount + r.rowCount,
      distinctOrders: acc.distinctOrders + r.distinctOrders,
      distinctCustomers: acc.distinctCustomers + r.distinctCustomers,
      openDollars: round2(acc.openDollars + r.openDollars),
      qtyOpen: acc.qtyOpen + r.qtyOpen,
      qtyComplete: acc.qtyComplete + r.qtyComplete,
      qtyScheduled: acc.qtyScheduled + r.qtyScheduled,
    }),
    {
      rowCount: 0,
      distinctOrders: 0,
      distinctCustomers: 0,
      openDollars: 0,
      qtyOpen: 0,
      qtyComplete: 0,
      qtyScheduled: 0,
    },
  );
}

export function computeFanOutOverstatement(row: InvoiceBenchmarkRow): number | null {
  if (row.naiveJoinInflatedHeaderNet === null) return null;
  return round2(row.naiveJoinInflatedHeaderNet - row.trueHeaderNetSales);
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatCurrency(value: number | null): string {
  if (value === null) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatInteger(value: number | null): string {
  if (value === null) return '—';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
}

export function formatPercent(value: number | null): string {
  if (value === null) return '—';
  return `${(value * 100).toFixed(2)}%`;
}
