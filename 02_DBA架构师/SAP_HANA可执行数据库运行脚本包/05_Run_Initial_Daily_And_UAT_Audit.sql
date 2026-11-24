-- ============================================================================
-- Script:  05_Run_Initial_Daily_And_UAT_Audit.sql
-- Purpose: 首次全量运行、日常增量调度、初始 RBAC 种子授权与 UAT-00 ~ UAT-07 全自动对账脚本
-- Target:  SAP HANA 2.0 SPS05+ / SAP HANA Cloud
-- Usage:   按顺序第 6 步（最后一步）执行；其中 STEP 5.1 用于首次上线，STEP 5.2 用于每日增量运维
-- ============================================================================

-- ----------------------------------------------------------------------------
-- STEP 5.1 首次上线：全量运行 ETL（覆盖所有历史年份，幂等可重复执行）
-- ----------------------------------------------------------------------------
CALL "DW"."SP_RUN_DAILY_ETL"(NULL);

-- ----------------------------------------------------------------------------
-- STEP 5.2 日常运维调度（由 Java 后端写完 MANWAHCRM 17 表后自动触发，仅重算当年增量分区）
--   注：日常跑批时执行下面这 1 句即可（耗时通常 < 10 秒）；每年 1 月份存储过程自动补刷上一年。
-- ----------------------------------------------------------------------------
-- CALL "DW"."SP_RUN_DAILY_ETL"(YEAR(CURRENT_DATE));

-- ----------------------------------------------------------------------------
-- STEP 5.3 初始 RBAC 权限种子（保障帆软管理员账号首次打开 6 套 CPT 即刻有数，按实际账号替换）
-- ----------------------------------------------------------------------------
UPSERT "SEC"."USER_CUSTOMER_AUTH" ("FINE_USERNAME", "AUTH_SCOPE_TYPE", "SCOPE_VALUE", "IS_ACTIVE")
VALUES ('admin', 'ALL', 'ALL', 1) WITH PRIMARY KEY;

UPSERT "SEC"."USER_TAB_ACCESS" (
    "FINE_USERNAME", "CAN_VIEW_SALES", "CAN_VIEW_FISCAL_SALES",
    "CAN_VIEW_OPEN_ORDERS", "CAN_VIEW_INVOICE_SEARCH", "CAN_VIEW_COST_AND_MARGIN"
) VALUES ('admin', 1, 1, 1, 1, 1) WITH PRIMARY KEY;

-- 示例：按大区经理 / 单个业务员授权（按需取消注释并替换真实帆软登录名与代码）
/*
UPSERT "SEC"."USER_CUSTOMER_AUTH" ("FINE_USERNAME", "AUTH_SCOPE_TYPE", "SCOPE_VALUE", "IS_ACTIVE")
VALUES ('rep_demo_user', 'REP', 'SMI-105', 1) WITH PRIMARY KEY;

UPSERT "SEC"."USER_TAB_ACCESS" (
    "FINE_USERNAME", "CAN_VIEW_SALES", "CAN_VIEW_FISCAL_SALES",
    "CAN_VIEW_OPEN_ORDERS", "CAN_VIEW_INVOICE_SEARCH", "CAN_VIEW_COST_AND_MARGIN"
) VALUES ('rep_demo_user', 1, 1, 1, 1, 0) WITH PRIMARY KEY;
*/

-- ============================================================================
-- STEP 5.4 全链路自动化验收对账 (UAT-00 ~ UAT-06)
-- ============================================================================

-- [UAT-00] 查看最近一次全链路 ETL 审计日志（确认含 START -> 各子步骤 -> DONE，无报错中断）
SELECT TOP 30
    AUDIT_ID,
    BATCH_TIME,
    STEP_NAME,
    TARGET_TABLE,
    ROW_COUNT_LOADED,
    CONTROL_AMOUNT,
    ANOMALY_COUNT,
    NOTES
FROM "DW"."ETL_AUDIT_LOG"
ORDER BY AUDIT_ID DESC;

-- [UAT-01] 维表健康度与去重验证（DIM_PRODUCT 必须无重复 STYLE_KEY，DIM_CUSTOMER 应覆盖双公司）
SELECT 'DW.DIM_CALENDAR'            AS TABLE_NAME, COUNT(*) AS ROW_CNT FROM "DW"."DIM_CALENDAR"
UNION ALL SELECT 'DW.DIM_SALES_REP',                COUNT(*) FROM "DW"."DIM_SALES_REP"
UNION ALL SELECT 'DW.DIM_CUSTOMER (SMI)',           COUNT(*) FROM "DW"."DIM_CUSTOMER" WHERE COMPANY_CODE = 'SMI'
UNION ALL SELECT 'DW.DIM_CUSTOMER (FFI)',           COUNT(*) FROM "DW"."DIM_CUSTOMER" WHERE COMPANY_CODE = 'FFI'
UNION ALL SELECT 'DW.DIM_PRODUCT (SMI)',            COUNT(*) FROM "DW"."DIM_PRODUCT" WHERE COMPANY_CODE = 'SMI'
UNION ALL SELECT 'DW.DIM_PRODUCT (FFI)',            COUNT(*) FROM "DW"."DIM_PRODUCT" WHERE COMPANY_CODE = 'FFI'
UNION ALL SELECT 'DW.BRIDGE_PRODUCT_STYLE_GROUP',   COUNT(*) FROM "DW"."BRIDGE_PRODUCT_STYLE_GROUP";

