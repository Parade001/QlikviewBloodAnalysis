# 数仓建表 DDL、ETL 清洗存储过程与帆软宽表查询 SQL 交付包

> **角色视角**：DBA / 数据仓库架构师  
> **目标数据库**：Microsoft SQL Server 2019+（T-SQL 语法，可直接整段复制执行）  
> **交付目标**：一套脚本完成 **Schema 初始化 -> ODS 贴源建表 -> DW 核心维度/事实表 DDL -> ETL 清洗存储过程 -> 6 张帆软“傻瓜式投喂”宽表视图（`ads.vw_FR_*`）**。

---

## 第一部分：数据库与 Schema 初始化

```sql
-- ============================================================================
-- 01. 创建数据库与逻辑分层 Schema (ODS / DW / SEC / ADS)
-- ============================================================================
IF DB_ID(N'SM_FFI_BI') IS NULL
BEGIN
    CREATE DATABASE SM_FFI_BI;
END
GO

USE SM_FFI_BI;
GO

IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'ods') EXEC('CREATE SCHEMA ods');
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'dw')  EXEC('CREATE SCHEMA dw');
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'sec') EXEC('CREATE SCHEMA sec');
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'ads') EXEC('CREATE SCHEMA ads');
GO
```

---

## 第二部分：ODS 贴源缓冲层建表 DDL（100% 匹配真实源 CSV 列名）

> **设计说明**：ODS 层列名严格保留原 CSV 拼写（含 `COnfigList`、`CustDiscAmt`、`CommisionAmt`、`*OO` 后缀），全部字段采用 `NVARCHAR` 接收，确保 BULK INSERT / Python 导入永不因脏数据截断或报错。

```sql
-- ============================================================================
-- 02. ODS 贴源缓冲表 (FFI + SMI)
-- ============================================================================

-- 2.1 FFI 发票抬头贴源表 (对应 FFI_InvoiceHeader2019-2026.csv, 22列)
IF OBJECT_ID('ods.FFI_InvoiceHeader', 'U') IS NOT NULL DROP TABLE ods.FFI_InvoiceHeader;
CREATE TABLE ods.FFI_InvoiceHeader (
    Document                 NVARCHAR(50),
    InvoiceDate              NVARCHAR(30),
    InvoiceOrderNo           NVARCHAR(50),
    InvoiceOrderDate         NVARCHAR(30),
    InvoiceRequestDate       NVARCHAR(30),
    InvoiceCustomerPO        NVARCHAR(100),
    InvoiceCustomerCode      NVARCHAR(50),
    ShipName                 NVARCHAR(200),
    ShipCity                 NVARCHAR(100),
    ShipState                NVARCHAR(50),
    ShipZip                  NVARCHAR(30),
    ShipCountry              NVARCHAR(50),
    InvHdrProductSales       NVARCHAR(50),
    InvHdrGrossSales         NVARCHAR(50),
    InvHdrNetSales           NVARCHAR(50),
    InvHdrCustDiscountAmt    NVARCHAR(50),
    InvHdrOrderDiscountAmt   NVARCHAR(50),
    MaterialSurCharge        NVARCHAR(50),
    FuelSurCharge            NVARCHAR(50),
    Other                    NVARCHAR(50),
    Tax                      NVARCHAR(50),
    ShipMethod               NVARCHAR(100),
    -- 审计列
    _SourceFile              NVARCHAR(200),
    _SourceYear              INT,
    _LoadedAt                DATETIME2 DEFAULT SYSUTCDATETIME()
);
GO

-- 2.2 FFI 发票明细贴源表 (对应 FFI_InvoiceDetail2019-2026.csv, 33列; 保留源表拼写)
IF OBJECT_ID('ods.FFI_InvoiceDetail', 'U') IS NOT NULL DROP TABLE ods.FFI_InvoiceDetail;
CREATE TABLE ods.FFI_InvoiceDetail (
    InvoiceNo                NVARCHAR(50),
    InvoiceLineNo            NVARCHAR(20),
    OrderNo                  NVARCHAR(50),
    OrderLineNo              NVARCHAR(20),
    OrderLineTag1            NVARCHAR(100),
    OrderLineTag2            NVARCHAR(100),
    Style                    NVARCHAR(300),
    COnfigList               NVARCHAR(300),  -- 源CSV大写O拼写
    Covers                   NVARCHAR(300),
    CoverTypeID              NVARCHAR(50),
    Power                    NVARCHAR(20),
    PowerPlus                NVARCHAR(20),
    PowerMemory              NVARCHAR(20),
    Power220V                NVARCHAR(20),
    Swivel                   NVARCHAR(20),
    DuckCommander            NVARCHAR(20),
    iRecliner                NVARCHAR(20),
    Socozi                   NVARCHAR(20),
    Lumbar                   NVARCHAR(20),
    WirelessPower            NVARCHAR(20),
    UnitPrice                NVARCHAR(50),
    QtyShipped               NVARCHAR(50),
    GrossSales               NVARCHAR(50),
    CustDiscAmt              NVARCHAR(50),   -- 源CSV缩写
    NetSales                 NVARCHAR(50),
    OrderDiscountAmt         NVARCHAR(50),
    NetSaleAmt               NVARCHAR(50),
    MaterialCost             NVARCHAR(50),
    LaborCost                NVARCHAR(50),
    OtherCost                NVARCHAR(50),
    SGACost                  NVARCHAR(50),
    TotalCost                NVARCHAR(50),
    CommisionAmt             NVARCHAR(50),   -- 源CSV少一个s
    _SourceFile              NVARCHAR(200),
    _SourceYear              INT,
    _LoadedAt                DATETIME2 DEFAULT SYSUTCDATETIME()
);
GO

-- 2.3 SMI 发票抬头贴源表 (对应 SMI InvoiceHeader2018-2026.csv 及历史QVD导出)
IF OBJECT_ID('ods.SMI_InvoiceHeader', 'U') IS NOT NULL DROP TABLE ods.SMI_InvoiceHeader;
CREATE TABLE ods.SMI_InvoiceHeader (
    Document                 NVARCHAR(50),
    InvoiceDate              NVARCHAR(30),
    OrderNo                  NVARCHAR(50),
    OrderDate                NVARCHAR(30),
    RequestDate              NVARCHAR(30),
    CustomerPO               NVARCHAR(100),
    CustomerCode             NVARCHAR(50),
    ShipName                 NVARCHAR(200),
    ShipCity                 NVARCHAR(100),
    ShipState                NVARCHAR(50),
    ShipZipcode              NVARCHAR(30),
    ShipCountry              NVARCHAR(50),
    InvHdrProductSales       NVARCHAR(50),
    InvHdrGrossSales         NVARCHAR(50),
    InvHdrNetSales           NVARCHAR(50),
    InvHdrCustDiscountAmt    NVARCHAR(50),
    InvHdrOrderDiscountAmt   NVARCHAR(50),
    MaterialSurCharge        NVARCHAR(50),
    FuelSurCharge            NVARCHAR(50),
    Other                    NVARCHAR(50),
    Tax                      NVARCHAR(50),
    ShipMethod               NVARCHAR(100),
    _SourceFile              NVARCHAR(200),
    _SourceYear              INT,
    _LoadedAt                DATETIME2 DEFAULT SYSUTCDATETIME()
);
GO

-- 2.4 SMI 发票明细贴源表 (兼容 2008-2026 全部演进字段: Socozi/WirelessPower/NextLevel/WirelessCharge/SoldOrder/OrderCode)
IF OBJECT_ID('ods.SMI_InvoiceDetail', 'U') IS NOT NULL DROP TABLE ods.SMI_InvoiceDetail;
CREATE TABLE ods.SMI_InvoiceDetail (
    InvoiceNo                NVARCHAR(50),
    InvoiceLineNo            NVARCHAR(20),
    OrderNo                  NVARCHAR(50),
    OrderLineNo              NVARCHAR(20),
    OrderLineTag1            NVARCHAR(100),
    OrderLineTag2            NVARCHAR(100),
    Style                    NVARCHAR(300),
    ConfigList               NVARCHAR(300),
    Covers                   NVARCHAR(300),
    CoverTypeId              NVARCHAR(50),
    Power                    NVARCHAR(20),
    PowerPlus                NVARCHAR(20),
    PowerMemory              NVARCHAR(20),
    Power220V                NVARCHAR(20),
    Swivel                   NVARCHAR(20),
    DuckCommander            NVARCHAR(20),
    iRecliner                NVARCHAR(20),
    Socozi                   NVARCHAR(20),   -- 2016+
    Lumbar                   NVARCHAR(20),
    WirelessPower            NVARCHAR(20),   -- 2018+
    NextLevel                NVARCHAR(20),   -- 2019+
    WirelessCharge           NVARCHAR(20),   -- 2020+
    SoldOrder                NVARCHAR(20),   -- 2020+
    OrderCode                NVARCHAR(30),   -- 2018+
    UnitPrice                NVARCHAR(50),
    QtyShipped               NVARCHAR(50),
    GrossSales               NVARCHAR(50),
    CustDiscountAmt          NVARCHAR(50),
    NetSales                 NVARCHAR(50),
    OrderDiscountAmt         NVARCHAR(50),
    NetSaleAmt               NVARCHAR(50),
    MaterialCost             NVARCHAR(50),
    LaborCost                NVARCHAR(50),
    OtherCost                NVARCHAR(50),
    SGACost                  NVARCHAR(50),   -- 2018+
    TotalCost                NVARCHAR(50),
    CommisionAmt             NVARCHAR(50),
    _SourceFile              NVARCHAR(200),
    _SourceYear              INT,
    _LoadedAt                DATETIME2 DEFAULT SYSUTCDATETIME()
);
GO

-- 2.5 SMI 在手未结订单贴源表 (对应 OpenOrders.csv, 38列含OO后缀)
IF OBJECT_ID('ods.SMI_OpenOrders', 'U') IS NOT NULL DROP TABLE ods.SMI_OpenOrders;
CREATE TABLE ods.SMI_OpenOrders (
    SalesRepCode             NVARCHAR(50),
    CustomerCode             NVARCHAR(50),
    CustomerNameOO           NVARCHAR(200),
    ShipCityOO               NVARCHAR(100),
    ShipStateOO              NVARCHAR(50),
    RequestDateOO            NVARCHAR(30),
    OrderDateOO              NVARCHAR(30),
    OrderNoOO                NVARCHAR(50),
    OrderLineNoOO            NVARCHAR(20),
    CustPoOO                 NVARCHAR(100),
    OrderLineTag1OO          NVARCHAR(100),
    OrderLineTag2OO          NVARCHAR(100),
    SoldOrderOO              NVARCHAR(20),
    StyleOO                  NVARCHAR(300),
    ConfigListOO             NVARCHAR(300),
    CoversOnlyOO             NVARCHAR(300),
    PowerOO                  NVARCHAR(20),
    PowerPlusOO              NVARCHAR(20),
    PowerMemoryOO            NVARCHAR(20),
    Power220VOO              NVARCHAR(20),
    SwivelOO                 NVARCHAR(20),
    DuckCommanderOO          NVARCHAR(20),
    iReclinerOO              NVARCHAR(20),
    SocoziOO                 NVARCHAR(20),
    LumbarOO                 NVARCHAR(20),
    WirelessPowerOO          NVARCHAR(20),
    NextLevelOO              NVARCHAR(20),
    WirelessChargeOO         NVARCHAR(20),
    OpenDollarsOO            NVARCHAR(50),
    QtyOpenOO                NVARCHAR(50),
    QtyCompleteOO            NVARCHAR(50),
    QtyScheduledOO           NVARCHAR(50),
    SchedDateOO              NVARCHAR(30),
    SchedStatusOO            NVARCHAR(20),
    LateOO                   NVARCHAR(20),
    STKOO                    NVARCHAR(20),
    CoverTypeIdOO            NVARCHAR(50),
    OrderCode                NVARCHAR(30),
    _LoadedAt                DATETIME2 DEFAULT SYSUTCDATETIME()
);
GO

-- 2.6 FFI 在手未结订单贴源表 (对应 FFI_OpenOrders.csv, 32列)
IF OBJECT_ID('ods.FFI_OpenOrders', 'U') IS NOT NULL DROP TABLE ods.FFI_OpenOrders;
CREATE TABLE ods.FFI_OpenOrders (
    CustomerCode             NVARCHAR(50),
    ShipCity                 NVARCHAR(100),
    ShipState                NVARCHAR(50),
    RequestDate              NVARCHAR(30),
    OrderDate                NVARCHAR(30),
    OrderNo                  NVARCHAR(50),
    OrderLineNo              NVARCHAR(20),
    CustomerPO               NVARCHAR(100),
    OrderLineTag1            NVARCHAR(100),
    OrderLineTag2            NVARCHAR(100),
    Style                    NVARCHAR(300),
    ConfigList               NVARCHAR(300),
    Covers                   NVARCHAR(300),
    Power                    NVARCHAR(20),
    PowerPlus                NVARCHAR(20),
    PowerMemory              NVARCHAR(20),
    Power220V                NVARCHAR(20),
    Swivel                   NVARCHAR(20),
    DuckCommander            NVARCHAR(20),
    iRecliner                NVARCHAR(20),
    Socozi                   NVARCHAR(20),
    Lumbar                   NVARCHAR(20),
    WirelessPower            NVARCHAR(20),
    OpenDollars              NVARCHAR(50),
    QtyOpen                  NVARCHAR(50),
    QtyComplete              NVARCHAR(50),
    QtyScheduled             NVARCHAR(50),
    SchedDate                NVARCHAR(30),
    SchedStatus              NVARCHAR(20),
    Late                     NVARCHAR(20),
    STK                      NVARCHAR(20),
    CoverTypeID              NVARCHAR(50),
    _LoadedAt                DATETIME2 DEFAULT SYSUTCDATETIME()
);
GO

-- 2.7 维度贴源表 (客户 / 业务员 / 经理 / 款式 / 品类 / 财年日历)
IF OBJECT_ID('ods.SMI_Customer', 'U') IS NOT NULL DROP TABLE ods.SMI_Customer;
CREATE TABLE ods.SMI_Customer (
    CustomerCode             NVARCHAR(50),
    CustomerName             NVARCHAR(200),
    SalesRepCode             NVARCHAR(50),
    CustomerGroup            NVARCHAR(150),
    _LoadedAt                DATETIME2 DEFAULT SYSUTCDATETIME()
);

IF OBJECT_ID('ods.FFI_Customer', 'U') IS NOT NULL DROP TABLE ods.FFI_Customer;
CREATE TABLE ods.FFI_Customer (
    CustomerCode             NVARCHAR(50),
    CustomerName             NVARCHAR(200),
    SalesRepCode             NVARCHAR(50),
    CustomerGroup            NVARCHAR(150),
    SACustomerCode           NVARCHAR(50),   -- 关联至 SMI_Customer.CustomerCode
    _LoadedAt                DATETIME2 DEFAULT SYSUTCDATETIME()
);

IF OBJECT_ID('ods.SMI_SalesRep', 'U') IS NOT NULL DROP TABLE ods.SMI_SalesRep;
CREATE TABLE ods.SMI_SalesRep (
    SalesRepCode             NVARCHAR(50),
    SalesRepName             NVARCHAR(150),
    _LoadedAt                DATETIME2 DEFAULT SYSUTCDATETIME()
);

IF OBJECT_ID('ods.FFI_SalesRep', 'U') IS NOT NULL DROP TABLE ods.FFI_SalesRep;
CREATE TABLE ods.FFI_SalesRep (
    SalesRepCode             NVARCHAR(50),
    SalesRepName             NVARCHAR(150),
    _LoadedAt                DATETIME2 DEFAULT SYSUTCDATETIME()
);

IF OBJECT_ID('ods.Excel_SalesManagers', 'U') IS NOT NULL DROP TABLE ods.Excel_SalesManagers;
CREATE TABLE ods.Excel_SalesManagers (
    SalesManager_ID          NVARCHAR(50),
    SalesManager_Name        NVARCHAR(150),
    _LoadedAt                DATETIME2 DEFAULT SYSUTCDATETIME()
);

IF OBJECT_ID('ods.Excel_SalesManagers_SalesReps', 'U') IS NOT NULL DROP TABLE ods.Excel_SalesManagers_SalesReps;
CREATE TABLE ods.Excel_SalesManagers_SalesReps (
    CompanyCode              NVARCHAR(20),
    SalesRepCode             NVARCHAR(50),
    SalesManager_ID          NVARCHAR(50),
    _LoadedAt                DATETIME2 DEFAULT SYSUTCDATETIME()
);

IF OBJECT_ID('ods.FFI_Style', 'U') IS NOT NULL DROP TABLE ods.FFI_Style;
CREATE TABLE ods.FFI_Style (
    Style                    NVARCHAR(300),
    StyleGroup               NVARCHAR(150),
    ItemVolume               NVARCHAR(50),
    ProductTypeID            NVARCHAR(50),
    PowerHeadrest            NVARCHAR(20),
    _LoadedAt                DATETIME2 DEFAULT SYSUTCDATETIME()
);

IF OBJECT_ID('ods.FFI_Category', 'U') IS NOT NULL DROP TABLE ods.FFI_Category;
CREATE TABLE ods.FFI_Category (
    ID                       NVARCHAR(50),
    Name                     NVARCHAR(150),
    Description              NVARCHAR(300),
    Weight                   NVARCHAR(50),
    ShipperRate              NVARCHAR(50),
    CheckerRate              NVARCHAR(50),
    _LoadedAt                DATETIME2 DEFAULT SYSUTCDATETIME()
);

IF OBJECT_ID('ods.Excel_FiscalCalendar', 'U') IS NOT NULL DROP TABLE ods.Excel_FiscalCalendar;
CREATE TABLE ods.Excel_FiscalCalendar (
    CalendarDate             NVARCHAR(30),
    FiscalYear               INT,
    FiscalQuarter            NVARCHAR(20),
    FiscalPeriod             INT,
    _LoadedAt                DATETIME2 DEFAULT SYSUTCDATETIME()
);
GO
```

