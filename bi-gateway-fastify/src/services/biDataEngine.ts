import { env } from '../config/env';
import type { BiUserContext } from '../plugins/authGuard';
import { hanaPool } from '../plugins/hanaPool';
import {
  buildParameterizedAggregateSql,
  DIMENSION_ALLOWLIST,
  METRIC_ALLOWLIST,
  stripCostFieldsFromRows,
  type FilterSpec,
} from './queryBuilder';

export interface SalesLineRecord {
  company: 'SMI' | 'FFI';
  companyName: string;
  invoiceNo: string;
  invoiceLineNo: number;
  orderNo: string;
  invoiceDate: string;
  orderDate: string;
  requestDate: string;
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
  customer: string; // Customer Name (Code)
  customerGroup: string;
  salesRep: string;
  rsm: string;
  shipCity: string;
  shipState: string;
  shipZip: string;
  customerPo: string;
  orderCode: string;
  loadNo: string;
  shipName: string;
  shipMethod: string;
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
  materialCost: number;
  laborCost: number;
  otherCost: number;
  sgaCost: number;
  totalCost: number;
  grossMarginAmt: number;
  isCreditMemo: boolean;
  isZeroDollarLine: boolean;
}

export interface InvoiceHeaderRecord {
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
  detailTotalCost: number;
  detailGrossMarginAmt: number;
}

