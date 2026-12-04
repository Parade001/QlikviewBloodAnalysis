import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MANWAHCRM_READY_TABLES } from './migrationData.ts';

const ROOT = process.cwd();
const CPT_DIR = path.join(ROOT, '03_高级程序员', '帆软CPT报表工程包');
const HANA_SQL_DIR = path.join(ROOT, '02_DBA架构师', 'SAP_HANA可执行数据库运行脚本包');
const USER_14_DDL_PATH = path.join(ROOT, 'public', 'assets', 'aistudio', '14_____869388f9.sql');

const HANA_SQL_FILES = [
  '00_Preflight_And_Schemas.sql',
  '01_ODS_AdapterViews_And_ConfigTables.sql',
  '02_DW_SEC_PhysicalTables.sql',
  '03_DW_Functions_And_ETL_Procedures.sql',
  '04_ADS_FineReport_WideViews.sql',
  '05_Run_Initial_Daily_And_UAT_Audit.sql',
];

const EXPECTED_14_MANWAHCRM_TABLES = [
  'BOLCODES',
  'CUSTOMERS',
  'FFI_CATEGORY',
  'FFI_CUSTOMER',
  'FFI_INVOICEDETAIL',
  'FFI_INVOICEHEADER',
  'FFI_OPENORDERS',
  'FFI_SALESREP',
  'FFI_STYLE',
  'INVOICEDETAIL',
  'INVOICEHEADER',
  'OPENORDERS',
  'SALESREPS',
  'STYLES',
];

const CPT_FILES = [
  '01_Sales_Dashboard.cpt',
  '02_FiscalSales_Analysis.cpt',
  '03_OpenOrders_Backlog.cpt',
  '04_Invoice_Search.cpt',
  '05_Adhoc_Pivot_Analyzer.cpt',
  '06_MasterData_Entry.cpt',
];

const DELIVERABLE_MD_FILES = [
  'README_QlikView迁帆软交付总览.md',
  '01_项目经理/01_迁移评估与立项方案.md',
  '01_项目经理/02_完整业务与技术迁移推理图.md',
  '02_DBA架构师/01_总体迁移架构图与数仓分层设计.md',
  '02_DBA架构师/02_完整ER图与QVW血缘表关系图.md',
  '02_DBA架构师/03_数仓建表DDL与帆软宽表查询SQL交付包.md',
  '02_DBA架构师/SAP_HANA可执行数据库运行脚本包/README_SAP_HANA数据库完整运行操作手册.md',
  '03_高级程序员/01_帆软标准模板化开发手册.md',
  '03_高级程序员/02_QlikView脚本转SQL与ETL落地开发指南.md',
  '03_高级程序员/帆软CPT报表工程包/README_CPT部署与HANA连接填入指南.md',
  '04_数据分析师/01_家具制造业务手册与指标口径说明书.md',
  '04_数据分析师/02_全量字段映射字典与黄金对账验收手册.md',
];

function validateBalancedXml(xml: string, fileLabel: string) {
  const cleaned = xml
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');

  const tagRegex = /<(\/?)([A-Za-z_][\w:.-]*)(\s[^>]*?)?(\/?)>/g;
  const stack: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(cleaned)) !== null) {
    const isClosing = match[1] === '/';
    const tagName = match[2];
    const isSelfClosing = match[4] === '/';

    if (isSelfClosing) continue;
    if (!isClosing) {
      stack.push(tagName);
    } else {
      const top = stack.pop();
      assert.equal(
        top,
        tagName,
        `${fileLabel}: mismatched XML closing tag </${tagName}> (expected </${top ?? 'NONE'}>)`,
      );
    }
  }
  assert.equal(
    stack.length,
    0,
    `${fileLabel}: unclosed XML tags remaining: ${stack.join(', ')}`,
  );
}