---

## 第三部分：DW 核心维度表、事实表与安全表 DDL（带高性能索引）

```sql
-- ============================================================================
-- 03. DW 核心维度表 (Conformed Dimensions)
-- ============================================================================

CREATE TABLE dw.Dim_Company (
    CompanyCode              VARCHAR(10)   NOT NULL PRIMARY KEY,
    CompanyName              NVARCHAR(100) NOT NULL,
    CompanyShortCN           NVARCHAR(50)  NOT NULL
);

INSERT INTO dw.Dim_Company (CompanyCode, CompanyName, CompanyShortCN)
VALUES
    ('SMI', N'Southern Motion Inc.', N'SMI(功能沙发)'),
    ('FFI', N'Fusion Furniture Inc.', N'FFI(布艺沙发)');
GO

CREATE TABLE dw.Dim_Calendar (
    DateKey                  INT           NOT NULL PRIMARY KEY, -- YYYYMMDD
    QlikDateSerial           INT           NOT NULL UNIQUE,      -- Excel/Qlik日期序列号(1899-12-30起)
    FullDate                 DATE          NOT NULL UNIQUE,
    CalendarYear             INT           NOT NULL,
    CalendarQuarter          TINYINT       NOT NULL,
    QuarterLabel             VARCHAR(4)    NOT NULL,             -- Q1..Q4
    YearQtr                  VARCHAR(10)   NOT NULL,             -- 2026-Q3
    CalendarMonth            TINYINT       NOT NULL,
    MonthShortName           VARCHAR(10)   NOT NULL,             -- Jan..Dec
    MonthYear                VARCHAR(15)   NOT NULL,             -- Aug-2026
    YearMonth                CHAR(7)       NOT NULL,             -- 2026-08
    CalendarWeek             TINYINT       NOT NULL,
    CalendarDay              TINYINT       NOT NULL,
    YYYYMMDD                 CHAR(8)       NOT NULL,
    -- 财年字段 (由 FiscalCalendar.xls 或帆软填报维护; 默认兜底与自然年一致)
    FiscalYear               INT           NOT NULL,
    FiscalQuarter            VARCHAR(10)   NOT NULL,
    FiscalPeriod             INT           NOT NULL,
    FiscalYearPeriod         VARCHAR(15)   NOT NULL,             -- FY2026-P08
    PriorYearDateKey         INT           NULL                  -- 同比基准日 DateKey
);
CREATE NONCLUSTERED INDEX IX_DimCalendar_Fiscal ON dw.Dim_Calendar (FiscalYear, FiscalQuarter, FiscalPeriod);
GO

CREATE TABLE dw.Dim_SalesManager (
    SalesManager_ID          VARCHAR(50)   NOT NULL PRIMARY KEY,
    SalesManager_Name        NVARCHAR(150) NOT NULL
);
GO

CREATE TABLE dw.Dim_SalesRep (
    SalesRepKey              VARCHAR(65)   NOT NULL PRIMARY KEY, -- CompanyCode + '-' + SalesRepCode
    CompanyCode              VARCHAR(10)   NOT NULL REFERENCES dw.Dim_Company(CompanyCode),
    SalesRepCode             VARCHAR(50)   NOT NULL,
    SalesRep_Name            NVARCHAR(150) NOT NULL,
    SalesManager_ID          VARCHAR(50)   NULL REFERENCES dw.Dim_SalesManager(SalesManager_ID)
);
GO

CREATE TABLE dw.Dim_Customer (
    CustomerKey              VARCHAR(65)   NOT NULL PRIMARY KEY, -- CompanyCode + '-' + CustomerCode
    CompanyCode              VARCHAR(10)   NOT NULL REFERENCES dw.Dim_Company(CompanyCode),
    CustomerCode             VARCHAR(50)   NOT NULL,
    CustomerName             NVARCHAR(200) NOT NULL,
    CustomerNameNumber       NVARCHAR(260) NOT NULL,             -- CustomerName (CustomerCode)
    SalesRepCode             VARCHAR(50)   NULL,
    SalesRepKey              VARCHAR(65)   NULL REFERENCES dw.Dim_SalesRep(SalesRepKey),
    CustomerGroup            NVARCHAR(150) NULL,                 -- 原公司内部客户组
    SOMOCustomerCode         VARCHAR(50)   NULL,                 -- 仅FFI: 对应的SMI母客户编号
    CustomerGroupSFI         NVARCHAR(150) NOT NULL,             -- 跨公司统一大客户组(2跳映射)
    AuthID                   VARCHAR(65)   NOT NULL,             -- 默认同 CustomerKey，可按规则聚合
    CustomerRecordCounter    TINYINT       NOT NULL DEFAULT 1
);
CREATE NONCLUSTERED INDEX IX_DimCustomer_GroupSFI ON dw.Dim_Customer (CustomerGroupSFI, CompanyCode);
CREATE NONCLUSTERED INDEX IX_DimCustomer_SalesRep ON dw.Dim_Customer (SalesRepKey);
GO

CREATE TABLE dw.Dim_ProductType (
    ProductTypeId            VARCHAR(50)   NOT NULL PRIMARY KEY,
    ProductTypeId_Parent     VARCHAR(50)   NULL,
    ProductTypeName          NVARCHAR(150) NOT NULL,
    ProductTypeL1            NVARCHAR(150) NULL,
    ProductTypeL2            NVARCHAR(150) NULL,
    ProductTypeL3            NVARCHAR(150) NULL,
    ProductTypePath          NVARCHAR(500) NULL,
    DefaultWeight            DECIMAL(18,4) NULL,
    ShipperRate              DECIMAL(18,4) NULL,
    CheckerRate              DECIMAL(18,4) NULL
);
GO

CREATE TABLE dw.Dim_CoverType (
    CoverTypeId              VARCHAR(50)   NOT NULL PRIMARY KEY,
    CoverTypeId_Parent       VARCHAR(50)   NULL,
    CoverTypeName            NVARCHAR(150) NOT NULL,
    CoverTypeL1              NVARCHAR(150) NULL,
    CoverTypeL2              NVARCHAR(150) NULL,
    CoverTypePath            NVARCHAR(500) NULL
);
INSERT INTO dw.Dim_CoverType (CoverTypeId, CoverTypeName, CoverTypeL1)
VALUES ('CF-FAB', N'Fusion Fabric (FFI Default)', N'Fabric');
GO

-- 已去重唯一款式维度表 (解决 FFI_Style.csv 689个主键13倍重复痛点!)
CREATE TABLE dw.Dim_Product (
    StyleKey                 VARCHAR(320)  NOT NULL PRIMARY KEY, -- CompanyCode + '-' + UPPER(LTRIM(RTRIM(RawStyle)))
    CompanyCode              VARCHAR(10)   NOT NULL,
    Style                    NVARCHAR(100) NOT NULL,             -- 短型号(FFI截取首个空格前)
    StyleFusionFull          NVARCHAR(300) NULL,                 -- FFI原始全长SKU
    ParsedConfigList         NVARCHAR(300) NULL,                 -- FFI空格后配置串
    PrimaryStyleGroup        NVARCHAR(150) NULL,                 -- 优先取非XXX开头的活跃主系列
    StyleGroupCount          INT           NOT NULL DEFAULT 1,   -- 该款号归属的系列总数
    ItemVolume               DECIMAL(18,4) NOT NULL DEFAULT 0,
    ProductTypeId            VARCHAR(50)   NULL,
    PowerHeadrest            VARCHAR(10)   NOT NULL DEFAULT 'no'
);
GO

-- 款式-系列多对多桥接表 (仅做系列专题分析时使用，常规销售宽表严禁直接Join!)
CREATE TABLE dw.Bridge_Product_StyleGroup (
    StyleKey                 VARCHAR(320)  NOT NULL REFERENCES dw.Dim_Product(StyleKey),
    StyleGroup               NVARCHAR(150) NOT NULL,
    IsDiscontinued           BIT           NOT NULL DEFAULT 0,   -- StyleGroup LIKE 'XXX%' 则为 1
    PRIMARY KEY (StyleKey, StyleGroup)
);
GO

-- ============================================================================
-- 04. DW 核心事实表 (按物理粒度严格拆分，彻底消灭 5.87x~9.78x 扇出!)
-- ============================================================================

-- 4.1 发票抬头事实表 (粒度: 1张发票 = CompanyCode + InvoiceNo + OrderNo)
CREATE TABLE dw.Fact_InvoiceHeader (
    CompanyCode              VARCHAR(10)   NOT NULL,
    InvoiceNo                VARCHAR(50)   NOT NULL,
    OrderNo                  VARCHAR(50)   NOT NULL,
    InvoiceDateKey           INT           NOT NULL REFERENCES dw.Dim_Calendar(DateKey),
    InvoiceDate              DATE          NOT NULL,
    OrderDate                DATE          NULL,
    RequestDate              DATE          NULL,
    CustomerKey              VARCHAR(65)   NOT NULL,
    CustomerPO               NVARCHAR(100) NULL,
    ShipName                 NVARCHAR(200) NULL,
    ShipCity                 NVARCHAR(100) NULL,
    ShipState                NVARCHAR(50)  NULL,
    ShipZipcode              VARCHAR(30)   NULL,
    ShipCountry              VARCHAR(50)   NULL,
    ShipMethod               NVARCHAR(100) NULL,
    -- 抬头专属金额指标 (仅允许在本表聚合!)
    InvHdrProductSales       DECIMAL(18,2) NOT NULL DEFAULT 0,
    InvHdrGrossSales         DECIMAL(18,2) NOT NULL DEFAULT 0,
    InvHdrCustDiscountAmt    DECIMAL(18,2) NOT NULL DEFAULT 0,
    InvHdrNetSales           DECIMAL(18,2) NOT NULL DEFAULT 0,
    InvHdrOrderDiscountAmt   DECIMAL(18,2) NOT NULL DEFAULT 0,
    MaterialSurCharge        DECIMAL(18,2) NOT NULL DEFAULT 0,
    FuelSurCharge            DECIMAL(18,2) NOT NULL DEFAULT 0,
    OtherCharges             DECIMAL(18,2) NOT NULL DEFAULT 0,
    TaxAmt                   DECIMAL(18,2) NOT NULL DEFAULT 0,
    -- 数据治理标记
    HasDetailLines           BIT           NOT NULL DEFAULT 1,   -- 0=孤儿抬头单(如2026年111笔$0单)
    IsCreditMemoHeader       BIT           NOT NULL DEFAULT 0,   -- InvHdrNetSales < 0
    IsHistoricalArchive      BIT           NOT NULL DEFAULT 0,   -- 1=历史QVD冷归档
    InvoiceYear              INT           NOT NULL,
    CONSTRAINT PK_Fact_InvoiceHeader PRIMARY KEY CLUSTERED (CompanyCode, InvoiceNo, OrderNo)
);
CREATE NONCLUSTERED INDEX IX_FactInvHdr_DateCust ON dw.Fact_InvoiceHeader (InvoiceDateKey, CustomerKey) INCLUDE (InvHdrNetSales, FuelSurCharge, TaxAmt);
CREATE NONCLUSTERED INDEX IX_FactInvHdr_InvNo    ON dw.Fact_InvoiceHeader (InvoiceNo);
CREATE NONCLUSTERED INDEX IX_FactInvHdr_OrderNo  ON dw.Fact_InvoiceHeader (OrderNo);
CREATE NONCLUSTERED INDEX IX_FactInvHdr_PO       ON dw.Fact_InvoiceHeader (CustomerPO) WHERE CustomerPO IS NOT NULL;
GO

-- 4.2 发票商品明细事实表 (粒度: 1条发票行 = CompanyCode + InvoiceNo + OrderNo + InvoiceLineNo)
CREATE TABLE dw.Fact_InvoiceDetail (
    CompanyCode              VARCHAR(10)   NOT NULL,
    InvoiceNo                VARCHAR(50)   NOT NULL,
    OrderNo                  VARCHAR(50)   NOT NULL,
    InvoiceLineNo            INT           NOT NULL,
    InvoiceDateKey           INT           NOT NULL REFERENCES dw.Dim_Calendar(DateKey),
    InvoiceDate              DATE          NOT NULL,
    InvoiceYear              INT           NOT NULL,
    CustomerKey              VARCHAR(65)   NOT NULL,
    StyleKey                 VARCHAR(320)  NOT NULL,
    Style                    NVARCHAR(100) NOT NULL,
    StyleFusionFull          NVARCHAR(300) NULL,
    CoverTypeId              VARCHAR(50)   NULL,
    OrderLineNo              INT           NULL,
    OrderLineTag1            NVARCHAR(100) NULL,
    OrderLineTag2            NVARCHAR(100) NULL,
    ConfigList               NVARCHAR(300) NULL,
    Covers                   NVARCHAR(300) NULL,
    OrderCode                VARCHAR(30)   NULL,                 -- 统一大写: 1 / QS
    SoldOrder                VARCHAR(10)   NULL,
    -- 12个SMI电动/功能特征标识 (FFI默认为'N/A')
    PowerFlag                VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    PowerPlusFlag            VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    PowerMemoryFlag          VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    Power220VFlag            VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    SwivelFlag               VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    DuckCommanderFlag        VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    iReclinerFlag            VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    SocoziFlag               VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    LumbarFlag               VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    WirelessPowerFlag        VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    NextLevelFlag            VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    WirelessChargeFlag       VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    -- 行级金额/数量/成本指标 (可安全 SUM)
    UnitPrice                DECIMAL(18,4) NOT NULL DEFAULT 0,
    QtyShipped               DECIMAL(18,4) NOT NULL DEFAULT 0,
    GrossSales               DECIMAL(18,2) NOT NULL DEFAULT 0,
    CustDiscountAmt          DECIMAL(18,2) NOT NULL DEFAULT 0,
    NetSales                 DECIMAL(18,2) NOT NULL DEFAULT 0,
    OrderDiscountAmt         DECIMAL(18,2) NOT NULL DEFAULT 0,
    NetSaleAmt               DECIMAL(18,2) NOT NULL DEFAULT 0,
    MaterialCost             DECIMAL(18,4) NOT NULL DEFAULT 0,
    LaborCost                DECIMAL(18,4) NOT NULL DEFAULT 0,
    OtherCost                DECIMAL(18,4) NOT NULL DEFAULT 0,
    SGACost                  DECIMAL(18,4) NOT NULL DEFAULT 0,
    TotalCost                DECIMAL(18,4) NOT NULL DEFAULT 0,
    CommissionAmt            DECIMAL(18,4) NOT NULL DEFAULT 0,
    ShippedItemVolume        DECIMAL(18,4) NOT NULL DEFAULT 0,
    -- 业务治理标记
    IsCreditMemo             BIT           NOT NULL DEFAULT 0,   -- QtyShipped < 0 OR NetSaleAmt < 0
    IsZeroDollarLine         BIT           NOT NULL DEFAULT 0,   -- NetSaleAmt = 0
    IsHistoricalArchive      BIT           NOT NULL DEFAULT 0,
    CONSTRAINT PK_Fact_InvoiceDetail PRIMARY KEY NONCLUSTERED (CompanyCode, InvoiceNo, OrderNo, InvoiceLineNo)
);
-- 聚集列存储索引: 百万级明细聚合 < 150ms
CREATE CLUSTERED COLUMNSTORE INDEX CCI_Fact_InvoiceDetail ON dw.Fact_InvoiceDetail;
GO

-- 4.3 在手未结订单事实表 (每日全量快照替换, 代理主键兼容SMI同OrderLine分批排产拆分)
CREATE TABLE dw.Fact_OpenOrders (
    OpenOrderRowId           BIGINT        IDENTITY(1,1) NOT NULL PRIMARY KEY CLUSTERED,
    SnapshotDate             DATE          NOT NULL DEFAULT CAST(GETDATE() AS DATE),
    CompanyCode              VARCHAR(10)   NOT NULL,
    OrderNo                  VARCHAR(50)   NOT NULL,
    OrderLineNo              INT           NOT NULL,
    SchedSplitSeq            INT           NOT NULL DEFAULT 1,   -- 同一(OrderNo,OrderLineNo)按排产行编号
    OrderDateKey             INT           NULL,                 -- 异常日期(如2066)置NULL防止破坏外键
    OrderDate                DATE          NULL,
    RequestDate              DATE          NULL,
    SchedDate                DATE          NULL,
    CustomerKey              VARCHAR(65)   NOT NULL,
    StyleKey                 VARCHAR(320)  NOT NULL,
    Style                    NVARCHAR(100) NOT NULL,
    StyleFusionFull          NVARCHAR(300) NULL,
    CoverTypeId              VARCHAR(50)   NULL,
    CustomerPO               NVARCHAR(100) NULL,
    ShipCity                 NVARCHAR(100) NULL,
    ShipState                NVARCHAR(50)  NULL,
    OrderLineTag1            NVARCHAR(100) NULL,
    OrderLineTag2            NVARCHAR(100) NULL,
    ConfigList               NVARCHAR(300) NULL,
    Covers                   NVARCHAR(300) NULL,
    OrderCode                VARCHAR(30)   NULL,                 -- 统一大写: '1' / 'QS' (修复QS/qs混用)
    SoldOrder                VARCHAR(10)   NULL,
    SchedStatus              VARCHAR(20)   NULL,                 -- P / A / F / Unscheduled
    LateFlag                 VARCHAR(10)   NOT NULL DEFAULT 'no',
    StkFlag                  VARCHAR(10)   NOT NULL DEFAULT 'Non-Stk',
    -- 12个SMI功能特征列
    PowerFlag                VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    PowerPlusFlag            VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    PowerMemoryFlag          VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    Power220VFlag            VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    SwivelFlag               VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    DuckCommanderFlag        VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    iReclinerFlag            VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    SocoziFlag               VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    LumbarFlag               VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    WirelessPowerFlag        VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    NextLevelFlag            VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    WirelessChargeFlag       VARCHAR(10)   NOT NULL DEFAULT 'N/A',
    -- 在手度量
    OpenDollars              DECIMAL(18,2) NOT NULL DEFAULT 0,
    QtyOpen                  DECIMAL(18,4) NOT NULL DEFAULT 0,
    QtyComplete              DECIMAL(18,4) NOT NULL DEFAULT 0,
    QtyScheduled             DECIMAL(18,4) NOT NULL DEFAULT 0,
    OrderItemVolume          DECIMAL(18,4) NOT NULL DEFAULT 0,
    -- 异常质量告警标记
    IsNegativeScheduled      BIT           NOT NULL DEFAULT 0,   -- FFI 实测20行 QtyScheduled < 0
    IsAbnormalOrderDate      BIT           NOT NULL DEFAULT 0    -- SMI 实测存在 2066-03-02 异常日期
);
CREATE NONCLUSTERED INDEX IX_FactOpenOrders_CompCust ON dw.Fact_OpenOrders (CompanyCode, CustomerKey, LateFlag) INCLUDE (OpenDollars, QtyOpen, QtyScheduled, QtyComplete);
GO

-- ============================================================================
-- 05. 权限安全表 (替代 QlikView Section Access & TABACCESS) + ETL审计日志
-- ============================================================================
CREATE TABLE sec.User_CustomerAuth (
    FineUsername             NVARCHAR(100) NOT NULL,             -- 对应帆软 $fine_username
    AuthScopeType            VARCHAR(20)   NOT NULL,             -- ALL / COMPANY / MANAGER / REP / CUSTOMER
    ScopeValue               VARCHAR(100)  NOT NULL,             -- '*' / 'SMI' / ManagerID / SalesRepKey / CustomerKey
    IsActive                 BIT           NOT NULL DEFAULT 1,
    PRIMARY KEY (FineUsername, AuthScopeType, ScopeValue)
);

CREATE TABLE sec.User_TabAccess (
    FineUsername             NVARCHAR(100) NOT NULL PRIMARY KEY,
    CanViewSales             BIT           NOT NULL DEFAULT 0,
    CanViewFiscalSales       BIT           NOT NULL DEFAULT 0,
    CanViewOpenOrders        BIT           NOT NULL DEFAULT 0,
    CanViewInvoiceSearch     BIT           NOT NULL DEFAULT 0,
    CanViewCostAndMargin     BIT           NOT NULL DEFAULT 0    -- 额外增强: 控制业务员是否可见成本与毛利
);

CREATE TABLE dw.ETL_Audit_Log (
    AuditId                  BIGINT IDENTITY(1,1) PRIMARY KEY,
    BatchTime                DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    StepName                 NVARCHAR(100) NOT NULL,
    TargetTable              NVARCHAR(100) NOT NULL,
    RowCountLoaded           INT           NOT NULL,
    ControlAmount            DECIMAL(18,2) NULL,
    AnomalyCount             INT           NOT NULL DEFAULT 0,
    Notes                    NVARCHAR(500) NULL
);
GO
```

