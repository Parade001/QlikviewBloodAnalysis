export type RoleId = 'overview' | 'pm' | 'dba' | 'dev' | 'analyst';

export interface DeliverableMeta {
  id: string;
  roleId: RoleId;
  roleLabel: string;
  title: string;
  shortTitle: string;
  filePath: string;
  summary: string;
  diagramCount: number;
  highlightTag: string;
}

export interface InvoiceBenchmarkRow {
  year: number;
  detailRows: number | null;
  headerInvoices: number;
  orphanHeaders: number | null;
  qtyShipped: number | null;
  grossSales: number | null;
  orderDiscountAmt: number | null;
  detailNetSaleAmt: number | null;
  totalCost: number | null;
  grossMarginAmt: number | null;
  grossMarginPct: number | null;
  trueHeaderNetSales: number;
  fuelSurcharge: number;
  naiveJoinInflatedHeaderNet: number | null;
  fanOutMultiplier: number | null;
  note?: string;
}

export interface OpenOrderBenchmarkRow {
  companyCode: 'SMI' | 'FFI';
  companyName: string;
  rowCount: number;
  distinctOrders: number;
  distinctCustomers: number;
  openDollars: number;
  qtyOpen: number;
  qtyComplete: number;
  qtyScheduled: number;
  anomalyNote: string;
}

export interface MissingAssetItem {
  id: string;
  priority: 'P0' | 'P1';
  assetName: string;
  sourcePath: string;
  impact: string;
  owner: string;
  targetDay: string;
}

export interface SchemaMapItem {
  id: string;
  title: string;
  subtitle: string;
  src: string;
}

export const ROLES: Array<{ id: RoleId; label: string; subtitle: string }> = [
  { id: 'overview', label: '交付总览', subtitle: '全局导航与审计发现' },
  { id: 'pm', label: '01 项目经理', subtitle: '立项评估 · 风险 · 推理图' },
  { id: 'dba', label: '02 DBA 架构师', subtitle: '架构 · ER血缘 · 宽表SQL' },
  { id: 'dev', label: '03 高级程序员', subtitle: '帆软标准手册 · ETL转译' },
  { id: 'analyst', label: '04 数据分析师', subtitle: '业务口径 · 字段映射 · 对账' },
];

