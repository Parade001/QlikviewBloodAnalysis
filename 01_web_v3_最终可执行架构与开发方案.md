# SMI & FFI Web 端销售与在手订单看板系统——最终可执行架构与开发方案（v3.0 纠偏定稿版）

> **文档版本**：v3.0（纠偏定稿版 — 替代 v2.0 `01_web (1).md`）  
> **架构定型**：**Vite + React + TypeScript + Tailwind CSS（AntV S2 + AG Grid + ECharts 5+ + DuckDB-Wasm）** + **轻量 Fastify 5（TypeScript）+ Nginx** 直连 **SAP HANA**  
> **核心定位**：零帆软依赖、零 Java 看板接口依赖、100% 复用 HANA 权威数仓（`ADS.V_FR_*` + `SEC.*`）、两期 8 周可控落地（第 5 周 MVP 上线查数，第 8 周全量 1:1 齐平 QlikView）  
> **审计基准**：仓库最新 `00~05*.sql`（17 张 `ODS.V_SRC_*` 视图、6 张 `ADS.V_FR_*` 宽表视图、已含 1 月跨年回溯的 `DW.SP_RUN_DAILY_ETL`）、`设计师/` 全部 14 张 QlikView 原稿截图及 `02_java_qlikview.md` 上游缺口清单

---

## 0. v3.0 相对 v2.0 的 5 项核心纠偏摘要

在审校 v2.0 方案并与仓库最新 `01_ODS` / `03_DW` / `04_ADS` SQL 逐行核对后，v3.0 彻底修正了以下 **5 处会导致开工返工或上线风险的架构漏洞**：

| 序号 | v2.0 原方案隐患 | v3.0 纠偏后的落地方案 |
| :---: | :--- | :--- |
| **1** | **主数据在线维护与现行 SQL 断链**：仓库最新 `03_DW` 已改为只读 `ODS.V_SRC_*`（即 `MANWAHCRM.*`），不再读 `ODS.EXCEL_*`，Web 端写表无法生效或次日被覆盖 | 在 Week 1 新增 **`06_WebBI_Delta_Patch.sql`**，补齐 3 个双轨优先视图 **`ODS.V_MERGED_*`**（Web 在线维护 `ODS.EXCEL_*` 优先级 1 > `MANWAHCRM` 自动同步优先级 2），实现安全双轨覆盖 |
| **2** | **Parquet 按用户全排列预热冗余 + 成本列泄露风险**：50–100 名业务员凌晨全量预热会生成大量切片，且前端隐藏成本列极不安全 | 改为 **「T+1 预热 1 份私有全量主 Parquet + 用户首次请求 30–120ms 按需（Lazy）服务端裁剪并落盘缓存」**；普通业务员在 DuckDB SQL 投影层**物理剔除成本/毛利列**，浏览器零接触敏感字段 |
| **3** | **中间件与框架过重**：9 个只读/轻配置接口引入完整 NestJS + Redis + 异步队列，小团队运维负担重 | 首选 **纯 Fastify 5 + TypeScript + `lru-cache` + 本地磁盘切片/任务状态持久化（复用 HANA 表）**，零 Redis / 零 MQ 依赖，1 人 3 天即可跑通网关骨架 |
| **4** | **5 周全量交付过于乐观**：7 大页签 + 14 张图 + 绿白灰关联 + S2 交叉展开 + GridStack + My Reports 叠加 P0/P1 缺口，5 周难以高质量收口 | 调整为 **两期 8 周务实排期**：**一期 MVP（W1–W5）** 交付核心查数、绿白灰、发票双表、在手订单与财务对账上线；**二期增强（W6–W8）** 补齐 `Placements`、`My Reports` 拖拽透视、GridStack 布局与主数据后台 |
| **5** | **浏览器 WASM 兼容性与上游状态对齐**：未交代 `SharedArrayBuffer` 跨域头（COOP/COEP）对企业 SSO 的冲击；且现行 `03_DW` 已自带 1 月跨年重跑逻辑 | 默认采用 **单线程 DuckDB-Wasm（`duckdb-eh.wasm`）** 免疫企业内网 SSO/iframe 兼容问题；上游只补“往年补录 `LOAD_TIME` 水位线巡检 + 刷新 Node 切片回调”与 17 表实表列名逐字核验 |

---

## 1. 架构定型、职责边界与不可逾越的红线

### 1.1 三方职责边界（免 Java 看板接口 + 去 Java 兜底）

| 角色 / 系统 | 核心职责 | 明确不做什么 |
| :--- | :--- | :--- |
| **Java 同步侧** | 仅负责维护 T+1 CSV / 3 份 Excel 同步入 `MANWAHCRM`（17 张表 + 缺失维表），完成后调用 `CALL DW.SP_RUN_DAILY_ETL(...)` 并通知 Node 刷新切片 | **零前端 API、零报表查询、零 Excel 导出、零填报界面开发** |
| **SAP HANA 数仓** | 承载 `MANWAHCRM` → `ODS.V_SRC_*` / `V_MERGED_*` → `DW` → `SEC` → `ADS.V_FR_*` 权威计算与防扇出/去重/脏数据拦截 | 不向浏览器暴露端口，不按用户建 HANA 账号 |
| **Node.js (Fastify) + Nginx + Web 前端** | 承接 SSO/JWT 鉴权、行级权限与成本列物理裁剪、Lazy Parquet 切片生成、Nginx 零拷贝下发、大跨度/发票实时查询、流式导出、书签/布局与主数据后台 | **绝不重洗原始 CSV**（所有口径以 `ADS.V_FR_*` 为唯一真相源） |
| **Plan B（去 Java 兜底）** | 若启动第 1 周内 Java 无法排期补齐 3 份 Excel 或缺失维表同步，在 Fastify 内启用轻量 `CsvSyncJob`（`@sap/hana-client` `execBatch`）直接写入 `MANWAHCRM` 并调用 `SP_RUN_DAILY_ETL` | 依然完整保留 HANA 数仓，不绕过 `DW`/`ADS` |