---

## 第四部分：核心 ETL 清洗与转换存储过程（完美复刻并超越 QlikView 逻辑）

```sql
-- ============================================================================
-- 06. 辅助初始化: 生成标准自然日历并融合财年配置 (2007-01-01 ~ 2035-12-31)
-- ============================================================================
CREATE OR ALTER PROCEDURE dw.usp_Build_Dim_Calendar
AS
BEGIN
    SET NOCOUNT ON;

    ;WITH Dates AS (
        SELECT CAST('2007-01-01' AS DATE) AS d
        UNION ALL
        SELECT DATEADD(DAY, 1, d) FROM Dates WHERE d < '2035-12-31'
    )
    MERGE dw.Dim_Calendar AS tgt
    USING (
        SELECT
            CAST(CONVERT(CHAR(8), d.d, 112) AS INT)                       AS DateKey,
            DATEDIFF(DAY, '1899-12-30', d.d)                              AS QlikDateSerial,
            d.d                                                           AS FullDate,
            YEAR(d.d)                                                     AS CalendarYear,
            DATEPART(QUARTER, d.d)                                        AS CalendarQuarter,
            'Q' + CAST(DATEPART(QUARTER, d.d) AS VARCHAR(1))              AS QuarterLabel,
            CAST(YEAR(d.d) AS VARCHAR(4)) + '-Q' + CAST(DATEPART(QUARTER, d.d) AS VARCHAR(1)) AS YearQtr,
            MONTH(d.d)                                                    AS CalendarMonth,
            LEFT(DATENAME(MONTH, d.d), 3)                                 AS MonthShortName,
            LEFT(DATENAME(MONTH, d.d), 3) + '-' + CAST(YEAR(d.d) AS VARCHAR(4)) AS MonthYear,
            CONVERT(CHAR(7), d.d, 120)                                    AS YearMonth,
            DATEPART(WEEK, d.d)                                           AS CalendarWeek,
            DAY(d.d)                                                      AS CalendarDay,
            CONVERT(CHAR(8), d.d, 112)                                    AS YYYYMMDD,
            COALESCE(fc.FiscalYear, YEAR(d.d))                            AS FiscalYear,
            COALESCE(NULLIF(LTRIM(RTRIM(fc.FiscalQuarter)), ''), 'FQ' + CAST(DATEPART(QUARTER, d.d) AS VARCHAR(1))) AS FiscalQuarter,
            COALESCE(fc.FiscalPeriod, MONTH(d.d))                         AS FiscalPeriod,
            'FY' + CAST(COALESCE(fc.FiscalYear, YEAR(d.d)) AS VARCHAR(4))
                + '-P' + RIGHT('0' + CAST(COALESCE(fc.FiscalPeriod, MONTH(d.d)) AS VARCHAR(2)), 2) AS FiscalYearPeriod,
            CAST(CONVERT(CHAR(8), DATEADD(YEAR, -1, d.d), 112) AS INT)    AS PriorYearDateKey
        FROM Dates d
        LEFT JOIN ods.Excel_FiscalCalendar fc
            ON TRY_CONVERT(DATE, fc.CalendarDate) = d.d
    ) AS src ON tgt.DateKey = src.DateKey
    WHEN MATCHED THEN UPDATE SET
        tgt.FiscalYear = src.FiscalYear,
        tgt.FiscalQuarter = src.FiscalQuarter,
        tgt.FiscalPeriod = src.FiscalPeriod,
        tgt.FiscalYearPeriod = src.FiscalYearPeriod
    WHEN NOT MATCHED THEN INSERT (
        DateKey, QlikDateSerial, FullDate, CalendarYear, CalendarQuarter, QuarterLabel, YearQtr,
        CalendarMonth, MonthShortName, MonthYear, YearMonth, CalendarWeek, CalendarDay, YYYYMMDD,
        FiscalYear, FiscalQuarter, FiscalPeriod, FiscalYearPeriod, PriorYearDateKey
    ) VALUES (
        src.DateKey, src.QlikDateSerial, src.FullDate, src.CalendarYear, src.CalendarQuarter, src.QuarterLabel, src.YearQtr,
        src.CalendarMonth, src.MonthShortName, src.MonthYear, src.YearMonth, src.CalendarWeek, src.CalendarDay, src.YYYYMMDD,
        src.FiscalYear, src.FiscalQuarter, src.FiscalPeriod, src.FiscalYearPeriod, src.PriorYearDateKey
    )
    OPTION (MAXRECURSION 20000);
END
GO

-- ============================================================================
-- 07. 维度清洗: 客户维度 (精准复刻 dimCustomer/LoadScript.txt 的2跳 SFI 映射)
-- ============================================================================
CREATE OR ALTER PROCEDURE dw.usp_Load_Dim_Customer
AS
BEGIN
    SET NOCOUNT ON;

    -- 合并 SMI 与 FFI 客户，实现 FFI.SACustomerCode -> SMI.CustomerCode -> CustomerGroupSFI
    ;WITH SMI_Base AS (
        SELECT
            'SMI'                                                                AS CompanyCode,
            LTRIM(RTRIM(CustomerCode))                                           AS CustomerCode,
            COALESCE(NULLIF(LTRIM(RTRIM(CustomerName)), ''), 'Unknown')          AS CustomerName,
            LTRIM(RTRIM(SalesRepCode))                                           AS SalesRepCode,
            NULLIF(LTRIM(RTRIM(CustomerGroup)), '')                              AS CustomerGroup
        FROM ods.SMI_Customer
        WHERE NULLIF(LTRIM(RTRIM(CustomerCode)), '') IS NOT NULL
    ),
    FFI_Base AS (
        SELECT
            'FFI'                                                                AS CompanyCode,
            LTRIM(RTRIM(f.CustomerCode))                                         AS CustomerCode,
            COALESCE(NULLIF(LTRIM(RTRIM(f.CustomerName)), ''), 'Unknown')        AS CustomerName,
            LTRIM(RTRIM(f.SalesRepCode))                                         AS SalesRepCode,
            NULLIF(LTRIM(RTRIM(f.CustomerGroup)), '')                            AS CustomerGroup,
            NULLIF(LTRIM(RTRIM(f.SACustomerCode)), '')                           AS SOMOCustomerCode,
            -- 2跳映射: FFI SACustomerCode -> SMI CustomerGroup -> 兜底自身 CustomerGroup -> 兜底 CustomerName
            COALESCE(
                s.CustomerGroup,
                NULLIF(LTRIM(RTRIM(f.CustomerGroup)), ''),
                NULLIF(LTRIM(RTRIM(f.CustomerName)), ''),
                'Unassigned'
            )                                                                    AS CustomerGroupSFI
        FROM ods.FFI_Customer f
        LEFT JOIN SMI_Base s
            ON NULLIF(LTRIM(RTRIM(f.SACustomerCode)), '') = s.CustomerCode
        WHERE NULLIF(LTRIM(RTRIM(f.CustomerCode)), '') IS NOT NULL
    ),
    Unified AS (
        SELECT
            CompanyCode + '-' + CustomerCode                                     AS CustomerKey,
            CompanyCode, CustomerCode, CustomerName,
            CustomerName + ' (' + CustomerCode + ')'                             AS CustomerNameNumber,
            SalesRepCode,
            CASE WHEN NULLIF(SalesRepCode, '') IS NOT NULL THEN CompanyCode + '-' + SalesRepCode END AS SalesRepKey,
            CustomerGroup,
            CAST(NULL AS VARCHAR(50))                                            AS SOMOCustomerCode,
            COALESCE(CustomerGroup, CustomerName, 'Unassigned')                  AS CustomerGroupSFI
        FROM SMI_Base
        UNION ALL
        SELECT
            CompanyCode + '-' + CustomerCode                                     AS CustomerKey,
            CompanyCode, CustomerCode, CustomerName,
            CustomerName + ' (' + CustomerCode + ')'                             AS CustomerNameNumber,
            SalesRepCode,
            CASE WHEN NULLIF(SalesRepCode, '') IS NOT NULL THEN CompanyCode + '-' + SalesRepCode END AS SalesRepKey,
            CustomerGroup,
            SOMOCustomerCode,
            CustomerGroupSFI
        FROM FFI_Base
    )
    MERGE dw.Dim_Customer AS tgt
    USING Unified AS src ON tgt.CustomerKey = src.CustomerKey
    WHEN MATCHED THEN UPDATE SET
        tgt.CustomerName       = src.CustomerName,
        tgt.CustomerNameNumber = src.CustomerNameNumber,
        tgt.SalesRepCode       = src.SalesRepCode,
        tgt.SalesRepKey        = src.SalesRepKey,
        tgt.CustomerGroup      = src.CustomerGroup,
        tgt.SOMOCustomerCode   = src.SOMOCustomerCode,
        tgt.CustomerGroupSFI   = src.CustomerGroupSFI
    WHEN NOT MATCHED THEN INSERT (
        CustomerKey, CompanyCode, CustomerCode, CustomerName, CustomerNameNumber,
        SalesRepCode, SalesRepKey, CustomerGroup, SOMOCustomerCode, CustomerGroupSFI, AuthID
    ) VALUES (
        src.CustomerKey, src.CompanyCode, src.CustomerCode, src.CustomerName, src.CustomerNameNumber,
        src.SalesRepCode, src.SalesRepKey, src.CustomerGroup, src.SOMOCustomerCode, src.CustomerGroupSFI, src.CustomerKey
    );
END
GO

-- ============================================================================
-- 08. 维度清洗: FFI 产品维度去重 + 字符串解析 (彻底消灭 13 倍重复翻倍!)
-- ============================================================================
CREATE OR ALTER PROCEDURE dw.usp_Load_Dim_Product_FFI
AS
BEGIN
    SET NOCOUNT ON;

    -- 8.1 加载 FFI_Category 到 Dim_ProductType
    MERGE dw.Dim_ProductType AS tgt
    USING (
        SELECT
            LTRIM(RTRIM(ID))                        AS ProductTypeId,
            COALESCE(NULLIF(LTRIM(RTRIM(Name)), ''), 'Unknown') AS ProductTypeName,
            TRY_CAST(Weight AS DECIMAL(18,4))       AS DefaultWeight,
            TRY_CAST(ShipperRate AS DECIMAL(18,4))  AS ShipperRate,
            TRY_CAST(CheckerRate AS DECIMAL(18,4))  AS CheckerRate
        FROM ods.FFI_Category
        WHERE NULLIF(LTRIM(RTRIM(ID)), '') IS NOT NULL
    ) AS src ON tgt.ProductTypeId = src.ProductTypeId
    WHEN MATCHED THEN UPDATE SET
        tgt.ProductTypeName = src.ProductTypeName,
        tgt.DefaultWeight   = src.DefaultWeight,
        tgt.ShipperRate     = src.ShipperRate,
        tgt.CheckerRate     = src.CheckerRate
    WHEN NOT MATCHED THEN INSERT (ProductTypeId, ProductTypeName, DefaultWeight, ShipperRate, CheckerRate)
    VALUES (src.ProductTypeId, src.ProductTypeName, src.DefaultWeight, src.ShipperRate, src.CheckerRate);

    -- 8.2 对 FFI_Style 去重: 优先选择非 'XXX' 开头的活跃 StyleGroup 作为 PrimaryStyleGroup
    ;WITH RawFFI AS (
        SELECT
            'FFI-' + UPPER(LTRIM(RTRIM(Style))) AS StyleKey,
            LTRIM(RTRIM(Style))                 AS StyleFusionFull,
            -- 复刻 QlikView SubField(Style,' ',1)
            CASE
                WHEN CHARINDEX(' ', LTRIM(RTRIM(Style))) > 0
                THEN LEFT(LTRIM(RTRIM(Style)), CHARINDEX(' ', LTRIM(RTRIM(Style))) - 1)
                ELSE LTRIM(RTRIM(Style))
            END                                 AS ShortStyle,
            -- 复刻 QlikView Trim(Mid(Style, index(Style,' ')))
            CASE
                WHEN CHARINDEX(' ', LTRIM(RTRIM(Style))) > 0
                THEN LTRIM(RTRIM(SUBSTRING(LTRIM(RTRIM(Style)), CHARINDEX(' ', LTRIM(RTRIM(Style))) + 1, 300)))
                ELSE ''
            END                                 AS ParsedConfigList,
            NULLIF(LTRIM(RTRIM(StyleGroup)), '') AS StyleGroup,
            COALESCE(TRY_CAST(ItemVolume AS DECIMAL(18,4)), 0) AS ItemVolume,
            NULLIF(LTRIM(RTRIM(ProductTypeID)), '') AS ProductTypeId,
            LOWER(COALESCE(NULLIF(LTRIM(RTRIM(PowerHeadrest)), ''), 'no')) AS PowerHeadrest
        FROM ods.FFI_Style
        WHERE NULLIF(LTRIM(RTRIM(Style)), '') IS NOT NULL
    ),
    Ranked AS (
        SELECT
            *,
            COUNT(*) OVER (PARTITION BY StyleKey) AS StyleGroupCount,
            ROW_NUMBER() OVER (
                PARTITION BY StyleKey
                ORDER BY
                    CASE WHEN StyleGroup IS NOT NULL AND StyleGroup NOT LIKE 'XXX%' THEN 0 ELSE 1 END,
                    StyleGroup ASC
            ) AS rn
        FROM RawFFI
    )
    MERGE dw.Dim_Product AS tgt
    USING (SELECT * FROM Ranked WHERE rn = 1) AS src ON tgt.StyleKey = src.StyleKey
    WHEN MATCHED THEN UPDATE SET
        tgt.Style             = src.ShortStyle,
        tgt.StyleFusionFull   = src.StyleFusionFull,
        tgt.ParsedConfigList  = src.ParsedConfigList,
        tgt.PrimaryStyleGroup = src.StyleGroup,
        tgt.StyleGroupCount   = src.StyleGroupCount,
        tgt.ItemVolume        = src.ItemVolume,
        tgt.ProductTypeId     = src.ProductTypeId,
        tgt.PowerHeadrest     = src.PowerHeadrest
    WHEN NOT MATCHED THEN INSERT (
        StyleKey, CompanyCode, Style, StyleFusionFull, ParsedConfigList,
        PrimaryStyleGroup, StyleGroupCount, ItemVolume, ProductTypeId, PowerHeadrest
    ) VALUES (
        src.StyleKey, 'FFI', src.ShortStyle, src.StyleFusionFull, src.ParsedConfigList,
        src.StyleGroup, src.StyleGroupCount, src.ItemVolume, src.ProductTypeId, src.PowerHeadrest
    );

    -- 8.3 维护完整多对多系列桥接表 (保留历史 XXX 系列以便回溯)
    DELETE FROM dw.Bridge_Product_StyleGroup WHERE StyleKey LIKE 'FFI-%';
    INSERT INTO dw.Bridge_Product_StyleGroup (StyleKey, StyleGroup, IsDiscontinued)
    SELECT DISTINCT
        'FFI-' + UPPER(LTRIM(RTRIM(Style))),
        LTRIM(RTRIM(StyleGroup)),
        CASE WHEN LTRIM(RTRIM(StyleGroup)) LIKE 'XXX%' THEN 1 ELSE 0 END
    FROM ods.FFI_Style
    WHERE NULLIF(LTRIM(RTRIM(Style)), '') IS NOT NULL
      AND NULLIF(LTRIM(RTRIM(StyleGroup)), '') IS NOT NULL;
END
GO

-- ============================================================================
-- 09. 事实清洗: FFI 发票抬头与明细分离入仓 (支持按年份重刷, 杜绝扇出!)
-- ============================================================================
CREATE OR ALTER PROCEDURE dw.usp_Load_Fact_Invoices_FFI
    @ReloadYear INT = NULL -- NULL表示重刷ods全部年份, 指定年份(如2026)则仅刷该年
AS
BEGIN
    SET NOCOUNT ON;

    -- 9.1 清理目标区间 (保证幂等重跑)
    DELETE FROM dw.Fact_InvoiceDetail
    WHERE CompanyCode = 'FFI' AND IsHistoricalArchive = 0
      AND (@ReloadYear IS NULL OR InvoiceYear = @ReloadYear);

    DELETE FROM dw.Fact_InvoiceHeader
    WHERE CompanyCode = 'FFI' AND IsHistoricalArchive = 0
      AND (@ReloadYear IS NULL OR InvoiceYear = @ReloadYear);

    -- 9.2 装载发票抬头 (严格1张发票1行)
    ;WITH DetailKeys AS (
        SELECT DISTINCT LTRIM(RTRIM(InvoiceNo)) AS InvoiceNo, LTRIM(RTRIM(OrderNo)) AS OrderNo
        FROM ods.FFI_InvoiceDetail
        WHERE @ReloadYear IS NULL OR _SourceYear = @ReloadYear
    )
    INSERT INTO dw.Fact_InvoiceHeader (
        CompanyCode, InvoiceNo, OrderNo, InvoiceDateKey, InvoiceDate, OrderDate, RequestDate,
        CustomerKey, CustomerPO, ShipName, ShipCity, ShipState, ShipZipcode, ShipCountry, ShipMethod,
        InvHdrProductSales, InvHdrGrossSales, InvHdrCustDiscountAmt, InvHdrNetSales, InvHdrOrderDiscountAmt,
        MaterialSurCharge, FuelSurCharge, OtherCharges, TaxAmt,
        HasDetailLines, IsCreditMemoHeader, IsHistoricalArchive, InvoiceYear
    )
    SELECT
        'FFI' AS CompanyCode,
        LTRIM(RTRIM(h.Document))                                      AS InvoiceNo,
        LTRIM(RTRIM(h.InvoiceOrderNo))                                AS OrderNo,
        CAST(CONVERT(CHAR(8), TRY_CONVERT(DATE, h.InvoiceDate, 101), 112) AS INT) AS InvoiceDateKey,
        TRY_CONVERT(DATE, h.InvoiceDate, 101)                         AS InvoiceDate,
        TRY_CONVERT(DATE, h.InvoiceOrderDate, 101)                    AS OrderDate,
        TRY_CONVERT(DATE, h.InvoiceRequestDate, 101)                  AS RequestDate,
        'FFI-' + LTRIM(RTRIM(h.InvoiceCustomerCode))                  AS CustomerKey,
        NULLIF(LTRIM(RTRIM(h.InvoiceCustomerPO)), '')                 AS CustomerPO,
        NULLIF(LTRIM(RTRIM(h.ShipName)), '')                          AS ShipName,
        NULLIF(LTRIM(RTRIM(h.ShipCity)), '')                          AS ShipCity,
        NULLIF(LTRIM(RTRIM(h.ShipState)), '')                         AS ShipState,
        NULLIF(LTRIM(RTRIM(h.ShipZip)), '')                           AS ShipZipcode,
        NULLIF(LTRIM(RTRIM(h.ShipCountry)), '')                       AS ShipCountry,
        NULLIF(LTRIM(RTRIM(h.ShipMethod)), '')                        AS ShipMethod,
        COALESCE(TRY_CAST(h.InvHdrProductSales AS DECIMAL(18,2)), 0),
        COALESCE(TRY_CAST(h.InvHdrGrossSales AS DECIMAL(18,2)), 0),
        COALESCE(TRY_CAST(h.InvHdrCustDiscountAmt AS DECIMAL(18,2)), 0),
        COALESCE(TRY_CAST(h.InvHdrNetSales AS DECIMAL(18,2)), 0),
        COALESCE(TRY_CAST(h.InvHdrOrderDiscountAmt AS DECIMAL(18,2)), 0),
        COALESCE(TRY_CAST(h.MaterialSurCharge AS DECIMAL(18,2)), 0),
        COALESCE(TRY_CAST(h.FuelSurCharge AS DECIMAL(18,2)), 0),
        COALESCE(TRY_CAST(h.Other AS DECIMAL(18,2)), 0),
        COALESCE(TRY_CAST(h.Tax AS DECIMAL(18,2)), 0),
        CASE WHEN dk.InvoiceNo IS NOT NULL THEN 1 ELSE 0 END          AS HasDetailLines,
        CASE WHEN COALESCE(TRY_CAST(h.InvHdrNetSales AS DECIMAL(18,2)), 0) < 0 THEN 1 ELSE 0 END,
        0,
        YEAR(TRY_CONVERT(DATE, h.InvoiceDate, 101))                   AS InvoiceYear
    FROM ods.FFI_InvoiceHeader h
    LEFT JOIN DetailKeys dk
        ON LTRIM(RTRIM(h.Document)) = dk.InvoiceNo
       AND LTRIM(RTRIM(h.InvoiceOrderNo)) = dk.OrderNo
    WHERE (@ReloadYear IS NULL OR h._SourceYear = @ReloadYear)
      AND TRY_CONVERT(DATE, h.InvoiceDate, 101) IS NOT NULL;

    -- 9.3 装载发票明细 (关联已入库的Header补齐日期与客户键, 自动切割FFI Style并计算发货体积)
    INSERT INTO dw.Fact_InvoiceDetail (
        CompanyCode, InvoiceNo, OrderNo, InvoiceLineNo, InvoiceDateKey, InvoiceDate, InvoiceYear,
        CustomerKey, StyleKey, Style, StyleFusionFull, CoverTypeId,
        OrderLineNo, OrderLineTag1, OrderLineTag2, ConfigList, Covers,
        UnitPrice, QtyShipped, GrossSales, CustDiscountAmt, NetSales, OrderDiscountAmt, NetSaleAmt,
        MaterialCost, LaborCost, OtherCost, SGACost, TotalCost, CommissionAmt, ShippedItemVolume,
        IsCreditMemo, IsZeroDollarLine, IsHistoricalArchive
    )
    SELECT
        'FFI'                                                         AS CompanyCode,
        LTRIM(RTRIM(d.InvoiceNo))                                     AS InvoiceNo,
        LTRIM(RTRIM(d.OrderNo))                                       AS OrderNo,
        TRY_CAST(d.InvoiceLineNo AS INT)                              AS InvoiceLineNo,
        h.InvoiceDateKey,
        h.InvoiceDate,
        h.InvoiceYear,
        h.CustomerKey,
        'FFI-' + UPPER(LTRIM(RTRIM(d.Style)))                         AS StyleKey,
        CASE
            WHEN CHARINDEX(' ', LTRIM(RTRIM(d.Style))) > 0
            THEN LEFT(LTRIM(RTRIM(d.Style)), CHARINDEX(' ', LTRIM(RTRIM(d.Style))) - 1)
            ELSE LTRIM(RTRIM(d.Style))
        END                                                           AS Style,
        LTRIM(RTRIM(d.Style))                                         AS StyleFusionFull,
        'CF-FAB'                                                      AS CoverTypeId, -- 原QlikView FFI固定值
        TRY_CAST(d.OrderLineNo AS INT)                                AS OrderLineNo,
        NULLIF(LTRIM(RTRIM(d.OrderLineTag1)), '')                     AS OrderLineTag1,
        NULLIF(LTRIM(RTRIM(d.OrderLineTag2)), '')                     AS OrderLineTag2,
        CASE
            WHEN CHARINDEX(' ', LTRIM(RTRIM(d.Style))) > 0
            THEN LTRIM(RTRIM(SUBSTRING(LTRIM(RTRIM(d.Style)), CHARINDEX(' ', LTRIM(RTRIM(d.Style))) + 1, 300)))
            ELSE ''
        END                                                           AS ConfigList,
        CASE
            WHEN CHARINDEX(' ', LTRIM(RTRIM(d.Style))) > 0
            THEN LTRIM(RTRIM(SUBSTRING(LTRIM(RTRIM(d.Style)), CHARINDEX(' ', LTRIM(RTRIM(d.Style))) + 1, 300)))
            ELSE ''
        END                                                           AS Covers,
        COALESCE(TRY_CAST(d.UnitPrice AS DECIMAL(18,4)), 0),
        COALESCE(TRY_CAST(d.QtyShipped AS DECIMAL(18,4)), 0),
        COALESCE(TRY_CAST(d.GrossSales AS DECIMAL(18,2)), 0),
        COALESCE(TRY_CAST(d.CustDiscAmt AS DECIMAL(18,2)), 0),        -- 源表拼写 CustDiscAmt
        COALESCE(TRY_CAST(d.NetSales AS DECIMAL(18,2)), 0),
        COALESCE(TRY_CAST(d.OrderDiscountAmt AS DECIMAL(18,2)), 0),
        COALESCE(TRY_CAST(d.NetSaleAmt AS DECIMAL(18,2)), 0),
        COALESCE(TRY_CAST(d.MaterialCost AS DECIMAL(18,4)), 0),
        COALESCE(TRY_CAST(d.LaborCost AS DECIMAL(18,4)), 0),
        COALESCE(TRY_CAST(d.OtherCost AS DECIMAL(18,4)), 0),
        COALESCE(TRY_CAST(d.SGACost AS DECIMAL(18,4)), 0),
        COALESCE(TRY_CAST(d.TotalCost AS DECIMAL(18,4)), 0),
        COALESCE(TRY_CAST(d.CommisionAmt AS DECIMAL(18,4)), 0),       -- 源表拼写 CommisionAmt
        COALESCE(TRY_CAST(d.QtyShipped AS DECIMAL(18,4)), 0) * COALESCE(p.ItemVolume, 0) AS ShippedItemVolume,
        CASE WHEN COALESCE(TRY_CAST(d.QtyShipped AS DECIMAL(18,4)), 0) < 0
               OR COALESCE(TRY_CAST(d.NetSaleAmt AS DECIMAL(18,2)), 0) < 0 THEN 1 ELSE 0 END,
        CASE WHEN COALESCE(TRY_CAST(d.NetSaleAmt AS DECIMAL(18,2)), 0) = 0 THEN 1 ELSE 0 END,
        0
    FROM ods.FFI_InvoiceDetail d
    INNER JOIN dw.Fact_InvoiceHeader h
        ON h.CompanyCode = 'FFI'
       AND h.InvoiceNo   = LTRIM(RTRIM(d.InvoiceNo))
       AND h.OrderNo     = LTRIM(RTRIM(d.OrderNo))
    LEFT JOIN dw.Dim_Product p
        ON p.StyleKey    = 'FFI-' + UPPER(LTRIM(RTRIM(d.Style)))
    WHERE (@ReloadYear IS NULL OR d._SourceYear = @ReloadYear);

    -- 9.4 写入每日审计日志
    INSERT INTO dw.ETL_Audit_Log (StepName, TargetTable, RowCountLoaded, ControlAmount, Notes)
    SELECT 'usp_Load_Fact_Invoices_FFI', 'dw.Fact_InvoiceDetail', COUNT(*), SUM(NetSaleAmt),
           CONCAT('ReloadYear=', COALESCE(CAST(@ReloadYear AS VARCHAR(10)), 'ALL'))
    FROM dw.Fact_InvoiceDetail
    WHERE CompanyCode = 'FFI' AND (@ReloadYear IS NULL OR InvoiceYear = @ReloadYear);
END
GO

-- ============================================================================
-- 10. 事实清洗: 双公司在手未结订单合并入仓 (含 2066 日期熔断 + QS规范化 + 负排产标红)
-- ============================================================================
CREATE OR ALTER PROCEDURE dw.usp_Load_Fact_OpenOrders
AS
BEGIN
    SET NOCOUNT ON;

    TRUNCATE TABLE dw.Fact_OpenOrders;

    -- 10.1 装载 SMI OpenOrders (兼容同OrderLine分批排产拆分, 修复 QS/qs 大小写与 2066 日期)
    ;WITH SMI_Parsed AS (
        SELECT
            LTRIM(RTRIM(OrderNoOO))                                AS OrderNo,
            COALESCE(TRY_CAST(OrderLineNoOO AS INT), 0)            AS OrderLineNo,
            TRY_CONVERT(DATE, OrderDateOO, 1)                      AS ParsedOrderDate,  -- MM/DD/YY
            TRY_CONVERT(DATE, RequestDateOO, 1)                    AS ParsedReqDate,
            TRY_CONVERT(DATE, SchedDateOO, 1)                      AS ParsedSchedDate,
            'SMI-' + LTRIM(RTRIM(CustomerCode))                    AS CustomerKey,
            'SMI-' + UPPER(LTRIM(RTRIM(StyleOO)))                  AS StyleKey,
            LTRIM(RTRIM(StyleOO))                                  AS Style,
            NULLIF(LTRIM(RTRIM(CoverTypeIdOO)), '')                AS CoverTypeId,
            NULLIF(LTRIM(RTRIM(CustPoOO)), '')                     AS CustomerPO,
            NULLIF(LTRIM(RTRIM(ShipCityOO)), '')                   AS ShipCity,
            NULLIF(LTRIM(RTRIM(ShipStateOO)), '')                  AS ShipState,
            NULLIF(LTRIM(RTRIM(OrderLineTag1OO)), '')              AS OrderLineTag1,
            NULLIF(LTRIM(RTRIM(OrderLineTag2OO)), '')              AS OrderLineTag2,
            NULLIF(LTRIM(RTRIM(ConfigListOO)), '')                 AS ConfigList,
            NULLIF(LTRIM(RTRIM(CoversOnlyOO)), '')                 AS Covers,
            UPPER(NULLIF(LTRIM(RTRIM(OrderCode)), ''))             AS OrderCode,        -- 统一 'QS'/'qs' -> 'QS'
            LOWER(COALESCE(NULLIF(LTRIM(RTRIM(SoldOrderOO)), ''), 'no')) AS SoldOrder,
            COALESCE(NULLIF(LTRIM(RTRIM(SchedStatusOO)), ''), 'Unscheduled') AS SchedStatus,
            LOWER(COALESCE(NULLIF(LTRIM(RTRIM(LateOO)), ''), 'no')) AS LateFlag,
            CASE WHEN UPPER(LTRIM(RTRIM(STKOO))) = 'STK' THEN 'Stk' ELSE 'Non-Stk' END AS StkFlag,
            LOWER(COALESCE(NULLIF(LTRIM(RTRIM(PowerOO)), ''), 'no')) AS PowerFlag,
            LOWER(COALESCE(NULLIF(LTRIM(RTRIM(PowerPlusOO)), ''), 'no')) AS PowerPlusFlag,
            LOWER(COALESCE(NULLIF(LTRIM(RTRIM(PowerMemoryOO)), ''), 'no')) AS PowerMemoryFlag,
            LOWER(COALESCE(NULLIF(LTRIM(RTRIM(Power220VOO)), ''), 'no')) AS Power220VFlag,
            LOWER(COALESCE(NULLIF(LTRIM(RTRIM(SwivelOO)), ''), 'no')) AS SwivelFlag,
            LOWER(COALESCE(NULLIF(LTRIM(RTRIM(DuckCommanderOO)), ''), 'no')) AS DuckCommanderFlag,
            LOWER(COALESCE(NULLIF(LTRIM(RTRIM(iReclinerOO)), ''), 'no')) AS iReclinerFlag,
            LOWER(COALESCE(NULLIF(LTRIM(RTRIM(SocoziOO)), ''), 'no')) AS SocoziFlag,
            LOWER(COALESCE(NULLIF(LTRIM(RTRIM(LumbarOO)), ''), 'no')) AS LumbarFlag,
            LOWER(COALESCE(NULLIF(LTRIM(RTRIM(WirelessPowerOO)), ''), 'no')) AS WirelessPowerFlag,
            LOWER(COALESCE(NULLIF(LTRIM(RTRIM(NextLevelOO)), ''), 'no')) AS NextLevelFlag,
            LOWER(COALESCE(NULLIF(LTRIM(RTRIM(WirelessChargeOO)), ''), 'no')) AS WirelessChargeFlag,
            COALESCE(TRY_CAST(OpenDollarsOO AS DECIMAL(18,2)), 0)  AS OpenDollars,
            COALESCE(TRY_CAST(QtyOpenOO AS DECIMAL(18,4)), 0)      AS QtyOpen,
            COALESCE(TRY_CAST(QtyCompleteOO AS DECIMAL(18,4)), 0)  AS QtyComplete,
            COALESCE(TRY_CAST(QtyScheduledOO AS DECIMAL(18,4)), 0) AS QtyScheduled
        FROM ods.SMI_OpenOrders
    )
    INSERT INTO dw.Fact_OpenOrders (
        CompanyCode, OrderNo, OrderLineNo, SchedSplitSeq, OrderDateKey, OrderDate, RequestDate, SchedDate,
        CustomerKey, StyleKey, Style, CoverTypeId, CustomerPO, ShipCity, ShipState,
        OrderLineTag1, OrderLineTag2, ConfigList, Covers, OrderCode, SoldOrder, SchedStatus, LateFlag, StkFlag,
        PowerFlag, PowerPlusFlag, PowerMemoryFlag, Power220VFlag, SwivelFlag, DuckCommanderFlag,
        iReclinerFlag, SocoziFlag, LumbarFlag, WirelessPowerFlag, NextLevelFlag, WirelessChargeFlag,
        OpenDollars, QtyOpen, QtyComplete, QtyScheduled, OrderItemVolume,
        IsNegativeScheduled, IsAbnormalOrderDate
    )
    SELECT
        'SMI', s.OrderNo, s.OrderLineNo,
        ROW_NUMBER() OVER (PARTITION BY s.OrderNo, s.OrderLineNo ORDER BY s.ParsedSchedDate, s.OpenDollars DESC),
        -- 日期边界熔断: 拒绝 > 2035-12-31 (如 2066-03-02) 破坏外键
        CASE WHEN s.ParsedOrderDate BETWEEN '2007-01-01' AND '2035-12-31'
             THEN CAST(CONVERT(CHAR(8), s.ParsedOrderDate, 112) AS INT) ELSE NULL END,
        s.ParsedOrderDate, s.ParsedReqDate, s.ParsedSchedDate,
        s.CustomerKey, s.StyleKey, s.Style, s.CoverTypeId, s.CustomerPO, s.ShipCity, s.ShipState,
        s.OrderLineTag1, s.OrderLineTag2, s.ConfigList, s.Covers, s.OrderCode, s.SoldOrder, s.SchedStatus, s.LateFlag, s.StkFlag,
        s.PowerFlag, s.PowerPlusFlag, s.PowerMemoryFlag, s.Power220VFlag, s.SwivelFlag, s.DuckCommanderFlag,
        s.iReclinerFlag, s.SocoziFlag, s.LumbarFlag, s.WirelessPowerFlag, s.NextLevelFlag, s.WirelessChargeFlag,
        s.OpenDollars, s.QtyOpen, s.QtyComplete, s.QtyScheduled,
        s.QtyOpen * COALESCE(p.ItemVolume, 0),
        CASE WHEN s.QtyScheduled < 0 THEN 1 ELSE 0 END,
        CASE WHEN s.ParsedOrderDate IS NULL OR s.ParsedOrderDate > DATEADD(YEAR, 2, GETDATE()) THEN 1 ELSE 0 END
    FROM SMI_Parsed s
    LEFT JOIN dw.Dim_Product p ON p.StyleKey = s.StyleKey;

    -- 10.2 装载 FFI OpenOrders
    INSERT INTO dw.Fact_OpenOrders (
        CompanyCode, OrderNo, OrderLineNo, SchedSplitSeq, OrderDateKey, OrderDate, RequestDate, SchedDate,
        CustomerKey, StyleKey, Style, StyleFusionFull, CoverTypeId, CustomerPO, ShipCity, ShipState,
        OrderLineTag1, OrderLineTag2, ConfigList, Covers, OrderCode, SoldOrder, SchedStatus, LateFlag, StkFlag,
        OpenDollars, QtyOpen, QtyComplete, QtyScheduled, OrderItemVolume,
        IsNegativeScheduled, IsAbnormalOrderDate
    )
    SELECT
        'FFI',
        LTRIM(RTRIM(f.OrderNo)),
        COALESCE(TRY_CAST(f.OrderLineNo AS INT), 0),
        ROW_NUMBER() OVER (PARTITION BY LTRIM(RTRIM(f.OrderNo)), COALESCE(TRY_CAST(f.OrderLineNo AS INT), 0) ORDER BY TRY_CONVERT(DATE, f.SchedDate, 101)),
        CASE WHEN TRY_CONVERT(DATE, f.OrderDate, 101) BETWEEN '2007-01-01' AND '2035-12-31'
             THEN CAST(CONVERT(CHAR(8), TRY_CONVERT(DATE, f.OrderDate, 101), 112) AS INT) ELSE NULL END,
        TRY_CONVERT(DATE, f.OrderDate, 101),
        TRY_CONVERT(DATE, f.RequestDate, 101),
        TRY_CONVERT(DATE, f.SchedDate, 101),
        'FFI-' + LTRIM(RTRIM(f.CustomerCode)),
        'FFI-' + UPPER(LTRIM(RTRIM(f.Style))),
        CASE WHEN CHARINDEX(' ', LTRIM(RTRIM(f.Style))) > 0
             THEN LEFT(LTRIM(RTRIM(f.Style)), CHARINDEX(' ', LTRIM(RTRIM(f.Style))) - 1)
             ELSE LTRIM(RTRIM(f.Style)) END,
        LTRIM(RTRIM(f.Style)),
        'CF-FAB',
        NULLIF(LTRIM(RTRIM(f.CustomerPO)), ''),
        NULLIF(LTRIM(RTRIM(f.ShipCity)), ''),
        NULLIF(LTRIM(RTRIM(f.ShipState)), ''),
        NULLIF(LTRIM(RTRIM(f.OrderLineTag1)), ''),
        NULLIF(LTRIM(RTRIM(f.OrderLineTag2)), ''),
        CASE WHEN CHARINDEX(' ', LTRIM(RTRIM(f.Style))) > 0
             THEN LTRIM(RTRIM(SUBSTRING(LTRIM(RTRIM(f.Style)), CHARINDEX(' ', LTRIM(RTRIM(f.Style))) + 1, 300))) ELSE '' END,
        CASE WHEN CHARINDEX(' ', LTRIM(RTRIM(f.Style))) > 0
             THEN LTRIM(RTRIM(SUBSTRING(LTRIM(RTRIM(f.Style)), CHARINDEX(' ', LTRIM(RTRIM(f.Style))) + 1, 300))) ELSE '' END,
        'STD', 'N/A',
        COALESCE(NULLIF(LTRIM(RTRIM(f.SchedStatus)), ''), 'Unscheduled'),
        CASE WHEN LOWER(LTRIM(RTRIM(f.Late))) IN ('yes','y','1') THEN 'yes' ELSE 'no' END,
        CASE WHEN UPPER(LTRIM(RTRIM(f.STK))) = 'STK' THEN 'Stk' ELSE 'Non-Stk' END,
        COALESCE(TRY_CAST(f.OpenDollars AS DECIMAL(18,2)), 0),
        COALESCE(TRY_CAST(f.QtyOpen AS DECIMAL(18,4)), 0),
        COALESCE(TRY_CAST(f.QtyComplete AS DECIMAL(18,4)), 0),
        COALESCE(TRY_CAST(f.QtyScheduled AS DECIMAL(18,4)), 0),
        COALESCE(TRY_CAST(f.QtyOpen AS DECIMAL(18,4)), 0) * COALESCE(p.ItemVolume, 0),
        CASE WHEN COALESCE(TRY_CAST(f.QtyScheduled AS DECIMAL(18,4)), 0) < 0 THEN 1 ELSE 0 END,
        CASE WHEN TRY_CONVERT(DATE, f.OrderDate, 101) IS NULL OR TRY_CONVERT(DATE, f.OrderDate, 101) > DATEADD(YEAR, 2, GETDATE()) THEN 1 ELSE 0 END
    FROM ods.FFI_OpenOrders f
    LEFT JOIN dw.Dim_Product p ON p.StyleKey = 'FFI-' + UPPER(LTRIM(RTRIM(f.Style)));
END
GO
```

