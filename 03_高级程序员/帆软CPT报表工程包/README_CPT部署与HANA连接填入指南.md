# 帆软（FineReport）CPT 报表工程包与 SAP HANA 空白连接部署指南

> **适用版本**：FineReport 10.0 / 11.0+ 设计器与决策平台  
> **数据链路**：Java 后端已建 **`MANWAHCRM` 14 张贴源列存表** -> SAP HANA **`DW`** 核心星型列存层 -> **`ADS.V_FR_*`** 6 张宽表视图 -> 本目录 **6 套完整 `.cpt` 报表模板**  
> **连接安全规范**：`00_HANA数据连接配置模板_datasource.xml` 中全部 `url`、`user`、`password` 字段已按要求**留空 (`""`)**，严禁将真实凭据提交至版本库。

---

## 一、工程包完整文件清单（共 7 个核心交付文件）

| 序号 | 文件名 | 对应业务模块 / 用途 | 绑定数据连接 | 绑定 SAP HANA 视图 / 表 | 核心特性与安全机制 |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **00** | `00_HANA数据连接配置模板_datasource.xml` | SAP HANA JDBC 连接池配置模板（空白待填） | `DS_SM_FFI_HANA`（只读）<br>`DS_SM_FFI_HANA_WRITE`（填报） | `com.sap.db.jdbc.Driver` (`ngdbc.jar`) | `url`/`user`/`password` 全留空；开启 `validationQuery="SELECT 1 FROM DUMMY"` 与读写连接分离 |
| **01** | `01_Sales_Dashboard.cpt` | **M1: SALES**（常规销售与毛利分析看板） | `DS_SM_FFI_HANA` | `ADS.V_FR_SALES_LINE_DETAIL`<br>`ADS.V_FR_SALES_INVOICE_HEADER`<br>`ADS.V_FR_AUTH_USER_SCOPE` | 明细与抬头**双数据集物理隔离**（杜绝 5.87x–9.78x 扇出）；加权毛利率公式 `=IF(H7=0,0,J7/H7)`；按 `CAN_VIEW_COST` 隐藏成本/毛利列 |
| **02** | `02_FiscalSales_Analysis.cpt` | **M2: FISCALSALES**（财年同比分析） | `DS_SM_FFI_HANA` | `ADS.V_FR_FISCAL_SALES_SUMMARY`<br>`ADS.V_FR_AUTH_USER_SCOPE` | 当财年 `CY` vs 上财年 `PY` 自动并排对比、YoY 差额/增长率及双财年加权毛利率公式 |
| **03** | `03_OpenOrders_Backlog.cpt` | **M3: OPENORDERS**（在手未结订单与逾期监控） | `DS_SM_FFI_HANA` | `ADS.V_FR_OPEN_ORDERS_DETAIL`<br>`ADS.V_FR_AUTH_USER_SCOPE` | `UNIQUEARRAY` 精确唯一订单数；逾期浅红、负排产黄色、`2066` 异常日期橙色条件预警；自动展示清洗后 `QTY_SCHEDULED_CLEAN` |
| **04** | `04_Invoice_Search.cpt` | **M4: INVOICESEARCH**（发票双口径检索与行钻取） | `DS_SM_FFI_HANA` | `ADS.V_FR_INVOICE_SEARCH`<br>`ADS.V_FR_SALES_LINE_DETAIL`<br>`ADS.V_FR_AUTH_USER_SCOPE` | 主 Sheet `LIMIT 2000` 保护 + 发票号超链接联动钻取 `InvoiceLineDetail` 副 Sheet；同屏展示抬头净额、明细净额与差额归因 |
| **05** | `05_Adhoc_Pivot_Analyzer.cpt` | **M5: Ad-Hoc**（自助动态维度/指标交叉透视） | `DS_SM_FFI_HANA` | `ADS.V_FR_SALES_LINE_DETAIL`<br>`ADS.V_FR_AUTH_USER_SCOPE` | **严格白名单 `CASE` 动态分组**（杜绝动态列名拼接引发 SQL 注入）；11 个主维度 × 7 个次维度自由切换 |
| **06** | `06_MasterData_Entry.cpt` | **M6: 主数据在线填报**（替代本地 3 份 `.xls`） | `DS_SM_FFI_HANA_WRITE` | `ODS.EXCEL_FISCAL_CALENDAR`<br>`ODS.EXCEL_SALES_MANAGERS_REPS` | 双 Sheet 填报（财年日历 + 销售经理汇报线），内置 `BuiltInSQLSubmiter` 智能提交；仅限管理员角色访问 |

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
