# SMI & FFI：QlikView 源 CSV/XLS 全量与增量策略、SAP HANA 表加载机制及 3 份 P0 Excel 双轨建表评估

> **文档定位**：本 README 面向 **项目经理、SAP HANA DBA、Java/ETL 工程师与帆软报表开发者**，基于仓库全部 QlikView 脚本（`factsInvoices`、`factsInvoices_FFI`、`dimCalendar`、`dimCustomer`、`dimSalesReps`、`factOpenOrders`）、真实源数据（16 份 CSV + 3 份新增 `.xls`）、以及现行生产 SQL 基线（[SAP_HANA可执行数据库运行脚本包](./02_DBA架构师/SAP_HANA可执行数据库运行脚本包/README_SAP_HANA数据库完整运行操作手册.md)）完成逐行代码与数据级逆向审计。  
> **重要边界声明**：本次交付按评审要求 **暂不直接修改现行 `00~05*.sql` 生产基线脚本**；所有针对新增 3 份 `.xls` 与增量边界的 **双轨兼容（MANWAHCRM 贴源 + 帆软填报合并）建表与 ETL 改造方案** 均在本 README 第四章完整列出，待 DBA 与项目经理评审签字后再合入生产 SQL 包。变更差异记录详见根目录 [审核差异.md](./审核差异.md)。

---

## 目录

