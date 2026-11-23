-- 1. BOLCodes.csv
CREATE TABLE "MANWAHCRM"."BOLCODES" (
    "BOLCODE"               NVARCHAR(500),
    "BOLCODEDESCRIPTION"    NVARCHAR(500),
    "LOAD_TIME"             TIMESTAMP
);

-- 2. Customers.csv
CREATE TABLE "MANWAHCRM"."CUSTOMERS" (
    "CUSTOMERCODE"          NVARCHAR(500),
    "CUSTOMERNAME"          NVARCHAR(500),
    "SALESREPCODE"          NVARCHAR(500),
    "SM"                    NVARCHAR(500),
    "SACUSTOMERCODE"        NVARCHAR(500),
    "LOAD_TIME"             TIMESTAMP
);

-- 3. FFI_Category.csv
CREATE TABLE "MANWAHCRM"."FFI_CATEGORY" (
    "ID"                    NVARCHAR(500),
    "NAME"                  NVARCHAR(500),
    "DESCRIPTION"           NVARCHAR(500),
    "WEIGHT"                NVARCHAR(500),
    "SHIPPERRATE"           NVARCHAR(500),
    "CHECKERRATE"           NVARCHAR(500),
    "LOAD_TIME"             TIMESTAMP
);

-- 4. FFI_Customer.csv
CREATE TABLE "MANWAHCRM"."FFI_CUSTOMER" (
    "CUSTOMERCODE"          NVARCHAR(500),
    "CUSTOMERNAME"          NVARCHAR(500),
    "SALESREPCODE"          NVARCHAR(500),
    "CUSTOMERGROUP"         NVARCHAR(500),
    "SACUSTOMERCODE"        NVARCHAR(500),
    "LOAD_TIME"             TIMESTAMP
);

-- 5. FFI_InvoiceDetail*.csv（所有年份，YEAR 区分）
CREATE TABLE "MANWAHCRM"."FFI_INVOICEDETAIL" (
    "INVOICENO"             NVARCHAR(500),
    "INVOICELINENO"         NVARCHAR(500),
    "ORDERNO"               NVARCHAR(500),
    "ORDERLINENO"           NVARCHAR(500),
    "ORDERLINETAG1"         NVARCHAR(500),
    "ORDERLINETAG2"         NVARCHAR(500),
    "STYLE"                 NVARCHAR(500),
    "CONFIGLIST"            NVARCHAR(500),
    "COVERS"                NVARCHAR(500),
    "COVERTYPEID"           NVARCHAR(500),
    "POWER"                 NVARCHAR(500),
    "POWERPLUS"             NVARCHAR(500),
    "POWERMEMORY"           NVARCHAR(500),
    "POWER220V"             NVARCHAR(500),
    "SWIVEL"                NVARCHAR(500),
    "DUCKCOMMANDER"         NVARCHAR(500),
    "IRECLINER"             NVARCHAR(500),
    "SOCOZI"                NVARCHAR(500),
    "LUMBAR"                NVARCHAR(500),
    "WIRELESSPOWER"         NVARCHAR(500),
    "UNITPRICE"             NVARCHAR(500),
    "QTYSHIPPED"            NVARCHAR(500),
    "GROSSSALES"            NVARCHAR(500),
    "CUSTDISCAMT"           NVARCHAR(500),
    "NETSALES"              NVARCHAR(500),
    "ORDERDISCOUNTAMT"      NVARCHAR(500),
    "NETSALEAMT"            NVARCHAR(500),
    "MATERIALCOST"          NVARCHAR(500),
    "LABORCOST"             NVARCHAR(500),
    "OTHERCOST"             NVARCHAR(500),
    "SGACOST"               NVARCHAR(500),
    "TOTALCOST"             NVARCHAR(500),
    "COMMISIONAMT"          NVARCHAR(500),
    "YEAR"                  NVARCHAR(4),
    "LOAD_TIME"             TIMESTAMP
);

