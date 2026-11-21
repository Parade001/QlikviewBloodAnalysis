# 完整 ER 图与 QVW 血缘表关系图

> **角色视角**：DBA / 数据仓库架构师  
> **还原依据**：100% 依据 `SMI_Qlikview_Map/Full_map.png`（`Southern Motion v3.qvw` 物理模型截图）、其余 6 张单表 QVD 模型图、仓库 6 套 `LoadScript` 脚本及 16 份真实 CSV 结构逐字段精确还原。

---

## 一、As-Is 现网 QlikView 展示层完整 ER 图（`Southern Motion v3.qvw` 13 表模型）

原 QlikView 应用通过中央 **`LinkTable`** 将两张事实表（`Invoices`、`OpenOrders`）与 8 张维度表及权限安全表关联起来，同时存在 3 张独立孤岛表（`TABACCESS`、`MetricsOptions`、`AdhocDimensions`）用于前端控制与动态指标切换。

```mermaid
erDiagram
    LinkTable ||--o| Invoices : "InvoiceKey (1:1/1:N)"
    LinkTable ||--o| OpenOrders : "OrderKey (1:1/1:N)"
    Calendar ||--o{ LinkTable : "DateKey"
    Customers ||--o{ LinkTable : "CustomerKey"
    Products ||--o{ LinkTable : "StyleKey"
    ProductTypes ||--o{ LinkTable : "ProductTypeId"
    CoverTypes ||--o{ LinkTable : "CoverTypeId"
    Company ||--o{ Customers : "CompanyCode"
    SalesReps ||--o{ Customers : "SalesRepKey"
    SalesManagers ||--o{ SalesReps : "SalesManager_ID"
    Auth_UserMap ||--o{ Auth_Bridge : "%AuthID"
    Auth_Bridge ||--o{ Customers : "AuthID (Section Access)"

    LinkTable {
        string OrderKey PK "订单行关联键"
        string InvoiceKey FK "发票行关联键"
        string CustomerKey FK "CompanyCode-CustomerCode"
        string StyleKey FK "款式主键"
        string ProductTypeId FK "产品类型ID"
        int DateKey FK "Excel/Qlik日期序列号"
        string CoverTypeId FK "面料材质类型ID(FFI固定CF-FAB)"
        string GroupCollection "系列集合"
        date OrderDate "下单日期"
        date RequestDate "客户要求交期"
        string CustomerPO "客户采购单号"
        string ShipCity "收货城市"
        string ShipState "收货州/省"
        string OrderCode "订单类型(1/QS)"
        string SoldOrder "是否已售订单(yes/no)"
        string ConfigList "配置清单(FFI从Style截出)"
        string Covers "面料色号(FFI从Style截出)"
        string FeatureFlags_12cols "Power/PowerPlus/Socozi/NextLevel等12个SMI特征列"
        int OrderRecordCounter "记录计数器"
        string Source "来源标记(Invoices/OpenOrders)"
    }

    Invoices {
        string InvoiceKey PK "发票明细关联键"
        string InvoiceNo "发票号(FFI源名Document)"
        string InvoiceOrderNo "关联订单号"
        date InvoiceDate "开票日期"
        string ShipName "收货客户抬头"
        string ShipZipcode "收货邮编"
        string ShipCountry "收货国家"
        decimal InvHdrProductSales "抬头商品销售额(易扇出!)"
        decimal InvHdrGrossSales "抬头毛销售额(易扇出!)"
        decimal InvHdrNetSales "抬头净销售额(易扇出!)"
        decimal InvHdrCustDiscountAmt "抬头客户折扣(易扇出!)"
        decimal InvHdrOrderDiscountAmt "抬头订单折扣(易扇出!)"
        decimal MaterialSurCharge "材料附加费(抬头)"
        decimal FuelSurCharge "燃油附加费(抬头)"
        decimal Other "其他杂费(抬头)"
        decimal Tax "税费(抬头)"
        string ShipMethod "承运/发运方式"
        int InvoiceLineNo "发票行号"
        int InvoiceOrderLineNo "订单行号"
        string InvoiceOrderLineTag1 "订单行标签1"
        string InvoiceOrderLineTag2 "订单行标签2"
        decimal UnitPrice "单价"
        decimal QtyShipped "发货数量"
        decimal GrossSales "明细毛销售额"
        decimal CustDiscountAmt "明细客户折扣"
        decimal NetSales "明细扣客折后净额"
        decimal OrderDiscountAmt "明细订单折扣"
        decimal NetSaleAmt "明细最终净销售额"
        decimal MaterialCost "材料成本"
        decimal LaborCost "人工成本"
        decimal OtherCost "制造费用/其他成本"
        decimal SGACost "销管费用(SGA)"
        decimal TotalCost "总成本"
        decimal CommissionAmt "业务员佣金(源表拼写CommisionAmt)"
        decimal ShippedItemVolume "发货体积(Qty x ItemVolume)"
    }

    OpenOrders {
        string OrderKey PK "在手订单行关联键"
        string OrderNo "订单号"
        int OrderLineNo "订单行号"
        string OrderLineTag1 "行标签1"
        string OrderLineTag2 "行标签2"
        decimal OpenDollars "未结订单金额"
        decimal QtyOpen "未发货数量"
        decimal QtyComplete "已完工数量"
        decimal QtyScheduled "已排产数量(FFI存在负值异常)"
        date SchedDate "排产日期"
        string SchedStatus "排产状态(P/A/F/空)"
        string Late "是否逾期(yes/no)"
        string STK "是否库存单(Stk/空)"
        decimal OrderItemVolume "在手订单体积"
    }

    Calendar {
        int DateKey PK "Num(Floor(Date))"
        date Date "自然日期"
        int Day "日"
        string Month "月份简称"
        string MonthYear "月-年"
        string YearMonth "YYYY-MM"
        string Quarter "季度(Q1-Q4)"
        int MonthNum "月份数字(1-12)"
        int Year "自然年"
        int Week "自然周"
        string YearQtr "年-季"
        string FiscalQuarter "财季(来自FiscalCalendar.xls)"
        int FiscalYear "财年(来自FiscalCalendar.xls)"
        int FiscalPeriod "财月/会计期"
        string YYYYMMDD "8位日期字符串"
    }

    Customers {
        string CustomerKey PK "CompanyCode-CustomerCode"
        string AuthID FK "行级权限绑定键"
        string CompanyCode FK "SMI/FFI"
        string SalesRepKey FK "CompanyCode-SalesRepCode"
        string CustomerCode "ERP客户编号"
        int CustomerRecordCounter "客户计数(1)"
        string CustomerName "客户名称"
        string CustomerNameNumber "CustomerName (CustomerCode)"
        string SalesRepCode "业务员编号"
        string CustomerGroup "原客户分组"
        string CustomerGroupSFI "跨公司统一大客户组(SFI)"
    }

    Company {
        string CompanyCode PK "SMI / FFI"
        string Company "公司全称"
    }

    SalesReps {
        string SalesRepKey PK "CompanyCode-SalesRepCode"
        string SalesManager_ID FK "销售经理ID"
        string SalesRep_Name "业务员姓名"
    }

    SalesManagers {
        string SalesManager_ID PK "销售经理ID"
        string SalesManager_Name "销售经理姓名"
    }

    Products {
        string StyleKey PK "款式唯一键"
        string Style "款式短码(FFI截取空格前)"
        string StyleGroup "产品系列组(FFI源表1:13重复!)"
        decimal ItemVolume "单件标准体积"
        string PowerHeadrest "是否电动头枕(yes/no)"
        string StyleFusionFull "FFI原始完整SKU长串"
    }

    ProductTypes {
        string ProductTypeId PK "产品类别ID"
        string ProductTypeId_Parent "父级类别ID"
        string Product_Type "类别名称"
        string Product_Type1 "一级品类"
        string Product_Type2 "二级品类"
        string Product_Type3 "三级品类"
        string ProductTypePath "层级全路径"
    }

    CoverTypes {
        string CoverTypeId PK "面料类别ID(如CLTH-L/CF-FAB)"
        string CoverTypeId_Parent "父级面料ID"
        string Cover_Type "面料名称"
        string Cover_Type1 "一级面料大类"
        string Cover_Type2 "二级面料小类"
        string CoverTypePath "面料层级路径"
    }

    Auth_UserMap {
        string Pct_AuthID PK "%AuthID"
        string USER "登录用户名"
    }

    Auth_Bridge {
        string Pct_AuthID FK "%AuthID"
        string AuthID FK "Customers.AuthID"
    }
```

