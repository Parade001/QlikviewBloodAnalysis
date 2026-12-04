export interface CsvColumnDef {
  header: string;
  key: string;
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  // Neutralize spreadsheet formula injection when opened in Excel
  const safeStr = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safeStr)) {
    return `"${safeStr.replace(/"/g, '""')}"`;
  }
  return safeStr;
}

export function buildCsvString(
  columns: CsvColumnDef[],
  rows: Record<string, unknown>[],
): string {
  const headerLine = columns.map((c) => escapeCsvCell(c.header)).join(',');
  const bodyLines = rows.map((row) =>
    columns.map((c) => escapeCsvCell(row[c.key])).join(','),
  );
  return `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}`;
}

export function downloadCsv(
  fileName: string,
  columns: CsvColumnDef[],
  rows: Record<string, unknown>[],
): void {
  const csv = buildCsvString(columns, rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith('.csv') ? fileName : `${fileName}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Exports any ECharts `<canvas>` inside the specified FreeformCanvas panel as a crisp 2x PNG.
 * Returns `true` if a canvas was found and downloaded, `false` otherwise.
 */
export function exportPanelChartPng(panelId: string, fileName: string): boolean {
  const panelEl = document.querySelector<HTMLElement>(`[data-panel-id="${CSS.escape(panelId)}"]`);
  if (!panelEl) return false;
  const canvases = Array.from(panelEl.querySelectorAll('canvas'));
  if (canvases.length === 0) return false;

  // Composite onto a white background so transparent chart areas look clean
  const primary = canvases[0];
  const width = primary.width || primary.clientWidth * 2 || 800;
  const height = primary.height || primary.clientHeight * 2 || 500;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) return false;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  for (const c of canvases) {
    try {
      ctx.drawImage(c, 0, 0, width, height);
    } catch {
      // Ignore tainted canvas if any
    }
  }
  const dataUrl = outCanvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return true;
}

/**
 * Isolates a single FreeformCanvas panel for printing via `@media print` CSS rules
 * (`body.bi-printing-panel [data-print-target="true"]`), triggers `window.print()`,
 * and cleans up DOM attributes automatically on `afterprint`.
 */
export function printPanelById(panelId: string): boolean {
  const panelEl = document.querySelector<HTMLElement>(`[data-panel-id="${CSS.escape(panelId)}"]`);
  if (!panelEl) return false;

  // Clean up any stale print tags first
  document.querySelectorAll('[data-print-target="true"]').forEach((el) => {
    el.removeAttribute('data-print-target');
  });

  panelEl.setAttribute('data-print-target', 'true');
  document.body.classList.add('bi-printing-panel');

  const cleanup = () => {
    panelEl.removeAttribute('data-print-target');
    document.body.classList.remove('bi-printing-panel');
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);
  // Fallback cleanup in headless/iframe environments where afterprint may not fire immediately
  window.setTimeout(cleanup, 1500);
  window.print();
  return true;
}
