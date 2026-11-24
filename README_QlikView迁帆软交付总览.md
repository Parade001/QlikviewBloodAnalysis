# QlikView 平替迁移至帆软（FineReport）—— 四角色全景交付总览

> **项目背景**：Southern Motion Inc. (`SMI`) & Fusion Furniture Inc. (`FFI`) 双公司销售与在手订单 BI 分析系统，从遗留 **QlikView (`Southern Motion v3.qvw`)** 平滑迁移至 **SAP HANA 2.0 / HANA Cloud 列存数仓 + 帆软（FineReport）** 架构。  
> **数据快照基准**：基于当前仓库 `0831_Origin_Qlikview_Qvw(面向开发)`（数据截至 `2026-08-29`）、根目录 6 套 QVD/QVW 抽取脚本及全部 `SMI_Qlikview_Map` 物理血缘图全量逆向分析而成。

---

## 一、交付物目录导航（按 4 大核心角色）

本项目在仓库根目录按 **4 个专业角色** 拆分为完整可落地的 Markdown 交付体系，实现 **“管理可把控、架构可落地、开发标准化、数据可对平”**：

| 角色目录 | 核心职责定位 | 交付文档清单 | 核心受众 |
| :--- | :--- | :--- | :--- |
| **`/（根目录治理）`** | 全量/增量源策略与 HANA 加载机制审计、3 份新增 P0 XLS 双轨建表评估、提交审核差异台账 | 1. [README_P0手工表与数据加载策略全景分析.md](./README_P0手工表与数据加载策略全景分析.md)<br>2. [审核差异.md](./审核差异.md)（由 [`/skills/code-view/SKILL.md`](./skills/code-view/SKILL.md) 强制驱动） | 全体角色、代码/SQL 人工复核人 |
| **`/01_项目经理/`** | 迁移可行性评估、剩余待补清单、WBS排期、风险治理、端到端逆向推理与切换验收 | 1. [01_迁移评估与立项方案.md](./01_项目经理/01_迁移评估与立项方案.md)<br>2. [02_完整业务与技术迁移推理图.md](./01_项目经理/02_完整业务与技术迁移推理图.md) | 管理层、PMO、客户IT负责人 |
| **`/02_DBA架构师/`** | 直连 `MANWAHCRM` 14 表架构、列存与 NSE 分层、物理 ER 图、可执行 HANA SQLScript 与帆软宽表 SQL | 1. [01_总体迁移架构图与数仓分层设计.md](./02_DBA架构师/01_总体迁移架构图与数仓分层设计.md)<br>2. [02_完整ER图与QVW血缘表关系图.md](./02_DBA架构师/02_完整ER图与QVW血缘表关系图.md)<br>3. [03_数仓建表DDL与帆软宽表查询SQL交付包.md](./02_DBA架构师/03_数仓建表DDL与帆软宽表查询SQL交付包.md) | HANA DBA、数据仓库架构师、ETL工程师 |
| **`/03_高级程序员/`** | 帆软直连 HANA 标准开发手册、**完整 6 套 `.cpt` 模板 + 空白 HANA 连接配置**、QlikView 转 HANA SQLScript 与编排指南 | 1. [01_帆软标准模板化开发手册.md](./03_高级程序员/01_帆软标准模板化开发手册.md)<br>2. [02_QlikView脚本转SQL与ETL落地开发指南.md](./03_高级程序员/02_QlikView脚本转SQL与ETL落地开发指南.md)<br>3. [帆软CPT报表工程包（6套CPT + 空白HANA配置）](./03_高级程序员/帆软CPT报表工程包/README_CPT部署与HANA连接填入指南.md) | 帆软报表开发工程师、Java后端/ETL开发 |
| **`/04_数据分析师/`** | SMI/FFI 双公司家具制造业务手册、全量指标口径字典、全量字段映射表、真实数据黄金对账基准与 HANA UAT 脚本 | 1. [01_家具制造业务手册与指标口径说明书.md](./04_数据分析师/01_家具制造业务手册与指标口径说明书.md)<br>2. [02_全量字段映射字典与黄金对账验收手册.md](./04_数据分析师/02_全量字段映射字典与黄金对账验收手册.md) | 业务分析师、财务对账、QA验收团队 |

---

## 二、核心逆向审计发现（一页纸速览）

通过对仓库全量脚本（`factsInvoices`、`factsInvoices_FFI`、`dimCalendar`、`dimCustomer`、`dimSalesReps`、`factOpenOrders`）、XML 布局对象、8 张 `SMI_Qlikview_Map` 架构截图以及 16 份真实业务 CSV 与 3 份 P0 手工 Excel 的深度剖析，发现以下 **6 个决定迁移成败的关键事实**：

1. **前端展示层完整结构已锁定（源自 `Full_map.png`）**：  
   原 QlikView 终端应用 `Southern Motion v3.qvw` 采用 **LinkTable（中央桥接表）+ 双事实表 + 8 张维度表 + 权限/动态看板孤岛表** 共 13 张逻辑表；通过 `TABACCESS` 表确认前端精确包含 **4 大业务页签**：`SALES`、`FISCALSALES`、`OPENORDERS`、`INVOICESEARCH`，并附带自助分析切换器（`MetricsOptions` / `AdhocDimensions`）与行级数据权限（`Authorization` -> `Customers.AuthID`）。
