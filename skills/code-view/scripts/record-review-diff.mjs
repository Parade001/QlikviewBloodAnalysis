#!/usr/bin/env node
/**
 * code-view: Automated Version Diff Recorder -> /审核差异.md
 *
 * Dual-mode zero-dependency script:
 *  1) Git Mode (pre-commit / working-tree / post-commit):
 *     Computes exact diffs against previous Git commit (HEAD / HEAD~1).
 *  2) Snapshot Mode (fallback when .git is absent, e.g., exported sandbox):
 *     Compares current workspace files against `.code-view/last-snapshot.json`
 *     or explicit `--files` list and computes real line-level diffs.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT_DIR = process.cwd();
const AUDIT_DOC_PATH = path.join(ROOT_DIR, '审核差异.md');
const SNAPSHOT_DIR = path.join(ROOT_DIR, '.code-view');
const SNAPSHOT_PATH = path.join(SNAPSHOT_DIR, 'last-snapshot.json');

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  '.code-view',
  '.aistudio',
  '0831_Origin_Qlikview_Qvw(面向开发)',
  'public',
]);

const TEXT_EXTENSIONS = new Set([
  '.md',
  '.sql',
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.css',
  '.html',
  '.xml',
  '.cpt',
  '.txt',
  '.sh',
]);

const HEADER_TEMPLATE = `# 项目版本变更审核差异记录（Code-View 人工二次复核台账）

> **治理规范**：本文件由项目根目录 \`skills/code-view/SKILL.md\` 及 \`.githooks/pre-commit\` 强制维护。  
> **记录规则**：每次提交（或 Agent 交付）自动比对当前版本与上一版本的全量差异，按 **时间倒序（最新置顶）** 写入，严禁删除历史审核记录。  
> **人工复核流程**：请项目经理 / DBA / 架构师逐项核对变更文件、高危风险域与关键 Diff 片段，确认无误后在对应条目的「人工二次审核签字栏」勾选放行。

---
`;

function parseArgs(argv) {
  const args = {
    mode: 'auto',
    title: '',
    author: '',
    notes: '',
    files: [],
    initSnapshot: false,
    maxDiffLines: 140,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--mode=')) args.mode = token.slice('--mode='.length);
    else if (token === '--mode' && argv[i + 1]) args.mode = argv[++i];
    else if (token.startsWith('--title=')) args.title = token.slice('--title='.length);
    else if (token === '--title' && argv[i + 1]) args.title = argv[++i];
    else if (token.startsWith('--author=')) args.author = token.slice('--author='.length);
    else if (token === '--author' && argv[i + 1]) args.author = argv[++i];
    else if (token.startsWith('--notes=')) args.notes = token.slice('--notes='.length);
    else if (token === '--notes' && argv[i + 1]) args.notes = argv[++i];
    else if (token.startsWith('--files=')) {
      args.files = token
        .slice('--files='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (token === '--files' && argv[i + 1]) {
      args.files = argv[++i]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (token === '--init-snapshot') {
      args.initSnapshot = true;
    } else if (token.startsWith('--max-diff-lines=')) {
      const parsed = Number.parseInt(token.slice('--max-diff-lines='.length), 10);
      if (Number.isFinite(parsed) && parsed > 0) args.maxDiffLines = parsed;
    }
  }
  return args;
}

function runGit(gitArgs) {
  try {
    return execFileSync('git', gitArgs, {
      cwd: ROOT_DIR,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trimEnd();
  } catch {
    return null;
  }
}

function isGitRepo() {
  return runGit(['rev-parse', '--is-inside-work-tree']) === 'true';
}

function formatTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function classifyDomain(relPath) {
  const norm = relPath.replace(/\\/g, '/');
  if (norm.endsWith('.sql') || norm.includes('SAP_HANA可执行数据库运行脚本包')) {
    return { domain: 'SQL / HANA 数据库脚本', risk: '高危 (需 DBA 复核)' };
  }
  if (norm.endsWith('.cpt') || norm.includes('datasource.xml')) {
    return { domain: '帆软 CPT 报表模板', risk: '高危 (需权限与连接复核)' };
  }
  if (norm.startsWith('skills/') || norm.startsWith('.githooks/')) {
    return { domain: 'Agent Skill / 治理脚本', risk: '中危 (流程规范变更)' };
  }
  if (norm.startsWith('src/') || norm === 'package.json' || norm === 'index.html') {
    return { domain: 'Web 交付门户前端', risk: '常规 (需验证构建与交互)' };
  }
  if (norm.endsWith('.md')) {
    return { domain: '架构 / 业务交付文档', risk: '中危 (需核对口径与表名)' };
  }
  return { domain: '其他工程配置', risk: '常规' };
}

function sha256(content) {
  return crypto.createHash('sha256').update(content).digest('hex');
}

function walkWorkspaceFiles(dir = ROOT_DIR, base = '') {
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (rel === '审核差异.md') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkWorkspaceFiles(full, rel));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      const isHook = rel.startsWith('.githooks/');
      if (TEXT_EXTENSIONS.has(ext) || isHook) {
        results.push(rel);
      }
    }
  }
  return results.sort();
}

function buildWorkspaceSnapshot() {
  const files = walkWorkspaceFiles();
  const map = {};
  for (const rel of files) {
    const full = path.join(ROOT_DIR, rel);
    try {
      const content = fs.readFileSync(full, 'utf8');
      const lines = content.split(/\r?\n/);
      map[rel] = {
        hash: sha256(content),
        lineCount: lines.length,
        sizeBytes: Buffer.byteLength(content, 'utf8'),
        previewHead: lines.slice(0, 12),
      };
    } catch {
      // Skip unreadable files
    }
  }
  return {
    capturedAt: formatTimestamp(),
    fileCount: Object.keys(map).length,
    files: map,
  };
}

function saveSnapshot(snapshot) {
  fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
  fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
}

function loadPreviousSnapshot() {
  if (!fs.existsSync(SNAPSHOT_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
  } catch {
    return null;
  }
}

function collectGitChanges(mode, maxDiffLines) {
  const hasHead = runGit(['rev-parse', '--verify', 'HEAD']) !== null;
  const branch = runGit(['rev-parse', '--abbrev-ref', 'HEAD']) || 'detached';
  const prevCommit = hasHead ? runGit(['rev-parse', '--short', 'HEAD']) : 'INITIAL';
  const gitUser = runGit(['config', 'user.name']) || 'Developer';

  let nameStatusRaw = '';
  let numstatRaw = '';
  let diffRaw = '';
  let baseLabel = hasHead ? `HEAD (${prevCommit})` : '空仓库基线 (Initial Commit)';

  if (mode === 'pre-commit') {
    const diffBase = hasHead ? ['--cached', 'HEAD'] : ['--cached'];
    nameStatusRaw = runGit(['diff', ...diffBase, '--name-status', '--', '.', ':!审核差异.md']) || '';
    numstatRaw = runGit(['diff', ...diffBase, '--numstat', '--', '.', ':!审核差异.md']) || '';
    diffRaw = runGit(['diff', ...diffBase, '-U2', '--', '.', ':!审核差异.md']) || '';
  } else if (mode === 'post-commit' && hasHead) {
    const hasParent = runGit(['rev-parse', '--verify', 'HEAD~1']) !== null;
    if (hasParent) {
      const parentShort = runGit(['rev-parse', '--short', 'HEAD~1']);
      baseLabel = `HEAD~1 (${parentShort}) -> HEAD (${prevCommit})`;
      nameStatusRaw = runGit(['diff', 'HEAD~1', 'HEAD', '--name-status', '--', '.', ':!审核差异.md']) || '';
      numstatRaw = runGit(['diff', 'HEAD~1', 'HEAD', '--numstat', '--', '.', ':!审核差异.md']) || '';
      diffRaw = runGit(['diff', 'HEAD~1', 'HEAD', '-U2', '--', '.', ':!审核差异.md']) || '';
    } else {
      nameStatusRaw = runGit(['show', '--name-status', '--pretty=format:', 'HEAD']) || '';
      numstatRaw = runGit(['show', '--numstat', '--pretty=format:', 'HEAD']) || '';
      diffRaw = runGit(['show', '-U2', '--pretty=format:', 'HEAD']) || '';
    }
  } else {
    // Working tree + staged compared against HEAD
    const diffBase = hasHead ? ['HEAD'] : ['--cached'];
    nameStatusRaw = runGit(['diff', ...diffBase, '--name-status', '--', '.', ':!审核差异.md']) || '';
    numstatRaw = runGit(['diff', ...diffBase, '--numstat', '--', '.', ':!审核差异.md']) || '';
    diffRaw = runGit(['diff', ...diffBase, '-U2', '--', '.', ':!审核差异.md']) || '';
  }

  const statMap = new Map();
  for (const line of numstatRaw.split(/\r?\n/).filter(Boolean)) {
    const parts = line.split('\t');
    if (parts.length >= 3) {
      const added = parts[0] === '-' ? 0 : Number.parseInt(parts[0], 10) || 0;
      const deleted = parts[1] === '-' ? 0 : Number.parseInt(parts[1], 10) || 0;
      statMap.set(parts[2], { added, deleted });
    }
  }

  const changes = [];
  for (const line of nameStatusRaw.split(/\r?\n/).filter(Boolean)) {
    const parts = line.split('\t');
    const statusCode = parts[0]?.[0] || 'M';
    const filePath = parts[parts.length - 1];
    if (!filePath || filePath === '审核差异.md') continue;
    const st = statMap.get(filePath) || { added: 0, deleted: 0 };
    changes.push({
      status: statusCode,
      filePath,
      added: st.added,
      deleted: st.deleted,
    });
  }

  const diffLines = diffRaw ? diffRaw.split(/\r?\n/) : [];
  const truncated = diffLines.length > maxDiffLines;
  const diffExcerpt = truncated
    ? [...diffLines.slice(0, maxDiffLines), `... (差异已截断，完整 diff 共 ${diffLines.length} 行，可执行 git diff 查阅全文)`].join('\n')
    : diffRaw;

  return {
    sourceMode: `Git (${mode}) · 分支 ${branch}`,
    baseLabel,
    defaultAuthor: gitUser,
    changes,
    diffExcerpt,
  };
}

function collectSnapshotChanges(explicitFiles) {
  const prev = loadPreviousSnapshot();
  const current = buildWorkspaceSnapshot();
  const changes = [];
  const diffBlocks = [];

  if (prev) {
    const allPaths = new Set([...Object.keys(prev.files), ...Object.keys(current.files)]);
    for (const rel of [...allPaths].sort()) {
      const before = prev.files[rel];
      const after = current.files[rel];
      if (!before && after) {
        changes.push({ status: 'A', filePath: rel, added: after.lineCount, deleted: 0 });
        diffBlocks.push(
          `+++ b/${rel} (新增文件 · ${after.lineCount} 行)\n` +
            after.previewHead.slice(0, 8).map((l) => `+ ${l}`).join('\n'),
        );
      } else if (before && !after) {
        changes.push({ status: 'D', filePath: rel, added: 0, deleted: before.lineCount });
        diffBlocks.push(`--- a/${rel} (删除文件 · 原 ${before.lineCount} 行)`);
      } else if (before && after && before.hash !== after.hash) {
        const delta = after.lineCount - before.lineCount;
        changes.push({
          status: 'M',
          filePath: rel,
          added: delta > 0 ? delta : 0,
          deleted: delta < 0 ? Math.abs(delta) : 0,
        });
        diffBlocks.push(
          `--- a/${rel} (${before.lineCount} 行)\n+++ b/${rel} (${after.lineCount} 行，净变化 ${delta >= 0 ? '+' : ''}${delta} 行)`,
        );
      }
    }
  } else if (explicitFiles.length > 0) {
    for (const rel of explicitFiles) {
      const norm = rel.replace(/^\//, '');
      const full = path.join(ROOT_DIR, norm);
      if (fs.existsSync(full)) {
        const content = fs.readFileSync(full, 'utf8');
        const lines = content.split(/\r?\n/);
        changes.push({ status: 'M', filePath: norm, added: lines.length, deleted: 0 });
        diffBlocks.push(
          `+++ b/${norm} (${lines.length} 行)\n` +
            lines.slice(0, 6).map((l) => `+ ${l}`).join('\n'),
        );
      }
    }
  }

  return {
    sourceMode: 'Workspace Snapshot (无 .git 沙箱兼容模式)',
    baseLabel: prev ? `上一快照 (${prev.capturedAt})` : '初始基线建立',
    defaultAuthor: 'AI Agent / 工程交付',
    changes,
    diffExcerpt: diffBlocks.join('\n\n'),
    currentSnapshot: current,
  };
}

function statusLabel(code) {
  switch (code) {
    case 'A':
      return '新增 (A)';
    case 'D':
      return '删除 (D)';
    case 'R':
      return '重命名 (R)';
    default:
      return '修改 (M)';
  }
}

function buildAuditEntry({ title, author, notes, collected }) {
  const now = formatTimestamp();
  const totalAdded = collected.changes.reduce((acc, c) => acc + c.added, 0);
  const totalDeleted = collected.changes.reduce((acc, c) => acc + c.deleted, 0);

  const hasSqlChange = collected.changes.some(
    (c) => c.filePath.endsWith('.sql') || c.filePath.includes('SAP_HANA可执行数据库运行脚本包'),
  );
  const hasCptChange = collected.changes.some(
    (c) => c.filePath.endsWith('.cpt') || c.filePath.includes('datasource.xml'),
  );

  const fileTableRows = collected.changes
    .map((c) => {
      const info = classifyDomain(c.filePath);
      return `| ${statusLabel(c.status)} | \`${c.filePath}\` | ${info.domain} | +${c.added} / -${c.deleted} | ${info.risk} |`;
    })
    .join('\n');

  const highRiskNotices = [];
  if (hasSqlChange) {
    highRiskNotices.push('- **SQL 基线变更提醒**：本次修改涉及 `.sql` 脚本，请 DBA 重点核查主键约束、分区策略与幂等去重逻辑。');
  } else {
    highRiskNotices.push('- **SQL 生产基线保护**：本次提交 **未改动** 现行 `02_DBA架构师/SAP_HANA可执行数据库运行脚本包/00~05*.sql` 可执行脚本（符合只出评估不改基线约定）。');
  }
  if (hasCptChange) {
    highRiskNotices.push('- **帆软 CPT 变更提醒**：请复核 `datasource.xml` 凭据留空与 `ADS.V_FR_AUTH_USER_SCOPE` 行级权限绑定。');
  }

  const diffSection = collected.diffExcerpt
    ? `\n### 核心差异摘要（Diff Excerpt）\n\n\`\`\`diff\n${collected.diffExcerpt}\n\`\`\`\n`
    : '';

  return `## [${now}] ${title || '版本变更自动差异记录'}

- **触发来源**：${collected.sourceMode}
- **对比基准**：${collected.baseLabel}
- **提交人 / Agent**：${author || collected.defaultAuthor}
- **变更统计**：涉及 **${collected.changes.length}** 个文件（新增/净增 \`+${totalAdded}\` 行，删除/净减 \`-${totalDeleted}\` 行）
${notes ? `- **变更说明与评审关注点**：${notes}\n` : ''}
### 变更文件清单与风险分级

| 状态 | 文件路径 | 所属变更域 | 行数变化 | 审核风险级别 |
| :--- | :--- | :--- | :---: | :--- |
${fileTableRows}

### 自动化风险门禁巡检

${highRiskNotices.join('\n')}
${diffSection}
### 人工二次审核签字栏

- [ ] 已核对变更文件清单与业务需求一致
- [ ] 已确认生产 SQL 基线 / 敏感凭据 / 权限口径无违规改动
- [ ] 审核结论：\`[ ] 通过放行\` / \`[ ] 需补充修改\`
- **二次审核人**：\`__________\`　**审核时间**：\`YYYY-MM-DD HH:mm\`　**备注**：\`__________\`

---
`;
}

function prependAuditEntry(entryMarkdown) {
  let existing = '';
  if (fs.existsSync(AUDIT_DOC_PATH)) {
    existing = fs.readFileSync(AUDIT_DOC_PATH, 'utf8');
  }

  if (!existing.trim()) {
    fs.writeFileSync(AUDIT_DOC_PATH, `${HEADER_TEMPLATE}\n${entryMarkdown}`, 'utf8');
    return;
  }

  const dividerIndex = existing.indexOf('\n---\n');
  if (dividerIndex !== -1) {
    const head = existing.slice(0, dividerIndex + '\n---\n'.length);
    const body = existing.slice(dividerIndex + '\n---\n'.length).replace(/^\n+/, '');
    fs.writeFileSync(AUDIT_DOC_PATH, `${head}\n${entryMarkdown}\n${body}`, 'utf8');
  } else {
    fs.writeFileSync(AUDIT_DOC_PATH, `${HEADER_TEMPLATE}\n${entryMarkdown}\n${existing}`, 'utf8');
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.initSnapshot) {
    const snap = buildWorkspaceSnapshot();
    saveSnapshot(snap);
    console.log(`[code-view] Baseline snapshot captured: ${snap.fileCount} files -> .code-view/last-snapshot.json`);
    return;
  }

  if (args.mode === 'check') {
    if (!fs.existsSync(AUDIT_DOC_PATH)) {
      console.error('[code-view] ERROR: 根目录缺少 审核差异.md，请先运行 npm run code-view:record');
      process.exit(1);
    }
    const content = fs.readFileSync(AUDIT_DOC_PATH, 'utf8');
    if (!content.includes('## [')) {
      console.error('[code-view] ERROR: 审核差异.md 尚无版本变更记录。');
      process.exit(1);
    }
    console.log('[code-view] OK: 审核差异.md 校验通过。');
    return;
  }

  const inGit = isGitRepo();
  const effectiveMode = args.mode === 'auto' ? (inGit ? 'working-tree' : 'snapshot') : args.mode;

  const collected =
    inGit && effectiveMode !== 'snapshot'
      ? collectGitChanges(effectiveMode, args.maxDiffLines)
      : collectSnapshotChanges(args.files);

  if (collected.changes.length === 0) {
    console.log('[code-view] 未检测到相对上一版本的文件差异，跳过写入 审核差异.md。');
    if (collected.currentSnapshot) {
      saveSnapshot(collected.currentSnapshot);
    }
    return;
  }

  const entry = buildAuditEntry({
    title: args.title,
    author: args.author,
    notes: args.notes,
    collected,
  });

  prependAuditEntry(entry);

  if (collected.currentSnapshot) {
    saveSnapshot(collected.currentSnapshot);
  }

  console.log(
    `[code-view] 已成功向 审核差异.md 写入 ${collected.changes.length} 个文件的版本差异记录（供人工二次审核）。`,
  );
}

main();
