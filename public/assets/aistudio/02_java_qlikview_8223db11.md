# 上游同步缺陷、遗漏及与 QlikView 端对齐确认清单（免 Java 看板接口最终版）

> **文档版本**：v2.0（最终定稿版 — 配合 Node.js Fastify/NestJS + Nginx 直连 SAP HANA 架构）  
> **适用对象**：Java 同步开发负责人、Node.js 全栈负责人、SAP HANA DBA、项目经理、客户 IT 运维与业务负责人  
> **审计基准**：仓库 `01_ODS_AdapterViews_And_ConfigTables.sql`（17 张 `MANWAHCRM` 适配视图）、`04_ADS_FineReport_WideViews.sql`、`README_P0手工表与数据加载策略全景分析.md`、全部 QlikView 抽取脚本及 `设计师/` 目录下 14 张 QlikView 原始界面截图

---

## 1. 架构拍板后的职责重划与审计总览

系统已最终拍板采用 **「Web 前端 + Node.js（Fastify / Fastify 驱动的 NestJS）+ Nginx 直连 SAP HANA」** 架构，不再使用帆软 BI，且 **不再要求 Java 后端开发任何前端看板接口**。各方职责严格划清如下：

- **Java 后端职责（大幅收敛）**：仅负责维护 **T+1 上游贴源数据同步入 `MANWAHCRM`（17 张表 + 缺失维表 + 权限源表）** 及同步后触发 HANA ETL；**零看板 API、零报表导出、零填报开发负担**。
- **Node.js（Fastify/NestJS）+ Nginx 职责**：自主直连 SAP HANA `ADS.V_FR_*` 视图与 `SEC.*` 权限表，全权承接鉴权、行级权限下推、Parquet 切片分发、实时查询、异步 Excel 导出、书签/布局持久化与主数据在线维护。
- **可选去 Java 兜底方案（Plan B）**：由于上游全部为 T+1 CSV/Excel 源文件且可直接获取，若 Java 团队连下述 P0 上游同步缺口也无法排期，**Node.js 定时任务可直接用 `@sap/hana-client` 接管 CSV/Excel 入库 `MANWAHCRM` 并调用 `DW.SP_RUN_DAILY_ETL()`**，实现 100% 去 Java 依赖。

对照原 QlikView（`Southern Motion v3.qvw`）上游资产与 14 张真实截图，当前上游同步层仍存在 **3 大类共 15 项** 待补齐/确认点（P0 阻塞级 5 项、P1 截图字段缺口 6 项、P2 运维治理 4 项）。

---

## 2. P0 阻塞级缺陷与遗漏清单（上线前必须关闭）

### P0-01：行级权限与页签权限上游源表完全缺失
- **现状缺陷**：原 QlikView 通过 `Authorization`（`%AuthID` / `AuthID` 映射至客户）与 `TABACCESS`（控制 `SALES` / `FISCALSALES` / `OPENORDERS` / `INVOICESEARCH` 等页签可见性）实现严格隔离。目前 `MANWAHCRM` 中**无任何权限同步表**，HANA 中的 `SEC.USER_CUSTOMER_AUTH` 与 `SEC.USER_TAB_ACCESS` 仅有表结构无数据。
- **补齐动作（二选一）**：
  1. **路线 A（推荐）**：从原 QVW 导出一次性初始权限名单写入 `SEC.USER_CUSTOMER_AUTH` / `SEC.USER_TAB_ACCESS`，后续直接在 Node.js 看板后台管理页在线维护，无需 Java 开发同步；
  2. **路线 B**：若需与企业 AD/CRM 组织架构联动，由 Java/IT 每日同步账号-客户范围表至 `MANWAHCRM` 并写入 `SEC.*`。
  - *同步确认*：书面锁定**成本/毛利敏感列**的可见角色清单（高管/财务可见，普通业务员裁剪）。

### P0-02：历史冻结年份（2008–2018 QVD）同步断档核验
- **现状缺陷**：QlikView 原脚本中，SMI `2008–2017` 与 FFI `2014–2018` 已注释冻结为静态 `.qvd` 文件；而截图 `Sales Over Time` 明确展示了 **2018–2026 共 9 年** 完整曲线。若 Java 同步作业仅扫描近期 CSV，将导致 2018 及更早年份缺失。
- **核验与补齐动作**：
  1. 在 HANA 按 `YEAR` 分组查数核验 `MANWAHCRM.INVOICEHEADER`、`INVOICEDETAIL`、`FFI_INVOICEHEADER`、`FFI_INVOICEDETAIL` 真实年份覆盖；
  2. 如有断档，从 `10.1.1.56` 将历史静态 `.qvd` 导出为标准 CSV，由 Java（或 Node.js 脚本）一次性补灌入 HANA 并标记 `IS_HISTORICAL_ARCHIVE = 1`。

