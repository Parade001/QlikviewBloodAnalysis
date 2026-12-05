export type BiTabId =
  | 'how-to'
  | 'selections'
  | 'sales'
  | 'fiscal-sales'
  | 'open-orders'
  | 'invoice-search'
  | 'my-reports'
  | 'master-data';

export type SalesSubView =
  | 'sales-analysis'
  | 'customer-style-cover'
  | 'sales-over-time'
  | 'rep-product-mix'
  | 'cover-type-share'
  | 'top-10-groups'
  | 'placements'
  | 'period-comparison';

export type BiSkin = 'classic-red' | 'modern-slate';

export type DimensionKey =
  | 'company'
  | 'year'
  | 'quarter'
  | 'month'
  | 'yearMonth'
  | 'fiscalYear'
  | 'fiscalQuarter'
  | 'fiscalPeriod'
  | 'customer'
  | 'customerGroup'
  | 'salesRep'
  | 'rsm'
  | 'productType'
  | 'productSubType'
  | 'styleGroup'
  | 'collection'
  | 'style'
  | 'coverType'
  | 'coverSubType'
  | 'covers'
  | 'shipCity'
  | 'shipState'
  | 'shipZip'
  | 'orderCode'
  | 'orderDate'
  | 'invoiceDate'
  | 'power'
  | 'powerPlus'
  | 'powerHeadrest'
  | 'memoryPower'
  | 'power220v'
  | 'swivel'
  | 'duckCommander'
  | 'iRecliner'
  | 'socozi'
  | 'lumbar'
  | 'wirelessPower'
  | 'nextLevel'
  | 'wirelessCharge';

export type MetricKey =
  | 'shipQty'
  | 'shipDollars'
  | 'shipSeats'
  | 'openQty'
  | 'openDollars'
  | 'openSeats'
  | 'aup'
  | 'totalCost'
  | 'grossMarginAmt'
  | 'grossMarginPct';

export type AssociativeColor = 'selected' | 'possible' | 'excluded';

export interface AssociativeItem {
  value: string;
  state: AssociativeColor;
}

export interface FilterSnapshot {
  company: 'ALL' | 'SMI' | 'FFI';
  include: Partial<Record<DimensionKey, string[]>>;
  exclude: Partial<Record<DimensionKey, string[]>>;
}

export interface SelectValueOptions {
  singleSelect?: boolean;
  multi?: boolean;
}

export interface SelectionState extends FilterSnapshot {
  locked: DimensionKey[];
  clearState: FilterSnapshot | null;
  activeSheet: BiTabId;
  activeSubView: SalesSubView;
  cyclicDimIndex: number;
  history: FilterSnapshot[];
  pointer: number;
  notice: string | null;
  flashingLockedDims: DimensionKey[];
}

export type FastChangeVizType = 'table' | 'pivot' | 'bar' | 'line' | 'pie';

export interface ObjectNoteDto {
  noteId: string;
  sheetId: string;
  panelId: string;
  author: string;
  authorDisplayName?: string;
  content: string;
  stateJson: FilterSnapshot | null;
  isShared: boolean;
  createdAt: string;
}

export interface PanelFastChangeConfig {
  currentType: FastChangeVizType;
  allowedTypes: FastChangeVizType[];
  onChange: (nextType: FastChangeVizType) => void;
}

export interface PanelContextCapabilities {
  panelTitle?: string;
  detachable?: boolean;
  isDetached?: boolean;
  onToggleDetach?: () => void;
  exportExcel?: () => void | Promise<void>;
  exportCsvOrImage?: () => void | Promise<void>;
  exportLabel?: string;
  fastChange?: PanelFastChangeConfig;
}

export interface CanvasContextBridge {
  sheetId: BiTabId;
  sheetTitle: string;
  skin: BiSkin;
  canGoBack: boolean;
  hasClearState: boolean;
  hasLockedSelections: boolean;
  hasActiveSelections: boolean;
  showNotes: boolean;
  notes: ObjectNoteDto[];
  onOpenProperties: (sheetMeta: {
    sheetId: string;
    sheetTitle: string;
    locked: boolean;
    gridSnap: boolean;
    onToggleLock: () => void;
    onToggleGridSnap: () => void;
    onResetLayout: () => void;
    onCascadeLayout: () => void;
  }) => void;
  onClearUnlocked: () => void;
  onClearAllIncludingLocked: () => void;
  onSetClearState: () => void;
  onResetClearState: () => void;
  onGoBack: () => void;
  onLockAll: () => void;
  onUnlockAll: () => void;
  onOpenSelectionsQuickView: () => void;
  onToggleShowNotes: () => void;
  onOpenRepository: () => void;
  onOpenAddBookmark: () => void;
  onOpenRemoveBookmark: () => void;
  onMailBookmarkLink: () => void;
  onOpenSupportInfo: () => void;
  onOpenNotesForPanel: (panelId: string, panelTitle: string, mode: 'view' | 'add') => void;
  onNotify: (message: string) => void;
}

export interface BiUserProfile {
  username: string;
  displayName: string;
  roleTitle: string;
  scopeType: 'ALL' | 'COMPANY' | 'MANAGER' | 'REP';
  scopeValue: string;
  scopeHash: string;
  allowedCompanies: Array<'SMI' | 'FFI'>;
  allowedSalesReps: string[] | null;
  canViewCost: boolean;
  canExportRaw: boolean;
  canEditMasterData: boolean;
  tabs: BiTabId[];
}

export interface PersonaOption {
  username: string;
  displayName: string;
  roleTitle: string;
  scopeType: string;
  canViewCost: boolean;
  canEditMasterData: boolean;
  description: string;
}

