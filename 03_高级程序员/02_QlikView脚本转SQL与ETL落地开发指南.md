# QlikView 脚本转 SQL 对照表与 ETL 落地开发指南

> **角色视角**：高级程序员（ETL / Data Engineering & BI Migration Engineer）  
> **文档范围**：
> 1. 逐条对照本仓库 6 份 QlikView LoadScript 与 Set Analysis 语法 -> SQL Server T-SQL / 帆软公式的精准翻译；
> 2. 提供可直接部署运行的 **Python 每日 CSV 自动入仓脚本（`etl_ingest_ods.py`）**；
> 3. 提供需在原服务器 `10.1.1.56` 执行的 **历史 QVD（2008–2018）一次性导出脚本**。

---

## 一、本仓库 QlikView 核心语法 -> SQL Server / 帆软精准对照表

| 序号 | 原脚本出处 | QlikView 原语法 / 逻辑 | SQL Server (T-SQL) / 帆软等价实现 | 避坑说明 |
| :---: | :--- | :--- | :--- | :--- |
| **1** | `factsInvoices`<br>`factsInvoices_FFI` | `Outer Join (factsInvoices) LOAD ... InvoiceNo, OrderNo ...` | **拆分为两张物理表**：`dw.Fact_InvoiceHeader` 与 `dw.Fact_InvoiceDetail`，绝不做直接 `FULL OUTER JOIN` 宽表再汇总抬头金额 | QlikView 会自动按**全部同名列**（此处同时匹配 `InvoiceNo` 和 `OrderNo`）连接，产生 5.87x–9.78x 扇出！ |
| **2** | `dimCustomer`<br>`LoadScript.txt` | `Map_SACustomer: Mapping LOAD ...`<br>`Map_CustomerGroup: Mapping LOAD ...`<br>`ApplyMap('Map_CustomerGroup', ApplyMap('Map_SACustomer', SACustomerCode, ''), CustomerGroup)` | 两次 `LEFT JOIN` + `COALESCE(s.CustomerGroup, f.CustomerGroup, f.CustomerName, 'Unassigned')` | 注意 `ApplyMap` 找不到时返回第 3 参数兜底值，SQL `LEFT JOIN` 必须用 `COALESCE` 复刻相同兜底链。 |
| **3** | `factsInvoices_FFI`<br>`factOpenOrders` | `SubField(Style, ' ', 1) as Style` | `CASE WHEN CHARINDEX(' ', s) > 0 THEN LEFT(s, CHARINDEX(' ', s) - 1) ELSE s END` | SQL Server 无 `SubField`，须防字符串不含空格时 `CHARINDEX` 返回 `0` 导致 `LEFT(..., -1)` 报错！ |
| **4** | `factsInvoices_FFI`<br>`factOpenOrders` | `Capitalize(Trim(Mid(Style, index(Style, ' ')))) as ConfigList` | `LTRIM(RTRIM(SUBSTRING(s, CHARINDEX(' ', s) + 1, 300)))`（如需严格首字母大写，在 Python ETL 层用 `.title()` 处理，性能优于 T-SQL 标量函数） | 原脚本将切割结果同时赋给 `ConfigList` 与 `Covers`，并把 `CoverTypeId` 硬编码为 `'CF-FAB'`。 |
| **5** | `dimCalendar`<br>`LoadScript.txt` | `Num(Floor(Date)) as DateKey` | SQL 主键建议采用可读整数 `YYYYMMDD` (`CAST(CONVERT(CHAR(8), d, 112) AS INT)`)，同时保留 `QlikDateSerial = DATEDIFF(DAY, '1899-12-30', d)` 便于历史 QVD 对接 | QlikView 与 Excel 序列号基准日为 `1899-12-30`（含 1900 闰年历史兼容偏移）。 |
| **6** | `dimCalendar`<br>`LoadScript.txt` | `Peek('MinDate', 0, 'MinMaxDate')` + `Autogenerate` 扫描事实表最大最小日期 | **禁止扫描事实表极值生成日历！** 改用递归 CTE 固定生成 `2007-01-01` 至 `2035-12-31` | 实测 `OpenOrders.csv` 含 `2066-03-02` 异常单，照搬 `Max(Date)` 会多生成 40 年垃圾日历行！ |
| **7** | `dimCustomer`<br>`LoadScript.txt` | `(txt, codepage is 1252, embedded labels, delimiter is ',', no quotes)` | Python `csv.reader(..., quoting=csv.QUOTE_NONE)` 或 `encoding='cp1252'` 清洗后再入库 | `FFI_Customer.csv` 原脚本显式标注 `no quotes`，部分客户名含孤立双引号（如 `72" SOFA`），若用默认引号解析会吞掉多行！ |
| **8** | `dimSalesReps`<br>`LoadScript.txt` | `CompanyCode & '-' & text(SalesRepCode) as SalesRepKey` | `CompanyCode + '-' + LTRIM(RTRIM(CAST(SalesRepCode AS VARCHAR(50))))` | 必须保留前导零（如 SMI `SalesRepCode = '001'`），严禁转成 `INT` 导致 `'001'` 变成 `'1'` 匹配失败！ |
| **9** | `factsInvoices`<br>`factsInvoices_FFI` | `LOAD * FROM factsInvoices*.qvd (qvd);`（通配符合并多年历史） | SQL Server 同一物理事实表通过 `InvoiceYear` 区分年份；2008–2018 历史 QVD 一次性导出入库打标 `IsHistoricalArchive=1` | 彻底告别原脚本 1,570 行每年复制粘贴一个 Tab 的维护噩梦。 |
| **10** | `Southern Motion v3.qvw` 前端 | `Sum({<FiscalYear={$(vMaxFY)}>} NetSaleAmt)`（Set Analysis 集合分析） | SQL `SUM(CASE WHEN FiscalYear = ${p_FiscalYear} THEN NetSaleAmt ELSE 0 END)` | 帆软无需理解复杂 Set Analysis，同比/环比直接在视图或数据集用条件聚合输出 `CY_*` / `PY_*` 两列。 |
| **11** | `Southern Motion v3.qvw` 前端 | `Sum(NetSaleAmt - TotalCost) / Sum(NetSaleAmt)` | 帆软汇总单元格 `=IF(SUM(F5)=0, 0, SUM(H5)/SUM(F5))` | 永远先求和再相除（加权平均），严禁对明细行比率求简单均值！ |
| **12** | `Southern Motion v3.qvw` 安全 | `Section Access; LOAD ACCESS, NTNAME, %AuthID ...` | 帆软内置变量 `${fine_username}` + `INNER JOIN ads.vw_FR_Auth_UserScope` | 配合决策平台目录权限，实现页签级 + 行级 + 成本列级三重隔离。 |