---

## 第五部分：6 张帆软“傻瓜式投喂”宽表视图 SQL（`ads.vw_FR_*`）

> **致帆软开发工程师**：以下 6 张视图已将全部维度 `LEFT JOIN`、空值兜底、跨公司客户组、去重款式、成本毛利计算与安全过滤彻底封装完毕。**在帆软设计器中只需做单表 `SELECT ... FROM ads.vw_FR_xxx WHERE ...`，绝对禁止再自行跨表 Join！**

### 宽表 1：`ads.vw_FR_Sales_LineDetail`（常规销售明细宽表 — 供给 `M1: SALES` & `M5: Ad-Hoc`）

```sql
CREATE OR ALTER VIEW ads.vw_FR_Sales_LineDetail
AS
SELECT
    -- 1. 组织与公司维度
    d.CompanyCode,
    co.CompanyName,
    co.CompanyShortCN,
    -- 2. 日历与财年维度
    d.InvoiceDateKey,
    d.InvoiceDate,
    cal.CalendarYear,
    cal.QuarterLabel                                              AS CalendarQuarter,
    cal.YearQtr,
    cal.CalendarMonth,
    cal.MonthShortName,
    cal.YearMonth,
    cal.CalendarWeek,
    cal.FiscalYear,
    cal.FiscalQuarter,
    cal.FiscalPeriod,
    cal.FiscalYearPeriod,
    -- 3. 销售组织与客户维度
    d.CustomerKey,
    COALESCE(cu.CustomerCode, SUBSTRING(d.CustomerKey, 5, 50))    AS CustomerCode,
    COALESCE(cu.CustomerName, N'Unmapped Customer')               AS CustomerName,
    COALESCE(cu.CustomerNameNumber, d.CustomerKey)                AS CustomerNameNumber,
    COALESCE(cu.CustomerGroup, N'Unassigned')                     AS CustomerGroup,
    COALESCE(cu.CustomerGroupSFI, N'Unassigned')                  AS CustomerGroupSFI,
    COALESCE(cu.SalesRepKey, 'UNASSIGNED')                        AS SalesRepKey,
    COALESCE(sr.SalesRepCode, 'N/A')                              AS SalesRepCode,
    COALESCE(sr.SalesRep_Name, N'Unassigned Rep')                 AS SalesRep_Name,
    COALESCE(sr.SalesManager_ID, 'N/A')                           AS SalesManager_ID,
    COALESCE(sm.SalesManager_Name, N'Unassigned Manager')         AS SalesManager_Name,
    -- 4. 单据与物流维度 (仅取非金额属性, 绝不暴露抬头金额列!)
    d.InvoiceNo,
    d.InvoiceLineNo,
    d.OrderNo,
    d.OrderLineNo,
    h.OrderDate,
    h.RequestDate,
    h.CustomerPO,
    h.ShipName,
    h.ShipCity,
    h.ShipState,
    h.ShipZipcode,
    h.ShipCountry,
    COALESCE(h.ShipMethod, N'Unknown')                            AS ShipMethod,
    COALESCE(d.OrderCode, 'STD')                                  AS OrderCode,
    COALESCE(d.SoldOrder, 'N/A')                                  AS SoldOrder,
    -- 5. 产品与面料维度 (已对FFI_Style去重, 100%防翻倍)
    d.StyleKey,
    d.Style,
    d.StyleFusionFull,
    COALESCE(p.PrimaryStyleGroup, N'Unassigned')                  AS StyleGroup,
    COALESCE(p.ProductTypeId, 'N/A')                              AS ProductTypeId,
    COALESCE(pt.ProductTypeName, N'Unassigned Category')          AS ProductTypeName,
    COALESCE(pt.ProductTypeL1, pt.ProductTypeName, N'Unassigned') AS ProductTypeL1,
    COALESCE(pt.ProductTypeL2, N'N/A')                            AS ProductTypeL2,
    COALESCE(d.CoverTypeId, 'N/A')                                AS CoverTypeId,
    COALESCE(ct.CoverTypeName, d.CoverTypeId, N'Unknown')         AS CoverTypeName,
    d.ConfigList,
    d.Covers,
    COALESCE(p.PowerHeadrest, 'no')                               AS PowerHeadrest,
    -- 6. SMI 12项电动/功能特征
    d.PowerFlag, d.PowerPlusFlag, d.PowerMemoryFlag, d.Power220VFlag,
    d.SwivelFlag, d.DuckCommanderFlag, d.iReclinerFlag, d.SocoziFlag,
    d.LumbarFlag, d.WirelessPowerFlag, d.NextLevelFlag, d.WirelessChargeFlag,
    -- 7. 行级核心财务与业务度量 (均可直接安全 SUM)
    d.UnitPrice,
    d.QtyShipped,
    d.GrossSales,
    d.CustDiscountAmt,
    d.NetSales,
    d.OrderDiscountAmt,
    d.NetSaleAmt,                                                 -- ★ 行级最终净销售额 (产品分析权威口径)
    d.MaterialCost,
    d.LaborCost,
    d.OtherCost,
    d.SGACost,
    d.TotalCost,
    (d.NetSaleAmt - d.TotalCost)                                  AS GrossMarginAmt, -- ★ 毛利额 (汇总毛利率=SUM(GrossMarginAmt)/SUM(NetSaleAmt))
    d.CommissionAmt,
    d.ShippedItemVolume,
    -- 8. 业务分类标签 (用于筛选退货/零元单)
    d.IsCreditMemo,
    d.IsZeroDollarLine,
    CASE
        WHEN d.IsCreditMemo = 1     THEN N'Credit Memo(红字退货)'
        WHEN d.IsZeroDollarLine = 1 THEN N'Zero Dollar(零元单/补件)'
        ELSE N'Normal Sale(正常出货)'
    END                                                           AS LineBusinessType
FROM dw.Fact_InvoiceDetail d
INNER JOIN dw.Dim_Company co        ON co.CompanyCode = d.CompanyCode
INNER JOIN dw.Dim_Calendar cal      ON cal.DateKey    = d.InvoiceDateKey
LEFT  JOIN dw.Fact_InvoiceHeader h  ON h.CompanyCode  = d.CompanyCode AND h.InvoiceNo = d.InvoiceNo AND h.OrderNo = d.OrderNo
LEFT  JOIN dw.Dim_Customer cu       ON cu.CustomerKey = d.CustomerKey
LEFT  JOIN dw.Dim_SalesRep sr       ON sr.SalesRepKey = cu.SalesRepKey
LEFT  JOIN dw.Dim_SalesManager sm   ON sm.SalesManager_ID = sr.SalesManager_ID
LEFT  JOIN dw.Dim_Product p         ON p.StyleKey     = d.StyleKey
LEFT  JOIN dw.Dim_ProductType pt    ON pt.ProductTypeId = p.ProductTypeId
LEFT  JOIN dw.Dim_CoverType ct      ON ct.CoverTypeId = d.CoverTypeId;
GO
```