### P0-03：3 份 P0 手工 Excel 同步表落地状态与 Sheet/列锁死
- **现状缺陷**：`01_ODS_AdapterViews_And_ConfigTables.sql` 已声明引用 `MANWAHCRM.FISCAL_CALENDAR`、`MANWAHCRM.SALES_MANAGERS`、`MANWAHCRM.SALES_MANAGERS_REPS`，需核验 Java 端是否已实际建表并启用定时同步。
- **高危解析坑**：`SalesManagers_SalesReps.xls` 实际包含 **4 个工作表**（`List`、`List_24-05-06`、`FromJim`、`List2Update`）且 `List` 页签右侧存在空列与批注列（`Unnamed: 5 ~ 8`）。
- **补齐动作**：
  1. 核验 `MANWAHCRM` 这 3 张表物理列名与 `01_ODS` 视图 100% 一致；
  2. 解析 `SalesManagers_SalesReps.xls` 必须**硬编码锁定读取 `List` 页签且仅取前 5 列**；解析 `FiscalCalendar.xls` 必须锁定 `FiscalDate` 页签，保留 `Q1~Q4` 原值（对齐 FY2025 9 个月短财年与 FY2026 4 月 1 日敏华财年切换）。

### P0-04：`SalesManagers_SalesReps.xls` 2 组重复主键业务仲裁
- **现状缺陷**：`List` 页签 125 行中存在 2 组精确重复的 `(CompanyCode, SalesRepCode)`：
  - **`FFI` + `510`**：同时存在 `Doug Parr` 与 `Michael Womack`（经理均为 `130 Al Matthews`）；
  - **`SMI` + `238`**：同样同时存在 `Doug Parr` 与 `Michael Womack`。
- **风险与确认动作**：当前 `ODS.V_SRC_SALES_MANAGERS_REPS` 仅按字母序临时保留了 `Michael Womack` 防报错，须由销售业务负责人书面仲裁真实归属并在源表/在线主数据中清理旧行。

### P0-05：跨年 1 月份延迟入账与往年补录的调度盲区
- **现状缺陷**：每日调用 `DW.SP_RUN_DAILY_ETL(YEAR(CURRENT_DATE))` 仅重算当年分区；每年 1 月 1–15 日财务延迟补开/红冲上一年 12 月末发票，或手工补导往年 CSV 时，上一年修正数据会永久漏入 `DW`。
- **调度改造动作**：
  1. 每年 1 月份自动连续重跑 `当年 - 1` 与 `当年` 两个分区；
  2. 同步完成后检测各 `YEAR` 的 `MAX(LOAD_TIME)` 水位线，凡发现往年分区有新批次写入即自动触发对应年份 `SP_RUN_DAILY_ETL(YEAR)`，并随后通知 Node.js 刷新 Parquet 切片缓存。

---

## 3. P1 维度/字段与口径缺口清单（对照 14 张 QlikView 截图逐项反查）