export const DELIVERABLE_CATALOG: DeliverableMeta[] = [
  {
    id: 'readme-overview',
    roleId: 'overview',
    roleLabel: '交付总览',
    title: 'QlikView 平替迁移至帆软 — 四角色全景交付总览',
    shortTitle: '四角色全景交付总览',
    filePath: 'README_QlikView迁帆软交付总览.md',
    summary: '项目全景目录、6大核心逆向审计发现与团队协同执行顺序',
    diagramCount: 1,
    highlightTag: '执行路线图',
  },
  {
    id: 'readme-p0-strategy',
    roleId: 'overview',
    roleLabel: '交付总览',
    title: '源 CSV/XLS 全量增量策略、HANA 加载机制与 3 份 P0 Excel 双轨建表评估',
    shortTitle: '全量增量策略与双轨建表评估',
    filePath: 'README_P0手工表与数据加载策略全景分析.md',
    summary: 'QlikView 全量/按年伪增量全景、HANA 分区增量逻辑诊断、3 份 XLS 审计与 14→17 表双轨改造草案',
    diagramCount: 2,
    highlightTag: '双轨评估草案',
  },
  {
    id: 'code-view-audit',
    roleId: 'overview',
    roleLabel: '交付总览',
    title: '版本提交审核差异台账（供人工二次审核）',
    shortTitle: '审核差异台账（人工复核）',
    filePath: '审核差异.md',
    summary: '由根目录 code-view Skill 自动生成的跨版本文件增删、行级变更统计与关键 diff 审核记录',
    diagramCount: 0,
    highlightTag: '人工审核台账',
  },
  {
    id: 'code-view-skill',
    roleId: 'overview',
    roleLabel: '交付总览',
    title: 'code-view Agent Skill 规范与 Git 钩子使用说明',
    shortTitle: 'code-view Skill 治理规范',
    filePath: 'skills/code-view/SKILL.md',
    summary: '项目根目录强制版本差异审计规范、record-review-diff.mjs 与 .githooks/pre-commit 落地说明',
    diagramCount: 0,
    highlightTag: 'Agent Skill',
  },
  {
    id: 'pm-01',
    roleId: 'pm',
    roleLabel: '01 项目经理',
    title: '迁移评估与立项方案',
    shortTitle: '01 迁移评估与立项方案',
    filePath: '01_项目经理/01_迁移评估与立项方案.md',
    summary: '可行性评估、MANWAHCRM 14 表就绪盘点、剩余 4 项待补清单、实施甘特图与 TOP 9 风险登记册',
    diagramCount: 1,
    highlightTag: 'WBS & 资产盘点',
  },
  {
    id: 'pm-02',
    roleId: 'pm',
    roleLabel: '01 项目经理',
    title: '完整业务与技术迁移推理图',
    shortTitle: '02 完整业务与技术推理图',
    filePath: '01_项目经理/02_完整业务与技术迁移推理图.md',
    summary: '从原始脚本与 Full_map.png 到 MANWAHCRM 14 表直连 HANA 宽表及 6 套 CPT 交付的 5 条因果推理链',
    diagramCount: 5,
    highlightTag: '5张推理图',
  },
  {
    id: 'dba-01',
    roleId: 'dba',
    roleLabel: '02 DBA 架构师',
    title: '总体迁移架构图与数仓分层设计',
    shortTitle: '01 总体迁移架构与分层',
    filePath: '02_DBA架构师/01_总体迁移架构图与数仓分层设计.md',
    summary: 'As-Is vs MANWAHCRM->ODS.V_SRC_*->DW->SEC->ADS 五层列存架构、NSE 冷热分区与单账号 RBAC',
    diagramCount: 2,
    highlightTag: 'MANWAHCRM 架构',
  },
  {
    id: 'dba-02',
    roleId: 'dba',
    roleLabel: '02 DBA 架构师',
    title: '完整 ER 图与 QVW 血缘表关系图',
    shortTitle: '02 ER图与QVW血缘图',
    filePath: '02_DBA架构师/02_完整ER图与QVW血缘表关系图.md',
    summary: '原 13 表 LinkTable ER 图、MANWAHCRM 14 表端到端血缘图、SAP HANA 列存物理 ER 图',
    diagramCount: 3,
    highlightTag: 'HANA 列存 ER',
  },
  {
    id: 'dba-03',
    roleId: 'dba',
    roleLabel: '02 DBA 架构师',
    title: '数仓建表 DDL 与帆软宽表查询 SQL 交付包',
    shortTitle: '03 HANA DDL与6张宽表SQL',
    filePath: '02_DBA架构师/03_数仓建表DDL与帆软宽表查询SQL交付包.md',
    summary: '直连 MANWAHCRM 14 表的 ODS.V_SRC_* 适配视图、DW/SEC 建表、SP_RUN_DAILY_ETL 与 6 张 ADS.V_FR_* 宽表',
    diagramCount: 0,
    highlightTag: '14表适配 + 6宽表',
  },
  {
    id: 'dba-04',
    roleId: 'dba',
    roleLabel: '02 DBA 架构师',
    title: 'SAP HANA 数据库完整运行操作手册（基于 14 表实表结构）',
    shortTitle: '04 HANA完整运行操作手册',
    filePath: '02_DBA架构师/SAP_HANA可执行数据库运行脚本包/README_SAP_HANA数据库完整运行操作手册.md',
    summary: '6项实表字段修正清单、00~05六步脚本执行顺序、hdbsql批处理与Java每日T+1触发闭环',
    diagramCount: 1,
    highlightTag: '6步运行手册',
  },
  {
    id: 'dev-01',
    roleId: 'dev',
    roleLabel: '03 高级程序员',
    title: '帆软（FineReport）标准模板化开发手册',
    shortTitle: '01 帆软标准模板化开发手册',
    filePath: '03_高级程序员/01_帆软标准模板化开发手册.md',
    summary: 'SAP HANA ngdbc.jar 配置、6 套 CPT 模板防注入参数 SQL、加权毛利公式与 $fine_username 控权',
    diagramCount: 0,
    highlightTag: 'ngdbc + 6套CPT',
  },
  {
    id: 'dev-02',
    roleId: 'dev',
    roleLabel: '03 高级程序员',
    title: 'QlikView 脚本转 SQL 与 ETL 落地开发指南',
    shortTitle: '02 QV转SQLScript与编排',
    filePath: '03_高级程序员/02_QlikView脚本转SQL与ETL落地开发指南.md',
    summary: '12类 QlikView 语法 HANA SQLScript 对照、Java 写入 MANWAHCRM 后触发 DW.SP_RUN_DAILY_ETL 与历史导出',
    diagramCount: 0,
    highlightTag: 'SP_RUN_DAILY_ETL',
  },
  {
    id: 'dev-03',
    roleId: 'dev',
    roleLabel: '03 高级程序员',
    title: '帆软 CPT 报表工程包部署与 HANA 空白连接填入指南',
    shortTitle: '03 CPT部署与HANA连接指南',
    filePath: '03_高级程序员/帆软CPT报表工程包/README_CPT部署与HANA连接填入指南.md',
    summary: '6 套 .cpt 模板与空白 datasource.xml 的 5 分钟导入步骤、参数测试核验与权限上线清单',
    diagramCount: 0,
    highlightTag: 'CPT 部署指南',
  },
  {
    id: 'analyst-01',
    roleId: 'analyst',
    roleLabel: '04 数据分析师',
    title: '家具制造业务手册与指标口径说明书',
    shortTitle: '01 家具业务与指标口径',
    filePath: '04_数据分析师/01_家具制造业务手册与指标口径说明书.md',
    summary: 'SMI/FFI 双品牌 O2C 业务流、CustomerGroupSFI 规则、ADS.V_FR_* 全套 KPI 口径与异常处置政策',
    diagramCount: 1,
    highlightTag: 'O2C & KPI口径',
  },
  {
    id: 'analyst-02',
    roleId: 'analyst',
    roleLabel: '04 数据分析师',
    title: '全量字段映射字典与黄金对账验收手册',
    shortTitle: '02 字段映射与黄金对账',
    filePath: '04_数据分析师/02_全量字段映射字典与黄金对账验收手册.md',
    summary: 'MANWAHCRM->DW->ADS 逐字段映射字典、2022-2026 黄金基准与 UAT-00~05 SAP HANA 对账 SQL',
    diagramCount: 0,
    highlightTag: 'UAT-00~05 对账',
  },
];

