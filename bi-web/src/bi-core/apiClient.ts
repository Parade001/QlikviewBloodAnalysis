import type {
  BookmarkDto,
  BootstrapPayload,
  FilterSnapshot,
  HanaSnapshotStatusInfo,
  InvoiceHeaderRow,
  ObjectNoteDto,
  OpenOrderSliceRow,
  PersonaOption,
  SalesLineSliceRow,
} from './types';

// Bearer Token 严格保存在 JS 内存态（绝不落盘至 localStorage / sessionStorage）
let inMemoryBearerToken: string | null = null;

export function setInMemoryToken(token: string | null): void {
  inMemoryBearerToken = token;
}

export function getInMemoryToken(): string | null {
  return inMemoryBearerToken;
}

function buildHeaders(
  extra?: Record<string, string>,
  hasBody = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
    ...extra,
  };
  if (inMemoryBearerToken) {
    headers.Authorization = `Bearer ${inMemoryBearerToken}`;
  }
  return headers;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: buildHeaders(
      (init?.headers as Record<string, string>) ?? {},
      init?.body !== undefined && init?.body !== null,
    ),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error((errBody as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export const biApi = {
  getPersonas: () =>
    fetchJson<{ authMode: 'preview' | 'sso'; personas: PersonaOption[] }>(
      '/api/v1/bi/auth/personas',
    ),

  createSession: async (username: string) => {
    const data = await fetchJson<{ token: string; user: BootstrapPayload['user'] }>(
      '/api/v1/bi/auth/session',
      {
        method: 'POST',
        body: JSON.stringify({ username }),
      },
    );
    setInMemoryToken(data.token);
    return data;
  },

  bootstrap: () => fetchJson<BootstrapPayload>('/api/v1/bi/bootstrap'),

  getHealthDiagnostics: (signal?: AbortSignal) =>
    fetchJson<{
      status: string;
      hana: BootstrapPayload['hanaStatus'];
      snapshot: HanaSnapshotStatusInfo;
      timestamp: string;
    }>('/api/v1/bi/health', { signal }),

  pingHana: () =>
    fetchJson<{
      ok: boolean;
      mode: 'hana' | 'preview-mirror';
      latencyMs: number;
      serverTimestamp: string | null;
      error: string | null;
      hana: BootstrapPayload['hanaStatus'];
      snapshot: HanaSnapshotStatusInfo;
      timestamp: string;
    }>('/api/v1/bi/health/ping', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  syncHanaSnapshot: () =>
    fetchJson<{
      ok: boolean;
      meta: {
        batchId: string;
        syncedAt: string;
        durationMs: number;
        rowCounts: { salesLines: number; invoiceHeaders: number; openOrders: number };
      } | null;
      error: string | null;
      hana: BootstrapPayload['hanaStatus'];
      snapshot: HanaSnapshotStatusInfo;
      timestamp: string;
    }>('/api/v1/bi/health/sync-snapshot', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  getSliceManifest: () =>
    fetchJson<{
      batchId: string;
      etlDate: string;
      scopeHash: string;
      canViewCost: boolean;
      windowYears: string[];
      datasets: Array<{
        dataset: string;
        etag: string;
        rowCount: number;
        estimatedBytes: number;
        costColumnsStripped: boolean;
      }>;
    }>('/api/v1/bi/slices/manifest'),

  fetchSalesLineSlice: (signal?: AbortSignal) =>
    fetchJson<{
      dataset: string;
      etag: string;
      costColumnsStripped: boolean;
      rowCount: number;
      rows: SalesLineSliceRow[];
    }>('/api/v1/bi/slices/sales_line_3y.json', { signal }),

  fetchOpenOrdersSlice: (signal?: AbortSignal) =>
    fetchJson<{
      dataset: string;
      etag: string;
      rowCount: number;
      rows: OpenOrderSliceRow[];
    }>('/api/v1/bi/slices/open_orders.json', { signal }),

  queryAggregate: (
    payload: {
      dimensions: string[];
      metrics: string[];
      filters: FilterSnapshot;
      shipAndOpen?: boolean;
      limit?: number;
    },
    signal?: AbortSignal,
  ) =>
    fetchJson<{
      engine: 'hana' | 'preview-mirror';
      rows: Record<string, unknown>[];
      strippedCostColumns: string[];
      sqlPreview: string;
      totalRows: number;
      cacheHit: boolean;
    }>('/api/v1/bi/query/aggregate', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  searchInvoices: (
    payload: {
      company: 'ALL' | 'SMI' | 'FFI';
      searchText?: string;
      year?: string;
      fiscalYear?: string;
      salesRep?: string;
      customer?: string;
      page?: number;
      pageSize?: number;
    },
    signal?: AbortSignal,
  ) =>
    fetchJson<{
      engine: string;
      mode: string;
      page: number;
      pageSize: number;
      total: number;
      rows: InvoiceHeaderRow[];
    }>('/api/v1/bi/invoices/search', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  getInvoiceLines: (
    company: string,
    year: number,
    invoiceNo: string,
    signal?: AbortSignal,
  ) =>
    fetchJson<{
      engine: string;
      invoiceNo: string;
      rows: SalesLineSliceRow[];
    }>(`/api/v1/bi/invoices/${encodeURIComponent(company)}/${year}/${encodeURIComponent(invoiceNo)}/lines`, {
      signal,
    }),

  getBookmarkById: (bookmarkId: string) =>
    fetchJson<{ bookmark: BookmarkDto }>(`/api/v1/bi/bookmarks/${encodeURIComponent(bookmarkId)}`),

  createBookmark: (payload: { name: string; isShared?: boolean; stateJson: FilterSnapshot }) =>
    fetchJson<{ bookmark: BookmarkDto }>('/api/v1/bi/bookmarks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteBookmark: (bookmarkId: string) =>
    fetchJson<{ deleted: boolean }>(`/api/v1/bi/bookmarks/${encodeURIComponent(bookmarkId)}`, {
      method: 'DELETE',
    }),

  getNotes: (sheetId?: string) => {
    const query = sheetId ? `?sheetId=${encodeURIComponent(sheetId)}` : '';
    return fetchJson<{ notes: ObjectNoteDto[] }>(`/api/v1/bi/notes${query}`);
  },

  createNote: (payload: {
    sheetId: string;
    panelId: string;
    content: string;
    stateJson?: FilterSnapshot | null;
    isShared?: boolean;
  }) =>
    fetchJson<{ note: ObjectNoteDto }>('/api/v1/bi/notes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteNote: (noteId: string) =>
    fetchJson<{ deleted: boolean }>(`/api/v1/bi/notes/${encodeURIComponent(noteId)}`, {
      method: 'DELETE',
    }),

  saveLayout: (sheetId: string, layoutJson: Record<string, unknown>) =>
    fetchJson<{ saved: boolean; sheetId: string }>('/api/v1/bi/layouts', {
      method: 'POST',
      body: JSON.stringify({ sheetId, layoutJson }),
    }),

  getMasterData: <T,>(
    type: 'fiscal-calendar' | 'sales-managers' | 'rep-mappings',
    signal?: AbortSignal,
  ) => fetchJson<{ type: string; rows: T[] }>(`/api/v1/bi/master-data/${type}`, { signal }),

  saveMasterData: <T,>(
    type: 'fiscal-calendar' | 'sales-managers' | 'rep-mappings',
    row: Record<string, unknown>,
  ) =>
    fetchJson<{ saved: boolean; row: T; refresh: { batchId: string } }>(
      `/api/v1/bi/master-data/${type}`,
      {
        method: 'PUT',
        body: JSON.stringify(row),
      },
    ),

  downloadExcelStream: async (payload: {
    fileName: string;
    sheetName: string;
    columns: Array<{ header: string; key: string; width?: number }>;
    rows: Record<string, unknown>[];
  }): Promise<void> => {
    const res = await fetch('/api/v1/bi/export/stream', {
      method: 'POST',
      headers: buildHeaders(undefined, true),
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(`Export failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${payload.fileName}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
