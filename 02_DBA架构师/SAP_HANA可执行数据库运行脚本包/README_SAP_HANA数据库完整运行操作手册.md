# SAP HANA 数据库完整操作与运行手册（基于 `MANWAHCRM` 14 张实表结构）

> **角色视角**：DBA / SAP HANA 数据仓库架构师  
> **适用范围**：Java 后端已完成 `MANWAHCRM` Schema 下全部 **14 张源表**建表与导入后的 **全套 SAP HANA 建仓、清洗、宽表发布、日常调度与 UAT 对账运行流程**。  
> **安全红线**：全部脚本零硬编码密码、零真实主机 IP；所有账号密码占位符须在生产部署现场由 DBA 按最小权限原则填入。

---

## 一、实表 DDL 逐列核对后的 6 项关键字段修正（已 100% 同步到可执行脚本）

逐列比对实际 `14张表结构.sql`（301 行物理 DDL）后，发现多处列名与原 CSV 猜测存在实质差异。若直接照搬旧脚本会在 SAP HANA 报 `invalid column name`。本运行脚本包已全部修正如下：

| # | 实际源表 | 关键差异物理列名 | 下游映射与防护说明 |
| :-: | :--- | :--- | :--- |
| 1 | `CUSTOMERS` | `"SM"`, `"SACUSTOMERCODE"` | SMI 客户大组实为 `"SM"`（非 `CUSTOMERGROUP`），已在 `ODS.V_SRC_SMI_CUSTOMER` 映射为 `CUSTOMER_GROUP` 并支撑 FFI 2 跳 `CUSTOMER_GROUP_SFI`。 |
| 2 | `INVOICEDETAIL` | `"DOCUMENT"`, `"DOCUMENTLINENO"`, `"INVOICELINEORDERNO"`, `"INVOICELINEORDERLINE"`, `"SERIALNUMBER"` | 非 `INVOICENO`/`ORDERNO`，已在适配视图精确重命名；原表无 `ORDERCODE`，改为在 `SP_LOAD_FACT_INVOICES_SMI` 中从抬头表 `H.ORDER_CODE` 继承，并保留 `SERIAL_NUMBER`。 |
| 3 | `INVOICEHEADER` | `"INVOICEORDERNO"`, `"LOAD_LD_01_"`, `"FRT_"`, `"FISCALYEAR"`, `"FISCALQTR"`, `"FISCALPERIOD"`, `"ORDERCODE"` | 同时精确映射 `INVOICEORDERDATE` / `INVOICEREQUESTDATE` / `INVOICECUSTOMERPO`；保留 `LOAD_NO` 与 `FREIGHT_AMT`，并自动复用其财年列引导 `DW.DIM_CALENDAR`。 |
| 4 | `STYLES` + `BOLCODES` | `"BOLCODE"`, `"BOLCODEDESCRIPTION"` | `DW.SP_LOAD_DIM_PRODUCT` 已升级为双公司联合清洗，同步加载 SMI（含物流码）与 FFI（消除 13 倍重复并刷新桥接表）。 |
| 5 | 全部 14 张源表 | `"LOAD_TIME"` (`TIMESTAMP`) | 源表无物理主键，全部存储过程内置 `ROW_NUMBER() OVER (... ORDER BY LOAD_TIME DESC) = 1`；未结订单自动截取 `MAX(LOAD_TIME)` 最新快照，杜绝重跑冲突或翻倍。 |
| 6 | 4 张发票源表 | `"YEAR"` (`NVARCHAR(4)`) | 保留 `SRC_YEAR`，支持日常单年增量 `CALL DW.SP_RUN_DAILY_ETL(YEAR(CURRENT_DATE))` 与单年补灌 `CALL DW.SP_LOAD_FACT_INVOICES_FFI(2023)`。 |

---

## 二、端到端数据库运行架构与执行顺序

```mermaid
flowchart LR
    S0["Step 00\n00_Preflight_And_Schemas.sql\n盘点14源表 + 建ODS/DW/SEC/ADS + 授权模板"]
    S1["Step 01\n01_ODS_AdapterViews_And_ConfigTables.sql\n3张EXCEL填报表 + 14张ODS.V_SRC_*适配视图"]
    S2["Step 02\n02_DW_SEC_PhysicalTables.sql\n8维+1桥接+3分区事实(含NSE)+2安全表+审计表"]
    S3["Step 03\n03_DW_Functions_And_ETL_Procedures.sql\n3只安全UDF + 7只ETL存储过程 + 总控入口"]
    S4["Step 04\n04_ADS_FineReport_WideViews.sql\n6张ADS.V_FR_*帆软宽表(MANY TO ONE优化)"]
    S5["Step 05\n05_Run_Initial_Daily_And_UAT_Audit.sql\n首次全量跑批 + RBAC种子 + UAT-00~06对账"]

    S0 --> S1 --> S2 --> S3 --> S4 --> S5
```