### 1.2 五条工程红线（Review 必查）
1. **浏览器绝不直连 HANA**：仅允许内网 Fastify 通过环境变量/Vault 注入的两个受控池访问——**只读池**（仅授 `ADS.*` / `SEC.*` `SELECT`）与**受控写池**（仅授 `ODS.EXCEL_*`、`WEB_BI.*` 读写及 `DW.SP_*` 执行）。
2. **权限与脱敏必须在服务端完成**：行级过滤（`ADS.V_FR_AUTH_USER_SCOPE`）与成本列裁剪（`CAN_VIEW_COST = 0`）均在 Fastify / DuckDB 服务端裁剪阶段硬执行，前端只做 UI 适配，绝不把成本数据传给无权用户的浏览器。
3. **严禁跨粒度直接 JOIN**：抬头金额（`InvHdrNetSales`、运费、燃油附加费）只查 `V_FR_SALES_INVOICE_HEADER`；商品行明细与毛利只查 `V_FR_SALES_LINE_DETAIL`；`Ship + Open` 合并必须先各自按公共维度 `GROUP BY` 再 `FULL OUTER JOIN`。
4. **比率指标严禁对明细求均值**：`AUP`、`% of $`、`Gross Margin %` 必须在聚合后计算 `SUM(分子) / NULLIF(SUM(分母), 0)`。
5. **不引入重型 3D/过重框架**：主体看板坚持 2D Canvas/SVG 专业库（AntV S2 + AG Grid + ECharts 5+），保障低配办公机流畅渲染与高密度表格文字锐利度。

---

## 2. 总体系统架构与双模式查询引擎

### 2.1 端到端系统拓扑图（v3.0 修正版）

```mermaid
flowchart TB
    subgraph Browser["浏览器前端 (Vite + React + TS + Tailwind)"]
        Shell["全局外壳 (TopToolbar / 7 Tabs / LeftFilterRail)"]
        Views["可视化视图 (AntV S2 / AG Grid / ECharts 5+ / Phase2 GridStack)"]
        Store["SelectionStore (include / exclude / locked / history / AbortController)"]
        Wasm["DuckDB-Wasm Worker (duckdb-eh 单线程兼容版 · 15-40ms 批量关联)"]
        Shell & Views <--> Store
        Store <--> Wasm
    end

    subgraph Edge["Nginx 边缘层"]
        Static["静态资源托管 (Vite dist + Brotli/Gzip)"]
        Proxy["HTTPS + /api/v1/bi/* 反向代理"]
        XAccel["internal /internal-parquet/ 零拷贝只读分发"]
    end

    subgraph FastifyBI["轻量 Node.js BI 网关 (Fastify 5 + TypeScript · 零 Redis/MQ)"]
        Auth["JwtAuthHook + TabAccess & CostPolicy 拦截器"]
        QB["QueryBuilder (字段白名单 + 参数化 SQL + Ship/Open CTE)"]
        Slice["LazySliceEngine (@duckdb/node-api · 主切片预热 + 按需裁剪锁)"]
        Export["StreamExport (exceljs WorkbookWriter 流式导出 + 脱敏)"]
        Master["MasterData & Workspace (书签/布局/主数据写 ODS.EXCEL_*)"]
        Watcher["ETL Watermark Watcher (轮询 ETL_AUDIT_LOG + 接收刷新回调)"]
    end

    subgraph Storage["本机 NVMe 切片缓存盘"]
        MasterDisk["/var/lib/bi-slices/master/{batchId}/ (Nginx 不可见 · 仅1份全量主切片)"]
        UserDisk["/var/lib/bi-slices/user/{batchId}/{scopeHash}_{cost}/ (Nginx internal 可读)"]
    end

    subgraph HANA["SAP HANA 2.0 / Cloud"]
        ADS["6 张 ADS.V_FR_* 宽表视图 + SEC.* 权限表"]
        Delta["06_WebBI_Delta_Patch: ODS.V_MERGED_* + WEB_BI.* 配置表"]
        DW["DW.SP_RUN_DAILY_ETL / SP_BUILD_DIM_CALENDAR / SP_LOAD_DIM_SALES_REP"]
    end

    Browser -->|HTTPS| Static & Proxy
    Proxy --> Auth
    Auth --> QB & Slice & Export & Master
    Watcher -->|检测 SP_RUN_DAILY_ETL_DONE| HANA
    Watcher -->|T+1 生成 1 份主 Parquet| MasterDisk
    Slice -->|Cache Miss: 30-120ms 裁剪+去成本列| MasterDisk
    Slice -->|原子写盘| UserDisk
    Slice -.响应头 X-Accel-Redirect.-> XAccel
    XAccel -->|零拷贝流式读取| UserDisk
    XAccel -->|下发用户专属切片| Wasm
    QB & Export -->|"@sap/hana-client 只读池"| ADS
    Master -->|"@sap/hana-client 写池"| Delta & DW
```

### 2.2 双模式自适应查询路由（Mode A + Mode B）

