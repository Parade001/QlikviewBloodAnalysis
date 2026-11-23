-- ============================================================================
-- Script:  02_DW_SEC_PhysicalTables.sql
-- Purpose: 创建 DW 核心列存维度表 (8维+1桥接)、RANGE 分区事实表 (含 NSE 冷分区)、SEC 权限表与 ETL 审计日志表
-- Target:  SAP HANA 2.0 SPS05+ / SAP HANA Cloud (COLUMN TABLE)
-- Usage:   按顺序第 3 步执行（紧随 01_ODS_AdapterViews_And_ConfigTables.sql 之后）
-- Note:    脚本使用幂等检查（仅在表不存在时建表），重跑不会误删已入仓数据；
--          若需彻底推倒重建，请先按需手动 DROP 表后再执行。
-- ============================================================================

DO
BEGIN
    DECLARE LV_CNT INTEGER;

    -- ------------------------------------------------------------------------
    -- 1. DW.DIM_COMPANY (双公司维表)
    -- ------------------------------------------------------------------------
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'DW' AND TABLE_NAME = 'DIM_COMPANY';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "DW"."DIM_COMPANY" (
                "COMPANY_CODE"     NVARCHAR(10)  NOT NULL,
                "COMPANY_NAME"     NVARCHAR(100) NOT NULL,
                "COMPANY_SHORT_CN" NVARCHAR(50)  NOT NULL,
                PRIMARY KEY ("COMPANY_CODE")
            )
        ';
    END IF;

    -- ------------------------------------------------------------------------
    -- 2. DW.DIM_CALENDAR (标准日历与财年维表)
    -- ------------------------------------------------------------------------
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'DW' AND TABLE_NAME = 'DIM_CALENDAR';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "DW"."DIM_CALENDAR" (
                "DATE_KEY"             INTEGER      NOT NULL,
                "QLIK_DATE_SERIAL"     INTEGER      NOT NULL,
                "FULL_DATE"            DATE         NOT NULL,
                "CALENDAR_YEAR"        INTEGER      NOT NULL,
                "CALENDAR_QUARTER"     TINYINT      NOT NULL,
                "QUARTER_LABEL"        NVARCHAR(4)  NOT NULL,
                "YEAR_QTR"             NVARCHAR(10) NOT NULL,
                "CALENDAR_MONTH"       TINYINT      NOT NULL,
                "MONTH_SHORT_NAME"     NVARCHAR(10) NOT NULL,
                "MONTH_YEAR"           NVARCHAR(15) NOT NULL,
                "YEAR_MONTH"           NVARCHAR(7)  NOT NULL,
                "CALENDAR_WEEK"        TINYINT      NOT NULL,
                "CALENDAR_DAY"         TINYINT      NOT NULL,
                "YYYYMMDD"             NVARCHAR(8)  NOT NULL,
                "FISCAL_YEAR"          INTEGER      NOT NULL,
                "FISCAL_QUARTER"       NVARCHAR(10) NOT NULL,
                "FISCAL_PERIOD"        INTEGER      NOT NULL,
                "FISCAL_YEAR_PERIOD"   NVARCHAR(15) NOT NULL,
                "PRIOR_YEAR_DATE_KEY"  INTEGER,
                PRIMARY KEY ("DATE_KEY")
            )
        ';
    END IF;

    -- ------------------------------------------------------------------------
    -- 3. DW.DIM_SALES_MANAGER (销售大区经理维表)
    -- ------------------------------------------------------------------------
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'DW' AND TABLE_NAME = 'DIM_SALES_MANAGER';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "DW"."DIM_SALES_MANAGER" (
                "SALES_MANAGER_ID"   NVARCHAR(50)  NOT NULL,
                "SALES_MANAGER_NAME" NVARCHAR(150) NOT NULL,
                PRIMARY KEY ("SALES_MANAGER_ID")
            )
        ';
    END IF;

    -- ------------------------------------------------------------------------
    -- 4. DW.DIM_SALES_REP (双公司业务员维表)
    -- ------------------------------------------------------------------------
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'DW' AND TABLE_NAME = 'DIM_SALES_REP';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "DW"."DIM_SALES_REP" (
                "SALES_REP_KEY"    NVARCHAR(65)  NOT NULL,
                "COMPANY_CODE"     NVARCHAR(10)  NOT NULL,
                "SALES_REP_CODE"   NVARCHAR(50)  NOT NULL,
                "SALES_REP_NAME"   NVARCHAR(150) NOT NULL,
                "SALES_MANAGER_ID" NVARCHAR(50),
                PRIMARY KEY ("SALES_REP_KEY")
            )
        ';
    END IF;

    -- ------------------------------------------------------------------------
    -- 5. DW.DIM_CUSTOMER (双公司统一客户维表 + SFI 2跳映射大客户组)
    -- ------------------------------------------------------------------------
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'DW' AND TABLE_NAME = 'DIM_CUSTOMER';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "DW"."DIM_CUSTOMER" (
                "CUSTOMER_KEY"            NVARCHAR(65)  NOT NULL,
                "COMPANY_CODE"            NVARCHAR(10)  NOT NULL,
                "CUSTOMER_CODE"           NVARCHAR(50)  NOT NULL,
                "CUSTOMER_NAME"           NVARCHAR(200) NOT NULL,
                "CUSTOMER_NAME_NUMBER"    NVARCHAR(260) NOT NULL,
                "SALES_REP_CODE"          NVARCHAR(50),
                "SALES_REP_KEY"           NVARCHAR(65),
                "CUSTOMER_GROUP"          NVARCHAR(150),
                "SOMO_CUSTOMER_CODE"      NVARCHAR(50),
                "CUSTOMER_GROUP_SFI"      NVARCHAR(150) NOT NULL,
                "AUTH_ID"                 NVARCHAR(65)  NOT NULL,
                "CUSTOMER_RECORD_COUNTER" TINYINT DEFAULT 1 NOT NULL,
                PRIMARY KEY ("CUSTOMER_KEY")
            )
        ';
    END IF;

    -- ------------------------------------------------------------------------
    -- 6. DW.DIM_PRODUCT_TYPE (产品大类与费率维表)
    -- ------------------------------------------------------------------------
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'DW' AND TABLE_NAME = 'DIM_PRODUCT_TYPE';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "DW"."DIM_PRODUCT_TYPE" (
                "PRODUCT_TYPE_ID"        NVARCHAR(50)  NOT NULL,
                "PRODUCT_TYPE_ID_PARENT" NVARCHAR(50),
                "PRODUCT_TYPE_NAME"      NVARCHAR(150) NOT NULL,
                "PRODUCT_TYPE_L1"        NVARCHAR(150),
                "PRODUCT_TYPE_L2"        NVARCHAR(150),
                "PRODUCT_TYPE_L3"        NVARCHAR(150),
                "PRODUCT_TYPE_PATH"      NVARCHAR(500),
                "DEFAULT_WEIGHT"         DECIMAL(18,4),
                "SHIPPER_RATE"           DECIMAL(18,4),
                "CHECKER_RATE"           DECIMAL(18,4),
                PRIMARY KEY ("PRODUCT_TYPE_ID")
            )
        ';
    END IF;

    -- ------------------------------------------------------------------------
    -- 7. DW.DIM_COVER_TYPE (面料/皮质分类维表)
    -- ------------------------------------------------------------------------
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'DW' AND TABLE_NAME = 'DIM_COVER_TYPE';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "DW"."DIM_COVER_TYPE" (
                "COVER_TYPE_ID"        NVARCHAR(50)  NOT NULL,
                "COVER_TYPE_ID_PARENT" NVARCHAR(50),
                "COVER_TYPE_NAME"      NVARCHAR(150) NOT NULL,
                "COVER_TYPE_L1"        NVARCHAR(150),
                "COVER_TYPE_L2"        NVARCHAR(150),
                "COVER_TYPE_PATH"      NVARCHAR(500),
                PRIMARY KEY ("COVER_TYPE_ID")
            )
        ';
    END IF;

    -- ------------------------------------------------------------------------
    -- 8. DW.DIM_PRODUCT (已去重双公司唯一款式表，含 SMI BOL 物流码)
    -- ------------------------------------------------------------------------
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'DW' AND TABLE_NAME = 'DIM_PRODUCT';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "DW"."DIM_PRODUCT" (
                "STYLE_KEY"           NVARCHAR(320) NOT NULL,
                "COMPANY_CODE"        NVARCHAR(10)  NOT NULL,
                "STYLE"               NVARCHAR(100) NOT NULL,
                "STYLE_FUSION_FULL"   NVARCHAR(300),
                "PARSED_CONFIG_LIST"  NVARCHAR(300),
                "PRIMARY_STYLE_GROUP" NVARCHAR(150),
                "STYLE_GROUP_COUNT"   INTEGER DEFAULT 1 NOT NULL,
                "BOL_CODE"            NVARCHAR(50),
                "BOL_DESCRIPTION"     NVARCHAR(200),
                "ITEM_VOLUME"         DECIMAL(18,4) DEFAULT 0 NOT NULL,
                "PRODUCT_TYPE_ID"     NVARCHAR(50),
                "POWER_HEADREST"      NVARCHAR(10) DEFAULT ''no'' NOT NULL,
                PRIMARY KEY ("STYLE_KEY")
            )
        ';
    END IF;

    -- ------------------------------------------------------------------------
    -- 9. DW.BRIDGE_PRODUCT_STYLE_GROUP (款式-系列多对多桥接表)
    -- ------------------------------------------------------------------------
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'DW' AND TABLE_NAME = 'BRIDGE_PRODUCT_STYLE_GROUP';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "DW"."BRIDGE_PRODUCT_STYLE_GROUP" (
                "STYLE_KEY"       NVARCHAR(320) NOT NULL,
                "STYLE_GROUP"     NVARCHAR(150) NOT NULL,
                "IS_DISCONTINUED" TINYINT DEFAULT 0 NOT NULL,
                PRIMARY KEY ("STYLE_KEY", "STYLE_GROUP")
            )
        ';
    END IF;

    -- ------------------------------------------------------------------------
    -- 10. DW.FACT_INVOICE_HEADER (发票抬头事实表 · RANGE 分区 + 历史冷分区 NSE)
    --     保留 SMI 专属 LOAD_NO (LOAD_LD_01_) / FREIGHT_AMT (FRT_) / ORDER_CODE
    -- ------------------------------------------------------------------------
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'DW' AND TABLE_NAME = 'FACT_INVOICE_HEADER';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "DW"."FACT_INVOICE_HEADER" (
                "COMPANY_CODE"               NVARCHAR(10)  NOT NULL,
                "INVOICE_NO"                 NVARCHAR(50)  NOT NULL,
                "ORDER_NO"                   NVARCHAR(50)  NOT NULL,
                "INVOICE_YEAR"               INTEGER       NOT NULL,
                "INVOICE_DATE_KEY"           INTEGER       NOT NULL,
                "INVOICE_DATE"               DATE          NOT NULL,
                "ORDER_DATE"                 DATE,
                "REQUEST_DATE"               DATE,
                "CUSTOMER_KEY"               NVARCHAR(65)  NOT NULL,
                "CUSTOMER_PO"                NVARCHAR(100),
                "SHIP_NAME"                  NVARCHAR(200),
                "SHIP_CITY"                  NVARCHAR(100),
                "SHIP_STATE"                 NVARCHAR(50),
                "SHIP_ZIPCODE"               NVARCHAR(30),
                "SHIP_COUNTRY"               NVARCHAR(50),
                "SHIP_METHOD"                NVARCHAR(100),
                "ORDER_CODE"                 NVARCHAR(30),
                "LOAD_NO"                    NVARCHAR(50),
                "INV_HDR_PRODUCT_SALES"      DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "INV_HDR_GROSS_SALES"        DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "INV_HDR_CUST_DISCOUNT_AMT"  DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "INV_HDR_NET_SALES"          DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "INV_HDR_ORDER_DISCOUNT_AMT" DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "MATERIAL_SURCHARGE"         DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "FREIGHT_AMT"                DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "FUEL_SURCHARGE"             DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "OTHER_CHARGES"              DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "TAX_AMT"                    DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "HAS_DETAIL_LINES"           TINYINT DEFAULT 1 NOT NULL,
                "IS_CREDIT_MEMO_HEADER"      TINYINT DEFAULT 0 NOT NULL,
                "IS_HISTORICAL_ARCHIVE"      TINYINT DEFAULT 0 NOT NULL,
                PRIMARY KEY ("COMPANY_CODE", "INVOICE_NO", "ORDER_NO", "INVOICE_YEAR")
            )
            PARTITION BY RANGE ("INVOICE_YEAR") (
                PARTITION 2008 <= VALUES < 2019 PAGE LOADABLE,
                PARTITION VALUE = 2019,
                PARTITION VALUE = 2020,
                PARTITION VALUE = 2021,
                PARTITION VALUE = 2022,
                PARTITION VALUE = 2023,
                PARTITION VALUE = 2024,
                PARTITION VALUE = 2025,
                PARTITION VALUE = 2026,
                PARTITION VALUE = 2027,
                PARTITION OTHERS
            )
        ';
    END IF;

    -- ------------------------------------------------------------------------
    -- 11. DW.FACT_INVOICE_DETAIL (发票明细行事实表 · RANGE 分区 + 历史冷分区 NSE)
    --     保留 SMI 专属 SERIAL_NUMBER
    -- ------------------------------------------------------------------------
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'DW' AND TABLE_NAME = 'FACT_INVOICE_DETAIL';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "DW"."FACT_INVOICE_DETAIL" (
                "COMPANY_CODE"         NVARCHAR(10)  NOT NULL,
                "INVOICE_NO"           NVARCHAR(50)  NOT NULL,
                "ORDER_NO"             NVARCHAR(50)  NOT NULL,
                "INVOICE_LINE_NO"      INTEGER       NOT NULL,
                "INVOICE_YEAR"         INTEGER       NOT NULL,
                "INVOICE_DATE_KEY"     INTEGER       NOT NULL,
                "INVOICE_DATE"         DATE          NOT NULL,
                "CUSTOMER_KEY"         NVARCHAR(65)  NOT NULL,
                "STYLE_KEY"            NVARCHAR(320) NOT NULL,
                "STYLE"                NVARCHAR(100) NOT NULL,
                "STYLE_FUSION_FULL"    NVARCHAR(300),
                "COVER_TYPE_ID"        NVARCHAR(50),
                "ORDER_LINE_NO"        INTEGER,
                "ORDER_LINE_TAG1"      NVARCHAR(100),
                "ORDER_LINE_TAG2"      NVARCHAR(100),
                "CONFIG_LIST"          NVARCHAR(300),
                "COVERS"               NVARCHAR(300),
                "ORDER_CODE"           NVARCHAR(30),
                "SOLD_ORDER"           NVARCHAR(10),
                "SERIAL_NUMBER"        NVARCHAR(100),
                "POWER_FLAG"           NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "POWER_PLUS_FLAG"      NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "POWER_MEMORY_FLAG"    NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "POWER_220V_FLAG"      NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "SWIVEL_FLAG"          NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "DUCK_COMMANDER_FLAG"  NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "I_RECLINER_FLAG"      NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "SOCOZI_FLAG"          NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "LUMBAR_FLAG"          NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "WIRELESS_POWER_FLAG"  NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "NEXT_LEVEL_FLAG"      NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "WIRELESS_CHARGE_FLAG" NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "UNIT_PRICE"           DECIMAL(18,4) DEFAULT 0 NOT NULL,
                "QTY_SHIPPED"          DECIMAL(18,4) DEFAULT 0 NOT NULL,
                "GROSS_SALES"          DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "CUST_DISCOUNT_AMT"    DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "NET_SALES"            DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "ORDER_DISCOUNT_AMT"   DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "NET_SALE_AMT"         DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "MATERIAL_COST"        DECIMAL(18,4) DEFAULT 0 NOT NULL,
                "LABOR_COST"           DECIMAL(18,4) DEFAULT 0 NOT NULL,
                "OTHER_COST"           DECIMAL(18,4) DEFAULT 0 NOT NULL,
                "SGA_COST"             DECIMAL(18,4) DEFAULT 0 NOT NULL,
                "TOTAL_COST"           DECIMAL(18,4) DEFAULT 0 NOT NULL,
                "COMMISSION_AMT"       DECIMAL(18,4) DEFAULT 0 NOT NULL,
                "SHIPPED_ITEM_VOLUME"  DECIMAL(18,4) DEFAULT 0 NOT NULL,
                "IS_CREDIT_MEMO"       TINYINT DEFAULT 0 NOT NULL,
                "IS_ZERO_DOLLAR_LINE"  TINYINT DEFAULT 0 NOT NULL,
                "IS_HISTORICAL_ARCHIVE" TINYINT DEFAULT 0 NOT NULL,
                PRIMARY KEY ("COMPANY_CODE", "INVOICE_NO", "ORDER_NO", "INVOICE_LINE_NO", "INVOICE_YEAR")
            )
            PARTITION BY RANGE ("INVOICE_YEAR") (
                PARTITION 2008 <= VALUES < 2019 PAGE LOADABLE,
                PARTITION VALUE = 2019,
                PARTITION VALUE = 2020,
                PARTITION VALUE = 2021,
                PARTITION VALUE = 2022,
                PARTITION VALUE = 2023,
                PARTITION VALUE = 2024,
                PARTITION VALUE = 2025,
                PARTITION VALUE = 2026,
                PARTITION VALUE = 2027,
                PARTITION OTHERS
            )
        ';
    END IF;

    -- ------------------------------------------------------------------------
    -- 12. DW.FACT_OPEN_ORDERS (在手未结订单快照表)
    -- ------------------------------------------------------------------------
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'DW' AND TABLE_NAME = 'FACT_OPEN_ORDERS';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "DW"."FACT_OPEN_ORDERS" (
                "OPEN_ORDER_ROW_ID"      BIGINT GENERATED BY DEFAULT AS IDENTITY NOT NULL,
                "SNAPSHOT_DATE"          DATE DEFAULT CURRENT_DATE NOT NULL,
                "COMPANY_CODE"           NVARCHAR(10)  NOT NULL,
                "ORDER_NO"               NVARCHAR(50)  NOT NULL,
                "ORDER_LINE_NO"          INTEGER       NOT NULL,
                "SCHED_SPLIT_SEQ"        INTEGER DEFAULT 1 NOT NULL,
                "ORDER_DATE_KEY"         INTEGER,
                "ORDER_DATE"             DATE,
                "REQUEST_DATE"           DATE,
                "SCHED_DATE"             DATE,
                "CUSTOMER_KEY"           NVARCHAR(65)  NOT NULL,
                "STYLE_KEY"              NVARCHAR(320) NOT NULL,
                "STYLE"                  NVARCHAR(100) NOT NULL,
                "STYLE_FUSION_FULL"      NVARCHAR(300),
                "COVER_TYPE_ID"          NVARCHAR(50),
                "CUSTOMER_PO"            NVARCHAR(100),
                "SHIP_CITY"              NVARCHAR(100),
                "SHIP_STATE"             NVARCHAR(50),
                "ORDER_LINE_TAG1"        NVARCHAR(100),
                "ORDER_LINE_TAG2"        NVARCHAR(100),
                "CONFIG_LIST"            NVARCHAR(300),
                "COVERS"                 NVARCHAR(300),
                "ORDER_CODE"             NVARCHAR(30),
                "SOLD_ORDER"             NVARCHAR(10),
                "SCHED_STATUS"           NVARCHAR(20),
                "LATE_FLAG"              NVARCHAR(10) DEFAULT ''no'' NOT NULL,
                "STK_FLAG"               NVARCHAR(10) DEFAULT ''Non-Stk'' NOT NULL,
                "POWER_FLAG"             NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "POWER_PLUS_FLAG"        NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "POWER_MEMORY_FLAG"      NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "POWER_220V_FLAG"        NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "SWIVEL_FLAG"            NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "DUCK_COMMANDER_FLAG"    NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "I_RECLINER_FLAG"        NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "SOCOZI_FLAG"            NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "LUMBAR_FLAG"            NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "WIRELESS_POWER_FLAG"    NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "NEXT_LEVEL_FLAG"        NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "WIRELESS_CHARGE_FLAG"   NVARCHAR(10) DEFAULT ''N/A'' NOT NULL,
                "OPEN_DOLLARS"           DECIMAL(18,2) DEFAULT 0 NOT NULL,
                "QTY_OPEN"               DECIMAL(18,4) DEFAULT 0 NOT NULL,
                "QTY_COMPLETE"           DECIMAL(18,4) DEFAULT 0 NOT NULL,
                "QTY_SCHEDULED"          DECIMAL(18,4) DEFAULT 0 NOT NULL,
                "ORDER_ITEM_VOLUME"      DECIMAL(18,4) DEFAULT 0 NOT NULL,
                "IS_NEGATIVE_SCHEDULED"  TINYINT DEFAULT 0 NOT NULL,
                "IS_ABNORMAL_ORDER_DATE" TINYINT DEFAULT 0 NOT NULL,
                PRIMARY KEY ("OPEN_ORDER_ROW_ID")
            )
        ';
    END IF;

    -- ------------------------------------------------------------------------
    -- 13. SEC.USER_CUSTOMER_AUTH / SEC.USER_TAB_ACCESS (帆软行级与页签权限表)
    -- ------------------------------------------------------------------------
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'SEC' AND TABLE_NAME = 'USER_CUSTOMER_AUTH';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "SEC"."USER_CUSTOMER_AUTH" (
                "FINE_USERNAME"   NVARCHAR(100) NOT NULL,
                "AUTH_SCOPE_TYPE" NVARCHAR(20)  NOT NULL,
                "SCOPE_VALUE"     NVARCHAR(100) NOT NULL,
                "IS_ACTIVE"       TINYINT DEFAULT 1 NOT NULL,
                PRIMARY KEY ("FINE_USERNAME", "AUTH_SCOPE_TYPE", "SCOPE_VALUE")
            )
        ';
    END IF;

    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'SEC' AND TABLE_NAME = 'USER_TAB_ACCESS';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "SEC"."USER_TAB_ACCESS" (
                "FINE_USERNAME"            NVARCHAR(100) NOT NULL,
                "CAN_VIEW_SALES"           TINYINT DEFAULT 0 NOT NULL,
                "CAN_VIEW_FISCAL_SALES"    TINYINT DEFAULT 0 NOT NULL,
                "CAN_VIEW_OPEN_ORDERS"     TINYINT DEFAULT 0 NOT NULL,
                "CAN_VIEW_INVOICE_SEARCH"  TINYINT DEFAULT 0 NOT NULL,
                "CAN_VIEW_COST_AND_MARGIN" TINYINT DEFAULT 0 NOT NULL,
                PRIMARY KEY ("FINE_USERNAME")
            )
        ';
    END IF;

    -- ------------------------------------------------------------------------
    -- 14. DW.ETL_AUDIT_LOG (全链路运行审计与对账留痕表)
    -- ------------------------------------------------------------------------
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'DW' AND TABLE_NAME = 'ETL_AUDIT_LOG';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "DW"."ETL_AUDIT_LOG" (
                "AUDIT_ID"         BIGINT GENERATED BY DEFAULT AS IDENTITY NOT NULL,
                "BATCH_TIME"       TIMESTAMP DEFAULT CURRENT_UTCTIMESTAMP NOT NULL,
                "STEP_NAME"        NVARCHAR(100) NOT NULL,
                "TARGET_TABLE"     NVARCHAR(100) NOT NULL,
                "ROW_COUNT_LOADED" INTEGER       NOT NULL,
                "CONTROL_AMOUNT"   DECIMAL(18,2),
                "ANOMALY_COUNT"    INTEGER DEFAULT 0 NOT NULL,
                "NOTES"            NVARCHAR(500),
                PRIMARY KEY ("AUDIT_ID")
            )
        ';
    END IF;
