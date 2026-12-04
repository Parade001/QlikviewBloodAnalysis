import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import type {
  BiSkin,
  CanvasContextBridge,
  InvoiceHeaderRow,
  SalesLineSliceRow,
  SelectionState,
} from '../bi-core/types';
import type { CanvasLayoutMap, CanvasPanelTemplate } from '../bi-core/canvasLayoutEngine';
import { formatCurrency, formatNumber } from '../bi-core/associativeEngine';
import { downloadCsv } from '../bi-core/exportHelpers';
import { biApi } from '../bi-core/apiClient';
import { useBiI18n } from '../bi-core/I18nContext';
import { FreeformCanvas, type FreeformPanelDef } from '../components/FreeformCanvas';
import { getSkinPalette } from '../components/skinStyles';

interface InvoiceSearchViewProps {
  skin: BiSkin;
  state: SelectionState;
  canViewCost: boolean;
  canExportRaw: boolean;
  persistedLayout?: unknown;
  onPersistLayout?: (sheetId: string, layout: CanvasLayoutMap) => void;
  onSelectCompany: (company: 'ALL' | 'SMI' | 'FFI') => void;
  contextBridge?: CanvasContextBridge;
}

const INVOICE_CANVAS_TEMPLATES: CanvasPanelTemplate[] = [
  { id: 'invoice-master', x: 0, y: 0, w: 1380, h: 356, minW: 480, minH: 200, zIndex: 1 },
  { id: 'invoice-detail', x: 0, y: 368, w: 1380, h: 256, minW: 480, minH: 170, zIndex: 2 },
];