| 查询模式 | 触发边界与适用页签 | 核心执行路径 | 性能目标 |
| :--- | :--- | :--- | :--- |
| **模式 A：Lazy Parquet + DuckDB-Wasm（主力交互模式）** | `Selections`、`Sales`、`Fiscal Sales`、`Open Orders`、`My Reports`；**当前筛选年份完全落在近 3 个自然年/财年窗口内**（实测约 18–25 万明细行 + 2.2 万在手行，全量压缩后仅 ~6–9 MB） | Fastify 校验权限 → 按 `(scopeHash, canViewCost, batchId)` 命中或 30–120ms 裁剪生成专属 Parquet → `X-Accel-Redirect` 下发 → 浏览器 DuckDB-Wasm 本地 SQL 执行 | 首次进页 **1.5–2.5 s**；后续所有点击、`NOT` 反选、8 视图切换 **15–45 ms** |
| **模式 B：Fastify 直连 HANA 实时查询（穿透/全历史模式）** | ① `Invoice Search`（任意单号/PO/收货人全局模糊检索）；<br>② 用户在时间筛选器中勾选 **超过 3 年窗口的历史年份**（如 2018–2023 全 9 年 `Sales Over Time`） | 前端发送结构化 Filter JSON → Fastify `QueryBuilder` 校验白名单并自动拼接 `INNER JOIN ADS.V_FR_AUTH_USER_SCOPE` → HANA 列存计算 + Fastify `lru-cache`（Key 含 `batchId` + `scopeHash`）缓存 | 发票精准查单 **< 500 ms**；跨 9 年聚合 **1.0–2.5 s** |

### 2.3 Lazy Parquet 切片引擎详细工作流（彻底解决预热爆炸与脱敏漏洞）

1. **每日凌晨 1 次主切片预热（仅 3 个文件，耗时 ~10–20 秒）**：
   - `Watcher` 每 2 分钟轮询 `DW.ETL_AUDIT_LOG` 最新一条 `STEP_NAME = 'SP_RUN_DAILY_ETL_DONE'` 的 `LOG_ID`（作为 `batchId`），或接收 Java/DBA 的 `POST /internal/refresh-slices` 回调。
   - 发现新 `batchId` 后，用 `@sap/hana-client` 流式导出近 3 年明细、抬头与最新在手订单，通过 `@duckdb/node-api` 写入私有目录 `/var/lib/bi-slices/master/{batchId}/`（ZSTD 压缩）：
     - `sales_line_3y.parquet`
     - `sales_hdr_3y.parquet`
     - `open_orders.parquet`
   - 同步清空进程内 `lru-cache`，并异步清理 2 个批次之前的旧切片目录。
2. **用户按需裁剪（Lazy Compile + 并发防击穿锁）**：
   - 用户登录或刷新时，Fastify 查询 `ADS.V_FR_AUTH_USER_SCOPE` 得到客户集合并计算 `scopeHash = sha256(sortedCustomerKeys).slice(0, 16)`（高管 `AUTH_SCOPE_TYPE='ALL'` 统一复用 `scopeHash = 'ALL'`），同时读取 `canViewCost`（`1` 或 `0`）。
   - 目标文件路径：`/var/lib/bi-slices/user/{batchId}/{scopeHash}_c{canViewCost}/{dataset}.parquet`。
   - **命中缓存**：直接返回 `X-Accel-Redirect`；
   - **未命中缓存**：通过内存 `Map<string, Promise<void>>` 合并同一用户的并发请求，由 `@duckdb/node-api` 对私有主 Parquet 执行裁剪：
     ```sql
     -- 示例：当 canViewCost = 0 时，直接在 SELECT 列表物理移除成本与毛利列！
     COPY (
       SELECT
         COMPANY_CODE, INVOICE_YEAR, INVOICE_DATE, CALENDAR_YEAR, CALENDAR_QUARTER,
         CALENDAR_MONTH, FISCAL_YEAR, FISCAL_QUARTER, FISCAL_PERIOD,
         CUSTOMER_KEY, CUSTOMER_CODE, CUSTOMER_NAME, CUSTOMER_NAME_NUMBER, CUSTOMER_GROUP_SFI,
         SALES_REP_KEY, SALES_REP_NAME, SALES_MANAGER_ID, SALES_MANAGER_NAME,
         INVOICE_NO, ORDER_NO, STYLE, STYLE_GROUP, PRODUCT_TYPE_L1, PRODUCT_TYPE_L2,
         COVER_TYPE_ID, COVER_TYPE_NAME, CONFIG_LIST, COVERS,
         POWER_FLAG, POWER_PLUS_FLAG, POWER_MEMORY_FLAG, SWIVEL_FLAG, SOCOZI_FLAG, LUMBAR_FLAG,
         QTY_SHIPPED, GROSS_SALES, CUST_DISCOUNT_AMT, ORDER_DISCOUNT_AMT, NET_SALE_AMT,
         SHIPPED_ITEM_VOLUME, IS_CREDIT_MEMO, IS_ZERO_DOLLAR_LINE
         -- 注意：MATERIAL_COST / LABOR_COST / OTHER_COST / SGA_COST / TOTAL_COST / GROSS_MARGIN_AMT 已物理剔除
       FROM read_parquet('/var/lib/bi-slices/master/{batchId}/sales_line_3y.parquet')
       WHERE CUSTOMER_KEY IN (SELECT CUSTOMER_KEY FROM allowed_customers)
     ) TO '/var/lib/bi-slices/user/{batchId}/{scopeHash}_c0/sales_line_3y.parquet.tmp'
       (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 100000);
     ```
   - 写完后 `fs.rename` 原子替换为正式文件名，再通过 Nginx `X-Accel-Redirect` 零拷贝流式下发。

---