export interface HanaStatusInfo {
  mode: 'hana' | 'preview-mirror';
  readPoolReady: boolean;
  writePoolReady: boolean;
  hostConfigured: boolean;
  verified?: boolean;
  lastVerifiedAt?: string | null;
  latencyMs?: number | null;
  serverTimestamp?: string | null;
  circuitState?: 'CLOSED' | 'OPEN';
  consecutiveFailures?: number;
  readPoolMax?: number;
  maxConcurrentQueries?: number;
  activeQueries?: number;
  queuedQueries?: number;
  lastError?: string | null;
  message: string;
}

export interface HanaSnapshotStatusInfo {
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

export interface BookmarkDto {
  bookmarkId: string;
  username: string;
  name: string;
  isShared: boolean;
  stateJson: FilterSnapshot;
  createdAt: string;
  updatedAt: string;
}

export interface SalesLineSliceRow {
  company: 'SMI' | 'FFI';
  companyName: string;
  invoiceNo: string;
  invoiceLineNo: number;
  orderNo: string;
  invoiceDate: string;
  orderDate: string;
  year: string;
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  month: string;
  monthNum: number;
  yearMonth: string;
  fiscalYear: string;
  fiscalQuarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  fiscalPeriod: string;
  customerKey: string;
  customerCode: string;
  customerName: string;
  customer: string;
  customerGroup: string;
  salesRep: string;
  rsm: string;
  shipCity: string;
  shipState: string;
  shipZip: string;
  customerPo: string;
  orderCode: string;
  productType: string;
  productSubType: string;
  styleGroup: string;
  collection: string;
  style: string;
  coverType: string;
  coverSubType: string;
  covers: string;
  configList: string;
  power: 'Yes' | 'No';
  powerPlus: 'Yes' | 'No';
  powerHeadrest: 'Yes' | 'No';
  memoryPower: 'Yes' | 'No';
  power220v: 'Yes' | 'No';
  swivel: 'Yes' | 'No';
  duckCommander: 'Yes' | 'No';
  iRecliner: 'Yes' | 'No';
  socozi: 'Yes' | 'No';
  lumbar: 'Yes' | 'No';
  wirelessPower: 'Yes' | 'No';
  nextLevel: 'Yes' | 'No';
  wirelessCharge: 'Yes' | 'No';
  unitPrice: number;
  qtyShipped: number;
  grossSales: number;
  orderDiscountAmt: number;
  netSaleAmt: number;
  shippedSeats: number;
  totalCost?: number;
  grossMarginAmt?: number;
  isCreditMemo?: boolean;
}

export interface OpenOrderSliceRow {
  openOrderRowId: string;
  snapshotDate: string;
  company: 'SMI' | 'FFI';
  orderNo: string;
  orderLineNo: number;
  orderDate: string;
  shipDate: string;
  schedDate: string;
  schedStatus: string;
  year: string;
  orderQuarter?: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  orderMonth?: string;
  fiscalYear: string;
  customerKey: string;
  customer: string;
  customerName: string;
  customerGroup: string;
  salesRep: string;
  rsm: string;
  shipCity: string;
  shipState: string;
  customerPo: string;
  orderCode: string;
  productType: string;
  productSubType: string;
  styleGroup: string;
  collection: string;
  style: string;
  coverType: string;
  coverSubType: string;
  covers: string;
  configList: string;
  power: 'Yes' | 'No';
  powerPlus: 'Yes' | 'No';
  socozi: 'Yes' | 'No';
  nextLevel: 'Yes' | 'No';
  wirelessCharge: 'Yes' | 'No';
  openDollars: number;
  openQty: number;
  complQty: number;
  schedQty: number;
  seats: number;
  lateFlag: boolean;
  isNegativeScheduled: boolean;
  isAbnormalOrderDate: boolean;
  orderLineTag1: string;
  orderLineTag2: string;
}

export interface InvoiceHeaderRow {
  company: 'SMI' | 'FFI';
  invoiceNo: string;
  orderNo: string;
  invoiceYear: number;
  invoiceDate: string;
  orderDate: string;
  ordShipDate: string;
  fiscalYear: string;
  fiscalQuarter: string;
  fiscalPeriod: string;
  customerKey: string;
  customerName: string;
  customer: string;
  salesRep: string;
  rsm: string;
  customerPo: string;
  shipName: string;
  shipCity: string;
  shipState: string;
  shipMethod: string;
  loadNo: string;
  invHdrNetSales: number;
  freightAmt: number;
  fuelSurcharge: number;
  detailLineCount: number;
  totalQtyShipped: number;
  detailNetSaleAmt: number;
  detailTotalCost?: number;
  detailGrossMarginAmt?: number;
}

export interface HistoryCubeRow {
  company: 'SMI' | 'FFI';
  year: string;
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  month: string;
  monthNum: number;
  fiscalYear: string;
  fiscalQuarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  fiscalPeriod: string;
  shipQty: number;
  grossSales: number;
  netSaleAmt: number;
  shippedSeats: number;
  totalCost?: number;
  grossMarginAmt?: number;
}

export interface BootstrapPayload {
  user: BiUserProfile;
  hanaStatus: HanaStatusInfo;
  snapshotStatus?: HanaSnapshotStatusInfo;
  batchId: string;
  etlDate: string;
  sliceWindowYears: string[];
  historyCube?: HistoryCubeRow[] | null;
  bookmarks: BookmarkDto[];
  layouts: Record<string, unknown>;
  dictionaries: {
    companies: Array<'SMI' | 'FFI'>;
    years: string[];
    quarters: string[];
    months: string[];
    fiscalYears: string[];
    fiscalQuarters: string[];
    fiscalPeriods: string[];
    customers: string[];
    salesReps: string[];
    rsms: string[];
    productTypes: string[];
    coverTypes: string[];
    styleGroups: string[];
    states: string[];
  };
}
