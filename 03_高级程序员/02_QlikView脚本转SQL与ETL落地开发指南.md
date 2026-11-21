# QlikView 脚本转 SAP HANA SQLScript 对照表与 ETL 落地开发指南

> **角色视角**：高级程序员（ETL / SAP HANA Data Engineering）  
> **文档范围**：
> 1. 逐条对照本仓库 6 份 QlikView LoadScript -> **SAP HANA SQLScript** / 帆软的精准语法转译；
> 2. 提供 **Java 后端 `MANWAHCRM` 14 表同步完成后的推荐编排方式**（直调 `CALL DW.SP_RUN_DAILY_ETL(NULL)`）；
> 3. 保留基于 SAP 官方 **`hdbcli`** 的 **Python 补录脚本（`etl_backfill_hana.py`）**，用于手工 Excel 或历史归档 CSV 的应急补数；
> 4. 提供在 `10.1.1.56` 执行的 **历史 QVD（2008–2018）一次性导出脚本**。

---

## 一、本仓库 QlikView 核心语法 -> SAP HANA SQLScript 精准对照表

| 序号 | 原脚本出处 | QlikView 原语法 / 逻辑 | **SAP HANA SQLScript / 帆软等价实现** | HANA 专属避坑说明 |
| :---: | :--- | :--- | :--- | :--- |
| **1** | `factsInvoices`<br>`factsInvoices_FFI` | `Outer Join (factsInvoices)` 合并 Header & Detail | 物理拆分为两张 RANGE 分区列存表：`DW.FACT_INVOICE_HEADER` 与 `DW.FACT_INVOICE_DETAIL` | 彻底消灭 5.87x–9.78x 扇出；历史分区设 `PAGE LOADABLE` 省内存 |
| **2** | `dimCustomer` | `Mapping LOAD` + 双层 `ApplyMap` | 双层 `LEFT OUTER JOIN` + `COALESCE(S.CUSTOMER_GROUP, F.CUSTOMER_GROUP, F.CUSTOMER_NAME, 'Unassigned')` | HANA `NULLIF(TRIM(col), '')` 与 `COALESCE` 完美复刻兜底链 |
| **3** | `factsInvoices_FFI`<br>`factOpenOrders` | `SubField(Style, ' ', 1) as Style` | `CASE WHEN LOCATE(TRIM(STYLE), ' ') > 0 THEN SUBSTR(TRIM(STYLE), 1, LOCATE(TRIM(STYLE), ' ') - 1) ELSE TRIM(STYLE) END` | **注意参数顺序**：HANA `LOCATE(haystack, needle)` 与 SQL Server `CHARINDEX(needle, haystack)` 相反！ |
| **4** | `factsInvoices_FFI` | `Capitalize(Trim(Mid(Style, index(Style, ' '))))` | `TRIM(SUBSTR(TRIM(STYLE), LOCATE(TRIM(STYLE), ' ') + 1))`（或 HANA 原生 `INITCAP(...)` 直接实现首字母大写！） | **HANA 优势**：HANA 自带 `INITCAP()` 函数，一步平替 QlikView `Capitalize()`！ |
| **5** | `dimCalendar` | `Num(Floor(Date)) as DateKey` | 主键 `TO_INT(TO_VARCHAR(d, 'YYYYMMDD'))`；保留 `DAYS_BETWEEN(TO_DATE('1899-12-30','YYYY-MM-DD'), d)` 作为 `QLIK_DATE_SERIAL` | `DAYS_BETWEEN(d1, d2)` 为 HANA 原生日期差函数 |
| **6** | `dimCalendar` | `Autogenerate` 扫描事实表最大最小日期 | **HANA 原生一行生成**：`FROM SERIES_GENERATE_DATE('INTERVAL 1 DAY', '2007-01-01', '2036-01-01')` | 无需递归 CTE，彻底免疫 `OpenOrders.csv` 的 `2066-03-02` 异常单！ |
| **7** | `dimCustomer` | `codepage is 1252, no quotes` | Python `csv.reader(..., quoting=csv.QUOTE_NONE)` + `encoding='cp1252'` 读取后经 `hdbcli` 参数化写入 | 防止 `72" SOFA` 或客户名孤立双引号吞行 |
| **8** | `dimSalesReps` | `CompanyCode & '-' & text(SalesRepCode)` | `COMPANY_CODE \|\| '-' \|\| TRIM(SALES_REP_CODE)` | **HANA 禁区**：严禁用 `+` 拼字符串，必须用 `\|\|`！保留前导零 `'001'` |
| **9** | 日期/数值容错 | QlikView `Date#(...)` 失败返回 `NULL` | 封装 `DW.FN_SAFE_DATE_MDY` / `DW.FN_SAFE_DECIMAL`（使用 **`LIKE_REGEXPR`** 预检格式） | **HANA 致命坑**：直接调 `TO_DATE` 遇非法字符串会抛错回滚整批任务！ |
| **10** | 宽表 Join 优化 | QlikView 内存关联 | 视图中显式声明 **`LEFT OUTER MANY TO ONE JOIN`** | 向 HANA 优化器声明维表主键唯一，触发激进 Join Pruning 提速 2–5x |
| **11** | 分页截断 | 仅看前 2000 笔发票 | `ORDER BY INVOICE_DATE DESC LIMIT 2000` | HANA 使用 `LIMIT`，不使用 `TOP` |
| **12** | Set Analysis | `Sum({<FiscalYear={$(vMaxFY)}>} NetSaleAmt)` | `SUM(CASE WHEN FISCAL_YEAR = ${p_FiscalYear} THEN NET_SALE_AMT ELSE 0 END)` | 帆软无需复杂前端公式，直接读取 `CY_*` / `PY_*` |