## 3. SAP HANA 增量补丁规范（`06_WebBI_Delta_Patch.sql`，Week 1 执行）

仓库现行 `00~05*.sql` 已完成 17 张 `ODS.V_SRC_*` 视图、6 张 `ADS.V_FR_*` 宽表、1 月跨年回溯与 `Q1~Q4` 统一。为了 100% 支撑本 Web 架构（尤其修复主数据在线维护断链与字段透传），仅需在 Week 1 追加一份增量补丁脚本 **`06_WebBI_Delta_Patch.sql`**：

### 3.1 补丁包含的 4 项最小变更

| 补丁项 | 涉及对象 | 变更内容与目的 |
| :---: | :--- | :--- |
| **PATCH-01** | `ODS.V_MERGED_FISCAL_CALENDAR`<br>`ODS.V_MERGED_SALES_MANAGERS`<br>`ODS.V_MERGED_SALES_MANAGERS_REPS` | **修复主数据维护断链**：合并 `ODS.EXCEL_*`（Web 在线维护，优先级 1）与 `ODS.V_SRC_*`（`MANWAHCRM` 自动同步，优先级 2），保留 `UPDATED_BY`/`UPDATED_AT` 审计列；同步修改 `DW.SP_BUILD_DIM_CALENDAR` 与 `DW.SP_LOAD_DIM_SALES_REP` 改为读取这 3 个合并视图。*（注：若客户拍板完全禁用 Web 填报、只改源 Excel，可跳过此项并将前端主数据页设为只读）* |
| **PATCH-02** | `DW.FACT_OPEN_ORDERS`<br>`ADS.V_FR_OPEN_ORDERS_DETAIL` | 补充透传源表已有的 **`ORDER_LINE_TAG1`**、**`ORDER_LINE_TAG2`** 字段，满足 `Openorder-(no totals).png` 最右两列展示 |
| **PATCH-03** | `SEC.USER_ROLE_POLICY`<br>`WEB_BI.USER_BOOKMARK`<br>`WEB_BI.USER_LAYOUT` | 新增 3 张轻量配置表：① 细粒度功能权限表（`CAN_VIEW_COST`、`CAN_EXPORT_RAW`、`CAN_EDIT_MASTER_DATA`）；② 用户筛选书签表（JSON 存 `SelectionState`）；③ Phase 2 布局配置表（JSON 存 GridStack 坐标） |
| **PATCH-04** | `ADS.V_FR_SALES_LINE_DETAIL`<br>`ADS.V_FR_OPEN_ORDERS_DETAIL` | 预留 `COVER_SUB_TYPE`、`PRODUCT_SUB_TYPE`、`COLLECTION_NAME` 三个输出列（在 `GAP-01~03` 源表到位前默认返回 `COALESCE(..., 'Unmapped')`），确保前端代码无需因上游维表延期而返工 |

### 3.2 `WEB_BI` 与 `SEC` 新增表 DDL 草案

```sql
-- 1) 细粒度功能权限与成本列可见控制（与 SEC.USER_CUSTOMER_AUTH / USER_TAB_ACCESS 并列）
CREATE COLUMN TABLE "SEC"."USER_ROLE_POLICY" (
    "FINE_USERNAME"        NVARCHAR(100) NOT NULL,
    "CAN_VIEW_COST"        TINYINT       DEFAULT 0 NOT NULL, -- 1=财务/高管可见成本与毛利; 0=普通业务员物理裁剪
    "CAN_EXPORT_RAW"       TINYINT       DEFAULT 1 NOT NULL, -- 1=允许导出明细 Excel/CSV
    "CAN_EDIT_MASTER_DATA" TINYINT       DEFAULT 0 NOT NULL, -- 1=允许在线维护财年/销售经理映射
    "UPDATED_BY"           NVARCHAR(100),
    "UPDATED_AT"           TIMESTAMP     DEFAULT CURRENT_UTCTIMESTAMP,
    PRIMARY KEY ("FINE_USERNAME")
) PAGE LOADABLE;

-- 2) 用户筛选书签表（替代 QlikView Bookmarks）
CREATE COLUMN TABLE "WEB_BI"."USER_BOOKMARK" (
    "BOOKMARK_ID"     NVARCHAR(64)  NOT NULL,
    "FINE_USERNAME"   NVARCHAR(100) NOT NULL,
    "BOOKMARK_NAME"   NVARCHAR(120) NOT NULL,
    "IS_SHARED"       TINYINT       DEFAULT 0 NOT NULL,
    "STATE_JSON"      NCLOB         NOT NULL,
    "CREATED_AT"      TIMESTAMP     DEFAULT CURRENT_UTCTIMESTAMP,
    "UPDATED_AT"      TIMESTAMP     DEFAULT CURRENT_UTCTIMESTAMP,
    PRIMARY KEY ("BOOKMARK_ID")
) PAGE LOADABLE;

-- 3) 用户看板拖拽布局表（Phase 2 GridStack 持久化）
CREATE COLUMN TABLE "WEB_BI"."USER_LAYOUT" (
    "FINE_USERNAME"   NVARCHAR(100) NOT NULL,
    "SHEET_ID"        NVARCHAR(50)  NOT NULL,
    "LAYOUT_JSON"     NCLOB         NOT NULL,
    "UPDATED_AT"      TIMESTAMP     DEFAULT CURRENT_UTCTIMESTAMP,
    PRIMARY KEY ("FINE_USERNAME", "SHEET_ID")
) PAGE LOADABLE;
```

---

## 4. 轻量 Node.js（Fastify 5）+ Nginx 网关设计

### 4.1 精简可靠的工程结构（零 Redis / 零 MQ）