### 宽表 2：`ads.vw_FR_Sales_InvoiceHeader`（发票抬头汇总宽表 — 安全查附加费/税费/抬头总净额）

```sql
CREATE OR ALTER VIEW ads.vw_FR_Sales_InvoiceHeader
AS
SELECT
    h.CompanyCode,
    co.CompanyName,
    h.InvoiceNo,
    h.OrderNo,
    h.InvoiceDateKey,
    h.InvoiceDate,
    cal.CalendarYear,
    cal.QuarterLabel                                              AS CalendarQuarter,
    cal.YearMonth,
    cal.FiscalYear,
    cal.FiscalQuarter,
    cal.FiscalPeriod,
    h.OrderDate,
    h.RequestDate,
    DATEDIFF(DAY, h.OrderDate, h.InvoiceDate)                     AS OrderToInvoiceDays,
    h.CustomerKey,
    COALESCE(cu.CustomerCode, SUBSTRING(h.CustomerKey, 5, 50))    AS CustomerCode,
    COALESCE(cu.CustomerName, N'Unmapped Customer')               AS CustomerName,
    COALESCE(cu.CustomerGroupSFI, N'Unassigned')                  AS CustomerGroupSFI,
    COALESCE(sr.SalesRep_Name, N'Unassigned Rep')                 AS SalesRep_Name,
    COALESCE(sm.SalesManager_Name, N'Unassigned Manager')         AS SalesManager_Name,
    h.CustomerPO,
    h.ShipName,
    h.ShipCity,
    h.ShipState,
    h.ShipZipcode,
    h.ShipCountry,
    COALESCE(h.ShipMethod, N'Unknown')                            AS ShipMethod,
    -- 抬头专属财务指标 (1行=1张发票, 100%安全 SUM, 绝无扇出!)
    h.InvHdrProductSales,
    h.InvHdrGrossSales,
    h.InvHdrCustDiscountAmt,
    h.InvHdrNetSales,                                             -- ★ 发票抬头净销售额 (应收对账口径)
    h.InvHdrOrderDiscountAmt,
    h.MaterialSurCharge,
    h.FuelSurCharge,
    h.OtherCharges,
    h.TaxAmt,
    (h.InvHdrNetSales + h.MaterialSurCharge + h.FuelSurCharge + h.OtherCharges + h.TaxAmt) AS InvoiceTotalBilledAmt,
    h.HasDetailLines,
    h.IsCreditMemoHeader,
    1                                                             AS InvoiceCount
FROM dw.Fact_InvoiceHeader h
INNER JOIN dw.Dim_Company co        ON co.CompanyCode = h.CompanyCode
INNER JOIN dw.Dim_Calendar cal      ON cal.DateKey    = h.InvoiceDateKey
LEFT  JOIN dw.Dim_Customer cu       ON cu.CustomerKey = h.CustomerKey
LEFT  JOIN dw.Dim_SalesRep sr       ON sr.SalesRepKey = cu.SalesRepKey
LEFT  JOIN dw.Dim_SalesManager sm   ON sm.SalesManager_ID = sr.SalesManager_ID;
GO
```

