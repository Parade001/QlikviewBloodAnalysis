# SAP HANA 性能优化、SQL 业务口径对齐与缺失数据全景汇总方案

> **文档状态**：最终权威汇总版（替代并取代已清理的旧版 `HANA性能_SQL口径对齐与缺失数据全链路修正方案.md`、`01_web_v3_最终可执行架构与开发方案.md`、`review.md`）  
> **审计基准日期**：2026-12-05  
> **审计范围**：原始 QlikView 6 套抽取脚本与运行日志（`factsInvoices`、`factsInvoices_FFI`、`dimCalendar`、`dimCustomer`、`dimSalesReps`、`factOpenOrders`、`*.qvw.log`）、`Full_map.png` 与 `/设计师/` 全部 14 张原稿截图、`0831_Origin_Qlikview_Qvw(面向开发)/` 全部本地文件、SAP HANA `00~05*.sql` 与 `06_WebBI_Delta_Patch.sql`、`bi-gateway-fastify` 全部源码、`bi-web` 全部引擎与视图源码、`sqldebug.md`（含解码 L128 `DW.ETL_AUDIT_LOG` 实库截图）。  
> **硬门禁执行声明（Gate 3）**：本轮严格执行 **零代码/零 SQL/零配置修改，仅产出本汇总方案并清理 3 份零依赖冗余历史文档**，待上游缺失数据与外部 Java 同步条件全部关闭后再解封代码改造。

---

## 目录