-- 6. FFI_InvoiceHeader*.csv（所有年份，YEAR 区分）
CREATE TABLE "MANWAHCRM"."FFI_INVOICEHEADER" (
    "DOCUMENT"              NVARCHAR(500),
    "INVOICEDATE"           NVARCHAR(500),
    "INVOICEORDERNO"        NVARCHAR(500),
    "INVOICEORDERDATE"      NVARCHAR(500),
    "INVOICEREQUESTDATE"    NVARCHAR(500),
    "INVOICECUSTOMERPO"     NVARCHAR(500),
    "INVOICECUSTOMERCODE"   NVARCHAR(500),
    "SHIPNAME"              NVARCHAR(500),
    "SHIPCITY"              NVARCHAR(500),
    "SHIPSTATE"             NVARCHAR(500),
    "SHIPZIP"               NVARCHAR(500),
    "SHIPCOUNTRY"           NVARCHAR(500),
    "INVHDRPRODUCTSALES"    NVARCHAR(500),
    "INVHDRGROSSSALES"      NVARCHAR(500),
    "INVHDRNETSALES"        NVARCHAR(500),
    "INVHDRCUSTDISCOUNTAMT" NVARCHAR(500),
    "INVHDRORDERDISCOUNTAMT" NVARCHAR(500),
    "MATERIALSURCHARGE"     NVARCHAR(500),
    "FUELSURCHARGE"         NVARCHAR(500),
    "OTHER"                 NVARCHAR(500),
    "TAX"                   NVARCHAR(500),
    "SHIPMETHOD"            NVARCHAR(500),
    "YEAR"                  NVARCHAR(4),
    "LOAD_TIME"             TIMESTAMP
);

-- 7. FFI_OpenOrders.csv
CREATE TABLE "MANWAHCRM"."FFI_OPENORDERS" (
    "CUSTOMERCODE"          NVARCHAR(500),
    "SHIPCITY"              NVARCHAR(500),
    "SHIPSTATE"             NVARCHAR(500),
    "REQUESTDATE"           NVARCHAR(500),
    "ORDERDATE"             NVARCHAR(500),
    "ORDERNO"               NVARCHAR(500),
    "ORDERLINENO"           NVARCHAR(500),
    "CUSTOMERPO"            NVARCHAR(500),
    "ORDERLINETAG1"         NVARCHAR(500),
    "ORDERLINETAG2"         NVARCHAR(500),
    "STYLE"                 NVARCHAR(500),
    "CONFIGLIST"            NVARCHAR(500),
    "COVERS"                NVARCHAR(500),
    "POWER"                 NVARCHAR(500),
    "POWERPLUS"             NVARCHAR(500),
    "POWERMEMORY"           NVARCHAR(500),
    "POWER220V"             NVARCHAR(500),
    "SWIVEL"                NVARCHAR(500),
    "DUCKCOMMANDER"         NVARCHAR(500),
    "IRECLINER"             NVARCHAR(500),
    "SOCOZI"                NVARCHAR(500),
    "LUMBAR"                NVARCHAR(500),
    "WIRELESSPOWER"         NVARCHAR(500),
    "OPENDOLLARS"           NVARCHAR(500),
    "QTYOPEN"               NVARCHAR(500),
    "QTYCOMPLETE"           NVARCHAR(500),
    "QTYSCHEDULED"          NVARCHAR(500),
    "SCHEDDATE"             NVARCHAR(500),
    "SCHEDSTATUS"           NVARCHAR(500),
    "LATE"                  NVARCHAR(500),
    "STK"                   NVARCHAR(500),
    "COVERTYPEID"           NVARCHAR(500),
    "LOAD_TIME"             TIMESTAMP
);

-- 8. FFI_SalesRep.csv
CREATE TABLE "MANWAHCRM"."FFI_SALESREP" (
    "SALESREPCODE"          NVARCHAR(500),
    "SALESREPNAME"          NVARCHAR(500),
    "LOAD_TIME"             TIMESTAMP
);

-- 9. FFI_Style.csv
CREATE TABLE "MANWAHCRM"."FFI_STYLE" (
    "STYLE"                 NVARCHAR(500),
    "STYLEGROUP"            NVARCHAR(500),
    "ITEMVOLUME"            NVARCHAR(500),
    "PRODUCTTYPEID"         NVARCHAR(500),
    "POWERHEADREST"         NVARCHAR(500),
    "LOAD_TIME"             TIMESTAMP
);