### 宽表 3：`ads.vw_FR_FiscalSales_Summary`（财年销售分析预聚合宽表 — 供给 `M2: FISCALSALES`）

```sql
CREATE OR ALTER VIEW ads.vw_FR_FiscalSales_Summary
AS
SELECT
    v.CompanyCode,
    v.CompanyName,
    v.FiscalYear,
    v.FiscalQuarter,
    v.FiscalPeriod,
    v.FiscalYearPeriod,
    v.CalendarYear,
    v.YearMonth,
    v.SalesManager_ID,
    v.SalesManager_Name,
    v.SalesRepKey,
    v.SalesRep_Name,
    v.CustomerGroupSFI,
    v.CustomerKey,
    v.CustomerNameNumber,
    v.ProductTypeId,
    v.ProductTypeName,
    v.CoverTypeId,
    v.CoverTypeName,
    COUNT(DISTINCT v.InvoiceNo)                                   AS InvoiceCount,
    SUM(v.QtyShipped)                                             AS QtyShipped,
    SUM(v.GrossSales)                                             AS GrossSales,
    SUM(v.CustDiscountAmt)                                        AS CustDiscountAmt,
    SUM(v.OrderDiscountAmt)                                       AS OrderDiscountAmt,
    SUM(v.NetSaleAmt)                                             AS NetSaleAmt,
    SUM(v.MaterialCost)                                           AS MaterialCost,
    SUM(v.LaborCost)                                              AS LaborCost,
    SUM(v.OtherCost)                                              AS OtherCost,
    SUM(v.SGACost)                                                AS SGACost,
    SUM(v.TotalCost)                                              AS TotalCost,
    SUM(v.GrossMarginAmt)                                         AS GrossMarginAmt,
    SUM(v.CommissionAmt)                                          AS CommissionAmt,
    SUM(v.ShippedItemVolume)                                      AS ShippedItemVolume
FROM ads.vw_FR_Sales_LineDetail v
GROUP BY
    v.CompanyCode, v.CompanyName, v.FiscalYear, v.FiscalQuarter, v.FiscalPeriod, v.FiscalYearPeriod,
    v.CalendarYear, v.YearMonth, v.SalesManager_ID, v.SalesManager_Name, v.SalesRepKey, v.SalesRep_Name,
    v.CustomerGroupSFI, v.CustomerKey, v.CustomerNameNumber,
    v.ProductTypeId, v.ProductTypeName, v.CoverTypeId, v.CoverTypeName;
GO
```

