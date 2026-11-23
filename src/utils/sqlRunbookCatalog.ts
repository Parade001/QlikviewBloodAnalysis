import sql00 from '../../02_DBA架构师/SAP_HANA可执行数据库运行脚本包/00_Preflight_And_Schemas.sql?raw';
import sql01 from '../../02_DBA架构师/SAP_HANA可执行数据库运行脚本包/01_ODS_AdapterViews_And_ConfigTables.sql?raw';
import sql02 from '../../02_DBA架构师/SAP_HANA可执行数据库运行脚本包/02_DW_SEC_PhysicalTables.sql?raw';
import sql03 from '../../02_DBA架构师/SAP_HANA可执行数据库运行脚本包/03_DW_Functions_And_ETL_Procedures.sql?raw';
import sql04 from '../../02_DBA架构师/SAP_HANA可执行数据库运行脚本包/04_ADS_FineReport_WideViews.sql?raw';
import sql05 from '../../02_DBA架构师/SAP_HANA可执行数据库运行脚本包/05_Run_Initial_Daily_And_UAT_Audit.sql?raw';

export interface SqlRunbookArtifact {
  id: string;
  stepCode: string;
  fileName: string;
  repoPath: string;
  title: string;
  phase: string;
  estimatedTime: string;
  idempotency: string;
  objectsCreated: string[];
  keyHighlights: string[];
  verificationChecks: string[];
  content: string;
}

