# SAP HANA 脚本改造评审报告（Review）— 3 份 P0 手工 Excel 接入 MANWAHCRM（14 表 → 17 表）

> **目标架构**：Java 后端将 3 份 P0 手工 `.xls`（`FiscalCalendar.xls`、`SalesManagers.xls`、`SalesManagers_SalesReps.xls`）按与现有 14 张 ERP 表完全一致的规范同步写入 `MANWAHCRM`（无主键 + `LOAD_TIME`）→ HANA `ODS` 视图层截取最新批次并去重 → `DW` 存储过程清洗入仓 → 帆软直接读 `ADS.V_FR_*` 宽表视图，**下游 5 套业务报表零改动**。

---

## 一、本次改动文件总览（4 改 + 2 不动）

| 脚本路径 | 状态 | 改动行数 | 改动摘要 |
| :--- | :---: | :---: | :--- |
| [00_Preflight_And_Schemas.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/00_Preflight_And_Schemas.sql) | **已修改** | `+60 / -5` | 新增 `STEP 0.0` 幂等建表（3 张 `MANWAHCRM` 手工同步表）；`STEP 0.1/0.2` 盘点从 14 表扩展至 **17 表** |
| [01_ODS_AdapterViews_And_ConfigTables.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/01_ODS_AdapterViews_And_ConfigTables.sql) | **已修改** | `+58 / -6` | 新增 3 张贴源适配视图：`ODS.V_SRC_FISCAL_CALENDAR`、`ODS.V_SRC_SALES_MANAGERS`、`ODS.V_SRC_SALES_MANAGERS_REPS`（14 → **17 视图**） |
| [02_DW_SEC_PhysicalTables.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/02_DW_SEC_PhysicalTables.sql) | **无需改动** | — | `DW.DIM_CALENDAR`、`DW.DIM_SALES_MANAGER`、`DW.DIM_SALES_REP` 物理表结构已完全兼容 |
| [03_DW_Functions_And_ETL_Procedures.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/03_DW_Functions_And_ETL_Procedures.sql) | **已修改** | `+49 / -21` | 改造 `SP_BUILD_DIM_CALENDAR`、`SP_LOAD_DIM_SALES_REP` 对接新视图并统一 `Q1~Q4`；`SP_RUN_DAILY_ETL` 新增 1 月份跨年自动补刷上一年 |
| [04_ADS_FineReport_WideViews.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/04_ADS_FineReport_WideViews.sql) | **无需改动** | — | 6 张 `ADS.V_FR_*` 宽表全部关联 `DW.DIM_*`，零破坏 |
| [05_Run_Initial_Daily_And_UAT_Audit.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/05_Run_Initial_Daily_And_UAT_Audit.sql) | **已修改** | `+11 / -3` | 新增 **[UAT-07]** 核验 3 张手工表入仓行数、经理映射覆盖率及季度格式规范性 |

---

## 二、逐文件评审要点（Code Review）

### 2.1 [00_Preflight_And_Schemas.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/00_Preflight_And_Schemas.sql#L10-L62)
- **新增 `STEP 0.0`（幂等建表）**：若 Java 后端尚未建好 `MANWAHCRM.FISCAL_CALENDAR`、`MANWAHCRM.SALES_MANAGERS`、`MANWAHCRM.SALES_MANAGERS_REPS`，DBA 运行 `00` 脚本即可自动建出；若 Java 后端已提前建好，脚本通过 `SYS.TABLES` 计数检查自动跳过，不报错。
- **表结构规范对齐**：全部采用 `COLUMN TABLE`、全字符串业务列、无主键、带 `LOAD_TIME TIMESTAMP DEFAULT CURRENT_TIMESTAMP`，与已落地的 14 张 ERP 表风格 100% 一致。
- **盘点升级**：`STEP 0.1` 与 `STEP 0.2` 核验范围由 14 张表升级为 **17 张表**。

### 2.2 [01_ODS_AdapterViews_And_ConfigTables.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/01_ODS_AdapterViews_And_ConfigTables.sql#L383-L433)
- **新增 3 张零拷贝适配视图**：
  1. `ODS.V_SRC_FISCAL_CALENDAR`：自动过滤 `LOAD_TIME = (SELECT MAX(LOAD_TIME) ...)`，避免 Java 多批次追加导致历史快照叠加。
  2. `ODS.V_SRC_SALES_MANAGERS`：同上，自动截取最新 `LOAD_TIME` 批次。
  3. `ODS.V_SRC_SALES_MANAGERS_REPS`：在截取最新 `LOAD_TIME` 批次的基础上，内置 `ROW_NUMBER() OVER (PARTITION BY UPPER(TRIM("COMPANYCODE")), TRIM("SALESREPCODE") ORDER BY "LOAD_TIME" DESC, TRIM("SALESMANAGER_ID") ASC, TRIM("REPNAME") DESC) = 1`。
- **修复的核心隐患**：实测 `SalesManagers_SalesReps.xls` 的 `List` 页签存在重复键 **`FFI-510`**（Doug Parr / Michael Womack）和 **`SMI-238`**（Doug Parr / Michael Womack）。视图层先去重后，下游 `DW.DIM_SALES_REP` 的 `MERGE` 绝不会报 `unable to get a stable set of rows in the source tables`，也不会造成销售金额扇出翻倍。
- **向后兼容**：原 `STEP 1.1` 的 3 张 `ODS.EXCEL_*` 物理表保持原样不删除，不影响任何已有对象依赖。

