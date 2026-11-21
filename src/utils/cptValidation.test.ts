import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MANWAHCRM_READY_TABLES } from './migrationData.ts';

const ROOT = process.cwd();
const CPT_DIR = path.join(ROOT, '03_高级程序员', '帆软CPT报表工程包');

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
  assert.match(xml, /DS_SM_FFI_HANA/);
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

    if (fileName === '06_MasterData_Entry.cpt') {
      assert.match(xml, /DS_SM_FFI_HANA_WRITE/, `${fileName} must use dedicated write datasource`);
      assert.match(xml, /schema="ODS"\s+name="EXCEL_FISCAL_CALENDAR"/);
      assert.match(xml, /schema="ODS"\s+name="EXCEL_SALES_MANAGERS_REPS"/);
    } else {
      assert.match(xml, /DS_SM_FFI_HANA/, `${fileName} must bind read-only DS_SM_FFI_HANA`);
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
});