export interface OpenOrderRecord {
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
  orderQuarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  orderMonth: string;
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

export interface HistoryMonthlyCubeRow {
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
  totalCost: number;
  grossMarginAmt: number;
}

export interface BookmarkItem {
  bookmarkId: string;
  username: string;
  name: string;
  isShared: boolean;
  stateJson: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ObjectNoteItem {
  noteId: string;
  sheetId: string;
  panelId: string;
  author: string;
  authorDisplayName?: string;
  content: string;
  stateJson: Record<string, unknown> | null;
  isShared: boolean;
  createdAt: string;
}

export interface MasterDataFiscalRow {
  calDate: string;
  fiscalYear: string;
  fiscalQuarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  fiscalPeriod: string;
  sourceTrack: 'WEB_OVERRIDE' | 'MANWAHCRM_SYNC';
  updatedBy: string;
  updatedAt: string;
}

export interface MasterDataManagerRow {
  salesManagerId: string;
  salesManagerName: string;
  region: string;
  isActive: number;
  sourceTrack: 'WEB_OVERRIDE' | 'MANWAHCRM_SYNC';
  updatedBy: string;
  updatedAt: string;
}

export interface MasterDataRepMappingRow {
  companyCode: 'SMI' | 'FFI';
  salesRepCode: string;
  salesRepName: string;
  salesManagerId: string;
  salesManagerName: string;
  sourceTrack: 'WEB_OVERRIDE' | 'MANWAHCRM_SYNC';
  updatedBy: string;
  updatedAt: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

interface SeedCustomer {
  company: 'SMI' | 'FFI';
  code: string;
  name: string;
  group: string;
  rep: string;
  rsm: string;
  city: string;
  state: string;
  zip: string;
  weight: number;
}

const SEED_CUSTOMERS: SeedCustomer[] = [
  { company: 'FFI', code: '3190', name: 'Raymour & Flanigan Furniture (Suf)', group: 'Raymour & Flanigan', rep: 'Brad Pyne', rsm: 'Al Matthews', city: 'Suffern', state: 'NY', zip: '10901', weight: 10.5 },
  { company: 'FFI', code: '2275', name: 'Rooms To Go (FL)', group: 'Rooms To Go', rep: 'Brad Pyne', rsm: 'Al Matthews', city: 'Seffner', state: 'FL', zip: '33584', weight: 7.4 },
  { company: 'FFI', code: '2518', name: 'FUSION QUICKSHIP', group: 'Fusion Quickship', rep: 'House', rsm: 'Phillip Gough', city: 'Ecru', state: 'MS', zip: '38841', weight: 6.2 },
  { company: 'FFI', code: '3191', name: 'Raymour & Flanigan Furniture (Gib)', group: 'Raymour & Flanigan', rep: 'Brad Pyne', rsm: 'Al Matthews', city: 'Gibbsboro', state: 'NJ', zip: '08026', weight: 5.1 },
  { company: 'FFI', code: '14411', name: 'Gardner-White Furniture', group: 'Gardner-White', rep: 'David Reynolds', rsm: 'Al Matthews', city: 'Auburn Hills', state: 'MI', zip: '48326', weight: 4.5 },
  { company: 'FFI', code: '2918', name: 'American Furniture Warehouse (Glen)', group: 'American Furniture Warehouse', rep: 'Hank Butler', rsm: 'Al Matthews', city: 'Glendale', state: 'AZ', zip: '85301', weight: 4.2 },
  { company: 'FFI', code: '2679', name: 'American Furniture Warehouse (Gilb)', group: 'American Furniture Warehouse', rep: 'Hank Butler', rsm: 'Al Matthews', city: 'Gilbert', state: 'AZ', zip: '85297', weight: 3.9 },
  { company: 'FFI', code: '1813', name: 'Jordans Furniture', group: 'Jordans Furniture', rep: 'Ben Withers', rsm: 'Phillip Gough', city: 'East Taunton', state: 'MA', zip: '02718', weight: 3.1 },
  { company: 'FFI', code: '3857', name: 'Wayfair', group: 'Wayfair', rep: 'House', rsm: 'Phillip Gough', city: 'Boston', state: 'MA', zip: '02116', weight: 2.9 },
  { company: 'FFI', code: '2970', name: 'Nebraska Furniture Mart (TX)', group: 'Nebraska Furniture Mart', rep: 'Harrison Rose', rsm: 'Phillip Gough', city: 'The Colony', state: 'TX', zip: '75056', weight: 2.7 },
  { company: 'FFI', code: '15078', name: '67 Home/GL5 Inc', group: 'Independent Retail', rep: 'Baker Harrington', rsm: 'Al Matthews', city: 'Crestview', state: 'FL', zip: '32536', weight: 2.1 },
  { company: 'FFI', code: '14073', name: '5th & Home Furniture', group: 'Independent Retail', rep: 'Baker Harrington', rsm: 'Al Matthews', city: 'Tupelo', state: 'MS', zip: '38801', weight: 1.8 },
  { company: 'FFI', code: '3980', name: '4D Furniture LLC', group: 'Independent Retail', rep: 'Chris Campbell', rsm: 'Phillip Gough', city: 'Dallas', state: 'TX', zip: '75207', weight: 1.5 },
  { company: 'SMI', code: '208042', name: '5th & Home Furniture', group: 'Independent Retail', rep: 'Baker Harrington', rsm: 'Al Matthews', city: 'Tupelo', state: 'MS', zip: '38801', weight: 4.6 },
  { company: 'SMI', code: '1954', name: 'American Furniture Warehouse (E)', group: 'American Furniture Warehouse', rep: 'Hank Butler', rsm: 'Al Matthews', city: 'Englewood', state: 'CO', zip: '80112', weight: 8.8 },
  { company: 'SMI', code: '3201', name: 'Raymour & Flanigan Furniture (CT)', group: 'Raymour & Flanigan', rep: 'Brad Pyne', rsm: 'Al Matthews', city: 'Manchester', state: 'CT', zip: '06042', weight: 9.2 },
  { company: 'SMI', code: '1955', name: 'American Furniture Warehouse (T)', group: 'American Furniture Warehouse', rep: 'Hank Butler', rsm: 'Al Matthews', city: 'Thornton', state: 'CO', zip: '80229', weight: 7.5 },
  { company: 'SMI', code: '14196', name: 'American Furniture Warehouse (Katy)', group: 'American Furniture Warehouse', rep: 'Harrison Rose', rsm: 'Phillip Gough', city: 'Katy', state: 'TX', zip: '77494', weight: 6.4 },
  { company: 'SMI', code: '1468', name: 'A-Z Furniture', group: 'Independent Retail', rep: 'Ben Withers', rsm: 'Phillip Gough', city: 'Houston', state: 'TX', zip: '77036', weight: 4.1 },
  { company: 'SMI', code: '3269', name: 'Adams Pierce Furniture', group: 'Independent Retail', rep: 'Matt Cini', rsm: 'Phillip Gough', city: 'Atlanta', state: 'GA', zip: '30318', weight: 3.8 },
  { company: 'SMI', code: '2096', name: 'American Furniture Warehouse (F)', group: 'American Furniture Warehouse', rep: 'David Reynolds', rsm: 'Al Matthews', city: 'Firestone', state: 'CO', zip: '80504', weight: 5.9 },
  { company: 'SMI', code: '15100', name: 'Alexanders Store', group: 'Regional Chain', rep: 'Jan Walker', rsm: 'Phillip Gough', city: 'Nashville', state: 'TN', zip: '37209', weight: 3.6 },
];

interface SeedStyle {
  company: 'SMI' | 'FFI';
  style: string;
  group: string;
  collection: string;
  productType: string;
  productSubType: string;
  coverType: string;
  coverSubType: string;
  covers: string;
  unitPrice: number;
  seatsPerUnit: number;
  power: 'Yes' | 'No';
  powerPlus: 'Yes' | 'No';
  powerHeadrest: 'Yes' | 'No';
  socozi: 'Yes' | 'No';
  lumbar: 'Yes' | 'No';
  swivel: 'Yes' | 'No';
  nextLevel: 'Yes' | 'No';
  wirelessCharge: 'Yes' | 'No';
}

const SEED_STYLES: SeedStyle[] = [
  { company: 'FFI', style: '7004-15', group: '28', collection: 'LUX 7000 HOGAN', productType: 'Stationary', productSubType: 'Sofa', coverType: 'Fabric', coverSubType: 'Fabric - Fabric', covers: 'Hobnob Cotton | Fuji Cotton/ Ma...', unitPrice: 285, seatsPerUnit: 3.0, power: 'No', powerPlus: 'No', powerHeadrest: 'No', socozi: 'No', lumbar: 'No', swivel: 'No', nextLevel: 'No', wirelessCharge: 'No' },
  { company: 'FFI', style: '7006-00KP', group: '21', collection: 'THE 7006 SANDBAR', productType: 'Stationary', productSubType: 'Sectional', coverType: 'Fabric', coverSubType: 'Fabric - Fabric', covers: 'Sandbar Sage | Trouser Khaki', unitPrice: 425, seatsPerUnit: 3.25, power: 'No', powerPlus: 'No', powerHeadrest: 'No', socozi: 'No', lumbar: 'No', swivel: 'No', nextLevel: 'No', wirelessCharge: 'No' },
  { company: 'FFI', style: '3011-00', group: '39', collection: 'THE 3011 WOWZA', productType: 'Stationary', productSubType: 'Sofa', coverType: 'Fabric', coverSubType: 'Fabric - Fabric', covers: 'Wowza Navy | Limbu Indigo', unitPrice: 285, seatsPerUnit: 3.0, power: 'No', powerPlus: 'No', powerHeadrest: 'No', socozi: 'No', lumbar: 'No', swivel: 'No', nextLevel: 'No', wirelessCharge: 'No' },
  { company: 'FFI', style: '3010-04', group: '39', collection: 'THE 3010 AMOS', productType: 'Stationary', productSubType: 'Sleeper', coverType: 'Fabric', coverSubType: 'Fabric - Sunbrella', covers: 'Wowza Cocoa | Miles Berber', unitPrice: 455, seatsPerUnit: 3.5, power: 'No', powerPlus: 'No', powerHeadrest: 'No', socozi: 'No', lumbar: 'No', swivel: 'No', nextLevel: 'No', wirelessCharge: 'No' },
  { company: 'FFI', style: '01-02', group: '01', collection: 'GRAB A SEAT', productType: 'Stationary', productSubType: 'Accent Chair', coverType: 'Fabric', coverSubType: 'Fabric - Fabric', covers: 'Biscuit Iron | None', unitPrice: 215, seatsPerUnit: 1.5, power: 'No', powerPlus: 'No', powerHeadrest: 'No', socozi: 'No', lumbar: 'No', swivel: 'Yes', nextLevel: 'No', wirelessCharge: 'No' },
  { company: 'FFI', style: '402-G', group: '17', collection: 'CHAIR PROGRAM LVL 1', productType: 'Stationary', productSubType: 'Swivel Glider', coverType: 'Fabric', coverSubType: 'Fabric - Vinyl', covers: 'Stitches Cotton | Dynamic Horizon', unitPrice: 270, seatsPerUnit: 1.5, power: 'No', powerPlus: 'No', powerHeadrest: 'No', socozi: 'No', lumbar: 'No', swivel: 'Yes', nextLevel: 'No', wirelessCharge: 'No' },
  { company: 'FFI', style: '8700-KP', group: '25', collection: 'THE 8700 MOORE', productType: 'Stationary', productSubType: 'Sofa', coverType: 'Duralux', coverSubType: 'Duralux', covers: 'Moore Metal | Princeton Earth', unitPrice: 350, seatsPerUnit: 3.0, power: 'No', powerPlus: 'No', powerHeadrest: 'No', socozi: 'No', lumbar: 'No', swivel: 'No', nextLevel: 'No', wirelessCharge: 'No' },
  { company: 'SMI', style: '1008-12', group: '1008', collection: 'MARVEL MOTION', productType: 'Motion', productSubType: 'Power Reclining Sofa', coverType: 'Leather', coverSubType: 'Leather - Leather', covers: '100827114 Espresso Top Grain', unitPrice: 645, seatsPerUnit: 3.0, power: 'Yes', powerPlus: 'Yes', powerHeadrest: 'Yes', socozi: 'Yes', lumbar: 'Yes', swivel: 'No', nextLevel: 'Yes', wirelessCharge: 'Yes' },
  { company: 'SMI', style: '1014-48', group: '1014', collection: 'HERO RECLINER', productType: 'Recliner', productSubType: 'Wall Hugger', coverType: 'Fabric', coverSubType: 'Fabric - Fabric', covers: '101427121 Storm Chenille', unitPrice: 385, seatsPerUnit: 1.25, power: 'Yes', powerPlus: 'No', powerHeadrest: 'Yes', socozi: 'No', lumbar: 'Yes', swivel: 'No', nextLevel: 'No', wirelessCharge: 'No' },
  { company: 'SMI', style: '1140-88', group: '1140', collection: 'ELEVATE LIFT', productType: 'Elevate', productSubType: 'Lift Chair', coverType: 'Fabric', coverSubType: 'Fabric - Fabric', covers: 'Grande Mist | Starter Sky', unitPrice: 680, seatsPerUnit: 1.5, power: 'Yes', powerPlus: 'Yes', powerHeadrest: 'Yes', socozi: 'Yes', lumbar: 'Yes', swivel: 'No', nextLevel: 'Yes', wirelessCharge: 'No' },
  { company: 'SMI', style: '1144-55', group: '1144', collection: 'THE MIX MODULAR', productType: 'THE MIX', productSubType: 'Modular Wedge', coverType: 'Fabric', coverSubType: 'Fabric - Performance', covers: 'Blair Cream | Monroe Ash', unitPrice: 440, seatsPerUnit: 2.0, power: 'Yes', powerPlus: 'No', powerHeadrest: 'No', socozi: 'No', lumbar: 'No', swivel: 'No', nextLevel: 'No', wirelessCharge: 'Yes' },
  { company: 'SMI', style: '34-00-KP', group: '3400', collection: 'REVIVE ZERO GRAVITY', productType: 'Revive', productSubType: 'Zero Gravity Sofa', coverType: 'Leather', coverSubType: 'Leather Rich', covers: 'Cecile Linen | Seville Cancun', unitPrice: 590, seatsPerUnit: 3.0, power: 'Yes', powerPlus: 'Yes', powerHeadrest: 'Yes', socozi: 'Yes', lumbar: 'Yes', swivel: 'No', nextLevel: 'Yes', wirelessCharge: 'Yes' },
  { company: 'SMI', style: '21-02G', group: '2102', collection: 'STUDIO RECLINER', productType: 'Recliner', productSubType: 'Swivel Glider Recliner', coverType: 'Bonded Leather', coverSubType: 'Bonded Leather - Bonded', covers: 'Accolade Pewter | Brigade Coffee', unitPrice: 345, seatsPerUnit: 1.25, power: 'Yes', powerPlus: 'No', powerHeadrest: 'No', socozi: 'No', lumbar: 'No', swivel: 'Yes', nextLevel: 'No', wirelessCharge: 'No' },
];

export function computeFiscalFromDate(year: number, monthNum: number): {
  fiscalYear: string;
  fiscalQuarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  fiscalPeriod: string;
} {
  // 还原敏华财年口径：FY2025 为 2024-07 至 2025-03（9个月过渡期）；FY2026 起每年 4 月 1 日开始（P01=Apr ... P12=Mar）
  let fy: number;
  let fp: number;
  if (year === 2024 && monthNum >= 7) {
    fy = 2025;
    fp = monthNum - 6; // Jul=01 ... Dec=06
  } else if (year === 2025 && monthNum <= 3) {
    fy = 2025;
    fp = monthNum + 6; // Jan=07, Feb=08, Mar=09
  } else if (monthNum >= 4) {
    fy = year + 1;
    fp = monthNum - 3; // Apr=01 ... Dec=09
  } else {
    fy = year;
    fp = monthNum + 9; // Jan=10, Feb=11, Mar=12
  }
  const fq: 'Q1' | 'Q2' | 'Q3' | 'Q4' =
    fp <= 3 ? 'Q1' : fp <= 6 ? 'Q2' : fp <= 9 ? 'Q3' : 'Q4';
  return {
    fiscalYear: String(fy),
    fiscalQuarter: fq,
    fiscalPeriod: String(fp).padStart(2, '0'),
  };
}

// 确定性伪随机生成器（无外部波动，便于对账与测试）
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

class BiDataEngine {
  salesLines: SalesLineRecord[] = [];
  invoiceHeaders: InvoiceHeaderRecord[] = [];
  openOrders: OpenOrderRecord[] = [];
  historyMonthlyCube: HistoryMonthlyCubeRow[] = [];
  bookmarks: BookmarkItem[] = [];
  notes: ObjectNoteItem[] = [];
  layouts: Map<string, Record<string, unknown>> = new Map();
  masterFiscalCalendar: MasterDataFiscalRow[] = [];
  masterSalesManagers: MasterDataManagerRow[] = [];
  masterRepMappings: MasterDataRepMappingRow[] = [];