function InvoiceSearchViewImpl({
  skin,
  state,
  canViewCost,
  canExportRaw,
  persistedLayout,
  onPersistLayout,
  onSelectCompany,
  contextBridge,
}: InvoiceSearchViewProps) {
  const palette = getSkinPalette(skin);
  const { tx } = useBiI18n();
  const contextBridgeRef = useRef(contextBridge);
  contextBridgeRef.current = contextBridge;
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [headers, setHeaders] = useState<InvoiceHeaderRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingHeaders, setLoadingHeaders] = useState(false);

  const [selectedHeader, setSelectedHeader] = useState<InvoiceHeaderRow | null>(null);
  const [lines, setLines] = useState<SalesLineSliceRow[]>([]);
  const [loadingLines, setLoadingLines] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchText);
      setPage(1);
    }, 220);
    return () => clearTimeout(timer);
  }, [searchText]);

  const activeYear = state.include.year?.[0];
  const activeFiscalYear = state.include.fiscalYear?.[0];
  const activeSalesRep = state.include.salesRep?.[0];
  const activeCustomer = state.include.customer?.[0];

  useEffect(() => {
    const controller = new AbortController();
    setLoadingHeaders(true);
    biApi
      .searchInvoices(
        {
          company: state.company,
          searchText: debouncedSearch || undefined,
          year: activeYear,
          fiscalYear: activeFiscalYear,
          salesRep: activeSalesRep,
          customer: activeCustomer,
          page,
          pageSize,
        },
        controller.signal,
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setHeaders(res.rows);
        setTotal(res.total);
        if (res.rows.length > 0) {
          setSelectedHeader((prev) => {
            if (
              prev &&
              res.rows.some(
                (r) => r.company === prev.company && r.invoiceNo === prev.invoiceNo,
              )
            ) {
              return prev;
            }
            return res.rows[0];
          });
        } else {
          setSelectedHeader(null);
          setLines([]);
        }
      })
      .catch(() => {
        // Ignore aborted
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingHeaders(false);
      });

    return () => controller.abort();
  }, [
    state.company,
    debouncedSearch,
    activeYear,
    activeFiscalYear,
    activeSalesRep,
    activeCustomer,
    page,
  ]);

  const selectedCompany = selectedHeader?.company ?? null;
  const selectedYear = selectedHeader?.invoiceYear ?? null;
  const selectedInvoiceNo = selectedHeader?.invoiceNo ?? null;

  useEffect(() => {
    if (!selectedCompany || selectedYear === null || !selectedInvoiceNo) {
      setLines([]);
      return;
    }
    const controller = new AbortController();
    setLoadingLines(true);
    biApi
      .getInvoiceLines(selectedCompany, selectedYear, selectedInvoiceNo, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setLines(res.rows);
      })
      .catch(() => {
        // Ignore aborted
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingLines(false);
      });

    return () => controller.abort();
  }, [selectedCompany, selectedYear, selectedInvoiceNo]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const handleExportHeaders = useCallback(async () => {
    if (!canExportRaw || headers.length === 0) return;
    setExporting(true);
    try {
      await biApi.downloadExcelStream({
        fileName: 'Invoice_Search_Headers',
        sheetName: 'Invoices',
        columns: [
          { header: 'Company', key: 'company', width: 10 },
          { header: 'Invoice #', key: 'invoiceNo', width: 14 },
          { header: 'Order #', key: 'orderNo', width: 14 },
          { header: 'Invoice Date', key: 'invoiceDate', width: 13 },
          { header: 'Order Date', key: 'orderDate', width: 13 },
          { header: 'Customer', key: 'customer', width: 32 },
          { header: 'Sales Rep', key: 'salesRep', width: 20 },
          { header: 'PO #', key: 'customerPo', width: 14 },
          { header: 'Ship City', key: 'shipCity', width: 16 },
          { header: 'Ship State', key: 'shipState', width: 10 },
          { header: 'Load #', key: 'loadNo', width: 12 },
          { header: 'Hdr Net Sales', key: 'invHdrNetSales', width: 15 },
          { header: 'Freight', key: 'freightAmt', width: 12 },
          { header: 'Fuel Surcharge', key: 'fuelSurcharge', width: 14 },
          ...(canViewCost
            ? [
                { header: 'Detail Cost', key: 'detailTotalCost', width: 14 },
                { header: 'Detail Margin', key: 'detailGrossMarginAmt', width: 14 },
              ]
            : []),
        ],
        rows: headers as unknown as Record<string, unknown>[],
      });
    } finally {
      setExporting(false);
    }
  }, [canExportRaw, canViewCost, headers]);

  const canvasPanels = useMemo<FreeformPanelDef[]>(() => [
    {
      id: 'invoice-master',
      title: 'Master: Invoice Header (V_FR_INVOICE_SEARCH)',
      headerRight: (
        <span className="text-[10px] opacity-90 tabular-nums whitespace-nowrap">
          {loadingHeaders
            ? tx('查询中...', 'Querying...')
            : tx(
                `共 ${formatNumber(total)} 张发票 · 第 ${page}/${totalPages} 页`,
                `${formatNumber(total)} invoices · Page ${page}/${totalPages}`,
              )}
        </span>
      ),
      contextCapabilities: {
        panelTitle: 'Invoice Header',
        exportExcel: canExportRaw ? handleExportHeaders : undefined,
        exportLabel: 'CSV',
        exportCsvOrImage: () => {
          downloadCsv(
            'Invoice_Headers',
            [
              { header: 'Company', key: 'company' },
              { header: 'Invoice #', key: 'invoiceNo' },
              { header: 'Order #', key: 'orderNo' },
              { header: 'Invoice Date', key: 'invoiceDate' },
              { header: 'Customer', key: 'customer' },
              { header: 'Sales Rep', key: 'salesRep' },
              { header: 'Hdr Net Sales', key: 'invHdrNetSales' },
              { header: 'Freight', key: 'freightAmt' },
            ],
            headers as unknown as Record<string, unknown>[],
          );
          contextBridgeRef.current?.onNotify(
            tx('已导出当前页发票抬头 CSV', 'Exported current page invoice headers CSV'),
          );
        },
      },
      bodyClassName: 'flex flex-col',
      content: (
        <>
          <div className="flex-1 min-h-0 overflow-auto">
            <table className="w-full text-[11px] border-collapse tabular-nums">
              <thead className="sticky top-0 z-10">
                <tr className={palette.tableHeaderBg}>
                  <th className="px-2 py-1.5 text-left whitespace-nowrap">Co</th>
                  <th className="px-2 py-1.5 text-left whitespace-nowrap">Invoice #</th>
                  <th className="px-2 py-1.5 text-left whitespace-nowrap">Order #</th>
                  <th className="px-2 py-1.5 text-left whitespace-nowrap">Inv Date</th>
                  <th className="px-2 py-1.5 text-left whitespace-nowrap">Customer</th>
                  <th className="px-2 py-1.5 text-left whitespace-nowrap">Sales Rep</th>
                  <th className="px-2 py-1.5 text-left whitespace-nowrap">PO #</th>
                  <th className="px-2 py-1.5 text-left whitespace-nowrap">Ship To</th>
                  <th className="px-2 py-1.5 text-left whitespace-nowrap">Load #</th>
                  <th className="px-2 py-1.5 text-right whitespace-nowrap">Lines</th>
                  <th className="px-2 py-1.5 text-right whitespace-nowrap">Hdr Net Sales</th>
                  <th className="px-2 py-1.5 text-right whitespace-nowrap">Freight</th>
                  <th className="px-2 py-1.5 text-right whitespace-nowrap">Fuel</th>
                  {canViewCost && (
                    <th className="px-2 py-1.5 text-right whitespace-nowrap">Detail Margin</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {headers.map((h) => {
                  const isSelected =
                    selectedHeader?.company === h.company &&
                    selectedHeader?.invoiceNo === h.invoiceNo;
                  return (
                    <tr
                      key={`${h.company}-${h.invoiceNo}`}
                      onClick={() => setSelectedHeader(h)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-emerald-100/80 font-medium text-slate-950'
                          : 'hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <td className="px-2 py-1 font-mono font-semibold">{h.company}</td>
                      <td className="px-2 py-1 font-mono text-blue-700 whitespace-nowrap">
                        {h.invoiceNo}
                      </td>
                      <td className="px-2 py-1 font-mono whitespace-nowrap">{h.orderNo}</td>
                      <td className="px-2 py-1 font-mono whitespace-nowrap">{h.invoiceDate}</td>
                      <td className="px-2 py-1 max-w-[180px] truncate" title={h.customer}>
                        {h.customer}
                      </td>
                      <td className="px-2 py-1 whitespace-nowrap">{h.salesRep}</td>
                      <td className="px-2 py-1 font-mono whitespace-nowrap">{h.customerPo}</td>
                      <td className="px-2 py-1 whitespace-nowrap">
                        {h.shipCity}, {h.shipState}
                      </td>
                      <td className="px-2 py-1 font-mono whitespace-nowrap">{h.loadNo}</td>
                      <td className="px-2 py-1 text-right font-mono">{h.detailLineCount}</td>
                      <td className="px-2 py-1 text-right font-mono font-semibold">
                        {formatCurrency(h.invHdrNetSales)}
                      </td>
                      <td className="px-2 py-1 text-right font-mono">{formatCurrency(h.freightAmt)}</td>
                      <td className="px-2 py-1 text-right font-mono">
                        {formatCurrency(h.fuelSurcharge)}
                      </td>
                      {canViewCost && (
                        <td className="px-2 py-1 text-right font-mono text-emerald-800">
                          {formatCurrency(h.detailGrossMarginAmt ?? 0)}
                        </td>
                      )}
                    </tr>
                  );
                })}

                {!loadingHeaders && headers.length === 0 && (
                  <tr>
                    <td colSpan={canViewCost ? 14 : 13} className="px-4 py-8 text-center text-slate-400">
                      {tx('未找到匹配的发票记录', 'No matching invoices found')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="shrink-0 flex items-center justify-between border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
            <span>
              {tx(
                `点击任意抬头行加载下方行明细 · 当前权限：${canViewCost ? '含 Cost/Margin' : '已物理脱敏 Cost/Margin'}`,
                `Click any header row to load line details below · Access: ${canViewCost ? 'Cost/Margin visible' : 'Cost/Margin stripped'}`,
              )}
            </span>
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-white px-2 py-0.5 text-xs hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                {tx('上一页', 'Prev')}
              </button>
              <span className="font-mono tabular-nums px-1">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-white px-2 py-0.5 text-xs hover:bg-slate-100 disabled:opacity-40"
              >
                {tx('下一页', 'Next')}
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      ),
    },
    {
      id: 'invoice-detail',
      title: `Detail: Invoice Lines${
        selectedHeader
          ? ` — ${selectedHeader.company} #${selectedHeader.invoiceNo} (PO: ${selectedHeader.customerPo} · Ship: ${selectedHeader.shipName})`
          : ''
      }`,
      headerRight: (
        <span className="text-[10px] opacity-90 tabular-nums whitespace-nowrap">
          {loadingLines ? tx('加载行明细...', 'Loading lines...') : `${lines.length} lines`}
        </span>
      ),
      contextCapabilities: {
        panelTitle: 'Invoice Lines',
        exportLabel: 'CSV',
        exportCsvOrImage: () => {
          downloadCsv(
            `Invoice_Lines_${selectedHeader?.invoiceNo ?? 'detail'}`,
            [
              { header: 'Line', key: 'invoiceLineNo' },
              { header: 'Product Type', key: 'productType' },
              { header: 'Style', key: 'style' },
              { header: 'Cover Type', key: 'coverType' },
              { header: 'Covers', key: 'covers' },
              { header: 'Qty', key: 'qtyShipped' },
              { header: 'Unit Price', key: 'unitPrice' },
              { header: 'Net Sales', key: 'netSaleAmt' },
            ],
            lines as unknown as Record<string, unknown>[],
          );
          contextBridgeRef.current?.onNotify(
            tx('已导出发票行明细 CSV', 'Exported invoice line details CSV'),
          );
        },
      },
      content: (
        <table className="w-full text-[11px] border-collapse tabular-nums">
          <thead className="sticky top-0 z-10">
            <tr className={palette.tableHeaderBg}>
              <th className="px-2 py-1.5 text-left">Line</th>
              <th className="px-2 py-1.5 text-left">Prod Type</th>
              <th className="px-2 py-1.5 text-left">Style Group</th>
              <th className="px-2 py-1.5 text-left">Style</th>
              <th className="px-2 py-1.5 text-left">Cover Type</th>
              <th className="px-2 py-1.5 text-left">Covers</th>
              <th className="px-2 py-1.5 text-left">Config / Options</th>
              <th className="px-2 py-1.5 text-right">Qty</th>
              <th className="px-2 py-1.5 text-right">Seats</th>
              <th className="px-2 py-1.5 text-right">Unit Price</th>
              <th className="px-2 py-1.5 text-right">Net Sales</th>
              {canViewCost && (
                <>
                  <th className="px-2 py-1.5 text-right">Total Cost</th>
                  <th className="px-2 py-1.5 text-right">Gross Margin</th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((line) => (
              <tr key={`${line.invoiceNo}-${line.invoiceLineNo}`} className="hover:bg-slate-50">
                <td className="px-2 py-1 font-mono text-slate-500">{line.invoiceLineNo}</td>
                <td className="px-2 py-1 whitespace-nowrap">{line.productType}</td>
                <td className="px-2 py-1 whitespace-nowrap">{line.styleGroup}</td>
                <td className="px-2 py-1 font-mono font-medium whitespace-nowrap">{line.style}</td>
                <td className="px-2 py-1 whitespace-nowrap">{line.coverType}</td>
                <td className="px-2 py-1 whitespace-nowrap">{line.covers}</td>
                <td className="px-2 py-1 text-slate-600">{line.configList}</td>
                <td className="px-2 py-1 text-right font-mono">{line.qtyShipped}</td>
                <td className="px-2 py-1 text-right font-mono">{line.shippedSeats}</td>
                <td className="px-2 py-1 text-right font-mono">
                  {formatCurrency(line.unitPrice)}
                </td>
                <td className="px-2 py-1 text-right font-mono font-semibold">
                  {formatCurrency(line.netSaleAmt)}
                </td>
                {canViewCost && (
                  <>
                    <td className="px-2 py-1 text-right font-mono text-slate-600">
                      {formatCurrency(line.totalCost ?? 0)}
                    </td>
                    <td className="px-2 py-1 text-right font-mono text-emerald-800 font-medium">
                      {formatCurrency(line.grossMarginAmt ?? 0)}
                    </td>
                  </>
                )}
              </tr>
            ))}
            {!loadingLines && lines.length === 0 && (
              <tr>
                <td colSpan={canViewCost ? 13 : 11} className="px-4 py-6 text-center text-slate-400">
                  {selectedHeader
                    ? tx('该发票无明细行', 'No line items for this invoice')
                    : tx('请在上方主表中选择一张发票', 'Select an invoice header above')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      ),
    },
  ], [
    loadingHeaders,
    total,
    page,
    totalPages,
    canExportRaw,
    handleExportHeaders,
    headers,
    palette.tableHeaderBg,
    canViewCost,
    selectedHeader,
    loadingLines,
    lines,
    tx,
  ]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className={`text-xl font-bold tracking-tight ${palette.headingText}`}>
            {tx('Invoice Search (Mode B 实时穿透)', 'Invoice Search (Mode B Live Drill-Through)')}
          </h1>
          <div className="text-[11px] text-slate-500">
            {tx(
              '主子表完全独立窗口，可自由拖拽并排、调整高度或叠放对比，彻底杜绝运费/燃油费扇出膨胀',
              'Header and detail panels are decoupled draggable windows, eliminating freight and fuel surcharge fan-out.',
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-72">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={tx(
                '跨字段模糊搜 Invoice# / Order# / PO# / Customer / Load#...',
                'Search Invoice# / Order# / PO# / Customer / Load#...',
              )}
              aria-label={tx('搜索发票号、订单号、PO或客户', 'Search invoice, order, PO, or customer')}
              className="w-full rounded border border-slate-300 bg-white py-1.5 pl-8 pr-2 text-xs focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="inline-flex rounded border border-slate-300 bg-white text-xs overflow-hidden">
            {(['ALL', 'SMI', 'FFI'] as const).map((co) => (
              <button
                key={co}
                type="button"
                onClick={() => {
                  onSelectCompany(co);
                  setPage(1);
                }}
                className={`px-2 py-1 font-medium border-r last:border-r-0 border-slate-200 whitespace-nowrap ${
                  state.company === co ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {co === 'ALL' ? 'All' : co}
              </button>
            ))}
          </div>

          {canExportRaw && (
            <button
              type="button"
              disabled={exporting || headers.length === 0}
              onClick={() => void handleExportHeaders()}
              className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-slate-600" />
              {exporting ? tx('导出中...', 'Exporting...') : tx('导出当前页', 'Export Page')}
            </button>
          )}
        </div>
      </div>

      <FreeformCanvas
        sheetId="invoice-search"
        skin={skin}
        templates={INVOICE_CANVAS_TEMPLATES}
        panels={canvasPanels}
        persistedLayout={persistedLayout}
        onPersistLayout={onPersistLayout}
        baseWidth={1380}
        minHeight={636}
        contextBridge={contextBridge}
      />
    </div>
  );
}

export const InvoiceSearchView = memo(InvoiceSearchViewImpl, (prev, next) => {
  return (
    prev.skin === next.skin &&
    prev.state.company === next.state.company &&
    prev.state.include.year === next.state.include.year &&
    prev.state.include.fiscalYear === next.state.include.fiscalYear &&
    prev.state.include.salesRep === next.state.include.salesRep &&
    prev.state.include.customer === next.state.include.customer &&
    prev.canViewCost === next.canViewCost &&
    prev.canExportRaw === next.canExportRaw &&
    prev.persistedLayout === next.persistedLayout &&
    prev.onPersistLayout === next.onPersistLayout &&
    prev.onSelectCompany === next.onSelectCompany &&
    prev.contextBridge === next.contextBridge
  );
});