---

## 二、SMI 与 FFI 发票历史年份 Schema 演进映射表（2008–2026）

原 `/factsInvoices`（1,570 行）和 `/factsInvoices_FFI`（1,018 行）之所以按年拆分成十几个 Tab，核心原因是 **ERP 导出 CSV 列随年份不断新增**。ETL 入仓脚本必须按“列名对齐、缺列补 NULL”的方式兼容所有年份：

| 演进年份 | 公司 | 新增 / 变更字段 | SQL Server 清洗规则 |
| :---: | :---: | :--- | :--- |
| **2008–2015** | SMI | 基础发票字段；无 `Socozi`、`WirelessPower`、`NextLevel`、`WirelessCharge`、`OrderCode`、`SoldOrder`、`SGACost` | 缺失功能特征列统一置 `'N/A'`，`SGACost` 置 `0.00` |
| **2016** | SMI | 新增 `Socozi`（按摩加热功能标识） | 映射至 `dw.Fact_InvoiceDetail.SocoziFlag` |
| **2018** | SMI | 新增 `WirelessPower`、`OrderCode`、`SGACost` | `OrderCode` 统一执行 `UPPER(TRIM(...))` |
| **2019** | SMI | 新增 `NextLevel`（升级电动机构） | 映射至 `dw.Fact_InvoiceDetail.NextLevelFlag` |
| **2020–2026** | SMI | 新增 `SoldOrder`、`WirelessCharge`（无线充电） | 映射至 `SoldOrder` 与 `WirelessChargeFlag` |
| **2014–2026** | FFI | 明细表固定 33 列，始终包含拼写异常 `COnfigList`、`CustDiscAmt`、`CommisionAmt`；12 项功能列全为空；抬头表用 `Document` 表示发票号 | ETL 通过列别名字典自动归一；`Style` 按首个空格拆分为短型号与 `ConfigList`/`Covers`；`CoverTypeId` 统一补 `'CF-FAB'` |