---

## 二、SMI 与 FFI 发票历史年份 Schema 演进映射表（2008–2026）

| 演进年份 | 公司 | 新增 / 变更字段 | SAP HANA 清洗规则 |
| :---: | :---: | :--- | :--- |
| **2008–2015** | SMI | 基础发票字段；无 `Socozi`/`WirelessPower`/`NextLevel`/`WirelessCharge`/`OrderCode`/`SoldOrder`/`SGACost` | 缺失功能特征列统一置 `'N/A'`，`SGA_COST` 置 `0`；导入 `2008 <= INVOICE_YEAR < 2019` 的 `PAGE LOADABLE` 历史分区 |
| **2016** | SMI | 新增 `Socozi` | 映射至 `SOCOZI_FLAG` |
| **2018** | SMI | 新增 `WirelessPower`、`OrderCode`、`SGACost` | `ORDER_CODE` 统一 `UPPER(TRIM(...))` |
| **2019** | SMI | 新增 `NextLevel` | 映射至 `NEXT_LEVEL_FLAG` |
| **2020–2026** | SMI | 新增 `SoldOrder`、`WirelessCharge` | 映射至 `SOLD_ORDER`、`WIRELESS_CHARGE_FLAG` |
| **2014–2026** | FFI | 明细表固定 33 列，含拼写 `COnfigList`/`CustDiscAmt`/`CommisionAmt`；抬头表 `Document` | Python 大小写不敏感列映射至标准 `ODS.FFI_INVOICE_DETAIL`；`COVER_TYPE_ID` 固定补 `'CF-FAB'` |

---

## 三、主推调度方式（Java 写入 `MANWAHCRM` 后触发 `DW.SP_RUN_DAILY_ETL`）与可选补录脚本

### 3.1 生产主推：Java 后端同步完 14 张 `MANWAHCRM` 表后一步触发数仓刷新

由于 Java 后端已在 SAP HANA `MANWAHCRM` Schema 下建好全部 14 张贴源表（`BOLCODES`、`CUSTOMERS`、`SALESREPS`、`STYLES`、`INVOICEHEADER`、`INVOICEDETAIL`、`OPENORDERS` 及 7 张 `FFI_*` 表），**每日定时作业无需再用 Python 二次搬运 CSV**！只需在 Java 同步作业结束后的回调中，通过 HANA JDBC 执行以下 1 行存储过程调用即可完成全量维度与事实刷新：

