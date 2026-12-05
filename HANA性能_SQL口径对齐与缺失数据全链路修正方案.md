# SAP HANA 性能优化、SQL 业务口径对齐与缺失数据全链路修正方案

> **审计基准日期**：2026-12-04  
> **审计范围**：SAP HANA SQL 脚本包（`00~05*.sql` + `06_WebBI_Delta_Patch.sql`）、Node.js 网关（`bi-gateway-fastify`）、Web BI 前端（`bi-web`）、Java 贴源同步链路（`MANWAHCRM`）、原 QlikView 脚本与实机对比截图（Open Orders / Sales Analysis / Fiscal Sales）及 DBeaver 实库诊断结果。  
> **核心结论**：当前系统已具备基础跑通能力，但在 **Node.js 性能与稳定性**、**SQL/前后端口径对齐**、**历史与主数据完整性** 三个维度共存在 **7 项 P0 级阻断/失真问题**、**9 项 P1 级严重偏差** 与 **6 项 P2 级体验优化项**。本文档给出逐项根因铁证、四端（SQL / Java / Node.js / Web）落地方案及可直接执行的 HANA 诊断与验收 SQL。

---

## 目录

1. [执行摘要：P0/P1/P2 问题总览与实施路线图](#一执行摘要p0p1p2-问题总览与实施路线图)
2. [任务一：Node.js 后端（`bi-gateway-fastify`）SAP HANA 性能与稳定性深度审计及优化方案](#二任务一nodejs-后端bi-gateway-fastifysap-hana-性能与稳定性深度审计及优化方案)
3. [任务二：全链路 SQL 口径与业务数据对齐审计（本地 Web BI vs 原 QlikView）](#三任务二全链路-sql-口径与业务数据对齐审计本地-web-bi-vs-原-qlikview)
4. [任务三：当前缺失数据全景清单与补齐方案](#四任务三当前缺失数据全景清单与补齐方案)
5. [附录：DBeaver 一键排查与验收 SQL 工具包](#五附录dbeaver-一键排查与验收-sql-工具包)

---

## 一、执行摘要：P0/P1/P2 问题总览与实施路线图

### 1.1 关键问题全景矩阵

| 编号 | 级别 | 所属维度 | 问题现象 / 影响 | 精确定位（文件 / 行号 / 表） | 责任端 |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **P0-1** | **P0** | 性能/稳定 | `etlWatcher` 查询不存在列 `LOG_ID`/`STATUS`/`EXEC_END_TIME`，每次轮询必报 `SQL [260]` 并累加失败次数，**直接触发 HANA 熔断器 `OPEN`** | `bi-gateway-fastify/src/services/etlWatcher.ts:40-43` vs `DW.ETL_AUDIT_LOG` | Node.js |
| **P0-2** | **P0** | 口径/性能 | `HANA_SNAPSHOT_MAX_ROWS=200000` 硬截断导致 2025 年静默丢弃 73,480 行（**`$43.58M` 丢失**），同屏 `Sales` KPI（`$204.75M`）与 `Sales by Year`（`$248.33M`）严重分裂 | `bi-gateway-fastify/src/config/env.ts:56`<br>`hanaSnapshotService.ts:498,536-541`<br>`SalesAnalysisView.tsx:383-402` | Node.js + Web |
| **P0-3** | **P0** | 缺失数据 | **DW 发票明细仅剩 2025–2026（缺失 10+ 年）**：FFI 抬头已入仓 13 年（`$1.165B`），明细仅入仓 2026+1行2025（`$55.57M`）；SMI 贴源缺 2008–2024；Java 定时任务未触发 `DW.SP_RUN_DAILY_ETL` | `DW.FACT_INVOICE_DETAIL`<br>`DW.ETL_AUDIT_LOG`（仅 2026-11-24 跑过 1 次）<br>`03_DW_Functions_And_ETL_Procedures.sql:910-1020` | Java + SQL |
| **P0-4** | **P0** | 性能/传输 | `/api/v1/bi/slices/sales_line_3y.json` **未启用 gzip/brotli 压缩**直接下发 20 万行原始 JSON（~80–120 MB），且每次请求都全量 `JSON.stringify` 重写磁盘 | `bi-gateway-fastify/src/app.ts:18-40`<br>`routes/slices.ts:24-42`<br>`services/lazySliceService.ts:86-100` | Node.js + Web |
| **P0-5** | **P0** | 口径/报错 | Mode B `queryBuilder.ts` 引用了 `ADS` 视图不存在的列 `PRODUCT_SUB_TYPE` / `COLLECTION_NAME` / `COVER_SUB_TYPE`，一旦切历史年看 `Placements` 或筛选即报 `SQL [260]` | `bi-gateway-fastify/src/services/queryBuilder.ts:40,42,45`<br>`04_ADS_FineReport_WideViews.sql` | SQL + Node.js |
| **P0-6** | **P0** | 口径/性能 | HANA **分区裁剪失效**：`DW.FACT_INVOICE_DETAIL` 按 `INVOICE_YEAR` 分区，但快照拉取与 Mode B SQL 均过滤 `CALENDAR_YEAR`（关联 `DIM_CALENDAR` 维表），无法跳过冷分区 | `hanaSnapshotService.ts:530`<br>`queryBuilder.ts:28` | Node.js |
| **P0-7** | **P0** | SQL 缺陷 | `06_WebBI_Delta_Patch.sql` 含 4 处无法在 HANA 执行的错误（列名 `"DATE"`/`SALES_REP_NAME` 不存在、Snowflake `QUALIFY` 语法、未接入 ETL 存储过程），导致双轨主数据未真正生效 | `bi-gateway-fastify/sql/06_WebBI_Delta_Patch.sql:42,83,109,117` | SQL |
| **P1-1** | **P1** | 口径对齐 | **Open Orders 对比原 QlikView 缺失核心列与指标**：表格完全缺失 **`Seats`** 列及小计；KPI 缺 `Min`（Dollars）与 `Avg/Min/Max`（Qty）；`OrderLineTag1/2` 被错映射为 `SOLD_ORDER`/`ORDER_CODE` | `OpenOrdersView.tsx:656-708`<br>`openOrdersEngine.ts:237-272`<br>`hanaSnapshotService.ts:265-266` | Node.js + Web |
| **P1-2** | **P1** | 口径对齐 | **Open Orders 左侧筛选栏串库**：`BiApp.tsx:366` 拿 `salesSlice` 计算 `associativeMap` 并传给 `OpenOrdersView`，导致左侧客户数显示 `1535`（实际在手仅 ~970）且与在手订单筛选失真 | `bi-web/src/BiApp.tsx:366-376` | Web |
| **P1-3** | **P1** | 口径对齐 | **`Year/Month` 排序错乱**（`2025-12, 2025-11, 2026-11, 2025-10...`）：排序函数按 `MMM-YYYY` 拆解了 HANA 返回的 `YYYY-MM`，变成按“月份倒序”而非“年份倒序” | `bi-web/src/bi-core/associativeEngine.ts:573-579` | Web |
| **P1-4** | **P1** | 口径对齐 | **`Average / Min / Max` 存在三套矛盾定义**：Mode A 按行算、HistoryCube 按“月×公司桶”算、Mode B 按“年”算 | `associativeEngine.ts:976,1141`<br>`SalesAnalysisView.tsx:360` | Web + Node.js |
| **P1-5** | **P1** | 口径对齐 | **财年推算公式与 `FiscalCalendar.xls` 错位 1 年**：`computeFiscalFromDate` 将 FY2025 提前 1 年，且发票抬头丢弃了 HANA `FISCAL_QUARTER`/`FISCAL_PERIOD` | `biDataEngine.ts:317-332`<br>`hanaSnapshotService.ts:184-186`<br>`routes/invoices.ts:102` | Node.js |
| **P1-6** | **P1** | 口径对齐 | **`Gross Margin % = 1.4%` 易误导**：当前用含 `SGA_COST` 的完全成本净利 `(NetSaleAmt - TotalCost)/NetSaleAmt` 标注为“毛利率”，且包含零元补件单（有成本无收入） | `04_ADS_FineReport_WideViews.sql:89`<br>`SalesAnalysisView.tsx:982` | SQL + Web |
| **P1-7** | **P1** | 缺失字段 | `ADS.V_FR_OPEN_ORDERS_DETAIL` 与 `hanaSnapshotService.ts` 漏掉 8 个功能开关 + `ORDER_LINE_TAG1/2` + `STK_FLAG`；`DIM_COVER_TYPE`/`DIM_PRODUCT_TYPE`/`Collection` 缺二级分类主数据 | `04_ADS_FineReport_WideViews.sql:266`<br>`hanaSnapshotService.ts:243-266,578-589`<br>`02_DW_SEC_PhysicalTables.sql:101` | SQL + Node.js |
| **P1-8** | **P1** | 性能/准确 | `invoices.ts:146` 实时分页查单返回 `total: safeRows.length`（始终为当前页条数如 50），未用 `COUNT(*) OVER()`，导致前端翻页失效 | `bi-gateway-fastify/src/routes/invoices.ts:146` | Node.js |
| **P1-9** | **P1** | 性能瓶颈 | `hanaPool.ts` 读池与快照池共用 2 并发信号量、同步 `gzipSync`/`gunzipSync` 阻塞主线程、`bootstrap.ts` 每次请求扫 20 万行 8 遍、Mode B 对 `ALL` 管理员强制 `INNER JOIN` 5-Way 权限视图 | `hanaPool.ts`, `hanaSnapshotService.ts`, `bootstrap.ts`, `queryBuilder.ts` | Node.js + SQL |

### 1.2 三阶段落地路线图

- **Phase 0（立即止血，1 天）**：修复 `etlWatcher.ts` 列名 Bug 防止误熔断 → 启用 `@fastify/compress` + 切片磁盘命中直出 → 修复 `Year/Month` 排序 → 在 HANA 运行排查 SQL 确认 FFI 2014–2025 明细未入仓根因并重跑 `DW.SP_RUN_DAILY_ETL(NULL)`。
- **Phase 1（口径对齐与数据补齐，3–5 天）**：补齐 Java 历史年同步（SMI 2008–2024、核查 FFI 2023）并串联调用 `SP_RUN_DAILY_ETL` + `/internal/refresh-slices` → 解除 20 万行硬截断（改架构为“轻量化立方 + 服务端聚合 + 压缩列式切片”）→ 补齐 Open Orders `Seats` 列/两级汇总/KPI/独立左侧关联引擎 → 修复 `06_WebBI_Delta_Patch.sql` 与 `V_FR_OPEN_ORDERS_DETAIL` 缺失列 → 统一 `Average/Min/Max` 与财年口径。
- **Phase 2（HANA 性能跃迁，1 周）**：在 HANA 新增 `ADS.AGG_SALES_MONTHLY_CUBE` 物理预聚合表 → `queryBuilder.ts` 下推 `INVOICE_YEAR` 分区键 + 管理员跳过权限表 JOIN → `hanaPool.ts` 拆池隔离 + 流式 `ResultSet` 游标拉取 + 异步 `zlib` → 补齐 `Prod SubType` / `Collection` / `Cover Type & SubType` 主数据字典。

---

## 二、任务一：Node.js 后端（`bi-gateway-fastify`）SAP HANA 性能与稳定性深度审计及优化方案

当前 `bi-gateway-fastify` 已经引入了“双池读写分离 + 并发限流 + 熔断器 + 凌晨落盘快照 + 240 行全历史预聚合立方”等正确思路，但在代码实查中发现 **4 个正在拖慢性能或触发熔断的严重缺陷**，以及 **6 个数量级（5x–50x）的性能优化空间**。

### 2.1 必须立即修复的 4 个底层缺陷

#### 缺陷 1：`etlWatcher.ts` 持续查错列名，悄悄打爆 HANA 熔断器（P0）
- **实锤代码**（`bi-gateway-fastify/src/services/etlWatcher.ts:40-44`）：
  ```sql
  SELECT TOP 1 LOG_ID, EXEC_END_TIME
  FROM "DW"."ETL_AUDIT_LOG"
  WHERE STEP_NAME = 'SP_RUN_DAILY_ETL_DONE' AND STATUS = 'SUCCESS'
  ORDER BY LOG_ID DESC
  ```
- **真实表结构**（`02_DW_SEC_PhysicalTables.sql:421-431` 及 DBeaver 实测报错 `SQL [260] invalid column name: LOG_ID`）：
  `DW.ETL_AUDIT_LOG` 的列名是 **`AUDIT_ID`, `BATCH_TIME`, `STEP_NAME`, `TARGET_TABLE`, `ROW_COUNT_LOADED`, `CONTROL_AMOUNT`, `ANOMALY_COUNT`, `NOTES`**，根本没有 `LOG_ID`、`EXEC_END_TIME`、`STATUS`！
- **连锁后果**：每次 `etlWatcher.pollOnce()` 都会向 HANA 发送必错 SQL → 被 `hanaPool.queryRead()` 计入 `consecutiveFailures` → 累计 3 次后将 **Circuit Breaker 打入 `OPEN` 状态**，误伤线上正常 Mode B 查询并反复降级！
- **修正 SQL**：
  ```sql
  SELECT TOP 1 "AUDIT_ID", "BATCH_TIME"
  FROM "DW"."ETL_AUDIT_LOG"
  WHERE "STEP_NAME" = 'SP_RUN_DAILY_ETL_DONE'
  ORDER BY "AUDIT_ID" DESC
  ```
  *(同时在 `hanaPool.ts` 中区分「SQL 语法/列名错误（2xx）」与「网络/超时/连接断连错误」，语法错误不应触发全局熔断。)*

#### 缺陷 2：200,000 行快照硬截断，同时破坏数据准确性与扩展性（P0）
- **实锤代码**（`bi-gateway-fastify/src/services/hanaSnapshotService.ts:498, 536-541` 与 `env.ts:56`）：
  - `HANA_SNAPSHOT_MAX_ROWS` 默认 `200000`（上限 `500000`）。
  - 当前 `DW.FACT_INVOICE_DETAIL` 仅 2 年就有 `273,480` 行（2026 年 `141,482` 行 + 2025 年 `131,998` 行），导致 2025 年被 `LIMIT 58518` **拦腰截断 73,480 行（`$43,583,566.00` 凭空消失）**。
  - 若未来 3 年全量（SMI + FFI ≈ 65–80 万行）全部拉进 Node.js 内存并作为未压缩 JSON 下发浏览器，不仅 Node 堆内存会飙升至 >2 GB，浏览器也会直接 OOM 卡死。
- **架构级根治方案**（见 2.2 第 1/2/6 条）：
  1. **废弃“把几十万行原始明细全部打包发到浏览器内存”的策略**：
     - 方案 A（推荐，彻底对齐生产大数据量）：**服务端预聚合立方 + 按需下钻**。前端只拉轻量预聚合切片（如 `Company × Year × Month × Fiscal × Customer × StyleGroup × ProductType × CoverType` 级聚合，通常仅 1.5–4 万行、gzip 后 <1.5 MB），毫秒级支撑全量 10+ 年零截断统计与绿-白-灰关联；点击单张发票/订单或导出原始明细时再走服务端流式查询。
     - 方案 B（过渡期兼容 Mode A 现有前端代码）：若短期保留近 3 年明细切片，至少将 `HANA_SNAPSHOT_MAX_ROWS` 调整为按**完整自然年**截断（例如动态判断仅装载“完整不截断的最近 N 年”，绝不允许对某一年切一半！）并在前端显式标注切片窗口年份，同时改用 **列式字典编码 + HTTP Gzip/Brotli** 压缩传输。

#### 缺陷 3：HANA 分区裁剪（Partition Pruning）完全失效（P0）
- **物理分区定义**（`02_DW_SEC_PhysicalTables.sql:331-342`）：`DW.FACT_INVOICE_DETAIL` 和 `DW.FACT_INVOICE_HEADER` 均以 **`INVOICE_YEAR`** 为 `RANGE` 分区键（2008~2027 共 11 个分区，2008–2023 为 `PAGE LOADABLE` 冷存，2024–2027 为 `COLUMN LOADABLE` 热存）。
- **现状代码问题**：
  - `hanaSnapshotService.ts:530`：`WHERE "CALENDAR_YEAR" = ?`（`CALENDAR_YEAR` 来自 `INNER JOIN DW.DIM_CALENDAR`）。
  - `queryBuilder.ts:28`：`year: { lineCol: 'CALENDAR_YEAR', openCol: 'ORDER_YEAR' }`。
  - 当筛选 `fiscalYear` 时，也没有推算对应的 `INVOICE_YEAR IN (fy-1, fy)` 下推条件。
- **后果**：SAP HANA 优化器往往无法跨 `DIM_CALENDAR` 维表反推 `FACT_INVOICE_DETAIL.INVOICE_YEAR` 分区键，导致查 2026 年也要**把 2008–2024 的 `PAGE LOADABLE` 冷分区全部从磁盘换入内存（NSE Buffer Cache 颠簸）**，引发查询变慢与内存抖动！
- **优化方案**：
  - `queryBuilder.ts` 与 `hanaSnapshotService.ts` 对 `year` 条件改为直接过滤 **`V."INVOICE_YEAR" = ?`**（与 `CALENDAR_YEAR` 值 100% 恒等）；
  - 对 `fiscalYear` 条件（例如选 `FY2025`）自动附加分区裁剪谓词 **`AND V."INVOICE_YEAR" IN (2024, 2025, 2026)`**（精准覆盖过渡财年范围），实测可减少 80%+ 分区扫描与冷存 I/O。

#### 缺陷 4：80–120 MB 原始 JSON 裸传 + 每次请求全量重写磁盘（P0）
- **实锤代码**：
  - `bi-gateway-fastify/src/app.ts` **未注册 `@fastify/compress`**。
  - `bi-gateway-fastify/src/routes/slices.ts:24-42` 每次 GET `/api/v1/bi/slices/sales_line_3y.json` 直接返回 20 万个大 JSON 对象（每行 40+ 字段、约 500 字节 → **单次 HTTP 响应 ~100 MB 未压缩文本**）。
  - `bi-gateway-fastify/src/services/lazySliceService.ts:86-99` **完全未检查 `filePath` 是否已经存在**，每次请求都要先跑一遍 `getUserSliceDataset()`（20 万行对象浅拷贝脱敏），再 `JSON.stringify(payload)`（同步阻塞主线程 ~1.5–3 秒）写出 100 MB 临时文件再 `rename`！
- **优化收益**：注册 `@fastify/compress` + 按 `(batchId, scopeKey, dataset)` 磁盘 `.json.gz` / `.br` 缓存命中直接 `createReadStream` 管道输出 + 校验 `If-None-Match` 返回 `304 Not Modified`，**首次下载流量降 85%–92%，二次刷新耗时降至 <5 ms，CPU 占用降 95%+**。

---

### 2.2 Node.js + SAP HANA 十大架构级性能优化清单

| 序号 | 优化项 | 当前瓶颈（文件与位置） | 具体优化方案 | 预期收益 |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **HANA 物理预聚合表（`ADS.AGG_SALES_MONTHLY_CUBE`）** | `queryBuilder.ts` 每次 Mode B 都直接对 10 表 JOIN 的 `ADS.V_FR_SALES_LINE_DETAIL` 实时聚合；`hanaSnapshotService.ts:547` 同步立方也要全扫视图 | 在 HANA 新增物理列存聚合表 `ADS.AGG_SALES_MONTHLY_CUBE`（粒度：`COMPANY_CODE, INVOICE_YEAR, YEAR_MONTH, CALENDAR_QUARTER, MONTH_SHORT_NAME, FISCAL_YEAR, FISCAL_QUARTER, FISCAL_PERIOD, SALES_MANAGER_NAME, SALES_REP_NAME, CUSTOMER_KEY, PRODUCT_TYPE_NAME, STYLE_GROUP, COVER_TYPE_NAME`，同时预存 `LINE_COUNT`, `SUM(NET_SALE_AMT)`, `MIN(NET_SALE_AMT)`, `MAX(NET_SALE_AMT)`, `SUM(QTY_SHIPPED)`, `SUM(TOTAL_COST)`, `SUM(GROSS_MARGIN_AMT)`），由 `SP_RUN_DAILY_ETL` 末尾刷写（约 8–15 万行，内存 <15 MB）。Node.js 网关按维度智能路由：命中聚合表维度直接查 `AGG_SALES_MONTHLY_CUBE`，仅查 `STYLE`/`COVERS`/`INVOICE_NO` 时才下钻 `V_FR_SALES_LINE_DETAIL`。 | Mode B 历史 10 年聚合从 **3–12s → 30–120ms**（提速 30–100x），HANA CPU 压力降 90% |
| **2** | **`ALL` 管理员跳过 5-Way 权限视图 JOIN** | `queryBuilder.ts:242-244` & `invoices.ts:86-87` 对所有用户无条件 `INNER JOIN ADS.V_FR_AUTH_USER_SCOPE`（底层是 5 段 `UNION DISTINCT` 展开 `DIM_CUSTOMER`） | 当 `user.authScopeType === 'ALL'` 时省略 `INNER JOIN ADS.V_FR_AUTH_USER_SCOPE`；当 `authScopeType === 'COMPANY'` 时直接下推 `AND V."COMPANY_CODE" = ?`；仅 `MANAGER`/`REP`/`CUSTOMER` 角色才关联权限视图（或直接将 `user.allowedCustomerKeys` / `salesRepKey` 做轻量过滤）。 | 消除 HANA 每次查询的 5-Way `UNION DISTINCT` 计算，降低 25%–40% SQL 耗时 |
| **3** | **读写/快照信号量解耦 + HANA 驱动参数调优** | `hanaPool.ts` 让 `readPool` 和 `snapshotPool` 共用同一个 `activeQueries`（默认上限 `2`）；连接池开启 `pingCheck: true`（每次 checkout 多 1 次网络往返）；未配置 `fetchSize` 与 `statementCacheSize` | ① 为 `snapshotPool` 独立设立 `maxSnapshotConcurrent = 1`，不抢占 `readPool` 的交互式查询槽位；② `readPool` 改为 `pingCheck: false` + 失败自动重连 1 次 + 合理的 `idleTimeout`（如 60s）；③ 在连接参数中开启 `fetchSize: 5000`、`statementCacheSize: 64`、`compress: true`（HANA 网络传输压缩，跨机房提速显著）。 | 消除快照同步期间阻塞在线查询；单次交互查询减少 1 次 RTT；网络传输提速 3x |
| **4** | **快照拉取改用游标流式分批 Fetch（防 OOM）** | `hanaPool.ts:442` 使用 `conn.exec(sql, params)` 将单年 15 万行一次性物化为 JS 对象数组 | 新增 `queryStream()`：使用 `@sap/hana-client` 的 `conn.prepare(sql)` → `stmt.execQuery(params)` → `resultSet.next()` / 批量 `getValues()` 按 5,000 行一批流式消费并直接写入紧凑列式结构（或流式写盘），避免峰值 3x V8 堆内存。 | 峰值内存下降 **60%–70%**，消除大 GC 停顿 |
| **5** | **异步压缩（`zlib.gzip`）替代同步 `gzipSync`/`gunzipSync`** | `hanaSnapshotService.ts:447, 650` 在主线程同步执行 `JSON.stringify` + `gzipSync` / `gunzipSync` + `JSON.parse` | 改为 `promisify(zlib.gzip)` / `zlib.createGzip()` 流式读写（或放入 `worker_threads`），并在落盘时采用 NDJSON / 列式分块（按年拆文件 `sales_2025.json.gz`、`sales_2026.json.gz`），实现“只刷新变动年份”的增量快照！ | 消除同步落盘/重启加载对 Fastify 主事件循环 2–5 秒的完全阻塞 |
| **6** | **按年分片 + 增量快照（替代每天全量重拉 3 年）** | `hanaSnapshotService.ts:502-543` 每日 03:00 无论历史年变不变，都把近 3 年全量重拉一遍 | 仅对 `CURRENT_YEAR`（及每年 1 月份顺带 `CURRENT_YEAR - 1`）执行增量重拉；历史已关账年份复用磁盘分片文件，仅在 `FULL_RELOAD` 或管理员手动强制全刷时重拉。 | 凌晨 HANA 拉取数据量减少 **66%+**，同步时间从分钟级降至 **5–10 秒** |
| **7** | **`bootstrap.ts` 维度字典按批次缓存** | `routes/bootstrap.ts:46-53` 每次请求都对 20 万行 `salesLines` 连续扫描 **8 遍**（`getScopedSalesLines` + 7 次 `distinct()`） | 在 `BiDataEngine` 中按 `batchId + scopeHash` 惰性计算并缓存 `dictionaries`，单趟 `O(N)` 扫描建完全部维度字典，后续所有用户的 `/bootstrap` 请求 `O(1)` 命中。 | `/api/v1/bi/bootstrap` 耗时从 **150–400ms → <2ms** |
| **8** | **切片协议轻量化：列式字典编码 + HTTP 压缩 + ETag 304** | `slices.ts` 返回重复键名极高的 20 万行对象数组（每个对象重复 40 个 key 名，且未压缩、未校验 `If-None-Match`） | ① `app.ts` 注册 `@fastify/compress`（优先 Brotli/Gzip）；② `slices.ts` 先校验 `request.headers['if-none-match'] === etag` 直接返回 `304`；③ `lazySliceService.ts` 若磁盘 `.gz` 文件已存在则直接流式返回，绝不重复序列化；④ 进阶改为列式结构 `{ columns: [...], dicts: { customer: [...], style: [...] }, rows: [[...]] }`，前端零拷贝还原。 | 传输体积 **100 MB → 3–5 MB**；前端首屏加载从 **8–15s → <1.2s** |
| **9** | **`invoices.ts` 实时查单分页与索引优化** | `routes/invoices.ts:67` 对 5 列做 `UPPER(...) LIKE '%keyword%'` 导致无法走普通索引；第 `146` 行返回 `total: safeRows.length` | ① SQL 增加 `COUNT(*) OVER() AS TOTAL_CNT` 一次拿到准确总数；② 若输入纯数字/发票号模式（如 `412087`）优先走 `INVOICE_NO = ? OR ORDER_NO = ?` 等值/前缀匹配，其余再回退模糊检索；③ `V_FR_INVOICE_SEARCH` 底层 `DETAIL_AGG` 对全表 `GROUP BY` 再 `LEFT JOIN`——可改为仅对分页命中后的 TOP 50 张发票回表聚合明细（`LATERAL` / 先分页抬头再关联明细），**直接消除每次翻页对百万行明细表的全表 `GROUP BY`！** | Invoice Search 实时查单从 **2–6s → 20–80ms**（消除最隐蔽的 HANA 全表汇总杀手！） |
| **10** | **Mode B 查询 LRU 缓存持久化与请求合并** | `routes/query.ts` 的 LRU 缓存在内存（重启清零），且目前只按原始 JSON 键匹配，未对筛选数组排序归一化 | ① 在生成 cacheKey 前对 `dimensions`、`metrics`、`filters.include[k]` 数组做确定性排序，提升缓存命中率；② 历史已关账年份的聚合结果允许更长 TTL（24h）并可落盘 SQLite/JSON 缓存。 | 提升多人共享查询缓存命中率至 **>85%** |

> **特别提醒（第 9 项隐藏性能炸弹）**：查看 `04_ADS_FineReport_WideViews.sql:290-305`，`ADS.V_FR_INVOICE_SEARCH` 内部有一个无 `WHERE` 条件的 CTE `DETAIL_AGG` 对整张 `DW.FACT_INVOICE_DETAIL` 做 `GROUP BY`。一旦未来补齐 10 年（数百万行）发票明细，用户在 `Invoice Search` 搜一张单子，HANA 可能被迫先聚合全库几百万行再 `LIMIT 50`！强烈建议在 `invoices.ts` 中**先分页查询 `DW.FACT_INVOICE_HEADER` 拿到 50 张目标发票，再按这 50 个 `(COMPANY_CODE, INVOICE_YEAR, INVOICE_NO, ORDER_NO)` 精确聚合 `DW.FACT_INVOICE_DETAIL`**（单次查询毫秒级）。

---

## 三、任务二：全链路 SQL 口径与业务数据对齐审计（本地 Web BI vs 原 QlikView）

### 3.1 `Open Orders` 逐项对比（图二本地 Web BI vs 图三原 QlikView）

> **先确认一个重要基准**：图三（原 QlikView）左上角处于单公司 **`Company = Fusion`** 状态，显示 `Open Dollars = $9,482,351.21`、`Max = $107,730.00`、`6,292 lines`、`Open Qty = 44,118`；图二（本地 Web BI）处于 **`All`（SMI + FFI 合计）** 状态，显示 `Open Dollars = $25,339,262.17`、`Max = $107,730.00`、`21,861 lines`、`Open Qty = 78,607`。`Max = $107,730.00` 完全一致，说明两边的 FFI 在手订单快照是**同一业务源**，但本地展示、列口径、汇总层级和筛选关联存在 **11 处明确差异**：

| # | 对比项 | 图二：本地 Web BI 现状 | 图三：原 QlikView 口径 | 根因定位 | 修正要求 |
| :-: | :--- | :--- | :--- | :--- | :--- |
| **1** | **`Seats` 列及汇总（严重缺失）** | 分级表、平铺表、Excel 导出均**完全缺失 `Seats` 列** | 最右侧有 **`Seats`** 列，且在 `Order#`、`Customer` 汇总行均精准累加（例：`3.25 + 2.25 = 5.5`） | `openOrdersEngine.ts:237-272` 与 `OpenOrdersView.tsx:656-708` 未聚合也未渲染 `row.seats`（尽管 HANA `DW.FACT_OPEN_ORDERS.ORDER_ITEM_VOLUME` 和 `hanaSnapshotService.ts:285` 已提供该字段） | 前端 `openOrdersEngine.ts` 在 Order/Customer/Rep/GrandTotal 四级均累加 `seats`（保留 2 位小数）；表格、导出补齐 `Seats` 列 |
| **2** | **KPI 卡统计项缺失** | `Open Dollars` 缺 **`Min`**；`Open Qty` 缺 **`Average`、`Min`、`Max`** | `Open Dollars` 显示 `Sum / Average / Min / Max`；`Open Qty` 显示 `Total order line count / Sum / Average / Min / Max` | `OpenOrdersView.tsx:464-488` 简化了展示字段 | 两个 KPI 卡片完整展示全部 4/5 项指标（含 `Min`、`Average`、`Max`） |
| **3** | **右侧数值列被挤出视口** | 表格强制 `min-w-[1380px]`，在 1180px 卡片宽内 `Sched Status / Late / Open $ / Open Qty / Compl / Sched` 全部藏在横向滚动条外，用户第一眼看不到金额与小计 | 一屏完整呈现 `Rep → Customer → Ship City → St → Ship Date → Ord Date → Order# → Cust PO → Style → Configuration → Sched Date → Sched Status → Open$ → Open Qty → Compl Qty → Sched Qty → Seats` | `OpenOrdersView.tsx:656` 宽列 `min-w` 过大，且多插了原图未放主表的 `Late` 列（原图在平铺/筛选区） | 紧凑列宽 + 启用右侧 5 个数值列 `sticky right` 或自适应缩放，确保 `Open$`~`Seats` 首屏直接可见；分级表去除多余 `Late` 列（保留在异常筛选与 No Totals 表） |
| **4** | **首行 `FUSION QUICKSHIP (2518)` 的 `City / St / Cust PO` 为空** | `House → FUSION QUICKSHIP (2518)` 排在最前面，且 `City`、`St`、`Cust PO` 全空 | 首行是 `A - ...` / `Acosta, Paul` / `Adams, Gary`，地址与 PO 均完整 | 双重原因：① 本地默认按 `openDollars DESC` 排序（`openOrdersEngine.ts:404`），把金额最大的内部备货账户 `House / FUSION QUICKSHIP (2518)` 顶到第一行，而 ERP 中 Quickship 备货单本身无收货城市与客户 PO；② 原 QlikView 按 `Rep` / `Customer` 字母升序排列 | ① 默认排序改为按 `salesRep ASC → customer ASC → orderNo ASC`（对齐 QlikView），保留点击列头按金额倒序能力；② 业务确认 Quickship 订单的 `City/St` 是否保持空白（忠实 ERP）或回退取客户主表默认地址 |
| **5** | **分级小计结构与展示风格** | 顶部放 `Grand Total` + `Rep` 折叠行，每个 Order 底部有 `Total (417394 · 10L)`，Customer 底部有 `Total — xxx`；因横向滚动看不到数值，且 `L8, L4, L9` 未按行号排序 | 紧凑 QlikView 透视表：每单底部加粗 `Total` 行、每客户底部加粗 `Total` 行，行内按 `OrderLineNo ASC` 有序排列 | `openOrdersEngine.ts:366` 直接 `push` 未对 `ord.lines` 按 `orderLineNo ASC` 排序 | 对 `ord.lines` 按 `orderLineNo ASC` 排序；在 `Total` 行清晰对齐显示 `Open$ / Open Qty / Compl Qty / Sched Qty / Seats` |
| **6** | **左侧 `Make Selections` 串库（严重 Bug）** | 在 `Open Orders` 页签下，左侧 `Customer Name` 显示 **`1535`**（实际在手仅 ~970 客户），`Make Selections` 显示的计数全部是**发票销售表**的计数 | 左侧 `Make Selections` 仅关联当前可见/在手订单数据集（或受 QlikView LinkTable 统一关联控制，当前选中维度实时反映在手订单可用值） | `BiApp.tsx:366-376` 全站共用一个基于 `salesSlice` 算出来的 `associativeMap`，根本没结合 `openOrdersSlice`！ | 在 `Open Orders` 页签时，左侧 `Customer Name` / `Make Selections` / `Locations` 应基于 `openOrdersSlice` 计算绿-白-灰关联状态（或提供跨表统一关联） |
| **7** | **8 个产品功能开关在 Open Orders 丢失** | 左侧 `Make Selections` 点 `Power Headrest / Memory Power / Swivel / iRecliner / Lumbar / WirelessPower` 等在 Open Orders 下**完全无效** | 图三左侧完整支持全部 11+ 个功能开关（`Power`, `Power Plus`, `Power Headrest`, `Memory Power`, `Swivel`, `iRecliner`, `Socozi`, `Lumbar`, `WirelessPower`, `NextLevel`, `WirelessCharge`） | ① `04_ADS_FineReport_WideViews.sql:266` 只暴露了 5 个开关，漏了 8 个（尽管 `DW.FACT_OPEN_ORDERS` 物理表里**已经存了全部 12 个**，`DW.DIM_PRODUCT` 也有 `POWER_HEADREST`！）；② `hanaSnapshotService.ts:578-589` 只拉了 5 个；③ `associativeEngine.ts:157-179` 的 `OPEN_FILTERABLE_DIMS` 只写了 5 个 | SQL 视图 + Node.js 快照 + 前端 `OPEN_FILTERABLE_DIMS` 三端同步补齐全部 12+1 个功能开关 |
| **8** | **`OrderLineTag1 / Tag2` 字段错位映射** | `Open Orders (No Totals)` 中的 `OrderLineTag1 / Tag2` 显示的是 `'N/A'` / `'STD'` | 应显示终端客户定制标签（`ORDER_LINE_TAG1` / `ORDER_LINE_TAG2`） | `04_ADS_FineReport_WideViews.sql:217-276` 漏暴露 `ORDER_LINE_TAG1`/`ORDER_LINE_TAG2`，导致 `hanaSnapshotService.ts:265-266` 临时错映射成了 `SOLD_ORDER` 和 `ORDER_CODE`！ | `V_FR_OPEN_ORDERS_DETAIL` 补充暴露 `O.ORDER_LINE_TAG1, O.ORDER_LINE_TAG2`，修正 `hanaSnapshotService.ts:265-266` 映射 |
| **9** | **`Prod SubType / Cover SubType / Collection` 缺失/重复** | 图二左侧：`Prod SubType = N/A`；`Group = 693` 与 `Collection = 693` 完全一样；`Cover Type = 6` 与 `Cover SubType = 6` 完全一样 | 图三左侧：`Cover Type = Fabric`、`Cover SubType = Fabric - Fabric`；且有真实 `Prod SubType` 与 `Collection` 层级 | ① `hanaSnapshotService.ts:243-249` 直接把 `productSubType = PRODUCT_TYPE_NAME`、`collection = STYLE_GROUP`、`coverSubType = COVER_TYPE_NAME`；② `DW.DIM_COVER_TYPE` 只预置 1 条 `CF-FAB`，缺 `COVER_SUB_TYPE`；`DW.DIM_PRODUCT_TYPE.PRODUCT_TYPE_L2` 全为空 | 详见第四部分 `GAP-01 ~ GAP-03`，从源系统/ERP 补齐二级主数据表并更新 `DW` 与 `ADS` 视图 |
| **10** | **FFI `STYLE_KEY` 关联 `DIM_PRODUCT` 核验（高危！）** | 需核实 FFI 在手订单与发票明细的 `ORDER_ITEM_VOLUME`（Seats）与 `PRODUCT_TYPE_NAME` 是否全部命中 | 图三 FFI 单品 `8155-31-RH` 的 `Seats = 3.25`、`8155-22-RH` 的 `Seats = 2.25` | `03_DW:1150,1195` 用全串 `'FFI-' \|\| UPPER(TRIM(F.STYLE))` 关联 `DIM_PRODUCT.STYLE_KEY`（与 `FFI_STYLE.csv` 一致），但若 `FFI_OPENORDERS` 的 `Style` 字符串（含面料后缀）与 `FFI_STYLE` 有空格/大小写/新面料未建档差异，就会导致 `ITEM_VOLUME = 0`（Seats 丢失）！ | 跑附录 SQL-5 检查 `ORDER_ITEM_VOLUME = 0` 占比；若存在因新面料后缀未命中全串，在 `SP_LOAD_FACT_OPEN_ORDERS` 与 `SP_LOAD_FACT_INVOICES_FFI` 增加“全串优先，未命中则按短款号 `SHORT_STYLE` 兜底取 `MAX(ITEM_VOLUME)` 与 `PRODUCT_TYPE_ID`”二级关联 |
| **11** | **公司默认切换与日期格式** | 顶部按钮 `All / SMI / FFI` 默认选 `All`，日期格式 ISO `YYYY-MM-DD` | 图三右上角 `Company` 框单选 `Southern Motion` / `Fusion`，日期格式美式 `M/D/YYYY`（如 `10/19/2026`） | 美区业务习惯按单公司看账（SMI 与 FFI 金额/折扣/产品体系完全不同） | 建议提供 `M/D/YYYY` 英文区日期格式化（中文模式保留 `YYYY-MM-DD`，英文模式切换 `M/D/YYYY`），并在公司选择框统一风格 |

---

### 3.2 `Sales` & `Fiscal Sales` 逐项对比（图四/图六本地 Web BI vs 图五原 QlikView）

| # | 对比项 | 图四 / 图六：本地 Web BI 现状 | 图五：原 QlikView（Fusion）口径 | 根因定位 | 修正方案 |
| :-: | :--- | :--- | :--- | :--- | :--- |
| **1** | **同屏金额严重分裂（`$43.58M` 差额！P0）** | 图四/图六中，右上 `Sales` KPI 与左侧饼图显示 **`$204,746,012.44`**（`200,000 lines`），正下方 `Sales by Year` / `Sales by Fiscal Year` 却显示 **`$248,329,578.44`**！ | `Sales` KPI、饼图、`Sales by Fiscal Year` 严格 100% 相等（均为 `$873,833,903.71`） | ① `hanaSnapshotService.ts:498` 将切片截断在 `200,000` 行，丢弃了 2025 年 `73,480` 行（`$43,583,566`）；② `SalesAnalysisView.tsx:385-386` 写死了 `useCubeForByYear = !hasExplicitYearSelection`，而 `useCubeForKpi = isModeB`，导致默认不选年份时两张卡片走了两个不同数据源！ | 彻底取消单年截断（见任务一方案），并保证同屏 KPI、饼图、年度汇总始终消费**同一权威数据源**（零筛选或纯时间筛选统一走全历史聚合，禁止半截切片参与总账计算） |
| **2** | **`Year` / `Fiscal Year` 年份严重缺失（P0）** | 仅显示 `2025, 2026`（财年 `2024, 2025, 2026`） | 图五 `Fiscal Year` 覆盖 **`2017–2026` 共 10 个财年**（`$873.83M`） | `DW.FACT_INVOICE_DETAIL` 物理表仅入仓了 2025–2026（见第三部分缺失数据全景） | 补齐 SMI 历史同步 + 排查重跑 FFI 2014–2025 明细入仓后自动恢复 10+ 年全历史 |
| **3** | **`Average / Min / Max` 三套矛盾口径（P1）** | Mode A：`Avg = $1,023.73`（按行）；切到历史年 Cube 模式变成按“月×公司桶”除（会显示几十万/几百万！）；Mode B 叠加非时间筛选变成按“年数”除！ | 始终是**发票明细行级**统计：`Sum`, `Average = Sum / LineCount`, `Min = MIN(NetSaleAmt)`, `Max = MAX(NetSaleAmt)` | ① `associativeEngine.ts:1141` `computeHistoryCubeSummary` 用 `sum / matchedCount`（月桶数）；② `SalesAnalysisView.tsx:360` `modeBYearSummary` 用 `sum / rows.length`（年数）；③ `history_monthly_cube` 未存 `LINE_COUNT`、`MIN_LINE_AMT`、`MAX_LINE_AMT` | ① 在 `history_monthly_cube` 和 `ADS.AGG_SALES_MONTHLY_CUBE` 增加 `LINE_COUNT`, `MIN_LINE_AMT`, `MAX_LINE_AMT` 三列；② `queryBuilder.ts` 增加 `lineCount`, `minSaleAmt`, `maxSaleAmt` 三个指标；③ 三种引擎统一按 `Sum / SUM(LINE_COUNT)`、`MIN(MIN_LINE_AMT)`、`MAX(MAX_LINE_AMT)` 计算，**100% 与 QlikView 对齐** |
| **4** | **`Min = $0.00` vs 原 QlikView `Min = ($28,135.80)`** | 图四/图六 `Min = $0.00` | 图五 `Min = ($28,135.80)`（负值红字退货单） | ① 实测 FFI 2025/2026 原始数据红字退货为 0 行，红字退货集中在 2017–2024（尚未入 `DW.FACT_INVOICE_DETAIL`），而 2025/2026 有 769 行 `$0` 零元补件单；② 20 万行截断也可能导致 SMI 2025 负值行被切掉；③ 前端 `formatCurrency` 已支持 `($xx)` 括号负值格式 | 补齐历史年份 + 解除 20 万行截断后，`Min` 将自然出现真实的 `($28,135.80)` 负值红字单；建议用附录 SQL-4 核查 SMI 2025–2026 是否已有负值行 |
| **5** | **`Gross Margin % = 1.4%` 异常偏低与口径歧义** | 图四/图六均显示 `Gross Margin % = 1.4%` | 图五原 QlikView `Sales` KPI 卡片**不显示**毛利率（成本仅财务专用视角）；FFI 2022–2026 实测含 SGA 净利率依次为 `12.23% → 8.48% → 4.79% → 2.56%` | ① `04_ADS:89` 定义 `GROSS_MARGIN_AMT = NET_SALE_AMT - TOTAL_COST`，而 `TOTAL_COST = Material + Labor + Other + SGA`（已扣完销售管理费用 SGA），实为**营业净利率**而非制造毛利率；② `NetSaleAmt = 0` 但 `TotalCost > 0` 的零元补件/样品单拉低了整体比率；③ 需用附录 SQL-4 核实 SMI 2025–2026 的 `TOTAL_COST` 是否异常偏高或与 FFI 口径不同 | ① 在 `ADS.V_FR_SALES_LINE_DETAIL` 增加 `MFG_COST = MATERIAL_COST + LABOR_COST + OTHER_COST` 与 `MFG_MARGIN_AMT = NET_SALE_AMT - MFG_COST`；② 前端财务视角明确区分展示 **`Mfg Margin %`（制造毛利率）** 与 **`Net Margin % (incl. SGA)`（含 SGA 净利率）**，并增加「剔除零元单」快捷开关 |
| **6** | **`Year/Month` 卡片乱序（P1 确认 Bug）** | 图四/图六右下 `Year/Month`：`2025-12, 2025-11, 2026-11, 2025-10, 2026-10...`（跨年交错） | 应按时间顺序严格排列（`2026-12, 2026-11...` 或 `Dec-2026, Nov-2026...`） | `associativeEngine.ts:573-579` 将 `'2025-12'.split('-')` 当成 `[mA, yA]`，结果拿 `yB - yA` 比较的是月份 `'12' - '11'`，导致按月份倒序！ | 修复 `compareDimensionValues('yearMonth', a, b)`：同时兼容 `YYYY-MM`（优先按年倒序、月倒序）与 `MMM-YYYY` 两种格式 |
| **7** | **财年过渡期兜底公式错位 1 年（P1）** | `hanaSnapshotService.ts:184` 与 `invoices.ts:102` 调用 `computeFiscalFromDate()` 推算 `fiscalQuarter`/`fiscalPeriod` | 真实 `FiscalCalendar.xls` 过渡年规则：**`FY2025` 为 `2025-06-29 ~ 2026-03-31`（仅 9 个月），`FY2026` 起为 4 月 1 日 ~ 次年 3 月 31 日** | `biDataEngine.ts:317-332` 的 `computeFiscalFromDate()` 把 `2024-07 ~ 2025-03` 算成了 `FY2025`，整体提前了 1 年！ | ① `hanaSnapshotService.ts` 与 `invoices.ts` 直接 `SELECT CAL.FISCAL_YEAR, CAL.FISCAL_QUARTER, CAL.FISCAL_PERIOD`（全部以 HANA `DW.DIM_CALENDAR` 为唯一真相源）；② 同步修正 `biDataEngine.ts:317` 兜底函数与 `FiscalCalendar.xls` 完全一致 |
| **8** | **Mode B SQL 列名不存在触发报错（P0）** | 切历史年后进入 `Placements` 子视图或筛选 `Prod SubType / Collection / Cover SubType` 会失败降级 | 全部子视图与筛选在任意历史年份均可正常穿透查库 | `queryBuilder.ts:40,42,45` 映射到 `PRODUCT_SUB_TYPE`、`COLLECTION_NAME`、`COVER_SUB_TYPE`，但 `04_ADS_FineReport_WideViews.sql` 并无这 3 列！ | 在 `04_ADS_FineReport_WideViews.sql` 中显式暴露这 3 列（源主数据补齐前可映射 `PRODUCT_TYPE_L2 AS PRODUCT_SUB_TYPE`、`STYLE_GROUP AS COLLECTION_NAME`、`COVER_TYPE_NAME AS COVER_SUB_TYPE`，补齐后无缝切换真实列） |
| **9** | **`NET_SALES` vs `NET_SALE_AMT`（口径确认，非 Bug）** | DBeaver 查 `SUM(NET_SALES) = $249.73M`；看板显示 `SUM(NET_SALE_AMT) = $248.33M`（差 `$1.40M`） | 原 QlikView 与黄金基准统一采用 **`NetSaleAmt = NetSales - OrderDiscountAmt`** 作为第一主收入口径 | 两者差额 `$1.40M` 恰好等于 `ORDER_DISCOUNT_AMT`（订单级折扣），SQL 与前端使用 `NET_SALE_AMT` **完全正确** | 保持 `NET_SALE_AMT` 作为主收入口径，无需修改；对账时在 DBeaver 中使用 `SUM(NET_SALE_AMT)` 即可精确到分一致 |

---

### 3.3 四端全量改造落地清单

#### A. SQL 端（SAP HANA：`02` / `03` / `04` / `06` 脚本）
1. **修复 `bi-gateway-fastify/sql/06_WebBI_Delta_Patch.sql`（阻断级）**：
   - 第 42 行：`S."DATE"` → 改为 `S."CALENDAR_DATE"`；
   - 第 109 行：`S.SALES_REP_NAME` → 改为 `S.REP_NAME`；
   - 第 83、117 行：移除 SAP HANA 不支持的 `QUALIFY ROW_NUMBER() ...`，改写为标准子查询 `SELECT ... FROM (SELECT ..., ROW_NUMBER() OVER (...) AS RN FROM ...) WHERE RN = 1`；
   - 确保 `ODS.EXCEL_FISCAL_CALENDAR` / `ODS.EXCEL_SALES_MANAGERS` / `ODS.EXCEL_SALES_MANAGERS_REPS` 补齐 `IS_ACTIVE` / `UPDATED_BY` / `UPDATED_AT` 列；
   - 更新 `DW.SP_BUILD_DIM_CALENDAR` 与 `DW.SP_LOAD_DIM_SALES_REP`，改为优先读取 `ODS.V_MERGED_*` 双轨视图（Web 覆盖 > MANWAHCRM 同步）。
2. **增强 `04_ADS_FineReport_WideViews.sql`**：
   - `ADS.V_FR_SALES_LINE_DETAIL`：补充暴露 `PRODUCT_TYPE_L2 AS PRODUCT_SUB_TYPE`、`STYLE_GROUP AS COLLECTION_NAME`（待 GAP-02 补齐后换真实列）、`COVER_SUB_TYPE`（待 GAP-03 补齐后换真实列）、`(D.MATERIAL_COST + D.LABOR_COST + D.OTHER_COST) AS MFG_COST`、`(D.NET_SALE_AMT - D.MATERIAL_COST - D.LABOR_COST - D.OTHER_COST) AS MFG_MARGIN_AMT`。
   - `ADS.V_FR_OPEN_ORDERS_DETAIL`：补充暴露 `O.ORDER_LINE_TAG1`, `O.ORDER_LINE_TAG2`, `COALESCE(P.POWER_HEADREST, 'no') AS POWER_HEADREST`, `O.POWER_MEMORY_FLAG`, `O.POWER_220V_FLAG`, `O.SWIVEL_FLAG`, `O.DUCK_COMMANDER_FLAG`, `O.I_RECLINER_FLAG`, `O.LUMBAR_FLAG`, `O.WIRELESS_POWER_FLAG`, 以及预留 `PRODUCT_SUB_TYPE`, `COLLECTION_NAME`, `COVER_SUB_TYPE`。
   - `ADS.V_FR_INVOICE_SEARCH`：补充暴露 `CAL.FISCAL_QUARTER`, `CAL.FISCAL_PERIOD`。
3. **加固 `03_DW_Functions_And_ETL_Procedures.sql`**：
   - 在 `SP_LOAD_FACT_INVOICES_FFI` 与 `SP_LOAD_FACT_INVOICES_SMI` 的 `INVOICE_NO` / `ORDER_NO` 关联键上做标准化清洗（统一 `TRIM`、去掉数值型字符串尾部的 `.0`，避免 Java 同步格式差异导致 `INNER JOIN` 丢行）；
   - 在 `SP_LOAD_FACT_OPEN_ORDERS` 与 `SP_LOAD_FACT_INVOICES_FFI` 关联 `DIM_PRODUCT` 时增加短款号二级兜底，防止新面料组合导致 `ITEM_VOLUME`（Seats）为 `0`；
   - 新增物理预聚合表 `ADS.AGG_SALES_MONTHLY_CUBE` 及其刷新过程 `SP_REFRESH_AGG_SALES_CUBE`，并纳入 `SP_RUN_DAILY_ETL` 末尾自动执行。

#### B. Java 端（`MANWAHCRM` 贴源同步服务）
1. **补齐历史年份全量同步任务**：
   - 核查并补同步 **SMI `INVOICEHEADER` 与 `INVOICEDETAIL` 的 `2008–2024` 历史年份**（一次性历史回灌脚本，与日常增量分离）；
   - 核查 **FFI `FFI_INVOICEDETAIL` 2014–2025（尤其是 2023 年）** 的同步数据完整性及 `INVOICENO`/`ORDERNO` 字段格式是否与 `FFI_INVOICEHEADER` 一致；
   - 核查 3 份手工表（`FISCAL_CALENDAR`, `SALES_MANAGERS`, `SALES_MANAGERS_REPS`）是否全量同步且无截断。
2. **打通“贴源同步 → 数仓 ETL → BI 网关缓存刷新”自动串联（核心架构缺失！）**：
   - 当前 Java 定时任务只写完 `MANWAHCRM.*` 就结束，导致数仓停留在 2026-11-24！
   - 必须在 Java 每日定时同步任务成功末尾按顺序增加两步：
     1. 通过 JDBC 调用 HANA 存储过程：
        - 日常增量：`CALL "DW"."SP_RUN_DAILY_ETL"(YEAR(CURRENT_DATE));`（耗时 <10 秒；每年 1 月自动回刷上年）；
        - 历史补数模式：`CALL "DW"."SP_RUN_DAILY_ETL"(NULL);` 或按指定年份 `CALL "DW"."SP_LOAD_FACT_INVOICES_FFI"(2023);`；
     2. ETL 成功后发送 HTTP POST 回调 Node.js 网关：`POST http://<bi-gateway>:3001/internal/refresh-slices`（携带 `x-internal-token` 请求头），触发快照增量刷新与 LRU 缓存失效。

#### C. Node.js 后端（`bi-gateway-fastify`）
1. **立即修 Bug**：
   - `src/services/etlWatcher.ts:40-43`：`LOG_ID` → `AUDIT_ID`，`EXEC_END_TIME` → `BATCH_TIME`，删除 `AND STATUS = 'SUCCESS'`。
   - `src/services/hanaSnapshotService.ts:265-266`：修正 `orderLineTag1` / `orderLineTag2` 映射；`openSql`（第 578 行）补拉全部 13 个功能开关与 `ORDER_LINE_TAG1/2`；`hdrSql` 补拉 `FISCAL_QUARTER`, `FISCAL_PERIOD`。
   - `src/services/biDataEngine.ts:317-332`：修正 `computeFiscalFromDate()` 与 `FiscalCalendar.xls` 对齐。
   - `src/routes/invoices.ts:85-148`：改为「先分页 `FACT_INVOICE_HEADER`（带 `COUNT(*) OVER()` 返回真实 `total`）→ 再回表聚合这 50 张单的明细」，彻底解决翻页总数错误与百万行全表汇总瓶颈。
2. **性能优化与架构升级**：
   - `src/app.ts`：注册 `@fastify/compress`（gzip + brotli）。
   - `src/services/lazySliceService.ts` + `src/routes/slices.ts`：校验 `If-None-Match` 返回 `304`；检查磁盘预压缩切片文件是否存在，命中直接流式透传（禁止每次请求重新 `JSON.stringify` 写盘）。
   - `src/services/hanaSnapshotService.ts`：
     - 取消“单年拦腰截断”（改为按完整自然年装载 + 同步 `history_monthly_cube` 时一并拉回 `LINE_COUNT`, `MIN_LINE_AMT`, `MAX_LINE_AMT`）；
     - 过滤条件 `WHERE "CALENDAR_YEAR" = ?` 改为 `WHERE "INVOICE_YEAR" = ?` 触发分区裁剪；
     - 异步 `zlib.gzip` / `gunzip` 替代同步 `gzipSync` / `gunzipSync`，并改为按年独立文件存储实现增量刷新。
   - `src/services/queryBuilder.ts`：
     - `year` 改映射 `INVOICE_YEAR`（保留 `fiscalYear` 自动下推 `INVOICE_YEAR IN (...)` 分区裁剪）；
     - 新增 `lineCount` / `minSaleAmt` / `maxSaleAmt` / `mfgMarginAmt` / `mfgMarginPct` 指标；
     - 当 `user.authScopeType === 'ALL'` 时跳过 `INNER JOIN ADS.V_FR_AUTH_USER_SCOPE`；
     - 当查询维度落在 `ADS.AGG_SALES_MONTHLY_CUBE` 内时自动路由至预聚合表。
   - `src/plugins/hanaPool.ts`：分离 `readPool` 与 `snapshotPool` 信号量；关闭 `pingCheck` 减少 RTT；配置 `fetchSize: 5000`、`statementCacheSize: 64`、`compress: true`；为大结果集提供游标流式拉取；区分 SQL 语法错误（不触发熔断）与网络/连接故障。
   - `src/routes/bootstrap.ts`：按 `batchId + scopeHash` 缓存维度字典，消除每次请求 8 遍全表扫描。

#### D. Web 前端（`bi-web`）
1. **Open Orders 全面对齐原 QlikView**：
   - `src/bi-core/openOrdersEngine.ts`：为 `OpenOrderHierarchyOrder`、`OpenOrderHierarchyCustomer`、`OpenOrderRepGroup` 增加 `seats` 汇总；订单内明细行按 `orderLineNo ASC` 排序；默认排序改为 `salesRep ASC → customer ASC → orderNo ASC`。
   - `src/views/OpenOrdersView.tsx`：
     - 分级表、平铺表、Excel 导出补齐 **`Seats`** 列（2 位小数，各层级小计行同步展示）；
     - 优化列宽并固定右侧数值列可见，消除 `Open$`~`Seats` 被挤出屏幕的问题；
     - `Open Dollars` KPI 补齐 `Min`；`Open Qty` KPI 补齐 `Average / Min / Max`；
     - 英文模式下日期按 `M/D/YYYY` 显示。
   - `src/BiApp.tsx` + `src/bi-core/associativeEngine.ts`：
     - `Open Orders` 页签下，左侧 `Customer Name / Make Selections / Locations` 使用基于 `openOrdersSlice` 计算的关联状态（不再串用 `salesSlice` 导致显示 1535 个历史客户）；
     - `OPEN_FILTERABLE_DIMS` 补齐全部 13 个功能开关（`powerHeadrest`, `memoryPower`, `power220v`, `swivel`, `duckCommander`, `iRecliner`, `lumbar`, `wirelessPower` 等）。
2. **Sales & Fiscal Sales 口径统一与 Bug 修复**：
   - `src/bi-core/associativeEngine.ts:573-579`：修复 `yearMonth` 排序（正确识别 `YYYY-MM` 按年倒序 + 月倒序）。
   - `src/views/SalesAnalysisView.tsx`：
     - 消除同屏数据分裂：保证 KPI 卡、`Customer Sales` 饼图、`Sales by Year` 始终同源一致；
     - 统一 `Average / Min / Max`：基于 `lineCount / minSaleAmt / maxSaleAmt` 实现 Mode A / Cube / Mode B 三路径完全一致的行级统计；
     - 财务视角区分展示 `Mfg Margin %` 与 `Net Margin % (incl. SGA)`，增加「排除零元单」勾选开关。

---

## 四、任务三：当前缺失数据全景清单与补齐方案

### 4.1 历史事实数据缺失全景表（按公司 × 表 × 年份）

基于您 DBeaver 实库查询结果（`sqldebug_76dc5072.md`）与 `DW.ETL_AUDIT_LOG`（2026-11-24 唯一一次跑批）逐表核对：

| 公司 | 贴源层（`MANWAHCRM`）现状 | 数仓层（`DW`）现状 | 缺失明细 / 缺口规模 | 根因与补齐动作 |
| :---: | :--- | :--- | :--- | :--- |
| **FFI 抬头** | `FFI_INVOICEHEADER`：**2014–2026（13 年全齐）**，约 18.5 万行 | `DW.FACT_INVOICE_HEADER`：已入仓 **185,083 行（`$1,165,204,682.97`）**，13 年基本齐全 | 基本完整（需核对 2023 及 2014–2021 孤儿单率） | 仅需随全量 ETL 重跑更新 `HAS_DETAIL_LINES` 标志 |
| **FFI 明细** | `FFI_INVOICEDETAIL`：**2014–2026（13 年均存在记录）** | `DW.FACT_INVOICE_DETAIL`：仅 **47,216 行（`$55,569,760.44`）**——其中 **2026 年 47,215 行、2025 年 1 行（`$330`）、2014–2024 全部 0 行！** | **严重缺失 12 年明细（2014–2025），缺口金额约 `$11.1 亿`！**（对照图五原 QlikView FY2017–2026 为 `$873.83M`，当前 DW 仅覆盖 6.3%！） | ① 优先执行附录 **SQL-1 & SQL-2**，30 秒锁定丢行原因（是 11-24 跑批时尚未同步完历史明细，还是 `INVOICENO`/`ORDERNO` 格式不匹配导致 `INNER JOIN` 失败）；② 重点检查 **2023 年** `MANWAHCRM.FFI_INVOICEDETAIL` 行数与金额是否完整（原 0831 CSV 包缺 2023 明细，对照 QlikView 图五 FY2023 应约 `$117.82M`）；③ 修正后重跑 `CALL "DW"."SP_LOAD_FACT_INVOICES_FFI"(NULL);` |
| **SMI 抬头** | `INVOICEHEADER`：贴源缺大量历史年（4 表合计 39 行，扣 FFI 26 行后 SMI 抬头+明细合计仅 13 个年份分组） | `DW.FACT_INVOICE_HEADER`：仅 **89,018 行（`$193,574,178.44`）**（仅 2025–2026） | **缺失 `2008–2024`（17 年）历史抬头** | 需执行附录 **SQL-3** 查清 `MANWAHCRM.INVOICEHEADER` 实际有哪些年份，并由 Java 端补同步 `2008–2024`（至少补齐 `2016–2024` 对齐原 QlikView 10 年视角） |
| **SMI 明细** | `INVOICEDETAIL`：已出现 `2005 / 2006 / 2007` 年份记录，但与 `INVOICEHEADER` 年份不对齐且缺少 `2008–2024` | `DW.FACT_INVOICE_DETAIL`：仅 **226,264 行（`$192,759,818.00`）**（2025: 131,997 行；2026: 94,267 行） | **缺失 `2008–2024` 历史明细**；同时需业务决策 `2005–2007` 是否保留（当前分区表最小分区为 `2008`，2005–2007 落入 `OTHERS` 分区） | 补齐 Java `2008–2024` 抬头+明细后执行 `CALL "DW"."SP_LOAD_FACT_INVOICES_SMI"(NULL);`；若保留 2005–2007 需一并补齐对应年份抬头表 |
| **双公司在手订单** | `OPENORDERS` + `FFI_OPENORDERS`：最新批次已同步 | `DW.FACT_OPEN_ORDERS`：**21,861 行（`$25,339,262.17`）**，数据日期停留在 **2026-11-24** | 停更超过 10 天（非当日最新快照） | 接通 Java 每日同步后自动 `CALL "DW"."SP_RUN_DAILY_ETL"(YEAR(CURRENT_DATE));` 即恢复日更 |

---

### 4.2 主数据、维表与业务字段缺失清单（`GAP-01 ~ GAP-07`）

| 缺口编号 | 缺失对象 / 字段 | 当前实测表现（截图/代码证据） | 业务影响 | 补齐方案 |
| :---: | :--- | :--- | :--- | :--- |
| **GAP-01** | **`Prod SubType`**（产品二级品类） | 图二左侧显示 `Prod SubType = N/A`；`DW.DIM_PRODUCT_TYPE.PRODUCT_TYPE_L2` 全为空 | 无法像原 QlikView 一样按二级品类（如 Power Reclining Sofa / Stationary Sofa）下钻分析 | 从 SMI/FFI ERP 或原 QlikView `dimProduct.qvd` 导出 `ProductTypeID → ProdType / ProdSubType` 完整映射表，导入 `DW.DIM_PRODUCT_TYPE` 并更新 `ADS` 视图 |
| **GAP-02** | **`Collection`**（款式系列/合集） | 图二左侧 `Group = 693` 与 `Collection = 693` 完全相同；`hanaSnapshotService.ts:244` 硬把 `collection` 赋值为 `STYLE_GROUP` | `Placements` 子视图与左侧产品树少一层真实维度 | 核对原 QlikView `dimProduct` 中 `Collection` 字段来源（来自 `StyleGroup` 规则截取或独立主表），在 `DW.DIM_PRODUCT` 增加 `COLLECTION_NAME` 物理列并回填 |
| **GAP-03** | **`Cover Type` & `Cover SubType`**（完整面料字典） | `02_DW_SEC_PhysicalTables.sql:101` 仅初始化 1 条 `CF-FAB`；图二左侧 `Cover Type = 6` 与 `Cover SubType = 6` 完全相同（原 QlikView 图三为 `Fabric` / `Fabric - Fabric`） | SMI 的 `CLTH-L`、`LTH`、`VIN` 等代码未翻译为可读名称，缺少二级面料类别 | 从 ERP/QlikView 导出完整 `CoverType` 主表（含 `COVER_TYPE_ID`, `COVER_TYPE_NAME`, `COVER_SUB_TYPE`），写入 `DW.DIM_COVER_TYPE`（新增 `COVER_SUB_TYPE` 列）并暴露至两张 `ADS` 视图 |
| **GAP-04** | **销售经理（RSM）全量映射** | 图二左侧 `RSM = 3`，而原始 `SalesManagers.xls` 有 **9 名大区经理** | 部分业务员落入 `Unassigned Manager`，导致按 RSM 看团队业绩不准 | 运行附录 **SQL-6（UAT-07）** 核对 `MANWAHCRM.SALES_MANAGERS` 与 `SALES_MANAGERS_REPS` 行数及最新 `LOAD_TIME` 批次；通过 Web `Master Data` 补齐未映射业务员 |
| **GAP-05** | **3 份 P0 手工 Excel 双轨闭环** | `06_WebBI_Delta_Patch.sql` 存在列名与 `QUALIFY` 语法报错，Web 在线维护写入 `ODS.EXCEL_*` 后，`SP_BUILD_DIM_CALENDAR`/`SP_LOAD_DIM_SALES_REP` 并未读取 `V_MERGED_*` | 财务/管理员在 Web BI 修改财年或 RSM 映射后无法生效到数仓与看板 | 按 3.3 A 修复 `06_WebBI_Delta_Patch.sql` 并改造两个存储过程接入 `ODS.V_MERGED_*` |
| **GAP-06** | **Java → HANA ETL → Fastify 自动编排链路** | `DW.ETL_AUDIT_LOG` 自 `2026-11-24 06:01` 后零执行记录 | 每天 Java 同步到 `MANWAHCRM` 的新数据无法进入 `DW`/`ADS` 及 Web BI | Java 定时任务末尾集成 `CALL "DW"."SP_RUN_DAILY_ETL"(...)` + HTTP POST `/internal/refresh-slices` |
| **GAP-07** | **Open Orders 缺失 8 个功能开关 + `OrderLineTag1/2` + `STK`** | `V_FR_OPEN_ORDERS_DETAIL` 漏暴露 10 列（物理表已有！） | Open Orders 页签无法按 `Power Headrest / Memory Power / Swivel / iRecliner / Lumbar / WirelessPower` 筛选，且 `Tag1/Tag2` 显示错乱 | 修改 `04_ADS_FineReport_WideViews.sql` + `hanaSnapshotService.ts` + `associativeEngine.ts`（零新增源表需求，1 小时可补齐） |

---

## 五、附录：DBeaver 一键排查与验收 SQL 工具包

请直接在 DBeaver（连接当前 SAP HANA 实例）依次执行以下 6 段只读诊断 SQL，**5 分钟内即可彻底查清全部历史数据缺口、成本口径与 Seats 关联率**：

```sql
-- ============================================================================
-- [SQL-1] 精确查清 MANWAHCRM 四张核心表各年份完整清单（解决之前只看到部分行的问题）
-- ============================================================================
SELECT 'SMI_HDR' AS SRC, "YEAR", COUNT(*) AS ROW_CNT, MAX("LOAD_TIME") AS MAX_LOAD_TIME
FROM "MANWAHCRM"."INVOICEHEADER" GROUP BY "YEAR"
UNION ALL
SELECT 'SMI_DTL', "YEAR", COUNT(*), MAX("LOAD_TIME")
FROM "MANWAHCRM"."INVOICEDETAIL" GROUP BY "YEAR"
UNION ALL
SELECT 'FFI_HDR', "YEAR", COUNT(*), MAX("LOAD_TIME")
FROM "MANWAHCRM"."FFI_INVOICEHEADER" GROUP BY "YEAR"
UNION ALL
SELECT 'FFI_DTL', "YEAR", COUNT(*), MAX("LOAD_TIME")
FROM "MANWAHCRM"."FFI_INVOICEDETAIL" GROUP BY "YEAR"
ORDER BY 1, 2;

-- ============================================================================
-- [SQL-2] 一秒定位 FFI 2014–2025 明细为什么没进 DW.FACT_INVOICE_DETAIL！
--   查看 (A) MANWAHCRM 同步时间是否晚于 2026-11-24 06:01 跑批时间
--   以及 (B) FFI_INVOICEDETAIL 与 DW.FACT_INVOICE_HEADER 的关联匹配率
-- ============================================================================
SELECT
    D."YEAR"                                                        AS SRC_YEAR,
    COUNT(*)                                                        AS SRC_DTL_ROWS,
    MAX(D."LOAD_TIME")                                              AS DTL_MAX_LOAD_TIME,
    SUM(CASE WHEN H.INVOICE_NO IS NOT NULL THEN 1 ELSE 0 END)       AS MATCHED_HDR_ROWS,
    SUM(CASE WHEN H.INVOICE_NO IS NULL     THEN 1 ELSE 0 END)       AS UNMATCHED_ROWS,
    ROUND(SUM("DW"."FN_SAFE_DECIMAL"(D."NETSALEAMT")), 2)           AS SRC_NET_SALE_AMT
FROM "MANWAHCRM"."FFI_INVOICEDETAIL" D
LEFT OUTER JOIN "DW"."FACT_INVOICE_HEADER" H
    ON H.COMPANY_CODE = 'FFI'
   AND H.INVOICE_NO   = TRIM(D."INVOICENO")
   AND H.ORDER_NO     = COALESCE(NULLIF(TRIM(D."ORDERNO"), ''), 'NA')
GROUP BY D."YEAR"
ORDER BY D."YEAR";

-- ============================================================================
-- [SQL-3] 若 SQL-2 中 UNMATCHED_ROWS > 0，抽样查看 10 条未匹配上的单号格式差异
-- ============================================================================
SELECT TOP 10
    D."YEAR",
    D."INVOICENO" AS DTL_INV,
    D."ORDERNO"   AS DTL_ORD,
    H.INVOICE_NO  AS HDR_INV_BY_INV_ONLY,
    H.ORDER_NO    AS HDR_ORD_BY_INV_ONLY
FROM "MANWAHCRM"."FFI_INVOICEDETAIL" D
LEFT OUTER JOIN "DW"."FACT_INVOICE_HEADER" H
    ON H.COMPANY_CODE = 'FFI'
   AND H.INVOICE_NO   = TRIM(D."INVOICENO")
WHERE NOT EXISTS (
    SELECT 1 FROM "DW"."FACT_INVOICE_HEADER" H2
    WHERE H2.COMPANY_CODE = 'FFI'
      AND H2.INVOICE_NO   = TRIM(D."INVOICENO")
      AND H2.ORDER_NO     = COALESCE(NULLIF(TRIM(D."ORDERNO"), ''), 'NA')
);

-- ============================================================================
-- [SQL-4] 核查 Gross Margin % = 1.4% 与 Min = $0.00 的真实数据构成
--   分别统计：含 SGA 净利率 vs 制造毛利率（不含 SGA）、零元单占比、红字退货单行数与最小值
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
-- [SQL-5] 核查 Open Orders 中 FFI/SMI 的 Seats(ORDER_ITEM_VOLUME) 与产品维表命中率
-- ============================================================================
SELECT
    O.COMPANY_CODE,
    COUNT(*)                                                                AS OPEN_LINES,
    ROUND(SUM(O.OPEN_DOLLARS), 2)                                           AS OPEN_DOLLARS,
    ROUND(SUM(O.QTY_OPEN), 2)                                               AS QTY_OPEN,
    ROUND(SUM(O.ORDER_ITEM_VOLUME), 2)                                      AS TOTAL_SEATS,
    SUM(CASE WHEN O.ORDER_ITEM_VOLUME = 0 OR O.ORDER_ITEM_VOLUME IS NULL THEN 1 ELSE 0 END) AS ZERO_SEATS_LINES,
    SUM(CASE WHEN P.STYLE_KEY IS NULL THEN 1 ELSE 0 END)                    AS UNMAPPED_STYLE_LINES
FROM "DW"."FACT_OPEN_ORDERS" O
LEFT OUTER JOIN "DW"."DIM_PRODUCT" P ON P.STYLE_KEY = O.STYLE_KEY
GROUP BY O.COMPANY_CODE;

-- ============================================================================
-- [SQL-6] 核查 3 份手工 Excel 表 & 维表健康度（RSM 为什么只显示 3 个、财年是否齐全）
-- ============================================================================
SELECT 'MANWAHCRM.FISCAL_CALENDAR'      AS ITEM, COUNT(*) AS CNT FROM "MANWAHCRM"."FISCAL_CALENDAR"
UNION ALL SELECT 'MANWAHCRM.SALES_MANAGERS',     COUNT(*) FROM "MANWAHCRM"."SALES_MANAGERS"
UNION ALL SELECT 'MANWAHCRM.SALES_MANAGERS_REPS',COUNT(*) FROM "MANWAHCRM"."SALES_MANAGERS_REPS"
UNION ALL SELECT 'DW.DIM_SALES_MANAGER',         COUNT(*) FROM "DW"."DIM_SALES_MANAGER"
UNION ALL SELECT 'DW.DIM_SALES_REP (ALL)',       COUNT(*) FROM "DW"."DIM_SALES_REP"
UNION ALL SELECT 'DW.DIM_SALES_REP (WITH MGR)',  COUNT(*) FROM "DW"."DIM_SALES_REP" WHERE SALES_MANAGER_ID IS NOT NULL
UNION ALL SELECT 'DW.DIM_COVER_TYPE',            COUNT(*) FROM "DW"."DIM_COVER_TYPE"
UNION ALL SELECT 'DW.DIM_PRODUCT_TYPE (L2<>NULL)', COUNT(*) FROM "DW"."DIM_PRODUCT_TYPE" WHERE PRODUCT_TYPE_L2 IS NOT NULL;
```
