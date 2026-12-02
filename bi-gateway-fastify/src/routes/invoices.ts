import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authGuardHook } from '../plugins/authGuard';
import { hanaPool } from '../plugins/hanaPool';
import { biDataEngine } from '../services/biDataEngine';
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
  // Mode B 实时查单：发票抬头分页检索（严格零扇出 ADS.V_FR_INVOICE_SEARCH）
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

      if (hanaPool.isLiveHanaReady()) {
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
       H."FISCAL_QUARTER", H."FISCAL_PERIOD", H."CUSTOMER_NAME", H."SALES_REP_NAME",
       H."CUSTOMER_PO", H."SHIP_NAME", H."SHIP_CITY", H."SHIP_STATE", H."SHIP_METHOD",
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

        const rows = await hanaPool.queryRead<Record<string, unknown>>(sql, [
          ...params,
          pageSize,
          offset,
        ]);
        return {
          engine: 'hana',
          mode: 'Mode B (Live HANA)',
          page,
          pageSize,
          total: rows.length,
          rows: stripCostFieldsFromRows(rows, user.canViewCost),
        };
      }

      // 镜像引擎分页查单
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

      return {
        engine: 'preview-mirror',
        mode: 'Mode B (Real-Time Search)',
        page,
        pageSize,
        total,
        rows: pageRows,
      };
    },
  );

  // 点击抬头行联动拉取商品明细行（V_FR_SALES_LINE_DETAIL）
  app.get<{ Params: { company: string; year: string; invoiceNo: string } }>(
    '/api/v1/bi/invoices/:company/:year/:invoiceNo/lines',
    { preHandler: authGuardHook },
    async (request, reply) => {
      const { company, year, invoiceNo } = request.params;
      if (!['SMI', 'FFI'].includes(company) || !/^\d{4}$/.test(year) || !/^[A-Za-z0-9_-]{1,32}$/.test(invoiceNo)) {
        return reply.code(400).send({ error: 'Invalid invoice key parameters' });
      }

      const user = request.biUser;

      if (hanaPool.isLiveHanaReady()) {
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
        const rows = await hanaPool.queryRead<Record<string, unknown>>(sql, [
          user.username,
          company,
          Number(year),
          invoiceNo,
        ]);
        return {
          engine: 'hana',
          invoiceNo,
          rows: stripCostFieldsFromRows(rows, user.canViewCost),
        };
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

      return {
        engine: 'preview-mirror',
        invoiceNo,
        rows: lines,
      };
    },
  );
}