-- [UAT-02] 双公司发票明细年度控制总账（FFI 2022/2024/2025/2026 应与黄金基准精确到分一致）
--   FFI 黄金基准参考：
--     2022: 63,820 行 | NetSaleAmt = 96,835,607.99 | TotalCost = 84,993,014.74
--     2024: 61,551 行 | NetSaleAmt = 99,032,074.95 | TotalCost = 90,638,247.68
--     2025: 57,158 行 | NetSaleAmt = 68,489,858.69 | TotalCost = 65,206,311.45
--     2026: 33,142 行 | NetSaleAmt = 40,282,715.86 | TotalCost = 39,253,176.32
SELECT
    COMPANY_CODE,
    INVOICE_YEAR,
    COUNT(*)                                                AS DETAIL_ROWS,
    COUNT(DISTINCT INVOICE_NO)                              AS DISTINCT_INVOICES,
    ROUND(SUM(QTY_SHIPPED), 2)                              AS QTY_SHIPPED,
    ROUND(SUM(GROSS_SALES), 2)                              AS GROSS_SALES,
    ROUND(SUM(ORDER_DISCOUNT_AMT), 2)                       AS ORDER_DISCOUNT_AMT,
    ROUND(SUM(NET_SALE_AMT), 2)                             AS DETAIL_NET_SALE_AMT,
    ROUND(SUM(TOTAL_COST), 2)                               AS TOTAL_COST,
    ROUND(SUM(GROSS_MARGIN_AMT), 2)                         AS GROSS_MARGIN_AMT,
    CASE WHEN SUM(NET_SALE_AMT) <> 0
         THEN ROUND(SUM(GROSS_MARGIN_AMT) / SUM(NET_SALE_AMT) * 100, 2)
         ELSE 0 END                                         AS GROSS_MARGIN_PCT
FROM "ADS"."V_FR_SALES_LINE_DETAIL"
GROUP BY COMPANY_CODE, INVOICE_YEAR
ORDER BY COMPANY_CODE, INVOICE_YEAR;

-- [UAT-03] 发票抬头零扇出验证（对比 DW.FACT_INVOICE_HEADER vs ADS.V_FR_SALES_INVOICE_HEADER 差额必须为 0.00）
--   FFI 黄金抬头净额参考：2022=100,425,154.38 | 2023=118,314,011.82 | 2024=100,518,362.14 | 2025=70,083,872.34 | 2026=41,169,219.73
SELECT
    H.COMPANY_CODE,
    H.INVOICE_YEAR,
    COUNT(*)                                                AS HEADER_COUNT,
    SUM(CASE WHEN H.HAS_DETAIL_LINES = 0 THEN 1 ELSE 0 END) AS ORPHAN_HEADER_COUNT,
    ROUND(SUM(H.INV_HDR_NET_SALES), 2)                      AS TRUE_HDR_NET_SALES,
    ROUND(SUM(H.FREIGHT_AMT), 2)                            AS TOTAL_FREIGHT_AMT,
    ROUND(SUM(H.FUEL_SURCHARGE), 2)                         AS TOTAL_FUEL_SURCHARGE
FROM "ADS"."V_FR_SALES_INVOICE_HEADER" H
GROUP BY H.COMPANY_CODE, H.INVOICE_YEAR
ORDER BY H.COMPANY_CODE, H.INVOICE_YEAR;

-- [UAT-04] 在手未结订单双公司控制总账（参考基准：SMI=13,325行 / $12,358,327.50；FFI=9,066行 / $9,566,519.76）
SELECT
    COMPANY_CODE,
    COUNT(*)                        AS OPEN_ROWS,
    COUNT(DISTINCT ORDER_NO)        AS DISTINCT_ORDERS,
    COUNT(DISTINCT CUSTOMER_KEY)    AS DISTINCT_CUSTOMERS,
    ROUND(SUM(OPEN_DOLLARS), 2)     AS TOTAL_OPEN_DOLLARS,
    ROUND(SUM(QTY_OPEN), 2)         AS TOTAL_QTY_OPEN,
    ROUND(SUM(QTY_COMPLETE), 2)     AS TOTAL_QTY_COMPLETE,
    ROUND(SUM(QTY_SCHEDULED), 2)    AS TOTAL_QTY_SCHEDULED,
    SUM(IS_NEGATIVE_SCHEDULED)      AS NEG_SCHED_ANOMALY_CNT,
    SUM(IS_ABNORMAL_ORDER_DATE)     AS ABNORMAL_DATE_CNT