```text
bi-gateway-fastify/
├── src/
│   ├── server.ts                  # Fastify 5 启动入口、Helmet/CORS、优雅停机、错误统一映射
│   ├── config/
│   │   └── env.ts                 # Zod 校验环境变量 (HANA_HOST/PORT/RO_USER/RW_USER/JWT_SECRET/SLICE_DIR)
│   ├── plugins/
│   │   ├── hanaPool.ts            # @sap/hana-client 双连接池 (readPool + writePool) + 15s 查询超时熔断
│   │   └── authGuard.ts           # JWT/SSO 鉴权钩子，挂载 req.user = { username, scopeHash, canViewCost, tabs }
│   ├── services/
│   │   ├── queryBuilder.ts        # 严格字段白名单防注入、参数化绑定、跨表 Ship+Open CTE 生成器
│   │   ├── lazySliceService.ts    # T+1 主切片预热 + 按需裁剪并发锁 + 物理去成本列 + 旧批次清理
│   │   ├── etlWatcher.ts          # 轮询 DW.ETL_AUDIT_LOG + 历史年份 MAX(LOAD_TIME) 变动巡检
│   │   └── streamExportService.ts # exceljs 流式 WorkbookWriter，直接流式响应或落盘临时文件防 OOM
│   └── routes/
│       ├── bootstrap.ts           # GET  /api/v1/bi/bootstrap
│       ├── slices.ts              # GET  /api/v1/bi/slices/manifest & /:dataset.parquet (X-Accel-Redirect)
│       ├── query.ts               # POST /api/v1/bi/query/aggregate & /associative
│       ├── invoices.ts            # POST /api/v1/bi/invoices/search & /lines
│       ├── export.ts              # POST /api/v1/bi/export/stream (小/中表直出) & /async (十万行异步)
│       ├── workspace.ts           # CRUD /api/v1/bi/bookmarks & /layouts
│       ├── masterData.ts          # GET/PUT /api/v1/bi/master-data/:type (双轨覆盖 + 触发 DW 维表刷新)
│       └── internal.ts            # POST /internal/refresh-slices (仅限 127.0.0.1 / 内网 Token 回调)
└── nginx/
    └── bi-dashboard.conf
```

### 4.2 REST API 契约清单（统一前缀 `/api/v1/bi`）

| 接口路径 | 方法 | 核心职责与安全控制 |
| :--- | :---: | :--- |
| `/api/v1/bi/bootstrap` | `GET` | 返回用户可见页签（`TABACCESS`）、公司范围、`canViewCost` / `canEditMasterData`、当前 `batchId`/`etlDate`、基础维度字典、书签与布局 |
| `/api/v1/bi/slices/manifest` | `GET` | 返回当前 `batchId`、切片覆盖年份边界（如 `[2024, 2025, 2026]`）、各切片 `ETag` 与文件大小，前端据此决定缓存复用或重新拉取 |
| `/api/v1/bi/slices/:dataset.parquet` | `GET` | 校验 JWT + 生成/命中用户专属切片（物理去成本列）→ 返回 `X-Accel-Redirect: /internal-parquet/...` 由 Nginx 零拷贝下发 |
| `/api/v1/bi/query/aggregate` | `POST` | Mode B 实时聚合入口：接收 `{ dimensions, metrics, filters, shipAndOpen }`，严格经字段白名单转译为参数化 HANA SQL + `lru-cache` |
| `/api/v1/bi/query/associative` | `POST` | Mode B 绿-白-灰关联兜底（当所选年份超出 3 年切片窗口时调用）：单次 `UNION ALL` 批量返回可见维度的可选值集合 |
| `/api/v1/bi/invoices/search` | `POST` | `Invoice Search` 抬头分页检索（`V_FR_INVOICE_SEARCH`）+ 支持单号/PO/收货人/城市跨字段模糊查，强制绑定 `V_FR_AUTH_USER_SCOPE` |
| `/api/v1/bi/invoices/:company/:year/:invoiceNo/lines` | `GET` | 点击抬头行联动下表商品明细（`V_FR_SALES_LINE_DETAIL`），`canViewCost=0` 自动剔除成本字段 |
| `/api/v1/bi/export/stream` | `POST` | ≤ 5 万行直接通过 `exceljs` `WorkbookWriter` 边查边写 HTTP 流下载；> 5 万行自动转后台文件并轮询下载（上限 20 万行防滥用） |
| `/api/v1/bi/bookmarks` & `/layouts` | `GET/POST/DELETE` | 用户筛选书签（MVP）与 GridStack 布局（Phase 2）持久化至 `WEB_BI.*` |
| `/api/v1/bi/master-data/:type` | `GET/PUT` | 仅 `canEditMasterData=1` 可调：写入 `ODS.EXCEL_*` 覆写表并异步调用 `SP_BUILD_DIM_CALENDAR` / `SP_LOAD_DIM_SALES_REP` + 触发主切片重建 |

### 4.3 Nginx 生产级核心配置规范

```nginx
server {
    listen 443 ssl http2;
    server_name bi.southernmotion.local;

    # 1. 前端静态构建产物（复用 Vite dist）
    root /var/www/sm-ffi-bi/dist;
    index index.html;

    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    location / {
        try_files $uri $uri/ /index.html;
    }

    # 2. Fastify API 反向代理（注意：/internal/ 仅内网或回环可调，此处拒绝外网访问）
    location /api/v1/bi/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header Authorization $http_authorization;
        proxy_read_timeout 60s;
        proxy_buffering off; # 保障流式 Excel 导出即时吐流
    }

    # 3. 零拷贝 Parquet 内部下载通道（外部直接访问恒返回 404）
    location /internal-parquet/ {
        internal;
        alias /var/lib/bi-slices/user/;
        add_header Content-Type application/octet-stream;
        add_header Cache-Control "private, max-age=86400";
        sendfile on;
        tcp_nopush on;
    }
}
```