| 编号 | 截图出现位置 | 缺失/待核对字段 | 现状核查结果 | 责任方与补齐动作 |
| :---: | :--- | :--- | :--- | :--- |
| **GAP-01** | `Selections` 页、`Make Selections` 侧边栏 | **`Cover Type Sub Cat`（`Cover SubType`）**（如 `Fabric - Fabric`、`Fabric - Vinyl`、`Bonded Leather - Bonded`、`Leather - Leather`） | `MANWAHCRM` 17 表中**未见独立 `CoverTypes` 维表**，仅有事实表 `COVERTYPEID` 代码 | 客户 IT 核实原 QlikView `CoverTypes` 维表来源，同步入 `MANWAHCRM` 并在 `DW.DIM_COVER_TYPE` 暴露二级分类 |
| **GAP-02** | `Selections` 页、`Make Selections`、`My Reports` | **`Product SubType`（`Prod SubType`）**（如 `Stationary - ACCENT CHAIR`） | `MANWAHCRM` 仅有 `FFI_CATEGORY`，**缺少 SMI 对应品类维表** | 核查 SMI `ProductTypes` 来源并补齐同步，统一映射至 `PRODUCT_TYPE_L1/L2` |
| **GAP-03** | `Make Selections`、`Placements` 交叉表、`My Reports` | **`Collection`** 与 **`GroupCollection`**（`Placements` 列头 `+` 号展开二级维度） | `STYLES` / `FFI_STYLE` 仅有 `STYLEGROUP`，未见独立 `COLLECTION` 列 | 核对原 QVW `LoadScript` 确认是否来自 ERP 未同步字段或由 `StyleGroup` 规则派生 |
| **GAP-04** | `Open Orders` 最右列、`My Reports` 指标 | **`Seats`（`Ship Seats` / `Open Seats`）** | 现行 ADS 视图有 `SHIPPED_ITEM_VOLUME` / `ORDER_ITEM_VOLUME`（数值形态与截图高度一致） | 数据分析师与业务签字确认 `Seats` 是否 100% 等价于 `QTY * ITEM_VOLUME` |
| **GAP-05** | `Open Orders (No Totals)` 最右两列 | **`OrderLineTag1`**、**`OrderLineTag2`** | **已在 `MANWAHCRM` 贴源表存在**，但 `04_ADS_FineReport_WideViews.sql` 尚未透传输出 | DBA 在 `DW.FACT_OPEN_ORDERS` 与 `ADS.V_FR_OPEN_ORDERS_DETAIL` 补充透传即可 |
| **GAP-06** | `Sales Analysis` 容器内另外 3 子 Tab & `How To` | **`Best Sellers`**、**`Best Sellers - Graph`**、**`Sales by Year/Qtr`**、**`How To`** | 仓库 `设计师/` 目录目前缺这 4 个子界面的截图与 TopN/排序口径 | 设计师/业务补发截图或书面口径说明 |

---

## 4. P2 上游贴源表运维与脏数据治理清单

| 编号 | 问题类型 | 实测证据与风险 | 治理措施（Java 同步侧或 Node.js 巡检侧） |
| :---: | :--- | :--- | :--- |
| **OPS-01** | **无主键贴源表 `LOAD_TIME` 膨胀** | `MANWAHCRM` 17 表均无主键靠 `LOAD_TIME` 追加，长期不清理将拖慢 `MAX(LOAD_TIME)` 子查询 | 维表与在手订单快照仅保留最近 7 天 `LOAD_TIME` 批次，定时清理过期批次 |
| **OPS-02** | **源 ERP 4 类脏数据告警** | `OpenOrders` 含 `2066-03-02` 异常日期、`'QS'`/`'qs'` 大小写混用；`FFI_OpenOrders` 含 20 行 `QtyScheduled < 0`；`FFI_Style` 689 款 13 倍重复 | HANA ETL 已做容错拦截；同步作业每日输出数据质量巡检告警邮件，推动 ERP 源头修正 |
| **OPS-03** | **同步 → ETL → 缓存链路联动与熔断** | 目前 Java 写完 `MANWAHCRM` 与 HANA ETL 及前端缓存刷新之间缺少编排联动 | 同步全表成功后自动调用 `DW.SP_RUN_DAILY_ETL()` → 回调 Node.js `/internal/refresh-slices` 预热 Parquet；若单表行数突降 >50% 立即熔断告警 |
| **OPS-04** | **遗留文档明文凭据安全整改** | `0831_Origin_Qlikview_Qvw(面向开发)/账户IP路径相关.md` 含内网明文密码 | 立即重置涉及服务器与数据库密码；Node.js 与同步作业均采用最小权限独立账号并通过环境变量/Vault 注入 |

---

## 5. Node.js 接管 BI 服务层后的边界与 Plan B（彻底去 Java 方案）

1. **标准协同模式（模式 2，首选）**：
   - Java 团队**仅关闭上述 P0-02、P0-03、P0-05、GAP-01~03 与 OPS-01~03 的贴源同步缺口**，完全不介入任何看板业务接口。
   - Node.js（NestJS + Fastify）直连 HANA `ADS.V_FR_*` 与 `SEC.*`，独立交付鉴权、Parquet 切片、动态查询、异步导出与主数据填报。