### 2.3 [03_DW_Functions_And_ETL_Procedures.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/03_DW_Functions_And_ETL_Procedures.sql#L66-L255)
- **`DW.SP_BUILD_DIM_CALENDAR` 改造**：
  - 数据源从 `ODS.EXCEL_FISCAL_CALENDAR` 切换为 `ODS.V_SRC_FISCAL_CALENDAR`，通过 `EXCEL_FC` CTE 做安全日期与整型解析（复用已有函数 `DW.FN_SAFE_DATE_MDY` 与 `DW.FN_SAFE_INT`，**不依赖不存在的 `FN_SAFE_DATE_YMD`**；`FN_SAFE_DATE_MDY` 已原生兼容 `YYYY-MM-DD`、`YYYY/MM/DD`、`MM/DD/YYYY`、`MM/DD/YY`）。
  - **修复季度格式分裂 Bug**：原脚本在 Excel 命中时输出 `Q1~Q4`，兜底回退时输出 `FQ1~FQ4`，会导致报表出现 8 个季度。本次已统一为 **`Q1~Q4`**。
- **`DW.SP_LOAD_DIM_SALES_REP` 改造**：
  - 销售经理来源切换为 `ODS.V_SRC_SALES_MANAGERS`（排序列同步由 `LOADED_AT` 改为 `LOAD_TIME`）。
  - 经理-业务员映射切换为已去重的 `ODS.V_SRC_SALES_MANAGERS_REPS`。
- **`DW.SP_RUN_DAILY_ETL` 增强**（[L1209-L1240](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/03_DW_Functions_And_ETL_Procedures.sql#L1209-L1240)）：
  - 当日常调度传入 `IV_RELOAD_YEAR`（非空）且当前为每年 **1 月份**（`MONTH(CURRENT_DATE) = 1`）时，自动多刷一次 `IV_RELOAD_YEAR - 1` 的 SMI/FFI 发票分区，防止跨年延迟补开发票或红冲漏入数仓。

### 2.4 [05_Run_Initial_Daily_And_UAT_Audit.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/05_Run_Initial_Daily_And_UAT_Audit.sql#L148-L154)
- 新增 **`[UAT-07]`**，一键核验：
  - `ODS.V_SRC_FISCAL_CALENDAR`（预期 ~7,031 行）
  - `ODS.V_SRC_SALES_MANAGERS`（预期 9 行）
  - `ODS.V_SRC_SALES_MANAGERS_REPS`（预期 ~124 行，已去重 2 条重复键）
  - `DW.DIM_SALES_MANAGER`（预期 9 行）
  - `DW.DIM_SALES_REP (MAPPED_MGR)`（预期 > 0）
  - `DW.DIM_CALENDAR (BAD_FQ_FORMAT)`（预期 **严格等于 0**）

---

## 三、Java 后端同步契约（请同步给 Java 开发）

| Excel 文件 | 读取 Sheet | 读取列（顺序/列名） | 目标 HANA 表 | 同步策略 |
| :--- | :--- | :--- | :--- | :--- |
| `FiscalCalendar.xls` | **`Sheet1`** | `Date`, `FiscalPeriod`, `FiscalQuarter`, `FiscalYear` | `MANWAHCRM.FISCAL_CALENDAR` | 全量覆盖或带统一批次 `LOAD_TIME` 追加 |
| `SalesManagers.xls` | **`List`** | `CompanyCode`, `SalesManager_ID`, `SalesManager_Name` | `MANWAHCRM.SALES_MANAGERS` | 同上 |
| `SalesManagers_SalesReps.xls` | **`List`**（⚠️ 忽略 `List_24-05-06`/`FromJim`/`List2Update`） | **仅前 5 列**：`CompanyCode`, `SalesManager_ID`, `SalesRepCode`, `RepName`, `MgrName`（⚠️ 忽略右侧 `Unnamed` 注释列） | `MANWAHCRM.SALES_MANAGERS_REPS` | 同上 |

> **Java 定时任务收尾动作**：每次 17 张表同步完成后，仅需在 HANA 执行一条存储过程：
> ```sql
> CALL "DW"."SP_RUN_DAILY_ETL"(YEAR(CURRENT_DATE));
> ```
> 首次全量灌数时执行：`CALL "DW"."SP_RUN_DAILY_ETL"(NULL);`。

---

## 四、静态检查与上线执行清单

### 静态验证结果（已自动检查通过）
- [x] 全脚本包无不存在函数 `FN_SAFE_DATE_YMD` 引用（0 处）。
- [x] `03_DW_Functions_And_ETL_Procedures.sql` 已完全解除对旧 `ODS.EXCEL_*` 表的依赖（0 处）。
- [x] `01` → `03` → `05` 中 3 张新视图名称与列名 100% 闭环一致。

### DBA 上线执行顺序
1. 执行 [00_Preflight_And_Schemas.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/00_Preflight_And_Schemas.sql)（建 3 表 + 确认 17 表齐全）。
2. Java 后端执行一次 3 份 `.xls` 同步灌数。
3. 执行 [01_ODS_AdapterViews_And_ConfigTables.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/01_ODS_AdapterViews_And_ConfigTables.sql)（确认 17 张 `ODS.V_SRC_*` 全部 `IS_VALID = TRUE`）。
4. 执行 [03_DW_Functions_And_ETL_Procedures.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/03_DW_Functions_And_ETL_Procedures.sql)（确认所有函数与存储过程 `IS_VALID = TRUE`）。
5. 执行 [05_Run_Initial_Daily_And_UAT_Audit.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/05_Run_Initial_Daily_And_UAT_Audit.sql) 中的 `CALL "DW"."SP_RUN_DAILY_ETL"(NULL);` 及 `UAT-00 ~ UAT-07` 验收。
6. 帆软 `01~05` 套 `.cpt` 直接预览验收（无需修改模板）；`06_MasterData_Entry.cpt` 如不再需要在线填报可直接下线。
