#!/usr/bin/env node
/**
 * Cross-platform installer for code-view Git Hooks (.githooks/pre-commit).
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT_DIR = process.cwd();
const HOOKS_DIR = path.join(ROOT_DIR, '.githooks');
const PRE_COMMIT = path.join(HOOKS_DIR, 'pre-commit');

function ensureExecutable(filePath) {
  if (fs.existsSync(filePath)) {
    try {
      fs.chmodSync(filePath, 0o755);
    } catch {
      // Windows filesystems may ignore POSIX chmod
    }
  }
}

function main() {
  if (!fs.existsSync(PRE_COMMIT)) {
    console.error('[code-view] ERROR: 未找到 .githooks/pre-commit，请确认根目录文件完整。');
    process.exit(1);
  }

  ensureExecutable(PRE_COMMIT);

  try {
    execFileSync('git', ['rev-parse', '--is-inside-work-tree'], {
      cwd: ROOT_DIR,
      stdio: 'ignore',
    });
  } catch {
    console.log(
      '[code-view] 当前目录尚未初始化为 Git 仓库（未检测到 .git）。待执行 `git init` 或克隆至 Git 仓库后，重新运行 `npm run code-view:install-hooks` 即可激活提交拦截钩子。',
    );
    return;
  }

  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });

  console.log('[code-view] 成功启用 Git 钩子目录: core.hooksPath = .githooks');
  console.log('[code-view] 后续每次 git commit 将自动比对上一版本并强制写入根目录 审核差异.md。');
}

main();