### 宽表 4：`ads.vw_FR_OpenOrders_Detail`（在手未结订单宽表 — 供给 `M3: OPENORDERS`）

```sql
CREATE OR ALTER VIEW ads.vw_FR_OpenOrders_Detail
AS
SELECT
    o.OpenOrderRowId,
    o.SnapshotDate,
    o.CompanyCode,
    co.CompanyName,
    co.CompanyShortCN,
    o.OrderNo,
    o.OrderLineNo,
    o.SchedSplitSeq,
    o.OrderDate,
    cal.CalendarYear                                              AS OrderYear,
    cal.YearMonth                                                 AS OrderYearMonth,
    cal.FiscalYear                                                AS OrderFiscalYear,
    o.RequestDate,
    o.SchedDate,
    -- 客户与销售组织
    o.CustomerKey,
    COALESCE(cu.CustomerCode, SUBSTRING(o.CustomerKey, 5, 50))    AS CustomerCode,
    COALESCE(cu.CustomerName, N'Unmapped Customer')               AS CustomerName,
    COALESCE(cu.CustomerNameNumber, o.CustomerKey)                AS CustomerNameNumber,
    COALESCE(cu.CustomerGroupSFI, N'Unassigned')                  AS CustomerGroupSFI,
    COALESCE(sr.SalesRepKey, 'UNASSIGNED')                        AS SalesRepKey,
    COALESCE(sr.SalesRep_Name, N'Unassigned Rep')                 AS SalesRep_Name,
    COALESCE(sm.SalesManager_ID, 'N/A')                           AS SalesManager_ID,
    COALESCE(sm.SalesManager_Name, N'Unassigned Manager')         AS SalesManager_Name,
    -- 单据属性与状态
    o.CustomerPO,
    o.ShipCity,
    o.ShipState,
    o.OrderCode,                                                  -- 统一大写: '1' / 'QS' / 'STD'
    o.SoldOrder,
    o.SchedStatus,                                                -- P / A / F / Unscheduled
    CASE o.SchedStatus
        WHEN 'P' THEN N'P-已计划排产'
        WHEN 'A' THEN N'A-已分配在制'
        WHEN 'F' THEN N'F-锁定排产'
        ELSE N'未排产(Unscheduled)'
    END                                                           AS SchedStatusDesc,
    o.LateFlag,
    o.StkFlag,
    -- 动态账龄与逾期计算 (基于RequestDate vs SnapshotDate)
    CASE WHEN o.RequestDate IS NOT NULL AND o.RequestDate < o.SnapshotDate
         THEN DATEDIFF(DAY, o.RequestDate, o.SnapshotDate) ELSE 0 END AS DaysPastRequestDate,
    -- 产品与特性
    o.StyleKey,
    o.Style,
    o.StyleFusionFull,
    COALESCE(p.PrimaryStyleGroup, N'Unassigned')                  AS StyleGroup,
    COALESCE(pt.ProductTypeName, N'Unassigned Category')          AS ProductTypeName,
    COALESCE(ct.CoverTypeName, o.CoverTypeId, N'Unknown')         AS CoverTypeName,
    o.ConfigList,
    o.Covers,
    o.PowerFlag, o.PowerPlusFlag, o.SocoziFlag, o.NextLevelFlag, o.WirelessChargeFlag,
    -- 在手数量与金额度量
    o.OpenDollars,
    o.QtyOpen,
    o.QtyComplete,
    o.QtyScheduled,
    CASE WHEN o.QtyScheduled > 0 THEN o.QtyScheduled ELSE 0 END   AS QtyScheduledClean, -- 剔除FFI负值异常的安全排产量
    (o.QtyOpen - o.QtyComplete)                                   AS QtyRemainingToProduce,
    o.OrderItemVolume,
    -- 质量告警标签 (报表高亮用)
    o.IsNegativeScheduled,
    o.IsAbnormalOrderDate
FROM dw.Fact_OpenOrders o
INNER JOIN dw.Dim_Company co        ON co.CompanyCode = o.CompanyCode
LEFT  JOIN dw.Dim_Calendar cal      ON cal.DateKey    = o.OrderDateKey
LEFT  JOIN dw.Dim_Customer cu       ON cu.CustomerKey = o.CustomerKey
LEFT  JOIN dw.Dim_SalesRep sr       ON sr.SalesRepKey = cu.SalesRepKey
LEFT  JOIN dw.Dim_SalesManager sm   ON sm.SalesManager_ID = sr.SalesManager_ID
LEFT  JOIN dw.Dim_Product p         ON p.StyleKey     = o.StyleKey
LEFT  JOIN dw.Dim_ProductType pt    ON pt.ProductTypeId = p.ProductTypeId
LEFT  JOIN dw.Dim_CoverType ct      ON ct.CoverTypeId = o.CoverTypeId;
GO
```