export const FFI_INVOICE_BENCHMARKS: InvoiceBenchmarkRow[] = [
  {
    year: 2022,
    detailRows: 63820,
    headerInvoices: 13029,
    orphanHeaders: 69,
    qtyShipped: 319348,
    grossSales: 97680084.88,
    orderDiscountAmt: 844476.9,
    detailNetSaleAmt: 96835607.99,
    totalCost: 84993014.74,
    grossMarginAmt: 11842593.25,
    grossMarginPct: 0.1223,
    trueHeaderNetSales: 100425154.38,
    fuelSurcharge: 93906.7,
    naiveJoinInflatedHeaderNet: 982207895.82,
    fanOutMultiplier: 9.78,
  },
  {
    year: 2023,
    detailRows: null,
    headerInvoices: 16582,
    orphanHeaders: null,
    qtyShipped: null,
    grossSales: null,
    orderDiscountAmt: null,
    detailNetSaleAmt: null,
    totalCost: null,
    grossMarginAmt: null,
    grossMarginPct: null,
    trueHeaderNetSales: 118314011.82,
    fuelSurcharge: 2403.0,
    naiveJoinInflatedHeaderNet: null,
    fanOutMultiplier: null,
    note: '仓库缺 FFI_InvoiceDetail2023.csv，待从 10.1.1.56 补提',
  },
  {
    year: 2024,
    detailRows: 61551,
    headerInvoices: 17350,
    orphanHeaders: 125,
    qtyShipped: 375478,
    grossSales: 99975023.64,
    orderDiscountAmt: 942948.69,
    detailNetSaleAmt: 99032074.95,
    totalCost: 90638247.68,
    grossMarginAmt: 8393827.27,
    grossMarginPct: 0.0848,
    trueHeaderNetSales: 100518362.14,
    fuelSurcharge: 1980.6,
    naiveJoinInflatedHeaderNet: 590164355.35,
    fanOutMultiplier: 5.87,
  },
  {
    year: 2025,
    detailRows: 57158,
    headerInvoices: 16037,
    orphanHeaders: 54,
    qtyShipped: 275103,
    grossSales: 69555674.78,
    orderDiscountAmt: 1065816.09,
    detailNetSaleAmt: 68489858.69,
    totalCost: 65206311.45,
    grossMarginAmt: 3283547.24,
    grossMarginPct: 0.0479,
    trueHeaderNetSales: 70083872.34,
    fuelSurcharge: 0.0,
    naiveJoinInflatedHeaderNet: 485168606.41,
    fanOutMultiplier: 6.92,
  },
  {
    year: 2026,
    detailRows: 33142,
    headerInvoices: 9391,
    orphanHeaders: 111,
    qtyShipped: 167985,
    grossSales: 40767898.54,
    orderDiscountAmt: 485182.68,
    detailNetSaleAmt: 40282715.86,
    totalCost: 39253176.32,
    grossMarginAmt: 1029539.54,
    grossMarginPct: 0.0256,
    trueHeaderNetSales: 41169219.73,
    fuelSurcharge: 0.0,
    naiveJoinInflatedHeaderNet: 262315208.99,
    fanOutMultiplier: 6.37,
    note: '数据快照截至 2026-08-29',
  },
];

