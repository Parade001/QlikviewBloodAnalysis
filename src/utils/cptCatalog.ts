import datasourceXml from '../../03_高级程序员/帆软CPT报表工程包/00_HANA数据连接配置模板_datasource.xml?raw';
import cpt01Sales from '../../03_高级程序员/帆软CPT报表工程包/01_Sales_Dashboard.cpt?raw';
import cpt02Fiscal from '../../03_高级程序员/帆软CPT报表工程包/02_FiscalSales_Analysis.cpt?raw';
import cpt03OpenOrders from '../../03_高级程序员/帆软CPT报表工程包/03_OpenOrders_Backlog.cpt?raw';
import cpt04InvoiceSearch from '../../03_高级程序员/帆软CPT报表工程包/04_Invoice_Search.cpt?raw';
import cpt05AdhocPivot from '../../03_高级程序员/帆软CPT报表工程包/05_Adhoc_Pivot_Analyzer.cpt?raw';
import cpt06MasterData from '../../03_高级程序员/帆软CPT报表工程包/06_MasterData_Entry.cpt?raw';

export interface CptArtifact {
  id: string;
  fileName: string;
  repoPath: string;
  moduleCode: string;
  title: string;
  fileKind: 'xml' | 'cpt';
  datasource: string;
  hanaObjects: string[];
  parameters: string[];
  keyFormulas: string[];
  safeguards: string[];
  content: string;
}