```java
// Java Spring Boot / JDBC 定时作业结尾触发 SAP HANA 库内清洗编排
try (CallableStatement cs = hanaConn.prepareCall("{CALL DW.SP_RUN_DAILY_ETL(?)}")) {
    // 传入当年年份（如 2026）做增量重刷，传入 null 则全量重刷
    cs.setInt(1, LocalDate.now().getYear());
    cs.execute();
}
```

> **零拷贝适配保障**：数仓 `ODS.V_SRC_*` 视图直连 `MANWAHCRM.*` 14 张物理表；如 Java 后端任一字段名采用下划线或驼峰差异，仅需微调对应 `ODS.V_SRC_*` 视图投影列名，`DW` 存储过程与 6 套 `.cpt` 报表零改动。

### 3.2 可选应急/历史补录脚本：Python + SAP 官方 `hdbcli`（`etl_backfill_hana.py`）

> **适用场景**：仅用于一次性回灌历史 CSV 归档或人工补录 Excel 配置（日常生产走 3.1 Java 链路）。  
> **运行依赖**：`pip install hdbcli`；HANA 连接参数全部从环境变量读取，严禁硬编码凭据。

```python
"""
etl_backfill_hana.py — 可选应急补录工具：将历史 CSV 写入 MANWAHCRM 贴源表后触发 DW.SP_RUN_DAILY_ETL
依赖: pip install hdbcli
环境变量:
  HANA_HOST, HANA_PORT (如 30015 / 30041 / 443), HANA_USER, HANA_PASSWORD, HANA_ENCRYPT (true/false)
  ERP_EXPORT_DIR (CSV 所在目录)
"""
import csv
import glob
import logging
import os
import re
import sys
from hdbcli import dbapi

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

DATA_DIR = os.environ.get("ERP_EXPORT_DIR", r"\\10.20.1.51\ERP_Exports")

# (HANA 目标表, 文件匹配模式, [(CSV原列名, HANA目标列名), ...], 是否禁用引号, 是否按年分片)
LOAD_JOBS = [
    ("ODS.FFI_CUSTOMER", "FFI_Customer.csv", [
        ("CustomerCode", "CUSTOMER_CODE"), ("CustomerName", "CUSTOMER_NAME"),
        ("SalesRepCode", "SALES_REP_CODE"), ("CustomerGroup", "CUSTOMER_GROUP"),
        ("SACustomerCode", "SA_CUSTOMER_CODE"),
    ], True, False),
    ("ODS.FFI_SALES_REP", "FFI_SalesRep.csv", [
        ("SalesRepCode", "SALES_REP_CODE"), ("SalesRepName", "SALES_REP_NAME"),
    ], False, False),
    ("ODS.FFI_STYLE", "FFI_Style.csv", [
        ("Style", "STYLE"), ("StyleGroup", "STYLE_GROUP"), ("ItemVolume", "ITEM_VOLUME"),
        ("ProductTypeID", "PRODUCT_TYPE_ID"), ("PowerHeadrest", "POWER_HEADREST"),
    ], False, False),
    ("ODS.FFI_CATEGORY", "FFI_Category.csv", [
        ("ID", "ID"), ("Name", "NAME"), ("Description", "DESCRIPTION"),
        ("Weight", "WEIGHT"), ("ShipperRate", "SHIPPER_RATE"), ("CheckerRate", "CHECKER_RATE"),
    ], False, False),
    ("ODS.SMI_OPEN_ORDERS", "OpenOrders.csv", [
        ("SalesRepCode", "SALES_REP_CODE"), ("CustomerCode", "CUSTOMER_CODE"),
        ("CustomerNameOO", "CUSTOMER_NAME_OO"), ("ShipCityOO", "SHIP_CITY_OO"),
        ("ShipStateOO", "SHIP_STATE_OO"), ("RequestDateOO", "REQUEST_DATE_OO"),
        ("OrderDateOO", "ORDER_DATE_OO"), ("OrderNoOO", "ORDER_NO_OO"),
        ("OrderLineNoOO", "ORDER_LINE_NO_OO"), ("CustPoOO", "CUST_PO_OO"),
        ("OrderLineTag1OO", "ORDER_LINE_TAG1_OO"), ("OrderLineTag2OO", "ORDER_LINE_TAG2_OO"),
        ("SoldOrderOO", "SOLD_ORDER_OO"), ("StyleOO", "STYLE_OO"),
        ("ConfigListOO", "CONFIG_LIST_OO"), ("CoversOnlyOO", "COVERS_ONLY_OO"),
        ("PowerOO", "POWER_OO"), ("PowerPlusOO", "POWER_PLUS_OO"),
        ("PowerMemoryOO", "POWER_MEMORY_OO"), ("Power220VOO", "POWER_220V_OO"),
        ("SwivelOO", "SWIVEL_OO"), ("DuckCommanderOO", "DUCK_COMMANDER_OO"),
        ("iReclinerOO", "I_RECLINER_OO"), ("SocoziOO", "SOCOZI_OO"),
        ("LumbarOO", "LUMBAR_OO"), ("WirelessPowerOO", "WIRELESS_POWER_OO"),
        ("NextLevelOO", "NEXT_LEVEL_OO"), ("WirelessChargeOO", "WIRELESS_CHARGE_OO"),
        ("OpenDollarsOO", "OPEN_DOLLARS_OO"), ("QtyOpenOO", "QTY_OPEN_OO"),
        ("QtyCompleteOO", "QTY_COMPLETE_OO"), ("QtyScheduledOO", "QTY_SCHEDULED_OO"),
        ("SchedDateOO", "SCHED_DATE_OO"), ("SchedStatusOO", "SCHED_STATUS_OO"),
        ("LateOO", "LATE_OO"), ("STKOO", "STK_OO"),
        ("CoverTypeIdOO", "COVER_TYPE_ID_OO"), ("OrderCode", "ORDER_CODE"),
    ], False, False),
    ("ODS.FFI_OPEN_ORDERS", "FFI_OpenOrders.csv", [
        ("CustomerCode", "CUSTOMER_CODE"), ("ShipCity", "SHIP_CITY"), ("ShipState", "SHIP_STATE"),
        ("RequestDate", "REQUEST_DATE"), ("OrderDate", "ORDER_DATE"), ("OrderNo", "ORDER_NO"),
        ("OrderLineNo", "ORDER_LINE_NO"), ("CustomerPO", "CUSTOMER_PO"),
        ("OrderLineTag1", "ORDER_LINE_TAG1"), ("OrderLineTag2", "ORDER_LINE_TAG2"),
        ("Style", "STYLE"), ("ConfigList", "CONFIG_LIST"), ("Covers", "COVERS"),
        ("Power", "POWER"), ("PowerPlus", "POWER_PLUS"), ("PowerMemory", "POWER_MEMORY"),
        ("Power220V", "POWER_220V"), ("Swivel", "SWIVEL"), ("DuckCommander", "DUCK_COMMANDER"),
        ("iRecliner", "I_RECLINER"), ("Socozi", "SOCOZI"), ("Lumbar", "LUMBAR"),
        ("WirelessPower", "WIRELESS_POWER"), ("OpenDollars", "OPEN_DOLLARS"),
        ("QtyOpen", "QTY_OPEN"), ("QtyComplete", "QTY_COMPLETE"),
        ("QtyScheduled", "QTY_SCHEDULED"), ("SchedDate", "SCHED_DATE"),
        ("SchedStatus", "SCHED_STATUS"), ("Late", "LATE"), ("STK", "STK"),
        ("CoverTypeID", "COVER_TYPE_ID"),
    ], False, False),
    ("ODS.FFI_INVOICE_HEADER", "FFI_InvoiceHeader20[0-9][0-9].csv", [
        ("Document", "DOCUMENT"), ("InvoiceDate", "INVOICE_DATE"),
        ("InvoiceOrderNo", "INVOICE_ORDER_NO"), ("InvoiceOrderDate", "INVOICE_ORDER_DATE"),
        ("InvoiceRequestDate", "INVOICE_REQUEST_DATE"), ("InvoiceCustomerPO", "INVOICE_CUSTOMER_PO"),
        ("InvoiceCustomerCode", "INVOICE_CUSTOMER_CODE"), ("ShipName", "SHIP_NAME"),
        ("ShipCity", "SHIP_CITY"), ("ShipState", "SHIP_STATE"), ("ShipZip", "SHIP_ZIP"),
        ("ShipCountry", "SHIP_COUNTRY"), ("InvHdrProductSales", "INV_HDR_PRODUCT_SALES"),
        ("InvHdrGrossSales", "INV_HDR_GROSS_SALES"), ("InvHdrNetSales", "INV_HDR_NET_SALES"),
        ("InvHdrCustDiscountAmt", "INV_HDR_CUST_DISCOUNT_AMT"),
        ("InvHdrOrderDiscountAmt", "INV_HDR_ORDER_DISCOUNT_AMT"),
        ("MaterialSurCharge", "MATERIAL_SURCHARGE"), ("FuelSurCharge", "FUEL_SURCHARGE"),
        ("Other", "OTHER"), ("Tax", "TAX"), ("ShipMethod", "SHIP_METHOD"),
    ], False, True),
    ("ODS.FFI_INVOICE_DETAIL", "FFI_InvoiceDetail20[0-9][0-9].csv", [
        ("InvoiceNo", "INVOICE_NO"), ("InvoiceLineNo", "INVOICE_LINE_NO"),
        ("OrderNo", "ORDER_NO"), ("OrderLineNo", "ORDER_LINE_NO"),
        ("OrderLineTag1", "ORDER_LINE_TAG1"), ("OrderLineTag2", "ORDER_LINE_TAG2"),
        ("Style", "STYLE"), ("COnfigList", "CONFIG_LIST"), ("Covers", "COVERS"),
        ("CoverTypeID", "COVER_TYPE_ID"), ("Power", "POWER"), ("PowerPlus", "POWER_PLUS"),
        ("PowerMemory", "POWER_MEMORY"), ("Power220V", "POWER_220V"), ("Swivel", "SWIVEL"),
        ("DuckCommander", "DUCK_COMMANDER"), ("iRecliner", "I_RECLINER"), ("Socozi", "SOCOZI"),
        ("Lumbar", "LUMBAR"), ("WirelessPower", "WIRELESS_POWER"),
        ("UnitPrice", "UNIT_PRICE"), ("QtyShipped", "QTY_SHIPPED"), ("GrossSales", "GROSS_SALES"),
        ("CustDiscAmt", "CUST_DISC_AMT"), ("NetSales", "NET_SALES"),
        ("OrderDiscountAmt", "ORDER_DISCOUNT_AMT"), ("NetSaleAmt", "NET_SALE_AMT"),
        ("MaterialCost", "MATERIAL_COST"), ("LaborCost", "LABOR_COST"),
        ("OtherCost", "OTHER_COST"), ("SGACost", "SGA_COST"),
        ("TotalCost", "TOTAL_COST"), ("CommisionAmt", "COMMISION_AMT"),
    ], False, True),
]


def read_csv_rows(filepath: str, csv_cols: list[str], no_quotes: bool):
    quoting = csv.QUOTE_NONE if no_quotes else csv.QUOTE_MINIMAL
    with open(filepath, "r", encoding="cp1252", errors="replace", newline="") as f:
        reader = csv.reader(f, delimiter=",", quoting=quoting)
        raw_header = [h.strip().lstrip("\ufeff") for h in next(reader, [])]
        idx_map = {h.lower(): i for i, h in enumerate(raw_header)}
        col_indices = [idx_map.get(c.lower(), -1) for c in csv_cols]
        for row in reader:
            if not any(cell.strip() for cell in row):
                continue
            yield [row[i].strip() if (0 <= i < len(row)) else "" for i in col_indices]


def load_table(cursor, table: str, pattern: str, col_pairs: list[tuple[str, str]], no_quotes: bool, is_yearly: bool):
    files = sorted(glob.glob(os.path.join(DATA_DIR, pattern)))
    if not files:
        logging.warning("未匹配到文件: %s (跳过 %s)", pattern, table)
        return

    if not is_yearly:
        cursor.execute(f"TRUNCATE TABLE {table}")

    csv_cols = [p[0] for p in col_pairs]
    hana_cols = [p[1] for p in col_pairs] + (["SOURCE_FILE", "SOURCE_YEAR"] if is_yearly else [])
    placeholders = ",".join(["?"] * len(hana_cols))
    sql = f"INSERT INTO {table} ({','.join(hana_cols)}) VALUES ({placeholders})"

    for fp in files:
        fname = os.path.basename(fp)
        year_val = None
        if is_yearly:
            m = re.search(r"(20\d{2})", fname)
            if not m:
                continue
            year_val = int(m.group(1))
            cursor.execute(f"DELETE FROM {table} WHERE SOURCE_YEAR = ?", (year_val,))

        batch = []
        total = 0
        for values in read_csv_rows(fp, csv_cols, no_quotes):
            if is_yearly:
                values.extend([fname, year_val])
            batch.append(tuple(values))
            if len(batch) >= 10000:
                cursor.executemany(sql, batch)
                total += len(batch)
                batch.clear()
        if batch:
            cursor.executemany(sql, batch)
            total += len(batch)
        logging.info("已写入 SAP HANA %s <- %s : %d 行", table, fname, total)


def main():
    conn = dbapi.connect(
        address=os.environ["HANA_HOST"],
        port=int(os.environ.get("HANA_PORT", "30015")),
        user=os.environ["HANA_USER"],
        password=os.environ["HANA_PASSWORD"],
        encrypt=os.environ.get("HANA_ENCRYPT", "true").lower() == "true",
        autocommit=False,
    )
    cursor = conn.cursor()
    try:
        for table, pattern, col_pairs, no_quotes, is_yearly in LOAD_JOBS:
            load_table(cursor, table, pattern, col_pairs, no_quotes, is_yearly)
        conn.commit()
        logging.info("补录写入完成，开始调用总控编排存储过程 DW.SP_RUN_DAILY_ETL(NULL)...")
        cursor.execute("CALL DW.SP_RUN_DAILY_ETL(NULL)")
        conn.commit()
        logging.info("SAP HANA 全链路 ETL 执行成功！")
    except Exception as ex:
        conn.rollback()
        logging.exception("SAP HANA ETL 失败已回滚: %s", ex)
        sys.exit(1)
    finally:
        cursor.close()
        conn.close()


if __name__ == "__main__":
    main()
```

