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
    moduleCode: 'M1 · SALES',
    title: '常规销售分析主看板（双数据集零扇出 + 加权毛利）',
    fileKind: 'cpt',
    datasource: 'DS_SM_FFI_HANA',
    hanaObjects: [
      'ADS.V_FR_SALES_LINE_DETAIL',
      'ADS.V_FR_SALES_INVOICE_HEADER',
      'ADS.V_FR_AUTH_USER_SCOPE',
      'SEC.USER_TAB_ACCESS',
    ],
    parameters: ['p_StartDate', 'p_EndDate', 'p_Company', 'p_Manager', 'p_Rep', 'p_GroupSFI', 'p_ExcludeZero', 'p_IncludeCredit'],
    keyFormulas: [
      '加权毛利率：=IF(H7=0, 0, J7/H7)（总计行 =IF(H8=0, 0, J8/H8)）',
      '成本/毛利隐藏：条件属性列宽=0，依据 ds_user_perm.CAN_VIEW_COST == 0',
      '双数据集隔离：ds_sales_detail 查商品行，ds_sales_header_kpi 查发票抬头',
    ],
    safeguards: [
      '抬头 KPI 与商品明细物理分数据集，彻底杜绝 5.87x–9.78x 金额扇出',
      '所有 SQL 均强制内联 ADS.V_FR_AUTH_USER_SCOPE 校验 $fine_username，动态参数经单引号转义',
    ],
    content: cpt01Sales,
  },
  {
    id: 'cpt-02',
    fileName: '02_FiscalSales_Analysis.cpt',
    repoPath: '03_高级程序员/帆软CPT报表工程包/02_FiscalSales_Analysis.cpt',
    moduleCode: 'M2 · FISCALSALES',
    title: '财年销售同比分析表（CY vs PY）',
    fileKind: 'cpt',
    datasource: 'DS_SM_FFI_HANA',
    hanaObjects: ['ADS.V_FR_FISCAL_SALES_SUMMARY', 'ADS.V_FR_AUTH_USER_SCOPE', 'DW.DIM_CALENDAR'],
    parameters: ['p_FiscalYear', 'p_Company', 'p_Manager', 'p_GroupSFI'],
    keyFormulas: [
      '净销售额同比增速：=IF(H5=0, 0, (F5-H5)/H5)',
      '毛利额同比差额：=G5-I5',
      '当期 CY 毛利率：=IF(F5=0, 0, G5/F5)',
    ],
    safeguards: [
      'p_FiscalYear 经 TO_INT 强类型收敛，防止非数值注入',
      '财年区间直接关联 DW.DIM_CALENDAR，避免前端硬编码 4-4-5 财历',
    ],
    content: cpt02Fiscal,
  },
  {
    id: 'cpt-03',
    fileName: '03_OpenOrders_Backlog.cpt',
    repoPath: '03_高级程序员/帆软CPT报表工程包/03_OpenOrders_Backlog.cpt',
    moduleCode: 'M3 · OPENORDERS',
    title: '在手未结订单积压与异常预警看板',
    fileKind: 'cpt',
    datasource: 'DS_SM_FFI_HANA',
    hanaObjects: ['ADS.V_FR_OPEN_ORDERS_DETAIL', 'ADS.V_FR_AUTH_USER_SCOPE'],
    parameters: ['p_Company', 'p_Manager', 'p_Rep', 'p_GroupSFI', 'p_OrderCode', 'p_LateOnly', 'p_StkFlag', 'p_SchedStatus', 'p_ShowAnomaly'],
    keyFormulas: [
      '唯一订单张数：=COUNT(UNIQUEARRAY(ds_open_orders.select(ORDER_NO)))',
      '完工率：=IF(SUM(N7)=0, 0, SUM(O7)/SUM(N7))',
      '条件预警高亮：LATE_FLAG=yes 浅红、IS_NEGATIVE_SCHEDULED=1 浅黄、IS_ABNORMAL_ORDER_DATE=1 浅橙',
    ],
    safeguards: [
      '保留原值 QTY_SCHEDULED 同时展示净化值 QTY_SCHEDULED_CLEAN，自动隔离 20 行 FFI 负排产与 2066-03-02 异常日期',
      '单行去重计数防止 SMI 16 组多排产拆分行造成订单数虚增',
    ],
    content: cpt03OpenOrders,
  },
  {
    id: 'cpt-04',
    fileName: '04_Invoice_Search.cpt',
    repoPath: '03_高级程序员/帆软CPT报表工程包/04_Invoice_Search.cpt',
    moduleCode: 'M4 · INVOICESEARCH',
    title: '发票综合极速检索与单据行下钻模板（双 Sheet）',
    fileKind: 'cpt',
    datasource: 'DS_SM_FFI_HANA',
    hanaObjects: ['ADS.V_FR_INVOICE_SEARCH', 'ADS.V_FR_SALES_LINE_DETAIL', 'ADS.V_FR_AUTH_USER_SCOPE'],
    parameters: ['p_InvoiceNo', 'p_OrderNo', 'p_CustomerPO', 'p_ShipName', 'p_StartDate', 'p_EndDate', 'p_Company', 'p_SelCompany', 'p_SelInvoiceNo', 'p_SelOrderNo'],
    keyFormulas: [
      'Sheet1 发票号单元格超链传参至 Sheet2（p_SelCompany / p_SelInvoiceNo / p_SelOrderNo）',
      '同时展示抬头净额、明细净额与 HDR_VS_DETAIL_DIFF_AMT 差额列',
      'HANA 原生 LIMIT 2000 保护前端内存',
    ],
    safeguards: [
      'Sheet1 主检索与 Sheet2 行明细下钻均强制绑定 ADS.V_FR_AUTH_USER_SCOPE，杜绝越权直链查单',
      '全部模糊检索条件（LIKE）均使用 UPPER 忽略大小写并完成单引号转义',
    ],
    content: cpt04InvoiceSearch,
  },
  {
    id: 'cpt-05',
    fileName: '05_Adhoc_Pivot_Analyzer.cpt',
    repoPath: '03_高级程序员/帆软CPT报表工程包/05_Adhoc_Pivot_Analyzer.cpt',
    moduleCode: 'M5 · ADHOC',
    title: '动态维度与指标自助透视分析模板',
    fileKind: 'cpt',
    datasource: 'DS_SM_FFI_HANA',
    hanaObjects: ['ADS.V_FR_SALES_LINE_DETAIL', 'ADS.V_FR_AUTH_USER_SCOPE'],
    parameters: ['p_Dim1', 'p_Dim2', 'p_StartDate', 'p_EndDate', 'p_Company'],
    keyFormulas: [
      '11 个主维度（p_Dim1）× 7 个次维度（p_Dim2）动态分组切换',
      '动态列标题随 p_Dim1 / p_Dim2 参数实时刷新',
      '汇总行加权毛利率：=IF(F6=0, 0, H6/F6)',
    ],
    safeguards: [
      '严格采用静态 CASE WHEN 白名单映射列名，零原始列名字符串拼接，彻底杜绝动态分组注入风险',
      '完整平替原 QlikView MetricsOptions 与 AdhocDimensions 孤岛表能力',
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