### 6 个可执行 SQL 脚本清单（位于 `02_DBA架构师/SAP_HANA可执行数据库运行脚本包/`）

| 执行序号 | 脚本文件名 | 核心职责 | 幂等性 / 可重复执行 | 预计耗时 |
| :---: | :--- | :--- | :--- | :---: |
| **00** | `00_Preflight_And_Schemas.sql` | 核验 `MANWAHCRM` 14 表、检查 `YEAR`/`LOAD_TIME`、幂等创建 4 个 Schema、提供 3 账号最小权限模板 | 完全幂等（已存在则跳过） | `< 2s` |
| **01** | `01_ODS_AdapterViews_And_ConfigTables.sql` | 创建 3 张 `ODS.EXCEL_*` 填报表 + 14 张精确对齐实表列名的 `ODS.V_SRC_*` 零拷贝视图 | 完全幂等（`CREATE OR REPLACE`） | `< 2s` |
| **02** | `02_DW_SEC_PhysicalTables.sql` | 创建全部 `DW` 列存维表、`RANGE(INVOICE_YEAR)` 分区事实表（含 NSE 冷分区）、`SEC` 权限表及静态种子数据 | 完全幂等（表存在不覆盖数据） | `< 5s` |
| **03** | `03_DW_Functions_And_ETL_Procedures.sql` | 编译 `FN_SAFE_DATE_MDY`/`FN_SAFE_DECIMAL`/`FN_SAFE_INT` 及 7 个清洗过程 + 总控 `SP_RUN_DAILY_ETL` | 完全幂等（`CREATE OR REPLACE`） | `< 3s` |
| **04** | `04_ADS_FineReport_WideViews.sql` | 发布 6 张直供帆软 `.cpt` 的 `ADS.V_FR_*` 语义宽表视图（100% 兼容现有 6 套 `.cpt`） | 完全幂等（`CREATE OR REPLACE`） | `< 2s` |
| **05** | `05_Run_Initial_Daily_And_UAT_Audit.sql` | 执行 `CALL DW.SP_RUN_DAILY_ETL(NULL)` 首次全量灌仓、初始化 `admin` RBAC 权限并跑完 `UAT-00 ~ UAT-06` | 完全幂等（按年清理重写） | `15~45s` |

---

## 三、两种标准执行方式

### 方式 A：SAP HANA Database Explorer / HANA Studio 图形界面（推荐首次上线）
1. 使用具备建 Schema/对象权限的 DBA 账号登录目标租户库（Tenant DB）。
2. 按序号 `00` -> `01` -> `02` -> `03` -> `04` -> `05` 依次打开 SQL Console，全选点击 **Run (F8)**。
3. 每步末尾均内置了系统表核验查询：
   - Step 00 末尾应看到 `MANWAHCRM` 共 **14 张表**、目标 Schema 共 **5 个**；
   - Step 01 末尾应看到 `ODS.V_SRC_*` 共 **14 张视图全部 `IS_VALID = TRUE`**；
   - Step 03 末尾应看到 3 个 `FUNCTION` + 8 个 `PROCEDURE` 全部 `IS_VALID = TRUE`；
   - Step 04 末尾应看到 6 张 `ADS.V_FR_*` 视图全部 `IS_VALID = TRUE`；
   - Step 05 末尾直接输出 `DW.ETL_AUDIT_LOG` 与 `UAT-01 ~ UAT-06` 核对结果。

### 方式 B：Linux / 运维服务器 `hdbsql` 命令行一键串行部署
```bash
# 仅需将占位符替换为现场真实 HANA 连接信息（切勿将真实密码写入 Git 仓库）
HANA_HOST="<HANA_HOST>:<PORT>"
HANA_USER="<DBA_USER>"
SCRIPT_DIR="02_DBA架构师/SAP_HANA可执行数据库运行脚本包"

for f in \
  00_Preflight_And_Schemas.sql \
  01_ODS_AdapterViews_And_ConfigTables.sql \
  02_DW_SEC_PhysicalTables.sql \
  03_DW_Functions_And_ETL_Procedures.sql \
  04_ADS_FineReport_WideViews.sql \
  05_Run_Initial_Daily_And_UAT_Audit.sql
do
  echo ">>> Executing ${f} ..."
  hdbsql -n "${HANA_HOST}" -u "${HANA_USER}" -a -x -I "${SCRIPT_DIR}/${f}" || exit 1
done
```

