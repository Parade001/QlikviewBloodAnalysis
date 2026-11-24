# 帆软（FineReport）CPT 报表工程包与 SAP HANA 空白连接部署指南

> **适用版本**：FineReport 10.0 / 11.0+ 设计器与决策平台  
> **UI 视觉还原基准**：100% 依据仓库 `/设计师/` 目录全部 **14 张 QlikView 原稿截图** 完成原汁原味红框主题（`#E60000`）原型布局还原（共 **6 套 `.cpt` / 17 个 WorkSheet**）  
> **数据链路**：Java 后端已建 **`MANWAHCRM` 17 张贴源列存表（14 ERP + 3 手工 Excel）** -> SAP HANA **`DW`** 核心星型列存层 -> **`ADS.V_FR_*`** 6 张宽表视图 -> 本目录 **6 套完整 `.cpt` 报表模板**  
> **连接安全规范**：`00_HANA数据连接配置模板_datasource.xml` 中全部 `url`、`user`、`password` 字段已按要求**留空 (`""`)**，严禁将真实凭据提交至版本库。

---

## 一、工程包完整文件清单（共 7 个核心交付文件 · 17 个 WorkSheet）

| 序号 | 文件名 | 还原的设计师原稿 & WorkSheet 清单 | 绑定数据连接 | 绑定 SAP HANA 视图 / 表 | 核心特性与安全机制 |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **00** | `00_HANA数据连接配置模板_datasource.xml` | SAP HANA JDBC 连接池配置模板（空白待填） | `DS_SM_FFI_HANA`（只读）<br>`DS_SM_FFI_HANA_WRITE`（填报） | `com.sap.db.jdbc.Driver` (`ngdbc.jar`) | `url`/`user`/`password` 全留空；开启 `validationQuery="SELECT 1 FROM DUMMY"` 与读写连接分离 |
| **01** | `01_Sales_Dashboard.cpt` | **M1: Sales Analysis（8 Sheet 还原 9 张截图）**：<br>`Sales_Analysis` / `Customer_Style_Cover` / `Period_Comparison` / `Sales_Over_Time` / `Rep_Product_Mix` / `Sales_Pct_CoverType` / `Placements` / `Top10_Groups` + 完整 `Selections` 参数栏 | `DS_SM_FFI_HANA` | `ADS.V_FR_SALES_LINE_DETAIL`<br>`ADS.V_FR_SALES_INVOICE_HEADER`<br>`ADS.V_FR_OPEN_ORDERS_DETAIL`<br>`ADS.V_FR_AUTH_USER_SCOPE` | QlikView 红框侧边栏（`Sales` 统计卡 + `Sales by Year` + 零扇出抬头审计）、Top15 占比条、绿涨红跌同比、跨表 `Ship+Open` 聚合、按 `CAN_VIEW_COST` 隐藏毛利列 |
| **02** | `02_FiscalSales_Analysis.cpt` | **M2: Fiscal Calendar - Sales Analysis（2 Sheet）**：<br>`Fiscal_Rep_Product_Mix`（1:1 还原财年原稿）<br>`Fiscal_YoY_Comparison`（CY vs PY 财年同比） | `DS_SM_FFI_HANA` | `ADS.V_FR_FISCAL_SALES_SUMMARY`<br>`ADS.V_FR_SALES_LINE_DETAIL`<br>`ADS.V_FR_AUTH_USER_SCOPE` | 顶部 `Fiscal Year / Quarter / Period (01~12)` 多选器 + 右侧 `Sales` 统计与 `Sales by Fiscal Year` 独立侧边栏 + 业务员 `AUP` / `Overall AUP` 对比 |
| **03** | `03_OpenOrders_Backlog.cpt` | **M3: Open Orders（2 Sheet 还原 2 张截图）**：<br>`Open_Orders`（17 列按订单分组含 `Total`）<br>`Open_Orders_NoTotals`（22 列平铺含 `Sold/Late/Tag1/Tag2`） | `DS_SM_FFI_HANA` | `ADS.V_FR_OPEN_ORDERS_DETAIL`<br>`DW.FACT_OPEN_ORDERS`<br>`ADS.V_FR_AUTH_USER_SCOPE` | 顶部并排红头 `Open Dollars` / `Open Qty` / `Backlog & Data Guard` 卡片；逾期浅红、负排产浅黄、`2066` 异常日期浅橙高亮；`Seats` 体积精确还原 |
| **04** | `04_Invoice_Search.cpt` | **M4: Invoice Search（2 Sheet 还原上下分屏原稿）**：<br>`Invoice_Search`（同屏上 `Invoice Header` + 下 `Invoice Lines`）<br>`Invoice_Line_Drill`（单票 SKU 完整打印钻取页） | `DS_SM_FFI_HANA` | `ADS.V_FR_INVOICE_SEARCH`<br>`ADS.V_FR_SALES_LINE_DETAIL`<br>`DW.DIM_CALENDAR`<br>`ADS.V_FR_AUTH_USER_SCOPE` | 万能搜索框 + `LIMIT 2000` 保护；点击上方蓝色 `Invoice#` 超链接即刻联动筛选下方 `Invoice Lines`；完整展示 `Fiscal Period/Qtr/Year` 与抬头-明细差额 |
| **05** | `05_Adhoc_Pivot_Analyzer.cpt` | **M5: My Reports（1 Sheet 还原自助搭积木原稿）**：<br>`My_Reports`（左侧 `Pick Dimensions` + `Pick Metrics` 状态面板 + 右侧红头 `Report`） | `DS_SM_FFI_HANA` | `ADS.V_FR_SALES_LINE_DETAIL`<br>`ADS.V_FR_OPEN_ORDERS_DETAIL`<br>`ADS.V_FR_AUTH_USER_SCOPE` | **严格白名单 `CASE` 动态分组**（18 维度任选 3 级）；勾选 `Pick Metrics`（`Ship Qty/$ / Seats`、`Open Qty/$ / Seats`、`AUP`、`Margin %`）自动条件隐藏未选列 |
| **06** | `06_MasterData_Entry.cpt` | **M6: 主数据应急填报（2 Sheet 统一红头视觉）**：<br>`FiscalCalendarEntry` / `SalesManagerEntry` | `DS_SM_FFI_HANA_WRITE` | `ODS.EXCEL_FISCAL_CALENDAR`<br>`ODS.EXCEL_SALES_MANAGERS_REPS` | 统一 SMI/FFI 红头边框风格；默认由 Java 自动同步 `MANWAHCRM` 3 张手工表，本模板留作管理员应急核查/维护 |