1. [一页纸核心结论速览](#一页纸核心结论速览)
2. [一、QlikView 同步源 CSV 与 XLS 全量 vs. 增量全景拆解](#一qlikview-同步源-csv-与-xls-全量-vs-增量全景拆解)
3. [二、SAP HANA 数据库各表全量重跑与增量业务逻辑深度剖析](#二sap-hana-数据库各表全量重跑与增量业务逻辑深度剖析)
4. [三、新增 3 份 P0 手工 Excel（`.xls`）逆向数据审计与 5 项实测风险](#三新增-3-份-p0-手工-excelxls逆向数据审计与-5-项实测风险)
5. [四、下游 HANA 建表与 ETL 改造评估（双轨兼容建议方案，暂未改写生产 SQL）](#四下游-hana-建表与-etl-改造评估双轨兼容建议方案暂未改写生产-sql)
6. [五、根目录 `code-view` Agent Skill 与 `/审核差异.md` 治理机制](#五根目录-code-view-agent-skill-与-审核差异md-治理机制)

---

## 一页纸核心结论速览

| 核查问题 | 实测结论（基于脚本与源数据逐行验证） | 对应章节 |
| :--- | :--- | :--- |
| **1. QlikView 源 CSV 哪些做全量、哪些做增量？** | **不存在行级 CDC 增量。** 所有维度 CSV（`Customers`、`SalesReps`、`Styles`、`BOLCodes`、`FFI_*`）、两份在手订单快照（`OpenOrders.csv`、`FFI_OpenOrders.csv`）及 3 份 `.xls` 全部为 **全量覆盖重写 QVD**；仅 **4 组年度发票 CSV（SMI/FFI 的 Header + Detail）** 采用 **“按年分片伪增量”**——旧年份代码段用 `//` 注释冻结（SMI 冻结 2008–2017、活跃重跑 2018–2025；FFI 冻结 2014–2018、活跃重跑 2019–2026），每次调度重跑活跃窗口年份 `.qvd` 后用通配符 `*.qvd` 合并。 | [第一章](#一qlikview-同步源-csv-与-xls-全量-vs-增量全景拆解) |
| **2. SAP HANA 哪些表全量重跑？有没有增量业务逻辑？** | **有且仅有分区级（按 `INVOICE_YEAR`）增量业务逻辑**，落在 `DW.FACT_INVOICE_HEADER` 与 `DW.FACT_INVOICE_DETAIL` 两张发票事实表（通过 `SP_RUN_DAILY_ETL(IV_RELOAD_YEAR)` 执行当年 `DELETE + INSERT`，并保护 `IS_HISTORICAL_ARCHIVE = 1` 历史冻结归档）。其余 **6 张维度表为全表扫描 + 幂等 `MERGE`（Upsert）**，**2 张表为全量 `TRUNCATE + INSERT`**（`DW.FACT_OPEN_ORDERS` 快照、`DW.BRIDGE_PRODUCT_STYLE_GROUP` 桥接表）。存在 **1 月跨年延迟入账盲区**，建议在 1 月自动回溯重跑上一年。 | [第二章](#二sap-hana-数据库各表全量重跑与增量业务逻辑深度剖析) |
| **3. 新增的 3 份 `.xls` 同步入 HANA 后，下游建表/ETL 是否需要改造？** | **明确结论：需要改造（识别出 5 项阻塞/口径级缺口）。** 实测发现：(1) `SalesManagers_SalesReps.xls` 存在 **2 组精确重复主键**（`FFI-510`、`SMI-238`），直接入库会触发主键冲突报错；(2) `FiscalCalendar.xls` 在 **FY2025 缩短为 9 个月、FY2026 起改为 4 月 1 日起始（对齐敏华控股 4-3 月财年）** 且季度值为 `Q1~Q4`，而现行 SQL 兜底生成 `FQ1~FQ4`，会撕裂为 8 个季度；(3) `SalesManagers.xls` 含 `CompanyCode` 列且现行 `ODS.EXCEL_SALES_MANAGERS` 缺失该列；(4) `MANWAHCRM` 当前仅有 14 表，需按 **双轨兼容方案** 扩展至 **17 表** 并建立合并优先视图（帆软填报 `ODS.EXCEL_*` 优先覆盖 `MANWAHCRM.*` 贴源）。 | [第三章](#三新增-3-份-p0-手工-excelxls逆向数据审计与-5-项实测风险) & [第四章](#四下游-hana-建表与-etl-改造评估双轨兼容建议方案暂未改写生产-sql) |

---

## 一、QlikView 同步源 CSV 与 XLS 全量 vs. 增量全景拆解

通过逐行比对根目录 6 套 QlikView 抽取脚本（`dimCalendar/LoadScript.txt`、`dimCustomer/LoadScript.txt`、`dimSalesReps/LoadScript.txt`、`factOpenOrders/LoadScript.txt`、`factsInvoices`、`factsInvoices_FFI`）与 `0831_Origin_Qlikview_Qvw(面向开发)/` 下的全部真实文件，确认 QlikView 同步策略分为 **两大类**：

### 1.1 全量覆盖类源文件（每次调度 100% 重读并覆盖目标 QVD）

| 公司域 | 源文件（CSV / XLS） | 实测样本行数 | 所在 QlikView 脚本 | QVD 产出物 | 加载模式与机制说明 |
| :---: | :--- | :---: | :--- | :--- | :--- |
| **SMI** | `OpenOrders.csv` | 13,325 行 | `factOpenOrders/LoadScript.txt` | `factsOpenOrders.qvd` | **全量快照覆盖**：每次重载全量截断内存表并与 FFI 拼接，仅反映当前未发货积压状态 |
| **FFI** | `FFI_OpenOrders.csv` | 9,066 行 | `factOpenOrders/LoadScript.txt` | `factsOpenOrders.qvd` | **全量快照覆盖**：同上，通过 `Concatenate` 与 SMI 合并 |
| **SMI** | `Customers.csv` | 源服务器 | `dimCustomer/LoadScript.txt` | `dimCustomer.qvd` | **全量重建**：构造 `CustomerGroupSFI`（`Mapping LOAD`）跨公司大客户组母映射 |
| **FFI** | `FFI_Customer.csv` | 3,901 行 | `dimCustomer/LoadScript.txt` | `dimCustomer.qvd` | **全量重建**：通过 `ApplyMap('CustomerGroupSFIMap', SACustomerCode)` 映射至 SMI 大客户组 |
| **SMI** | `SalesReps.csv` | 源服务器 | `dimSalesReps/LoadScript.txt` | `dimSalesReps.qvd` | **全量重建**：与经理映射表关联 |
| **FFI** | `FFI_SalesRep.csv` | 68 行 | `dimSalesReps/LoadScript.txt` | `dimSalesReps.qvd` | **全量重建**：`Concatenate` 拼入统一业务员维表 |
| **FFI** | `FFI_Category.csv` | 105 行 | `factsInvoices_FFI` & `factOpenOrders` | 嵌入事实 QVD | **全量 Mapping 维表**：提供产品大类与标准费率（`StandardPct`） |
| **FFI** | `FFI_Style.csv` | 29,661 行 | `factsInvoices_FFI` | 嵌入事实 QVD | **全量维表（含 689 个重复款号，最多重复 13 次）**：需在数仓层去重防笛卡尔积 |
| **SMI** | `Styles.csv` / `BOLCodes.csv` | 源服务器 | `factsInvoices` & `factOpenOrders` | 嵌入事实 QVD | **全量维表**：提供款式体积（`Cube`）与发运方式代码（`BOLCode`） |
| **双公司** | **`FiscalCalendar.xls`** *(新增补齐)* | **7,030 行** | `dimCalendar/LoadScript.txt` | `dimCalendar.qvd` | **全量手工维表**：提供 `2008-01-01 ~ 2027-03-31` 非线性财年映射（`FiscalDate` 页签） |
| **双公司** | **`SalesManagers.xls`** *(新增补齐)* | **9 行** | `dimSalesReps/LoadScript.txt` | `dimSalesReps.qvd` | **全量手工维表**：提供销售经理 ID、姓名及归属公司（`List` 页签） |
| **双公司** | **`SalesManagers_SalesReps.xls`** *(新增补齐)* | **125 行** | `dimSalesReps/LoadScript.txt` | `dimSalesReps.qvd` | **全量手工维表**：提供业务员→销售经理映射（`List` 页签，含 2 组重复主键） |

### 1.2 按年分片“伪增量”类源文件（冻结旧年注释 + 活跃窗口按年重跑 + 通配符合并）

QlikView 脚本中 **没有任何 `WHERE LastModifiedDate > $(vLastReload)` 或时间戳水位线 CDC 逻辑**。所谓的“增量”本质上是 **人工按年份切片维护脚本 Tab**：

| 公司域 | 源文件组合（按年分文件） | 历史冻结年份（脚本 `//` 注释） | 活跃重跑窗口（每次调度全量重写当年 QVD） | 合并机制与脚本证据 |
| :---: | :--- | :---: | :---: | :--- |
| **SMI** | `InvoiceHeaderYYYY.csv`<br>`InvoiceDetailYYYY.csv` | **2008 – 2017**（10 年，已注释固化为静态 `factsInvoicesYYYY.qvd`） | **2018 – 2025**（8 年，每次调度重新读取 CSV 并覆盖对应年份 `.qvd`） | 见根目录 `factsInvoices`（1,570 行）：最后执行 `LOAD * FROM [factsInvoices*.qvd] (qvd); STORE ... INTO factsInvoices.qvd`。*注：该历史脚本快照尚未新增 2026 Tab。* |
| **FFI** | `FFI_InvoiceHeaderYYYY.csv`<br>`FFI_InvoiceDetailYYYY.csv` | **2014 – 2018**（5 年，已注释固化为静态 `FFI_factsInvoicesYYYY.qvd`） | **2019 – 2026**（8 年，每次调度重新读取 CSV 并覆盖对应年份 `.qvd`） | 见根目录 `factsInvoices_FFI`（1,018 行）：最后执行 `LOAD * FROM [FFI_factsInvoices*.qvd] (qvd); STORE ... INTO factsInvoices_FFI.qvd`。*注：仓库样本中缺 `FFI_InvoiceDetail2023.csv`（仅有 2023 Header 16,582 行）。* |

```mermaid
flowchart LR
    subgraph Full["全量覆盖源 (10+ CSV + 3 XLS)"]
        F1[Customers / SalesReps / Styles / BOLCodes / FFI_* 维表]
        F2[OpenOrders.csv & FFI_OpenOrders.csv<br/>在手订单实时快照]
        F3[3份新增 P0 XLS<br/>FiscalCalendar / SalesManagers / Map]
    end

    subgraph Yearly["按年分片伪增量源 (4 组发票 CSV)"]
        Y1["历史冻结区 (// 注释跳过 CSV)<br/>SMI: 2008~2017 | FFI: 2014~2018"]
        Y2["活跃重跑区 (按年重写 QVD)<br/>SMI: 2018~2025 | FFI: 2019~2026"]
    end

    F1 --> Q1[覆盖重写 dim*.qvd]
    F2 --> Q2[覆盖重写 factsOpenOrders.qvd]
    F3 --> Q1
    Y1 -.静态只读 .qvd.-> Q3["通配符合并 *.qvd<br/>factsInvoices.qvd / factsInvoices_FFI.qvd"]
    Y2 -->|每次重载按年覆盖| Q3
```

---

## 二、SAP HANA 数据库各表全量重跑与增量业务逻辑深度剖析

结合 Java 后端已落地的 `MANWAHCRM` 14 张物理表结构（见 [14张物理表DDL参考](./public/assets/aistudio/14_____869388f9.sql)）及 DBA 现行可执行脚本包（[01_ODS_AdapterViews_And_ConfigTables.sql](./02_DBA架构师/SAP_HANA可执行数据库运行脚本包/01_ODS_AdapterViews_And_ConfigTables.sql)、[02_DW_SEC_PhysicalTables.sql](./02_DBA架构师/SAP_HANA可执行数据库运行脚本包/02_DW_SEC_PhysicalTables.sql)、[03_DW_Functions_And_ETL_Procedures.sql](./02_DBA架构师/SAP_HANA可执行数据库运行脚本包/03_DW_Functions_And_ETL_Procedures.sql)），SAP HANA 全链路各表的加载机制与增量业务逻辑拆解如下：

### 2.1 贴源层 `MANWAHCRM`（现行 14 张物理表）写入特征

所有 14 张 `MANWAHCRM` 物理表均为 **无主键列存表**，且统一携带系统同步时间戳列 `LOAD_TIME TIMESTAMP`；其中 4 张发票表额外携带年份列 `YEAR NVARCHAR(4)`：

| 表分类 | `MANWAHCRM` 物理表清单 | 同步粒度 | 下游 `ODS.V_SRC_*` 防重/截断保护逻辑 |
| :--- | :--- | :--- | :--- |
| **维表（8 张）** | `BOLCODES`、`CUSTOMERS`、`SALESREPS`、`STYLES`、`FFI_CATEGORY`、`FFI_CUSTOMER`、`FFI_SALESREP`、`FFI_STYLE` | Java 全量覆盖或批次追加 | `DW.SP_LOAD_DIM_*` 内按业务主键 `ROW_NUMBER() OVER (PARTITION BY ... ORDER BY LOAD_TIME DESC)` 自动取最新批次，兼容全量覆盖与批次追加两种写入方式 |
| **在手订单快照（2 张）** | `OPENORDERS`、`FFI_OPENORDERS` | 每日全量快照 | `ODS.V_SRC_SMI_OPEN_ORDERS` 与 `ODS.V_SRC_FFI_OPEN_ORDERS` 内通过 `WHERE LOAD_TIME = (SELECT MAX(LOAD_TIME) ...)` 自动锁定最新一批次，防止 Java 历史追加导致订单翻倍 |
| **发票事实源（4 张）** | `INVOICEHEADER`、`INVOICEDETAIL`、`FFI_INVOICEHEADER`、`FFI_INVOICEDETAIL` | 按 `YEAR` 年份分片写入 | 配合 `LOAD_TIME DESC` 去重与 `DW.SP_LOAD_FACT_INVOICES_*` 的 `IV_RELOAD_YEAR` 参数实现按年分区增量重算 |

### 2.2 数仓层 `DW` / `SEC` / `ODS.EXCEL_*` 各表加载策略全景表

| Schema.表名 | 存储过程入口 | 实际加载方式 | 是否存在增量业务逻辑 | 核心业务逻辑与幂等保障细节 |
| :--- | :--- | :---: | :---: | :--- |
| **`DW.FACT_INVOICE_HEADER`** | `SP_LOAD_FACT_INVOICES_SMI`<br>`SP_LOAD_FACT_INVOICES_FFI` | **分区级增量**（`DELETE + INSERT`） | **是（按年分区增量）** | 传入 `IV_RELOAD_YEAR`（如 `2026`）：仅删改当年分区且强制带 `AND IS_HISTORICAL_ARCHIVE = 0`，避免误删 2008–2018 冷归档数据；传 `NULL` 则全量重算非归档年份 |
| **`DW.FACT_INVOICE_DETAIL`** | `SP_LOAD_FACT_INVOICES_SMI`<br>`SP_LOAD_FACT_INVOICES_FFI` | **分区级增量**（`DELETE + INSERT`） | **是（按年分区增量）** | 同上；按 `(COMPANY_CODE, INVOICE_YEAR, INVOICE_NO, ORDER_NO, LINE_SEQ)` 与 `LOAD_TIME DESC` 去重后写入，彻底解耦抬头与明细消除 5.87x–9.78x 扇出 |
| **`DW.FACT_OPEN_ORDERS`** | `SP_LOAD_FACT_OPEN_ORDERS` | **全量重跑**（`TRUNCATE + INSERT`） | **否（快照语义必须全量）** | 在手未结订单属于“时点存量快照”——昨日已发货订单今日会从 ERP 消失，若做增量 Merge 会残留幽灵订单，因此 `TRUNCATE + INSERT` 是唯一正确的业务语义 |
| **`DW.BRIDGE_PRODUCT_STYLE_GROUP`** | `SP_LOAD_DIM_PRODUCT` | **全量重跑**（`TRUNCATE + INSERT`） | **否（全量重建桥接）** | 将 `FFI_STYLE` 一对多重复的 `(STYLE, STYLE_GROUP)`（最多 13 倍重复）拆出独立桥接表，每次全量刷新 |
| **`DW.DIM_CALENDAR`** | `SP_BUILD_DIM_CALENDAR` | **全量扫描 + `MERGE`** | 否（全量 2007–2035 日历） | 用 `SERIES_GENERATE_DATE` 生成 10,592 天日历，结合 `ODS.EXCEL_FISCAL_CALENDAR` 覆盖财年字段 |
| **`DW.DIM_SALES_MANAGER`** | `SP_LOAD_DIM_SALES_REP` | **全量扫描 + `MERGE`** | 否（小维表 Upsert） | 来源 `ODS.EXCEL_SALES_MANAGERS`，自动补齐默认 `ID=0 (Unassigned)` 兜底行 |
| **`DW.DIM_SALES_REP`** | `SP_LOAD_DIM_SALES_REP` | **全量扫描 + `MERGE`** | 否（小维表 Upsert） | 合并 `MANWAHCRM.SALESREPS` + `FFI_SALESREP` 并左联 `ODS.EXCEL_SALES_MANAGERS_REPS` |
| **`DW.DIM_CUSTOMER`** | `SP_LOAD_DIM_CUSTOMER` | **全量扫描 + `MERGE`** | 否（全量 Upsert） | 先建 SMI 客户再回查 `CustomerGroupSFI` 映射 FFI 客户，支持 `LOAD_TIME DESC` 去重 |
| **`DW.DIM_PRODUCT`** | `SP_LOAD_DIM_PRODUCT` | **全量扫描 + `MERGE`** | 否（全量 Upsert） | FFI 款式按非 `XXX` 活跃系列优先去重；SMI 款式合并 `STYLES` 体积与特征字段 |
| **`DW.DIM_PRODUCT_TYPE`** | `SP_LOAD_DIM_PRODUCT` | **全量扫描 + `MERGE`** | 否（小维表 Upsert） | 来源 `FFI_CATEGORY` 与 SMI 大类码值 |
| **`ODS.EXCEL_*`（3 张手工表）** | 初始导入 + `06_MasterData_Entry.cpt` | **手工填报 `MERGE`** | 人工维护 | 现行设计仅依赖一次性导入 + 帆软填报，**尚未对接 `MANWAHCRM` 自动同步通道**（见第四章双轨改造方案） |
| **`SEC.*`（2 张权限表）** | 管理员维护 | **静态配置表** | 人工维护 | 承载 `$fine_username` 行级客户范围与 4 页签访问控制 |

### 2.3 增量业务逻辑深度诊断：能分析出什么？还缺什么？

从 `03_DW_Functions_And_ETL_Procedures.sql` 的总控入口 `DW.SP_RUN_DAILY_ETL(IV_RELOAD_YEAR INTEGER DEFAULT NULL)` 可以清晰反推出 **4 层增量业务设计 + 2 个现存盲区**：

1. **已落地的增量核心逻辑**：
   - **年度分区隔离（`RANGE(INVOICE_YEAR)`）**：发票表按年份物理分区，日常传入 `YEAR(CURRENT_DATE)` 仅重算当年（例如 2026 年 ~3.3 万行 FFI 明细），耗时控制在数秒内，不动往年分区。
   - **冷热分层防误删锁（`IS_HISTORICAL_ARCHIVE = 1`）**：所有 `DELETE` 语句均硬编码 `AND IS_HISTORICAL_ARCHIVE = 0`，即使运维误传 `IV_RELOAD_YEAR = NULL` 跑全量，也绝对不会误删从 2008–2018 历史 QVD 抢救导入的冷归档记录。
   - **无主键贴源表防重护城河（`LOAD_TIME DESC`）**：由于 Java 写入 `MANWAHCRM` 无物理主键，存储过程通过窗口函数 `ROW_NUMBER() OVER (PARTITION BY 业务键 ORDER BY LOAD_TIME DESC)` 兜底，确保同一单据重复同步不翻倍。
   - **业务无行级 CDC 的根本原因**：SMI/FFI 源 ERP 导出的 CSV 中 **没有任何 `UpdateTime`、`RowVersion` 或软删除标志位**，且财务存在开票后回溯调账/红冲（Credit Memo）可能修改历史行折扣。因此“按年分区 `DELETE + INSERT`”是无 CDC 源系统下 **最稳妥且财务口径 100% 一致** 的增量模式。
2. **识别出的 2 个增量业务盲区（建议在后续迭代加固）**：
   - **盲区 A — 跨年 1 月份延迟入账漏数**：现行 `05_Run_Initial_Daily_And_UAT_Audit.sql` 每日调度调用 `CALL DW.SP_RUN_DAILY_ETL(YEAR(CURRENT_DATE));`。每年 **1 月 1 日 – 1 月 15 日** 期间，工厂或财务常会补开/修正上一年 12 月末的跨年发票或红字发票；若只刷当年，上一年的年末修正数据将永远不会进入 `DW`。**建议**：在 `SP_RUN_DAILY_ETL` 内增加判断——当 `MONTH(CURRENT_DATE) = 1` 且 `IV_RELOAD_YEAR = YEAR(CURRENT_DATE)` 时，自动顺带重跑 `IV_RELOAD_YEAR - 1`！
   - **盲区 B — Java 补灌往年历史数据无感知**：若 Java 某天重导了 2023 或 2024 年的 `MANWAHCRM.*INVOICE*` 表（如补齐 `FFI_InvoiceDetail2023.csv`），每日仅传当年的调度不会触发 2023 年刷新。**建议**：可增加基于 `ETL_WATERMARK` 的按年 `MAX(LOAD_TIME)` 变动检测，或明确规定补导历史年后手工调用一次 `CALL DW.SP_RUN_DAILY_ETL(2023)`。

---

## 三、新增 3 份 P0 手工 Excel（`.xls`）逆向数据审计与 5 项实测风险

仓库近期已补齐项目经理此前标注缺失的 **3 份 P0 手工配置 Excel**（位于 `0831_Origin_Qlikview_Qvw(面向开发)/` 且已在 `md/` 下转译核验）。逐行解析这 3 份真实文件并与现行 SQL 基线（`01_ODS`、`02_DW`、`03_ETL`）交叉比对后，发现 **5 项关键实测事实与潜在生产报错隐患**：

### 3.1 `FiscalCalendar.xls`（7,030 行，`FiscalDate` 页签）

- **原始字段结构**：`Date | FiscalYear | FiscalQuarter | FiscalPeriod`（覆盖 `2008-01-01` 至 `2027-03-31`，共 **7,030 行**）。
- **核心业务发现 1 — 非算法可推算的财年重大变更（对齐敏华控股 4–3 月财年）**：
  - **FY2008 – FY2024**：传统 52/53 周财年，起始日落在每年 6 月底或 7 月初（如 `2008-06-29`、`2024-06-30`）。
  - **FY2025（过渡短财年，仅 9 个月）**：起始于 `2025-06-29`，提前终止于 **`2026-03-31`**。
  - **FY2026（新财年口径）**：自 **`2026-04-01` 至 `2027-03-31`**，全面切换为与母公司敏华控股（Man Wah Holdings）一致的 **4 月 1 日 – 次年 3 月 31 日** 财年制度！
  - **架构结论**：绝不能用简单 SQL 日期偏移公式替代此表，必须作为权威主数据持久化入库！
- **实测代码冲突（缺陷 #1 — 季度字符串格式撕裂）**：
  - `FiscalCalendar.xls` 内的 `FiscalQuarter` 真实值为 **`Q1`、`Q2`、`Q3`、`Q4`**。
  - 现行 `03_DW_Functions_And_ETL_Procedures.sql` 第 112–120 行的兜底逻辑（针对 `2007` 年或 `2027-04-01` 之后未覆盖日期）生成的却是 **`FQ1`、`FQ2`、`FQ3`、`FQ4`**！
  - **后果**：一旦跨期查询或在帆软 `02_FiscalSales_Analysis.cpt` 按季度分组，报表会出现 **`Q1/Q2/Q3/Q4` 与 `FQ1/FQ2/FQ3/FQ4` 共 8 个季度** 的口径分裂。

### 3.2 `SalesManagers.xls`（9 行，`List` 页签）

- **原始字段结构**：`CompanyCode | SalesManager_ID | SalesManager_Name`（共 **9 行**，覆盖 SMI 与 FFI 经理名单）。
- **核心业务发现 2 — 跨公司共享经理规则**：
  - 例如 `SalesManager_ID = 130`（`Al Matthews`）在 `SalesManagers.xls` 中标注 `CompanyCode = SMI`，但在 `SalesManagers_SalesReps.xls` 中同时管理大量 `SMI` 与 `FFI` 业务员！因此 `SalesManager_ID` 是 **跨公司全局唯一键**，不能按 `(CompanyCode, SalesManager_ID)` 硬拆导致关联丢失。
- **实测代码冲突（缺陷 #2 — `ODS.EXCEL_SALES_MANAGERS` 缺失 `COMPANY_CODE` 列）**：
  - 现行 `01_ODS_AdapterViews_And_ConfigTables.sql` 创建的 `ODS.EXCEL_SALES_MANAGERS` 仅有 `(SALES_MANAGER_ID, SALES_MANAGER_NAME, IS_ACTIVE, UPDATED_BY, UPDATED_AT)`，丢失了源 Excel 中的 `CompanyCode` 归属属性。

### 3.3 `SalesManagers_SalesReps.xls`（125 行，`List` 页签 + 3 个历史工作表）

- **多 Sheet 结构隐患**：该文件实际包含 **4 个工作表**——`List`（正式生效页，125 行）、`List_24-05-06`（历史备份）、`FromJim`（沟通稿）、`List2Update`（待更新草稿），且 `List` 页签右侧还包含空列与业务批注说明列（`Unnamed: 5 ~ Unnamed: 8`）。同步工具（Java / QlikView）必须 **严格锁定 `List` 页签并仅读取前 5 列**（`CompanyCode | SalesRepCode | SalesRepName | SalesManager_ID | SalesManager_Name`）。
- **实测阻塞级 Bug（缺陷 #3 — 存在 2 组精确重复主键，直接入库必然崩溃）**：
  - 对 `List` 页签 125 行按 `(CompanyCode, SalesRepCode)` 查重，实测存在 **2 组 100% 重复的复合主键**：

| 冲突复合主键 `(CompanyCode, SalesRepCode)` | 源表行 1 (`SalesRepName` / `MgrID`) | 源表行 2 (`SalesRepName` / `MgrID`) | 现行 SQL 影响 |
| :--- | :--- | :--- | :--- |
| **`FFI` + `510`** | `Doug Parr`（经理 `130` Al Matthews） | `Michael Womack`（经理 `130` Al Matthews） | 现行 `ODS.EXCEL_SALES_MANAGERS_REPS` 定义了 `PRIMARY KEY (COMPANY_CODE, SALES_REP_CODE)`，直接 `INSERT` 会触发 **HANA 唯一约束冲突（Unique Constraint Violation）直接中断任务**；且若进入未去重视图做 `LEFT JOIN`，会导致 `FFI-510` 全部销售业绩 **2 倍扇出翻倍**！ |
| **`SMI` + `238`** | `Doug Parr`（经理 `130` Al Matthews） | `Michael Womack`（经理 `130` Al Matthews） | 同上：触发主键冲突或导致 `SMI-238` 全部销售额 **2 倍翻倍**（疑似业务员离职交接或双人共管区域，历史未清理旧行）。 |

### 3.4 历史文档命名与链接纠偏（缺陷 #4）

- 旧版 README 中曾误将表名写为 `ODS.EXCEL_SALES_MGR_REP_MAP`，而现行 `01_ODS` 与 `06_MasterData_Entry.cpt` 实际物理表名为 **`ODS.EXCEL_SALES_MANAGERS_REPS`**；同时旧版文档包含本地 Windows `file:///c:/...` 失效路径，本次已全部修正为仓库相对路径。

---

## 四、下游 HANA 建表与 ETL 改造评估（双轨兼容建议方案，暂未改写生产 SQL）

### 4.1 综合评估结论：是否需要修改下游 SQL 建表与 ETL 程序？

> **明确结论：需要做小范围、低风险的“双轨兼容”增量改造（涉及 3 张新增 `MANWAHCRM` 贴源表 + 3 个 `ODS` 合并视图 + 3 处存储过程微调），且可做到对现行 6 套帆软 `.cpt` 报表（含 `06_MasterData_Entry.cpt`）与 6 张 `ADS.V_FR_*` 宽表 100% 零破坏兼容。**
>
> *执行约束说明*：按照本次评审决策，现行 `02_DBA架构师/SAP_HANA可执行数据库运行脚本包/00~05*.sql` **保持原状未作修改**；以下完整 DDL/ETL 建议草案供 DBA、Java 后端与项目经理联合评审后按单落库。

### 4.2 双轨兼容目标架构图（`MANWAHCRM` 14 表 → 17 表 + 帆软填报优先合并）

为什么推荐 **双轨兼容（而非二选一）**？
- **过渡期（双轨并行期）**：业务仍习惯修改本地 3 份 `.xls`，由 Java/QlikView 定时同步入 `MANWAHCRM` 新增的 3 张无主键贴源表（保持与现有 14 表完全一致的 `LOAD_TIME` 写入规范，永不因脏数据/重复键导致同步中断）。
- **稳态期（帆软上线后）**：财务/业务总监通过 `06_MasterData_Entry.cpt` 在线维护 `ODS.EXCEL_*` 物理表；`ODS.V_MERGED_*` 合并视图强制规定 **“帆软填报 (`ODS.EXCEL_*`, 优先级 1) > 贴源自动同步 (`MANWAHCRM.*`, 优先级 2)”**，实现平滑无缝切换，旧 Excel 停用后零改造即可完全切换至纯帆软填报！

```mermaid
flowchart TB
    subgraph Src["双轨数据源"]
        XLS["轨道 A：3 份共享目录 .xls<br/>FiscalCalendar / SalesManagers / SalesManagers_SalesReps<br/>(Java / QlikView 定时同步)"]
        CPT["轨道 B：帆软在线填报<br/>06_MasterData_Entry.cpt<br/>(业务 / 财务 Web 维护)"]
    end

    subgraph Raw["贴源与配置存储层"]
        M1["MANWAHCRM.FISCAL_CALENDAR (新增表15)<br/>无主键 + LOAD_TIME"]
        M2["MANWAHCRM.SALES_MANAGERS (新增表16)<br/>无主键 + LOAD_TIME"]
        M3["MANWAHCRM.SALES_MANAGERS_REPS (新增表17)<br/>无主键 + ROW_NUM + LOAD_TIME"]
        E1["ODS.EXCEL_FISCAL_CALENDAR (已有)"]
        E2["ODS.EXCEL_SALES_MANAGERS (已有+建议增COMPANY_CODE)"]
        E3["ODS.EXCEL_SALES_MANAGERS_REPS (已有)"]
    end

    subgraph Merge["ODS 双轨合并与清洗层 (新增 3 视图)"]
        V1["ODS.V_MERGED_FISCAL_CALENDAR<br/>优先级: ODS.EXCEL(1) > MANWAHCRM(2)<br/>统一季度格式 Q1~Q4"]
        V2["ODS.V_MERGED_SALES_MANAGERS<br/>优先级: ODS.EXCEL(1) > MANWAHCRM(2)"]
        V3["ODS.V_MERGED_SALES_MANAGERS_REPS<br/>优先级: ODS.EXCEL(1) > MANWAHCRM(2)<br/>按 ROW_NUMBER 去重防 FFI-510/SMI-238 冲突"]
    end

    subgraph DW["数仓层 (DW) & 宽表层 (ADS)"]
        D1["DW.DIM_CALENDAR & DW.DIM_SALES_MANAGER & DW.DIM_SALES_REP"]
        A1["6 张 ADS.V_FR_* 宽表 & 6 套 CPT 报表<br/>(下游零破坏，100% 兼容)"]
    end

    XLS --> M1 & M2 & M3
    CPT --> E1 & E2 & E3
    M1 & E1 --> V1
    M2 & E2 --> V2
    M3 & E3 --> V3
    V1 & V2 & V3 --> D1 --> A1
```

### 4.3 待评审改造清单（5 项具体 SQL 改造建议草案）

| 改造编号 | 涉及目标脚本（待评审后合入） | 改造内容摘要 | 解决的核心问题 | 对现有 CPT 影响 |
| :---: | :--- | :--- | :--- | :---: |
| **CHG-01** | Java 后端建表 / `00` 前置核验 | 在 `MANWAHCRM` 新增 3 张无主键贴源表（14 表 → 17 表），均含 `LOAD_TIME TIMESTAMP` 与行号列 | 承接 3 份 `.xls` 自动同步，与现有 14 表架构风格完全统一；无主键确保 `FFI-510`/`SMI-238` 重复行不会撞死同步作业 | 无影响 |
| **CHG-02** | `01_ODS_AdapterViews_And_ConfigTables.sql` | 1) 为 `ODS.EXCEL_SALES_MANAGERS` 追加可空列 `COMPANY_CODE NVARCHAR(10)`；<br>2) 新建 3 个 `ODS.V_MERGED_*` 双轨优先合并视图 | 保留 `CompanyCode` 属性；实现 `ODS.EXCEL_*`（帆软填报）优先覆盖 `MANWAHCRM.*`（Excel 同步）；视图层用 `ROW_NUMBER()` 彻底拦截 `FFI-510` / `SMI-238` 重复键 | **零破坏**（`06_MasterData_Entry.cpt` 仍正常写入 `ODS.EXCEL_*`） |
| **CHG-03** | `03_DW_Functions_And_ETL_Procedures.sql` (`SP_BUILD_DIM_CALENDAR`) | 数据源改为读 `ODS.V_MERGED_FISCAL_CALENDAR`，并将未覆盖日期的兜底季度由 `'FQ1'~'FQ4'` 统一改为 **`'Q1'~'Q4'`** | 修复 `Q1` 与 `FQ1` 并存导致的 8 季度报表分裂缺陷 | **修复口径 Bug** |
| **CHG-04** | `03_DW_Functions_And_ETL_Procedures.sql` (`SP_LOAD_DIM_SALES_REP`) | 经理与映射来源改为读 `ODS.V_MERGED_SALES_MANAGERS` 与 `ODS.V_MERGED_SALES_MANAGERS_REPS` | 根治 `FFI-510` / `SMI-238` 重复键扇出，同时支持帆软填报即时纠偏 | **防金额翻倍** |
| **CHG-05** | `03_DW_Functions_And_ETL_Procedures.sql` (`SP_RUN_DAILY_ETL`) | 在 1 月份（`MONTH(CURRENT_DATE) = 1`）执行当年增量时，自动多刷一次 `IV_RELOAD_YEAR - 1` | 消除跨年 1 月份延迟补开发票 / 红冲发票漏入数仓的业务盲区 | 无影响 |

---

### 4.4 建议改造 SQL 草案（供 DBA 评审，尚未写入 `00~05*.sql`）

#### 草案 1：Java 后端在 `MANWAHCRM` 新增 3 张贴源物理表（14 → 17 表）

```sql
-- [评审草案 CHG-01] MANWAHCRM 新增 3 张手工 Excel 同步贴源表（无主键 + LOAD_TIME，与现行14表规范一致）

CREATE COLUMN TABLE MANWAHCRM.FISCAL_CALENDAR (
    CALENDAR_DATE     NVARCHAR(32),    -- 对应 FiscalDate 页签 Date 列（兼容 yyyy-MM-dd 或 MM/dd/yyyy）
    FISCAL_YEAR       NVARCHAR(16),    -- 如 '2026'
    FISCAL_QUARTER    NVARCHAR(16),    -- 源值为 'Q1'~'Q4'
    FISCAL_PERIOD     NVARCHAR(16),    -- 1~12
    LOAD_TIME         TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE COLUMN TABLE MANWAHCRM.SALES_MANAGERS (
    COMPANY_CODE      NVARCHAR(16),    -- 对应 List 页签 CompanyCode 列（SMI / FFI）
    SALES_MANAGER_ID  NVARCHAR(32),    -- 如 '130'
    SALES_MANAGER_NAME NVARCHAR(128),  -- 如 'Al Matthews'
    LOAD_TIME         TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE COLUMN TABLE MANWAHCRM.SALES_MANAGERS_REPS (
    COMPANY_CODE      NVARCHAR(16),    -- 仅同步 List 页签前 5 列，忽略历史 Sheet 与右侧 Unnamed 注释列
    SALES_REP_CODE    NVARCHAR(32),
    SALES_REP_NAME    NVARCHAR(128),
    SALES_MANAGER_ID  NVARCHAR(32),
    SALES_MANAGER_NAME NVARCHAR(128),
    EXCEL_ROW_NO      INTEGER,         -- 强烈建议 Java 写入 Excel 原始行号，用于 FFI-510/SMI-238 冲突确定性仲裁
    LOAD_TIME         TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

#### 草案 2：`ODS` 层双轨合并与去重视图（帆软填报优先 > `MANWAHCRM` 贴源）

```sql
-- [评审草案 CHG-02] 扩展 ODS.EXCEL_SALES_MANAGERS 并建立 3 个双轨优先合并视图

-- 2.1 为已有配置表补充 COMPANY_CODE（可空，不影响现有 06_MasterData_Entry.cpt 写入）
-- ALTER TABLE ODS.EXCEL_SALES_MANAGERS ADD (COMPANY_CODE NVARCHAR(10));

-- 2.2 财年日历双轨合并视图（统一季度格式为 Q1~Q4）
CREATE OR REPLACE VIEW ODS.V_MERGED_FISCAL_CALENDAR AS
WITH RAW_LATEST AS (
    SELECT
        COALESCE(
            DW.FN_SAFE_DATE_YMD(CALENDAR_DATE),
            DW.FN_SAFE_DATE_MDY(CALENDAR_DATE)
        )                                                         AS CALENDAR_DATE,
        TO_INTEGER(TRIM(FISCAL_YEAR))                             AS FISCAL_YEAR,
        REPLACE(UPPER(TRIM(FISCAL_QUARTER)), 'FQ', 'Q')           AS FISCAL_QUARTER,
        TO_INTEGER(TRIM(FISCAL_PERIOD))                           AS FISCAL_PERIOD,
        2                                                         AS SOURCE_PRIORITY,
        LOAD_TIME                                                 AS UPDATED_AT
    FROM MANWAHCRM.FISCAL_CALENDAR
    WHERE LOAD_TIME = (SELECT MAX(LOAD_TIME) FROM MANWAHCRM.FISCAL_CALENDAR)
      AND COALESCE(DW.FN_SAFE_DATE_YMD(CALENDAR_DATE), DW.FN_SAFE_DATE_MDY(CALENDAR_DATE)) IS NOT NULL
),
COMBINED AS (
    -- 优先级 1：帆软 06_MasterData_Entry.cpt 在线填报（覆盖 Excel）
    SELECT
        CALENDAR_DATE,
        FISCAL_YEAR,
        REPLACE(UPPER(TRIM(FISCAL_QUARTER)), 'FQ', 'Q')           AS FISCAL_QUARTER,
        FISCAL_PERIOD,
        1                                                         AS SOURCE_PRIORITY,
        UPDATED_AT
    FROM ODS.EXCEL_FISCAL_CALENDAR
    UNION ALL
    -- 优先级 2：MANWAHCRM 同步的最新 Excel 快照
    SELECT * FROM RAW_LATEST
),
RANKED AS (
    SELECT
        CALENDAR_DATE,
        FISCAL_YEAR,
        FISCAL_QUARTER,
        FISCAL_PERIOD,
        SOURCE_PRIORITY,
        ROW_NUMBER() OVER (
            PARTITION BY CALENDAR_DATE
            ORDER BY SOURCE_PRIORITY ASC, UPDATED_AT DESC
        ) AS RN
    FROM COMBINED
)
SELECT CALENDAR_DATE, FISCAL_YEAR, FISCAL_QUARTER, FISCAL_PERIOD, SOURCE_PRIORITY
FROM RANKED
WHERE RN = 1;

-- 2.3 销售经理双轨合并视图
CREATE OR REPLACE VIEW ODS.V_MERGED_SALES_MANAGERS AS
WITH COMBINED AS (
    SELECT
        SALES_MANAGER_ID,
        TRIM(SALES_MANAGER_NAME)                                  AS SALES_MANAGER_NAME,
        UPPER(TRIM(COALESCE(COMPANY_CODE, '')))                   AS COMPANY_CODE,
        IS_ACTIVE,
        1                                                         AS SOURCE_PRIORITY,
        UPDATED_AT
    FROM ODS.EXCEL_SALES_MANAGERS
    UNION ALL
    SELECT
        TO_INTEGER(TRIM(SALES_MANAGER_ID))                        AS SALES_MANAGER_ID,
        TRIM(SALES_MANAGER_NAME)                                  AS SALES_MANAGER_NAME,
        UPPER(TRIM(COALESCE(COMPANY_CODE, '')))                   AS COMPANY_CODE,
        1                                                         AS IS_ACTIVE,
        2                                                         AS SOURCE_PRIORITY,
        LOAD_TIME                                                 AS UPDATED_AT
    FROM MANWAHCRM.SALES_MANAGERS
    WHERE LOAD_TIME = (SELECT MAX(LOAD_TIME) FROM MANWAHCRM.SALES_MANAGERS)
      AND NULLIF(TRIM(SALES_MANAGER_ID), '') IS NOT NULL
),
RANKED AS (
    SELECT
        SALES_MANAGER_ID,
        SALES_MANAGER_NAME,
        COMPANY_CODE,
        IS_ACTIVE,
        SOURCE_PRIORITY,
        ROW_NUMBER() OVER (
            PARTITION BY SALES_MANAGER_ID
            ORDER BY SOURCE_PRIORITY ASC, UPDATED_AT DESC
        ) AS RN
    FROM COMBINED
)
SELECT SALES_MANAGER_ID, SALES_MANAGER_NAME, COMPANY_CODE, IS_ACTIVE, SOURCE_PRIORITY
FROM RANKED
WHERE RN = 1;

-- 2.4 业务员-销售经理映射双轨合并视图（确定性消解 FFI-510 / SMI-238 重复主键）
CREATE OR REPLACE VIEW ODS.V_MERGED_SALES_MANAGERS_REPS AS
WITH COMBINED AS (
    SELECT
        UPPER(TRIM(COMPANY_CODE))                                 AS COMPANY_CODE,
        UPPER(TRIM(SALES_REP_CODE))                               AS SALES_REP_CODE,
        TRIM(SALES_REP_NAME)                                      AS SALES_REP_NAME,
        SALES_MANAGER_ID,
        1                                                         AS SOURCE_PRIORITY,
        0                                                         AS EXCEL_ROW_NO,
        UPDATED_AT
    FROM ODS.EXCEL_SALES_MANAGERS_REPS
    UNION ALL
    SELECT
        UPPER(TRIM(COMPANY_CODE))                                 AS COMPANY_CODE,
        UPPER(TRIM(SALES_REP_CODE))                               AS SALES_REP_CODE,
        TRIM(SALES_REP_NAME)                                      AS SALES_REP_NAME,
        TO_INTEGER(TRIM(SALES_MANAGER_ID))                        AS SALES_MANAGER_ID,
        2                                                         AS SOURCE_PRIORITY,
        COALESCE(EXCEL_ROW_NO, 0)                                 AS EXCEL_ROW_NO,
        LOAD_TIME                                                 AS UPDATED_AT
    FROM MANWAHCRM.SALES_MANAGERS_REPS
    WHERE LOAD_TIME = (SELECT MAX(LOAD_TIME) FROM MANWAHCRM.SALES_MANAGERS_REPS)
      AND NULLIF(TRIM(COMPANY_CODE), '') IS NOT NULL
      AND NULLIF(TRIM(SALES_REP_CODE), '') IS NOT NULL
),
RANKED AS (
    SELECT
        COMPANY_CODE,
        SALES_REP_CODE,
        SALES_REP_NAME,
        SALES_MANAGER_ID,
        SOURCE_PRIORITY,
        -- 若同一 (COMPANY_CODE, SALES_REP_CODE) 在 Excel 出现重复（如 FFI-510 / SMI-238），
        -- 优先取帆软人工仲裁值(SOURCE_PRIORITY=1)，否则按 Excel 较后行号(EXCEL_ROW_NO DESC)保留最新维护记录
        ROW_NUMBER() OVER (
            PARTITION BY COMPANY_CODE, SALES_REP_CODE
            ORDER BY SOURCE_PRIORITY ASC, EXCEL_ROW_NO DESC, SALES_REP_NAME DESC, UPDATED_AT DESC
        ) AS RN
    FROM COMBINED
)
SELECT COMPANY_CODE, SALES_REP_CODE, SALES_REP_NAME, SALES_MANAGER_ID, SOURCE_PRIORITY
FROM RANKED
WHERE RN = 1;
```

#### 草案 3：存储过程 3 处定点增强（`Q1~Q4` 统一 + 读双轨视图 + 1 月跨年回溯）

```sql
-- [评审草案 CHG-03] DW.SP_BUILD_DIM_CALENDAR：统一兜底季度格式为 Q1~Q4（避免与 Excel 的 Q1~Q4 分裂成 8 季度）
-- 将原脚本中:
--   WHEN MONTH(G.CAL_DATE) IN (7, 8, 9) THEN 'FQ1' ...
-- 统一改为（并与 2026-04-01 起的新 4-3 月敏华财年保持一致）:
--   CASE
--     WHEN G.CAL_DATE >= DATE '2026-04-01' THEN
--       CASE
--         WHEN MONTH(G.CAL_DATE) IN (4, 5, 6)   THEN 'Q1'
--         WHEN MONTH(G.CAL_DATE) IN (7, 8, 9)   THEN 'Q2'
--         WHEN MONTH(G.CAL_DATE) IN (10, 11, 12) THEN 'Q3'
--         ELSE 'Q4'
--       END
--     ELSE
--       CASE
--         WHEN MONTH(G.CAL_DATE) IN (7, 8, 9)   THEN 'Q1'
--         WHEN MONTH(G.CAL_DATE) IN (10, 11, 12) THEN 'Q2'
--         WHEN MONTH(G.CAL_DATE) IN (1, 2, 3)   THEN 'Q3'
--         ELSE 'Q4'
--       END
--   END
-- 同时将 LEFT JOIN ODS.EXCEL_FISCAL_CALENDAR 改为 LEFT JOIN ODS.V_MERGED_FISCAL_CALENDAR。

-- [评审草案 CHG-04] DW.SP_LOAD_DIM_SALES_REP：
-- 将 ODS.EXCEL_SALES_MANAGERS 替换为 ODS.V_MERGED_SALES_MANAGERS，
-- 将 ODS.EXCEL_SALES_MANAGERS_REPS 替换为 ODS.V_MERGED_SALES_MANAGERS_REPS。

-- [评审草案 CHG-05] DW.SP_RUN_DAILY_ETL 跨年 1 月份延迟入账回溯增强：
-- IF IV_RELOAD_YEAR IS NOT NULL AND IV_RELOAD_YEAR = YEAR(CURRENT_DATE) AND MONTH(CURRENT_DATE) = 1 THEN
--     CALL DW.SP_LOAD_FACT_INVOICES_SMI(IV_RELOAD_YEAR - 1);
--     CALL DW.SP_LOAD_FACT_INVOICES_FFI(IV_RELOAD_YEAR - 1);
-- END IF;
```

### 4.5 上线前业务确认项（针对 2 组重复主键）

在合入 `CHG-02` / `CHG-04` 前，建议项目经理向业务负责人（Jim / Al Matthews）发起一次 2 分钟邮件确认：
- `FFI-510` 与 `SMI-238` 的当前有效业务员姓名是 `Doug Parr` 还是 `Michael Womack`？确认后直接在帆软 `06_MasterData_Entry.cpt` 中录入最终值即可通过 `SOURCE_PRIORITY = 1` 即时锁定，无需等待上游修改 `.xls`。

---

## 五、根目录 `code-view` Agent Skill 与 `/审核差异.md` 治理机制

为确保后续每一次文档修订、SQL 改造或门户代码提交均留存可审计的 **版本差异记录** 供人工二次复核，项目根目录已安装标准化的 **`code-view` Agent Skill** 与自动脚本：

| 落地资产路径 | 用途说明 |
| :--- | :--- |
| [`/skills/code-view/SKILL.md`](./skills/code-view/SKILL.md) | Agent Skill 规范文件：强制要求每次提交/任务收尾前写入与上一版本的差异记录 |
| `/skills/code-view/scripts/record-review-diff.mjs` | 零依赖 Node.js ESM 自动差异记录脚本（兼容标准 Git 仓库模式与无 `.git` 工作区快照模式） |
| `/skills/code-view/scripts/install-git-hooks.mjs` | 一键安装脚本，将 `core.hooksPath` 指向 `.githooks` |
| `/.githooks/pre-commit` | Git 强制预提交钩子：每次 `git commit` 自动生成差异并随本次提交同步暂存 `/审核差异.md` |
| [`/审核差异.md`](./审核差异.md) | 根目录人工二次审核差异台账（按时间倒序前置追加，含变更统计、逐文件增删行数、关键 diff 摘要与人工审核勾选区） |

### 常用命令

```bash
# 1. 在标准 Git 克隆仓库中启用强制 pre-commit 钩子
npm run code-view:install-hooks

# 2. 手动记录当前工作区相对上一版本的变更差异至 /审核差异.md
npm run code-view:record -- --title "本次变更主题" --author "提交人"

# 3. 校验 /审核差异.md 是否已记录且包含最新待审区块
npm run code-view:check
```