### 宽表 5：`ads.vw_FR_InvoiceSearch`（发票极速检索宽表 — 抬头 + 预聚合明细 1:1 零扇出对账视图，供给 `M4: INVOICESEARCH`）

```sql
CREATE OR ALTER VIEW ads.vw_FR_InvoiceSearch
AS
WITH DetailAgg AS (
    SELECT
        CompanyCode,
        InvoiceNo,
        OrderNo,
        COUNT(*)                  AS DetailLineCount,
        SUM(QtyShipped)           AS TotalQtyShipped,
        SUM(GrossSales)           AS DetailGrossSales,
        SUM(OrderDiscountAmt)     AS DetailOrderDiscountAmt,
        SUM(NetSaleAmt)           AS DetailNetSaleAmt,
        SUM(TotalCost)            AS DetailTotalCost,
        SUM(ShippedItemVolume)    AS TotalShippedVolume
    FROM dw.Fact_InvoiceDetail
    GROUP BY CompanyCode, InvoiceNo, OrderNo
)
SELECT
    h.CompanyCode,
    co.CompanyName,
    h.InvoiceNo,
    h.OrderNo,
    h.InvoiceDate,
    cal.CalendarYear,
    cal.YearMonth,
    cal.FiscalYear,
    h.OrderDate,
    h.RequestDate,
    h.CustomerKey,
    COALESCE(cu.CustomerCode, SUBSTRING(h.CustomerKey, 5, 50))    AS CustomerCode,
    COALESCE(cu.CustomerName, N'Unmapped Customer')               AS CustomerName,
    COALESCE(cu.CustomerGroupSFI, N'Unassigned')                  AS CustomerGroupSFI,
    COALESCE(sr.SalesRep_Name, N'Unassigned Rep')                 AS SalesRep_Name,
    COALESCE(sm.SalesManager_Name, N'Unassigned Manager')         AS SalesManager_Name,
    h.CustomerPO,
    h.ShipName,
    h.ShipCity,
    h.ShipState,
    h.ShipZipcode,
    COALESCE(h.ShipMethod, N'Unknown')                            AS ShipMethod,
    -- 抬头金额口径
    h.InvHdrNetSales,
    h.FuelSurCharge,
    h.MaterialSurCharge,
    h.OtherCharges,
    h.TaxAmt,
    -- 明细聚合口径 (1:1 关联，绝对无扇出!)
    COALESCE(da.DetailLineCount, 0)                               AS DetailLineCount,
    COALESCE(da.TotalQtyShipped, 0)                               AS TotalQtyShipped,
    COALESCE(da.DetailGrossSales, 0)                              AS DetailGrossSales,
    COALESCE(da.DetailOrderDiscountAmt, 0)                        AS DetailOrderDiscountAmt,
    COALESCE(da.DetailNetSaleAmt, 0)                              AS DetailNetSaleAmt,
    COALESCE(da.DetailTotalCost, 0)                               AS DetailTotalCost,
    (COALESCE(da.DetailNetSaleAmt, 0) - COALESCE(da.DetailTotalCost, 0)) AS DetailGrossMarginAmt,
    COALESCE(da.TotalShippedVolume, 0)                            AS TotalShippedVolume,
    -- 自动计算抬头与明细差额 (方便财务一键排查杂费/折扣差异)
    (h.InvHdrNetSales - COALESCE(da.DetailNetSaleAmt, 0))         AS HdrVsDetailDiffAmt,
    h.HasDetailLines
FROM dw.Fact_InvoiceHeader h
INNER JOIN dw.Dim_Company co        ON co.CompanyCode = h.CompanyCode
INNER JOIN dw.Dim_Calendar cal      ON cal.DateKey    = h.InvoiceDateKey
LEFT  JOIN DetailAgg da             ON da.CompanyCode = h.CompanyCode AND da.InvoiceNo = h.InvoiceNo AND da.OrderNo = h.OrderNo
LEFT  JOIN dw.Dim_Customer cu       ON cu.CustomerKey = h.CustomerKey
LEFT  JOIN dw.Dim_SalesRep sr       ON sr.SalesRepKey = cu.SalesRepKey
LEFT  JOIN dw.Dim_SalesManager sm   ON sm.SalesManager_ID = sr.SalesManager_ID;
GO
```

### 宽表 6：`ads.vw_FR_Auth_UserScope`（帆软行级权限展开视图 — 替代 QlikView Section Access）

```sql
CREATE OR ALTER VIEW ads.vw_FR_Auth_UserScope
AS
-- 将 5 种授权粒度 (ALL/COMPANY/MANAGER/REP/CUSTOMER) 统一展开为 (FineUsername, CustomerKey)
SELECT DISTINCT a.FineUsername, c.CustomerKey
FROM sec.User_CustomerAuth a
INNER JOIN dw.Dim_Customer c ON a.AuthScopeType = 'ALL'
WHERE a.IsActive = 1
UNION
SELECT DISTINCT a.FineUsername, c.CustomerKey
FROM sec.User_CustomerAuth a
INNER JOIN dw.Dim_Customer c ON a.AuthScopeType = 'COMPANY' AND a.ScopeValue = c.CompanyCode
WHERE a.IsActive = 1
UNION
SELECT DISTINCT a.FineUsername, c.CustomerKey
FROM sec.User_CustomerAuth a
INNER JOIN dw.Dim_SalesRep sr ON a.AuthScopeType = 'MANAGER' AND a.ScopeValue = sr.SalesManager_ID
INNER JOIN dw.Dim_Customer c  ON c.SalesRepKey = sr.SalesRepKey
WHERE a.IsActive = 1
UNION
SELECT DISTINCT a.FineUsername, c.CustomerKey
FROM sec.User_CustomerAuth a
INNER JOIN dw.Dim_Customer c  ON a.AuthScopeType = 'REP' AND a.ScopeValue = c.SalesRepKey
WHERE a.IsActive = 1
UNION
SELECT DISTINCT a.FineUsername, c.CustomerKey
FROM sec.User_CustomerAuth a
INNER JOIN dw.Dim_Customer c  ON a.AuthScopeType = 'CUSTOMER' AND a.ScopeValue = c.CustomerKey
WHERE a.IsActive = 1;
GO
```