FROM "ADS"."V_FR_OPEN_ORDERS_DETAIL"
GROUP BY COMPANY_CODE
ORDER BY COMPANY_CODE;

-- [UAT-05] 发票检索宽表 1:1 零膨胀核验（行数必须严格等于 DW.FACT_INVOICE_HEADER）
SELECT
    (SELECT COUNT(*) FROM "DW"."FACT_INVOICE_HEADER")  AS PHYS_HEADER_ROWS,
    (SELECT COUNT(*) FROM "ADS"."V_FR_INVOICE_SEARCH") AS VIEW_SEARCH_ROWS,
    (SELECT COUNT(*) FROM "DW"."FACT_INVOICE_HEADER")
      - (SELECT COUNT(*) FROM "ADS"."V_FR_INVOICE_SEARCH") AS DIFF_MUST_BE_ZERO
FROM DUMMY;

-- [UAT-06] 行级权限视图与未匹配维表孤儿键巡检（定位孤儿客户或未建档款式）
SELECT
    'AUTH_ADMIN_CUSTOMERS' AS CHECK_ITEM,
    COUNT(*) AS RECORD_CNT
FROM "ADS"."V_FR_AUTH_USER_SCOPE"
WHERE FINE_USERNAME = 'admin'
UNION ALL
SELECT
    'UNMAPPED_CUSTOMERS_IN_SALES',
    COUNT(DISTINCT CUSTOMER_KEY)
FROM "ADS"."V_FR_SALES_LINE_DETAIL"
WHERE CUSTOMER_NAME = 'Unmapped Customer'
UNION ALL
SELECT
    'UNMAPPED_STYLES_IN_SALES',
    COUNT(DISTINCT STYLE_KEY)
FROM "ADS"."V_FR_SALES_LINE_DETAIL"
WHERE STYLE_GROUP = 'Unassigned';

-- [UAT-07] 3 张手工 Excel 同步表入仓核验（预期：经理=9行，财年季度仅 Q1~Q4 无 FQ*，已匹配经理的业务员>0）
SELECT 'ODS.V_SRC_FISCAL_CALENDAR'      AS CHECK_ITEM, COUNT(*) AS RECORD_CNT FROM "ODS"."V_SRC_FISCAL_CALENDAR"
UNION ALL SELECT 'ODS.V_SRC_SALES_MANAGERS',           COUNT(*) FROM "ODS"."V_SRC_SALES_MANAGERS"
UNION ALL SELECT 'ODS.V_SRC_SALES_MANAGERS_REPS',      COUNT(*) FROM "ODS"."V_SRC_SALES_MANAGERS_REPS"
UNION ALL SELECT 'DW.DIM_SALES_MANAGER',               COUNT(*) FROM "DW"."DIM_SALES_MANAGER"
UNION ALL SELECT 'DW.DIM_SALES_REP (MAPPED_MGR)',      COUNT(*) FROM "DW"."DIM_SALES_REP" WHERE SALES_MANAGER_ID IS NOT NULL
UNION ALL SELECT 'DW.DIM_CALENDAR (BAD_FQ_FORMAT)',    COUNT(*) FROM "DW"."DIM_CALENDAR" WHERE FISCAL_QUARTER LIKE 'FQ%';

-- ============================================================================
-- STEP 5.5 应急重跑与分区运维参考（按需手动执行）
-- ============================================================================
/*
-- 场景 A：仅重跑某一年（例如补灌 2023 年 FFI_INVOICEDETAIL 后）
CALL "DW"."SP_LOAD_FACT_INVOICES_FFI"(2023);

-- 场景 B：2028 年跨年前扩充 RANGE 分区
ALTER TABLE "DW"."FACT_INVOICE_HEADER" ADD PARTITION VALUE = 2028;
ALTER TABLE "DW"."FACT_INVOICE_DETAIL" ADD PARTITION VALUE = 2028;

-- 场景 C：核查各年份物理分区记录数与冷热内存占用
SELECT TABLE_NAME, PART_ID, RECORD_COUNT, LOAD_UNIT, ROUND(MEMORY_SIZE_IN_TOTAL/1024/1024, 2) AS MEM_MB
FROM SYS.M_CS_TABLES
WHERE SCHEMA_NAME = 'DW'
  AND TABLE_NAME IN ('FACT_INVOICE_HEADER', 'FACT_INVOICE_DETAIL')
ORDER BY TABLE_NAME, PART_ID;
*/