---

## 5. Web 前端技术栈与 QlikView 灵魂机制还原

### 5.1 前端选型（直接复用仓库现有底座，提效 35%+）

| 模块 | 选定技术 | 关键工程约束 |
| :--- | :--- | :--- |
| **应用骨架** | **复用现有 Vite + React 19 + TypeScript + Tailwind CSS** | 所有状态机（`SelectionStore`）与查询适配层（`QueryEngine`）放在纯 TS 的 `src/bi-core/` 中，与 UI 组件彻底解耦 |
| **多维透视与分层小计** | **AntV S2 (`@antv/s2`)** | Canvas 渲染：还原 `Customer/Style/Cover` 三层小计、`Rep Product Mix`、`Open Orders` 层次小计、`Placements` 列头 `+` 号展开 |
| **高频检索与动态选列** | **AG Grid Community** | 虚拟滚动 + 列序拖拽 + CSV 一键导出：`Invoice Search` 上下双表、`Open Orders (No Totals)`、`Top 10 Groups`、`My Reports` |
| **统计图表** | **Apache ECharts 5+** | 客户占比饼图（Top 15 + Others）、`Sales Over Time` 多年度折线图、`Best Sellers - Graph`，点击图元反向派发至 `SelectionStore` |
| **浏览器内存引擎** | **`@duckdb/duckdb-wasm`（默认单线程 `duckdb-eh.wasm`）** | 运行在独立 Web Worker 内；**默认不强依赖 `COOP/COEP` 响应头**，彻底规避企业 SSO 登录弹窗/iframe 失效问题；页面卸载或切换 `batchId` 时主动 `DROP TABLE` 释放内存 |
| **前端模糊搜索 & 拖拽** | **Fuse.js** + *(Phase 2)* **GridStack.js** / **SortableJS** | Fuse.js 驱动左侧 21 项折叠多选器与 `Customer Name` 列表框毫秒级过滤 |

### 5.2 QlikView 三大核心交互的工程化实现

1. **全局筛选状态机（`SelectionStore`）**：
   - 状态结构：`{ company: 'ALL'|'SMI'|'FFI', include: Record<Dim, string[]>, exclude: Record<Dim, string[]>, locked: Set<Dim>, activeSheet, activeSubView, cyclicDimIndex, history[], pointer }`。
   - **防竞态机制**：每次筛选变更生成递增 `querySeq` 并触发前一次 `AbortController.abort()`，保证快速连点下界面永远渲染最新一次状态。
2. **单次批量“绿-白-灰”关联引擎（Associative Engine）**：
   - **避免 N+1 查询**：绝不对 15 个可见筛选框逐个发 SQL，而是在 DuckDB Worker（或 Mode B 服务端）拼装 **1 条单次 `UNION ALL` 查询**，对每个可见维度 $D_i$ 施加“除 $D_i$ 自身外的筛选条件 $F_{-i}$”计算可选集合 $P_i$，单次耗时 **20–40 ms**。
   - **三色排序规则**：
     - **绿色（Selected，`#22C55E`）**：已选中，置顶；
     - **白色（Possible，`#FFFFFF`）**：属于 $P_i$ 且未选，居中；
     - **灰色（Excluded，`#D1D5DB`）**：不在 $P_i$ 中，**不隐藏、沉底**。
   - **点击灰色项的冲突自动解除**：
     - 若点击灰色值 $v \in D_i$，自动检测与 $v$ 冲突的其他维度；
     - 若冲突维度均**未锁定**：自动清空冲突的未锁定维度并选中 $v$（同时在状态栏给出一行轻提示“已自动清除冲突筛选：xxx”）；
     - 若存在**已锁定**的冲突维度：阻止切换并高亮闪烁该锁定图标提示用户先解锁。
3. **跨事实表零扇出聚合（`Ship + Open` 统一 CTE 模板）**：
   ```sql
   WITH SHIP_AGG AS (
     SELECT CUSTOMER_GROUP_SFI, STYLE, COVERS,
            SUM(NET_SALE_AMT)        AS SHIP_DOLLARS,
            SUM(QTY_SHIPPED)         AS SHIP_QTY,
            SUM(SHIPPED_ITEM_VOLUME) AS SHIP_SEATS
     FROM sales_line_3y
     WHERE /* 已应用公共维度与发票时间筛选 */
     GROUP BY 1, 2, 3
   ),
   OPEN_AGG AS (
     SELECT CUSTOMER_GROUP_SFI, STYLE, COVERS,
            SUM(OPEN_DOLLARS)        AS OPEN_DOLLARS,
            SUM(QTY_OPEN)            AS OPEN_QTY,
            SUM(ORDER_ITEM_VOLUME)   AS OPEN_SEATS
     FROM open_orders
     WHERE /* 仅应用公共维度筛选（客户/业务员/产品/面料），不受发票日期误杀 */
     GROUP BY 1, 2, 3
   )
   SELECT
     COALESCE(S.CUSTOMER_GROUP_SFI, O.CUSTOMER_GROUP_SFI) AS CUSTOMER_GROUP_SFI,
     COALESCE(S.STYLE, O.STYLE)                           AS STYLE,
     COALESCE(S.COVERS, O.COVERS)                         AS COVERS,
     COALESCE(S.SHIP_DOLLARS, 0)                          AS SHIP_DOLLARS,
     COALESCE(S.SHIP_QTY, 0)                              AS SHIP_QTY,
     COALESCE(S.SHIP_SEATS, 0)                            AS SHIP_SEATS,
     COALESCE(O.OPEN_DOLLARS, 0)                          AS OPEN_DOLLARS,
     COALESCE(O.OPEN_QTY, 0)                              AS OPEN_QTY,
     COALESCE(O.OPEN_SEATS, 0)                            AS OPEN_SEATS,
     CASE WHEN COALESCE(S.SHIP_QTY, 0) <> 0
          THEN S.SHIP_DOLLARS / S.SHIP_QTY ELSE 0 END     AS SHIP_AUP
   FROM SHIP_AGG S
   FULL OUTER JOIN OPEN_AGG O
     ON S.CUSTOMER_GROUP_SFI = O.CUSTOMER_GROUP_SFI
    AND S.STYLE = O.STYLE
    AND S.COVERS = O.COVERS;
   ```

