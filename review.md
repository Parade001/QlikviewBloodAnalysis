# Code Review 评审报告（最新版）— 帆软 CPT 原型 UI 1:1 还原 QlikView 全部 14 张设计师原稿

> **评审基线**：基于 `/设计师/` 文件夹下全部 **14 张 QlikView 原稿截图** + 已落地的 SAP HANA **17 张 `MANWAHCRM` 贴源表（14 ERP + 3 手工 Excel）→ `ODS.V_SRC_*` → `DW.*` → `ADS.V_FR_*`** 架构。  
> **历史版本说明**：旧版纯 SQL 评审 `review.md` 已替换为本最新版全景评审（保留 `审核差异.md` 治理台账追加记录，确保无冗余历史 review 文件残留）。

---

## 一、14 张设计师原稿 → 6 套帆软 `.cpt`（17 个 WorkSheet）1:1 还原矩阵

| # | 设计师原稿（`/设计师/`） | 落地 `.cpt` 模板与 Sheet | 核心 UI 与业务还原要点 |
| :-: | :--- | :--- | :--- |
| 1 | `selections.png` | 统一融入 `01`–`05` 的 `<ParameterUI>` 参数面板 + 顶部红框 `Current Selections` 实时回显条 | 完整还原 `Company / Year / Quarter / Month / RSM(Director) / Sales Rep / Customer Grp / Prod Type / Group / Cover Type / State / Power Options (9项电动功能)` |
| 2 | `Sales Analysis-default.png` | [01_Sales_Dashboard.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/01_Sales_Dashboard.cpt) → **`Sales_Analysis`** | 红头子页签条（`Net Sales by Customer` 等）+ Top 15 客户与 `Others` 占比可视化条 + 底部 Best Sellers 毛利表（按 `CAN_VIEW_COST` 权限隐藏）+ 右侧独立父格 **`Sales`（Sum/Avg/Min/Max）**、**`Sales by Year`** 与 **零扇出 `Header Audit`** + 底部 8 枚红色视图导航条 |
| 3 | `Sales Analysis-Customer_style_cover.png` | [01_Sales_Dashboard.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/01_Sales_Dashboard.cpt) → **`Customer_Style_Cover`** | `Customer → Style → Covers` 三级树形分组 + **`Ship Qty / Ship $ / Open Qty / Open $`** 双事实合并 + 加粗 **`Style Total`** 与 **`Customer Total`** 显式左父格小计行 + 右侧 `Sales` / `Sales by Year` |
| 4 | `Sales Analysis period Comparison.png` | [01_Sales_Dashboard.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/01_Sales_Dashboard.cpt) → **`Period_Comparison`** | `Product Type` 当月 vs 去年同月 & YTD vs 去年 YTD（`Qty`、`$$`、`% of $` 全覆），**顶部加粗总计行** + 正值绿色 `#008000` / 负值红色 `#CC0000` 条件字体 |
| 5 | `Sales Analysis-sales Over time.png` | [01_Sales_Dashboard.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/01_Sales_Dashboard.cpt) → **`Sales_Over_Time`** | `Year (2026~2018) × Month (Jan~Dec)` 横向月度趋势矩阵 + 顶部总计 + `Year Total`，数据集 `ds_sales_over_time` 亦可供设计器一键挂载折线图 |
| 6 | `Sales Analysis-Rep Product Mix.png` | [01_Sales_Dashboard.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/01_Sales_Dashboard.cpt) → **`Rep_Product_Mix`** | `Sales Rep → Product Type` 精确还原 `Ship Qty`、`Ship $`、`% of $`（业务员内占比 100%）、行 `AUP`、全局 **`Overall AUP`** 及业务员 `Total` 小计 |
| 7 | `Sales Analysis-Sales % by Cover Type.png` | [01_Sales_Dashboard.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/01_Sales_Dashboard.cpt) → **`Sales_Pct_CoverType`** | 顶部 **`100.00%`** 总计行 + `Cover Type` 占比、金额、件数、比例条 + 右侧 `Sales` / `Sales by Year` |
| 8 | `Sales Analysis-placements.png` | [01_Sales_Dashboard.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/01_Sales_Dashboard.cpt) → **`Placements`** | 经典横纵交叉矩阵：`Rep Name`（纵向展开）× Top 20 `Group`（横向展开，配对子列 `Qty` & `Customers`），零值按 QlikView 原稿显示为 `-` |
| 9 | `Sales Analysis-Top10 Groups.png` | [01_Sales_Dashboard.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/01_Sales_Dashboard.cpt) → **`Top10_Groups`** | 按 `DENSE_RANK() <= 10` 精确筛选各业务员 Top 10 系列：`Rep Name / Group / Covers / Ship + Open Qty` + 顶部总计行 + 右侧 `Sales` 侧边栏 |
| 10 | `Fiscal Calendar - Sales Analysis.png` | [02_FiscalSales_Analysis.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/02_FiscalSales_Analysis.cpt) → **`Fiscal_Rep_Product_Mix`** + **`Fiscal_YoY_Comparison`** | Sheet1 1:1 还原财年原稿（`Fiscal Year / Quarter / Period 01~12` 筛选 + `Rep Product Mix` + 右侧 `Sales` & `Sales by Fiscal Year`）；Sheet2 保留升级 CY vs PY 财年同比分析（统一 `Q1~Q4`） |
| 11 | `Open Orders.png` | [03_OpenOrders_Backlog.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/03_OpenOrders_Backlog.cpt) → **`Open_Orders`** | 顶部三联红头 KPI 卡片（`Open Dollars`、`Open Qty`、`Backlog & Data Guard`）+ 17 列按 `Order#` 分组带加粗 `Total` 小计 + `Seats` 体积 + 异常橙/黄高亮 |
| 12 | `Openorder-(no totals).png` | [03_OpenOrders_Backlog.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/03_OpenOrders_Backlog.cpt) → **`Open_Orders_NoTotals`** | 完整 **22 列**平铺明细（含 `Line#`、`Sold`、`Late` 红底预警、`OrderLineTag1`、`OrderLineTag2`）+ 顶部加粗总计行 |
| 13 | `Invoice Search.png` | [04_Invoice_Search.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/04_Invoice_Search.cpt) → **`Invoice_Search`** + **`Invoice_Line_Drill`** | Sheet1 **上下分屏同屏还原**：上 `Invoice Header`（含 `Fiscal Period / Qtr / Year` 与 `Hdr-Line Diff`）+ 下 `Invoice Lines`，点击上方蓝色 `Invoice#` 超链接即刻联动筛选下方明细；Sheet2 供单票完整打印导出 |
| 14 | `my Reports.png` | [05_Adhoc_Pivot_Analyzer.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/05_Adhoc_Pivot_Analyzer.cpt) → **`My_Reports`** | 左侧红头 `Pick Dimensions` + `Pick Metrics` 状态栏 + 右侧红头 `Report` 表格（顶部加粗总计行）；支持 **18 个白名单维度任选 3 级** + **8 个指标勾选自动显隐列**（合并 Shipped + Open 双视图） |
| — | 主数据应急维护 | [06_MasterData_Entry.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/06_MasterData_Entry.cpt) → **`FiscalCalendarEntry`** + **`SalesManagerEntry`** | 统一升级为 SMI/FFI 红头边框主题，完整保留 `DS_SM_FFI_HANA_WRITE` 与 `ODS.EXCEL_*` 填报配置（默认由 Java 同步 `MANWAHCRM` 3 表驱动） |