2. **彻底去 Java 兜底模式（模式 3，Plan B）**：
   - 触发条件：若项目启动 1 周内 Java 侧无法排期补齐 3 份 Excel 同步、缺失维表或 1 月跨年调度。
   - 实施方案：利用已可直接获取的上游 T+1 CSV/XLS 源文件，在 Node.js 网关的 `SchedulerModule` 中新增一个轻量 `CsvSyncService`（通过 `@sap/hana-client` 批量 `execBatch` 写入 `MANWAHCRM` 并调用 `CALL DW.SP_RUN_DAILY_ETL()`），**完整保留 HANA 数仓与 6 张 `ADS` 视图，同时彻底消除对 Java 团队的排期阻塞**。

---

## 6. 上游整改与看板联调协同进度规划图

```mermaid
gantt
    title 上游数据缺陷清零与三方协同排期 (配合 Web 看板 5 周主线)
    dateFormat  YYYY-MM-DD
    axisFormat  %m/%d

    section 第1周：P0 阻塞项清零与业务仲裁
    三方评审签字 (权限源/Seats/FFI-510与SMI-238仲裁)   :crit, u1, 2026-12-07, 2d
    核查 MANWAHCRM 2008-2026 年份与补灌历史 QVD         :crit, u2, 2026-12-08, 3d
    核验 3 份 Excel 同步表及锁定 List/FiscalDate 页签   :crit, u3, 2026-12-08, 2d
    初始化 SEC 权限表与成本列角色白名单                 :crit, u4, after u1, 2d

    section 第2周：P1 字段补齐与 HANA 视图升级
    补齐 CoverTypes / SMI ProductTypes / Collection     :u5, 2026-12-14, 3d
    DBA 更新 ADS 视图 (透传 OrderLineTag1/2 与新维表)   :crit, u6, after u5, 2d
    落地 1 月跨年调度修复与 LOAD_TIME 7天清理策略       :u7, 2026-12-15, 2d

    section 第3-4周：ETL 与 Node.js 切片联动联调
    打通 同步完成 -> HANA ETL -> Node Parquet 预热回调  :u8, 2026-12-21, 3d
    上游脏数据每日巡检告警上线与明文密码重置            :u9, 2026-12-24, 2d

    section 第5周：全链路 UAT 对账与双轨并行
    三方黄金基准对账 (CSV vs HANA vs Web看板 <= 0.01)   :crit, u10, 2027-01-04, 3d
    双轨并行验收与正式割接签字                          :milestone, u11, after u10, 4d
```

---

## 7. 三方评审签字确认表（启动前逐项关闭）

| 确认项编号 | 待确认问题 | 责任方 | 确认结果 / 决议 | 状态 |
| :---: | :--- | :--- | :--- | :---: |
| **CHK-01** | `Authorization` 与 `TABACCESS` 权限表初始来源（QVW 导出入库 vs AD/CRM 同步）及成本列可见角色清单 | 客户 IT + Node.js | | `[ ] 待确认` |
| **CHK-02** | `MANWAHCRM` 当前已入库发票真实年份范围（是否已含 2018–2026 全量及 2008–2017 历史归档） | Java + DBA | | `[ ] 待核验` |
| **CHK-03** | `MANWAHCRM` 3 张 Excel 同步表是否已落地并锁死 `List` / `FiscalDate` 页签；若 Java 无排期是否启用 Node.js Plan B 接管 | Java + PM | | `[ ] 待拍板` |
| **CHK-04** | `FFI-510` 与 `SMI-238` 重复映射中，生效业务员为 `Doug Parr` 还是 `Michael Womack` | 销售业务负责人 | | `[ ] 待仲裁` |
| **CHK-05** | `Cover Type Sub Cat`、`Product SubType`（SMI 域）、`Collection`/`GroupCollection` 的上游源表或切分口径 | 客户 IT + 数据分析师 | | `[ ] 待确认` |
| **CHK-06** | `Seats`（`Ship Seats` / `Open Seats`）是否 100% 等价于 `QTY * ITEM_VOLUME` | 数据分析师 + 业务 | | `[ ] 待确认` |
| **CHK-07** | 补齐 `Sales Analysis` 中 `Best Sellers` / `Best Sellers - Graph` / `Sales by Year/Qtr` 及 `How To` 截图或口径 | 设计师 / 业务 | | `[ ] 待补齐` |
| **CHK-08** | 确认前端与 Node.js 工程路线：前端是否直接复用仓库 `Vite+React+TS+Tailwind`、网关选 `NestJS+Fastify` 还是纯 `Fastify` | 前端/Node 负责人 + PM | | `[ ] 待拍板` |
