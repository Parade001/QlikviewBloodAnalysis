---
name: "code-view"
description: >-
  强制代码与文档变更审核（Code Review）技能。在每次提交（Git Commit）或代码/SQL/文档交付前，
  强制比对当前版本与上一版本的全量差异，按风险域归类并生成结构化人工二次审核记录，
  写入项目根目录 `审核差异.md` 供项目经理、DBA 与架构师二次复核签字。
---

# Code-View 变更审核与强制差异留痕规范

本 Skill 安装于项目根目录 `/skills/code-view/`，用于约束 **AI Agent** 与 **人类工程师** 的每一次代码、SQL、报表模板或架构文档变更，确保所有修改在合并或交付前均有可追溯的 **版本对比差异记录（`/审核差异.md`）** 供人工二次审核。

---

## 一、强制执行铁律（Mandatory Rules）

1. **零绕过原则**：任何涉及仓库文件的新增、修改或删除操作，在完成交付或执行 `git commit` 前，**必须** 运行 `code-view` 差异记录脚本，将本次变更与上一版本的差异写入根目录 `审核差异.md`。
2. **禁止覆盖历史记录**：`审核差异.md` 采用 **时间倒序追加（最新记录置顶）** 模式，严禁删除或篡改历史审核记录及人工签字意见。
3. **高危变更红线标注**：脚本与 Agent 必须自动识别并高亮以下四类高危变更域，供人工重点复核：
   - **数据库 / SQL 脚本域**（`*.sql`、`02_DBA架构师/**`）：核查是否误改生产可执行基线、是否存在主键冲突、分区截断或全表 `TRUNCATE` 风险。
   - **帆软报表模板域**（`*.cpt`、`*datasource.xml`）：核查是否泄漏明文密码、是否绕过 `ADS.V_FR_AUTH_USER_SCOPE` 行级权限过滤。
   - **核心迁移文档域**（`README*.md`、`01_项目经理/**`、`04_数据分析师/**`）：核查指标口径、黄金对账数字、表名/列名与底层 SQL 实表的一致性。
   - **前端交付门户域**（`src/**`、`package.json`、`index.html`）：核查构建编译与静态类型检查通过，无断链或失效交互。
4. **人工二次审核闭环**：每条差异记录必须包含标准的 `[ ] 待审核 / [x] 审核通过 / [ ] 驳回修改` 复核勾选框、审核人及审核日期占位栏。

---

## 二、标准执行命令

### 1. 一键安装 Git 强制钩子（首次克隆仓库后执行一次）

```bash
npm run code-view:install-hooks
# 或直接执行：
node skills/code-view/scripts/install-git-hooks.mjs
```

安装后会将仓库 `core.hooksPath` 指向 `.githooks/`。此后每次执行 `git commit` 时，`.githooks/pre-commit` 会自动触发：
1. 采集本次暂存区（Staged）相对上一版本（`HEAD`）的全部文件变更与核心 Diff；
2. 自动向根目录 `审核差异.md` 顶部写入本次版本差异条目；
3. 自动将更新后的 `审核差异.md` 纳入本次提交（`git add 审核差异.md`），保证每次提交与审核差异原子同步。

### 2. 手动触发 / Agent 交付前强制生成差异记录

```bash
# 标准工作区 / 快照比对模式（兼容 Git 仓库与无 .git 沙箱环境）
npm run code-view:record -- --title "本次变更主题" --author "AI Agent / 开发者"

# 仅校验当前是否已写入最新审核差异（适用于 CI 门禁）
node skills/code-view/scripts/record-review-diff.mjs --mode=check
```

---

## 三、AI Agent 协作工作流（每次交付必做清单）

当 AI Agent 在本仓库完成任意代码、SQL 或文档修改后，**在向用户汇报完成前必须按序执行以下 4 步**：

1. **自检变更边界**：确认未触碰用户明确要求只读/冻结的文件（例如未获批时不得改动现行 `00~05*.sql` 生产基线）。
2. **执行差异落盘**：运行 `node skills/code-view/scripts/record-review-diff.mjs --title "<简明变更主题>" --notes "<核心背景与评审关注点>"`。
3. **核验 `审核差异.md`**：确认最新一条审核条目包含准确的变更文件清单、增删行数统计、高危风险提示与核心代码/文档 Diff 摘要。
4. **在交付总结中显式提醒人工复核**：告知用户已更新根目录 `审核差异.md`，列出需要人工二次审核的关键决策点。

---

## 四、目录结构说明

```text
/
├── 审核差异.md                                   # 强制写入的版本差异人工复核台账
├── .githooks/
│   └── pre-commit                                # Git 提交前强制触发器
└── skills/
    └── code-view/
        ├── SKILL.md                              # 本 Skill 规范文档
        └── scripts/
            ├── record-review-diff.mjs            # 零依赖 Node.js 差异采集与写入脚本
            └── install-git-hooks.mjs             # 跨平台 Git 钩子一键安装脚本
```