> **孤岛控制表（不与主模型相连，驱动前端 UI 行为）**：
> - **`TABACCESS`**：`NTNAME`、`TABACCESS.SALES`、`TABACCESS.FISCALSALES`、`TABACCESS.OPENORDERS`、`TABACCESS.INVOICESEARCH`
> - **`MetricsOptions`**：`_metricsNo`、`_metrics`（自助分析动态指标复选）
> - **`AdhocDimensions`**：`_dimension`（自助分析动态维度复选）

---

## 二、QVW 端到端数据血缘图（CSV/XLS -> QVD 脚本 -> 展示层 -> 目标 SQL Server 宽表）

```mermaid
flowchart LR
    subgraph L1["1. 原始文件源 (ERP CSV & Excel)"]
        F_SMI_INV["SMI InvoiceHeader2018-2025.csv<br/>SMI InvoiceDetail2018-2025.csv<br/>(+2008-2017历史QVD)"]
        F_FFI_INV["FFI_InvoiceHeader2019-2026.csv<br/>FFI_InvoiceDetail2019-2026.csv<br/>(+2014-2018历史QVD)<br/>[注:仓库缺Detail2023]"]
        F_OO_SMI["OpenOrders.csv (SMI)<br/>38列, 含*OO后缀, 13,325行"]
        F_OO_FFI["FFI_OpenOrders.csv (FFI)<br/>32列, 9,066行"]
        F_CUST["Customers.csv (SMI 缺失待补)<br/>FFI_Customer.csv (3,901行)"]
        F_REP["SalesReps.csv (SMI 缺失待补)<br/>FFI_SalesRep.csv (68行)<br/>SalesManagers.xls (缺失待补)<br/>SalesManagers_SalesReps.xls (缺失待补)"]
        F_PROD["FFI_Style.csv (29,661行/689重复)<br/>FFI_Category.csv (105行)<br/>SMI Style/CoverType 维表(缺失待补)"]
        F_CAL["FiscalCalendar.xls (缺失待补)"]
    end

    subgraph L2["2. 原 QlikView ETL 脚本 (已审计)"]
        Q_INV_S["/factsInvoices (1570行)<br/>按年Header Outer Join Detail<br/>合并 -> factsInvoices.qvd"]
        Q_INV_F["/factsInvoices_FFI (1018行)<br/>Header Outer Join Detail<br/>切割Style -> factsInvoices_FFI.qvd"]
        Q_OO["/factOpenOrders/LoadScript.txt<br/>OpenOrders + FFI_OpenOrders<br/>Concatenate -> OpenOrders_ALL"]
        Q_CUST["/dimCustomer/LoadScript.txt<br/>2次Mapping LOAD实现<br/>SACustomerCode->CustomerGroupSFI"]
        Q_REP["/dimSalesReps/LoadScript.txt<br/>Outer Join 经理关系表<br/>-> dimSalesReps/Managers.qvd"]
        Q_CAL["/dimCalendar/LoadScript.txt<br/>扫描Facts Min/Max DateKey<br/>Outer Join FiscalCalendar.xls"]
    end

    subgraph L3["3. 目标 SQL Server 数仓核心表 (DW)"]
        DW_HDR["dw.Fact_InvoiceHeader<br/>(粒度: 公司+发票号+订单号)"]
        DW_DTL["dw.Fact_InvoiceDetail<br/>(粒度: 公司+发票号+订单号+行号)"]
        DW_OO["dw.Fact_OpenOrders<br/>(粒度: 公司+订单号+行号+排产序号)"]
        DW_CUST["dw.Dim_Customer<br/>(含统一 CustomerGroupSFI)"]
        DW_REP["dw.Dim_SalesRep<br/>dw.Dim_SalesManager"]
        DW_PROD["dw.Dim_Product (已去重)<br/>dw.Bridge_Product_StyleGroup<br/>dw.Dim_ProductType / Dim_CoverType"]
        DW_CAL["dw.Dim_Calendar<br/>(拦截2066异常日期)"]
    end

    subgraph L4["4. 帆软傻瓜式宽表视图 (ADS)"]
        VW1["ads.vw_FR_Sales_LineDetail"]
        VW2["ads.vw_FR_Sales_InvoiceHeader"]
        VW3["ads.vw_FR_FiscalSales_Summary"]
        VW4["ads.vw_FR_OpenOrders_Detail"]
        VW5["ads.vw_FR_InvoiceSearch"]
    end

    F_SMI_INV --> Q_INV_S
    F_FFI_INV --> Q_INV_F
    F_OO_SMI & F_OO_FFI --> Q_OO
    F_CUST --> Q_CUST
    F_REP --> Q_REP
    F_CAL --> Q_CAL

    Q_INV_S & Q_INV_F -.重构拆分.-> DW_HDR & DW_DTL
    Q_OO -.重构清洗.-> DW_OO
    Q_CUST -.重构SQL化.-> DW_CUST
    Q_REP -.重构SQL化.-> DW_REP
    F_PROD -.去重建模.-> DW_PROD
    Q_CAL -.重构SQL化.-> DW_CAL

    DW_DTL & DW_HDR & DW_CUST & DW_REP & DW_PROD & DW_CAL --> VW1
    DW_HDR & DW_CUST & DW_REP & DW_CAL --> VW2
    DW_DTL & DW_CUST & DW_REP & DW_PROD & DW_CAL --> VW3
    DW_OO & DW_CUST & DW_REP & DW_PROD & DW_CAL --> VW4
    DW_HDR & DW_DTL & DW_CUST & DW_REP & DW_CAL --> VW5
```