export const OPEN_ORDERS_BENCHMARKS: OpenOrderBenchmarkRow[] = [
  {
    companyCode: 'SMI',
    companyName: 'Southern Motion Inc.',
    rowCount: 13325,
    distinctOrders: 5187,
    distinctCustomers: 579,
    openDollars: 12358327.5,
    qtyOpen: 25958,
    qtyComplete: 5864,
    qtyScheduled: 17216,
    anomalyNote: 'Late=yes 2,262行 · QS/qs混用 1,399行 · 16组分批排产拆分 · 异常日期 2066-03-02',
  },
  {
    companyCode: 'FFI',
    companyName: 'Fusion Furniture Inc.',
    rowCount: 9066,
    distinctOrders: 2507,
    distinctCustomers: 391,
    openDollars: 9566519.76,
    qtyOpen: 45639,
    qtyComplete: 10947,
    qtyScheduled: 34418,
    anomalyNote: 'QtyScheduled < 0 异常 20行 · Late/STK/SchedStatus 源表全空',
  },
];

export interface ManwahTableItem {
  tableName: string;
  domain: 'SMI' | 'FFI';
  adapterView: string;
  roleDesc: string;
}

export const MANWAHCRM_READY_TABLES: ManwahTableItem[] = [
  { tableName: 'BOLCODES', domain: 'SMI', adapterView: 'ODS.V_SRC_BOLCODES', roleDesc: '物流承运/发运方式代码' },
  { tableName: 'CUSTOMERS', domain: 'SMI', adapterView: 'ODS.V_SRC_SMI_CUSTOMER', roleDesc: 'SMI 客户主数据 (SFI 母映射源)' },
  { tableName: 'SALESREPS', domain: 'SMI', adapterView: 'ODS.V_SRC_SMI_SALES_REP', roleDesc: 'SMI 业务员主数据' },
  { tableName: 'STYLES', domain: 'SMI', adapterView: 'ODS.V_SRC_SMI_STYLE', roleDesc: 'SMI 款式与体积维表' },
  { tableName: 'INVOICEHEADER', domain: 'SMI', adapterView: 'ODS.V_SRC_SMI_INVOICE_HEADER', roleDesc: 'SMI 发票抬头事实源' },
  { tableName: 'INVOICEDETAIL', domain: 'SMI', adapterView: 'ODS.V_SRC_SMI_INVOICE_DETAIL', roleDesc: 'SMI 发票明细行事实源' },
  { tableName: 'OPENORDERS', domain: 'SMI', adapterView: 'ODS.V_SRC_SMI_OPEN_ORDERS', roleDesc: 'SMI 在手未结订单快照' },
  { tableName: 'FFI_CATEGORY', domain: 'FFI', adapterView: 'ODS.V_SRC_FFI_CATEGORY', roleDesc: 'FFI 产品大类与费率维表' },
  { tableName: 'FFI_CUSTOMER', domain: 'FFI', adapterView: 'ODS.V_SRC_FFI_CUSTOMER', roleDesc: 'FFI 客户主数据 (含 SACustomerCode)' },
  { tableName: 'FFI_SALESREP', domain: 'FFI', adapterView: 'ODS.V_SRC_FFI_SALES_REP', roleDesc: 'FFI 业务员主数据' },
  { tableName: 'FFI_STYLE', domain: 'FFI', adapterView: 'ODS.V_SRC_FFI_STYLE', roleDesc: 'FFI 款式系列映射 (需去重)' },
  { tableName: 'FFI_INVOICEHEADER', domain: 'FFI', adapterView: 'ODS.V_SRC_FFI_INVOICE_HEADER', roleDesc: 'FFI 发票抬头事实源' },
  { tableName: 'FFI_INVOICEDETAIL', domain: 'FFI', adapterView: 'ODS.V_SRC_FFI_INVOICE_DETAIL', roleDesc: 'FFI 发票明细行事实源' },
  { tableName: 'FFI_OPENORDERS', domain: 'FFI', adapterView: 'ODS.V_SRC_FFI_OPEN_ORDERS', roleDesc: 'FFI 在手未结订单快照' },
];

