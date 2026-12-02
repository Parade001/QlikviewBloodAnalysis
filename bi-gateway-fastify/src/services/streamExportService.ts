import { PassThrough } from 'node:stream';
import ExcelJS from 'exceljs';
import type { BiUserContext } from '../plugins/authGuard';
import { COST_SENSITIVE_COLUMNS, stripCostFieldsFromRows } from './queryBuilder';

export interface StreamExportOptions {
  sheetName: string;
  columns: Array<{ header: string; key: string; width?: number }>;
  rows: Record<string, unknown>[];
  user: BiUserContext;
}

// 使用 ExcelJS WorkbookWriter 流式写入 PassThrough 流，严控内存峰值并物理剥离敏感成本列
export async function createSanitizedExcelStream(
  options: StreamExportOptions,
): Promise<PassThrough> {
  const safeColumns = options.user.canViewCost
    ? options.columns
    : options.columns.filter((col) => !COST_SENSITIVE_COLUMNS.has(col.key.toUpperCase()));

  const safeRows = stripCostFieldsFromRows(options.rows, options.user.canViewCost);

  const stream = new PassThrough();
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream,
    useStyles: true,
    useSharedStrings: false,
  });

  const worksheet = workbook.addWorksheet(options.sheetName.slice(0, 31));
  worksheet.columns = safeColumns.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.width ?? 18,
  }));

  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.commit();

  for (const row of safeRows) {
    const projected: Record<string, unknown> = {};
    for (const col of safeColumns) {
      projected[col.key] = row[col.key] ?? '';
    }
    worksheet.addRow(projected).commit();
  }

  worksheet.commit();
  // 异步 commit 完毕后自动结束 PassThrough 流
  void workbook.commit();

  return stream;
}