test('blank SAP HANA datasource XML is valid and keeps all credentials empty', () => {
  const dsPath = path.join(CPT_DIR, '00_HANA数据连接配置模板_datasource.xml');
  const xml = fs.readFileSync(dsPath, 'utf-8');

  validateBalancedXml(xml, '00_HANA数据连接配置模板_datasource.xml');
  assert.match(xml, /<Name><!\[CDATA\[SAP HANA\]\]><\/Name>/);
  assert.match(xml, /DS_SM_FFI_HANA_WRITE/);
  assert.match(xml, /com\.sap\.db\.jdbc\.Driver/);
  assert.match(xml, /SELECT 1 FROM DUMMY/);

  // Strictly blank URL, user, password XML attributes (no secrets or real hostnames)
  const urlMatches = [...xml.matchAll(/\burl="([^"]*)"/g)];
  const userMatches = [...xml.matchAll(/\buser="([^"]*)"/g)];
  const passMatches = [...xml.matchAll(/\bpassword="([^"]*)"/g)];

  assert.equal(urlMatches.length, 2, 'Expected exactly 2 url="" attributes (read + write)');
  assert.equal(userMatches.length, 2, 'Expected exactly 2 user="" attributes');
  assert.equal(passMatches.length, 2, 'Expected exactly 2 password="" attributes');

  for (const m of [...urlMatches, ...userMatches, ...passMatches]) {
    assert.equal(m[1].trim(), '', `Expected empty HANA credential attribute, found: ${m[0]}`);
  }
});