-- 10. InvoiceDetail*.csv（所有年份，YEAR 区分）
CREATE TABLE "MANWAHCRM"."INVOICEDETAIL" (
    "DOCUMENT"              NVARCHAR(500),
    "DOCUMENTLINENO"        NVARCHAR(500),
    "INVOICELINEORDERNO"    NVARCHAR(500),
    "INVOICELINEORDERLINE"  NVARCHAR(500),
    "ORDERLINETAG1"         NVARCHAR(500),
    "ORDERLINETAG2"         NVARCHAR(500),
    "SOLDORDER"             NVARCHAR(500),
    "STYLE"                 NVARCHAR(500),
    "CONFIGLIST"            NVARCHAR(500),
    "COVERS"                NVARCHAR(500),
    "COVERTYPEID"           NVARCHAR(500),
    "POWER"                 NVARCHAR(500),
    "POWERPLUS"             NVARCHAR(500),
    "POWERMEMORY"           NVARCHAR(500),
    "POWER220V"             NVARCHAR(500),
    "SWIVEL"                NVARCHAR(500),
    "DUCKCOMMANDER"         NVARCHAR(500),
    "IRECLINER"             NVARCHAR(500),
    "SOCOZI"                NVARCHAR(500),
    "LUMBAR"                NVARCHAR(500),
    "WIRELESSPOWER"         NVARCHAR(500),
    "NEXTLEVEL"             NVARCHAR(500),
    "WIRELESSCHARGE"        NVARCHAR(500),
    "UNITPRICE"             NVARCHAR(500),
    "QTYSHIPPED"            NVARCHAR(500),
    "GROSSSALES"            NVARCHAR(500),
    "CUSTDISCOUNTAMT"       NVARCHAR(500),
    "NETSALES"              NVARCHAR(500),
    "ORDERDISCOUNTAMT"      NVARCHAR(500),
    "NETSALEAMT"            NVARCHAR(500),
    "MATERIALCOST"          NVARCHAR(500),
    "LABORCOST"             NVARCHAR(500),
    "OTHERCOST"             NVARCHAR(500),
    "SGACOST"               NVARCHAR(500),
    "TOTALCOST"             NVARCHAR(500),
    "COMMISIONAMT"          NVARCHAR(500),
    "SERIALNUMBER"          NVARCHAR(500),
    "YEAR"                  NVARCHAR(4),
    "LOAD_TIME"             TIMESTAMP
);

-- 11. InvoiceHeader*.csv（所有年份，YEAR 区分）
-- 特殊列名：CSV 表头 "Load(LD-01)" -> LOAD_LD_01_，"Frt$" -> FRT_
CREATE TABLE "MANWAHCRM"."INVOICEHEADER" (
    "DOCUMENT"              NVARCHAR(500),
    "INVOICEDATE"           NVARCHAR(500),
    "FISCALPERIOD"          NVARCHAR(500),
    "FISCALYEAR"            NVARCHAR(500),
    "FISCALQTR"             NVARCHAR(500),
    "INVOICEORDERNO"        NVARCHAR(500),
    "INVOICEORDERDATE"      NVARCHAR(500),
    "INVOICEREQUESTDATE"    NVARCHAR(500),
    "INVOICECUSTOMERPO"     NVARCHAR(500),
    "CUSTOMERCODE"          NVARCHAR(500),
    "CUSTOMERNAME"          NVARCHAR(500),
    "SHIPNAME"              NVARCHAR(500),
    "SHIPCITY"              NVARCHAR(500),
    "SHIPSTATE"             NVARCHAR(500),
    "SHIPZIPCODE"           NVARCHAR(500),
    "SHIPCOUNTRY"           NVARCHAR(500),
    "SALESREPCODE"          NVARCHAR(500),
    "INVHDRPRODUCTSALES"    NVARCHAR(500),
    "INVHDRGROSSSALES"      NVARCHAR(500),
    "INVHDRNETSALES"        NVARCHAR(500),
    "INVHDRCUSTDISCOUNTAMT" NVARCHAR(500),
    "INVHDRORDERDISCOUNTAMT" NVARCHAR(500),
    "MATERIALSURCHARGE"     NVARCHAR(500),
    "LOAD_LD_01_"           NVARCHAR(500),
    "FRT_"                  NVARCHAR(500),
    "FUELSURCHARGE"         NVARCHAR(500),
    "OTHER"                 NVARCHAR(500),
    "TAX"                   NVARCHAR(500),
    "SHIPMETHOD"            NVARCHAR(500),
    "ORDERCODE"             NVARCHAR(500),
    "YEAR"                  NVARCHAR(4),
    "LOAD_TIME"             TIMESTAMP
);