---

## 四、日常运行与 Java 后端定时联动（每日 T+1 生产闭环）

日常运行**不需要重复执行 00~04 脚本**，仅需在 Java 后端完成当日 CSV -> `MANWAHCRM` 14 张表入库后，通过 JDBC 触发一句存储过程即可自动完成全部维表更新、当年分区事实重算、在手订单快照刷新与审计日志落盘：

```java
// Java 后端每日写完 MANWAHCRM 14 表后调用（使用最小权限账号 ETL_RUNNER_SVC）
int currentYear = java.time.LocalDate.now().getYear();
try (java.sql.CallableStatement cs = conn.prepareCall("{ CALL \"DW\".\"SP_RUN_DAILY_ETL\"(?) }")) {
    cs.setInt(1, currentYear); // 日常仅重算当年分区；如需全量重算则传 cs.setNull(1, java.sql.Types.INTEGER)
    cs.execute();
}
```

### 日常运维关键规则
1. **跨年 1 月份保护**：每年 1 月份若 ERP 仍存在上一年 12 月尾单补开红字/调整发票，建议在 1 月份额外补跑一次上一年分区：`CALL "DW"."SP_RUN_DAILY_ETL"(YEAR(CURRENT_DATE) - 1);`。
2. **历史缺口单年补数**：例如从旧环境补提 `FFI_InvoiceDetail2023.csv` 导入 `MANWAHCRM.FFI_INVOICEDETAIL`（`YEAR = '2023'`）后，仅需单跑：`CALL "DW"."SP_LOAD_FACT_INVOICES_FFI"(2023);`，不影响其他年份数据。
3. **填报主数据生效**：财务或销售运营通过帆软 `06_MasterData_Entry.cpt` 维护 `ODS.EXCEL_FISCAL_CALENDAR` 或 `ODS.EXCEL_SALES_MANAGERS_REPS` 后，若需立刻生效，执行一次 `CALL "DW"."SP_BUILD_DIM_CALENDAR"(); CALL "DW"."SP_LOAD_DIM_SALES_REP"();` 即可（耗时 `< 1 秒`）。
4. **每日健康巡检**：通过查询 `SELECT TOP 10 * FROM "DW"."ETL_AUDIT_LOG" ORDER BY AUDIT_ID DESC;` 即可确认当日跑批是否出现 `SP_RUN_DAILY_ETL_DONE` 闭环记录，以及红字行、孤儿抬头、负排产异常计数是否在正常区间。

---

## 五、常见异常排查速查表

| 现象 | 可能原因 | 标准化处置动作 |
| :--- | :--- | :--- |
| `insufficient privilege: Not authorized` | 执行账号缺少 `MANWAHCRM` 的 `SELECT` 或 `DW` 的 `EXECUTE` 权限 | 执行 `00_Preflight_And_Schemas.sql` 中 STEP 0.5 对应账号的 `GRANT` 语句 |
| `UAT-02` 中某年 `DETAIL_ROWS = 0` | `MANWAHCRM` 对应表该年尚未导入，或 `INVOICEDATE` 日期格式非常规 | 执行 `00` 脚本 STEP 0.3 检查 `YEAR` 分布；抽查 `SELECT TOP 10 INVOICEDATE FROM MANWAHCRM.INVOICEHEADER` 核验日期文本格式 |
| 帆软打开报表为空白（0 行） | 当前登录帆软账号 `$fine_username` 未在 `SEC.USER_CUSTOMER_AUTH` 授权 | 在 `05` 脚本 STEP 5.3 中为该账号 `UPSERT` 一条 `ALL`/`COMPANY`/`MANAGER`/`REP`/`CUSTOMER` 授权记录 |
| `UAT-06` 出现 `UNMAPPED_CUSTOMERS_IN_SALES > 0` | 发票表中存在新客户号，但当日 `CUSTOMERS`/`FFI_CUSTOMER` 尚未同步 | 通知 Java 后端补跑客户主数据表，再调用 `CALL "DW"."SP_LOAD_DIM_CUSTOMER"();` |
| 2028 年后发票入库进入 `PARTITION OTHERS` | 当年尚未新增年度 `RANGE` 分区 | 执行 `ALTER TABLE "DW"."FACT_INVOICE_HEADER" ADD PARTITION VALUE = 2028;`（明细表同理） |