export const CPT_ARTIFACTS: CptArtifact[] = [
  {
    id: 'ds-hana',
    fileName: '00_HANA数据连接配置模板_datasource.xml',
    repoPath: '03_高级程序员/帆软CPT报表工程包/00_HANA数据连接配置模板_datasource.xml',
    moduleCode: 'JDBC',
    title: 'SAP HANA 空白数据连接配置模板（只读 + 填报双连接）',
    fileKind: 'xml',
    datasource: 'DS_SM_FFI_HANA / DS_SM_FFI_HANA_WRITE',
    hanaObjects: ['com.sap.db.jdbc.Driver', 'SELECT 1 FROM DUMMY'],
    parameters: ['url="" (留空待填)', 'user="" (留空待填)', 'password="" (留空待填)'],
    keyFormulas: ['分析报表只读连接与填报写连接物理隔离', '需提前将 ngdbc.jar 放入 WEB-INF/lib/'],
    safeguards: [
      '连接 URL、用户名、密码字段全部保持空白，杜绝任何明文凭据落盘',
      '查询连接默认 readOnly=true，并配置连接池健康探测 SELECT 1 FROM DUMMY',
    ],
    content: datasourceXml,
  },
  {
    id: 'cpt-01',
    fileName: '01_Sales_Dashboard.cpt',
    repoPath: '03_高级程序员/帆软CPT报表工程包/01_Sales_Dashboard.cpt',
    moduleCode: 'M1 · SALES (8 Sheets)',
    title: 'Sales Analysis 全景看板（1:1 还原 9 张 QlikView 销售与筛选原稿）',
    fileKind: 'cpt',
    datasource: 'DS_SM_FFI_HANA',
    hanaObjects: [
      'ADS.V_FR_SALES_LINE_DETAIL',
      'ADS.V_FR_SALES_INVOICE_HEADER',
      'ADS.V_FR_OPEN_ORDERS_DETAIL',
      'ADS.V_FR_AUTH_USER_SCOPE',
      'SEC.USER_TAB_ACCESS',
    ],
    parameters: ['p_Company', 'p_Year', 'p_Quarter', 'p_Month', 'p_StartDate', 'p_EndDate', 'p_Manager', 'p_Rep', 'p_GroupSFI', 'p_ProdType', 'p_StyleGroup', 'p_CoverType', 'p_State', 'p_PowerOption', 'p_ExcludeZero', 'p_IncludeCredit'],
    keyFormulas: [
      '8 个 Sheet 完整覆盖 Sales_Analysis / Customer_Style_Cover / Period_Comparison / Sales_Over_Time / Rep_Product_Mix / Sales_Pct_CoverType / Placements / Top10_Groups',
      '右侧独立父格侧边栏：Sales 统计卡（Sum/Average/Min/Max）+ Sales by Year + 零扇出 Header Audit',
      'Period Comparison 绿涨红跌条件字体；Rep Product Mix 精确计算行 AUP 与全局 Overall AUP；按 CAN_VIEW_COST 隐藏毛利列',
    ],
    safeguards: [
      '抬头 KPI 与商品明细物理分数据集，彻底杜绝 5.87x–9.78x 金额扇出',
      '22 个数据集全部强制内联 ADS.V_FR_AUTH_USER_SCOPE 校验 $fine_username，零单元格重叠',
    ],
    content: cpt01Sales,
  },
  {
    id: 'cpt-02',
    fileName: '02_FiscalSales_Analysis.cpt',
    repoPath: '03_高级程序员/帆软CPT报表工程包/02_FiscalSales_Analysis.cpt',
    moduleCode: 'M2 · FISCAL (2 Sheets)',
    title: 'Fiscal Calendar - Sales Analysis（财年产品组合 + CY vs PY 同比）',
    fileKind: 'cpt',
    datasource: 'DS_SM_FFI_HANA',
    hanaObjects: ['ADS.V_FR_FISCAL_SALES_SUMMARY', 'ADS.V_FR_SALES_LINE_DETAIL', 'ADS.V_FR_AUTH_USER_SCOPE', 'DW.DIM_CALENDAR'],
    parameters: ['p_FiscalYear', 'p_FiscalQuarter', 'p_FiscalPeriod', 'p_Company', 'p_Manager', 'p_Rep', 'p_GroupSFI', 'p_CoverType'],
    keyFormulas: [
      'Sheet1 (Fiscal_Rep_Product_Mix)：1:1 还原财年原稿，含右侧 Sales 统计盒与 Sales by Fiscal Year',
      'Sheet2 (Fiscal_YoY_Comparison)：CY vs PY 同比差额与增速（绿涨红跌高亮）及双财年加权毛利率',
      '统一 Q1~Q4 财季口径，直接关联 DW.DIM_CALENDAR 与 MANWAHCRM.FISCAL_CALENDAR',
    ],
    safeguards: [
      'p_FiscalYear 经 TO_INT 强类型收敛，FiscalPeriod 走 TO_NVARCHAR 引号转义防注入',
      '全数据集强制绑定 ADS.V_FR_AUTH_USER_SCOPE 行级客户权限',
    ],
    content: cpt02Fiscal,
  },
  {
    id: 'cpt-03',
    fileName: '03_OpenOrders_Backlog.cpt',
    repoPath: '03_高级程序员/帆软CPT报表工程包/03_OpenOrders_Backlog.cpt',
    moduleCode: 'M3 · OPEN ORDERS (2 Sheets)',
    title: 'Open Orders 在手订单看板（分组含小计 + No Totals 全列明细双视图）',
    fileKind: 'cpt',
    datasource: 'DS_SM_FFI_HANA',
    hanaObjects: ['ADS.V_FR_OPEN_ORDERS_DETAIL', 'DW.FACT_OPEN_ORDERS', 'ADS.V_FR_AUTH_USER_SCOPE'],
    parameters: ['p_Company', 'p_Search', 'p_Manager', 'p_Rep', 'p_GroupSFI', 'p_SchedStatus', 'p_StkFlag', 'p_LateOnly', 'p_ShowAnomaly'],
    keyFormulas: [
      '顶部三栏红头 KPI 卡片：Open Dollars（Sum/Avg/Min/Max）+ Open Qty（Line Count/Sum/Avg/Min/Max）+ Backlog & Data Guard',
      'Sheet1 (Open_Orders)：17 列按 Order# 分组带 Total 小计；Sheet2 (Open_Orders_NoTotals)：22 列含 Sold/Late/OrderLineTag1/2 与顶部总计行',
      '条件预警高亮：LATE_FLAG=yes 浅红、IS_NEGATIVE_SCHEDULED=1 浅黄、IS_ABNORMAL_ORDER_DATE=1 浅橙',
    ],
    safeguards: [
      '保留 Seats 体积与净化值 QTY_SCHEDULED_CLEAN，自动隔离 20 行 FFI 负排产与 2066-03-02 异常日期',
      'UNIQUEARRAY 唯一订单计数防止 SMI 多排产拆分行造成订单张数虚增',
    ],
    content: cpt03OpenOrders,
  },
  {
    id: 'cpt-04',
    fileName: '04_Invoice_Search.cpt',
    repoPath: '03_高级程序员/帆软CPT报表工程包/04_Invoice_Search.cpt',
    moduleCode: 'M4 · INVOICE SEARCH (2 Sheets)',
    title: 'Invoice Search 发票检索（上下分屏 Header+Lines 同屏联动 + 打印钻取页）',
    fileKind: 'cpt',
    datasource: 'DS_SM_FFI_HANA',
    hanaObjects: ['ADS.V_FR_INVOICE_SEARCH', 'ADS.V_FR_SALES_LINE_DETAIL', 'DW.DIM_CALENDAR', 'ADS.V_FR_AUTH_USER_SCOPE'],
    parameters: ['p_Search', 'p_InvoiceNo', 'p_OrderNo', 'p_CustomerPO', 'p_ShipName', 'p_StartDate', 'p_EndDate', 'p_Company', 'p_SelCompany', 'p_SelInvoiceNo', 'p_SelOrderNo'],
    keyFormulas: [
      'Sheet1 (Invoice_Search) 1:1 还原 QlikView 上下分屏：上方 Invoice Header（含 Fiscal Period/Qtr/Year 与 Hdr-Line Diff）+ 下方 Invoice Lines',
      '点击蓝色 Invoice# 超链接即刻向本页传参联动过滤下方 Invoice Lines（未点选时默认展示前 500 行匹配明细）',
      'HANA 原生 LIMIT 2000 / LIMIT 500 保护前端内存',
    ],
    safeguards: [
      '上下分屏及 Sheet2 钻取均强制绑定 ADS.V_FR_AUTH_USER_SCOPE，杜绝越权直链查单',
      '万能搜索框与各检索项全部 UPPER 忽略大小写并完成单引号转义',
    ],
    content: cpt04InvoiceSearch,
  },
  {
    id: 'cpt-05',
    fileName: '05_Adhoc_Pivot_Analyzer.cpt',
    repoPath: '03_高级程序员/帆软CPT报表工程包/05_Adhoc_Pivot_Analyzer.cpt',
    moduleCode: 'M5 · MY REPORTS',
    title: 'My Reports 自助报表构建器（18 维度任选 3 级 × 8 指标勾选显隐）',
    fileKind: 'cpt',
    datasource: 'DS_SM_FFI_HANA',
    hanaObjects: ['ADS.V_FR_SALES_LINE_DETAIL', 'ADS.V_FR_OPEN_ORDERS_DETAIL', 'ADS.V_FR_AUTH_USER_SCOPE'],
    parameters: ['p_Dim1', 'p_Dim2', 'p_Dim3', 'p_Metrics', 'p_Company', 'p_StartDate', 'p_EndDate'],
    keyFormulas: [
      '左侧红头 Pick Dimensions + Pick Metrics 实时状态面板 + 右侧红头 Report（含顶部加粗 Total 行）',
      '勾选 p_Metrics（Ship Qty/$ / Seats、Open Qty/$ / Seats、AUP、Gross Margin %）自动触发 ColWidthHighlightAction 动态显隐列',
      '联合查询已出货与在手订单双事实视图，100% 还原原稿 My Reports 能力',
    ],
    safeguards: [
      '严格采用静态 CASE WHEN 白名单映射 18 个维度列，零原始列名拼接，彻底杜绝 SQL 注入',
      'Shipped 与 Open 两个 CTE 均强制关联 ADS.V_FR_AUTH_USER_SCOPE 校验行级权限',
    ],
    content: cpt05AdhocPivot,
  },
  {
    id: 'cpt-06',
    fileName: '06_MasterData_Entry.cpt',
    repoPath: '03_高级程序员/帆软CPT报表工程包/06_MasterData_Entry.cpt',
    moduleCode: 'M6 · ENTRY',
    title: '财年日历与销售经理主数据填报模板（双 Sheet）',
    fileKind: 'cpt',
    datasource: 'DS_SM_FFI_HANA_WRITE',
    hanaObjects: [
      'ODS.EXCEL_FISCAL_CALENDAR',
      'ODS.EXCEL_SALES_MANAGERS',
      'ODS.EXCEL_SALES_MANAGERS_REPS',
      'DW.SP_BUILD_DIM_CALENDAR',
      'DW.SP_LOAD_DIM_SALES_REP',
    ],
    parameters: ['p_Year (默认 2026)', '填报主键：CALENDAR_DATE / COMPANY_CODE + SALES_REP_CODE'],
    keyFormulas: [
      'Sheet1 维护 ODS.EXCEL_FISCAL_CALENDAR，提交后触发 CALL DW.SP_BUILD_DIM_CALENDAR()',
      'Sheet2 维护 ODS.EXCEL_SALES_MANAGERS_REPS，提交后触发 CALL DW.SP_LOAD_DIM_SALES_REP()',
      '内置 BuiltInSQLSubmiter 智能提交（仅修改变更行）',
    ],
    safeguards: [
      '彻底淘汰散落内网的 FiscalCalendar.xls 与 SalesManagers*.xls 手工文件',
      '独立隔离至写权限连接 DS_SM_FFI_HANA_WRITE，并在决策平台仅授权财务/管理员可见',
    ],
    content: cpt06MasterData,
  },
];