END;

-- ----------------------------------------------------------------------------
-- STEP 2.2 写入静态种子维表数据（幂等 UPSERT）
-- ----------------------------------------------------------------------------
UPSERT "DW"."DIM_COMPANY" ("COMPANY_CODE", "COMPANY_NAME", "COMPANY_SHORT_CN")
VALUES ('SMI', 'Southern Motion Inc.', 'SMI(功能沙发)') WITH PRIMARY KEY;

UPSERT "DW"."DIM_COMPANY" ("COMPANY_CODE", "COMPANY_NAME", "COMPANY_SHORT_CN")
VALUES ('FFI', 'Fusion Furniture Inc.', 'FFI(布艺沙发)') WITH PRIMARY KEY;

UPSERT "DW"."DIM_COVER_TYPE" ("COVER_TYPE_ID", "COVER_TYPE_NAME", "COVER_TYPE_L1")
VALUES ('CF-FAB', 'Fusion Fabric (FFI Default)', 'Fabric') WITH PRIMARY KEY;

-- 核验全部 DW/SEC 物理表创建完成
SELECT SCHEMA_NAME, TABLE_NAME, IS_COLUMN_TABLE, PARTITION_SPEC
FROM SYS.TABLES
WHERE SCHEMA_NAME IN ('ODS', 'DW', 'SEC')
ORDER BY SCHEMA_NAME, TABLE_NAME;