---

## 二、部署与空白 HANA 连接填入步骤（5 分钟上线）

### 第 1 步：放置 SAP HANA 官方 JDBC 驱动
1. 从 SAP HANA 客户端安装目录获取与目标库版本匹配的 **`ngdbc.jar`**；
2. 拷贝至帆软部署目录：`webroot/WEB-INF/lib/ngdbc.jar` 并重启 FineReport 设计器 / Tomcat 服务。

### 第 2 步：填入 SAP HANA 连接信息（当前已故意留空）
1. 在帆软设计器点击 **服务器 -> 定义数据连接**，或参考 `00_HANA数据连接配置模板_datasource.xml` 新建以下两个 JDBC 连接：
   - **`DS_SM_FFI_HANA`**（只读分析账号，建议仅授予 `ADS`、`DW`、`SEC` 的 `SELECT` 权限）
   - **`DS_SM_FFI_HANA_WRITE`**（填报专用账号，仅授予 `ODS.EXCEL_*` 与 `DW.DIM_SALES_MANAGER` 写权限及 `CALL DW.SP_BUILD_DIM_CALENDAR` / `CALL DW.SP_LOAD_DIM_SALES_REP` 权限）
2. 将空白的 `url`、`user`、`password` 替换为实际环境参数：
   - **驱动类**：`com.sap.db.jdbc.Driver`
   - **URL 模板**：`jdbc:sap://<HANA_HOST>:<PORT>/?databaseName=<TENANT_DB>&currentSchema=ADS&reconnect=true&encrypt=true`
   - **测试连接**：点击“测试连接”，返回“连接成功”即可。

### 第 3 步：导入全部 6 个 `.cpt` 模板
1. 将本目录下 `01_Sales_Dashboard.cpt` 至 `06_MasterData_Entry.cpt` 全部复制至帆软工程目录：
   `webroot/WEB-INF/reportlets/SM_FFI/`
2. 使用 FineReport 设计器逐个打开检查参数面板与预览效果（需确保 DBA 已在 SAP HANA 执行完 `03_数仓建表DDL与帆软宽表查询SQL交付包.md` 中的建表、存储过程调用与 `ADS.V_FR_*` 视图发布）。

### 第 4 步：决策平台挂载与权限校验
1. 在帆软决策平台 **管理系统 -> 目录管理** 中，挂载 `SM_FFI` 下的 6 张模板，并按 `SEC.USER_TAB_ACCESS` 分配角色可见性（`06_MasterData_Entry.cpt` 仅开放给财务/IT 管理员）。
2. 在 `06_MasterData_Entry.cpt` 的**填报后事件**中配置调用 `CALL DW.SP_BUILD_DIM_CALENDAR()` 与 `CALL DW.SP_LOAD_DIM_SALES_REP()`，使填报修改实时生效至宽表视图。
3. 使用测试账号（普通业务员 / 销售经理 / 全量管理员）各抽测 1 次，确认 `$fine_username` 行级隔离与成本/毛利列隐藏均准确生效。

---

## 三、上游 `MANWAHCRM` 14 张已建贴源表衔接说明

Java 后端已在 SAP HANA `MANWAHCRM` Schema 下建好全部 14 张 ERP 贴源表：
`BOLCODES`、`CUSTOMERS`、`FFI_CATEGORY`、`FFI_CUSTOMER`、`FFI_INVOICEDETAIL`、`FFI_INVOICEHEADER`、`FFI_OPENORDERS`、`FFI_SALESREP`、`FFI_STYLE`、`INVOICEDETAIL`、`INVOICEHEADER`、`OPENORDERS`、`SALESREPS`、`STYLES`。

**所有 `.cpt` 模板均不直接查询 `MANWAHCRM.*` 原始表**，而是统一读取经 SQLScript 清洗、去重与分区优化后的 **`ADS.V_FR_*`** 宽表视图，从而同时实现：
- 上游 Java 表结构微调仅需调整 `DW` ETL 存储过程，**6 套 `.cpt` 报表零改动**；
- 彻底屏蔽 `FFI_STYLE` 13 倍重复、`INVOICEHEADER x INVOICEDETAIL` 9.78 倍扇出、`2066-03-02` 异常日期及 `QTY_SCHEDULED < 0` 等底层脏数据。
