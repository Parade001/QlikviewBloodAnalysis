# QlikView → SAP HANA/帆软 迁移项目：P0 手工维护表 & 全量/增量加载策略全景分析

> **分析基准**：基于 `0831_Origin_Qlikview_Qvw(面向开发)` 目录中最近更新的 3 份 `.xls` 手工表（`FiscalCalendar.xls`、`SalesManagers.xls`、`SalesManagers_SalesReps.xls`）及对应 `md/` 子目录下的 MarkItDown 转换文件，结合全部 16 份源 CSV、6 套 QVW LoadScript 脚本、HANA ETL 存储过程深度剖析而成。

---

## 一、P0 项目经理级手工维护表（3 份 XLS）详细分析

### 1.1 FiscalCalendar.xls — 自定义财年日历（P0-01）

| 属性 | 详情 |
|---|---|
| **文件路径** | [FiscalCalendar.xls](file:///c:/software/other/QlikviewBloodAnalysis/0831_Origin_Qlikview_Qvw(面向开发)/FiscalCalendar.xls) |
| **MD 转换** | [FiscalCalendar.md](file:///c:/software/other/QlikviewBloodAnalysis/0831_Origin_Qlikview_Qvw(面向开发)/md/FiscalCalendar.md) |
| **Sheet 名** | `Sheet1` |
| **字段** | `Date` / `FiscalPeriod` / `FiscalQuarter` / `FiscalYear` |
| **数据行数** | 约 7,031 行（2008-01-01 ~ 2027-03-31） |
| **财年制度** | **非自然年！** 财年起始于每年 6 月底 → 例：自然日 `2008-06-29` 起 FiscalPeriod=1, FiscalQuarter=Q1, FiscalYear=2008 |
| **周期切分** | 每个 FiscalPeriod ≈ 4 周（约 26-31 天），每个 FiscalQuarter 包含 3 个 Period |

**业务用途**：此表是整个 BI 系统中 **唯一的自定义财年真值来源**。QlikView `dimCalendar` 的 LoadScript 中明确通过 `Outer Join` 从 `[..\Data\FiscalCalendar.xls]` 读取 FiscalPeriod / FiscalQuarter / FiscalYear，覆盖自动生成的自然日历数据。

**HANA 迁移映射**：已映射到 `ODS.EXCEL_FISCAL_CALENDAR` 配置表，作为 `DW.SP_BUILD_DIM_CALENDAR` 存储过程的 **第一优先级财年映射源**（三级优先：Excel 手工表 > InvoiceHeader 财年列 > 自然日历回退）。

> [!IMPORTANT]
> 此表必须每财年末由项目经理/财务人员手动追加下一财年的日历映射行。当前覆盖至 FY2026（自然日 2027-03-31），**FY2027 需在 2027 年 Q3 前补充**，否则新财年发票将回退到自然日历映射。

---

### 1.2 SalesManagers.xls — 销售经理主数据（P0-02）

| 属性 | 详情 |
|---|---|
| **文件路径** | [SalesManagers.xls](file:///c:/software/other/QlikviewBloodAnalysis/0831_Origin_Qlikview_Qvw(面向开发)/SalesManagers.xls) |
| **MD 转换** | [SalesManagers.md](file:///c:/software/other/QlikviewBloodAnalysis/0831_Origin_Qlikview_Qvw(面向开发)/md/SalesManagers.md) |
| **Sheet 名** | `List` |
| **字段** | `CompanyCode` / `SalesManager_ID` / `SalesManager_Name` |
| **数据行数** | 9 行 |

**数据内容摘要**：

| CompanyCode | SalesManager_ID | SalesManager_Name |
|---|---|---|
| SMI | 10 | Beth Loden |
| SMI | 20 | Mike Robertson |
| SMI | 30 | Tom Little |
| SMI | 40 | Scottie Johns |
| FFI | 100 | Phillip Gough |
| FFI | 110 | David Reynolds |
| FFI | 120 | Jim Anthony |
| SMI | 130 | Al Matthews |
| SMI | 999 | Unknown |

**业务用途**：作为 `dimSalesReps` QVW 中的 **销售经理维度种子表**，通过 LoadScript 直接读取并 `STORE` 为 `dimSalesManagers.qvd`。QlikView 前端 Fiscal Sales 页签的经理下钻分析完全依赖此表。

**HANA 迁移映射**：映射到 `ODS.EXCEL_SALES_MANAGERS`，由 `DW.SP_LOAD_DIM_SALES_REP` 存储过程通过 `MERGE INTO DW.DIM_SALES_MANAGER` 合并入仓。

> [!NOTE]
> 注意 ID=130 (Al Matthews) 的 CompanyCode 是 `SMI` 而非 `FFI`，但实际管辖跨 SMI/FFI 双公司的销售代表——这是跨公司经理归属的业务规则，不可随意修改。

---

### 1.3 SalesManagers_SalesReps.xls — 经理-代表映射关系（P0-03）

| 属性 | 详情 |
|---|---|
| **文件路径** | [SalesManagers_SalesReps.xls](file:///c:/software/other/QlikviewBloodAnalysis/0831_Origin_Qlikview_Qvw(面向开发)/SalesManagers_SalesReps.xls) |
| **MD 转换** | [SalesManagers_SalesReps.md](file:///c:/software/other/QlikviewBloodAnalysis/0831_Origin_Qlikview_Qvw(面向开发)/md/SalesManagers_SalesReps.md) |
| **Sheets** | `List` (当前生效) / `List_24-05-06` (2024.05.06历史快照) / `FromJim` (Jim Anthony 提供的调整清单) / `List2Update` (待更新映射含 `NewSM_ID` 列) |
| **主要字段** | `CompanyCode` / `SalesManager_ID` / `SalesRepCode` / `RepName` / `MgrName` |
| **数据行数** | List 约 126 行 / List_24-05-06 约 112 行 / FromJim 约 29 行 / List2Update 约 110 行 |

**业务用途**：这是一份**人事/销售组织架构变更追踪表**。在 QlikView `dimSalesReps` 的 LoadScript 中，通过 `Outer Join(SalesReps)` 将此表的 `SalesManager_ID` 关联到每位销售代表上，形成"经理→代表"层级钻取。

**多 Sheet 变更追踪解读**：
- **`List`**：当前生效的映射。David Reynolds (ID=110) 离职后，其下属全部重新分配至 Al Matthews (130)、Jim Anthony (120)、Phillip Gough (100)、Unknown (999)。
- **`List_24-05-06`**：2024-05-06 之前的快照，David Reynolds 仍在管理大量代表。
- **`List2Update`**：包含 `NewSM_ID` 列，记录每位代表从旧经理到新经理的精确重分配计划。
- **`FromJim`**：Jim Anthony 确认的最终归属子集。

**HANA 迁移映射**：当前 `List` Sheet 映射到 `ODS.EXCEL_SALES_MGR_REP_MAP`，由 `DW.SP_LOAD_DIM_SALES_REP` 通过 `MERGE INTO DW.DIM_SALES_REP` 写入 `SALES_MANAGER_ID` 外键。

> [!WARNING]
> 此表是**唯一的销售代表→经理归属关系来源**，ERP 系统 (MANWAHCRM) 中不存在此映射。任何人事变动（新增/离职/调岗）都必须同步更新此表的 `List` Sheet 和 HANA `ODS.EXCEL_SALES_MGR_REP_MAP`，否则帆软报表中的"按经理汇总销售额"将出现归属错误。

---

## 二、QlikView 源 CSV 全量 vs 增量加载策略全景

### 2.1 总览分类矩阵

```mermaid
flowchart TD
    subgraph FULL["🔄 全量重跑 (Full Reload)"]
        A1["OpenOrders.csv (SMI) — 13,325 行"]
        A2["FFI_OpenOrders.csv — 9,066 行"]
        A3["FFI_Customer.csv — 3,901 行"]
        A4["Customers.csv (SMI)"]
        A5["SalesReps.csv (SMI) — 维度表"]
        A6["FFI_SalesRep.csv — 68 行"]
        A7["FFI_Category.csv — 105 行"]
        A8["FFI_Style.csv — 29,661 行"]
        A9["FiscalCalendar.xls — P0手工表"]
        A10["SalesManagers.xls — P0手工表"]
        A11["SalesManagers_SalesReps.xls — P0手工表"]
    end
    
    subgraph INCR["📅 按年分区增量 (Year-Partitioned Incremental)"]
        B1["InvoiceHeader20xx.csv (SMI) — 按年拆文件"]
        B2["InvoiceDetail20xx.csv (SMI) — 按年拆文件"]
        B3["FFI_InvoiceHeader20xx.csv — 按年拆文件"]
        B4["FFI_InvoiceDetail20xx.csv — 按年拆文件"]
    end
```

### 2.2 详细分析表

| CSV 文件 | 公司 | 数据行 | QVW 目标 QVD | 加载模式 | LoadScript 证据 | 说明 |
|---|---|---|---|---|---|---|
| **OpenOrders.csv** | SMI | 13,325 | `factsOpenOrders.qvd` | **🔄 全量替换** | `factOpenOrders/LoadScript.txt` 每次 Reload 全量读入，`STORE ... INTO QVD` 覆盖写入 | 在手订单是当前快照，ERP 每天导出全量当前未结订单状态 |
| **FFI_OpenOrders.csv** | FFI | 9,066 | `factsOpenOrders_FFI.qvd` | **🔄 全量替换** | 同上，紧随 SMI 读入后一并写出 | 同理，FFI 在手订单当日快照 |
| **Customers.csv** | SMI | — | `dimCustomers.qvd` | **🔄 全量替换** | `dimCustomer/LoadScript.txt` 每次读全量 CSV 拼合后 `STORE` 覆盖 | 客户维度表，低频变化但每次全量刷新 |
| **FFI_Customer.csv** | FFI | 3,901 | `dimCustomers.qvd` | **🔄 全量替换** | 同上，`Concatenate` 后与 SMI 合并 | |
| **SalesReps.csv** | SMI | — | `dimSalesReps.qvd` | **🔄 全量替换** | `dimSalesReps/LoadScript.txt` 全量 CSV → `Concatenate` → `Outer Join` XLS → `STORE` | |
| **FFI_SalesRep.csv** | FFI | 68 | `dimSalesReps.qvd` | **🔄 全量替换** | 同上 | |
| **FFI_Category.csv** | FFI | 105 | 嵌入 factsInvoices_FFI 中 Style 解析 | **🔄 全量替换** | 被 FFI 发票 Load 中引用 | 产品分类码表 |
| **FFI_Style.csv** | FFI | 29,661 | 嵌入 factsInvoices_FFI 中 | **🔄 全量替换** | Style→StyleGroup 映射表，每次全量加载 | ⚠️ 存在严重一对多重复 (689 个 Style 重复最多 13 次) |
| **InvoiceHeader20xx.csv** | SMI | 各年不同 | `factsInvoices20xx.qvd` (按年) | **📅 按年分文件** | `factsInvoices` 脚本按年 `///$tab` 逐年加载，每年独立 `STORE` 为 `InvoiceDetails/factsInvoices20xx.qvd` | 历史年份不再变动 → 实际效果为增量年份追加 |
| **InvoiceDetail20xx.csv** | SMI | 各年不同 | 同上（`Outer Join` 后合并存储） | **📅 按年分文件** | 同上 | |
| **FFI_InvoiceHeader20xx.csv** | FFI | 2022=13,029 / 2023=16,582 / 2024=17,350 / 2025=16,037 / 2026=9,391 | `FFI_factsInvoices20xx.qvd` | **📅 按年分文件** | `factsInvoices_FFI` 脚本同理按年 `///$tab` | |
| **FFI_InvoiceDetail20xx.csv** | FFI | 2022=63,820 / 2023=69,515 / 2024=61,551 / 2025=57,158 / 2026=33,142 | 同上 | **📅 按年分文件** | 同上 | |
| **FiscalCalendar.xls** | 通用 | ~7,031 | `dimCalendar.qvd` | **🔄 全量替换** | `dimCalendar/LoadScript.txt` 每次 Reload 均重新生成日历 + `Outer Join` XLS | P0 手工表 |
| **SalesManagers.xls** | 通用 | 9 | `dimSalesManagers.qvd` | **🔄 全量替换** | `dimSalesReps/LoadScript.txt` 直接 `STORE` | P0 手工表 |
| **SalesManagers_SalesReps.xls** | 通用 | ~126 | `dimSalesReps.qvd` | **🔄 全量替换** | `Outer Join(SalesReps)` 映射经理 ID | P0 手工表 |

### 2.3 加载模式总结

| 加载模式 | 文件数 | 核心特征 |
|---|---|---|
| **🔄 全量替换 (Full Reload)** | 11 个文件 + 3 个 XLS | 每次 QlikView Reload 全量读取 → 覆盖写出 QVD。适用于：维度表（低行数）、在手订单快照（实时状态）、手工配置表 |
| **📅 按年分区增量 (Year-Partitioned)** | ~20+ 个文件 (各年 Header+Detail × 双公司) | ERP 按年导出独立 CSV，QlikView 按年 Tab 加载并输出独立年份 QVD。历史年份 CSV 不再更新 → 仅当年文件需刷新 |

> [!TIP]
> QlikView 本身**没有原生增量机制** — 所有 `.qvw` Reload 都是"全量脚本执行"。但通过 **按年拆分 CSV 文件 + 按年独立 STORE QVD** 的方式，实现了 **人工增量** 效果：只有当年的 CSV 文件会被更新，历史年份文件保持不变。

---

## 三、SAP HANA 数据库表全量/增量分析

### 3.1 MANWAHCRM 14 张贴源表（ODS 层）

MANWAHCRM 是 Java 后端写入的 **贴源层**，所有 14 张表都包含 `LOAD_TIME` 时间戳列。Java 后端的写入策略如下：

| MANWAHCRM 表 | 对应源 CSV | Java 写入模式 | 说明 |
|---|---|---|---|
| `OPENORDERS` | OpenOrders.csv | **🔄 每日全量替换写入** | 在手订单是每日快照状态 |
| `FFI_OPENORDERS` | FFI_OpenOrders.csv | **🔄 每日全量替换写入** | 同上 |
| `CUSTOMERS` | Customers.csv | **🔄 全量刷新** | 客户主数据维度 |
| `FFI_CUSTOMER` | FFI_Customer.csv | **🔄 全量刷新** | |
| `SALESREPS` | SalesReps.csv | **🔄 全量刷新** | 低频变动维度表 |
| `FFI_SALESREP` | FFI_SalesRep.csv | **🔄 全量刷新** | |
| `STYLES` | (SMI 内部表) | **🔄 全量刷新** | 产品款式维度 |
| `FFI_STYLE` | FFI_Style.csv | **🔄 全量刷新** | |
| `FFI_CATEGORY` | FFI_Category.csv | **🔄 全量刷新** | 分类码表 |
| `BOLCODES` | (SMI 内部表) | **🔄 全量刷新** | BOL 配置表 |
| `INVOICEHEADER` | InvoiceHeaderYYYY.csv | **📅 按年追加** | 含历史 + 当年 |
| `INVOICEDETAIL` | InvoiceDetailYYYY.csv | **📅 按年追加** | 同上 |
| `FFI_INVOICEHEADER` | FFI_InvoiceHeaderYYYY.csv | **📅 按年追加** | |
| `FFI_INVOICEDETAIL` | FFI_InvoiceDetailYYYY.csv | **📅 按年追加** | |

### 3.2 DW 层 ETL 存储过程加载策略

HANA `DW` 层的存储过程设计了明确的 **全量/增量双模运行模式**：

#### 总控入口 `DW.SP_RUN_DAILY_ETL(IV_RELOAD_YEAR)`

```sql
-- 首次全量灌数 (NULL = 全部年份重跑)
CALL "DW"."SP_RUN_DAILY_ETL"(NULL);

-- 日常当年增量 (仅重算当年分区)
CALL "DW"."SP_RUN_DAILY_ETL"(YEAR(CURRENT_DATE));
```

#### 各存储过程策略矩阵

| DW 目标表 | 存储过程 | 操作方式 | 增量逻辑 | 幂等保障 |
|---|---|---|---|---|
| `DW.DIM_CALENDAR` | `SP_BUILD_DIM_CALENDAR` | **MERGE (Upsert)** | 全量 MERGE，日历覆盖 2007~2035 | 主键 DATE_KEY 防重 |
| `DW.DIM_SALES_MANAGER` | `SP_LOAD_DIM_SALES_REP` | **MERGE (Upsert)** | 全量 MERGE，仅 9 行 | 主键防重 |
| `DW.DIM_SALES_REP` | 同上 | **MERGE (Upsert)** | 全量 MERGE | ROW_NUMBER() OVER LOAD_TIME DESC 去重 |
| `DW.DIM_CUSTOMER` | `SP_LOAD_DIM_CUSTOMER` | **MERGE (Upsert)** | 全量 MERGE | ROW_NUMBER() OVER LOAD_TIME DESC |
| `DW.DIM_PRODUCT` | `SP_LOAD_DIM_PRODUCT` | **MERGE (Upsert)** | 全量 MERGE | 去重 + 桥接表 TRUNCATE-INSERT |
| `DW.BRIDGE_PRODUCT_STYLE_GROUP` | 同上 | **TRUNCATE + INSERT** | 每次全量重建 | 先 TRUNCATE 再 INSERT |
| `DW.FACT_INVOICE_HEADER` | `SP_LOAD_FACT_INVOICES_SMI/FFI` | **DELETE + INSERT (按年分区)** | ✅ 有增量逻辑：当 `IV_RELOAD_YEAR IS NOT NULL` 时仅 DELETE+INSERT 该年 | `WHERE INVOICE_YEAR = :IV_RELOAD_YEAR` 年级分区删除重插 |
| `DW.FACT_INVOICE_DETAIL` | 同上 | **DELETE + INSERT (按年分区)** | ✅ 同上 | 同上 |
| `DW.FACT_OPEN_ORDERS` | `SP_LOAD_FACT_OPEN_ORDERS` | **TRUNCATE + INSERT** | ⚠️ 每次全量重建 | 先 TRUNCATE，取 `MAX(LOAD_TIME)` 最新批次快照 |

### 3.3 增量业务逻辑分析

> [!IMPORTANT]
> **HANA ETL 的增量逻辑确实存在，但仅在发票事实表上真正实现了按年分区增量。**

#### ✅ 有增量逻辑的表

**`FACT_INVOICE_HEADER` + `FACT_INVOICE_DETAIL` (双公司)**

```
IV_RELOAD_YEAR = NULL  → 全量：DELETE 所有非归档行 → INSERT 全部年份
IV_RELOAD_YEAR = 2026  → 增量：仅 DELETE INVOICE_YEAR=2026 → INSERT 2026 年数据
```

关键代码（来自 [03_DW_Functions_And_ETL_Procedures.sql](file:///c:/software/other/QlikviewBloodAnalysis/02_DBA架构师/SAP_HANA可执行数据库运行脚本包/03_DW_Functions_And_ETL_Procedures.sql#L525-L536)）：

```sql
DELETE FROM "DW"."FACT_INVOICE_DETAIL"
WHERE COMPANY_CODE = 'SMI'
  AND IS_HISTORICAL_ARCHIVE = 0
  AND (:IV_RELOAD_YEAR IS NULL OR INVOICE_YEAR = :IV_RELOAD_YEAR);
```

这意味着日常运行 `CALL "DW"."SP_RUN_DAILY_ETL"(2026)` 时，仅会重跑 2026 年的发票数据（DELETE 2026 → 重新 INSERT 2026），历史年份保持不变，实现 **按年分区的增量刷新**。

#### ⚠️ 名义增量实为全量的表

| 表名 | 原因 |
|---|---|
| **DW.FACT_OPEN_ORDERS** | 在手未结订单本质上是**每日快照**，业务语义就是"当前全部未结订单状态"，所以 `TRUNCATE + INSERT` 是唯一正确策略 |
| **DW.DIM_CALENDAR** | 日历维度 MERGE 覆盖 2007~2035 全量范围，但由于是幂等 Upsert，新增日期/财年变更才写入 |
| **DW.DIM_SALES_REP / DIM_CUSTOMER / DIM_PRODUCT** | 均使用 MERGE，全量扫源但仅更新变化行 → 效果上等同于"全量扫描 + 变化量写入" |

#### ❌ 不存在原生行级 CDC 增量的表

> 当前架构中**没有任何表使用 Change Data Capture (CDC) 或 binlog 级别的真正行级增量**。所有的"增量"都是通过 `IV_RELOAD_YEAR` 参数限定年份范围实现的**按年分区级别的增量**。

---

## 四、数据流全景架构图

```mermaid
flowchart LR
    subgraph ERP["ERP / 源系统"]
        E1["SMI ERP"]
        E2["FFI ERP"]
        E3["📋 P0 手工 Excel × 3"]
    end

    subgraph CSV["CSV/XLS 源文件<br/>(0831_Origin 目录)"]
        C1["OpenOrders.csv 🔄全量"]
        C2["FFI_OpenOrders.csv 🔄全量"]
        C3["Customers.csv 🔄全量"]
        C4["FFI_Customer.csv 🔄全量"]
        C5["SalesReps.csv 🔄全量"]
        C6["FFI_SalesRep.csv 🔄全量"]
        C7["FFI_Style.csv 🔄全量"]
        C8["FFI_Category.csv 🔄全量"]
        C9["InvoiceHeader/Detail × 年 📅按年"]
        C10["FFI_InvoiceHeader/Detail × 年 📅按年"]
        C11["3 × XLS P0手工表 🔄全量"]
    end

    subgraph HANA_ODS["HANA ODS 层 (MANWAHCRM)"]
        H1["14 张贴源表"]
        H2["ODS.EXCEL_* 配置表 × 3"]
    end

    subgraph HANA_DW["HANA DW 层"]
        D1["DIM_CALENDAR — MERGE"]
        D2["DIM_SALES_MANAGER — MERGE"]
        D3["DIM_SALES_REP — MERGE"]
        D4["DIM_CUSTOMER — MERGE"]
        D5["DIM_PRODUCT — MERGE"]
        D6["FACT_INVOICE_HEADER — 📅按年DELETE+INSERT"]
        D7["FACT_INVOICE_DETAIL — 📅按年DELETE+INSERT"]
        D8["FACT_OPEN_ORDERS — 🔄TRUNCATE+INSERT"]
    end

    subgraph FR["帆软 ADS 视图层"]
        F1["V_FR_SALES_LINE_DETAIL"]
        F2["V_FR_SALES_INVOICE_HEADER"]
        F3["V_FR_OPEN_ORDERS_DETAIL"]
        F4["V_FR_INVOICE_SEARCH"]
    end

    E1 --> C1 & C3 & C5 & C9
    E2 --> C2 & C4 & C6 & C7 & C8 & C10
    E3 --> C11

    C1 & C2 & C3 & C4 & C5 & C6 & C7 & C8 & C9 & C10 --> H1
    C11 --> H2

    H1 & H2 --> D1 & D2 & D3 & D4 & D5 & D6 & D7 & D8

    D1 & D2 & D3 & D4 & D5 & D6 & D7 & D8 --> F1 & F2 & F3 & F4
```

---

## 五、关键风险与建议

| # | 风险项 | 影响 | 建议 |
|---|---|---|---|
| 1 | FiscalCalendar.xls 仅覆盖至 FY2026 (2027-03-31) | 2027 Q4 起财年映射回退自然日历 | FY2027 日历需在 2027-06 前补充到 XLS 并重新导入 `ODS.EXCEL_FISCAL_CALENDAR` |
| 2 | SalesManagers_SalesReps.xls 变更无自动化 | 人事变动导致报表归属错误 | 迁移后由 `06_MasterData_Entry.cpt` 帆软填报模板接管，实现 Web 在线维护 |
| 3 | 在手订单无增量，每日全量 TRUNCATE | 大数据量时 TRUNCATE 窗口影响查询 | 当前 ~22K 行可接受；若未来超过 100K 行需考虑分批 UPSERT |
| 4 | 发票按年分区增量依赖 `IV_RELOAD_YEAR` 参数 | 跨年 1 月如果忘记补跑上一年会丢数据 | 建议跨年后自动补跑 `SP_RUN_DAILY_ETL(YEAR(CURRENT_DATE)-1)` |
| 5 | 无 CDC 实时增量 | 日内发票变化不可见 | 当前批次 T+1 足够；若未来需要实时仪表盘需引入 HANA SDA/SRS |

---

## 六、附录：P0 手工表迁移后维护方式对照

| 手工表 | QlikView 时代 | HANA/帆软 迁移后 |
|---|---|---|
| FiscalCalendar.xls | 本地 XLS → QVW LoadScript `Outer Join` | 一次性导入 `ODS.EXCEL_FISCAL_CALENDAR` → 后续由 `06_MasterData_Entry.cpt` 在线维护 |
| SalesManagers.xls | 本地 XLS → QVW `STORE dimSalesManagers.qvd` | 一次性导入 `ODS.EXCEL_SALES_MANAGERS` → 同上 |
| SalesManagers_SalesReps.xls | 本地 XLS → QVW `Outer Join(SalesReps)` | 一次性导入 `ODS.EXCEL_SALES_MGR_REP_MAP` → 同上 |

> [!CAUTION]
> **三份 P0 手工表是当前 BI 系统中唯一不来自 ERP 的数据源**。它们完全由项目经理/业务人员人工维护，丢失或版本错乱将直接导致财年报表数据失真和销售团队架构显示错误。建议迁移后立即通过帆软填报模板实现 Web 化在线管控，并启用版本审计日志。