  batchId = '20261202_0200_ETL1842';
  etlDate = '2026-12-02 02:14:08 UTC';
  sliceWindowYears = ['2024', '2025', '2026'];
  dataOrigin: 'hana-snapshot' | 'preview-mirror' = 'preview-mirror';
  fallbackServeCount = 0;

  constructor() {
    this.seedDeterministicDataset();
    this.historyMonthlyCube = this.buildHistoryCubeFromLines(this.salesLines);
    this.seedWorkspacesAndMasterData();
  }

  private buildHistoryCubeFromLines(lines: SalesLineRecord[]): HistoryMonthlyCubeRow[] {
    const map = new Map<string, HistoryMonthlyCubeRow>();
    for (let i = 0; i < lines.length; i += 1) {
      const r = lines[i];
      const key = `${r.company}|${r.year}|${r.monthNum}|${r.fiscalYear}|${r.fiscalPeriod}`;
      let entry = map.get(key);
      if (!entry) {
        entry = {
          company: r.company,
          year: r.year,
          quarter: r.quarter,
          month: r.month,
          monthNum: r.monthNum,
          fiscalYear: r.fiscalYear,
          fiscalQuarter: r.fiscalQuarter,
          fiscalPeriod: r.fiscalPeriod,
          shipQty: 0,
          grossSales: 0,
          netSaleAmt: 0,
          shippedSeats: 0,
          totalCost: 0,
          grossMarginAmt: 0,
        };
        map.set(key, entry);
      }
      entry.shipQty += r.qtyShipped;
      entry.grossSales += r.grossSales;
      entry.netSaleAmt += r.netSaleAmt;
      entry.shippedSeats += r.shippedSeats;
      entry.totalCost += r.totalCost;
      entry.grossMarginAmt += r.grossMarginAmt;
    }
    return Array.from(map.values());
  }

  // 原子切换为凌晨/手动从 SAP HANA 拉取并落盘的真实快照数据（保留书签/布局/主数据配置）
  loadExternalSnapshot(input: {
    salesLines: SalesLineRecord[];
    invoiceHeaders: InvoiceHeaderRecord[];
    openOrders: OpenOrderRecord[];
    historyMonthlyCube?: HistoryMonthlyCubeRow[];
    batchId: string;
    etlDate: string;
    windowYears: string[];
  }): void {
    this.salesLines = input.salesLines;
    this.invoiceHeaders = input.invoiceHeaders;
    this.openOrders = input.openOrders;
    this.historyMonthlyCube =
      input.historyMonthlyCube && input.historyMonthlyCube.length > 0
        ? input.historyMonthlyCube
        : this.buildHistoryCubeFromLines(input.salesLines);
    this.batchId = input.batchId;
    this.etlDate = input.etlDate;
    this.sliceWindowYears = input.windowYears;
    this.dataOrigin = 'hana-snapshot';
  }

  loadHistoryMonthlyCube(rows: HistoryMonthlyCubeRow[]): void {
    if (rows.length > 0) {
      this.historyMonthlyCube = rows;
    }
  }

  getAllCalendarYears(user?: BiUserContext): string[] {
    const years = new Set<string>();
    const allowedCompanies = user ? new Set(user.allowedCompanies) : null;
    for (let i = 0; i < this.historyMonthlyCube.length; i += 1) {
      const r = this.historyMonthlyCube[i];
      if (allowedCompanies && !allowedCompanies.has(r.company)) continue;
      if (r.year) years.add(r.year);
    }
    const lines = user ? this.getScopedSalesLines(user) : this.salesLines;
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i].year) years.add(lines[i].year);
    }
    return Array.from(years).sort();
  }

