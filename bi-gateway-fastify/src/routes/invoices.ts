import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { env } from '../config/env';
import { authGuardHook } from '../plugins/authGuard';
import { hanaPool } from '../plugins/hanaPool';
import { biDataEngine, computeFiscalFromDate } from '../services/biDataEngine';
import { stripCostFieldsFromRows } from '../services/queryBuilder';

const invoiceSearchSchema = z.object({
  company: z.enum(['ALL', 'SMI', 'FFI']).optional().default('ALL'),
  searchText: z.string().max(120).optional().default(''),
  year: z.string().max(10).optional(),
  fiscalYear: z.string().max(10).optional(),
  salesRep: z.string().max(80).optional(),
  customer: z.string().max(120).optional(),
  page: z.number().int().min(1).optional().default(1),
  pageSize: z.number().int().min(10).max(200).optional().default(50),
});

export async function invoicesRoutes(app: FastifyInstance): Promise<void> {
  // Mode B 实时查单：发票抬头分页检索（严格零扇出 ADS.V_FR_INVOICE_SEARCH，崩库自动降级到本地落盘快照）
  app.post(
    '/api/v1/bi/invoices/search',
    { preHandler: authGuardHook },
    async (request, reply) => {
      const parsed = invoiceSearchSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid invoice search payload' });
      }

      const { company, searchText, year, fiscalYear, salesRep, customer, page, pageSize } =
        parsed.data;
      const user = request.biUser;
      let fallbackReason: string | undefined;

      if (hanaPool.isLiveHanaReady()) {
        const hanaState = hanaPool.getStatus();
        if (hanaState.circuitState === 'OPEN' && env.HANA_FALLBACK_TO_SNAPSHOT_BOOL) {
          fallbackReason = hanaState.message;
          biDataEngine.recordFallbackServe();
        } else {
          const params: unknown[] = [user.username];
          const where: string[] = [];
          if (company !== 'ALL') {
            where.push('H."COMPANY_CODE" = ?');
            params.push(company);
          }
          if (year) {
            where.push('H."INVOICE_YEAR" = ?');
            params.push(Number(year));
          }
          if (fiscalYear) {
            where.push('H."FISCAL_YEAR" = ?');
            params.push(fiscalYear);
          }
          if (salesRep) {
            where.push('H."SALES_REP_NAME" = ?');
            params.push(salesRep);
          }
          if (customer) {
            where.push('H."CUSTOMER_NAME" LIKE ?');
            params.push(`%${customer}%`);
          }
          if (searchText.trim()) {
            const pattern = `%${searchText.trim().toUpperCase()}%`;
            where.push(
              '(UPPER(H."INVOICE_NO") LIKE ? OR UPPER(H."ORDER_NO") LIKE ? OR UPPER(H."CUSTOMER_PO") LIKE ? OR UPPER(H."CUSTOMER_NAME") LIKE ? OR UPPER(H."SHIP_CITY") LIKE ?)',
            );
            params.push(pattern, pattern, pattern, pattern, pattern);
          }

          const offset = (page - 1) * pageSize;
          const sql = `
SELECT H."COMPANY_CODE", H."INVOICE_NO", H."ORDER_NO", H."INVOICE_YEAR",
       H."INVOICE_DATE", H."ORDER_DATE", H."REQUEST_DATE", H."FISCAL_YEAR",
       H."CUSTOMER_KEY", H."CUSTOMER_CODE", H."CUSTOMER_NAME", H."SALES_REP_NAME",
       H."SALES_MANAGER_NAME", H."CUSTOMER_PO", H."SHIP_NAME", H."SHIP_CITY",
       H."SHIP_STATE", H."SHIP_METHOD", H."LOAD_NO",
       H."INV_HDR_NET_SALES", H."FREIGHT_AMT", H."FUEL_SURCHARGE",
       H."DETAIL_LINE_COUNT", H."TOTAL_QTY_SHIPPED", H."DETAIL_NET_SALE_AMT"${
         user.canViewCost
           ? ', H."DETAIL_TOTAL_COST", H."DETAIL_GROSS_MARGIN_AMT"'
           : ''
       }
FROM "ADS"."V_FR_INVOICE_SEARCH" H
INNER JOIN "ADS"."V_FR_AUTH_USER_SCOPE" AUTH
  ON AUTH."CUSTOMER_KEY" = H."CUSTOMER_KEY" AND AUTH."FINE_USERNAME" = ?
${where.length ? `WHERE ${where.join(' AND ')}` : ''}
ORDER BY H."INVOICE_DATE" DESC, H."INVOICE_NO" DESC
LIMIT ? OFFSET ?`;

          try {
            const rows = await hanaPool.queryRead<Record<string, unknown>>(sql, [
              ...params,
              pageSize,
              offset,
            ]);
            const safeRows = stripCostFieldsFromRows(rows, user.canViewCost).map((r) => {
              const invDate = String(r.INVOICE_DATE ?? '').slice(0, 10);
              const invYr = Number(r.INVOICE_YEAR ?? (Number(invDate.slice(0, 4)) || 2026));
              const invMo = Number(invDate.slice(5, 7)) || 1;
              const derivedFiscal = computeFiscalFromDate(invYr, invMo);
              const customerName = String(r.CUSTOMER_NAME ?? '');
              const customerCode = String(r.CUSTOMER_CODE ?? '');
              return {
                company: String(r.COMPANY_CODE ?? ''),
                invoiceNo: String(r.INVOICE_NO ?? ''),
                orderNo: String(r.ORDER_NO ?? ''),
                invoiceYear: invYr,
                invoiceDate: invDate,
                orderDate: String(r.ORDER_DATE ?? '').slice(0, 10),
                ordShipDate: String(r.REQUEST_DATE ?? r.INVOICE_DATE ?? '').slice(0, 10),
                fiscalYear: String(r.FISCAL_YEAR ?? derivedFiscal.fiscalYear),
                fiscalQuarter: derivedFiscal.fiscalQuarter,
                fiscalPeriod: derivedFiscal.fiscalPeriod,
                customerKey: String(r.CUSTOMER_KEY ?? ''),
                customerName,
                customer: customerCode ? `${customerName} (${customerCode})` : customerName,
                salesRep: String(r.SALES_REP_NAME ?? ''),
                rsm: String(r.SALES_MANAGER_NAME ?? ''),
                customerPo: String(r.CUSTOMER_PO ?? ''),
                shipName: String(r.SHIP_NAME ?? ''),
                shipCity: String(r.SHIP_CITY ?? ''),
                shipState: String(r.SHIP_STATE ?? ''),
                shipMethod: String(r.SHIP_METHOD ?? ''),
                loadNo: String(r.LOAD_NO ?? ''),
                invHdrNetSales: Number(r.INV_HDR_NET_SALES ?? 0),
                freightAmt: Number(r.FREIGHT_AMT ?? 0),
                fuelSurcharge: Number(r.FUEL_SURCHARGE ?? 0),
                detailLineCount: Number(r.DETAIL_LINE_COUNT ?? 0),
                totalQtyShipped: Number(r.TOTAL_QTY_SHIPPED ?? 0),
                detailNetSaleAmt: Number(r.DETAIL_NET_SALE_AMT ?? 0),
                ...(user.canViewCost
                  ? {
                      detailTotalCost: Number(r.DETAIL_TOTAL_COST ?? 0),
                      detailGrossMarginAmt: Number(r.DETAIL_GROSS_MARGIN_AMT ?? 0),
                    }
                  : {}),
              };
            });
            return {
              engine: 'hana',
              mode: 'Mode B (Live HANA)',
              page,
              pageSize,
              total: safeRows.length,
              rows: safeRows,
            };
          } catch (err) {
            if (!env.HANA_FALLBACK_TO_SNAPSHOT_BOOL) {
              return reply.code(503).send({
                error: err instanceof Error ? err.message : 'SAP HANA invoice search failed',
              });
            }
            fallbackReason = err instanceof Error ? err.message : String(err);
            biDataEngine.recordFallbackServe();
          }
        }
      }

      // 本地落盘快照 / 镜像引擎分页查单（HANA 崩库或熔断时自动兜底）
      let rows = biDataEngine.getScopedInvoiceHeaders(user);
      if (company !== 'ALL') {
        rows = rows.filter((r) => r.company === company);
      }
      if (year) {
        rows = rows.filter((r) => String(r.invoiceYear) === year);
      }
      if (fiscalYear) {
        rows = rows.filter((r) => r.fiscalYear === fiscalYear);
      }
      if (salesRep) {
        rows = rows.filter((r) => r.salesRep === salesRep);
      }
      if (customer) {
        const cLow = customer.toLowerCase();
        rows = rows.filter(
          (r) =>
            r.customer.toLowerCase().includes(cLow) ||
            r.customerName.toLowerCase().includes(cLow),
        );
      }
      if (searchText.trim()) {
        const q = searchText.trim().toLowerCase();
        rows = rows.filter((r) =>
          `${r.invoiceNo} ${r.orderNo} ${r.customerPo} ${r.customerName} ${r.salesRep} ${r.shipName} ${r.shipCity} ${r.shipState}`
            .toLowerCase()
            .includes(q),
        );
      }

      rows = [...rows].sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
      const total = rows.length;
      const start = (page - 1) * pageSize;
      const pageRows = rows.slice(start, start + pageSize).map((r) => {
        if (user.canViewCost) return r;
        const { detailTotalCost: _tc, detailGrossMarginAmt: _gm, ...safe } = r;
        return safe;
      });

      const isSnapshot = biDataEngine.dataOrigin === 'hana-snapshot';
      return {
        engine: fallbackReason
          ? isSnapshot
            ? 'hana-snapshot-fallback'
            : 'preview-mirror-fallback'
          : isSnapshot
            ? 'hana-snapshot-fallback'
            : 'preview-mirror',
        mode: fallbackReason
          ? 'Mode B (崩库兜底 · 本地落盘快照)'
          : 'Mode B (Real-Time Search)',
        ...(fallbackReason ? { degraded: true, fallbackReason } : {}),
        page,
        pageSize,
        total,
        rows: pageRows,
      };
    },
  );

  // 点击抬头行联动拉取商品明细行（V_FR_SALES_LINE_DETAIL，崩库自动降级到本地落盘快照）
  app.get<{ Params: { company: string; year: string; invoiceNo: string } }>(
    '/api/v1/bi/invoices/:company/:year/:invoiceNo/lines',
    { preHandler: authGuardHook },
    async (request, reply) => {
      const { company, year, invoiceNo } = request.params;
      if (!['SMI', 'FFI'].includes(company) || !/^\d{4}$/.test(year) || !/^[A-Za-z0-9_-]{1,32}$/.test(invoiceNo)) {
        return reply.code(400).send({ error: 'Invalid invoice key parameters' });
      }

      const user = request.biUser;
      let fallbackReason: string | undefined;

      if (hanaPool.isLiveHanaReady()) {
        const hanaState = hanaPool.getStatus();
        if (hanaState.circuitState === 'OPEN' && env.HANA_FALLBACK_TO_SNAPSHOT_BOOL) {
          fallbackReason = hanaState.message;
          biDataEngine.recordFallbackServe();
        } else {
          const sql = `
SELECT D."COMPANY_CODE", D."INVOICE_NO", D."INVOICE_LINE_NO", D."INVOICE_DATE",
       D."ORDER_NO", D."ORDER_DATE", D."CUSTOMER_NAME", D."CUSTOMER_PO",
       D."SALES_REP_NAME", D."STYLE", D."CONFIG_LIST", D."COVERS",
       D."UNIT_PRICE", D."QTY_SHIPPED", D."GROSS_SALES", D."ORDER_DISCOUNT_AMT",
       D."NET_SALE_AMT", D."SHIPPED_ITEM_VOLUME"${
         user.canViewCost
           ? ', D."MATERIAL_COST", D."LABOR_COST", D."TOTAL_COST", D."GROSS_MARGIN_AMT"'
           : ''
       }
FROM "ADS"."V_FR_SALES_LINE_DETAIL" D
INNER JOIN "ADS"."V_FR_AUTH_USER_SCOPE" AUTH
  ON AUTH."CUSTOMER_KEY" = D."CUSTOMER_KEY" AND AUTH."FINE_USERNAME" = ?
WHERE D."COMPANY_CODE" = ? AND D."INVOICE_YEAR" = ? AND D."INVOICE_NO" = ?
ORDER BY D."INVOICE_LINE_NO" ASC`;
          try {
            const rows = await hanaPool.queryRead<Record<string, unknown>>(sql, [
              user.username,
              company,
              Number(year),
              invoiceNo,
            ]);
            const safeRows = stripCostFieldsFromRows(rows, user.canViewCost).map((r) => ({
              company: String(r.COMPANY_CODE ?? company),
              invoiceNo: String(r.INVOICE_NO ?? invoiceNo),
              invoiceLineNo: Number(r.INVOICE_LINE_NO ?? 0),
              invoiceDate: String(r.INVOICE_DATE ?? '').slice(0, 10),
              orderNo: String(r.ORDER_NO ?? ''),
              orderDate: String(r.ORDER_DATE ?? '').slice(0, 10),
              customerName: String(r.CUSTOMER_NAME ?? ''),
              customerPo: String(r.CUSTOMER_PO ?? ''),
              salesRep: String(r.SALES_REP_NAME ?? ''),
              style: String(r.STYLE ?? ''),
              configList: String(r.CONFIG_LIST ?? ''),
              covers: String(r.COVERS ?? ''),
              unitPrice: Number(r.UNIT_PRICE ?? 0),
              qtyShipped: Number(r.QTY_SHIPPED ?? 0),
              grossSales: Number(r.GROSS_SALES ?? 0),
              orderDiscountAmt: Number(r.ORDER_DISCOUNT_AMT ?? 0),
              netSaleAmt: Number(r.NET_SALE_AMT ?? 0),
              shippedSeats: Number(r.SHIPPED_ITEM_VOLUME ?? 0),
              ...(user.canViewCost
                ? {
                    totalCost: Number(r.TOTAL_COST ?? 0),
                    grossMarginAmt: Number(r.GROSS_MARGIN_AMT ?? 0),
                  }
                : {}),
            }));
            return {
              engine: 'hana',
              invoiceNo,
              rows: safeRows,
            };
          } catch (err) {
            if (!env.HANA_FALLBACK_TO_SNAPSHOT_BOOL) {
              return reply.code(503).send({
                error: err instanceof Error ? err.message : 'SAP HANA invoice detail query failed',
              });
            }
            fallbackReason = err instanceof Error ? err.message : String(err);
            biDataEngine.recordFallbackServe();
          }
        }
      }

      const lines = biDataEngine
        .getScopedSalesLines(user)
        .filter(
          (l) =>
            l.company === company &&
            l.year === year &&
            l.invoiceNo === invoiceNo,
        )
        .sort((a, b) => a.invoiceLineNo - b.invoiceLineNo)
        .map((l) => {
          if (user.canViewCost) return l;
          const {
            materialCost: _mc,
            laborCost: _lc,
            otherCost: _oc,
            sgaCost: _sc,
            totalCost: _tc,
            grossMarginAmt: _gm,
            ...safe
          } = l;
          return safe;
        });

      const isSnapshot = biDataEngine.dataOrigin === 'hana-snapshot';
      return {
        engine: fallbackReason
          ? isSnapshot
            ? 'hana-snapshot-fallback'
            : 'preview-mirror-fallback'
          : isSnapshot
            ? 'hana-snapshot-fallback'
            : 'preview-mirror',
        ...(fallbackReason ? { degraded: true, fallbackReason } : {}),
        invoiceNo,
        rows: lines,
      };
    },
  );
}
