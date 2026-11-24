-- ============================================================================
-- Script:  00_Preflight_And_Schemas.sql
-- Purpose: SAP HANA 2.0 SPS05+ / HANA Cloud 上线前源表建表(3张手工表)、盘点(17表)、Schema 初始化与最小权限授权模板
-- Target:  衔接 Java 后端已在 Schema "MANWAHCRM" 建好的 14 张 ERP 贴源表 + 3 张手工 Excel 同步表（共 17 表）
-- Usage:   按顺序第 1 步执行（建议由具备 SCHEMA/USER 管理权限的 DBA 账号在 HANA Database Explorer 或 hdbsql 中运行）
-- Note:    安全规范——本脚本不包含任何真实密码或主机 IP，账号授权区默认注释，按实际环境替换占位符后取消注释执行。
-- ============================================================================

-- ----------------------------------------------------------------------------
-- STEP 0.0 幂等创建 3 张手工 Excel 同步贴源表（14 表 -> 17 表，与现有 14 表规范一致：无主键 + LOAD_TIME）
--          若 Java 后端已提前建好此 3 表，本步骤自动跳过不报错
-- ----------------------------------------------------------------------------
DO
BEGIN
    DECLARE LV_CNT INTEGER;

    -- 15/17) 对应 FiscalCalendar.xls -> 只读 Sheet1 (4列)
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'MANWAHCRM' AND TABLE_NAME = 'FISCAL_CALENDAR';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "MANWAHCRM"."FISCAL_CALENDAR" (
                "DATE"            NVARCHAR(32),
                "FISCALPERIOD"    NVARCHAR(16),
                "FISCALQUARTER"   NVARCHAR(16),
                "FISCALYEAR"      NVARCHAR(16),
                "LOAD_TIME"       TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ';
    END IF;

    -- 16/17) 对应 SalesManagers.xls -> 只读 List 页签 (3列)
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'MANWAHCRM' AND TABLE_NAME = 'SALES_MANAGERS';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "MANWAHCRM"."SALES_MANAGERS" (
                "COMPANYCODE"       NVARCHAR(16),
                "SALESMANAGER_ID"   NVARCHAR(32),
                "SALESMANAGER_NAME" NVARCHAR(128),
                "LOAD_TIME"         TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ';
    END IF;

    -- 17/17) 对应 SalesManagers_SalesReps.xls -> 只读 List 页签前 5 列（忽略历史 Sheet 与右侧 Unnamed 备注列）
    SELECT COUNT(*) INTO LV_CNT FROM SYS.TABLES WHERE SCHEMA_NAME = 'MANWAHCRM' AND TABLE_NAME = 'SALES_MANAGERS_REPS';
    IF :LV_CNT = 0 THEN
        EXEC '
            CREATE COLUMN TABLE "MANWAHCRM"."SALES_MANAGERS_REPS" (
                "COMPANYCODE"      NVARCHAR(16),
                "SALESMANAGER_ID"  NVARCHAR(32),
                "SALESREPCODE"     NVARCHAR(32),
                "REPNAME"          NVARCHAR(128),
                "MGRNAME"          NVARCHAR(128),
                "LOAD_TIME"        TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ';
    END IF;
END;

-- ----------------------------------------------------------------------------
-- STEP 0.1 盘点 MANWAHCRM 17 张物理表（14 ERP + 3 手工 Excel）存在性、记录数与列存状态（应返回 17 行）
-- ----------------------------------------------------------------------------
SELECT
    TABLE_NAME,
    RECORD_COUNT,
    TABLE_TYPE,
    IS_COLUMN_TABLE,
    ROUND(MEMORY_SIZE_IN_TOTAL / 1024 / 1024, 2) AS MEM_MB
FROM SYS.M_TABLES
WHERE SCHEMA_NAME = 'MANWAHCRM'
  AND TABLE_NAME IN (
      'BOLCODES',
      'CUSTOMERS',
      'FFI_CATEGORY',
      'FFI_CUSTOMER',
      'FFI_INVOICEDETAIL',
      'FFI_INVOICEHEADER',
      'FFI_OPENORDERS',
      'FFI_SALESREP',
      'FFI_STYLE',
      'FISCAL_CALENDAR',
      'INVOICEDETAIL',
      'INVOICEHEADER',
      'OPENORDERS',
      'SALESREPS',
      'SALES_MANAGERS',
      'SALES_MANAGERS_REPS',
      'STYLES'
  )
ORDER BY TABLE_NAME;

-- ----------------------------------------------------------------------------
-- STEP 0.2 核验 17 张表的列数与精确列名（14张 ERP 表 + 3张手工 Excel 同步表）
-- ----------------------------------------------------------------------------
SELECT
    TABLE_NAME,
    COUNT(*) AS COLUMN_COUNT
FROM SYS.TABLE_COLUMNS
WHERE SCHEMA_NAME = 'MANWAHCRM'
  AND TABLE_NAME IN (
      'BOLCODES','CUSTOMERS','FFI_CATEGORY','FFI_CUSTOMER',
      'FFI_INVOICEDETAIL','FFI_INVOICEHEADER','FFI_OPENORDERS','FFI_SALESREP',
      'FFI_STYLE','FISCAL_CALENDAR','INVOICEDETAIL','INVOICEHEADER',
      'OPENORDERS','SALESREPS','SALES_MANAGERS','SALES_MANAGERS_REPS','STYLES'
  )
GROUP BY TABLE_NAME
ORDER BY TABLE_NAME;

-- ----------------------------------------------------------------------------
-- STEP 0.3 检查 4 张发票表的 YEAR 分布与最近 LOAD_TIME（确认 Java 是否已灌入各年数据及是否存在多批次追加）
-- ----------------------------------------------------------------------------
SELECT 'SMI_HEADER' AS SRC_TABLE, "YEAR", COUNT(*) AS ROW_CNT, COUNT(DISTINCT "LOAD_TIME") AS BATCH_CNT, MIN("LOAD_TIME") AS FIRST_LOAD, MAX("LOAD_TIME") AS LAST_LOAD
FROM "MANWAHCRM"."INVOICEHEADER" GROUP BY "YEAR"
UNION ALL
SELECT 'SMI_DETAIL', "YEAR", COUNT(*), COUNT(DISTINCT "LOAD_TIME"), MIN("LOAD_TIME"), MAX("LOAD_TIME")
FROM "MANWAHCRM"."INVOICEDETAIL" GROUP BY "YEAR"
UNION ALL
SELECT 'FFI_HEADER', "YEAR", COUNT(*), COUNT(DISTINCT "LOAD_TIME"), MIN("LOAD_TIME"), MAX("LOAD_TIME")
FROM "MANWAHCRM"."FFI_INVOICEHEADER" GROUP BY "YEAR"
UNION ALL
SELECT 'FFI_DETAIL', "YEAR", COUNT(*), COUNT(DISTINCT "LOAD_TIME"), MIN("LOAD_TIME"), MAX("LOAD_TIME")
FROM "MANWAHCRM"."FFI_INVOICEDETAIL" GROUP BY "YEAR"
ORDER BY SRC_TABLE, "YEAR";

-- ----------------------------------------------------------------------------
-- STEP 0.4 初始化四层数仓与服务层 Schema（幂等检查：若已存在可跳过报错或按需注释）
-- ----------------------------------------------------------------------------
-- ODS : 存放 14 张零拷贝贴源适配视图 (ODS.V_SRC_*) + 3 张手工/帆软填报配置表 (ODS.EXCEL_*)
-- DW  : 存放核心列存维度表、RANGE 分区事实表 (含 NSE 冷分区)、标量清洗函数与 SQLScript 存储过程
-- SEC : 存放帆软行级客户权限与页签可见性控制表
-- ADS : 存放 6 张直供帆软 .cpt 报表的标准宽表视图 (ADS.V_FR_*)
DO
BEGIN
    DECLARE LV_CNT INTEGER;

    SELECT COUNT(*) INTO LV_CNT FROM SYS.SCHEMAS WHERE SCHEMA_NAME = 'ODS';
    IF :LV_CNT = 0 THEN EXEC 'CREATE SCHEMA "ODS"'; END IF;

    SELECT COUNT(*) INTO LV_CNT FROM SYS.SCHEMAS WHERE SCHEMA_NAME = 'DW';
    IF :LV_CNT = 0 THEN EXEC 'CREATE SCHEMA "DW"'; END IF;

    SELECT COUNT(*) INTO LV_CNT FROM SYS.SCHEMAS WHERE SCHEMA_NAME = 'SEC';
    IF :LV_CNT = 0 THEN EXEC 'CREATE SCHEMA "SEC"'; END IF;

    SELECT COUNT(*) INTO LV_CNT FROM SYS.SCHEMAS WHERE SCHEMA_NAME = 'ADS';
    IF :LV_CNT = 0 THEN EXEC 'CREATE SCHEMA "ADS"'; END IF;
END;

-- 确认 4 个目标 Schema 创建成功
SELECT SCHEMA_NAME, SCHEMA_OWNER, CREATE_TIME
FROM SYS.SCHEMAS
WHERE SCHEMA_NAME IN ('MANWAHCRM', 'ODS', 'DW', 'SEC', 'ADS')
ORDER BY SCHEMA_NAME;

-- ----------------------------------------------------------------------------
-- STEP 0.5 最小权限服务账号与授权模板（生产上线时替换占位符并取消注释执行）
--   1) ETL_RUNNER_SVC : Java 后端在写完 MANWAHCRM 14 表后，调用 DW.SP_RUN_DAILY_ETL 使用
--   2) FR_READONLY_SVC: 帆软 DS_SM_FFI_HANA 只读查询连接使用（仅授权 ADS 视图 + DW 维表下拉）
--   3) FR_WRITE_SVC   : 帆软 DS_SM_FFI_HANA_WRITE 填报连接使用（仅授权 ODS.EXCEL_* 3 张表读写）
-- ----------------------------------------------------------------------------
/*
-- 1) 创建服务账号（请使用强随机口令，切勿提交到代码库）
CREATE USER "ETL_RUNNER_SVC"  PASSWORD "<REPLACE_STRONG_ETL_PASSWORD>"  NO FORCE_FIRST_PASSWORD_CHANGE;
CREATE USER "FR_READONLY_SVC" PASSWORD "<REPLACE_STRONG_READ_PASSWORD>" NO FORCE_FIRST_PASSWORD_CHANGE;
CREATE USER "FR_WRITE_SVC"    PASSWORD "<REPLACE_STRONG_WRITE_PASSWORD>" NO FORCE_FIRST_PASSWORD_CHANGE;

-- 2) 授权 ETL 执行账号
GRANT SELECT ON SCHEMA "MANWAHCRM" TO "ETL_RUNNER_SVC";
GRANT SELECT, INSERT, UPDATE, DELETE ON SCHEMA "ODS" TO "ETL_RUNNER_SVC";
GRANT SELECT, INSERT, UPDATE, DELETE, EXECUTE ON SCHEMA "DW" TO "ETL_RUNNER_SVC";
GRANT SELECT ON SCHEMA "SEC" TO "ETL_RUNNER_SVC";

-- 3) 授权帆软只读查询账号（严禁授予 MANWAHCRM 或 DW 写权限）
GRANT SELECT ON SCHEMA "ADS" TO "FR_READONLY_SVC";
GRANT SELECT ON "DW"."DIM_COMPANY" TO "FR_READONLY_SVC";
GRANT SELECT ON "DW"."DIM_CALENDAR" TO "FR_READONLY_SVC";
GRANT SELECT ON "DW"."DIM_SALES_MANAGER" TO "FR_READONLY_SVC";
GRANT SELECT ON "DW"."DIM_SALES_REP" TO "FR_READONLY_SVC";
GRANT SELECT ON "DW"."DIM_CUSTOMER" TO "FR_READONLY_SVC";
GRANT SELECT ON "DW"."DIM_PRODUCT" TO "FR_READONLY_SVC";
GRANT SELECT ON "DW"."DIM_PRODUCT_TYPE" TO "FR_READONLY_SVC";
GRANT SELECT ON "DW"."DIM_COVER_TYPE" TO "FR_READONLY_SVC";
GRANT SELECT ON "SEC"."USER_TAB_ACCESS" TO "FR_READONLY_SVC";

-- 4) 授权帆软主数据填报账号（仅限 3 张 ODS.EXCEL_* 填报表）
GRANT SELECT, INSERT, UPDATE, DELETE ON "ODS"."EXCEL_FISCAL_CALENDAR" TO "FR_WRITE_SVC";
GRANT SELECT, INSERT, UPDATE, DELETE ON "ODS"."EXCEL_SALES_MANAGERS" TO "FR_WRITE_SVC";
GRANT SELECT, INSERT, UPDATE, DELETE ON "ODS"."EXCEL_SALES_MANAGERS_REPS" TO "FR_WRITE_SVC";
*/