test('all 6 FineReport .cpt files have balanced XML, row-level auth, and query safeguards', () => {
  for (const fileName of CPT_FILES) {
    const xml = fs.readFileSync(path.join(CPT_DIR, fileName), 'utf-8');
    validateBalancedXml(xml, fileName);
    assert.match(xml, /<WorkBook\b/, `${fileName} must declare <WorkBook> root`);

    // Must not contain any hardcoded jdbc:sap:// host IP or password
    assert.doesNotMatch(xml, /jdbc:sap:\/\/\d+\./i, `${fileName} must not hardcode HANA IP`);

    // Must not interpolate raw dynamic column identifiers
    assert.doesNotMatch(xml, /SELECT\s+\$\{p_/i, `${fileName} must not interpolate raw SELECT columns`);
    assert.doesNotMatch(xml, /GROUP\s+BY\s+\$\{p_/i, `${fileName} must not interpolate raw GROUP BY columns`);

    // Must not use unsupported Excel TEXT() or REPT() functions, nor invalid ds.sum() method
    assert.doesNotMatch(
      xml,
      /<O t="XMLable" class="com\.fr\.base\.Formula"><Attributes><!\[CDATA\[[^\]]*\b(?:TEXT|REPT)\s*\(/i,
      `${fileName} must not use unsupported Excel TEXT() or REPT() in FineReport formulas`,
    );
    assert.doesNotMatch(
      xml,
      /\bds_[a-z0-9_]+\.sum\s*\(/i,
      `${fileName} must use SUM(ds.select(...)) instead of unsupported ds.sum(...)`,
    );

    // Every formula function used across all cells and conditions must be a native FineReport 11.x function
    const allowedFrFns = new Set([
      'IF', 'LEN', 'LEFT', 'RIGHT', 'MID', 'FIND', 'REPLACE', 'FORMAT', 'TRIM', 'UPPER', 'LOWER',
      'SUM', 'COUNT', 'AVG', 'AVERAGE', 'MAX', 'MIN', 'ROUND', 'ABS', 'INT', 'MOD',
      'TODAY', 'NOW', 'YEAR', 'MONTH', 'DAY', 'DATEINYEAR', 'DATEINMONTH', 'DATEDELTA',
      'UNIQUEARRAY', 'INARRAY', 'JOINARRAY', 'SPLIT', 'NVL', 'ISNULL', 'VALUE', 'SELECT',
    ]);
    for (const m of xml.matchAll(
      /<O[^>]*class="com\.fr\.base\.Formula"[^>]*>[\s\S]*?<Attributes><!\[CDATA\[([\s\S]*?)\]\]><\/Attributes>|<Formula>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/Formula>/g,
    )) {
      const expr = (m[1] ?? m[2] ?? '')
        .replace(/"[^"]*"/g, '""')
        .replace(/'[^']*'/g, "''");
      for (const fm of expr.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
        assert.ok(
          allowedFrFns.has(fm[1].toUpperCase()),
          `${fileName} uses non-native FineReport formula function: ${fm[1]}()`,
        );
      }
    }

    // Must not trigger SAP HANA [279] "group function is nested" via ORDER BY SUM(alias) when alias shadows column
    assert.doesNotMatch(
      xml,
      /ORDER BY[^\]]*\bSUM\((?:SHIP_AMT|OPEN_AMT)\)/i,
      `${fileName} must order by SELECT alias directly instead of re-wrapping SUM(SHIP_AMT/OPEN_AMT) in SAP HANA`,
    );

    assert.match(xml, /<DatabaseName><!\[CDATA\[SAP HANA\]\]><\/DatabaseName>/, `${fileName} must bind SAP HANA datasource`);
    assert.doesNotMatch(xml, /DS_SM_FFI_HANA/, `${fileName} must not contain legacy DS_SM_FFI_HANA datasource name`);

    if (fileName === '06_MasterData_Entry.cpt') {
      assert.match(xml, /dsName="SAP HANA"/, `${fileName} write submitter must bind SAP HANA`);
      assert.match(xml, /schema="ODS"\s+name="EXCEL_FISCAL_CALENDAR"/);
      assert.match(xml, /schema="ODS"\s+name="EXCEL_SALES_MANAGERS_REPS"/);
    } else {
      assert.match(xml, /ADS\.V_FR_AUTH_USER_SCOPE/, `${fileName} must enforce row-level auth view`);
      assert.match(xml, /fine_username/, `${fileName} must bind $fine_username`);
      assert.match(xml, /replace\(/, `${fileName} must escape dynamic parameter quotes`);
    }
  }
});

test('all 14 Java-created MANWAHCRM tables are covered in DDL, UAT SQL, and portal catalog', () => {
  const ddlContent = fs.readFileSync(
    path.join(ROOT, '02_DBA架构师/03_数仓建表DDL与帆软宽表查询SQL交付包.md'),
    'utf-8',
  );
  const uatContent = fs.readFileSync(
    path.join(ROOT, '04_数据分析师/02_全量字段映射字典与黄金对账验收手册.md'),
    'utf-8',
  );

  const portalTableNames = MANWAHCRM_READY_TABLES.map((t) => t.tableName).sort();
  assert.deepEqual(portalTableNames, EXPECTED_14_MANWAHCRM_TABLES);

  for (const tbl of EXPECTED_14_MANWAHCRM_TABLES) {
    assert.ok(
      ddlContent.includes(`MANWAHCRM.${tbl}`) || ddlContent.includes(`'${tbl}'`),
      `DDL deliverable missing MANWAHCRM.${tbl}`,
    );
    assert.ok(
      uatContent.includes(`'${tbl}'`),
      `UAT reconciliation manual missing '${tbl}' in UAT-00`,
    );
  }
});

test('zero informal wording and zero legacy SQL Server view/proc remnants across all deliverables', () => {
  const forbiddenWording = /(傻瓜式|傻瓜化|傻瓜|投喂|Foolproof|Spoon-Feeding)/i;
  const legacySqlServerNames = /(vw_FR_|usp_Build_Dim_Calendar|ods\.Excel_FiscalCalendar)/;

  for (const relPath of DELIVERABLE_MD_FILES) {
    const text = fs.readFileSync(path.join(ROOT, relPath), 'utf-8');
    assert.doesNotMatch(text, forbiddenWording, `Forbidden informal wording found in ${relPath}`);
    assert.doesNotMatch(text, legacySqlServerNames, `Legacy SQL Server identifier found in ${relPath}`);
  }

  for (const fileName of [...CPT_FILES, '00_HANA数据连接配置模板_datasource.xml']) {
    const text = fs.readFileSync(path.join(CPT_DIR, fileName), 'utf-8');
    assert.doesNotMatch(text, forbiddenWording, `Forbidden informal wording found in ${fileName}`);
  }

  for (const fileName of HANA_SQL_FILES) {
    const text = fs.readFileSync(path.join(HANA_SQL_DIR, fileName), 'utf-8');
    assert.doesNotMatch(text, forbiddenWording, `Forbidden informal wording found in ${fileName}`);
    assert.doesNotMatch(text, legacySqlServerNames, `Legacy SQL Server name found in ${fileName}`);
    assert.doesNotMatch(text, /jdbc:sap:\/\/\d+\./i, `Hardcoded HANA IP found in ${fileName}`);
  }
});

function parsePhysical14TableColumns(ddlSql: string): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  const tableRegex = /CREATE\s+TABLE\s+"MANWAHCRM"\."([A-Z0-9_]+)"\s*\(([\s\S]*?)\);/g;
  let match: RegExpExecArray | null;
  while ((match = tableRegex.exec(ddlSql)) !== null) {
    const tableName = match[1];
    const body = match[2];
    const cols = new Set<string>();
    for (const line of body.split(/\r?\n/)) {
      const colMatch = line.match(/^\s*"([A-Z0-9_]+)"\s+/);
      if (colMatch) cols.add(colMatch[1]);
    }
    result.set(tableName, cols);
  }
  return result;
}

function validateOdsAdapterViewsAgainstDdl(
  sqlText: string,
  physicalTables: Map<string, Set<string>>,
  sourceLabel: string,
) {
  const viewRegex =
    /CREATE\s+OR\s+REPLACE\s+VIEW\s+"?ODS"?\."?(V_SRC_[A-Z0-9_]+)"?\s+AS\s+SELECT([\s\S]*?)FROM\s+"?MANWAHCRM"?\."?([A-Z0-9_]+)"?\s*;/g;
  const seenTables = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = viewRegex.exec(sqlText)) !== null) {
    const viewName = match[1];
    const selectClause = match[2];
    const tableName = match[3];
    seenTables.add(tableName);

    const allowedCols = physicalTables.get(tableName);
    assert.ok(allowedCols, `${sourceLabel}: view ${viewName} references unknown table MANWAHCRM.${tableName}`);

    const quotedColMatches = [...selectClause.matchAll(/"([A-Z0-9_]+)"\s*\)?\s+AS\s+[A-Z0-9_]+/g)];
    assert.ok(
      quotedColMatches.length > 0,
      `${sourceLabel}: view ${viewName} must explicitly map quoted physical columns`,
    );

    for (const cm of quotedColMatches) {
      const physicalCol = cm[1];
      assert.ok(
        allowedCols.has(physicalCol),
        `${sourceLabel}: view ${viewName} references non-existent column "${physicalCol}" on MANWAHCRM.${tableName}`,
      );
    }
  }

  assert.deepEqual(
    [...seenTables].sort(),
    EXPECTED_14_MANWAHCRM_TABLES,
    `${sourceLabel}: ODS.V_SRC_* views must cover all 14 MANWAHCRM tables`,
  );
}

test('all 6 runnable SAP HANA SQL scripts exist and every ODS.V_SRC_* column 100% matches the real 14-table DDL', () => {
  const realDdl = fs.readFileSync(USER_14_DDL_PATH, 'utf-8');
  const physicalTables = parsePhysical14TableColumns(realDdl);

  assert.deepEqual([...physicalTables.keys()].sort(), EXPECTED_14_MANWAHCRM_TABLES);
  assert.ok(physicalTables.get('CUSTOMERS')?.has('SM'));
  assert.ok(physicalTables.get('INVOICEHEADER')?.has('LOAD_LD_01_'));
  assert.ok(physicalTables.get('INVOICEHEADER')?.has('FRT_'));
  assert.ok(physicalTables.get('INVOICEDETAIL')?.has('DOCUMENTLINENO'));

  for (const fileName of HANA_SQL_FILES) {
    const content = fs.readFileSync(path.join(HANA_SQL_DIR, fileName), 'utf-8');
    assert.ok(content.trim().length > 500, `${fileName} should contain complete runnable SQL`);
  }

  // Strictly validate EVERY column in 01_ODS_AdapterViews_And_ConfigTables.sql AND 03_数仓建表DDL与帆软宽表查询SQL交付包.md
  const step01Sql = fs.readFileSync(
    path.join(HANA_SQL_DIR, '01_ODS_AdapterViews_And_ConfigTables.sql'),
    'utf-8',
  );
  validateOdsAdapterViewsAgainstDdl(step01Sql, physicalTables, '01_ODS_AdapterViews_And_ConfigTables.sql');

  const ddlDoc = fs.readFileSync(
    path.join(ROOT, '02_DBA架构师/03_数仓建表DDL与帆软宽表查询SQL交付包.md'),
    'utf-8',
  );
  validateOdsAdapterViewsAgainstDdl(ddlDoc, physicalTables, '03_数仓建表DDL与帆软宽表查询SQL交付包.md');

  // Verify Step 03 procedures include LOAD_TIME dedup, SMI+FFI product load, and audit logging
  const step03Sql = fs.readFileSync(
    path.join(HANA_SQL_DIR, '03_DW_Functions_And_ETL_Procedures.sql'),
    'utf-8',
  );
  assert.match(step03Sql, /ORDER BY LOAD_TIME DESC/);
  assert.match(step03Sql, /SP_LOAD_DIM_PRODUCT/);
  assert.match(step03Sql, /SP_RUN_DAILY_ETL/);
  assert.match(step03Sql, /ETL_AUDIT_LOG/);
});