export const SQL_RUNBOOK_ARTIFACTS: SqlRunbookArtifact[] = [
  {
    id: 'hana-sql-00',
    stepCode: 'STEP 00',
    fileName: '00_Preflight_And_Schemas.sql',
    repoPath: '02_DBA架构师/SAP_HANA可执行数据库运行脚本包/00_Preflight_And_Schemas.sql',
    title: '源表前置盘点、Schema 初始化与最小权限授权模板',
    phase: '上线前置与账号隔离',
    estimatedTime: '< 2 秒',
    idempotency: '幂等检查建 Schema，重复执行安全',
    objectsCreated: ['SCHEMA ODS', 'SCHEMA DW', 'SCHEMA SEC', 'SCHEMA ADS', '3 账号授权模板（占位符）'],
    keyHighlights: [
      '核验 MANWAHCRM 14 张物理表存在性、列数、内存占用与列存标志',
      '排查 4 张发票表的 YEAR 分布与 LOAD_TIME 批次数，定位是否多批次追加',
      '提供 ETL_RUNNER_SVC / FR_READONLY_SVC / FR_WRITE_SVC 最小权限模板（零硬编码口令）',
    ],
    verificationChecks: [
      'SYS.M_TABLES 返回 MANWAHCRM 恰好 14 行',
      'SYS.SCHEMAS 返回 MANWAHCRM / ODS / DW / SEC / ADS 共 5 个 Schema',
    ],
    content: sql00,
  },
  {
    id: 'hana-sql-01',
    stepCode: 'STEP 01',
    fileName: '01_ODS_AdapterViews_And_ConfigTables.sql',
    repoPath: '02_DBA架构师/SAP_HANA可执行数据库运行脚本包/01_ODS_AdapterViews_And_ConfigTables.sql',
    title: '3 张填报配置表与 14 张精确对齐实表列名的零拷贝适配视图',
    phase: '贴源适配与解耦层',
    estimatedTime: '< 2 秒',
    idempotency: '表存在跳过，14 张视图 CREATE OR REPLACE',
    objectsCreated: [
      'ODS.EXCEL_FISCAL_CALENDAR',
      'ODS.EXCEL_SALES_MANAGERS',
      'ODS.EXCEL_SALES_MANAGERS_REPS',
      '14 张 ODS.V_SRC_* 适配视图',
    ],
    keyHighlights: [
      '100% 精确对齐 14张表结构.sql：CUSTOMERS."SM" -> CUSTOMER_GROUP',
      '精确映射 INVOICEDETAIL 的 DOCUMENT / DOCUMENTLINENO / INVOICELINEORDERNO / INVOICELINEORDERLINE / SERIALNUMBER',
      '精确映射 INVOICEHEADER 的 INVOICEORDERNO / LOAD_LD_01_ / FRT_ / FISCALYEAR / ORDERCODE，全部保留 LOAD_TIME',
    ],
    verificationChecks: [
      'SYS.VIEWS 中 14 张 ODS.V_SRC_* 视图全部 IS_VALID = TRUE',
      '3 张 ODS.EXCEL_* 填报表建立完成，供 06_MasterData_Entry.cpt 直接绑定',
    ],
    content: sql01,
  },
  {
    id: 'hana-sql-02',
    stepCode: 'STEP 02',
    fileName: '02_DW_SEC_PhysicalTables.sql',
    repoPath: '02_DBA架构师/SAP_HANA可执行数据库运行脚本包/02_DW_SEC_PhysicalTables.sql',
    title: 'DW 列存维度表、RANGE 分区事实表（含 NSE 冷分区）与 SEC 权限表',
    phase: '核心列存物理建模',
    estimatedTime: '< 5 秒',
    idempotency: '表不存在才创建，UPSERT 写入静态种子',
    objectsCreated: [
      '8 张 DW.DIM_* + 1 张桥接表',
      'DW.FACT_INVOICE_HEADER / DETAIL (RANGE+NSE)',
      'DW.FACT_OPEN_ORDERS',
      'SEC.USER_CUSTOMER_AUTH / USER_TAB_ACCESS',
      'DW.ETL_AUDIT_LOG',
    ],
    keyHighlights: [
      '发票抬头与明细物理分离，彻底根除 6x–10x 扇出金额翻倍陷阱',
      '2008–2018 历史冷分区采用 PAGE LOADABLE（SAP HANA NSE），节省 70%+ 内存',
      '完整保留 SMI 专属 BOL_CODE / LOAD_NO / FREIGHT_AMT / SERIAL_NUMBER 字段',
    ],
    verificationChecks: [
      'DW.DIM_COMPANY 包含 SMI 与 FFI 双公司种子记录',
      'DW.FACT_INVOICE_HEADER / DETAIL 分区定义包含 2008<2019 NSE 至 2027 与 OTHERS',
    ],
    content: sql02,
  },
  {
    id: 'hana-sql-03',
    stepCode: 'STEP 03',
    fileName: '03_DW_Functions_And_ETL_Procedures.sql',
    repoPath: '02_DBA架构师/SAP_HANA可执行数据库运行脚本包/03_DW_Functions_And_ETL_Procedures.sql',
    title: '安全解析 UDF 与全链路幂等 SQLScript ETL 存储过程包',
    phase: '清洗转换与任务编排',
    estimatedTime: '< 3 秒',
    idempotency: 'CREATE OR REPLACE 覆盖编译 + LOAD_TIME 防重',
    objectsCreated: [
      'DW.FN_SAFE_DATE_MDY / FN_SAFE_DECIMAL / FN_SAFE_INT',
      'DW.SP_BUILD_DIM_CALENDAR',
      'DW.SP_LOAD_DIM_SALES_REP / CUSTOMER / PRODUCT',
      'DW.SP_LOAD_FACT_INVOICES_SMI / FFI / OPEN_ORDERS',
      'DW.SP_RUN_DAILY_ETL (总控入口)',
    ],
    keyHighlights: [
      '全部存储过程内置 ROW_NUMBER() OVER (ORDER BY LOAD_TIME DESC) 去重，无惧 Java 重复追加批次',
      'SP_BUILD_DIM_CALENDAR 支持三级财年自动引导：填报表 > INVOICEHEADER 财年列 > 自然日历',
      'SP_LOAD_DIM_PRODUCT 同时清洗 SMI（STYLES+BOLCODES）与 FFI（FFI_STYLE+FFI_CATEGORY）并消除 13 倍重复',
    ],
    verificationChecks: [
      'SYS.FUNCTIONS 中 3 个安全解析函数全部 IS_VALID = TRUE',
      'SYS.PROCEDURES 中 8 个存储过程全部 IS_VALID = TRUE',
    ],
    content: sql03,
  },
  {
    id: 'hana-sql-04',
    stepCode: 'STEP 04',
    fileName: '04_ADS_FineReport_WideViews.sql',
    repoPath: '02_DBA架构师/SAP_HANA可执行数据库运行脚本包/04_ADS_FineReport_WideViews.sql',
    title: '6 张帆软直连标准语义宽表视图（LEFT OUTER MANY TO ONE JOIN）',
    phase: '语义服务层发布',
    estimatedTime: '< 2 秒',
    idempotency: 'CREATE OR REPLACE 零停机刷新',
    objectsCreated: [
      'ADS.V_FR_SALES_LINE_DETAIL',
      'ADS.V_FR_SALES_INVOICE_HEADER',
      'ADS.V_FR_FISCAL_SALES_SUMMARY',
      'ADS.V_FR_OPEN_ORDERS_DETAIL',
      'ADS.V_FR_INVOICE_SEARCH',
      'ADS.V_FR_AUTH_USER_SCOPE',
    ],
    keyHighlights: [
      '全视图采用 HANA 原生 LEFT OUTER MANY TO ONE JOIN，未选维度列时自动执行 Join Pruning 剪枝',
      '100% 向下兼容已交付的 6 套帆软 .cpt 模板，同时向报表暴露 LOAD_NO / FREIGHT_AMT / SERIAL_NUMBER',
      'ADS.V_FR_AUTH_USER_SCOPE 统一收口 ALL / COMPANY / MANAGER / REP / CUSTOMER 五级行权限',
    ],
    verificationChecks: [
      'SYS.VIEWS 中 6 张 ADS.V_FR_* 视图全部 IS_VALID = TRUE',
    ],
    content: sql04,
  },
  {
    id: 'hana-sql-05',
    stepCode: 'STEP 05',
    fileName: '05_Run_Initial_Daily_And_UAT_Audit.sql',
    repoPath: '02_DBA架构师/SAP_HANA可执行数据库运行脚本包/05_Run_Initial_Daily_And_UAT_Audit.sql',
    title: '首次全量执行、日常增量调度、RBAC 种子与 UAT-00~06 验收脚本',
    phase: '运行落数与黄金对账',
    estimatedTime: '15–45 秒',
    idempotency: '按年增量可无限重跑，审计表完整留痕',
    objectsCreated: [
      'CALL DW.SP_RUN_DAILY_ETL(NULL) 首次全量',
      'CALL DW.SP_RUN_DAILY_ETL(YEAR(CURRENT_DATE)) 日常增量',
      'SEC 初始 admin 权限种子',
      'UAT-00 ~ UAT-06 全自动对账查询',
    ],
    keyHighlights: [
      '一键触发全量灌仓并在 DW.ETL_AUDIT_LOG 输出每张表的加载行数、控制金额与异常计数',
      '内置 2022–2026 FFI 黄金基准核对、抬头零扇出核对、1:1 检索视图零膨胀核对与孤儿键巡检',
      '附带单年补跑（如 2023 FFI 明细补灌）、2028 分区扩展与 M_CS_TABLES 冷热内存巡检语句',
    ],
    verificationChecks: [
      'DW.ETL_AUDIT_LOG 最新批次出现 SP_RUN_DAILY_ETL_DONE 闭环记录',
      'UAT-05 DIFF_MUST_BE_ZERO 严格等于 0，UAT-02 净额与黄金基准分毫不差',
    ],
    content: sql05,
  },
];