export const MISSING_ASSETS: MissingAssetItem[] = [
  {
    id: 'ma-2',
    priority: 'P0',
    assetName: '3份手工维护 Excel 维表（源文件已补齐，待评审双轨建表方案）',
    sourcePath: '0831_Origin_Qlikview_Qvw(面向开发)/FiscalCalendar.xls & SalesManagers*.xls',
    impact: '已实测发现 FFI-510/SMI-238 重复主键、FY2026 4月财年切换与 Q1/FQ1 冲突，待评审 14→17 表双轨 SQL 改造草案',
    owner: 'DBA + Java 后端 + 业务',
    targetDay: 'W1-D2',
  },
  {
    id: 'ma-3',
    priority: 'P0',
    assetName: '权限映射源表 (Authorization & TABACCESS)',
    sourcePath: '10.1.1.56 安全配置源表 -> SEC.USER_CUSTOMER_AUTH / USER_TAB_ACCESS',
    impact: '决定帆软 4 页签访问控制与 $fine_username 行级客户数据隔离',
    owner: '客户 IT 管理员',
    targetDay: 'W1-D2',
  },
  {
    id: 'ma-5',
    priority: 'P0',
    assetName: '核验 MANWAHCRM 2023 FFI 明细与 2008-2018 历史年份数据完整度',
    sourcePath: 'SAP HANA: MANWAHCRM.FFI_INVOICEDETAIL / INVOICEDETAIL 按年 GROUP BY',
    impact: '确认 2023 FFI 明细与历史冷归档是否已由 Java 导入，如有缺口则从历史 QVD 补灌',
    owner: 'Java 后端 + DBA',
    targetDay: 'W1-D2',
  },
  {
    id: 'ma-1',
    priority: 'P1',
    assetName: 'Southern Motion v3.qvw 前端公式与 4 页签年度汇总截图基准',
    sourcePath: '10.1.1.56: ...\\Production\\Presentation\\Southern Motion v3.qvw',
    impact: '复核 Set Analysis 边缘口径并作为财务 UAT 最终视觉与数据基准',
    owner: '客户运维 + 数据分析师',
    targetDay: 'W1-D3',
  },
];

export const QLIKVIEW_SCHEMA_MAPS: SchemaMapItem[] = [
  {
    id: 'full-map',
    title: 'Southern Motion v3.qvw 展示层全景模型 (Full_map.png)',
    subtitle: '13 表 LinkTable 核心架构 + Authorization + TABACCESS + MetricsOptions',
    src: '/0831_Origin_Qlikview_Qvw(面向开发)/SMI_Qlikview_Map/Full_map.png',
  },
  {
    id: 'facts-invoices',
    title: '发票事实模型 (factsinvoices.png)',
    subtitle: 'Header 与 Detail 合并后的宽字段表结构',
    src: '/0831_Origin_Qlikview_Qvw(面向开发)/SMI_Qlikview_Map/factsinvoices.png',
  },
  {
    id: 'facts-openorders',
    title: '在手未结订单模型 (factsopenorders.png)',
    subtitle: 'SMI OpenOrders 与 FFI_OpenOrders 合并模型',
    src: '/0831_Origin_Qlikview_Qvw(面向开发)/SMI_Qlikview_Map/factsopenorders.png',
  },
  {
    id: 'dim-customer',
    title: '客户维度模型 (dimcustomer.png)',
    subtitle: 'CustomerKey 与跨公司大客户组 CustomerGroupSFI',
    src: '/0831_Origin_Qlikview_Qvw(面向开发)/SMI_Qlikview_Map/dimcustomer.png',
  },
  {
    id: 'dim-salesreps',
    title: '销售组织模型 (dimsalesreps.png)',
    subtitle: 'SalesManager -> SalesRep 两级汇报关系',
    src: '/0831_Origin_Qlikview_Qvw(面向开发)/SMI_Qlikview_Map/dimsalesreps.png',
  },
  {
    id: 'dim-calendar',
    title: '日历与财年模型 (dimcalendar.png)',
    subtitle: 'DateKey 序列号与 FiscalYear / FiscalPeriod 映射',
    src: '/0831_Origin_Qlikview_Qvw(面向开发)/SMI_Qlikview_Map/dimcalendar.png',
  },
  {
    id: 'invoice-qvd-maker',
    title: '发票 QVD 生产脚本模型 (invoiceQVD_maker.png)',
    subtitle: '历史年份通配符合并结构',
    src: '/0831_Origin_Qlikview_Qvw(面向开发)/SMI_Qlikview_Map/invoiceQVD_maker.png',
  },
];