-- 12. OpenOrders.csv
-- 注意：此 CSV 表头本身带 OO 后缀（如 CUSTOMERNAMEOO），非程序添加
CREATE TABLE "MANWAHCRM"."OPENORDERS" (
    "SALESREPCODE"          NVARCHAR(500),
    "CUSTOMERCODE"          NVARCHAR(500),
    "CUSTOMERNAMEOO"        NVARCHAR(500),
    "SHIPCITYOO"            NVARCHAR(500),
    "SHIPSTATEOO"           NVARCHAR(500),
    "REQUESTDATEOO"         NVARCHAR(500),
    "ORDERDATEOO"           NVARCHAR(500),
    "ORDERNOOO"             NVARCHAR(500),
    "ORDERLINENOOO"         NVARCHAR(500),
    "CUSTPOOO"              NVARCHAR(500),
    "ORDERLINETAG1OO"       NVARCHAR(500),
    "ORDERLINETAG2OO"       NVARCHAR(500),
    "SOLDORDEROO"           NVARCHAR(500),
    "STYLEOO"               NVARCHAR(500),
    "CONFIGLISTOO"          NVARCHAR(500),
    "COVERSONLYOO"          NVARCHAR(500),
    "POWEROO"               NVARCHAR(500),
    "POWERPLUSOO"           NVARCHAR(500),
    "POWERMEMORYOO"         NVARCHAR(500),
    "POWER220VOO"           NVARCHAR(500),
    "SWIVELOO"              NVARCHAR(500),
    "DUCKCOMMANDEROO"       NVARCHAR(500),
    "IRECLINEROO"           NVARCHAR(500),
    "SOCOZIOO"              NVARCHAR(500),
    "LUMBAROO"              NVARCHAR(500),
    "WIRELESSPOWEROO"       NVARCHAR(500),
    "NEXTLEVELOO"           NVARCHAR(500),
    "WIRELESSCHARGEOO"      NVARCHAR(500),
    "OPENDOLLARSOO"         NVARCHAR(500),
    "QTYOPENOO"             NVARCHAR(500),
    "QTYCOMPLETEOO"         NVARCHAR(500),
    "QTYSCHEDULEDOO"        NVARCHAR(500),
    "SCHEDDATEOO"           NVARCHAR(500),
    "SCHEDSTATUSOO"         NVARCHAR(500),
    "LATEOO"                NVARCHAR(500),
    "STKOO"                 NVARCHAR(500),
    "COVERTYPEIDOO"         NVARCHAR(500),
    "ORDERCODE"             NVARCHAR(500),
    "LOAD_TIME"             TIMESTAMP
);

-- 13. SalesReps.csv
CREATE TABLE "MANWAHCRM"."SALESREPS" (
    "SALESREPCODE"          NVARCHAR(500),
    "SALESREPNAME"          NVARCHAR(500),
    "LOAD_TIME"             TIMESTAMP
);

-- 14. Styles.csv
CREATE TABLE "MANWAHCRM"."STYLES" (
    "STYLE"                 NVARCHAR(500),
    "STYLEGROUP"            NVARCHAR(500),
    "BOLCODE"               NVARCHAR(500),
    "ITEMVOLUME"            NVARCHAR(500),
    "PRODUCTTYPEID"         NVARCHAR(500),
    "POWERHEADREST"         NVARCHAR(500),
    "LOAD_TIME"             TIMESTAMP
);