---

## 6. 7 大页签 × 14 张 QlikView 原稿截图精确映射规范

公共外壳固定：顶部 36px 工具栏（`Clear` / `Back` / `Forward` / `Lock` / `Unlock` / `Bookmark` / 皮肤切换“经典红白 `#E60000` vs 现代商务浅色”）+ 7 页签导航条（按 `TABACCESS` 鉴权显隐）+ 左侧 236px 筛选栏（SMI/Fusion 动态 Logo、`Current Selections`、`Customer Name` Fuse.js 检索框、21 项 `Make Selections` 折叠多选器、`Locations` 省市筛选）。

| 页签 | 对应 `/设计师/` 原稿截图 | 所属分期 | 主工作区组件与数据映射 |
| :--- | :--- | :---: | :--- |
| **1. `How To`** | *(缺图，按内置指标字典实现)* | **一期 MVP** | 静态操作指南、绿-白-灰交互说明、`InvHdrNetSales` vs `NetSaleAmt` 口径说明 |
| **2. `Selections`** | `selections.png` | **一期 MVP** | 11 个平铺绿-白-灰列表框 + 13 项 `Options` 布尔选项（如 `Power`、`Swivel`、`SoCozi`、`Lumbar` 等） |
| **3. `Sales`（核心 5 视图）** | `Sales Analysis-default.png`<br>`Sales Analysis-Customer_style_cover.png`<br>`Sales Analysis-sales Over time.png`<br>`Sales Analysis-Rep Product Mix.png`<br>`Sales Analysis-Sales % by Cover Type.png`<br>`Sales Analysis-Top10 Groups.png` | **一期 MVP** | 顶部自然年/季/月切片 + 右侧总销/年度/年月矩阵；主容器切换：① `Sales Analysis`（ECharts Top15 饼图 + 汇总表）② `Customer/Style/Cover`（AntV S2 三层小计 + `Ship/Open` CTE）③ `Sales Over Time`（ECharts 多年度折线，跨 >3 年自动切 Mode B）④ `Rep Product Mix`（AntV S2 + AUP/Overall AUP）⑤ `Sales % by Cover Type` & `Top 10 Groups`（AG Grid） |
| **3b. `Sales`（复杂 3 视图）** | `Sales Analysis-placements.png`<br>`Sales Analysis period Comparison.png`<br>*(Best Sellers 2 子页待补口径)* | **二期增强** | ⑥ `Placements`（AntV S2 二维交叉表 + 列头 `+` 号展开 `Collection/GroupCollection`）⑦ `Period Comparison`（3 子 Tab 红绿条件色 + 循环维度切换器）⑧ `Best Sellers`（表 + ECharts 柱状图） |
| **4. `Fiscal Sales`** | `Fiscal Calendar - Sales Analysis.png` | **一期 MVP** | **100% 复用 `Sales` 视图组件**，仅将顶部时间轴切换为 `Fiscal Year / Fiscal Quarter (Q1–Q4) / Fiscal Period (01–12)`（精确兼容 FY2025 9 个月与 FY2026 4 月 1 日敏华财年） |
| **5. `Open Orders`** | `Open Orders.png`<br>`Openorder-(no totals).png` | **一期 MVP** | 顶部全局订单检索 + `Open Dollars`/`Open Qty` 卡片；双视图切换：① AntV S2 分层汇总（Rep → Customer → Order#）② AG Grid 全宽平铺明细（含 `OrderLineTag1/2`，逾期、`QtyScheduled < 0`、`2066` 异常日期标琥珀预警） |
| **6. `Invoice Search`** | `Invoice Search.png` | **一期 MVP** | **强制走 Mode B 实时查 HANA**：顶部跨字段搜索框 + 上下双 AG Grid 联动（上表 `V_FR_INVOICE_SEARCH` 抬头汇总，点击行下表实时拉取 `V_FR_SALES_LINE_DETAIL` 行明细，零扇出） |
| **7. `My Reports` + 管理后台** | `my Reports.png` | **二期增强** | 左中右三栏：20 维度勾选（SortableJS 拖拽定列序）+ 7 指标勾选 + 动态 AG Grid/S2 导出；另附 GridStack 拖拽排版与管理员专属 `Master Data` 维护页（写入 `ODS.EXCEL_*`） |

---

## 7. 务实两期 8 周实施排期与验收门槛

> **排期假设**：1 名全栈/Node.js + 1 名专注前端可视化工程师（并配 DBA 第 1 周支持 2 人天执行 `06_WebBI_Delta_Patch.sql`）。若仅 1 人全栈开发，总周期乘以 `1.4x`（约 10–11 周）。