---

## 三、To-Be 目标 SQL Server 物理数仓 ER 图（彻底消除扇出与多对多陷阱）

```mermaid
erDiagram
    Dim_Company ||--o{ Dim_Customer : "CompanyCode"
    Dim_Company ||--o{ Dim_SalesRep : "CompanyCode"
    Dim_SalesManager ||--o{ Dim_SalesRep : "SalesManager_ID"
    Dim_SalesRep ||--o{ Dim_Customer : "SalesRepKey"
    Dim_Calendar ||--o{ Fact_InvoiceHeader : "InvoiceDateKey"
    Dim_Calendar ||--o{ Fact_InvoiceDetail : "InvoiceDateKey"
    Dim_Calendar ||--o{ Fact_OpenOrders : "OrderDateKey"
    Dim_Customer ||--o{ Fact_InvoiceHeader : "CustomerKey"
    Dim_Customer ||--o{ Fact_InvoiceDetail : "CustomerKey"
    Dim_Customer ||--o{ Fact_OpenOrders : "CustomerKey"
    Fact_InvoiceHeader ||--o{ Fact_InvoiceDetail : "(CompanyCode, InvoiceNo, OrderNo)"
    Dim_Product ||--o{ Fact_InvoiceDetail : "StyleKey"
    Dim_Product ||--o{ Fact_OpenOrders : "StyleKey"
    Dim_Product ||--o{ Bridge_Product_StyleGroup : "StyleKey (1:N)"
    Dim_ProductType ||--o{ Dim_Product : "ProductTypeId"
    Dim_CoverType ||--o{ Fact_InvoiceDetail : "CoverTypeId"
    Dim_CoverType ||--o{ Fact_OpenOrders : "CoverTypeId"
    User_CustomerAuth }o--|| Dim_Customer : "AuthID / CustomerKey"

    Dim_Company {
        varchar CompanyCode PK "SMI / FFI"
        nvarchar CompanyName "Southern Motion / Fusion Furniture"
    }

    Dim_Calendar {
        int DateKey PK "YYYYMMDD (整数主键,兼存QlikDateSerial)"
        int QlikDateSerial UK "原QlikView Floor序列号"
        date FullDate UK
        int CalendarYear
        tinyint CalendarQuarter
        tinyint CalendarMonth
        nvarchar MonthName
        char YearMonth "YYYY-MM"
        int CalendarWeek
        int FiscalYear
        varchar FiscalQuarter
        int FiscalPeriod
        date PriorYearSameDate "同比基准日"
    }

    Dim_SalesManager {
        varchar SalesManager_ID PK
        nvarchar SalesManager_Name
    }

    Dim_SalesRep {
        varchar SalesRepKey PK "CompanyCode-SalesRepCode"
        varchar CompanyCode FK
        varchar SalesRepCode
        nvarchar SalesRep_Name
        varchar SalesManager_ID FK
    }

    Dim_Customer {
        varchar CustomerKey PK "CompanyCode-CustomerCode"
        varchar CompanyCode FK
        varchar CustomerCode
        nvarchar CustomerName
        nvarchar CustomerNameNumber
        varchar SalesRepKey FK
        nvarchar CustomerGroup
        varchar SOMOCustomerCode "仅FFI:指向SMI客户号"
        nvarchar CustomerGroupSFI "跨公司统一大客户组"
        varchar AuthID "行级权限键"
    }

    Dim_ProductType {
        varchar ProductTypeId PK
        varchar ProductTypeId_Parent
        nvarchar ProductTypeName
        nvarchar ProductTypeL1
        nvarchar ProductTypeL2
        nvarchar ProductTypeL3
        decimal DefaultWeight
        decimal ShipperRate
        decimal CheckerRate
    }

    Dim_CoverType {
        varchar CoverTypeId PK
        varchar CoverTypeId_Parent
        nvarchar CoverTypeName
        nvarchar CoverTypeL1
        nvarchar CoverTypeL2
    }

    Dim_Product {
        varchar StyleKey PK "CompanyCode-RawStyleUpper"
        varchar CompanyCode
        nvarchar Style "短型号(FFI空格前)"
        nvarchar StyleFusionFull "FFI完整原始串"
        nvarchar PrimaryStyleGroup "去重后的活跃主系列(优先非XXX)"
        int StyleGroupCount "归属系列总数"
        decimal ItemVolume
        varchar ProductTypeId FK
        varchar PowerHeadrest
    }

    Bridge_Product_StyleGroup {
        varchar StyleKey PK,FK
        nvarchar StyleGroup PK
        bit IsDiscontinued "是否XXX停产系列"
    }

    Fact_InvoiceHeader {
        varchar CompanyCode PK
        varchar InvoiceNo PK
        varchar OrderNo PK
        int InvoiceDateKey FK
        date InvoiceDate
        date OrderDate
        date RequestDate
        varchar CustomerKey FK
        nvarchar CustomerPO
        nvarchar ShipName
        nvarchar ShipCity
        nvarchar ShipState
        varchar ShipZipcode
        varchar ShipCountry
        nvarchar ShipMethod
        decimal InvHdrProductSales
        decimal InvHdrGrossSales
        decimal InvHdrCustDiscountAmt
        decimal InvHdrNetSales
        decimal InvHdrOrderDiscountAmt
        decimal MaterialSurCharge
        decimal FuelSurCharge
        decimal OtherCharges
        decimal TaxAmt
        bit HasDetailLines "是否有明细行(区分孤儿抬头单)"
    }

    Fact_InvoiceDetail {
        varchar CompanyCode PK,FK
        varchar InvoiceNo PK,FK
        varchar OrderNo PK,FK
        int InvoiceLineNo PK
        int InvoiceDateKey FK
        varchar CustomerKey FK
        varchar StyleKey FK
        varchar CoverTypeId FK
        int OrderLineNo
        nvarchar OrderLineTag1
        nvarchar OrderLineTag2
        nvarchar ConfigList
        nvarchar Covers
        varchar OrderCode "统一大写: 1 / QS"
        varchar SoldOrder
        varchar Power_Features_12cols "12个SMI电动功能标识"
        decimal UnitPrice
        decimal QtyShipped
        decimal GrossSales
        decimal CustDiscountAmt
        decimal NetSales
        decimal OrderDiscountAmt
        decimal NetSaleAmt
        decimal MaterialCost
        decimal LaborCost
        decimal OtherCost
        decimal SGACost
        decimal TotalCost
        decimal CommissionAmt
        decimal ShippedItemVolume
        bit IsCreditMemo "退货红字标记(Qty<0或Amt<0)"
        bit IsZeroDollarLine "零元单标记(NetSaleAmt=0)"
    }

    Fact_OpenOrders {
        bigint OpenOrderRowId PK "代理自增主键(防同OrderLine多排产行冲突)"
        varchar CompanyCode
        varchar OrderNo
        int OrderLineNo
        int SchedSplitSeq "同订单行排产拆分序号(1,2...)"
        int OrderDateKey FK
        date OrderDate
        date RequestDate
        date SchedDate
        varchar CustomerKey FK
        varchar StyleKey FK
        varchar CoverTypeId FK
        nvarchar CustomerPO
        nvarchar ShipCity
        nvarchar ShipState
        varchar OrderCode "统一大写: 1 / QS"
        varchar SoldOrder
        varchar SchedStatus "P/A/F/空"
        varchar LateFlag "yes/no"
        varchar StkFlag "Stk/空"
        decimal OpenDollars
        decimal QtyOpen
        decimal QtyComplete
        decimal QtyScheduled
        decimal OrderItemVolume
        bit IsNegativeScheduled "FFI负排产异常标记"
        bit IsAbnormalDate "异常日期告警(如2066年)"
    }

    User_CustomerAuth {
        varchar FineUsername PK
        varchar AuthScopeType PK "ALL / COMPANY / SALESMANAGER / SALESREP / CUSTOMER"
        varchar ScopeValue PK
    }
```