2. **发票抬头与明细 `Outer Join` 导致 5.87x ~ 9.78x 金额扇出陷阱（已实测验证）**：  
   原脚本 `factsInvoices` 与 `factsInvoices_FFI` 将 `InvoiceHeader` 与 `InvoiceDetail` 按 `(InvoiceNo, OrderNo)` 直接 `Outer Join` 拼成一张表。实测 2022–2026 年 FFI 真实数据：若在帆软中直接 `SUM(InvHdrNetSales)`，2022 年会从真实 `$100,425,154.38` 虚增至 `$982,207,895.82`（**9.78 倍**），2026 年从 `$41,169,219.73` 虚增至 `$262,315,208.99`（**6.37 倍**）。**解法**：在 SAP HANA 中严格拆分为 `DW.FACT_INVOICE_HEADER`（发票粒度）与 `DW.FACT_INVOICE_DETAIL`（行粒度，均启用 `COLUMN TABLE` + 按年 `RANGE` 分区与历史冷数据 NSE `PAGE LOADABLE`），分别向帆软暴露独立宽表视图 `ADS.V_FR_*`。
3. **抬头净销售额（`InvHdrNetSales`）与明细净销售额（`NetSaleAmt`）存在真实业务差异（已对平至 `$0.00`）**：  
   以 2026 年 FFI 为例，抬头总净额 `$41,169,219.73` 比明细净额 `$40,282,715.86` 高出 `$886,503.87`：精确拆解为 **明细订单折扣 `OrderDiscountAmt`（`$485,182.68`，抬头未扣减）+ 抬头与明细毛额差（`$401,321.19`，非库存行/杂项调整）**，残差为 `$0.00`。另存在 111 笔 `$0.00` 无明细孤儿抬头单。
4. **`FFI_Style.csv` 主键存在严重一对多重复（689 个 Style 重复高达 13 次）**：  
   同一款号（如 `100 BARCLAY COSMO | NONE | NA`）归属多达 13 个 `StyleGroup`（含大量 `XXX` 开头停产系列），直接 `LEFT JOIN` 会导致报表销售额翻倍！数仓必须去重生成唯一 `DW.DIM_PRODUCT` 并拆出桥接表 `DW.BRIDGE_PRODUCT_STYLE_GROUP`。
5. **源数据中存在 4 类隐蔽脏数据必须在 HANA ETL 层拦截**：
   - `OpenOrders.csv`（SMI）存在 **`2066-03-02`** 异常未来订单日期（两位年份解析陷阱），HANA `TO_DATE` 遇非法日期会直接抛错，须通过 `DW.FN_SAFE_DATE_MDY`（`LIKE_REGEXPR`）+ `SERIES_GENERATE_DATE` 彻底免疫。
   - `OpenOrders.csv` 中 `OrderCode` 存在大小写混用（`'QS'` 815 行 vs `'qs'` 584 行，合计 1,399 行恰好对应 `STKOO='Stk'`），以及 16 组 `(OrderNo, OrderLineNo)` 按不同排产日期拆成多行。
   - `FFI_OpenOrders.csv` 存在 20 行 **`QtyScheduled < 0`** 异常（疑似 ERP 公式 `QtyOpen - QtyComplete` 超产所致）。
   - 源 CSV 存在列名拼写不一致：`COnfigList`（大写 O）、`CustDiscAmt`（缩写）、`CommisionAmt`（少一个 s）。
6. **最新进展：`MANWAHCRM` 14 张核心 ERP 源表就绪 + 3 份 P0 手工 Excel 已补齐入库待评审改造**：  
   `MANWAHCRM` 已包含全部 14 张 ERP 物理表，且 **3 份手工维护 Excel（`FiscalCalendar.xls` 7,030 行、`SalesManagers.xls` 9 行、`SalesManagers_SalesReps.xls` 125 行）已补齐至仓库**，整体资产完备度提升至 **~90%**。实测审计发现 3 份 `.xls` 含 **2 组重复主键（`FFI-510`/`SMI-238`）、FY2026 切换 4 月 1 日财年及 `Q1`/`FQ1` 格式冲突**，已在 [README_P0手工表与数据加载策略全景分析.md](./README_P0手工表与数据加载策略全景分析.md) 给出完整的 **14→17 表双轨兼容 SQL 改造草案**（暂未改动现行 `00~05*.sql` 生产基线）。剩余仅需补齐权限源表、核验 2023 FFI 明细与历史 QVD 及前端基准截图，详见 [01_迁移评估与立项方案.md](./01_项目经理/01_迁移评估与立项方案.md) 第三章。

---

## 三、团队协同执行顺序（Recommended Reading & Execution Order）

```mermaid
flowchart LR
    A[1. Java 后端已就绪<br/>MANWAHCRM 14张贴源表] --> B[2. HANA DBA架构师<br/>建 ODS.V_SRC_* 适配视图 & DW/ADS DDL]
    B --> C[3. 数据分析师<br/>运行 UAT-00~05 对账SQL & 锁定黄金基准]
    C --> D[4. 高级程序员<br/>导入6套CPT模板 & 填入空白HANA连接串]
    D --> E[5. 联合并行期<br/>与QlikView双轨核对30天 -> 正式割接下线]
```

> **安全红线声明**：原仓库 `0831_Origin_Qlikview_Qvw(面向开发)/账户IP路径相关.md` 包含内网服务器明文凭据。本交付体系所有文档均已做**脱敏处理**（仅保留拓扑 IP 与路径规范，严禁复制明文密码），生产环境请通过运维凭据库（Vault/Secrets Manager）注入连接串。