---

## 二、视觉与 FineReport 引擎级设计要点（解决原版“无原型”）

1. **完整还原 Southern Motion / Fusion 红白商务主题（39 套标准化 `<Style>`）**：
   - 原版 `.cpt` 无单元格 `<Border>`、无独立侧边栏、仅单表蓝灰平铺；新版全面采用 QlikView 原稿色系：红头面板 `#E60000`、红色外框 `#CC0000`、灰底表头 `#EFEFEF`、加粗汇总行 `#F4F4F4`、正负条件色 `#008000` / `#CC0000`、激活绿胶囊 `#5CB85C`、全单元格 1px 精致网格边框与左右内边距。
2. **双栏独立父格防重复渲染（关键引擎保障）**：
   - 所有右侧 `Sales` 统计盒、`Sales by Year` / `Sales by Fiscal Year` 及 `My Reports` 左侧面板全部显式配置 `leftParentDefault="false" upParentDefault="false"`，确保主表纵向扩展时侧边栏绝不重复错位。
   - 所有分层小计行（`Style Total`、`Customer Total`、`Rep Total`、`Order# Total`）全部显式绑定 `left="A6"` / `left="B6"` / `left="G12"` 左父格，保证小计精确归属分组。
3. **跨 FineReport 10 / 11 原生 XML 深度适配与真机反序列化验证（彻底根治“设计器打开无视图”）**：
   - **根因排查**：对比本地 `C:\FineReport_11.0\webapps\webroot\WEB-INF\reportlets\GettingStarted.cpt` 与原生 demo 模板，定位导致 FineReport 11 设计器仅显示数据集、工作表画布空白的 6 项 XML 协议差异并全部修复：
     1. `<RowHeight>` / `<ColumnWidth>` 严禁使用嵌套同名子节点 `<RowHeight index="0" height="..."/>`（会破坏 FineReport 11 流式 `XMLableReader` 状态机，导致跳过 `<CellElementList>`），已全部重构为逗号分隔的 CDATA 数组格式（如 `<RowHeight defaultValue="723900"><![CDATA[1219200,723900,...]]></RowHeight>`）。
     2. 单元格公式全部升级为 FR11 标准 `<O t="XMLable" class="com.fr.base.Formula"><Attributes><![CDATA[=...]]></Attributes></O>`。
     3. 参数面板 `<ParameterUI>` 补齐小写 `<widgetValue>`、`<Display display="true"/>`、`<Design_Width design_width="1040"/>` 与 `<DesignAttr width="1040" height="..."/>`，防止参数面板高度塌陷为 0。
     4. 每个单元格补齐 `<PrivilegeControl/>` 与 `<Expand/>`，每个 `<DSColumn>` 补齐 `<Parameters/>`，每个 `<TableData>` 补齐 `<PageQuery><![CDATA[]]></PageQuery>`，每个 `<Style>` 显式声明 `<Background>` 与 `<Border>`。
     5. 补齐 `<WorkBook>` 级 `<ReportWebAttr>`、`<ElementCaseMobileAttr>`、`<DesignerVersion DesignerVersion="KAA"/>`、`<PreviewType PreviewType="0"/>` 与 `<TemplateIdAttMark/>`。
     6. 修复 `04_Invoice_Search.cpt` 的 `<ReportletHyperlink>` 嵌套结构与 `<Features width="600" height="400"/>`（由本地 FineReport 11 Java 引擎真机反序列化捕获并修复 `IllegalStateException: current state must be StartElement`）。
     7. **修复 `StyleList` 样式表全量丢失（设计器画布全白无红头/无边框根因）**：由本地 `C:\FineReport_11.0\logs\fanruan.log` 捕获 `SynchronizedStyleList` 报错 `Unquoted special character ';' in pattern "#,##0;-#,##0;"-""`（Java `DecimalFormat` 仅支持 2 段格式即最多 1 个 `;`，不支持 Excel 3 段格式），已修复 Style #16 为 `#,##0;-#,##0` 并补齐 `roundingMode="6"`、`<Scope val="0"/>` 及参数面板标签 6px 右侧留白；经 FR11 真机引擎实测 `STYLE_ERRORS = 0`，全部 6 套模板共 **848 个带背景色单元格与 848 个带边框单元格** 完整加载。
   - **无需配置数据库即可预览设计视图**：全部 6 套 `.cpt` 已通过本地 `C:\FineReport_11.0\jre\bin\java.exe` 加载真实 FineReport 11.0 引擎（`com.fr.main.impl.WorkBook.readStream`）零报错验证，并同步至 `C:\FineReport_11.0\webapps\webroot\WEB-INF\reportlets\SM_FFI\`。

---

## 三、自动化 Code Review 与 FineReport 11.0 真机引擎校验结果（100% 通过）

已通过 **静态 XML/SQL 全量门禁** + **本地 FineReport 11.0 真实 Java 引擎反序列化（`WorkBook.readStream`）** 双重校验，覆盖全部 6 套 `.cpt`、17 个 WorkSheet、46 个数据集、100 个参数控件：

| CPT 模板 | FR11 引擎 `readStream` | Sheet 数 | 数据集数 | 参数控件数 | 已加载 Sheet 与单元格明细 |
| :--- | :---: | :---: | :---: | :---: | :--- |
| [01_Sales_Dashboard.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/01_Sales_Dashboard.cpt) | **PASS** | 8 | 22 | 31 | `Sales_Analysis`(79)、`Customer_Style_Cover`(59)、`Period_Comparison`(77)、`Sales_Over_Time`(57)、`Rep_Product_Mix`(56)、`Sales_Pct_CoverType`(45)、`Placements`(32)、`Top10_Groups`(46) |
| [02_FiscalSales_Analysis.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/02_FiscalSales_Analysis.cpt) | **PASS** | 2 | 10 | 17 | `Fiscal_Rep_Product_Mix`(56)、`Fiscal_YoY_Comparison`(37) |
| [03_OpenOrders_Backlog.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/03_OpenOrders_Backlog.cpt) | **PASS** | 2 | 6 | 17 | `Open_Orders`(81)、`Open_Orders_NoTotals`(57) |
| [04_Invoice_Search.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/04_Invoice_Search.cpt) | **PASS** | 2 | 3 | 17 | `Invoice_Search`(67)、`Invoice_Line_Drill`(34) |
| [05_Adhoc_Pivot_Analyzer.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/05_Adhoc_Pivot_Analyzer.cpt) | **PASS** | 1 | 2 | 15 | `My_Reports`(58) |
| [06_MasterData_Entry.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/06_MasterData_Entry.cpt) | **PASS** | 2 | 3 | 3 | `FiscalCalendarEntry`(12)、`SalesManagerEntry`(12) |

### 附加 HANA 存储过程热修复（Error `[274]`）
- **根因**：SAP HANA 中 `CEIL(MONTH(d) / 3.0)` 返回 `DECIMAL(17,6)`，经 `TO_NVARCHAR(...)` 转字符串生成 `'Q1.000000'` 与 `'2007-Q1.000000'`，超出 `DW.DIM_CALENDAR.QUARTER_LABEL NVARCHAR(4)` 与 `YEAR_QTR NVARCHAR(10)` 长度上限。
- **修复**：已在 [03_DW_Functions_And_ETL_Procedures.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/03_DW_Functions_And_ETL_Procedures.sql) 与 [03_数仓建表DDL与帆软宽表查询SQL交付包.md](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/03_数仓建表DDL与帆软宽表查询SQL交付包.md) 中全部外包 `TO_INT(CEIL(...))`，保证精确输出 `'Q1'` ~ `'Q4'` 与 `'2007-Q1'` ~ `'2028-Q4'`。

### 本地 FineReport 11 调试 MCP Server（`finereport-local-debug`）
- **服务脚本**：[server.py](file:///c:/software/other/QlikviewBloodAnalysis/tools/finereport-mcp/server.py)（零第三方依赖 Python 3 Stdio MCP Server，详见 [README.md](file:///c:/software/other/QlikviewBloodAnalysis/tools/finereport-mcp/README.md)）
- **全局注册**：已写入 [mcp_config.json](file:///C:/Users/mw-evan/.gemini/config/mcp_config.json)（重启/刷新 MCP 连接后即可在 Agent 中直接调用 `fr_validate_cpt`、`fr_deploy_cpts`、`fr_server_status`、`fr_inspect_cpt`、`fr_read_logs` 5 个工具）。

---

## 四、关联同步更新清单 & 上线联调步骤

### 本次同步更新的文件
1. **6 套升级版 `.cpt` 模板**：[01_Sales_Dashboard.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/01_Sales_Dashboard.cpt) ~ [06_MasterData_Entry.cpt](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/06_MasterData_Entry.cpt)
2. **工程包部署文档**：[README_CPT部署与HANA连接填入指南.md](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/README_CPT部署与HANA连接填入指南.md)
3. **Web 交付门户目录**：[cptCatalog.ts](file:///c:/software/other/QlikviewBloodAnalysis/src/utils/cptCatalog.ts)
4. **评审与差异台账**：本文件 [review.md](file:///c:/software/other/QlikviewBloodAnalysis/review.md) 与 [审核差异.md](file:///c:/software/other/QlikviewBloodAnalysis/审核差异.md)

### 帆软设计器开箱验证步骤
1. 在 FineReport 10/11 设计器中按 [00_HANA数据连接配置模板_datasource.xml](file:///c:/software/other/QlikviewBloodAnalysis/03_高级程序员/帆软CPT报表工程包/00_HANA数据连接配置模板_datasource.xml) 填入 `DS_SM_FFI_HANA`（只读）与 `DS_SM_FFI_HANA_WRITE` 连接信息。
2. 确认 HANA 侧已按顺序跑完 `00` ~ `05` 脚本包且 Java 后端已同步全部 **17 张 `MANWAHCRM` 表**。
3. 将 6 个 `.cpt` 复制至 `webroot/WEB-INF/reportlets/SM_FFI/`，逐个点击“分页预览”，核对：
   - `01_Sales_Dashboard.cpt` 底部 8 个 Sheet 页签是否与 `/设计师/Sales Analysis-*.png` 一致；
   - `02_FiscalSales_Analysis.cpt` 财年 `Rep Product Mix` 与 `YoY` 双 Sheet；
   - `03_OpenOrders_Backlog.cpt` 分组版（含 `Order#` 小计）与 `No Totals` 22 列平铺版；
   - `04_Invoice_Search.cpt` 点击上方 `Invoice#` 是否联动过滤下方 `Invoice Lines`；
   - `05_Adhoc_Pivot_Analyzer.cpt` 切换 `Pick Dimensions` 与勾选 `Pick Metrics` 时列是否自动显隐。
