-- ============================================================================
-- Script:  06_WebBI_Delta_Patch.sql
-- Purpose: SMI & FFI Web BI v3.0 增量补丁脚本（PATCH-01 ~ PATCH-04）
-- Target:  SAP HANA 2.0 SPS05+ / SAP HANA Cloud
-- Usage:   在 00~05*.sql 之后执行，补齐双轨主数据优先视图、Tag字段与配置表
-- ============================================================================

-- 0) 创建 WEB_BI 专属 Schema
DO BEGIN
    DECLARE v_cnt INTEGER := 0;
    SELECT COUNT(*) INTO v_cnt FROM SYS.SCHEMAS WHERE SCHEMA_NAME = 'WEB_BI';
    IF :v_cnt = 0 THEN
        EXEC 'CREATE SCHEMA "WEB_BI"';
    END IF;
END;

-- ----------------------------------------------------------------------------
-- PATCH-01: 双轨优先主数据视图 (Web 在线维护 ODS.EXCEL_* 优先级 1 > MANWAHCRM 同步优先级 2)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW "ODS"."V_MERGED_FISCAL_CALENDAR" AS
SELECT
    CAL_DATE,
    FISCAL_YEAR,
    FISCAL_QUARTER,
    FISCAL_PERIOD,
    SOURCE_TRACK,
    UPDATED_BY,
    UPDATED_AT
FROM (
    SELECT
        E."DATE" AS CAL_DATE,
        E.FISCAL_YEAR,
        E.FISCAL_QUARTER,
        E.FISCAL_PERIOD,
        'WEB_OVERRIDE' AS SOURCE_TRACK,
        E.UPDATED_BY,
        E.UPDATED_AT,
        ROW_NUMBER() OVER (PARTITION BY E."DATE" ORDER BY E.UPDATED_AT DESC) AS RN
    FROM "ODS"."EXCEL_FISCAL_CALENDAR" E
    UNION ALL
    SELECT
        S."DATE" AS CAL_DATE,
        S.FISCAL_YEAR,
        S.FISCAL_QUARTER,
        S.FISCAL_PERIOD,
        'MANWAHCRM_SYNC' AS SOURCE_TRACK,
        'SYSTEM_SYNC' AS UPDATED_BY,
        CURRENT_UTCTIMESTAMP AS UPDATED_AT,
        10 AS RN
    FROM "ODS"."V_SRC_FISCAL_CALENDAR" S
) T
WHERE RN = 1;

CREATE OR REPLACE VIEW "ODS"."V_MERGED_SALES_MANAGERS" AS
SELECT
    SALES_MANAGER_ID,
    SALES_MANAGER_NAME,
    IS_ACTIVE,
    SOURCE_TRACK,
    UPDATED_BY,
    UPDATED_AT
FROM (
    SELECT
        E.SALES_MANAGER_ID,
        E.SALES_MANAGER_NAME,
        E.IS_ACTIVE,
        'WEB_OVERRIDE' AS SOURCE_TRACK,
        E.UPDATED_BY,
        E.UPDATED_AT,
        1 AS PRIORITY_RANK
    FROM "ODS"."EXCEL_SALES_MANAGERS" E
    UNION ALL
    SELECT
        S.SALES_MANAGER_ID,
        S.SALES_MANAGER_NAME,
        1 AS IS_ACTIVE,
        'MANWAHCRM_SYNC' AS SOURCE_TRACK,
        'SYSTEM_SYNC' AS UPDATED_BY,
        CURRENT_UTCTIMESTAMP AS UPDATED_AT,
        2 AS PRIORITY_RANK
    FROM "ODS"."V_SRC_SALES_MANAGERS" S
) T
QUALIFY ROW_NUMBER() OVER (PARTITION BY SALES_MANAGER_ID ORDER BY PRIORITY_RANK ASC) = 1;

CREATE OR REPLACE VIEW "ODS"."V_MERGED_SALES_MANAGERS_REPS" AS
SELECT
    COMPANY_CODE,
    SALES_REP_CODE,
    SALES_REP_NAME,
    SALES_MANAGER_ID,
    SOURCE_TRACK,
    UPDATED_BY,
    UPDATED_AT