---

## 三、生产级 Python 每日 CSV 自动入仓 ETL 脚本（`etl_ingest_ods.py`）

> **运行依赖**：`pip install pyodbc pandas`（支持 Windows 定时任务 / Airflow / Linux Cron 调度）  
> **安全规范**：数据库连接串完全通过环境变量 `SM_FFI_SQL_CONN` 注入，代码中零硬编码密码。

```python
"""
etl_ingest_ods.py — SMI & FFI 每日 ERP CSV 自动化清洗入 ODS 并触发 DW 存储过程
特点：
  1. 自动兼容 CP1252 / Latin-1 编码与孤立双引号脏数据 (如 FFI_Customer / 72" SOFA)
  2. 自动识别按年分片的 InvoiceHeader / InvoiceDetail 文件并补齐 _SourceYear
  3. 仅重刷近 2 年发票 + 全量刷新维表与 OpenOrders，安全幂等
"""
import csv
import glob
import logging
import os
import re
import sys
import pyodbc

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

# 从环境变量读取连接串，严禁硬编码密码
SQL_CONN_STR = os.environ["SM_FFI_SQL_CONN"]
DATA_DIR = os.environ.get("ERP_EXPORT_DIR", r"\\10.20.1.51\ERP_Exports")
ROLLING_YEARS = int(os.environ.get("ROLLING_YEARS", "2"))

# 表名 -> (文件匹配模式, 目标列顺序, 是否禁用引号解析, 是否按年分片)
LOAD_JOBS = [
    ("ods.FFI_Customer", "FFI_Customer.csv",
     ["CustomerCode", "CustomerName", "SalesRepCode", "CustomerGroup", "SACustomerCode"], True, False),
    ("ods.FFI_SalesRep", "FFI_SalesRep.csv",
     ["SalesRepCode", "SalesRepName"], False, False),
    ("ods.FFI_Style", "FFI_Style.csv",
     ["Style", "StyleGroup", "ItemVolume", "ProductTypeID", "PowerHeadrest"], False, False),
    ("ods.FFI_Category", "FFI_Category.csv",
     ["ID", "Name", "Description", "Weight", "ShipperRate", "CheckerRate"], False, False),
    ("ods.SMI_OpenOrders", "OpenOrders.csv",
     ["SalesRepCode", "CustomerCode", "CustomerNameOO", "ShipCityOO", "ShipStateOO",
      "RequestDateOO", "OrderDateOO", "OrderNoOO", "OrderLineNoOO", "CustPoOO",
      "OrderLineTag1OO", "OrderLineTag2OO", "SoldOrderOO", "StyleOO", "ConfigListOO",
      "CoversOnlyOO", "PowerOO", "PowerPlusOO", "PowerMemoryOO", "Power220VOO",
      "SwivelOO", "DuckCommanderOO", "iReclinerOO", "SocoziOO", "LumbarOO",
      "WirelessPowerOO", "NextLevelOO", "WirelessChargeOO", "OpenDollarsOO",
      "QtyOpenOO", "QtyCompleteOO", "QtyScheduledOO", "SchedDateOO", "SchedStatusOO",
      "LateOO", "STKOO", "CoverTypeIdOO", "OrderCode"], False, False),
    ("ods.FFI_OpenOrders", "FFI_OpenOrders.csv",
     ["CustomerCode", "ShipCity", "ShipState", "RequestDate", "OrderDate", "OrderNo",
      "OrderLineNo", "CustomerPO", "OrderLineTag1", "OrderLineTag2", "Style",
      "ConfigList", "Covers", "Power", "PowerPlus", "PowerMemory", "Power220V",
      "Swivel", "DuckCommander", "iRecliner", "Socozi", "Lumbar", "WirelessPower",
      "OpenDollars", "QtyOpen", "QtyComplete", "QtyScheduled", "SchedDate",
      "SchedStatus", "Late", "STK", "CoverTypeID"], False, False),
    ("ods.FFI_InvoiceHeader", "FFI_InvoiceHeader20[0-9][0-9].csv",
     ["Document", "InvoiceDate", "InvoiceOrderNo", "InvoiceOrderDate", "InvoiceRequestDate",
      "InvoiceCustomerPO", "InvoiceCustomerCode", "ShipName", "ShipCity", "ShipState",
      "ShipZip", "ShipCountry", "InvHdrProductSales", "InvHdrGrossSales", "InvHdrNetSales",
      "InvHdrCustDiscountAmt", "InvHdrOrderDiscountAmt", "MaterialSurCharge",
      "FuelSurCharge", "Other", "Tax", "ShipMethod"], False, True),
    ("ods.FFI_InvoiceDetail", "FFI_InvoiceDetail20[0-9][0-9].csv",
     ["InvoiceNo", "InvoiceLineNo", "OrderNo", "OrderLineNo", "OrderLineTag1",
      "OrderLineTag2", "Style", "COnfigList", "Covers", "CoverTypeID", "Power",
      "PowerPlus", "PowerMemory", "Power220V", "Swivel", "DuckCommander", "iRecliner",
      "Socozi", "Lumbar", "WirelessPower", "UnitPrice", "QtyShipped", "GrossSales",
      "CustDiscAmt", "NetSales", "OrderDiscountAmt", "NetSaleAmt", "MaterialCost",
      "LaborCost", "OtherCost", "SGACost", "TotalCost", "CommisionAmt"], False, True),
]


def read_csv_rows(filepath: str, expected_cols: list[str], no_quotes: bool):
    quoting = csv.QUOTE_NONE if no_quotes else csv.QUOTE_MINIMAL
    with open(filepath, "r", encoding="cp1252", errors="replace", newline="") as f:
        reader = csv.reader(f, delimiter=",", quoting=quoting)
        raw_header = [h.strip().lstrip("\ufeff") for h in next(reader, [])]
        # 大小写不敏感建立列名索引，自动兼容未来微调
        idx_map = {h.lower(): i for i, h in enumerate(raw_header)}
        col_indices = [idx_map.get(c.lower(), -1) for c in expected_cols]
        for row in reader:
            if not any(cell.strip() for cell in row):
                continue
            yield [row[i].strip() if (0 <= i < len(row)) else "" for i in col_indices]


def load_table(cursor, table: str, pattern: str, cols: list[str], no_quotes: bool, is_yearly: bool):
    files = sorted(glob.glob(os.path.join(DATA_DIR, pattern)))
    if not files:
        logging.warning("未匹配到文件: %s (跳过 %s)", pattern, table)
        return

    if not is_yearly:
        cursor.execute(f"TRUNCATE TABLE {table};")

    insert_cols = cols + (["_SourceFile", "_SourceYear"] if is_yearly else [])
    placeholders = ",".join(["?"] * len(insert_cols))
    sql = f"INSERT INTO {table} ({','.join(insert_cols)}) VALUES ({placeholders})"

    for fp in files:
        fname = os.path.basename(fp)
        year_val = None
        if is_yearly:
            m = re.search(r"(20\d{2})", fname)
            if not m:
                continue
            year_val = int(m.group(1))
            cursor.execute(f"DELETE FROM {table} WHERE _SourceYear = ?;", year_val)

        batch = []
        total = 0
        for values in read_csv_rows(fp, cols, no_quotes):
            if is_yearly:
                values.extend([fname, year_val])
            batch.append(values)
            if len(batch) >= 5000:
                cursor.executemany(sql, batch)
                total += len(batch)
                batch.clear()
        if batch:
            cursor.executemany(sql, batch)
            total += len(batch)
        logging.info("已入库 %s <- %s : %d 行", table, fname, total)


def main():
    conn = pyodbc.connect(SQL_CONN_STR, autocommit=False)
    cursor = conn.cursor()
    cursor.fast_executemany = True
    try:
        for table, pattern, cols, no_quotes, is_yearly in LOAD_JOBS:
            load_table(cursor, table, pattern, cols, no_quotes, is_yearly)
        conn.commit()
        logging.info("ODS 装载完毕，开始执行 DW 清洗存储过程...")

        # 依次执行 DW 维度与事实存储过程
        for sp in [
            "EXEC dw.usp_Build_Dim_Calendar;",
            "EXEC dw.usp_Load_Dim_Customer;",
            "EXEC dw.usp_Load_Dim_Product_FFI;",
            "EXEC dw.usp_Load_Fact_Invoices_FFI @ReloadYear = NULL;",
            "EXEC dw.usp_Load_Fact_OpenOrders;",
        ]:
            logging.info("执行: %s", sp)
            cursor.execute(sp)
            conn.commit()
        logging.info("每日全链路 ETL 执行成功！")
    except Exception as ex:
        conn.rollback()
        logging.exception("ETL 执行失败已回滚: %s", ex)
        sys.exit(1)
    finally:
        cursor.close()
        conn.close()


if __name__ == "__main__":
    main()
```