  getAllFiscalYears(user?: BiUserContext): string[] {
    const years = new Set<string>();
    const allowedCompanies = user ? new Set(user.allowedCompanies) : null;
    for (let i = 0; i < this.historyMonthlyCube.length; i += 1) {
      const r = this.historyMonthlyCube[i];
      if (allowedCompanies && !allowedCompanies.has(r.company)) continue;
      if (r.fiscalYear) years.add(r.fiscalYear);
    }
    const lines = user ? this.getScopedSalesLines(user) : this.salesLines;
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i].fiscalYear) years.add(lines[i].fiscalYear);
    }
    return Array.from(years).sort();
  }

  // 返回按公司权限与成本权限脱敏后的全历史月度汇总立方（仅 ~240 行，供前端 0ms 渲染全历史年度趋势与汇总；销售代表级角色返回 null 走受控 Mode B SQL）
  getScopedHistoryCube(
    user: BiUserContext,
  ): Array<
    Omit<HistoryMonthlyCubeRow, 'totalCost' | 'grossMarginAmt'> & {
      totalCost?: number;
      grossMarginAmt?: number;
    }
  > | null {
    if (user.allowedSalesReps !== null) return null;
    const allowedCompanies = new Set(user.allowedCompanies);
    const out: Array<
      Omit<HistoryMonthlyCubeRow, 'totalCost' | 'grossMarginAmt'> & {
        totalCost?: number;
        grossMarginAmt?: number;
      }
    > = [];
    for (let i = 0; i < this.historyMonthlyCube.length; i += 1) {
      const row = this.historyMonthlyCube[i];
      if (!allowedCompanies.has(row.company)) continue;
      if (user.canViewCost) {
        out.push({ ...row });
      } else {
        const { totalCost: _tc, grossMarginAmt: _gm, ...safe } = row;
        out.push(safe);
      }
    }
    return out;
  }

  recordFallbackServe(): void {
    this.fallbackServeCount += 1;
  }

  private seedDeterministicDataset(): void {
    const rng = createRng(20260401);
    const years = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];
    let invSeq = 415000;
    let ordSeq = 408000;

    for (const yr of years) {
      const maxMonth = yr === 2026 ? 11 : 12;
      const yearScale =
        yr === 2026 ? 1.15 : yr === 2025 ? 1.05 : yr === 2024 ? 1.12 : yr === 2021 ? 1.35 : 0.95;

      for (let m = 1; m <= maxMonth; m++) {
        const monthShort = MONTHS[m - 1];
        const quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4' =
          m <= 3 ? 'Q1' : m <= 6 ? 'Q2' : m <= 9 ? 'Q3' : 'Q4';
        const fiscal = computeFiscalFromDate(yr, m);
        const seasonBoost = m === 8 || m === 10 || m === 2 ? 1.24 : m === 3 ? 0.84 : 1.0;

        // 每个月覆盖约 12-16 个典型客户，既保证近 8 年数据立体真实，又保持内存极速响应
        for (let cIdx = 0; cIdx < SEED_CUSTOMERS.length; cIdx++) {
          // 历史老年度稀疏采样，近 3 年全密度
          if (yr < 2024 && (cIdx + m) % 2 !== 0) continue;

          const cust = SEED_CUSTOMERS[cIdx];
          const companyStyles = SEED_STYLES.filter((s) => s.company === cust.company);
          const lineCount = yr >= 2024 ? 2 : 1;

          invSeq += 1;
          ordSeq += 1;
          const invoiceNo = String(invSeq);
          const orderNo = String(ordSeq);
          const day = String(Math.min(28, 3 + ((cIdx * 5 + m * 3) % 25))).padStart(2, '0');
          const invoiceDate = `${yr}-${String(m).padStart(2, '0')}-${day}`;
          const orderMonth = m === 1 ? 12 : m - 1;
          const orderYr = m === 1 ? yr - 1 : yr;
          const orderDate = `${orderYr}-${String(orderMonth).padStart(2, '0')}-${day}`;
          const customerPo = `${cust.code.slice(0, 2)}-${yr.toString().slice(2)}${String(m).padStart(2, '0')}-${String(100 + cIdx * 7)}`;

          let hdrNet = 0;
          let hdrCost = 0;
          let hdrQty = 0;

          for (let l = 1; l <= lineCount; l++) {
            const st = companyStyles[(cIdx + m + l) % companyStyles.length];
            const baseQty = Math.max(
              2,
              Math.round((8 + rng() * 24) * (cust.weight / 3.5) * yearScale * seasonBoost),
            );
            const isCredit = rng() < 0.018;
            const qty = isCredit ? -Math.max(1, Math.round(baseQty * 0.15)) : baseQty;
            const unitPrice = Math.round(st.unitPrice * (0.94 + rng() * 0.12) * 100) / 100;
            const grossSales = Math.round(qty * unitPrice * 100) / 100;
            const orderDiscountAmt = Math.round(grossSales * (0.02 + rng() * 0.03) * 100) / 100;
            const netSaleAmt = Math.round((grossSales - orderDiscountAmt) * 100) / 100;
            const marginRatio = cust.company === 'SMI' ? 0.34 : 0.29;
            const totalCost = Math.round(netSaleAmt * (1 - marginRatio + (rng() - 0.5) * 0.05) * 100) / 100;
            const materialCost = Math.round(totalCost * 0.56 * 100) / 100;
            const laborCost = Math.round(totalCost * 0.22 * 100) / 100;
            const otherCost = Math.round(totalCost * 0.12 * 100) / 100;
            const sgaCost = Math.round((totalCost - materialCost - laborCost - otherCost) * 100) / 100;
            const grossMarginAmt = Math.round((netSaleAmt - totalCost) * 100) / 100;

            hdrNet += netSaleAmt;
            hdrCost += totalCost;
            hdrQty += qty;

            this.salesLines.push({
              company: cust.company,
              companyName: cust.company === 'SMI' ? 'Southern Motion' : 'Fusion Furniture',
              invoiceNo,
              invoiceLineNo: l,
              orderNo,
              invoiceDate,
              orderDate,
              requestDate: invoiceDate,
              year: String(yr),
              quarter,
              month: monthShort,
              monthNum: m,
              yearMonth: `${monthShort}-${yr}`,
              fiscalYear: fiscal.fiscalYear,
              fiscalQuarter: fiscal.fiscalQuarter,
              fiscalPeriod: fiscal.fiscalPeriod,
              customerKey: `${cust.company}-${cust.code}`,
              customerCode: cust.code,
              customerName: cust.name,
              customer: `${cust.name} (${cust.code})`,
              customerGroup: cust.group,
              salesRep: cust.rep,
              rsm: cust.rsm,
              shipCity: cust.city,
              shipState: cust.state,
              shipZip: cust.zip,
              customerPo,
              orderCode: l === 1 ? 'STD' : 'QSHP',
              loadNo: `LD-${yr}${String(m).padStart(2, '0')}-${String(invSeq % 900 + 100)}`,
              shipName: cust.name,
              shipMethod: cust.company === 'SMI' ? 'SM Fleet' : 'LTL Carrier',
              productType: st.productType,
              productSubType: st.productSubType,
              styleGroup: st.group,
              collection: st.collection,
              style: st.style,
              coverType: st.coverType,
              coverSubType: st.coverSubType,
              covers: st.covers,
              configList: `${st.covers} | ${st.power === 'Yes' ? 'Power' : 'Manual'}`,
              power: st.power,
              powerPlus: st.powerPlus,
              powerHeadrest: st.powerHeadrest,
              memoryPower: st.powerPlus,
              power220v: 'No',
              swivel: st.swivel,
              duckCommander: 'No',
              iRecliner: st.productType === 'Recliner' ? 'Yes' : 'No',
              socozi: st.socozi,
              lumbar: st.lumbar,
              wirelessPower: st.wirelessCharge,
              nextLevel: st.nextLevel,
              wirelessCharge: st.wirelessCharge,
              unitPrice,
              qtyShipped: qty,
              grossSales,
              orderDiscountAmt,
              netSaleAmt,
              shippedSeats: Math.round(qty * st.seatsPerUnit * 100) / 100,
              materialCost,
              laborCost,
              otherCost,
              sgaCost,
              totalCost,
              grossMarginAmt,
              isCreditMemo: isCredit,
              isZeroDollarLine: false,
            });
          }

          const freightAmt = Math.round(Math.abs(hdrNet) * 0.022 * 100) / 100;
          const fuelSurcharge = Math.round(Math.abs(hdrNet) * 0.008 * 100) / 100;
          this.invoiceHeaders.push({
            company: cust.company,
            invoiceNo,
            orderNo,
            invoiceYear: yr,
            invoiceDate,
            orderDate,
            ordShipDate: invoiceDate,
            fiscalYear: fiscal.fiscalYear,
            fiscalQuarter: fiscal.fiscalQuarter,
            fiscalPeriod: fiscal.fiscalPeriod,
            customerKey: `${cust.company}-${cust.code}`,
            customerName: cust.name,
            customer: `${cust.name} (${cust.code})`,
            salesRep: cust.rep,
            rsm: cust.rsm,
            customerPo,
            shipName: cust.name,
            shipCity: cust.city,
            shipState: cust.state,
            shipMethod: cust.company === 'SMI' ? 'SM Fleet' : 'LTL Carrier',
            loadNo: `LD-${yr}${String(m).padStart(2, '0')}-${String(invSeq % 900 + 100)}`,
            invHdrNetSales: Math.round((hdrNet + freightAmt * 0.5) * 100) / 100,
            freightAmt,
            fuelSurcharge,
            detailLineCount: lineCount,
            totalQtyShipped: hdrQty,
            detailNetSaleAmt: Math.round(hdrNet * 100) / 100,
            detailTotalCost: Math.round(hdrCost * 100) / 100,
            detailGrossMarginAmt: Math.round((hdrNet - hdrCost) * 100) / 100,
          });
        }
      }
    }

    // 生成逼真的在手订单快照（含正常排产、逾期预警、负排产异常与 2066 异常日期标识）
    let openOrderSeq = 427230;
    const schedStatuses = ['P', 'A', 'F', '-'];
    for (let i = 0; i < SEED_CUSTOMERS.length; i++) {
      const cust = SEED_CUSTOMERS[i];
      const companyStyles = SEED_STYLES.filter((s) => s.company === cust.company);
      const ordersForCust = 2;

      for (let o = 0; o < ordersForCust; o++) {
        openOrderSeq += 1;
        const orderNo = String(openOrderSeq);
        const linesInOrder = 3;
        const isAbnormalDate = i === 3 && o === 1;
        const isLate = i % 4 === 0 && o === 0;
        const orderDate = isAbnormalDate
          ? '2066-01-15'
          : `2026-${String(9 + (o % 3)).padStart(2, '0')}-${String(10 + (i % 18)).padStart(2, '0')}`;
        const shipDate = isLate ? '2026-11-09' : '2026-12-18';
        const custPo = o === 0 ? `PO-${cust.code}-${260 + i}` : `hobnob-${3010 + i}`;

        for (let lineNo = 1; lineNo <= linesInOrder; lineNo++) {
          const st = companyStyles[(i + o + lineNo) % companyStyles.length];
          const openQty = Math.max(1, Math.round(2 + rng() * 14 * (cust.weight / 4)));
          const complQty = lineNo === 1 ? Math.min(openQty, Math.floor(openQty * 0.5)) : 0;
          const isNegSched = i === 5 && o === 1 && lineNo === 2;
          const schedQty = isNegSched ? -2 : Math.max(0, openQty - complQty);
          const openDollars = Math.round(openQty * st.unitPrice * 100) / 100;
          const status = schedStatuses[(i + lineNo) % schedStatuses.length];

          const ordMonthNum = Number(orderDate.slice(5, 7)) || 1;
          const ordMonthShort = MONTHS[Math.max(0, Math.min(11, ordMonthNum - 1))];
          const ordQuarter: 'Q1' | 'Q2' | 'Q3' | 'Q4' =
            ordMonthNum <= 3 ? 'Q1' : ordMonthNum <= 6 ? 'Q2' : ordMonthNum <= 9 ? 'Q3' : 'Q4';

          this.openOrders.push({
            openOrderRowId: `${cust.company}-${orderNo}-${lineNo}`,
            snapshotDate: '2026-12-02',
            company: cust.company,
            orderNo,
            orderLineNo: lineNo,
            orderDate,
            shipDate,
            schedDate: status === '-' ? '-' : '2026-12-09',
            schedStatus: status,
            year: isAbnormalDate ? '2066' : '2026',
            orderQuarter: ordQuarter,
            orderMonth: ordMonthShort,
            fiscalYear: '2027',
            customerKey: `${cust.company}-${cust.code}`,
            customer: `${cust.name} (${cust.code})`,
            customerName: cust.name,
            customerGroup: cust.group,
            salesRep: cust.rep,
            rsm: cust.rsm,
            shipCity: cust.city,
            shipState: cust.state,
            customerPo: custPo,
            orderCode: lineNo === 1 ? 'STD' : 'STK',
            productType: st.productType,
            productSubType: st.productSubType,
            styleGroup: st.group,
            collection: st.collection,
            style: st.style,
            coverType: st.coverType,
            coverSubType: st.coverSubType,
            covers: st.covers,
            configList: `${st.covers} | ${st.power === 'Yes' ? 'Power' : 'None'}`,
            power: st.power,
            powerPlus: st.powerPlus,
            socozi: st.socozi,
            nextLevel: st.nextLevel,
            wirelessCharge: st.wirelessCharge,
            openDollars,
            openQty,
            complQty,
            schedQty,
            seats: Math.round(openQty * st.seatsPerUnit * 100) / 100,
            lateFlag: isLate,
            isNegativeScheduled: isNegSched,
            isAbnormalOrderDate: isAbnormalDate,
            orderLineTag1: isLate ? 'PRIORITY-SHIP' : `FLOOR-${st.group}`,
            orderLineTag2: isNegSched ? 'RECHECK-SCHED' : cust.company === 'FFI' ? 'QUICKSHIP' : 'PLANT-1',
          });
        }
      }
    }
  }

  private seedWorkspacesAndMasterData(): void {
    this.bookmarks = [
      {
        bookmarkId: 'bm-ffi-2026-fabric',
        username: 'exec.finance',
        name: 'FFI 2026 Fabric Baseline',
        isShared: true,
        stateJson: {
          company: 'FFI',
          include: { year: ['2026'], coverType: ['Fabric'] },
          exclude: { fiscalPeriod: ['09', '10', '11', '12'] },
        },
        createdAt: '2026-11-15T09:00:00Z',
        updatedAt: '2026-11-15T09:00:00Z',
      },
      {
        bookmarkId: 'bm-smi-power-motion',
        username: 'exec.finance',
        name: 'SMI Power & Leather Focus',
        isShared: true,
        stateJson: {
          company: 'SMI',
          include: { year: ['2026'], power: ['Yes'], coverType: ['Leather'] },
          exclude: {},
        },
        createdAt: '2026-11-22T14:20:00Z',
        updatedAt: '2026-11-22T14:20:00Z',
      },
    ];

    this.notes = [
      {
        noteId: 'note-sales-q4-review',
        sheetId: 'sales',
        panelId: 'main-visual',
        author: 'exec.finance',
        authorDisplayName: 'Sarah Chen (VP Finance)',
        content: 'Raymour & Flanigan 与 AFW 占 2026 年前五大客户主力，建议结合 Detach 冻结对比 SMI/FFI 两个公司走势。',
        stateJson: {
          company: 'ALL',
          include: { year: ['2026'] },
          exclude: {},
        },
        isShared: true,
        createdAt: '2026-11-28T09:15:00Z',
      },
      {
        noteId: 'note-open-late-check',
        sheetId: 'open-orders',
        panelId: 'open-grid',
        author: 'exec.finance',
        authorDisplayName: 'Sarah Chen (VP Finance)',
        content: '请注意标红的 Late / 负排产订单行，周例会前需确认交期与生产排产计划。',
        stateJson: {
          company: 'ALL',
          include: {},
          exclude: {},
        },
        isShared: true,
        createdAt: '2026-11-30T15:40:00Z',
      },
    ];

    this.masterFiscalCalendar = [
      { calDate: '2025-03-31', fiscalYear: '2025', fiscalQuarter: 'Q3', fiscalPeriod: '09', sourceTrack: 'MANWAHCRM_SYNC', updatedBy: 'SYSTEM_SYNC', updatedAt: '2026-11-01 02:00:00' },
      { calDate: '2025-04-01', fiscalYear: '2026', fiscalQuarter: 'Q1', fiscalPeriod: '01', sourceTrack: 'WEB_OVERRIDE', updatedBy: 'exec.finance', updatedAt: '2026-11-12 08:30:00' },
      { calDate: '2025-07-01', fiscalYear: '2026', fiscalQuarter: 'Q2', fiscalPeriod: '04', sourceTrack: 'MANWAHCRM_SYNC', updatedBy: 'SYSTEM_SYNC', updatedAt: '2026-11-01 02:00:00' },
      { calDate: '2025-10-01', fiscalYear: '2026', fiscalQuarter: 'Q3', fiscalPeriod: '07', sourceTrack: 'MANWAHCRM_SYNC', updatedBy: 'SYSTEM_SYNC', updatedAt: '2026-11-01 02:00:00' },
      { calDate: '2026-01-01', fiscalYear: '2026', fiscalQuarter: 'Q4', fiscalPeriod: '10', sourceTrack: 'MANWAHCRM_SYNC', updatedBy: 'SYSTEM_SYNC', updatedAt: '2026-11-01 02:00:00' },
      { calDate: '2026-04-01', fiscalYear: '2027', fiscalQuarter: 'Q1', fiscalPeriod: '01', sourceTrack: 'WEB_OVERRIDE', updatedBy: 'exec.finance', updatedAt: '2026-11-18 11:15:00' },
    ];

    this.masterSalesManagers = [
      { salesManagerId: 'MGR-01', salesManagerName: 'Al Matthews', region: 'East & Midwest', isActive: 1, sourceTrack: 'MANWAHCRM_SYNC', updatedBy: 'SYSTEM_SYNC', updatedAt: '2026-11-01 02:00:00' },
      { salesManagerId: 'MGR-02', salesManagerName: 'Phillip Gough', region: 'South & West', isActive: 1, sourceTrack: 'MANWAHCRM_SYNC', updatedBy: 'SYSTEM_SYNC', updatedAt: '2026-11-01 02:00:00' },
      { salesManagerId: 'MGR-03', salesManagerName: 'House Executive', region: 'National Accounts', isActive: 1, sourceTrack: 'WEB_OVERRIDE', updatedBy: 'exec.finance', updatedAt: '2026-11-20 10:00:00' },
    ];

    this.masterRepMappings = [
      { companyCode: 'FFI', salesRepCode: '367', salesRepName: 'Baker Harrington', salesManagerId: 'MGR-01', salesManagerName: 'Al Matthews', sourceTrack: 'MANWAHCRM_SYNC', updatedBy: 'SYSTEM_SYNC', updatedAt: '2026-11-01 02:00:00' },
      { companyCode: 'FFI', salesRepCode: '79', salesRepName: 'Brad Pyne', salesManagerId: 'MGR-01', salesManagerName: 'Al Matthews', sourceTrack: 'MANWAHCRM_SYNC', updatedBy: 'SYSTEM_SYNC', updatedAt: '2026-11-01 02:00:00' },
      { companyCode: 'FFI', salesRepCode: '510', salesRepName: 'Doug Parr', salesManagerId: 'MGR-02', salesManagerName: 'Phillip Gough', sourceTrack: 'WEB_OVERRIDE', updatedBy: 'exec.finance', updatedAt: '2026-11-25 16:40:00' },
      { companyCode: 'SMI', salesRepCode: '238', salesRepName: 'Hank Butler', salesManagerId: 'MGR-01', salesManagerName: 'Al Matthews', sourceTrack: 'WEB_OVERRIDE', updatedBy: 'exec.finance', updatedAt: '2026-11-25 16:42:00' },
      { companyCode: 'SMI', salesRepCode: '434', salesRepName: 'Ben Withers', salesManagerId: 'MGR-02', salesManagerName: 'Phillip Gough', sourceTrack: 'MANWAHCRM_SYNC', updatedBy: 'SYSTEM_SYNC', updatedAt: '2026-11-01 02:00:00' },
    ];
  }

  // 行级安全（RBAC）：按用户权限裁剪数据行
  getScopedSalesLines(user: BiUserContext): SalesLineRecord[] {
    return this.salesLines.filter((row) => {
      if (!user.allowedCompanies.includes(row.company)) return false;
      if (user.allowedSalesReps && !user.allowedSalesReps.includes(row.salesRep)) return false;
      return true;
    });
  }

  getScopedOpenOrders(user: BiUserContext): OpenOrderRecord[] {
    return this.openOrders.filter((row) => {
      if (!user.allowedCompanies.includes(row.company)) return false;
      if (user.allowedSalesReps && !user.allowedSalesReps.includes(row.salesRep)) return false;
      return true;
    });
  }

  getScopedInvoiceHeaders(user: BiUserContext): InvoiceHeaderRecord[] {
    return this.invoiceHeaders.filter((row) => {
      if (!user.allowedCompanies.includes(row.company)) return false;
      if (user.allowedSalesReps && !user.allowedSalesReps.includes(row.salesRep)) return false;
      return true;
    });
  }

  private getFieldValue(row: SalesLineRecord, dim: string): string {
    const val = (row as unknown as Record<string, unknown>)[dim];
    return val === undefined || val === null ? '' : String(val);
  }

  private getOpenFieldValue(row: OpenOrderRecord, dim: string): string {
    const val = (row as unknown as Record<string, unknown>)[dim];
    return val === undefined || val === null ? '' : String(val);
  }

  private static readonly OPEN_FILTERABLE_DIMS = new Set([
    'company', 'customer', 'customerGroup', 'salesRep', 'rsm',
    'productType', 'productSubType', 'styleGroup', 'collection',
    'style', 'coverType', 'coverSubType', 'covers', 'shipCity',
    'shipState', 'orderCode', 'power', 'powerPlus', 'socozi',
    'nextLevel', 'wirelessCharge',
  ]);

  filterSalesLines(rows: SalesLineRecord[], filters: FilterSpec, excludeDim?: string): SalesLineRecord[] {
    const filterCompany =
      filters.company && filters.company !== 'ALL' && excludeDim !== 'company'
        ? filters.company
        : null;

    const includeRules: Array<[string, Set<string>]> = [];
    if (filters.include) {
      for (const [dim, vals] of Object.entries(filters.include)) {
        if (dim === excludeDim || !vals || vals.length === 0) continue;
        includeRules.push([dim, new Set(vals)]);
      }
    }

    const excludeRules: Array<[string, Set<string>]> = [];
    if (filters.exclude) {
      for (const [dim, vals] of Object.entries(filters.exclude)) {
        if (dim === excludeDim || !vals || vals.length === 0) continue;
        excludeRules.push([dim, new Set(vals)]);
      }
    }

    const searchQuery = filters.searchText?.trim().toLowerCase() ?? '';
    if (!filterCompany && includeRules.length === 0 && excludeRules.length === 0 && !searchQuery) {
      return rows;
    }

    const out: SalesLineRecord[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (filterCompany && row.company !== filterCompany) continue;

      let matched = true;
      for (let j = 0; j < includeRules.length; j++) {
        const [dim, allowed] = includeRules[j];
        if (!allowed.has(this.getFieldValue(row, dim))) {
          matched = false;
          break;
        }
      }
      if (!matched) continue;

      for (let j = 0; j < excludeRules.length; j++) {
        const [dim, blocked] = excludeRules[j];
        if (blocked.has(this.getFieldValue(row, dim))) {
          matched = false;
          break;
        }
      }
      if (!matched) continue;

      if (searchQuery) {
        const hay = `${row.customer} ${row.salesRep} ${row.style} ${row.covers} ${row.invoiceNo} ${row.orderNo} ${row.customerPo}`.toLowerCase();
        if (!hay.includes(searchQuery)) continue;
      }

      out.push(row);
    }
    return out;
  }

  filterOpenOrders(rows: OpenOrderRecord[], filters: FilterSpec): OpenOrderRecord[] {
    const filterCompany =
      filters.company && filters.company !== 'ALL' ? filters.company : null;

    const includeRules: Array<[string, Set<string>]> = [];
    if (filters.include) {
      for (const [dim, vals] of Object.entries(filters.include)) {
        if (!BiDataEngine.OPEN_FILTERABLE_DIMS.has(dim) || !vals || vals.length === 0) continue;
        includeRules.push([dim, new Set(vals)]);
      }
    }

    const excludeRules: Array<[string, Set<string>]> = [];
    if (filters.exclude) {
      for (const [dim, vals] of Object.entries(filters.exclude)) {
        if (!BiDataEngine.OPEN_FILTERABLE_DIMS.has(dim) || !vals || vals.length === 0) continue;
        excludeRules.push([dim, new Set(vals)]);
      }
    }

    const searchQuery = filters.searchText?.trim().toLowerCase() ?? '';
    if (!filterCompany && includeRules.length === 0 && excludeRules.length === 0 && !searchQuery) {
      return rows;
    }

    const out: OpenOrderRecord[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (filterCompany && row.company !== filterCompany) continue;

      let matched = true;
      for (let j = 0; j < includeRules.length; j++) {
        const [dim, allowed] = includeRules[j];
        if (!allowed.has(this.getOpenFieldValue(row, dim))) {
          matched = false;
          break;
        }
      }
      if (!matched) continue;

      for (let j = 0; j < excludeRules.length; j++) {
        const [dim, blocked] = excludeRules[j];
        if (blocked.has(this.getOpenFieldValue(row, dim))) {
          matched = false;
          break;
        }
      }
      if (!matched) continue;

      if (searchQuery) {
        const hay = `${row.orderNo} ${row.customerPo} ${row.customer} ${row.salesRep} ${row.style} ${row.covers} ${row.shipCity} ${row.orderLineTag1} ${row.orderLineTag2}`.toLowerCase();
        if (!hay.includes(searchQuery)) continue;
      }

      out.push(row);
    }
    return out;
  }

  private static readonly CUBE_DIMS = new Set([
    'company',
    'year',
    'quarter',
    'month',
    'fiscalYear',
    'fiscalQuarter',
    'fiscalPeriod',
  ]);

  private canServeFromHistoryCube(
    input: {
      dimensions: string[];
      filters: FilterSpec;
      shipAndOpen?: boolean;
    },
    user: BiUserContext,
  ): boolean {
    if (this.historyMonthlyCube.length === 0) return false;
    if (user.allowedSalesReps !== null) return false;
    if (input.shipAndOpen) return false;
    if (input.filters.searchText && input.filters.searchText.trim().length > 0) return false;
    for (let i = 0; i < input.dimensions.length; i += 1) {
      if (!BiDataEngine.CUBE_DIMS.has(input.dimensions[i])) return false;
    }
    for (const [dim, vals] of Object.entries(input.filters.include ?? {})) {
      if (vals && vals.length > 0 && !BiDataEngine.CUBE_DIMS.has(dim)) return false;
    }
    for (const [dim, vals] of Object.entries(input.filters.exclude ?? {})) {
      if (vals && vals.length > 0 && !BiDataEngine.CUBE_DIMS.has(dim)) return false;
    }
    return true;
  }

  private runHistoryCubeAggregate(
    input: {
      dimensions: string[];
      filters: FilterSpec;
      limit?: number;
    },
    user: BiUserContext,
    strippedCostColumns: string[],
    sqlPreview: string,
  ): {
    engine: 'history-cube-cache';
    rows: Record<string, unknown>[];
    strippedCostColumns: string[];
    sqlPreview: string;
    totalRows: number;
  } {
    const allowedCompanies = new Set(user.allowedCompanies);
    const filterCompany =
      input.filters.company && input.filters.company !== 'ALL' ? input.filters.company : null;

    const includeRules: Array<[keyof HistoryMonthlyCubeRow, Set<string>]> = [];
    for (const [dim, vals] of Object.entries(input.filters.include ?? {})) {
      if (vals && vals.length > 0) {
        includeRules.push([dim as keyof HistoryMonthlyCubeRow, new Set(vals)]);
      }
    }
    const excludeRules: Array<[keyof HistoryMonthlyCubeRow, Set<string>]> = [];
    for (const [dim, vals] of Object.entries(input.filters.exclude ?? {})) {
      if (vals && vals.length > 0) {
        excludeRules.push([dim as keyof HistoryMonthlyCubeRow, new Set(vals)]);
      }
    }

    type CubeBucket = {
      dims: Record<string, string>;
      shipQty: number;
      shipDollars: number;
      grossSales: number;
      shipSeats: number;
      totalCost: number;
      grossMarginAmt: number;
    };
    const buckets = new Map<string, CubeBucket>();

    for (let i = 0; i < this.historyMonthlyCube.length; i += 1) {
      const row = this.historyMonthlyCube[i];
      if (!allowedCompanies.has(row.company)) continue;
      if (filterCompany && row.company !== filterCompany) continue;

      let ok = true;
      for (let j = 0; j < includeRules.length; j += 1) {
        const [dim, allowed] = includeRules[j];
        if (!allowed.has(String(row[dim] ?? ''))) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      for (let j = 0; j < excludeRules.length; j += 1) {
        const [dim, blocked] = excludeRules[j];
        if (blocked.has(String(row[dim] ?? ''))) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      const dimObj: Record<string, string> = {};
      let key = '';
      for (let d = 0; d < input.dimensions.length; d += 1) {
        const dimKey = input.dimensions[d];
        const val = String(row[dimKey as keyof HistoryMonthlyCubeRow] ?? '');
        dimObj[dimKey] = val;
        key += (d > 0 ? '\u0001' : '') + val;
      }

      let b = buckets.get(key);
      if (!b) {
        b = {
          dims: dimObj,
          shipQty: 0,
          shipDollars: 0,
          grossSales: 0,
          shipSeats: 0,
          totalCost: 0,
          grossMarginAmt: 0,
        };
        buckets.set(key, b);
      }
      b.shipQty += row.shipQty;
      b.shipDollars += row.netSaleAmt;
      b.grossSales += row.grossSales;
      b.shipSeats += row.shippedSeats;
      b.totalCost += row.totalCost;
      b.grossMarginAmt += row.grossMarginAmt;
    }

    const resultRows: Record<string, unknown>[] = [];
    for (const b of buckets.values()) {
      const out: Record<string, unknown> = {
        ...b.dims,
        shipQty: b.shipQty,
        shipDollars: Math.round(b.shipDollars * 100) / 100,
        grossSales: Math.round(b.grossSales * 100) / 100,
        shipSeats: Math.round(b.shipSeats * 100) / 100,
        aup: b.shipQty !== 0 ? Math.round((b.shipDollars / b.shipQty) * 100) / 100 : 0,
      };
      if (user.canViewCost) {
        out.totalCost = Math.round(b.totalCost * 100) / 100;
        out.grossMarginAmt = Math.round(b.grossMarginAmt * 100) / 100;
        out.grossMarginPct =
          b.shipDollars !== 0
            ? Math.round((b.grossMarginAmt / b.shipDollars) * 10000) / 100
            : 0;
      }
      resultRows.push(out);
    }

    resultRows.sort((a, b) => Number(b.shipDollars ?? 0) - Number(a.shipDollars ?? 0));
    const limit = Math.min(Math.max(input.limit ?? 500, 1), 10000);
    return {
      engine: 'history-cube-cache',
      rows: resultRows.slice(0, limit),
      strippedCostColumns,
      sqlPreview,
      totalRows: resultRows.length,
    };
  }

  async runAggregateQuery(
    input: {
      dimensions: string[];
      metrics: string[];
      filters: FilterSpec;
      shipAndOpen?: boolean;
      limit?: number;
    },
    user: BiUserContext,
  ): Promise<{
    engine:
      | 'hana'
      | 'history-cube-cache'
      | 'hana-snapshot-fallback'
      | 'preview-mirror'
      | 'preview-mirror-fallback';
    degraded?: boolean;
    fallbackReason?: string;
    rows: Record<string, unknown>[];
    strippedCostColumns: string[];
    sqlPreview: string;
    totalRows: number;
  }> {
    const built = buildParameterizedAggregateSql(input, user);

    // 贪心零压快路径：纯公司/时间维度全历史汇总直接命中 ~240 行预聚合立方，0ms 响应且 0 次 HANA 查询
    if (this.canServeFromHistoryCube(input, user)) {
      return this.runHistoryCubeAggregate(input, user, built.strippedCostColumns, built.sql);
    }

    let fallbackReason: string | undefined;

    if (hanaPool.isLiveHanaReady()) {
      const hanaState = hanaPool.getStatus();
      if (hanaState.circuitState === 'OPEN' && env.HANA_FALLBACK_TO_SNAPSHOT_BOOL) {
        // 熔断保护期间直接走本地落盘快照兜底，不再撞击崩溃中的 HANA
        fallbackReason = hanaState.message;
        this.recordFallbackServe();
      } else {
        try {
          const liveRows = await hanaPool.queryRead<Record<string, unknown>>(
            built.sql,
            built.params,
          );
          const safeRows = stripCostFieldsFromRows(liveRows, user.canViewCost);

          // 将 HANA 返回的大写 SQL 列名统一映射回前端 camelCase 字段键（同时兼容原始列名）
          const colToCamel = new Map<string, string>();
          for (const [dimKey, def] of Object.entries(DIMENSION_ALLOWLIST)) {
            colToCamel.set(def.lineCol.toUpperCase(), dimKey);
            if (def.openCol) colToCamel.set(def.openCol.toUpperCase(), dimKey);
          }
          for (const [metricKey, def] of Object.entries(METRIC_ALLOWLIST)) {
            colToCamel.set(def.alias.toUpperCase(), metricKey);
          }

          const normalizedRows = safeRows.map((row) => {
            const mapped: Record<string, unknown> = {};
            for (const [col, val] of Object.entries(row)) {
              const camelKey = colToCamel.get(col.toUpperCase()) ?? col;
              mapped[camelKey] = val;
            }
            return mapped;
          });

          return {
            engine: 'hana',
            rows: normalizedRows,
            strippedCostColumns: built.strippedCostColumns,
            sqlPreview: built.sql,
            totalRows: normalizedRows.length,
          };
        } catch (err) {
          if (!env.HANA_FALLBACK_TO_SNAPSHOT_BOOL) {
            throw err;
          }
          // 崩库/超时兜底：自动降级为本地落盘快照聚合，确保业务看板不断服
          fallbackReason = err instanceof Error ? err.message : String(err);
          this.recordFallbackServe();
        }
      }
    }

    // 本地内存 / HANA 落盘快照聚合执行引擎（100% 一致的 RBAC 与聚合口径）
    const scopedSales = this.filterSalesLines(this.getScopedSalesLines(user), input.filters);
    const scopedOpen = input.shipAndOpen
      ? this.filterOpenOrders(this.getScopedOpenOrders(user), input.filters)
      : [];

    type Bucket = {
      dims: Record<string, string>;
      shipQty: number;
      shipDollars: number;
      grossSales: number;
      shipSeats: number;
      totalCost: number;
      grossMarginAmt: number;
      openQty: number;
      openDollars: number;
      openSeats: number;
    };

    const buckets = new Map<string, Bucket>();
    const makeKey = (obj: Record<string, string>) =>
      input.dimensions.map((d) => obj[d] ?? '').join('\u0001');

    for (const row of scopedSales) {
      const dimObj: Record<string, string> = {};
      for (const d of input.dimensions) {
        dimObj[d] = this.getFieldValue(row, d);
      }
      const key = makeKey(dimObj);
      let b = buckets.get(key);
      if (!b) {
        b = {
          dims: dimObj,
          shipQty: 0,
          shipDollars: 0,
          grossSales: 0,
          shipSeats: 0,
          totalCost: 0,
          grossMarginAmt: 0,
          openQty: 0,
          openDollars: 0,
          openSeats: 0,
        };
        buckets.set(key, b);
      }
      b.shipQty += row.qtyShipped;
      b.shipDollars += row.netSaleAmt;
      b.grossSales += row.grossSales;
      b.shipSeats += row.shippedSeats;
      b.totalCost += row.totalCost;
      b.grossMarginAmt += row.grossMarginAmt;
    }

    if (input.shipAndOpen) {
      for (const row of scopedOpen) {
        const dimObj: Record<string, string> = {};
        for (const d of input.dimensions) {
          dimObj[d] = this.getOpenFieldValue(row, d);
        }
        const key = makeKey(dimObj);
        let b = buckets.get(key);
        if (!b) {
          b = {
            dims: dimObj,
            shipQty: 0,
            shipDollars: 0,
            grossSales: 0,
            shipSeats: 0,
            totalCost: 0,
            grossMarginAmt: 0,
            openQty: 0,
            openDollars: 0,
            openSeats: 0,
          };
          buckets.set(key, b);
        }
        b.openQty += row.openQty;
        b.openDollars += row.openDollars;
        b.openSeats += row.seats;
      }
    }

    const resultRows: Record<string, unknown>[] = [];
    for (const b of buckets.values()) {
      const out: Record<string, unknown> = {
        ...b.dims,
        shipQty: b.shipQty,
        shipDollars: Math.round(b.shipDollars * 100) / 100,
        grossSales: Math.round(b.grossSales * 100) / 100,
        shipSeats: Math.round(b.shipSeats * 100) / 100,
        aup: b.shipQty !== 0 ? Math.round((b.shipDollars / b.shipQty) * 100) / 100 : 0,
        openQty: b.openQty,
        openDollars: Math.round(b.openDollars * 100) / 100,
        openSeats: Math.round(b.openSeats * 100) / 100,
      };
      if (user.canViewCost) {
        out.totalCost = Math.round(b.totalCost * 100) / 100;
        out.grossMarginAmt = Math.round(b.grossMarginAmt * 100) / 100;
        out.grossMarginPct =
          b.shipDollars !== 0
            ? Math.round((b.grossMarginAmt / b.shipDollars) * 10000) / 100
            : 0;
      }
      resultRows.push(out);
    }

    resultRows.sort((a, b) => Number(b.shipDollars ?? 0) - Number(a.shipDollars ?? 0));
    const limit = Math.min(Math.max(input.limit ?? 500, 1), 10000);

    const resolvedEngine = fallbackReason
      ? this.dataOrigin === 'hana-snapshot'
        ? 'hana-snapshot-fallback'
        : 'preview-mirror-fallback'
      : this.dataOrigin === 'hana-snapshot'
        ? 'hana-snapshot-fallback'
        : 'preview-mirror';

    return {
      engine: resolvedEngine,
      ...(fallbackReason ? { degraded: true, fallbackReason } : {}),
      rows: resultRows.slice(0, limit),
      strippedCostColumns: built.strippedCostColumns,
      sqlPreview: built.sql,
      totalRows: resultRows.length,
    };
  }

  // 批量绿-白-灰关联计算（单次 O(N) 扫描返回全部可见维度的 possible 集合）
  computeAssociativeStates(
    dimensions: string[],
    filters: FilterSpec,
    user: BiUserContext,
  ): Record<string, { allValues: string[]; possibleValues: string[] }> {
    const scoped = this.getScopedSalesLines(user);
    const out: Record<string, { allValues: string[]; possibleValues: string[] }> = {};
    if (dimensions.length === 0) return out;

    const allSets = dimensions.map(() => new Set<string>());
    const possibleSets = dimensions.map(() => new Set<string>());
    const explicitExcludeSets = dimensions.map((dim) => {
      const vals = filters.exclude?.[dim];
      return vals && vals.length > 0 ? new Set(vals) : null;
    });
    const dimIndexMap = new Map<string, number>();
    for (let i = 0; i < dimensions.length; i++) {
      dimIndexMap.set(dimensions[i], i);
    }

    // Group active filter constraints by dimension so a single pass evaluates every dimension
    const activeFilterMap = new Map<string, { inc?: Set<string>; exc?: Set<string> }>();
    if (filters.company && filters.company !== 'ALL') {
      activeFilterMap.set('company', { inc: new Set([filters.company]) });
    }
    if (filters.include) {
      for (const [dim, vals] of Object.entries(filters.include)) {
        if (!vals || vals.length === 0) continue;
        const entry = activeFilterMap.get(dim) ?? {};
        entry.inc = new Set(vals);
        activeFilterMap.set(dim, entry);
      }
    }
    if (filters.exclude) {
      for (const [dim, vals] of Object.entries(filters.exclude)) {
        if (!vals || vals.length === 0) continue;
        const entry = activeFilterMap.get(dim) ?? {};
        entry.exc = new Set(vals);
        activeFilterMap.set(dim, entry);
      }
    }

    const activeFilters = Array.from(activeFilterMap.entries());
    const searchQuery = filters.searchText?.trim().toLowerCase() ?? '';
    const dimCount = dimensions.length;
    const rowVals = new Array<string>(dimCount);

    for (let rIdx = 0; rIdx < scoped.length; rIdx++) {
      const row = scoped[rIdx];
      for (let dIdx = 0; dIdx < dimCount; dIdx++) {
        const val = this.getFieldValue(row, dimensions[dIdx]);
        rowVals[dIdx] = val;
        if (val) allSets[dIdx].add(val);
      }

      if (searchQuery) {
        const hay = `${row.customer} ${row.salesRep} ${row.style} ${row.covers} ${row.invoiceNo} ${row.orderNo} ${row.customerPo}`.toLowerCase();
        if (!hay.includes(searchQuery)) continue;
      }

      let failCount = 0;
      let soleFailedDim = '';
      for (let fIdx = 0; fIdx < activeFilters.length; fIdx++) {
        const [fDim, rule] = activeFilters[fIdx];
        const fVal = fDim === 'company' ? row.company : this.getFieldValue(row, fDim);
        const failed =
          (rule.inc !== undefined && !rule.inc.has(fVal)) ||
          (rule.exc !== undefined && rule.exc.has(fVal));
        if (failed) {
          failCount++;
          if (failCount === 1) {
            soleFailedDim = fDim;
          } else {
            break;
          }
        }
      }

      if (failCount === 0) {
        for (let dIdx = 0; dIdx < dimCount; dIdx++) {
          const val = rowVals[dIdx];
          if (val && !explicitExcludeSets[dIdx]?.has(val)) {
            possibleSets[dIdx].add(val);
          }
        }
      } else if (failCount === 1) {
        const dIdx = dimIndexMap.get(soleFailedDim);
        if (dIdx !== undefined) {
          const val = rowVals[dIdx];
          if (val && !explicitExcludeSets[dIdx]?.has(val)) {
            possibleSets[dIdx].add(val);
          }
        }
      }
    }

    for (let dIdx = 0; dIdx < dimCount; dIdx++) {
      out[dimensions[dIdx]] = {
        allValues: Array.from(allSets[dIdx]).sort(),
        possibleValues: Array.from(possibleSets[dIdx]).sort(),
      };
    }

    return out;
  }

  // 返回用于前端内存加速引擎的脱敏行（严格在服务端剔除成本列）
  getUserSliceDataset(user: BiUserContext, dataset: 'sales_line_3y' | 'sales_hdr_3y' | 'open_orders') {
    if (dataset === 'sales_line_3y') {
      const rows = this.getScopedSalesLines(user).filter((r) =>
        this.sliceWindowYears.includes(r.year),
      );
      if (user.canViewCost) return rows;
      return rows.map(
        ({
          materialCost: _mc,
          laborCost: _lc,
          otherCost: _oc,
          sgaCost: _sc,
          totalCost: _tc,
          grossMarginAmt: _gm,
          ...safe
        }) => safe,
      );
    }

    if (dataset === 'sales_hdr_3y') {
      const rows = this.getScopedInvoiceHeaders(user).filter((r) =>
        this.sliceWindowYears.includes(String(r.invoiceYear)),
      );
      if (user.canViewCost) return rows;
      return rows.map(
        ({ detailTotalCost: _tc, detailGrossMarginAmt: _gm, ...safe }) => safe,
      );
    }

    return this.getScopedOpenOrders(user);
  }
}

export const biDataEngine = new BiDataEngine();