FROM (
    SELECT
        E.COMPANY_CODE,
        E.SALES_REP_CODE,
        E.SALES_REP_NAME,
        E.SALES_MANAGER_ID,
        'WEB_OVERRIDE' AS SOURCE_TRACK,
        E.UPDATED_BY,
        E.UPDATED_AT,
        1 AS PRIORITY_RANK
    FROM "ODS"."EXCEL_SALES_MANAGERS_REPS" E
    UNION ALL
    SELECT
        S.COMPANY_CODE,
        S.SALES_REP_CODE,
        S.SALES_REP_NAME,
        S.SALES_MANAGER_ID,
        'MANWAHCRM_SYNC' AS SOURCE_TRACK,
        'SYSTEM_SYNC' AS UPDATED_BY,
        CURRENT_UTCTIMESTAMP AS UPDATED_AT,
        2 AS PRIORITY_RANK
    FROM "ODS"."V_SRC_SALES_MANAGERS_REPS" S
) T
QUALIFY ROW_NUMBER() OVER (PARTITION BY COMPANY_CODE, SALES_REP_CODE ORDER BY PRIORITY_RANK ASC) = 1;

-- ----------------------------------------------------------------------------
-- PATCH-02: 在手订单补充 ORDER_LINE_TAG1 / ORDER_LINE_TAG2 透传字段
-- ----------------------------------------------------------------------------
-- ALTER TABLE "DW"."FACT_OPEN_ORDERS" ADD ("ORDER_LINE_TAG1" NVARCHAR(100), "ORDER_LINE_TAG2" NVARCHAR(100));

-- ----------------------------------------------------------------------------
-- PATCH-03: 细粒度功能权限表 + 书签表 + Phase 2 布局持久化表
-- ----------------------------------------------------------------------------
CREATE COLUMN TABLE "SEC"."USER_ROLE_POLICY" (
    "FINE_USERNAME"        NVARCHAR(100) NOT NULL,
    "CAN_VIEW_COST"        TINYINT       DEFAULT 0 NOT NULL, -- 1=财务/高管可见成本与毛利; 0=普通业务员物理裁剪
    "CAN_EXPORT_RAW"       TINYINT       DEFAULT 1 NOT NULL, -- 1=允许导出明细 Excel/CSV
    "CAN_EDIT_MASTER_DATA" TINYINT       DEFAULT 0 NOT NULL, -- 1=允许在线维护财年/销售经理映射
    "UPDATED_BY"           NVARCHAR(100),
    "UPDATED_AT"           TIMESTAMP     DEFAULT CURRENT_UTCTIMESTAMP,
    PRIMARY KEY ("FINE_USERNAME")
) PAGE LOADABLE;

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

CREATE COLUMN TABLE "WEB_BI"."USER_LAYOUT" (
    "FINE_USERNAME"   NVARCHAR(100) NOT NULL,
    "SHEET_ID"        NVARCHAR(50)  NOT NULL,
    "LAYOUT_JSON"     NCLOB         NOT NULL,
    "UPDATED_AT"      TIMESTAMP     DEFAULT CURRENT_UTCTIMESTAMP,
    PRIMARY KEY ("FINE_USERNAME", "SHEET_ID")
) PAGE LOADABLE;

-- ----------------------------------------------------------------------------
-- PATCH-04: 预留字段约定（在 GAP-01~03 源维表补齐前由视图返回 COALESCE(..., 'Unmapped')）
--   - COVER_SUB_TYPE
--   - PRODUCT_SUB_TYPE
--   - COLLECTION_NAME
-- ----------------------------------------------------------------------------

-- ----------------------------------------------------------------------------
-- PATCH-05: QlikView 级报表对象批注表 (Notes 协同注释与视角快照回放)
-- ----------------------------------------------------------------------------
CREATE COLUMN TABLE "WEB_BI"."OBJECT_NOTES" (
    "NOTE_ID"      NVARCHAR(64)  NOT NULL,
    "SHEET_ID"     NVARCHAR(50)  NOT NULL,
    "PANEL_ID"     NVARCHAR(80)  NOT NULL,
    "AUTHOR"       NVARCHAR(100) NOT NULL,
    "CONTENT"      NCLOB         NOT NULL,
    "STATE_JSON"   NCLOB,
    "IS_SHARED"    TINYINT       DEFAULT 1 NOT NULL,
    "CREATED_AT"   TIMESTAMP     DEFAULT CURRENT_UTCTIMESTAMP,
    PRIMARY KEY ("NOTE_ID")
) PAGE LOADABLE;