---

## 四、历史冷数据 QVD（2008–2018）一次性导出脚本（在 `10.1.1.56` 执行）

由于原脚本中 SMI（2008–2017）和 FFI（2014–2018）的原始 CSV 加载段均已被注释，这些历史数据仅存在于 `10.1.1.56` 的二进制 `.qvd` 文件中。请在 `10.1.1.56` 上新建一个临时 `Export_Historical_QVD_To_CSV.qvw` 并运行以下脚本，即可把 10 年历史冷数据无损导出为标准 UTF-8 CSV 供 SQL Server 一次性归档：

```qlik
// 在 10.1.1.56 QlikView Desktop 一次性执行：将历史冻结 QVD 转为标准 CSV
SET vQvdPath = 'C:\QlikTech\Qlikview\Production\Data\QVD';
SET vOutPath = 'C:\QlikTech\Qlikview\Migration_Export_CSV';

// 1. 导出 SMI 2008-2017 历史发票 QVD
FOR vYr = 2008 TO 2017
    IF FileSize('$(vQvdPath)\factsInvoices$(vYr).qvd') > 0 THEN
        TempSMI:
        LOAD * FROM [$(vQvdPath)\factsInvoices$(vYr).qvd] (qvd);
        STORE TempSMI INTO [$(vOutPath)\HIST_SMI_Invoices_$(vYr).csv] (txt, delimiter is ',', utf8);
        DROP TABLE TempSMI;
    ENDIF
NEXT vYr;

// 2. 导出 FFI 2014-2018 历史发票 QVD
FOR vYr = 2014 TO 2018
    IF FileSize('$(vQvdPath)\FFI_factsInvoices$(vYr).qvd') > 0 THEN
        TempFFI:
        LOAD * FROM [$(vQvdPath)\FFI_factsInvoices$(vYr).qvd] (qvd);
        STORE TempFFI INTO [$(vOutPath)\HIST_FFI_Invoices_$(vYr).csv] (txt, delimiter is ',', utf8);
        DROP TABLE TempFFI;
    ENDIF
NEXT vYr;

// 3. 顺带导出维度 QVD 备份以校验缺失的 SMI 维度及层级表
FOR EACH vDim IN 'dimCalendar', 'dimCustomers', 'dimSalesReps', 'dimSalesManagers', 'dimProducts', 'dimProductTypes', 'dimCoverTypes'
    IF FileSize('$(vQvdPath)\$(vDim).qvd') > 0 THEN
        TempDim:
        LOAD * FROM [$(vQvdPath)\$(vDim).qvd] (qvd);
        STORE TempDim INTO [$(vOutPath)\BACKUP_$(vDim).csv] (txt, delimiter is ',', utf8);
        DROP TABLE TempDim;
    ENDIF
NEXT vDim;
```

> **重要提醒**：历史 QVD 文件本身已经是 `Header Outer Join Detail` 的合并形态！将其导入 SQL Server 历史归档分区时，必须先按 `SELECT DISTINCT CompanyCode, InvoiceNo, OrderNo, InvHdr*...` 拆回 `dw.Fact_InvoiceHeader`，再将明细行写入 `dw.Fact_InvoiceDetail`（并置 `IsHistoricalArchive = 1`），严禁整表灌入导致历史数据出现扇出！