### 7.1 端到端甘特图（两期 8 周）

```mermaid
gantt
    title SMI & FFI Web 看板系统两期实施排期 (v3.0 · 8周务实版)
    dateFormat  YYYY-MM-DD
    axisFormat  %m/%d

    section 前置门禁与 HANA 补丁 (W1)
    关闭 CHK-01~08 签字与 MANWAHCRM 17表列名实测核验    :crit, p1, 2026-12-07, 3d
    执行 06_WebBI_Delta_Patch.sql (双轨视图/Tag/配置表) :crit, p2, after p1, 2d

    section 一期 MVP：网关底座与切片引擎 (W2)
    搭建 Fastify5 + HANA双池 + JWT行级与成本脱敏守卫     :crit, b1, 2026-12-14, 3d
    实现 Lazy Parquet 裁剪锁 + Nginx X-Accel + 实时查单  :crit, b2, after b1, 3d

    section 一期 MVP：核心页签开发联调 (W2-W4)
    搭建全局外壳 / SelectionStore / DuckDB单线程Worker   :crit, f1, 2026-12-14, 4d
    开发 LeftFilterRail + Selections 批量绿白灰引擎      :f2, after f1, 3d
    开发 Invoice Search 双表 + Open Orders 双视图        :f3, after f2, 3d
    开发 Sales 核心5视图 + Fiscal Sales 复用 + 流式导出  :crit, f4, after f2, 5d

    section 一期 MVP：黄金对账与首发上线 (W5)
    财务黄金基准对账 (误差<=0.01) + 5账号权限/脱敏穿透   :crit, t1, after f4, 3d
    MVP 生产首发部署与业务试运行 (核心查数已可用)        :milestone, m1, after t1, 2d

    section 二期增强：全量 1比1 齐平与割接 (W6-W8)
    补齐 Placements + Period Comparison + Best Sellers   :f5, after m1, 5d
    开发 My Reports 20维拖拽透视 + GridStack布局持久化   :f6, after m1, 5d
    开发主数据双轨维护页 + 书签共享 + 往年水位线联动     :b3, after m1, 4d
    全量回归 UAT、性能压测与 QlikView 双轨平行割接       :milestone, m2, after f5, 5d
```

### 7.2 分期定量验收门槛（Exit Criteria）

| 里程碑 | 时间节点 | 核心可验收成果 | 强制放行标准 |
| :---: | :---: | :--- | :--- |
| **G0 开工门禁** | W1 末 | `CHK-01~08` 签字 + `06_WebBI_Delta_Patch.sql` 部署 + `SEC` 权限初始化 | 17 张 `MANWAHCRM` 实表列名核对 0 报错；`FFI-510`/`SMI-238` 业务仲裁落定 |
| **M1 一期 MVP 上线** | **W5 末** | 完整可用看板：`Selections`、`Sales` 核心 5 视图、`Fiscal Sales`、`Open Orders`、`Invoice Search`、流式导出、行级/成本列脱敏 | ① 2026 FFI 明细净额 `$40,282,715.86`、抬头净额 `$41,169,219.73`、在手订单 `$21,924,847.26` 对账误差 **`<= $0.01`**；<br>② 5 名业务员 + 2 名经理穿透测试跨区返回 **0 行**，抓包检查普通业务员 Parquet 与 JSON **不含任何 Cost/Margin 列**；<br>③ 绿白灰点击联动 `< 50 ms`，发票检索 `< 1 s` |
| **M2 二期全量割接** | **W8 末** | `Placements`、`Period Comparison`、`Best Sellers`、`My Reports`、GridStack 布局、主数据双轨后台、往年补录联动 | 14 张截图视觉与指标全量签收；95% 请求首屏 `< 2.5 s`；与 QlikView 双轨核对一致后启动退役倒计时 |

---

## 8. 启动前必闭环核对清单（配合 `02_java_qlikview.md`）

开工前第 1–3 天须逐项关闭，否则直接触发风险预警或 Plan B 预案：

1. **权限源与成本角色（对应 `CHK-01`）**：确认 `SEC.USER_CUSTOMER_AUTH`、`SEC.USER_TAB_ACCESS` 与 `SEC.USER_ROLE_POLICY`（哪些账号 `CAN_VIEW_COST = 1`）的初始名单来源。
2. **历史年份覆盖核验（对应 `CHK-02`）**：在 HANA 对 4 张发票贴源表按 `YEAR` 查数，确认 2018–2026 与 2023 FFI 明细是否完整，缺口年份由历史 QVD 补灌并置 `IS_HISTORICAL_ARCHIVE = 1`。
3. **3 份 Excel 实表列名核验与 Plan B 判定（对应 `CHK-03`）**：核验 `MANWAHCRM.FISCAL_CALENDAR` / `SALES_MANAGERS` / `SALES_MANAGERS_REPS` 实表列名是否与 `01_ODS` 中的 `"DATE"`/`"REPNAME"`/`"MGRNAME"` 一致；若 Java 无排期，第 1 周末直接拍板启用 Fastify `CsvSyncJob`（Plan B）。
4. **重复主键仲裁与主数据路线拍板（对应 `CHK-04`）**：业务书面确认 `FFI-510` / `SMI-238` 生效业务员，并拍板是否启用 `PATCH-01` 双轨在线维护。
5. **P1 缺失字段与截图（对应 `CHK-05~07`）**：确认 `Seats = QTY * ITEM_VOLUME`，推进 `Cover SubType` / SMI `Product SubType` / `Collection` 源表确认（未到位前由 `PATCH-04` 默认兜底，不阻塞一期 MVP 开发）。