---

## 四、维度表与事实表粒度矩阵（Grain Matrix — 杜绝 Join 翻倍核心参考）

| 表名 | 类型 | 物理粒度（1 行代表什么） | 主键（PK） | 允许直接 `SUM()` 的度量 | 绝对禁止行为 |
| :--- | :---: | :--- | :--- | :--- | :--- |
| `dw.Fact_InvoiceHeader` | 事实 | **一张发票抬头**（1 张发票 + 1 张订单） | `(CompanyCode, InvoiceNo, OrderNo)` | `InvHdrProductSales`, `InvHdrGrossSales`, `InvHdrNetSales`, `MaterialSurCharge`, `FuelSurCharge`, `OtherCharges`, `TaxAmt` | 禁止与 `Fact_InvoiceDetail` 直接 1:N 连接后再对抬头列求 `SUM`！ |
| `dw.Fact_InvoiceDetail` | 事实 | **一张发票的一个商品明细行** | `(CompanyCode, InvoiceNo, OrderNo, InvoiceLineNo)` | `QtyShipped`, `GrossSales`, `CustDiscountAmt`, `NetSales`, `OrderDiscountAmt`, `NetSaleAmt`, `MaterialCost`, `LaborCost`, `OtherCost`, `SGACost`, `TotalCost`, `CommissionAmt`, `ShippedItemVolume` | 禁止对 `UnitPrice` 或行级 `GrossMarginPct` 直接求和或求简单平均！ |
| `dw.Fact_OpenOrders` | 事实 | **当前在手未结订单的一条排产拆分行**（注：SMI 实测有 16 组 `(OrderNo, OrderLineNo)` 因分批排产拆分出 2 行，且第 2 行 `OpenDollars=0`） | `OpenOrderRowId`（自然业务键 `CompanyCode+OrderNo+OrderLineNo+SchedSplitSeq`） | `OpenDollars`, `QtyOpen`, `QtyComplete`, `QtyScheduled`, `OrderItemVolume` | 统计订单数须用 `COUNT(DISTINCT OrderNo)`，不可用 `COUNT(*)`；需留意 `IsNegativeScheduled = 1` 的 FFI 负排产行！ |
| `dw.Dim_Product` | 维度 | **一家公司的一个唯一原始款式串**（已对 `FFI_Style.csv` 689 组重复主键去重） | `StyleKey` | 无（仅属性维度） | 若需按 `StyleGroup` 查全归属关系，仅在专题分析查 `Bridge_Product_StyleGroup`，**严禁**在常规销售宽表中直接 Join 桥接表！ |
| `dw.Dim_Customer` | 维度 | **一家公司的一个 ERP 客户** | `CustomerKey` | `CustomerRecordCounter (=1)` | FFI 与 SMI 客户编号可能碰号（均为纯数字），**绝对禁止**单用 `CustomerCode` 关联，必须用 `CustomerKey`！ |
| `dw.Dim_SalesRep` | 维度 | **一家公司的一个业务员** | `SalesRepKey` | 无 | 同上，必须用 `SalesRepKey = CompanyCode + '-' + SalesRepCode` 关联！ |
| `dw.Dim_Calendar` | 维度 | **一个自然日** | `DateKey (YYYYMMDD)` | 无 | `Dim_Calendar` 必须独立按合理年份区间（如 `2007-01-01` 至 `2035-12-31`）预先生成，**绝不可**沿用原 QlikView 扫描事实表 `Max(Date)` 的写法（会被 `2066-03-02` 异常单撑爆）！ |