---

## 四、历史冷数据 QVD（2008–2018）一次性导出脚本（在 `10.1.1.56` 执行）

```qlik
// 在 10.1.1.56 QlikView Desktop 一次性执行：导出历史冻结 QVD 为 UTF-8 CSV 供 SAP HANA 冷分区归档
SET vQvdPath = 'C:\QlikTech\Qlikview\Production\Data\QVD';
SET vOutPath = 'C:\QlikTech\Qlikview\Migration_Export_CSV';

FOR vYr = 2008 TO 2017
    IF FileSize('$(vQvdPath)\factsInvoices$(vYr).qvd') > 0 THEN
        TempSMI: LOAD * FROM [$(vQvdPath)\factsInvoices$(vYr).qvd] (qvd);
        STORE TempSMI INTO [$(vOutPath)\HIST_SMI_Invoices_$(vYr).csv] (txt, delimiter is ',', utf8);
        DROP TABLE TempSMI;
    ENDIF
NEXT vYr;

FOR vYr = 2014 TO 2018
    IF FileSize('$(vQvdPath)\FFI_factsInvoices$(vYr).qvd') > 0 THEN
        TempFFI: LOAD * FROM [$(vQvdPath)\FFI_factsInvoices$(vYr).qvd] (qvd);
        STORE TempFFI INTO [$(vOutPath)\HIST_FFI_Invoices_$(vYr).csv] (txt, delimiter is ',', utf8);
        DROP TABLE TempFFI;
    ENDIF
NEXT vYr;
```

> **归档入 HANA 注意事项**：历史 QVD 导出的 CSV 为 `Header Outer Join Detail` 合并态，导入 HANA 时必须拆回 `DW.FACT_INVOICE_HEADER`（按发票号去重）与 `DW.FACT_INVOICE_DETAIL`，打标 `IS_HISTORICAL_ARCHIVE = 1`，自动落入 `PARTITION 2008 <= VALUES < 2019 PAGE LOADABLE` 冷分区，不占用热内存！