1. [执行摘要与大前提门禁结论（Gate 3）](#一执行摘要与大前提门禁结论gate-3)
2. [第一章（任务三 / 大前提）：缺失上游数据源全景审计与补数解封条件](#二第一章任务三--大前提缺失上游数据源全景审计与补数解封条件)
3. [第二章（任务一）：Node.js 后端（`bi-gateway-fastify`）SAP HANA 性能与稳定性深度审计及优化方案](#三第二章任务一nodejs-后端bi-gateway-fastifysap-hana-性能与稳定性深度审计及优化方案)
4. [第三章（任务二）：全链路 SQL 口径与业务数据对齐审计及升级设计方案](#四第三章任务二全链路-sql-口径与业务数据对齐审计及升级设计方案)
5. [第四章：仓库 Markdown 文档全景盘点（清理前 42 份 / 清理后 40 份）与历史冗余清理台账](#五第四章仓库-markdown-文档全景盘点清理前-42-份--清理后-40-份与历史冗余清理台账)
6. [第五章：附录 — 生产 SAP HANA（DBeaver）一键诊断、补数核查与验收 SQL 工具包](#六第五章附录--生产-sap-hanadbeaver一键诊断补数核查与验收-sql-工具包)

---

## 一、执行摘要与大前提门禁结论（Gate 3）

### 1.1 硬门禁裁决（GATE 3: BLOCKED — 暂不修改代码）

经过对本地样本库、QlikView 展示模型（`Full_map.png`）、14 张设计师原稿、HANA `00~06*.sql` 及生产实库日志（`sqldebug.md` 含解码后的 L128 `DW.ETL_AUDIT_LOG` 截图）的逐项交叉核实，**明确判定 Gate 3 触发**：

> **核心结论**：当前**无法**仅靠修改本仓库代码或 SQL 实现完整、准确的业务数据对齐。即使把本仓库内所有 Node.js、Web BI 与 HANA SQL 缺陷全部修完，报表仍会缺失 **10–17 年 SMI/FFI 历史销售明细**、**SMI 面料字典与二级面料分类**、**SMI 产品大类与 L1/L2/L3 二级品类**、**`GroupCollection` 权威归属规则** 以及 **真实行级与页签权限数据**。

触发硬门禁的 **两类阻塞性事实**：
1. **五大上游核心源文件在本仓库与生产 HANA `MANWAHCRM`（17 表）双双缺失**：
   - `CoverTypes` 层级维表（`DW.DIM_COVER_TYPE` 仅硬编码 1 行 `CF-FAB`）；
   - `ProductTypes` 层级维表（仅存在扁平的 `FFI_Category.csv`，无父级/L1/L2/L3 且完全缺 SMI 产品品类）；
   - `GroupCollection`（`Collection`）权威源映射；
   - `Authorization`（`%AuthID` / `USER` / `AuthID`）与 `TABACCESS`（`NTNAME` + 4 页签权限）真实权限源；
   - `10.1.1.56` 上的 `Presentation\Southern Motion v3.qvw` 及 `dimProducts` / `dimCoverTypes` / `dimProductTypes` 抽取脚本。
2. **生产 HANA `MANWAHCRM` / `DW` 历史事实与外部 Java 调度存在严重断档**（`sqldebug.md` 实锤）：
   - **SMI 2008–2024 历史发票未同步入 `MANWAHCRM`**：`DW` 仅落入 2025–2026（89,018 条抬头 / 226,264 条明细），对比 `factsInvoices.qvw.log`（2018–2024 共 499,469 条抬头 / 1,466,390 条明细 + 2008–2017 冷历史）严重缺失；
   - **FFI 2014–2025 发票明细未入 `DW.FACT_INVOICE_DETAIL`**：`DW` 抬头已入 13 年（185,083 条 / `$1,165,204,682.97`），明细却仅入 47,216 条（`$55,569,760.44`，2026 年 47,215 行 + 2025 年 1 行 `$330`），缺口约 **`$11.1 亿`**，需在生产 HANA 执行排查 SQL 确认是后补同步未重跑 ETL 还是历史单号格式失配；
   - **外部 Java 定时任务从未触发 `DW.SP_RUN_DAILY_ETL`**：`DW.ETL_AUDIT_LOG` 从头到尾仅在 `2026-11-24 05:59:46 ~ 06:01:07` 运行过 1 次，导致在手订单快照停更 10+ 天且新同步数据滞留在 `MANWAHCRM`。

### 1.2 全景问题规模速览（经交叉验证去伪存真）

| 审计维度 | P0（阻断/失真/崩溃） | P1（严重偏差/瓶颈） | P2（体验/运维优化） | 对应章节 |
| :--- | :---: | :---: | :---: | :--- |
| **任务三：缺失上游源与生产补数** | 5 类上游源缺失 + 3 项生产同步断档 | 本地 0831 样本缺 SMI 与 FFI 2014–2021 + 2 组重复主键业务仲裁 | `0831.../md/` 59.3 MB CSV 冗余镜像 | [第一章](#二第一章任务三--大前提缺失上游数据源全景审计与补数解封条件) |
| **任务一：Node.js HANA 性能与稳定性** | 7 项（SQL `[260]` 误熔断、超时僵尸查询、V8 512 MiB 上限/截断、300 MB 裸传重盘、分区裁剪失效、查单全表汇总、5-Way 权限 JOIN） | 7 项（驱动参数、降级结果污染 30m 缓存、Mode B 无防抖放大、bootstrap 17 数组、`health/ping` DoS、只写不读持久化、物理预聚合表+定向索引） | 3 项（按年增量快照、导出背压与 `bodyLimit`、微分配与 `/query/associative` 缓存） | [第二章](#三第二章任务一nodejs-后端bi-gateway-fastifysap-hana-性能与稳定性深度审计及优化方案) |
| **任务二：全链路 SQL 与业务口径对齐** | 14 项（`CustomerGroupSFI` 2 跳偏差、SMI 业务员前导零失配、发票 Join/归档冲突、`DIM_CALENDAR` 丢 2005–2006、`06` 补丁全面报错、`LOAD_TIME` 截断、Mode B 缺失列/越权、20 万行分裂、财年错位 1 年、前端财年反转、查单客户 0 行、同期对比硬编码 `Jul`、`Placements` 0 客户、`etlWatcher` 报错） | 13 项（Open Orders 缺 8 开关/Tag/Seats、左侧栏串库、`Avg/Min/Max` 三口径、`NOT IN` 丢 NULL、`grossMarginPct` 100x 冲突、层级合并、`Year/Month` 两处 Bug、`SalesSubViews` 忽略财年、Mode B `LIMIT` 扭曲、FFI 短款号 Seats、时间类型不一致、字段伪造、日期 UDF 异常） | 6 项（FFI 大小写、Open Orders 布局、Invoice Search 缺失列、负排产展示、毛利独立展示、Java 水位线编排） | [第三章](#四第三章任务二全链路-sql-口径与业务数据对齐审计及升级设计方案) |

### 1.3 历史旧版文档与 `README_P0` 全面勘误对照表

本轮交叉核实纠正了旧版 `HANA性能_SQL口径对齐与缺失数据全链路修正方案.md` 与 `README_P0手工表与数据加载策略全景分析.md` 中的 **11 处事实错误或过时结论**，后续开发必须以本表为准：

| # | 旧文档错误 / 过时表述 | 实测真相（第一手源码/数据铁证） |
| :-: | :--- | :--- |
| **1** | **高危错误**：旧方案 L91/95/208 建议 `fiscalYear` 分区下推为 `INVOICE_YEAR IN (fy-1, fy)` | `0831.../md/FiscalCalendar.md` 实测：**每个 `FY(Y)` 均以起始年命名并跨自然年 `Y` 与 `Y+1`**（`FY2024`: `2024-06-30..2025-06-28`；`FY2025`: `2025-06-29..2026-03-31`；`FY2026`: `2026-04-01..2027-03-31`）。下推 `(fy-1, fy)` 会静默丢失 `fy+1` 年 1–6 月全部数据！**正确下推必须为 `INVOICE_YEAR IN (fy, fy+1)`**（优先由 `DIM_CALENDAR` 查精确上下界）。 |
| **2** | 旧方案 L87 称 `2008–2023` 分区为 `PAGE LOADABLE`，`2024–2027` 为 `COLUMN LOADABLE` | `02_DW_SEC_PhysicalTables.sql:235-247,310-322` 仅对 **`2008 <= VALUES < 2019`** 声明了 `PAGE LOADABLE`；`2019..2027` 与 `OTHERS` 均为默认 `COLUMN LOADABLE`（共 11 个分区）。 |
| **3** | 旧方案 L112 建议在 Node.js `@sap/hana-client` 连接参数中设置 `fetchSize: 5000` | 核验 SAP Help Portal：`fetchSize` 是 **JDBC** 属性，并非 Node.js `@sap/hana-client` 原生连接选项。Node.js v2.24 应使用 `ResultSet` 流式消费（`conn.prepare` → `stmt.execQuery` → `ResultSet` 或 `@sap/hana-client/extension/Stream`）、`resultSetRowSetLimit`（v2.20+，单位为行数）、`compress: true`、`statementCacheSize`。 |
| **4** | `hanaPool.ts:155,170` 注释认为 `poolCapacity: 0` 代表“不保留空闲连接” | 核验 SAP Help Portal：`poolCapacity: 0` 实际表示 **空闲连接数无上限**（当前仅被 `maxConnectedOrPooled: 1` 间接限制为 1，连接仍会空闲存活 15 秒）。 |
| **5** | 旧方案 L28/L100 估算 20 万行切片 JSON 仅 80–120 MB（~500 B/行） | Node.js 直接实测 `SalesLineRecord`（67 个字段，`biDataEngine.ts:12-80`）：约 **1,531–1,559 B/行** → 20 万行原始 JSON 约 **292–297 MB**，50 万行（`env.ts:56` 允许上限）约 **730–743 MB**。因 V8 最大字符串长度为 **512 MiB**（536,870,888 字符），`HANA_SNAPSHOT_MAX_ROWS` 一旦超过 **~34.5 万行** 即触发 `RangeError: Invalid string length` 直接崩溃！ |
| **6** | 旧方案 L111/L210 引用 `user.authScopeType === 'ALL'` | `bi-gateway-fastify/src/plugins/authGuard.ts:21` 中 `BiUserContext` 的真实字段名为 **`user.scopeType`**（`'ALL' | 'COMPANY' | 'MANAGER' | 'REP'`）。 |
| **7** | 旧方案 L244、`README_P0:57`、`migrationData.ts:260,274` 均称本地仓库缺 `FFI_InvoiceDetail2023.csv` | 实盘核查：`0831_Origin_Qlikview_Qvw(面向开发)/FFI_InvoiceDetail2023.csv`（11.13 MB，**69,515 行**，`NetSaleAmt = $116,378,038.16`，与 `FFI_InvoiceHeader2023.csv` 100% 匹配且与 `factsInvoices_FFI.qvw.log:405` 逐行一致）与 `md/FFI_InvoiceDetail2023.md` **均已存在**。 |
| **8** | 旧方案 `GAP-04`（L258）将看板 `RSM = 3` 误判为“9 名销售经理缺失了 6 名” | 实查原 QlikView `设计师/selections.png`（`Director` 框）同样仅显示 **3 人**（`Al Matthews`、`Phillip Gough`、`Unknown`），因 `SalesManagers_SalesReps.xls` `List` 页签 125 行仅分配了 `100`(23 人)、`130`(69 人)、`999`(33 人) 三个经理 ID，其余 6 位经理当前在 `List` 中无名下业务员。真正的经理关联 Bug 是 SMI 前导零失配（见第三章 `P0-2`）。 |
| **9** | 旧方案 L31/L166-171 漏报了 `06_WebBI_Delta_Patch.sql` 与 `masterData.ts` 的致命逻辑缺陷 | 除旧方案提及的 4 处语法错外，`06_WebBI_Delta_Patch.sql:49,52` 给 `MANWAHCRM_SYNC` 硬赋 `10 AS RN` 再过滤 `WHERE RN = 1`（**静默丢弃 100% 同步行**）；且 `L31,36-38,66,68-69,98,101-102` 及 `masterData.ts:78,116,148` 均访问 `ODS.EXCEL_*` 不存在的列（`"DATE"`, `IS_ACTIVE`, `SALES_REP_NAME`, `UPDATED_BY`, `UPDATED_AT`），`GET /master-data/:type` 仅返回写死的内存假数组，从未查 HANA。 |
| **10** | `README_P0` 称“暂未修改 `00~05*.sql`、仅 14 表”、称财年页签名为 `FiscalDate`、且链接了 `./public/assets/aistudio/14_____869388f9.sql` | 现行 `00_Preflight`、`01_ODS`、`03_DW` **均已升级至 17 表**并内置 `V_SRC_*` 去重、`Q1~Q4` 统一与 1 月跨年回溯；`FiscalCalendar.xls` 真实页签名为 **`Sheet1`**（`dimCalendar/LoadScript.txt:143`、`md/FiscalCalendar.md:1`）；`public/assets/aistudio/14_____869388f9.sql` 已于提交 `81a77f7` 删除（且导致现有 `cptValidation.test.ts:10,295` 失败）。 |
| **11** | 其他低估与行号误差（`bootstrap.ts`、debounce、行号） | `bootstrap.ts` 实为 3 次 `getScopedSalesLines` + 7 次 `distinct()`（共 12+ 遍扫描、分配 17 个 20 万行数组）；提交 `4ef1fd2` 虽称防抖但 `SalesAnalysisView.tsx` / `SalesSubViews.tsx` / `MyReportsView.tsx` 均无 debounce 定时器；行号修正：`hanaPool.ts:545`（非 442）、`hanaSnapshotService.ts:246,261,350-372,605`（非 244/285/547）、`02_DW:445-446`（非 101）、`queryBuilder.ts:234-235,245-246,307-308`（非 242-244）。 |

---

## 二、第一章（任务三 / 大前提）：缺失上游数据源全景审计与补数解封条件

### 2.1 生产 SAP HANA 现状实锤（`sqldebug.md` + 解码 L128 `DW.ETL_AUDIT_LOG` 截图）

经解码 `sqldebug.md` 第 128 行内嵌 Base64 截图（DBeaver 直连生产 HANA `DW` 执行 `SELECT TOP 30 * FROM "DW"."ETL_AUDIT_LOG" ORDER BY AUDIT_ID DESC`），确认生产数仓**有史以来仅运行过 1 次全量 ETL（`2026-11-24 05:59:46 ~ 06:01:07`，共 11 条日志）**：

| 序 | `BATCH_TIME` | `STEP_NAME` | `TARGET_TABLE` | `ROW_COUNT_LOADED` | `CONTROL_AMOUNT` ($) | 实测解读 |
| :-: | :--- | :--- | :--- | ---: | ---: | :--- |
| 11 | `2026-11-24 05:59:46.730` | `SP_RUN_DAILY_ETL_START` | `ALL_DW_TABLES` | 0 | `NULL` | 唯一一次跑批启动（由 FFI 抬头 13 年全量反推为 `FULL_RELOAD`） |
| 10 | `2026-11-24 05:59:56.323` | `SP_BUILD_DIM_CALENDAR` | `DW.DIM_CALENDAR` | 10,592 | `NULL` | 2007-01-01 ~ 2035-12-31（缺 2005–2006） |
| 9 | `2026-11-24 05:59:56.496` | `SP_LOAD_DIM_SALES_REP` | `DW.DIM_SALES_REP` | 202 | `NULL` | SMI + FFI 业务员维表 |
| 8 | `2026-11-24 05:59:56.749` | `SP_LOAD_DIM_CUSTOMER` | `DW.DIM_CUSTOMER` | 7,935 | `NULL` | SMI + FFI 客户维表 |
| 7 | `2026-11-24 05:59:58.582` | `SP_LOAD_DIM_PRODUCT` | `DW.DIM_PRODUCT` | 34,464 | `NULL` | SMI + FFI 去重后款式表 |
| 6 | `2026-11-24 06:00:29.296` | `SP_LOAD_FACT_INVOICES_SMI` | `DW.FACT_INVOICE_HEADER` | **89,018** | **193,574,178.44** | **仅含 2025–2026**（见下表与 QVW 日志对照） |
| 5 | `2026-11-24 06:00:29.330` | `SP_LOAD_FACT_INVOICES_SMI` | `DW.FACT_INVOICE_DETAIL` | **226,264** | **192,759,818.00** | **仅含 2025 (131,997) + 2026 (94,267)** |
| 4 | `2026-11-24 06:01:00.841` | `SP_LOAD_FACT_INVOICES_FFI` | `DW.FACT_INVOICE_HEADER` | **185,083** | **1,165,204,682.97** | **2014–2026 共 13 年齐全** |
| 3 | `2026-11-24 06:01:00.871` | `SP_LOAD_FACT_INVOICES_FFI` | `DW.FACT_INVOICE_DETAIL` | **47,216** | **55,569,760.44** | **仅含 2026 (47,215) + 2025 (1 行 `$330`)；缺失 2014–2025 约 `$11.1 亿`！** |
| 2 | `2026-11-24 06:01:07.336` | `SP_LOAD_FACT_OPEN_ORDERS` | `DW.FACT_OPEN_ORDERS` | **21,861** | **25,339,262.17** | 停留在 `2026-11-24` 未日更 |
| 1 | `2026-11-24 06:01:07.418` | `SP_RUN_DAILY_ETL_DONE` | `ALL_DW_TABLES` | 0 | `NULL` | 跑批结束，此后 10+ 天无任何调度执行 |

**与 `sqldebug.md` 及 `factsInvoices*.qvw.log` (`2026-11-20`) 交叉铁证**：
- **分区精确闭环**：`DW.FACT_INVOICE_DETAIL` 分区行数（`sqldebug.md:41,65`）为 `2008–2024 = 0`、`2025 = 131,998`（SMI 131,997 + FFI 1）、`2026 = 141,482`（SMI 94,267 + FFI 47,215），合计 **`273,480` = `226,264 + 47,216`** 逐行相等。
- **SMI 历史未同步铁证**：`sqldebug.md:96-101` 中 4 张 `MANWAHCRM` 发票表按 `"YEAR"` 分组仅返回 **39 行**，扣除 FFI 抬头 13 年（2014–2026）+ FFI 明细 13 年（2014–2026）共 26 行后，**SMI 抬头+明细合计仅 13 个年份分组（且含 `2005/2006/2007`）**。对照 `factsInvoices.qvw.log`（`2026-11-20`）：SMI 仅 `InvoiceHeader2025.csv` 单文件就有 **89,184 行**、`InvoiceDetail2025.csv` 单文件就有 **226,704 行**（因 `factsInvoices` 脚本未拆 2026 Tab，SMI 2025 文件同时装了 2025+2026 两年），而 **2018–2024 共 7 年合计有 499,469 条抬头与 1,466,390 条明细**（2018–2025 QVD 合并 `1,703,061` 行），另加 2008–2017 历史冷归档。由此 **100% 实锤外部 Java 后端尚未将 SMI 2008–2024 历史发票同步进 `MANWAHCRM`**。
- **FFI 历史明细断档**：`factsInvoices_FFI.qvw.log`（`2026-11-20`）显示 FFI 2019–2026 活跃 CSV + 2018 QVD 共 **664,127 行**（2026 单年为 13,818 抬头 / 47,852 明细），另加 2014–2017 冷归档。生产 `MANWAHCRM.FFI_INVOICEDETAIL` 已有 2014–2026 共 13 年记录，但 `DW` 中 2014–2024 全为 0、2025 仅 1 行，必须先在生产库运行附录 `SQL-1` 与 `SQL-2` 确认是 `11-24 06:01` 后补同步未重跑 ETL，还是 `INVOICENO`/`ORDERNO` 格式差异（如 `.0` 后缀、空格、`0` vs `NULL`）导致 `INNER JOIN` 全部丢弃。

### 2.2 全量上游数据源缺口矩阵（公司 × 表 × 年份）

全部 6 份仓库 QlikView 脚本均仅读取本地 CSV / XLS / QVD，**无任何 ODBC/DB 直连**；经核查 `Full_map.png` 与 14 张设计师原稿，**不存在独立的 Budget / Target / Container / PriceList 外部源文件**（单价与 5 项成本直接来自 `InvoiceDetail` CSV）。

| 域 | QlikView 权威上游源 | 本地 `0831_Origin...` 样本 | 生产 HANA `MANWAHCRM` (17 表) | 生产 HANA `DW` (`sqldebug.md`) | Gate 3 影响与缺口 |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **SMI** | `InvoiceHeader2008..2025.csv` (+2026) | **全缺（0 份）** | 仅部分（含 `2005–07` 与 `2025/26`，**缺 `2008–2024`**） | 89,018 行（仅 `2025–2026`） | **硬阻断**：需外部 Java 补同步 `2008–2024`（至少 `2016–2024` 对齐 10 年视角） |
| **SMI** | `InvoiceDetail2008..2025.csv` (+2026) | **全缺（0 份）** | 仅部分（**缺 `2008–2024`**） | 226,264 行（仅 `2025–2026`） | **硬阻断**：缺 `2018–2024` 146.6 万行 + `2008–2017` 冷历史 |
| **SMI** | `OpenOrders.csv` | 有（13,325 行，`2026-08-29`） | `OPENORDERS` 有 | 已入 `DW.FACT_OPEN_ORDERS`（停更 `11-24`） | 需 Java 每日串联触发 `SP_RUN_DAILY_ETL` |
| **SMI** | `Customers.csv`、`SalesReps.csv`、`Styles.csv`、`BOLCodes.csv` | **4 份全缺** | 4 张物理表均已存在 | 已入 `DW` 维表 | 缺本地开发测试样本；生产表已存在 |
| **FFI** | `FFI_InvoiceHeader2014..2026.csv` | `2022–2026` 有（**缺 `2014–2021`**；2026 截至 `08-29`） | `FFI_INVOICEHEADER`：`2014–2026`（13 年） | 185,083 行（`$1.165B`，13 年齐全） | 生产基本完整（重跑后刷新 `HAS_DETAIL_LINES`） |
| **FFI** | `FFI_InvoiceDetail2014..2026.csv` | `2022–2026` 有（**含 2023：69,515 行！**；**缺 `2014–2021`**） | `FFI_INVOICEDETAIL`：`2014–2026`（13 年） | **仅 47,216 行（`$55.57M`，2026 + 1 行 2025）** | **硬阻断**：`2014–2025` 约 `$11.1 亿` 未入仓，需生产库跑 `SQL-1/2` 诊断并重跑 ETL |
| **FFI** | `FFI_OpenOrders.csv` / `FFI_Customer.csv` / `FFI_SalesRep.csv` / `FFI_Style.csv` / `FFI_Category.csv` | 5 份全有（9,066 / 3,901 / 68 / 29,661 / 105 行） | 5 张物理表均已存在 | 已入仓（在手订单停更 `11-24`） | `FFI_Category` 为单层扁平表，缺父级层级 |
| **共享** | `FiscalCalendar.xls`（`Sheet1`，7,030 行 `2008-01-01..2027-03-31`） | 有（含 `md/` 镜像） | `FISCAL_CALENDAR` 已在 `00/01/03` 建表适配，**生产行数待 `SQL-4` 核验** | `DW.DIM_CALENDAR` 10,592 行 | 需实库核验同步完整度；Web 覆盖通道 `06` 补丁待修 |
| **共享** | `SalesManagers.xls`（`List`，9 行）& `SalesManagers_SalesReps.xls`（`List`，125 行） | 有（含 2 组重复主键 `FFI-510`/`SMI-238`） | `SALES_MANAGERS*` 已在 `00/01/03` 建表适配，**生产行数待 `SQL-4` 核验** | `DW.DIM_SALES_REP` 202 行 | 需核验生产行数 + 业务仲裁 `FFI-510`/`SMI-238` + 修复 SMI 前导零关联 |
| **双缺** | **`CoverTypes` 层级字典**（`CoverTypeId`, `Parent`, `Cover Type`, `Cover Type1/2`, `Path`, `Level`） | **彻底缺失** | **无 `MANWAHCRM` 表** | `DW.DIM_COVER_TYPE` 仅硬编码 1 行 `CF-FAB` | **硬阻断**：SMI `OpenOrders.csv` 实含 `CLTH-L`(3,098)、`CF-KIT`(710)、`CUNKN`(4)，原稿 `selections.png` 有 10+ 种 `Cover Type Sub Cat`，代码无法凭空推算 |
| **双缺** | **`ProductTypes` 层级字典**（`ProductTypeId`, `Parent`, `Product Type`, `Product Type1/2/3`, `Path`, `Level`） | **彻底缺失**（仅有扁平 `FFI_Category.csv`） | **无 `MANWAHCRM` 表** | `DW.DIM_PRODUCT_TYPE` 无任何 SMI 品类且 `L1/L2/L3/Parent` 全空 | **硬阻断**：`selections.png` 显示 `Stationary - ACCENT CHAIR` 等父子层级及 SMI 品类（`Recliner`/`Motion`/`Elevate` 等），代码无法推算 |
| **双缺** | **`GroupCollection`（`Collection`）映射**（`Full_map.png` `LinkTable.GroupCollection` + `Placements.png`） | **彻底缺失** | **无对应列/表** | 缺失（Node 硬赋 `STYLE_GROUP`） | **硬阻断**：权威规则未提供，无法 100% 区分 `Group` 与 `Collection` |
| **双缺** | **`Authorization`（`%AuthID`, `USER`, `AuthID`）& `TABACCESS`（`NTNAME`, 4 页签开关）** | **彻底缺失** | **无 `MANWAHCRM` 表** | `SEC.*` 仅 1 行占位 `'admin'` | **硬阻断**：无真实业务员/经理/高管行级与页签权限清单 |
| **缺脚本** | **`Southern Motion v3.qvw` + `dimProducts` / `dimCoverTypes` / `dimProductTypes` 脚本**（`10.1.1.56`） | **彻底缺失** | N/A | N/A | 仓库 6 脚本无一读取 `Styles`/`BOLCodes`/`FFI_Style`/`FFI_Category`/`CoverTypes`/`ProductTypes`，需补齐原脚本确认口径 |

> **补充黄金基准（纠正旧文档缺失的 2023 FFI 明细）**：经 Python `Decimal` 精确核验 `0831_Origin_Qlikview_Qvw(面向开发)/FFI_InvoiceDetail2023.csv`，关键控制总账如下（可直接补入 UAT 验收）：
> - 明细行数：**`69,515`**（与 `factsInvoices_FFI.qvw.log:405` 100% 一致）｜唯一发票数：**`16,485`**（匹配 `FFI_InvoiceHeader2023.csv` 16,582 张抬头，97 张孤儿抬头，明细 100.0% 匹配）
> - `QtyShipped`：**`412,410`**｜`GrossSales`：**`$117,475,960.84`**｜`OrderDiscountAmt`：**`$1,097,922.68`**｜**`NetSaleAmt`：`$116,378,038.16`**｜`TotalCost`：**`$102,138,151.40`**｜含 SGA 净利：**`$14,239,886.76`（12.24%）**｜红字单 `15` 行｜零元单 `491` 行。

### 2.3 业务待确认项与暂定推断边界

1. **2 组重复主键业务仲裁（`SalesManagers_SalesReps.xls` `List` 页签）**：
   - `FFI-510` 与 `SMI-238` 在 `List` 页签均同时存在 `Doug Parr` 与 `Michael Womack` 两行（销售经理均为 `130 Al Matthews`）。请业务负责人（Jim / Al Matthews）书面确认当前有效归属人，并在上线后通过 `ODS.EXCEL_SALES_MANAGERS_REPS` 优先级 1 锁定。
2. **`Group` vs `Collection` 暂定推断说明（待源脚本证实）**：
   - `Full_map.png` 中 `GroupCollection` 位于 `LinkTable`，`StyleGroup` 位于 `Products`；`设计师/Sales Analysis-placements.png` 与 `selections.png` 中 `Group` 为短前缀代码（`01`、`17`、`21`、`25`、`28`、`39`），位于 `GroupCollection` 之上；而 `FFI_Style.csv` 的 `StyleGroup` 列存的是系列名字符串（如 `LUX 7000 HOGAN COTTON ACCENTS`）。
   - **严谨边界**：在未拿到 `Southern Motion v3.qvw` 和 `dimProducts` 源码前，**“将 `Style` 短前缀作为 `Group`、将 `StyleGroup` 作为 `Collection`”仅作为暂定推断（Provisional Hypothesis），不可视为已 100% 证实的业务真值**，必须从 `10.1.1.56` 提取原脚本最终确认。

### 2.4 解封进入代码/SQL 改造阶段的前置补数 Checklist

仅当以下 **6 项前置条件** 闭环（或经业务书面签字确认可分期降级）后，才解封进入代码与 SQL 改造阶段：

- [ ] **GATE-A（生产 HANA 诊断）**：DBA 在生产 HANA 运行附录 `SQL-1`、`SQL-2`、`SQL-3`、`SQL-4`，输出：(1) `MANWAHCRM` 4 张发票表按年行数与 `MAX(LOAD_TIME)`；(2) FFI 2014–2025 明细未入仓根因（补数晚于 11-24 还是单号格式失配）；(3) 3 张手工表在 `MANWAHCRM` 中的实际行数。
- [ ] **GATE-B（外部 Java 历史补数与调度串联）**：外部 Java 团队补同步 **SMI `2008–2024` 发票抬头与明细**（至少补齐 `2016–2024`）进 `MANWAHCRM`，核实 FFI 2014–2025 完整度及 3 张手工表同步，并排期在每日定时同步末尾串联调用 `CALL "DW"."SP_RUN_DAILY_ETL"(YEAR(CURRENT_DATE))` + `POST /internal/refresh-slices`。
- [ ] **GATE-C（缺失维表源补齐）**：从 `10.1.1.56` 或 ERP 导出并同步 **`CoverTypes` 层级表**（含 SMI/FFI 全量 `CoverTypeId`、`Parent`、`L1/L2`）与 **`ProductTypes` 层级表**（含 SMI/FFI 全量 `ProductTypeId`、`Parent`、`L1/L2/L3`）入 `MANWAHCRM`。
- [ ] **GATE-D（原 QVW 展示与产品脚本补齐）**：从 `10.1.1.56` 提取 `Southern Motion v3.qvw` 及 `dimProducts` / `dimCoverTypes` / `dimProductTypes` 脚本（或导出其 Load Script 与对象表达式），锁定 `GroupCollection`、`Best Sellers`、`Period Comparison` 与 `Placements` 权威规则。
- [ ] **GATE-E（权限源表补齐）**：客户 IT 提供原 `Authorization` 与 `TABACCESS` 真实用户权限清单及财务成本可见名单（`CAN_VIEW_COST`），写入 `SEC.USER_CUSTOMER_AUTH`、`SEC.USER_TAB_ACCESS`、`SEC.USER_ROLE_POLICY`。
- [ ] **GATE-F（业务书面仲裁）**：确认 `FFI-510` / `SMI-238` 有效业务员，以及 `2005–2007` SMI 极早期数据是否保留展示。

---

## 三、第二章（任务一）：Node.js 后端（`bi-gateway-fastify`）SAP HANA 性能与稳定性深度审计及优化方案

### 3.1 Section A — 当前代码已落地优化（禁止返工）

以下 6 项机制已存在于现行代码中，后续改造应直接保留复用，避免重复造轮子：
1. **回调式 `pool.getConnection(cb)` 无 `{}` 参数**：`bi-gateway-fastify/src/plugins/hanaPool.ts:527`（由 `hanaPool.test.ts:11-46` 保护）。
2. **独立 `snapshotPool`（180s `communicationTimeout`）**：`hanaPool.ts:157-174, 407-422`（提交 `5060ab5`），避免快照按年拉取触发 15s socket 读超时。
3. **迭代式数组追加防 V8 栈溢出**：`hanaSnapshotService.ts:543-545, 571-573, 597-599` 与 `queryBuilder.ts:164-166, 176-178`（提交 `2b8220c`），已替换 `push(...chunk)`。
4. **零 HANA 压力的全历史月度立方（~240 行）+ Single-Flight 合并 + 30 分钟/600 条 `queryLruCache`**：`hanaSnapshotService.ts:350-397`、`biDataEngine.ts:1025-1177`、`routes/query.ts:29-90`（提交 `4ef1fd2`）。
5. **启动磁盘水合、原子 `tmp + rename` 落盘与崩溃降级回退**：`app.ts:42`、`hanaSnapshotService.ts:430-474, 639-662`。
6. **前端隐藏页签 `KeepAlivePane` 渲染隔离**：`bi-web/src/BiApp.tsx:135-140`（提交 `33a8ac4`）。

### 3.2 Section B — 实测发现的底层机制与容量红线

1. **驱动流式 API 纠偏**：`@sap/hana-client`（Node.js v2.24）无 JDBC `fetchSize` 参数；流式大结果集必须使用 `conn.prepare(sql)` → `stmt.execQuery(params)` → `ResultSet`（配合 `resultSetRowSetLimit: 2000~5000` 及 `finally` 中显式 `rs.close()` + `stmt.drop()`）或 `@sap/hana-client/extension/Stream`（`createObjectStream`/`createArrayStream`），并启用 `compress: true`、`statementCacheSize: 64`。
2. **连接池 `poolCapacity: 0` 反转**：`hanaPool.ts:155,170` 应修正为显式配置（或快照采用一次性直连用完即关闭），避免误导维护者。
3. **V8 512 MiB 单字符串崩溃天花板**：`SalesLineRecord` 含 67 个字段（~1,559 B/行），20 万行完整 JSON 约 297 MB；一旦行数突破 ~34.5 万行，`hanaSnapshotService.ts:650`、`lazySliceService.ts:93`、`routes/slices.ts:35-42` 的整数组 `JSON.stringify` 将直接抛 `RangeError: Invalid string length` 崩溃。
4. **前端零防抖**：尽管 `4ef1fd2` 提交说明提及防抖，但 `SalesAnalysisView.tsx:318-374`、`SalesSubViews.tsx:111-294`、`MyReportsView.tsx:175-210` 仅有 `AbortController`，无任何 `setTimeout` 防抖。

### 3.3 Section C — 现存瓶颈分级清单（7 P0 + 7 P1 + 3 P2）

#### P0 级：稳定性、数据丢失、OOM 与 HANA 过载风险

| 编号 | 瓶颈与精确位置 | 根因与量化影响 | 优化与代码/SQL 改造方案 |
| :---: | :--- | :--- | :--- |
| **P0-1** | **必错 SQL `[260]` 毒化全局熔断器**<br>`etlWatcher.ts:40-44`<br>`queryBuilder.ts:40,42,45`<br>`routes/masterData.ts:78,116,148`<br>`hanaPool.ts:455-461,568-580` | `etlWatcher` 查不存在列 `LOG_ID/EXEC_END_TIME/STATUS`（实表为 `AUDIT_ID/BATCH_TIME`）；`queryBuilder` 查不存在列 `PRODUCT_SUB_TYPE/COLLECTION_NAME/COVER_SUB_TYPE`；`masterData` 写不存在列；`hanaPool.recordFailure()` 将所有 SQL 报错一视同仁计入 `consecutiveFailures`，3 次即触发全局熔断 `OPEN` 60 秒，且 `etlWatcher` 永远无法感知真实 ETL 完成（另 `lastKnownLogId` 初始 `null` L10，修复后首次轮询会误触发全刷）。 | ① `etlWatcher.ts` 改查 `SELECT TOP 1 "AUDIT_ID", "BATCH_TIME" FROM "DW"."ETL_AUDIT_LOG" WHERE "STEP_NAME" = 'SP_RUN_DAILY_ETL_DONE' ORDER BY "AUDIT_ID" DESC`，并在 `snapshot-meta.json` 持久化 `lastAuditId`（若磁盘快照晚于 `BATCH_TIME` 则仅种下水位线不重刷）；<br>② `hanaPool.ts` 按错误码分级：仅网络/超时/断连/OOM/池耗尽（码 `<0` 或 `>=80000`）计入熔断，SQL 语义/语法/约束错误（如 `257–399`）绝不触发全局熔断；<br>③ 同步对齐 `queryBuilder`、`ADS` 视图与 `masterData`。 |
| **P0-2** | **查询超时僵尸化 + 共享信号量 + 无界排队 + 缺 `HALF_OPEN` 闸门**<br>`hanaPool.ts:101-106, 261-266, 407-422, 434-490, 495-556` | ① `effectiveTimeoutMs` 到期（L519-523）仅调 `conn.disconnect()` **从未调 `conn.abort()`**，SQL 在 HANA 服务端继续跑至 `communicationTimeout`，但 `releaseSlot()`（L582）立刻放行新查询，突破 `HANA_MAX_CONCURRENT_QUERIES` 上限堆积僵尸查询；<br>② `querySnapshot()`（L418）与 `readPool`/`writePool` 共用全局 `activeQueries`（上限 2）和熔断器，180s 快照拉取直接抢占 50% 在线槽位；<br>③ `waitQueue`（L103, 440-446）无长度上限也无排队超时，且计时器在排队之后才启动，客户端断开仍死等；<br>④ 熔断器冷却后无 `HALF_OPEN` 单探针限流，并发流量瞬间击穿恢复中的 HANA。 | ① 按通道彻底拆分信号量与熔断器：`interactiveRead`（并发 2、队列上限 16、排队超时 3000ms）、`snapshot`（并发 1、独立熔断器）、`write`（并发 1）；<br>② 透传 `AbortSignal`（绑定 Fastify `request.raw` `close`）：排队中被取消立刻移出队列；执行中超时/断连先调 `conn.abort()` 再销毁连接，且槽位须待 `abort`/回调收敛（附短兜底上限）再释放；<br>③ 实现严格 `CLOSED → OPEN → HALF_OPEN`（仅放行 1 个探针）状态机。 |
| **P0-3** | **20 万行截断 + V8 512 MiB 崩溃上限 + 1.5–2.2 GB 峰值 RSS + 同步压缩卡顿**<br>`env.ts:56`<br>`hanaSnapshotService.ts:447-454, 498, 513-599, 643-662`<br>`hanaPool.ts:545` | ① `salesSqlByYear`/`headersSqlByYear` 无 `ORDER BY` 共享 20 万行 `LIMIT`，将 2025 年拦腰截断 73,480 行（`$43.58M` 丢失）；<br>② `conn.exec()` 一次性物化 14 万行 JS 对象，叠加旧快照 + 映射数组 + `JSON.stringify`（~297 MB）+ `Buffer`（~297 MB）+ `gzipSync`（~35 MB），峰值 RSS 飙至 **1.5–2.2 GB**，超 ~34.5 万行直接 V8 崩溃；<br>③ `gzipSync`/`gunzipSync` 与超大 JSON 解析同步阻塞事件循环 **3–8 秒**。 | ① `hanaPool.ts` 新增 `queryStream()`：采用 `conn.prepare` → `stmt.execQuery` → `ResultSet`（`resultSetRowSetLimit: 2000–5000`，`finally` 关闭 `rs`/`stmt`）或 `createArrayStream`；<br>② 废弃整数组 JSON 落盘：改按自然年拆片写出流式异步 `zlib.createGzip()` 的 NDJSON 或列式字典文件（`sales_2026.ndjson.gz`），彻底消除 512 MiB 上限，峰值 RSS 降 **60%–70%**，主线程阻塞归零；<br>③ 严禁跨年截断：仅装载完整自然年，或将 Mode A 主切片升级为轻量预聚合立方（1.5–4 万行，gzip `<1.5 MB`）+ 明细按需下钻。 |
| **P0-4** | **220–300 MB 裸传 JSON + 每请求双次 `JSON.stringify` 重写磁盘 + 失效 `X-Accel`**<br>`app.ts:18-40`<br>`package.json:14-26`<br>`routes/slices.ts:15-43`<br>`lazySliceService.ts:27-115`<br>`nginx/bi-dashboard.conf:37-44` | ① 未装未注册 `@fastify/compress`，每次登录/切角色传输 ~220–300 MB 原始 JSON；<br>② `lazySliceService.ts:86` 在 `compileLocks` **外**调用 `getUserSliceDataset()` 且**从不检查磁盘缓存是否存在**，每请求都同步 `JSON.stringify`（1.5–4s 冻结）重写 300 MB 磁盘，Fastify 再 `JSON.stringify` 第二遍下发；<br>③ 未校验 `If-None-Match`（无 304）；<br>④ `GET /slices/manifest`（L48-61）为拿 `rows.length` 竟全量构造 3 份 20 万行切片数组；<br>⑤ `lazySliceService.ts:31,93` 写 `.json` 而 L112 却返 `/internal-parquet/*.parquet`（Nginx 404），`package.json:25` `@duckdb/node-api` 为死依赖；<br>⑥ 旧 `SLICE_DIR/user/<batchId>` 永不清理导致磁盘泄漏。 | ① 安装并注册 `@fastify/compress`（Brotli/Gzip）；<br>② 将 `getUserSliceDataset` 移入 `compileLocks` 内；先 `fs.stat` 命中磁盘预压缩 `.json.gz`（进阶列式字典 `.col.json.gz`）则直接 `fs.createReadStream` + `Content-Encoding: gzip` 零序列化透传；<br>③ `routes/slices.ts` 支持 `If-None-Match` → `304 Not Modified`（`<5ms`）；<br>④ `/slices/manifest` 改为 `O(1)` 缓存计数；快照切换时异步清理 2 批次前旧目录；<br>⑤ 统一 Nginx `internal` 路径与实际产出格式，并清理无用 `@duckdb/node-api` 依赖。 |
| **P0-5** | **HANA 分区裁剪失效 + 隐式类型转换**<br>`hanaSnapshotService.ts:530`<br>`queryBuilder.ts:28,32,34,157-179`<br>`02_DW:39,50,52,235-247,310-322` | 事实表按 `RANGE(INVOICE_YEAR)` 分区，但代码过滤关联维表的 `CALENDAR_YEAR`，HANA 无法跨表裁剪导致每次扫 2008–2018 `PAGE LOADABLE` 冷分区；且 `INVOICE_YEAR/CALENDAR_YEAR/FISCAL_YEAR/FISCAL_PERIOD` 整型列被绑定字符串参数；筛选 `fiscalYear` 时零分区裁剪谓词。 | ① `year` 改映射 `V."INVOICE_YEAR"`，所有整型列参数强制 `Number()` 绑定；<br>② 筛选 `fiscalYear` 且未显式选 `year` 时，从缓存的 `DIM_CALENDAR` 财年范围表（兜底 `[fy, fy+1]`）自动追加 `AND V."INVOICE_YEAR" IN (?, ?)`。 |
| **P0-6** | **`V_FR_INVOICE_SEARCH` 全表 `DETAIL_AGG` + 分页总数失效 + 5 列 `UPPER LIKE`**<br>`04_ADS:289-356`<br>`routes/invoices.ts:64-97,146,241-262`<br>`InvoiceSearchView.tsx:79,106,143` | ① 视图 CTE `DETAIL_AGG` 对整张 `DW.FACT_INVOICE_DETAIL` 无 `WHERE` 全表 `GROUP BY`，默认不选年份查单时迫使 HANA 汇总百万行再 `LIMIT 20`；<br>② `invoices.ts:146` 返回 `total: safeRows.length`（恒 `<=20`），前端永远 1 页无法翻页；<br>③ 5 列 `UPPER(...) LIKE '%...%'` 即使精确输单号也走全扫；<br>④ 查单后自动选中第 0 行立即发第二条 10 表+5-Way 权限视图 SQL。 | ① 改为**两步下推**：Step 1 仅查 `DW.FACT_INVOICE_HEADER` + 必要维表，用 `COUNT(*) OVER() AS TOTAL_CNT` + `LIMIT ? OFFSET ?` 拿到当页 20 张目标单号与准确总数；Step 2 仅按这 20 组 `(COMPANY_CODE, INVOICE_YEAR, INVOICE_NO, ORDER_NO)` 精确聚合 `DW.FACT_INVOICE_DETAIL`（百万行下 `<20ms`）；<br>② 纯字母数字检索词优先走 `INVOICE_NO = ? OR ORDER_NO = ? OR CUSTOMER_PO LIKE '?%'`；<br>③ `/lines` 仅查 `FACT_INVOICE_DETAIL` + 轻量维表并加短 TTL LRU 缓存。 |
| **P0-7** | **无条件 5-Way `UNION DISTINCT` 权限 JOIN + 演示账号失配**<br>`04_ADS:361-386`<br>`queryBuilder.ts:234-235,245-246,307-308`<br>`invoices.ts:86-87,252-253`<br>`authGuard.ts:37-102`<br>`05_Run:22-23` | 每次 Mode B（`shipAndOpen` 更是 **2 次**）强制 `INNER JOIN ADS.V_FR_AUTH_USER_SCOPE`（5 段 `UNION DISTINCT`），增加 **25%–40%** SQL 延迟；且 `authGuard` 预览账号 `exec.finance/mgr.al/rep.baker` 在 `05_Run` 仅种子化了 `admin`，直连 HANA 查出 0 行。 | 当 `user.scopeType === 'ALL'` 时**完全省略** `V_FR_AUTH_USER_SCOPE` JOIN；`scopeType === 'COMPANY'` 直接下推 `COMPANY_CODE IN (?)`；仅 `MANAGER/REP/CUSTOMER` 角色关联权限视图或直接下推键集；同步在 `SEC.*` 补齐真实 SSO/测试账号授权。 |

#### P1 级：高收益性能、内存与缓存一致性优化

- **`[P1-1]` `@sap/hana-client` 驱动参数调优（`hanaPool.ts:130-190`）**：`readPool`/`writePool` 开启 `compress: true`、`statementCacheSize: 64`、`pingCheck: false`（配合断连码 `-10709`/`89006` 自动单次重试），消除每次 checkout 额外 1 次网络 RTT 并压缩 4x–8x 跨机房带宽；`snapshotPool` 改用 `resultSetRowSetLimit: 2000` 与 `poolCapacity: 1`（或一次性连接用完关闭）。
- **`[P1-2]` 降级结果污染 30 分钟 LRU 缓存 + 键未归一化 + 切批不清理（`routes/query.ts:29-90`、`hanaSnapshotService.ts:715,736`）**：`query.ts:80` 将 `degraded: true`（截断的 3 年兜底数）也缓存 30 分钟；`L51-61` 未对数组排序导致命中率低；单例 `L736` 未注册 `onSnapshotSwapped` 导致凌晨刷新后旧缓存滞留。修复：禁止缓存 `degraded: true`（或 TTL<=15s）、规范化排序 `dimensions`/`metrics`/`include`/`exclude` 再哈希、注册 `onSnapshotSwapped` 清空 `queryLruCache` 与字典缓存。
- **`[P1-3]` 前端 Mode B 并发放大 + 漏下推 `searchText` + `queryBuilder` 边界 Bug（`SalesAnalysisView.tsx:318-374`、`SalesSubViews.tsx:111-294`、`MyReportsView.tsx:175-210`、`queryBuilder.ts:144-182,217-219,298-312`）**：单次历史筛选无防抖并发发 2 条 SQL 瞬间打满并发上限 2；`queryBuilder.ts:144-182` 完全忽略 `filters.searchText`；`shipAndOpen=false` 时若 `allowedMetrics[0]` 为在手指标会导致 `ORDER BY` 报错；`FULL OUTER JOIN` 遇 NULL 分裂。修复：前端加 200–250ms debounce、透传 `AbortSignal`、补齐 `searchText` 谓词、`ORDER BY` 守卫与 NULL 安全 Join。
- **`[P1-4]` `bootstrap.ts` 每请求 3 次拷贝 + 9 遍全扫（`routes/bootstrap.ts:13-54`、`biDataEngine.ts:439-467,853-875`）**：每次请求分配 17 个 20 万行临时数组（150–400ms CPU）。修复：`user.scopeType === 'ALL'` 直接返回底层数组引用免拷贝；按 `(batchId, scopeHash)` 单趟 `O(N)` 扫描建完并缓存字典，耗时降至 **`<2ms`**。
- **`[P1-5]` 未鉴权 `/health/ping` 绕过熔断器 DoS 风险（`routes/internal.ts:11-52`、`hanaPool.ts:342-362`）**：`GET /health?ping=1` 与 `POST /health/ping` 无鉴权无限流无并发合并却传 `bypassCircuitBreaker: true`。修复：Single-Flight 合并探测、加 5–10 秒冷却间隔、`POST /health/ping` 强制管理员鉴权。
- **`[P1-6]` `workspace.ts` / `masterData.ts` 只写不读持久化分裂（`routes/workspace.ts:28-232`、`routes/masterData.ts:32-182`、`biDataEngine.ts:765-850`）**：`GET` 永远读写死的内存假数组，重启丢数据；`PUT /master-data/*` 在 15s 写池请求内同步跑存储过程且不刷内存快照。修复：启动时从 HANA `WEB_BI.*` / `ODS.V_MERGED_*` 水合，主数据写回后异步触发增量刷新。
- **`[P1-7]` SAP HANA 物理预聚合表 `ADS.AGG_SALES_MONTHLY_CUBE` + 定向倒排索引（`02_DW`、`03_DW`、`queryBuilder.ts`、`hanaSnapshotService.ts:350-372`）**：
  - 当前 `02_DW` 零二级索引，且 Mode B 与历史立方每次扫 10 表 JOIN 视图（同时缺 `LINE_COUNT`、`MIN_LINE_AMT`、`MAX_LINE_AMT`）。
  - **新增物理列存表 `ADS.AGG_SALES_MONTHLY_CUBE`**（在 `SP_RUN_DAILY_ETL` 末尾刷写，约 5–15 万行，内存 `<20 MB`）：维度含 `COMPANY_CODE, INVOICE_YEAR, YEAR_MONTH, CALENDAR_QUARTER, MONTH_SHORT_NAME, FISCAL_YEAR, FISCAL_QUARTER, FISCAL_PERIOD, SALES_MANAGER_NAME, SALES_REP_NAME, CUSTOMER_KEY, PRODUCT_TYPE_ID, PRODUCT_TYPE_NAME, STYLE_GROUP, COVER_TYPE_ID, COVER_TYPE_NAME`；指标含 `LINE_COUNT, MIN_LINE_AMT, MAX_LINE_AMT, QTY_SHIPPED, GROSS_SALES, CUST_DISCOUNT_AMT, ORDER_DISCOUNT_AMT, NET_SALE_AMT, MFG_COST, TOTAL_COST, GROSS_MARGIN_AMT, SHIPPED_ITEM_VOLUME`。`queryBuilder` 命中上述维度时自动路由至物理立方，10 年聚合从 **3–12s → 20–100ms（提速 30–100x）**。
  - **5 个定向倒排索引**：`FACT_INVOICE_HEADER(ORDER_NO)`、`FACT_INVOICE_HEADER(CUSTOMER_PO)`、`FACT_INVOICE_HEADER(INVOICE_DATE, INVOICE_NO)`、`DIM_CUSTOMER(SALES_REP_KEY)`、`SEC.USER_CUSTOMER_AUTH(FINE_USERNAME, IS_ACTIVE)`。

#### P2 级：中优先级内存、CPU 与流式导出优化

- **`[P2-1]` 凌晨按年分片增量快照（`hanaSnapshotService.ts:495-575`）**：按自然年存独立分片文件，03:00 仅重拉当年（1 月顺带上年），已关账历史年复用磁盘分片（减少 **66%+** 凌晨 HANA I/O）。
- **`[P2-2]` `streamExportService.ts` 背压、10 MB `bodyLimit` 与未捕异常（`app.ts:21`、`routes/export.ts:19,37-49`、`streamExportService.ts:14-54`）**：接口允许传 20 万行但 `bodyLimit` 仅 10 MB（超 ~1 万行直接 413）；导出前整数组拷贝脱敏、同步塞满流再返回且忽略 `void workbook.commit()` 拒绝。修复：先返回/管道连接 `PassThrough` 再异步分块流式脱敏写入、异常转发 `stream.destroy(err)`，并支持按筛选条件服务端直连 `ResultSet → WorkbookWriter` 流式导出。
- **`[P2-3]` 内存引擎微分配与 `/query/associative` 无缓存（`biDataEngine.ts:1226-1233,1282-1342,1390-1494`、`routes/query.ts:107-130`）**：`colToCamel` 提升为模块常量；聚合先算桶 Key 仅在新建桶时分配 `dimObj`；`/query/associative` 增加按 `(batchId, scopeHash, canonical filters+dims)` 的 LRU 缓存。

### 3.4 Section D — 6 项量化压测与验收门禁（Verification Benchmarks）

1. **熔断器韧性测试**：连续执行 10 次 `etlWatcher` 轮询 + Mode B `Placements` + 故意注入 SQL `[260]` → `circuitState` 必须保持 `CLOSED` 且 `consecutiveFailures === 0`；模拟 3 次 Socket 断连 → `OPEN` → 冷却后 `HALF_OPEN` 严格仅放行 1 个探针。
2. **超时 `abort` 与信号量隔离压测**：后台跑 180s 模拟快照同步的同时并发压测 10 路交互 Mode B 查询 → 交互 p95 不受快照影响；超时查询确认触发 `conn.abort()` 且服务端并发绝不超 `HANA_MAX_CONCURRENT_QUERIES`。
3. **50 万行快照规模与内存基准**：流式 `ResultSet` + 异步按年 NDJSON/列式 gzip 拉取 500,000 行 → 零 `RangeError`、Node 峰值 RSS **`< 650 MB`**（现为 `>2 GB` 或崩溃）、事件循环最大延迟 **`< 50ms`**（`perf_hooks.monitorEventLoopDelay`）。
4. **切片 HTTP 传输基准**：`GET /api/v1/bi/slices/sales_line_3y.json`（20 万行）→ 冷命中压缩体积 **`< 15 MB`**（列式 `< 5 MB`，现为 ~297 MB）、同批次同权限仅写盘 1 次、热命中流式返回 **`< 50ms`**、`If-None-Match` 304 **`< 5ms`**。
5. **`/bootstrap` 并发延迟基准**：20 万行下 100 并发 `GET /api/v1/bi/bootstrap` → p95 **`< 5ms`**（现为 150–400ms）、堆增长趋近于 0。
6. **HANA `EXPLAIN PLAN` 与查单验证**：`year`/`fiscalYear` 查询计划确认启用 `PARTITION PRUNING` 跳过 `2008–2018 PAGE LOADABLE` 冷分区；`Invoice Search` 两步下推在明细表仅触达 20 个单号键（p95 `< 80ms`，`total` 精确）；10 年 Mode B 聚合命中 `ADS.AGG_SALES_MONTHLY_CUBE` p95 **`< 100ms`** 且 `scopeType === 'ALL'` 零权限表 JOIN。

---

## 四、第三章（任务二）：全链路 SQL 口径与业务数据对齐审计及升级设计方案

### 4.1 权威财年日历真值基线（`FiscalCalendar.xls` `Sheet1`）

经逐行验证 `0831.../md/FiscalCalendar.md`（7,030 行：`2008-01-01 ~ 2027-03-31`）与 `设计师/Invoice Search.png`：
- **核心命名规则**：每个财年 `FY(Y)` 均以**起始自然年 `Y`** 命名，跨自然年 `Y` 与 `Y+1`。
- **历史 52/53 周财年（`FY2007 ~ FY2024`）**：`FY2007` 结束于 `2008-06-28`；`FY2008 ~ FY2023` 起于每年 6 月末/7 月初、止于次年 6 月末；`FY2024` 为 `2024-06-30 ~ 2025-06-28`（12 期 `P1..P12`，`Q1..Q4`）。
- **过渡短财年（`FY2025`）**：**`2025-06-29 ~ 2026-03-31`**（仅 9 期 `P1..P9`，`Q1..Q3`）。
- **敏华控股 4–3 月新财年（`FY2026+`）**：**`2026-04-01 ~ 2027-03-31`**（12 期 `P1..P12`，`Q1..Q4`，4-4-5 边界如 `2026-08-31` 落入 `P6 Q2`）。

### 4.2 P0 级口径、数据损毁与 SQL 报错缺陷（14 项）

| 编号 | 缺陷主题与精确位置 | QlikView 权威真值 vs 现行实现偏差 | 精准修正设计 |
| :-: | :--- | :--- | :--- |
| **P0-1** | **`CustomerGroupSFI` 语义严重偏离**<br>`dimCustomer/LoadScript.txt:18-68`<br>`01_ODS:81`、`03_DW:265-338` | QlikView 用 SMI `SACustomerCode` 建 `Map_SACustomer`（客户→总部码）与 `Map_CustomerGroup`（`SACustomerCode=CustomerCode`→`CustomerNameNumber`），FFI 2 跳 `SOMOCustomerCode → Map_SACustomer → Map_CustomerGroup`，双方 `CustomerGroupSFI = ApplyMap('Map_CustomerGroup', SACustomerCode, CustomerName)`，**从未用 `SM` 列**。现行 `01_ODS:81` 把 `CUSTOMERS."SM"` 映射为 `CUSTOMER_GROUP`，`03_DW:265-286` 完全丢弃了 SMI `SA_CUSTOMER_CODE`，导致双公司大客户组全错。 | `SMI_BASE` 选出 `SA_CUSTOMER_CODE`；构建 `HQ_MAP`（`SA_CUSTOMER_CODE = CUSTOMER_CODE` 映射 `CUSTOMER_NAME \|\| ' (' \|\| CUSTOMER_CODE \|\| ')'`）；FFI 通过 `F.SA_CUSTOMER_CODE → S.CUSTOMER_CODE → S.SA_CUSTOMER_CODE → HQ_MAP` 还原 2 跳映射，兜底 `COALESCE(HQ.CUSTOMER_NAME_NUMBER, F.CUSTOMER_GROUP, F.CUSTOMER_NAME)`；`SM` 如需保留则单列存放。 |
| **P0-2** | **SMI 业务员前导零关联全败 + `.0` 尾缀 + `LEFT JOIN` 丢行**<br>`dimSalesReps/LoadScript.txt:36-68`<br>`01_ODS:417-425`、`03_DW:240-243` | SMI ERP（如 `OpenOrders.csv`）业务员码为 3 位补零（`'001'`, `'003'`, `'004'`, `'008'`, `'009'`, `'035'`, `'046'`, `'069'`, `'091'`, `'094'`），而 `SalesManagers_SalesReps.xls` 存无前导零数字（`'1'`..`'94'`，且 Excel 导入可能带 `.0`）。`03_DW:241-243` 做精确字符串 `LEFT OUTER JOIN`，导致**所有 `<100` 的 SMI 业务员（含 `001 House`）全落入 `Unassigned Manager`**，且丢失仅存在于 Excel 的业务员（原 QlikView 为 `Outer Join`）。 | 新增标量函数 `DW.FN_NORM_CODE(str)`（`TRIM` + 去除纯数字尾缀 `.0`），关联时比对 `COALESCE(NULLIF(LTRIM(FN_NORM_CODE(code), '0'), ''), '0')`（显示列保留 ERP 原始补零码）；对 `SALES_MANAGER_ID` 同步规范化；`03_DW:240-243` 改为 `FULL OUTER JOIN`（或补 `UNION` 映射表独有行）。 |
| **P0-3** | **发票抬头/明细关联丢行、跨年扇出与归档主键冲突**<br>`03_DW:548-1044`<br>`sqldebug.md:154-161` | 除 `sqldebug.md` FFI 2014–2025 明细丢行隐患外，现行 `03_DW` 存在 4 处缺陷：① `DTL_DEDUP`（L706,948）无 `SRC_YEAR` 过滤/分区，且 `INNER JOIN FACT_INVOICE_HEADER`（L764-767,1014-1017）未带 `INVOICE_YEAR`（跨年同号将扇出或主键冲突）；② `INNER JOIN` 丢行零审计；③ `DELETE` 保护 `IS_HISTORICAL_ARCHIVE = 0`（L551-559,802-810），但 `INSERT` 未排除已归档键，全量重跑遇归档年必报主键冲突；④ 增量按 `YEAR(INVOICE_DATE) = :IV_RELOAD_YEAR` 过滤，遗漏跨年写入次年 CSV 的 12 月末单据。 | 用 `DW.FN_NORM_CODE` 统一清洗抬头与明细的 `INVOICE_NO`/`ORDER_NO`（一致处理 `''`/`'0'`）；`DTL_DEDUP` 与 `JOIN` 均纳入 `INVOICE_YEAR`；向 `ETL_AUDIT_LOG` 增加 `LEFT ANTI JOIN` 未匹配明细行数与金额审计；`INSERT` 前加 `NOT EXISTS` 跳过 `IS_HISTORICAL_ARCHIVE = 1`；增量重跑同时覆盖 `SRC_YEAR = :IV_RELOAD_YEAR` 涉及的全部年份分区或 `LOAD_TIME` 水位线变动年份。 |
| **P0-4** | **`DIM_CALENDAR` 始于 2007 + `INNER JOIN` 静默丢弃 2005–2006 SMI 发票**<br>`03_DW:135-148`<br>`04_ADS:101,164,350` | `sqldebug.md:100` 证实 SMI 贴源含 `2005/2006/2007` 年记录；`03_DW:148` 仅从 `2007-01-01` 生成日历，且 3 张 `ADS` 发票视图均为 `INNER JOIN DW.DIM_CALENDAR`，导致 2005–2006 及异常日期发票被 100% 静默丢弃；另 `2027-04-01` 之后第三级兜底退回自然年，偏离敏华 4–3 月财年。 | `SERIES_GENERATE_DATE` 扩至 `'2000-01-01' ~ '2036-01-01'`；3 张 `ADS` 视图改 `LEFT OUTER MANY TO ONE JOIN DW.DIM_CALENDAR` 并用 `INVOICE_DATE` 兜底；`>= 2027-04-01` 兜底改为 4–3 月财年（`MONTH >= 4 ? YEAR : YEAR - 1`，`P01=Apr..P12=Mar`）。 |
| **P0-5** | **`06_WebBI_Delta_Patch.sql` 与 `routes/masterData.ts` 全面损坏且未接入 ETL**<br>`06_WebBI_Delta_Patch.sql:31-176`<br>`routes/masterData.ts:42-155`<br>`03_DW:90,191,241` | 6 处叠加故障：① `06` 脚本 `L31,36-38,66,68-69,98,101-102` 及 `masterData.ts:78,116,148` 引用 `ODS.EXCEL_*` 不存在列（`"DATE"`, `IS_ACTIVE`, `SALES_REP_NAME`, `UPDATED_BY`, `UPDATED_AT`）；② `L42` `S."DATE"` 应为 `CALENDAR_DATE`，`L109` `S.SALES_REP_NAME` 应为 `REP_NAME`；③ `L49,52` 给同步流赋 `10 AS RN` 再滤 `WHERE RN = 1` 丢弃全部同步行；④ `L83,117` 使用 HANA 不支持的 `QUALIFY`；⑤ `L127-176` 建表非幂等；⑥ `03_DW` 只读 `V_SRC_*` 未读 `V_MERGED_*`，且 `masterData.ts` `GET` 只返写死内存数组（`biDataEngine.ts:829-834` 日期还错）。 | 在 `06` 补丁中幂等 `ALTER TABLE ODS.EXCEL_*` 补齐 `COMPANY_CODE/IS_ACTIVE/UPDATED_BY/UPDATED_AT/REP_NAME`（保留 `CALENDAR_DATE` 主键）；用标准子查询 `ROW_NUMBER() OVER (PARTITION BY ... ORDER BY SOURCE_PRIORITY ASC, UPDATED_AT DESC)` 重写 3 张 `ODS.V_MERGED_*`；`03_DW` `SP_BUILD_DIM_CALENDAR` 与 `SP_LOAD_DIM_SALES_REP` 切读 `V_MERGED_*`；`masterData.ts` `GET` 改查 HANA `V_MERGED_*`、`PUT` 对齐真实物理列名。 |
| **P0-6** | **`LOAD_TIME = MAX(LOAD_TIME)` 批次截断地雷**<br>`01_ODS:392,402,428`<br>`03_DW:1055-1056,1110,1196` | `MANWAHCRM` 表默认 `LOAD_TIME = CURRENT_TIMESTAMP`，若 Java 分批写入耗时数秒导致各批毫秒戳不同，精确等于 `MAX(LOAD_TIME)` 会静默丢弃高达 90%+ 的在手订单或财年日历行。 | 改为时间窗口 `LOAD_TIME >= ADD_SECONDS(:LV_MAX_TS, -600)`（或要求 Java 单次同步绑定统一批次戳）+ 按业务键 `ROW_NUMBER() ORDER BY LOAD_TIME DESC` 去重。 |
| **P0-7** | **Mode B 不存在列报错 `[260]` + 未建档客户被管理员权限视图误杀 + 账号失配**<br>`queryBuilder.ts:40,42,45,234-246,307-308`<br>`invoices.ts:86-87,252-253`、`authGuard.ts:38-83` | `PRODUCT_SUB_TYPE/COLLECTION_NAME/COVER_SUB_TYPE` 在 `04_ADS` 中不存在导致 `[260]`；`V_FR_AUTH_USER_SCOPE` 仅展开 `DIM_CUSTOMER`，导致 `ALL` 管理员连未建档孤儿客户发票也被 `INNER JOIN` 滤掉；演示用户名与 `05_Run` `admin` 不一致导致查 0 行。 | 两张 `ADS` 宽表补齐这 3 列；`user.scopeType === 'ALL'` 跳过 `V_FR_AUTH_USER_SCOPE` JOIN；`COMPANY` 直接下推 `COMPANY_CODE`；同步在 `SEC.*` 配置真实登录账号。 |
| **P0-8** | **20 万行硬截断引发同屏 `$43.58M` 金额分裂**<br>`env.ts:56`、`hanaSnapshotService.ts:498,530-541`<br>`SalesAnalysisView.tsx:383-402` | 默认截断丢弃 2025 年 73,480 行（`$43.58M`）；无筛选时 `Sales` KPI 读截断的 `salesSummary`（`$204.75M`），而 `Sales by Year` 读未截断的 `cubeSummary`（`$248.33M`），同屏严重自相矛盾。 | 禁止年中截断（仅装载完整自然年或改由服务端预聚合立方直出）；保证同屏 KPI、饼图、年度汇总始终同源一致。 |
| **P0-9** | **`computeFiscalFromDate` 整体错位 1 年 + 覆盖 HANA 真实财年字段**<br>`biDataEngine.ts:312-340`<br>`invoices.ts:102,114-115`<br>`hanaSnapshotService.ts:172,185-186` | `computeFiscalFromDate` 将 `2024-07..2025-03` 误算为 `FY2025`、`2026-04..2026-12` 误算为 `FY2027`（全线提前 1 年）；且查单与抬头快照保留 HANA `FISCAL_YEAR` 却用错误函数覆盖 `fiscalQuarter/fiscalPeriod`，产生 `2026年2月 = FY2025 Q4 P11` 等荒谬组合。 | `04_ADS:315` `V_FR_INVOICE_SEARCH` 暴露 `CAL.FISCAL_QUARTER, CAL.FISCAL_PERIOD`；`invoices.ts` 与 `hanaSnapshotService.ts` 直接 `SELECT` HANA 字段不再前端推算；修正 `computeFiscalFromDate` 兜底严格对齐 `FiscalCalendar.xls`。 |
| **P0-10** | **Web 前端财年↔自然年联动方向完全反转 + Mode A/B 错路由**<br>`associativeEngine.ts:42-45,419-424,653-656,678-698` | 前端把自然年 `y` 映射到 `{y, y+1}`、把 `fy` 映射到 `{fy, fy-1}`，并把切片财年窗口拼成 `lastYear + 1`——与真实 `FiscalCalendar.xls`（自然年 `y` 跨 `FY(y-1)/FY(y)`，`FY(fy)` 跨自然年 `fy/fy+1`）**正好相反**！导致选 `FY2027` 错走 Mode A 出 0 行、选 `FY2025 + 2026` 被误清除。 | 反转映射方向：自然年 `y → {y-1, y}`，财年 `fy → {fy, fy+1}`；`queryBuilder` 分区下推同步用 `INVOICE_YEAR IN (fy, fy+1)`。 |
| **P0-11** | **Invoice Search 按客户筛选 HANA 必出 0 行 + 3 明细列空白 + 分页失效**<br>`InvoiceSearchView.tsx:73,86,412-415,490`<br>`routes/invoices.ts:60-68,146,242-288` | 前端发 `CUSTOMER_NAME_NUMBER`（如 `"Rooms To Go (2275)"`），后端拿它大小写敏感 `LIKE` 不含 `(code)` 的 `H.CUSTOMER_NAME` → **恒返 0 行**；`/lines` 漏查 `PRODUCT_TYPE_NAME/STYLE_GROUP/COVER_TYPE_NAME`（3 列全空）且漏 `ORDER_NO` 条件与 `LOAD_NO` 检索；`total: safeRows.length` 导致翻页失效。 | 客户筛选改按 `UPPER(CUSTOMER_NAME \|\| ' (' \|\| CUSTOMER_CODE \|\| ')')` 或 `CUSTOMER_NAME_NUMBER`；两步查单加 `COUNT(*) OVER()`；`/lines` 补齐产品/系列/面料/订单行/Tag 字段；支持多选筛选。 |
| **P0-12** | **`Period Comparison` 硬编码 7 月、Mode A 忽略全部筛选器、忽略财年模式**<br>`SalesSubViews.tsx:253,967-1083` | `L971,1006,1041,1048` 写死 `focusMonth = 'Jul'` 与 `monthNum <= 7`；Mode A（L1032）直接遍历未筛选的 `allScopedSales` 无视公司/客户/业务员/产品筛选；完全不响应 `calendarMode === 'fiscal'`。 | 透传 `calendarMode`；动态取已选月份/财期（或当年最大已出货月/期）作 `focusMonth/focusPeriod`；Mode A 改用剔除年月季后的全局筛选集过滤；支持财年 YoY。 |
| **P0-13** | **`Placements` Mode B 必崩且客户数恒为 0**<br>`SalesSubViews.tsx:236-243,908-923,956` | 查询不存在列 `collection` 必崩；仅请求 `shipQty` 未求客户去重数导致 L908-923 `customers` 恒为 `0`；L956 写死按字母截断前 6 个 Group。 | `queryBuilder` `METRIC_ALLOWLIST` 增加 `distinctCustomers`（`COUNT(DISTINCT V.CUSTOMER_KEY)`）；补齐 `Group` 与 `Collection` 列；取消 6 列硬截断改为横向滚动。 |
| **P0-14** | **`etlWatcher.ts` 查错审计表列名触发熔断**<br>`etlWatcher.ts:40-44` vs `02_DW:421-431` | 查 `LOG_ID`/`EXEC_END_TIME`/`STATUS='SUCCESS'` 必报 SQL `[260]`，反复打爆熔断器。 | 改为查 `"AUDIT_ID", "BATCH_TIME"` 且条件为 `"STEP_NAME" = 'SP_RUN_DAILY_ETL_DONE' ORDER BY "AUDIT_ID" DESC`。 |

### 4.3 P1 级严重语义与一致性偏差（13 项）

- **`[P1-1]` Open Orders 缺 8 项电动功能开关、`OrderLineTag1/2` 错映射、缺 `Seats` 列与 KPI 项（`04_ADS:217-276`、`hanaSnapshotService.ts:265-266,585`、`associativeEngine.ts:157-179`、`openOrdersEngine.ts:237-406`、`OpenOrdersView.tsx:464-488,656-894`）**：`V_FR_OPEN_ORDERS_DETAIL` 漏暴露物理表已有的 8 个功能开关（含 `POWER_HEADREST`）、`ORDER_LINE_TAG1/2` 与日历季/月/财期；`hanaSnapshotService` 将 Tag1/2 错映射为 `SOLD_ORDER`/`ORDER_CODE`；`OPEN_FILTERABLE_DIMS` 缺 8 开关及时间维（与 QlikView `LinkTable` 及 Mode B `queryBuilder` 矛盾）；`openOrdersEngine` 未汇总 `seats`、未按 `orderLineNo ASC` 排序、跨公司仅按 `orderNo` 合并存在碰撞风险、每客户仅缓存首单 `shipCity/shipState` 掩盖多仓库发货、且默认按金额降序而非 QlikView 的 `Rep → Customer → Order#` 升序；KPI 缺 `Open Dollars Min` 与 `Open Qty Avg/Min/Max`，表格与导出完全缺失 `Seats` 列。
- **`[P1-2]` Open Orders 左侧筛选栏串库（`BiApp.tsx:366-376,400-422`）**：始终拿 `salesSlice` 计算 `associativeMap`、层级协同与冲突检测，导致在手订单页显示 1,535 个发票客户而非 ~970 个在手客户。需改按当前页签切换数据集（或按 LinkTable 合并计算）。
- **`[P1-3]` `Average / Min / Max` 三套矛盾定义（`associativeEngine.ts:976,1141`、`SalesAnalysisView.tsx:360`、`hanaSnapshotService.ts:351`）**：Mode A 按明细行除；HistoryCube 按“月×公司桶”除；Mode B 按“年数”除。统一解法：在 `history_monthly_cube`、`ADS.AGG_SALES_MONTHLY_CUBE` 与 `queryBuilder` 增加 `LINE_COUNT`、`MIN_LINE_AMT`、`MAX_LINE_AMT`，三引擎统一算 `Sum/SUM(LINE_COUNT)`、`MIN(MIN_LINE_AMT)`、`MAX(MAX_LINE_AMT)`。
- **`[P1-4]` `queryBuilder` SQL 三值逻辑 `NOT IN` 丢 NULL + `FULL OUTER JOIN` NULL 分裂 + 静默丢筛选（`queryBuilder.ts:39,161,175,217-219`）**：反选可空列时 `NOT IN (...)` 误杀 NULL 行；`S.col = O.col` 拆裂 NULL 分组；缺少 `openCol` 的筛选条件在 `shipAndOpen` 仅滤出货不过滤在手；`productType` 在出货映 `PRODUCT_TYPE_L1`、在手映 `PRODUCT_TYPE_NAME`。全部需改为 NULL 安全谓词与对齐映射。
- **`[P1-5]` `grossMarginPct` 100x 量纲冲突 + 制造毛利率 vs 含 SGA 净利率（`queryBuilder.ts:93`、`biDataEngine.ts:1162,1362`、`04_ADS:89`）**：Mode B 返回 `0..1` 小数而 Cube/降级引擎返回 `0..100` 百分数，相差 100 倍！且 `NET_SALE_AMT - TOTAL_COST` 已扣 SGA 实为含 SGA 营业净利率并受零元补件单拉低（导致呈现 1.4% 引发误解）。需统一量纲为 `0..1`，并在 `04_ADS` 新增 `MFG_COST` 与 `MFG_MARGIN_AMT` 区分展示 **`Mfg Margin %`** 与 **`Net Margin % (incl. SGA)`** + 排除零元单开关。
- **`[P1-6]` 产品/系列/面料层级混用（`03_DW:383-411`、`04_ADS:62,68`、`hanaSnapshotService.ts:129-131,244`、`02_DW:445-446`）**：`Sales` 与 `OpenOrders` 的 `productSubType` 口径自相矛盾（`'N/A'` vs `PRODUCT_TYPE_NAME`）；`Group` 与 `Collection` 均重复填 `STYLE_GROUP`；`CoverType` 缺 SMI 字典。待 GATE-C/D 补齐源表与脚本后按真实层级落地（在源脚本未到位前，`Style` 短前缀作 `Group`、`StyleGroup` 作 `Collection` 仅作暂定设计）。
- **`[P1-7]` `Year/Month` 两处解析排序 Bug（`associativeEngine.ts:573-579,666`、`SalesAnalysisView.tsx:1003`）**：将 HANA `YYYY-MM` 按 `MMM-YYYY` 拆解，导致排序按月份倒序交错，且 `L666` 在 Mode B 协同检查中把月份当成“年”误清空 `yearMonth` 筛选；另 `L1003` 硬截 36 个月无滚动。需统一 `parseYearMonth()` 同时支持 `YYYY-MM` 与 `MMM-YYYY`。
- **`[P1-8]` `SalesSubViews` 忽略 `calendarMode`（`SalesAnalysisView.tsx:885-902`、`SalesSubViews.tsx:428-465,639-708,967-1083`）**：未透传 `calendarMode`，导致在 `Fiscal Sales` 页签下 `Year/Qtr`、`Sales Over Time`、`Period Comparison` 仍按自然年/月汇总。需透传并根据模式切换自然/财年字段及立方序列。
- **`[P1-9]` Mode B 子视图 `LIMIT` 截断扭曲总计（`SalesSubViews.tsx:177,185,207,228-235,414,616`、`queryBuilder.ts:265`）**：饼图 `limit 100` 丢弃第 101+ 客户；`Top 10 Groups` `limit 60` 且按 `SHIP_DOLLARS` 排而非 `(SHIP_QTY + OPEN_QTY)` 排（Mode A 亦非按业务员分组取 Top 10）；`Customer/Style/Cover` `limit 300` 截断小计；`Best Sellers` Mode A/B 分组键数量不一致。需支持自定义 `sortMetric`、SQL 窗口聚合 Top-N+Others 与服务端分页。
- **`[P1-10]` FFI 款式短码 Seats 兜底缺失（`03_DW:1018,1194`）**：实测 FFI 新面料后缀会导致 4 行在手订单与 2022/2023/2025 共 21 行发票明细全串失配 `DIM_PRODUCT` 而 `ITEM_VOLUME = 0`。增加按短款号 `SHORT_STYLE` 二级兜底取 `MAX(ITEM_VOLUME)` 与主 `PRODUCT_TYPE_ID`。
- **`[P1-11]` 时间字段数字 vs 补零字符串类型不统一（`hanaSnapshotService.ts:112`、`biDataEngine.ts:1235-1242`、`queryBuilder.ts`、`invoices.ts:54`）**：Mode A `fiscalPeriod` 为 `'01'..'12'` 字符串而 Mode B 返回整型 `1..12`。需统一输出字符串补零、入参转整型。
- **`[P1-12]` `hanaSnapshotService.ts` 伪造日期与缺字段（`hanaSnapshotService.ts:104,111,183,284`、`SalesAnalysisView.tsx:447`、`04_ADS:12-98`）**：`REQUEST_DATE` 为空时伪造等于 `INVOICE_DATE`；财季兜底错取自然月；导出静默截断 5,000 行且 Mode B 导空；`V_FR_SALES_LINE_DETAIL` 漏暴露已入库的 `ORDER_LINE_TAG1/2`。
- **`[P1-13]` `FN_SAFE_DATE_MDY` 未校验历法边界与 Excel 序列号（`03_DW:18-39`）**：遇 `'00/00/0000'`、`'02/30/2025'` 仍调用 `TO_DATE` 抛异常中断整批 ETL，且无法识别 5 位 Excel 日期序列号（如 `46113`）。需补齐月/日合法性检查及 `ADD_DAYS(TO_DATE('1899-12-30'), TO_INT(val))` 分支。

### 4.4 P2 级展示与运维体验偏差（6 项）

1. **`[P2-1]` FFI `ConfigList/Covers` 大小写与无空格兜底**：QlikView 用 `Capitalize()`（首字母大写）且无空格时保留原 `Style`；`03_DW:977,1164` 保留全大写且无空格返 `''`（影响 `FFI_OpenOrders` 4 行）。
2. **`[P2-2]` Open Orders 表格可用性（`OpenOrdersView.tsx:656`）**：`min-w-[1380px]` 把 `Open$`~`Seats` 挤出屏外、分级表多插了 `Late` 列、英文区缺 `M/D/YYYY` 日期格式。
3. **`[P2-3]` Invoice Search 缺失原稿列与左侧筛选栏（`InvoiceSearchView.tsx:70-73`）**：缺 `Order Date`、`Ord Ship Date`、`Fiscal Year/Qtr/Period`、`Ship Name`、`Ship Method`、附加费/税费及左侧栏，且丢弃多选与反选。
4. **`[P2-4]` 负排产与超期天数未透出（`04_ADS:256,271`）**：`DW` 已算好 `QTY_SCHEDULED_CLEAN` 与 `DAYS_PAST_REQUEST_DATE`（覆盖 FFI 20 行负排产），但 Node/Web 未展示。
5. **`[P2-5]` 标准 `Sales` KPI 卡与财务毛利视觉解耦**：对齐 QlikView 标准 Sales 卡仅显 `Sum/Avg/Min/Max`，将 `Mfg Margin %` / `Net Margin %` 独立置入财务专属区块。
6. **`[P2-6]` Java 每日调度与按年水位线巡检**：Java 每日同步后串联 `CALL "DW"."SP_RUN_DAILY_ETL"(YEAR(CURRENT_DATE))` + `POST /internal/refresh-slices`，并在 `SP_RUN_DAILY_ETL` 增加按年 `MAX(LOAD_TIME)` 变动检测，实现补灌历史年自动入仓。

### 4.5 解封后四端三阶段落地路线图（Gate 3 通过后执行）

- **Phase 0（立即止血，1–2 天）**：① 在生产 HANA 运行附录 `SQL-1~4` 定位并修复 FFI 2014–2025 明细入仓与 SMI 历史补灌；② 修复 `etlWatcher.ts` 列名与 `hanaPool.ts` 错误分级防止误熔断；③ 注册 `@fastify/compress` + 磁盘预压缩切片命中直出 + `304`；④ 修复 `Year/Month` 两处解析与前端财年反转。
- **Phase 1（口径全量对齐与核心稳定性，3–5 天）**：① 落地 HANA `01/03/04/06` 补丁（`FN_NORM_CODE`、`FN_SAFE_DATE_MDY`、2 跳 `CustomerGroupSFI`、前导零 `FULL OUTER JOIN`、规范化发票关联+归档保护、`DIM_CALENDAR` 扩至 2000–2035、`06` 补丁重构并接入 `V_MERGED_*`、`ADS` 补全全部列与制造毛利、接入新补齐的 `CoverTypes`/`ProductTypes`/`GroupCollection`/`SEC`）；② 解除 20 万行截断 + 统一 `Average/Min/Max` + 修复 `Invoice Search` 两步分页/客户筛选/明细列 + 修复 `Open Orders` `Seats`/8 开关/Tag/独立关联栏 + 修复 `Period Comparison`、`Placements`、`Fiscal Sales` 透传；③ 外部 Java 接通每日 `SP_RUN_DAILY_ETL` + `/internal/refresh-slices` 编排。
- **Phase 2（HANA 性能跃迁与压测验收，1 周）**：① 上线 `ADS.AGG_SALES_MONTHLY_CUBE` 与 5 个定向倒排索引；② `queryBuilder` 下推 `INVOICE_YEAR`（含 `fiscalYear → IN (fy, fy+1)`）与 `ALL` 跳过权限表 JOIN；③ `hanaPool` 拆池隔离 + `conn.abort()` + `HALF_OPEN` + `ResultSet` 流式拉取 + 异步按年分片快照 + `bootstrap` 字典缓存 + 前端 debounce；④ 逐项通过 3.4 节 6 项压测门禁与财务黄金基准（误差 `<= $0.01`）双轨 UAT。

---

## 五、第四章：仓库 Markdown 文档全景盘点（清理前 42 份 / 清理后 40 份）与历史冗余清理台账

本次对仓库（排除 `node_modules/`、`.git/`、`dist/`）清理前全部 **42 份 `.md` 文件** 完成静态引用、Vite 导入、单元测试与 Git 钩子依赖全量扫描；删除 3 份 Group 1 冗余旧稿并新增本文档后，当前磁盘共 **40 份 `.md` 文件**，分类如下：

### 5.1 Group 1 — 本轮已安全删除的历史冗余根目录文档（3 份，零代码/测试/钩子依赖）

| 已删除文件 | 大小/行数 | 删除依据 | 替代去向 |
| :--- | :---: | :--- | :--- |
| `HANA性能_SQL口径对齐与缺失数据全链路修正方案.md` | 57.0 KB / 376 行 | 零代码/测试/钩子引用；含 1.3 节所列高危分区裁剪错误、驱动参数错误、2023 过时结论与 `GAP-04` 误判 | **由本文档全面勘误并取代** |
| `01_web_v3_最终可执行架构与开发方案.md` | 34.0 KB / 427 行 | 零代码/测试/钩子引用；系早期 DuckDB-Wasm + Nginx `X-Accel-Redirect` Parquet 规划草案，与当前实际落地的 `bi-gateway-fastify` + `bi-web` 实现分叉且已过时 | 有效架构红线已吸收至本文档第二、三章 |
| `review.md` | 15.7 KB / 89 行 | 零代码/测试/钩子引用（仅自引用）；系 2026-11-24 帆软 CPT 原型静态评审快照（含本机 Windows `file:///c:/...` 路径），历史变更有 `审核差异.md` 留痕 | 无需重复保留 |

### 5.2 Group 2 — 内容已过时但因代码静态导入必须保留（1 份，零代码修改原则下禁止删除）

| 文件路径 | 大小/行数 | 强耦合依赖证据 | 处置策略与未来解耦步骤 |
| :--- | :---: | :--- | :--- |
| `README_P0手工表与数据加载策略全景分析.md` | 38.6 KB / 471 行 | 被 Vite 交付门户 **`src/utils/docLoader.ts:2,19,37`** 以 `?raw` 静态导入，且登记在 **`src/utils/migrationData.ts:90`**。直接删除会导致根目录 `npm run build`（Vite）与 `npm run lint`（`tsc`）**立即编译失败**！ | **本轮保留不动**（内容中关于“14 表未改 `00~05*.sql`”、`FiscalDate` 页签名、缺 2023 FFI 明细与失效 `public/assets/...` 链接均已在本文档 1.3 节纠偏）。解封代码修改后，若需归并下线，须同步移除 `docLoader.ts:2,19,37` 与 `migrationData.ts:85-94` 对应条目再删文件。 |

### 5.3 Group 3 — 核心交付、测试与治理钩子依赖文档（17 份，必须保留）

1. **根目录核心治理与总览（2 份）**：
   - `README_QlikView迁帆软交付总览.md`：`src/utils/docLoader.ts:1,18,51`、`migrationData.ts:79`、`src/utils/cptValidation.test.ts:48,217` 强依赖。
   - `审核差异.md`：`src/utils/docLoader.ts:3,20,38`、`migrationData.ts:101`、`.githooks/pre-commit`、`skills/code-view/scripts/record-review-diff.mjs` 与 `npm run code-view:check` 强依赖。
2. **四角色交付体系 `01_~04_`（11 份 — 全部被 `docLoader.ts:5-15` 静态导入、`migrationData.ts:123-233` 编目，且被 `src/utils/cptValidation.test.ts:49-59,189-196,217,317` 断言校验）**：
   - `01_项目经理/01_迁移评估与立项方案.md`、`01_项目经理/02_完整业务与技术迁移推理图.md`
   - `02_DBA架构师/01_总体迁移架构图与数仓分层设计.md`、`02_DBA架构师/02_完整ER图与QVW血缘表关系图.md`、`02_DBA架构师/03_数仓建表DDL与帆软宽表查询SQL交付包.md`、`02_DBA架构师/SAP_HANA可执行数据库运行脚本包/README_SAP_HANA数据库完整运行操作手册.md`
   - `03_高级程序员/01_帆软标准模板化开发手册.md`、`03_高级程序员/02_QlikView脚本转SQL与ETL落地开发指南.md`、`03_高级程序员/帆软CPT报表工程包/README_CPT部署与HANA连接填入指南.md`
   - `04_数据分析师/01_家具制造业务手册与指标口径说明书.md`、`04_数据分析师/02_全量字段映射字典与黄金对账验收手册.md`
3. **技能与子工程说明（4 份）**：
   - `skills/code-view/SKILL.md`（`docLoader.ts:4,21,39`、`migrationData.ts:112` 强依赖）
   - `bi-gateway-fastify/README.md`、`bi-web/README.md`、`tools/finereport-mcp/README.md`

### 5.4 Group 4 — 原始厂商交付目录 `0831_Origin_Qlikview_Qvw(面向开发)/`（21 份，保持只读不动）

- `0831_Origin_Qlikview_Qvw(面向开发)/账户IP路径相关.md`（538 B）：被 `README_QlikView迁帆软交付总览.md:54` 提及。**安全红线提醒**：文件含内网服务器明文凭据，务必由运维重置相关密码并严禁外传。
- `0831_Origin_Qlikview_Qvw(面向开发)/md/*.md`（20 份，合计 **59.56 MB**，零代码/测试引用）：其中 17 份为同级 `.csv` 的逐字节纯文本镜像（~59.3 MB），3 份为二进制 `.xls` 的 Markdown 表格镜像（`FiscalCalendar.md`、`SalesManagers.md`、`SalesManagers_SalesReps.md`，~253 KB）。作为原始投递目录本轮保持原状不动；未来如需瘦身仓库，可仅清理 17 份 CSV 镜像并保留 3 份 `.xls` 表格镜像。

### 5.5 已知既有仓库测试健康备忘（非本轮引入）

- **现状缺陷**：`src/utils/cptValidation.test.ts:10,295` 硬编码读取 `public/assets/aistudio/14_____869388f9.sql`，但整个 `public/` 目录已于历史提交 `81a77f7 chore: clean up public assets directory` 中删除，导致该条单测当前必然失败（且 `README_P0:83` 存在同源失效链接）。
- **处置**：本轮受零代码修改约束仅登记留档；待 Gate 3 解封进入代码阶段后，应恢复规范化的 17 表 DDL 夹具文件或调整单测夹具路径。

---

## 六、第五章：附录 — 生产 SAP HANA（DBeaver）一键诊断、补数核查与验收 SQL 工具包

以下 **8 段只读 SQL** 可直接在生产 SAP HANA（DBeaver）依次执行，用于立即关闭 **GATE-A** 与上线后 UAT 核验：

```sql
-- ============================================================================
-- [SQL-1] 盘点 MANWAHCRM 四张发票表全部年份、行数、批次数与最晚同步时间
--         （重点核实 SMI 缺哪几年，以及 FFI_DTL 2014–2025 同步时间是否晚于 2026-11-24 06:01）
-- ============================================================================
SELECT 'SMI_HDR' AS SRC, "YEAR", COUNT(*) AS ROW_CNT, COUNT(DISTINCT "LOAD_TIME") AS BATCH_CNT, MAX("LOAD_TIME") AS MAX_LOAD_TIME
FROM "MANWAHCRM"."INVOICEHEADER" GROUP BY "YEAR"
UNION ALL
SELECT 'SMI_DTL', "YEAR", COUNT(*), COUNT(DISTINCT "LOAD_TIME"), MAX("LOAD_TIME")
FROM "MANWAHCRM"."INVOICEDETAIL" GROUP BY "YEAR"
UNION ALL
SELECT 'FFI_HDR', "YEAR", COUNT(*), COUNT(DISTINCT "LOAD_TIME"), MAX("LOAD_TIME")
FROM "MANWAHCRM"."FFI_INVOICEHEADER" GROUP BY "YEAR"
UNION ALL
SELECT 'FFI_DTL', "YEAR", COUNT(*), COUNT(DISTINCT "LOAD_TIME"), MAX("LOAD_TIME")
FROM "MANWAHCRM"."FFI_INVOICEDETAIL" GROUP BY "YEAR"
ORDER BY 1, 2;

-- ============================================================================
-- [SQL-2] 定位 FFI 2014–2025 明细未入 DW.FACT_INVOICE_DETAIL 根因（EXISTS 防扇出写法）
--         同时对比“原始精确匹配率”与“去 .0/去空格规范化匹配率”
-- ============================================================================
SELECT
    D."YEAR"                                                                    AS SRC_YEAR,
    COUNT(*)                                                                    AS SRC_DTL_ROWS,
    MAX(D."LOAD_TIME")                                                          AS DTL_MAX_LOAD_TIME,
    SUM(CASE WHEN EXISTS (
        SELECT 1
        FROM "DW"."FACT_INVOICE_HEADER" H1
        WHERE H1.COMPANY_CODE = 'FFI'
          AND H1.INVOICE_NO   = TRIM(D."INVOICENO")
          AND H1.ORDER_NO     = COALESCE(NULLIF(TRIM(D."ORDERNO"), ''), 'NA')
    ) THEN 1 ELSE 0 END)                                                        AS EXACT_MATCH_ROWS,
    SUM(CASE WHEN EXISTS (
        SELECT 1
        FROM "DW"."FACT_INVOICE_HEADER" H2
        WHERE H2.COMPANY_CODE = 'FFI'
          AND REPLACE_REGEXPR('\.0+$' IN TRIM(H2.INVOICE_NO) WITH '') = REPLACE_REGEXPR('\.0+$' IN TRIM(D."INVOICENO") WITH '')
          AND REPLACE_REGEXPR('\.0+$' IN TRIM(H2.ORDER_NO)   WITH '') = COALESCE(NULLIF(REPLACE_REGEXPR('\.0+$' IN TRIM(D."ORDERNO") WITH ''), ''), 'NA')
    ) THEN 1 ELSE 0 END)                                                        AS NORM_MATCH_ROWS,
    SUM(CASE WHEN NOT EXISTS (
        SELECT 1
        FROM "DW"."FACT_INVOICE_HEADER" H3
        WHERE H3.COMPANY_CODE = 'FFI'
          AND H3.INVOICE_NO   = TRIM(D."INVOICENO")
          AND H3.ORDER_NO     = COALESCE(NULLIF(TRIM(D."ORDERNO"), ''), 'NA')
    ) THEN 1 ELSE 0 END)                                                        AS EXACT_UNMATCHED_ROWS,
    ROUND(SUM("DW"."FN_SAFE_DECIMAL"(D."NETSALEAMT")), 2)                       AS SRC_NET_SALE_AMT
FROM "MANWAHCRM"."FFI_INVOICEDETAIL" D
GROUP BY D."YEAR"
ORDER BY D."YEAR";

-- ============================================================================
-- [SQL-3] 若 SQL-2 存在未匹配行，抽样检查 10 条单号/订单号原始字符串与长度差异
-- ============================================================================
SELECT TOP 10
    D."YEAR",
    D."INVOICENO"         AS DTL_INV,
    LENGTH(D."INVOICENO") AS DTL_INV_LEN,
    D."ORDERNO"           AS DTL_ORD,
    LENGTH(D."ORDERNO")   AS DTL_ORD_LEN,
    H.INVOICE_NO          AS HDR_INV_BY_INV_ONLY,
    H.ORDER_NO            AS HDR_ORD_BY_INV_ONLY
FROM "MANWAHCRM"."FFI_INVOICEDETAIL" D
LEFT OUTER JOIN "DW"."FACT_INVOICE_HEADER" H
    ON H.COMPANY_CODE = 'FFI'
   AND REPLACE_REGEXPR('\.0+$' IN TRIM(H.INVOICE_NO) WITH '') = REPLACE_REGEXPR('\.0+$' IN TRIM(D."INVOICENO") WITH '')
WHERE NOT EXISTS (
    SELECT 1 FROM "DW"."FACT_INVOICE_HEADER" H2
    WHERE H2.COMPANY_CODE = 'FFI'
      AND H2.INVOICE_NO   = TRIM(D."INVOICENO")
      AND H2.ORDER_NO     = COALESCE(NULLIF(TRIM(D."ORDERNO"), ''), 'NA')
);

-- ============================================================================
-- [SQL-4] 核查 3 份手工表、SMI 前导零业务员失配率、面料与产品分类缺口
-- ============================================================================
SELECT 'MANWAHCRM.FISCAL_CALENDAR'             AS CHECK_ITEM, COUNT(*) AS CNT FROM "MANWAHCRM"."FISCAL_CALENDAR"
UNION ALL SELECT 'MANWAHCRM.SALES_MANAGERS',                  COUNT(*) FROM "MANWAHCRM"."SALES_MANAGERS"
UNION ALL SELECT 'MANWAHCRM.SALES_MANAGERS_REPS',             COUNT(*) FROM "MANWAHCRM"."SALES_MANAGERS_REPS"
UNION ALL SELECT 'DW.DIM_SALES_MANAGER',                      COUNT(*) FROM "DW"."DIM_SALES_MANAGER"
UNION ALL SELECT 'DW.DIM_SALES_REP (SMI ALL)',                COUNT(*) FROM "DW"."DIM_SALES_REP" WHERE COMPANY_CODE = 'SMI'
UNION ALL SELECT 'DW.DIM_SALES_REP (SMI WITH MGR)',           COUNT(*) FROM "DW"."DIM_SALES_REP" WHERE COMPANY_CODE = 'SMI' AND SALES_MANAGER_ID IS NOT NULL
UNION ALL SELECT 'DW.DIM_SALES_REP (FFI ALL)',                COUNT(*) FROM "DW"."DIM_SALES_REP" WHERE COMPANY_CODE = 'FFI'
UNION ALL SELECT 'DW.DIM_SALES_REP (FFI WITH MGR)',           COUNT(*) FROM "DW"."DIM_SALES_REP" WHERE COMPANY_CODE = 'FFI' AND SALES_MANAGER_ID IS NOT NULL
UNION ALL SELECT 'DW.DIM_COVER_TYPE',                         COUNT(*) FROM "DW"."DIM_COVER_TYPE"
UNION ALL SELECT 'DW.DIM_PRODUCT_TYPE (ALL)',                 COUNT(*) FROM "DW"."DIM_PRODUCT_TYPE"
UNION ALL SELECT 'DW.DIM_PRODUCT_TYPE (L2 NOT NULL)',         COUNT(*) FROM "DW"."DIM_PRODUCT_TYPE" WHERE PRODUCT_TYPE_L2 IS NOT NULL
UNION ALL SELECT 'DW.DIM_CALENDAR (BAD FQ FORMAT)',           COUNT(*) FROM "DW"."DIM_CALENDAR" WHERE FISCAL_QUARTER LIKE 'FQ%';

-- ============================================================================
-- [SQL-5] 核查制造毛利率（不含 SGA）vs 含 SGA 净利率、零元单与红字退货单构成
-- ============================================================================
SELECT
    COMPANY_CODE,
    INVOICE_YEAR,
    COUNT(*)                                                                AS LINE_CNT,
    ROUND(SUM(NET_SALE_AMT), 2)                                             AS NET_SALE_AMT,
    ROUND(SUM(MATERIAL_COST + LABOR_COST + OTHER_COST), 2)                  AS MFG_COST,
    ROUND(SUM(SGA_COST), 2)                                                 AS SGA_COST,
    ROUND(SUM(TOTAL_COST), 2)                                               AS TOTAL_COST,
    ROUND((SUM(NET_SALE_AMT) - SUM(MATERIAL_COST + LABOR_COST + OTHER_COST))
          / NULLIF(SUM(NET_SALE_AMT), 0) * 100, 2)                          AS MFG_MARGIN_PCT,
    ROUND((SUM(NET_SALE_AMT) - SUM(TOTAL_COST))
          / NULLIF(SUM(NET_SALE_AMT), 0) * 100, 2)                          AS NET_MARGIN_INCL_SGA_PCT,
    MIN(NET_SALE_AMT)                                                       AS MIN_LINE_AMT,
    MAX(NET_SALE_AMT)                                                       AS MAX_LINE_AMT,
    SUM(IS_CREDIT_MEMO)                                                     AS CREDIT_MEMO_ROWS,
    SUM(IS_ZERO_DOLLAR_LINE)                                                AS ZERO_DOLLAR_ROWS
FROM "DW"."FACT_INVOICE_DETAIL"
GROUP BY COMPANY_CODE, INVOICE_YEAR
ORDER BY COMPANY_CODE, INVOICE_YEAR;

-- ============================================================================
-- [SQL-6] 核查在手订单 Seats (ORDER_ITEM_VOLUME) 与产品维表匹配率
-- ============================================================================
SELECT
    O.COMPANY_CODE,
    COUNT(*)                                                                                AS OPEN_LINES,
    ROUND(SUM(O.OPEN_DOLLARS), 2)                                                           AS OPEN_DOLLARS,
    ROUND(SUM(O.QTY_OPEN), 2)                                                               AS QTY_OPEN,
    ROUND(SUM(O.ORDER_ITEM_VOLUME), 2)                                                      AS TOTAL_SEATS,
    SUM(CASE WHEN O.ORDER_ITEM_VOLUME = 0 OR O.ORDER_ITEM_VOLUME IS NULL THEN 1 ELSE 0 END) AS ZERO_SEATS_LINES,
    SUM(CASE WHEN P.STYLE_KEY IS NULL THEN 1 ELSE 0 END)                                    AS UNMAPPED_STYLE_LINES
FROM "DW"."FACT_OPEN_ORDERS" O
LEFT OUTER JOIN "DW"."DIM_PRODUCT" P ON P.STYLE_KEY = O.STYLE_KEY
GROUP BY O.COMPANY_CODE;

-- ============================================================================
-- [SQL-7] 核查发票事实表物理分区行数与 NSE 冷热内存占用
-- ============================================================================
SELECT
    TABLE_NAME,
    PART_ID,
    RECORD_COUNT,
    LOAD_UNIT,
    ROUND(MEMORY_SIZE_IN_TOTAL / 1024 / 1024, 2) AS MEM_MB
FROM SYS.M_CS_TABLES
WHERE SCHEMA_NAME = 'DW'
  AND TABLE_NAME IN ('FACT_INVOICE_HEADER', 'FACT_INVOICE_DETAIL')
ORDER BY TABLE_NAME, PART_ID;

-- ============================================================================
-- [SQL-8] FFI 2022–2026（含已补齐的 2023 黄金基准）明细自动对账验收 SQL
--         注：2026 基准为 2026-08-29 样本快照，生产实时库将随最新开票递增
-- ============================================================================
WITH EXPECTED AS (
    SELECT 2022 AS YR, 63820 AS EXP_ROWS, 319348.0 AS EXP_QTY,  96835607.99 AS EXP_NET,  84993014.74 AS EXP_COST FROM DUMMY UNION ALL
    SELECT 2023,       69515,             412410.0,            116378038.16,            102138151.40            FROM DUMMY UNION ALL
    SELECT 2024,       61551,             375478.0,             99032074.95,             90638247.68            FROM DUMMY UNION ALL
    SELECT 2025,       57158,             275103.0,             68489858.69,             65206311.45            FROM DUMMY UNION ALL
    SELECT 2026,       33142,             167985.0,             40282715.86,             39253176.32            FROM DUMMY
),
ACTUAL AS (
    SELECT
        INVOICE_YEAR                 AS YR,
        COUNT(*)                     AS ACT_ROWS,
        SUM(QTY_SHIPPED)             AS ACT_QTY,
        ROUND(SUM(NET_SALE_AMT), 2)  AS ACT_NET,
        ROUND(SUM(TOTAL_COST), 2)    AS ACT_COST
    FROM "DW"."FACT_INVOICE_DETAIL"
    WHERE COMPANY_CODE = 'FFI'
      AND INVOICE_YEAR BETWEEN 2022 AND 2026
    GROUP BY INVOICE_YEAR
)
SELECT
    E.YR,
    E.EXP_ROWS, A.ACT_ROWS,
    E.EXP_NET,  A.ACT_NET,  (A.ACT_NET  - E.EXP_NET)  AS NET_DIFF,
    E.EXP_COST, A.ACT_COST, (A.ACT_COST - E.EXP_COST) AS COST_DIFF,
    CASE
        WHEN E.YR < 2026 AND A.ACT_ROWS = E.EXP_ROWS AND ABS(A.ACT_NET - E.EXP_NET) <= 0.01 AND ABS(A.ACT_COST - E.EXP_COST) <= 0.01 THEN 'PASS'
        WHEN E.YR = 2026 AND A.ACT_ROWS >= E.EXP_ROWS AND A.ACT_NET >= E.EXP_NET THEN 'PASS (YTD >= 08-29)'
        ELSE 'CHECK - GAP OR DIFF'
    END AS AUDIT_STATUS
FROM EXPECTED E
LEFT OUTER JOIN ACTUAL A ON A.YR = E.YR
ORDER BY E.YR;
```
