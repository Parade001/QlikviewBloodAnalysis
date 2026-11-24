import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Database,
  Download,
  FileCode2,
  PlayCircle,
  ShieldCheck,
} from 'lucide-react';
import { CPT_ARTIFACTS, type CptArtifact } from '../utils/cptCatalog';
import { SQL_RUNBOOK_ARTIFACTS, type SqlRunbookArtifact } from '../utils/sqlRunbookCatalog';
import { MANWAHCRM_READY_TABLES } from '../utils/migrationData';

export type PackageTab = 'sql' | 'cpt';

interface CptPackageCenterProps {
  initialTab?: PackageTab;
  onTabChange?: (tab: PackageTab) => void;
  onOpenDeliverable: (docId: string) => void;
}

function triggerFileDownload(fileName: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function CptPackageCenter({
  initialTab = 'sql',
  onTabChange,
  onOpenDeliverable,
}: CptPackageCenterProps) {
  const [activeTab, setActiveTab] = useState<PackageTab>(initialTab);
  const [selectedCptId, setSelectedCptId] = useState<string>(CPT_ARTIFACTS[1].id);
  const [selectedSqlId, setSelectedSqlId] = useState<string>(SQL_RUNBOOK_ARTIFACTS[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadedId, setDownloadedId] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const switchTab = (tab: PackageTab) => {
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  const activeCpt: CptArtifact = useMemo(
    () => CPT_ARTIFACTS.find((a) => a.id === selectedCptId) ?? CPT_ARTIFACTS[0],
    [selectedCptId],
  );

  const activeSql: SqlRunbookArtifact = useMemo(
    () => SQL_RUNBOOK_ARTIFACTS.find((a) => a.id === selectedSqlId) ?? SQL_RUNBOOK_ARTIFACTS[0],
    [selectedSqlId],
  );

  const activeContent = activeTab === 'sql' ? activeSql.content : activeCpt.content;
  const activeId = activeTab === 'sql' ? activeSql.id : activeCpt.id;
  const activeFileName = activeTab === 'sql' ? activeSql.fileName : activeCpt.fileName;

  const lineCount = useMemo(() => activeContent.split('\n').length, [activeContent]);
  const byteSizeKb = useMemo(
    () => (new TextEncoder().encode(activeContent).length / 1024).toFixed(1),
    [activeContent],
  );

  const handleCopy = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownload = (id: string, fileName: string, content: string, isSql: boolean) => {
    triggerFileDownload(
      fileName,
      content,
      isSql ? 'text/sql;charset=utf-8' : 'application/xml;charset=utf-8',
    );
    setDownloadedId(id);
    setTimeout(() => setDownloadedId((curr) => (curr === id ? null : curr)), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Top Overview Strip + Clean 2-Tab Package Switcher */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 mb-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {activeTab === 'sql'
                ? 'SAP HANA 可执行数据库运行脚本包（对齐 MANWAHCRM 14 张实表）'
                : '帆软（FineReport）CPT 报表工程包与空白 HANA 连接模板'}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {activeTab === 'sql' ? (
                <>
                  按 <code className="font-mono text-slate-800">00 → 05</code> 顺序提供 6 份开箱可运行的 SAP HANA SQLScript 脚本，100% 逐列对齐 <code className="font-mono text-slate-800">MANWAHCRM</code> 14 张物理表结构（含 <code className="font-mono text-slate-800">LOAD_TIME</code> 防重、三层财年自动引导与 UAT-00~06 验收）。
                </>
              ) : (
                <>
                  完整生成 6 套可直接导入帆软设计器的 <code className="font-mono text-slate-800">.cpt</code> 模板与 1 份空白 SAP HANA 连接配置，底层全面绑定 <code className="font-mono text-slate-800">ADS.V_FR_*</code> 标准宽表。
                </>
              )}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="工程包切换"
            className="inline-flex rounded-lg bg-slate-100 p-1 shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'sql'}
              onClick={() => switchTab('sql')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === 'sql'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PlayCircle className="h-3.5 w-3.5 shrink-0" />
              HANA 运行脚本 (6 SQL)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'cpt'}
              onClick={() => switchTab('cpt')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === 'cpt'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5 shrink-0" />
              帆软 CPT 包 (6 CPT + 1 XML)
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        {activeTab === 'sql' ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <div className="border-r-0 sm:border-r border-slate-200 pr-0 sm:pr-5">
              <div className="text-xs font-medium text-slate-500">按序可执行脚本</div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                00 → 05 (6 SQL)
              </div>
              <div className="mt-1 text-xs text-slate-500">
                支持 HANA Database Explorer 与 hdbsql 批跑
              </div>
            </div>

            <div className="border-r-0 lg:border-r border-slate-200 pr-0 lg:pr-5">
              <div className="text-xs font-medium text-slate-500">精确对齐实表</div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-blue-700 tabular-nums whitespace-nowrap">
                {MANWAHCRM_READY_TABLES.length} 张 MANWAHCRM
              </div>
              <div className="mt-1 text-xs text-slate-500">
                已修正 SM / DOCUMENT / LOAD_LD_01_ / FRT_
              </div>
            </div>

            <div className="border-r-0 sm:border-r border-slate-200 pr-0 sm:pr-5">
              <div className="text-xs font-medium text-slate-500">幂等与防重保障</div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-700">
                LOAD_TIME 去重
              </div>
              <div className="mt-1 text-xs text-slate-500">
                按最新批次去重 · 未结订单自动截取最新快照
              </div>
            </div>

            <div className="flex flex-col justify-between">
              <div>
                <div className="text-xs font-medium text-slate-500">日常增量调度入口</div>
                <div className="mt-1.5 font-mono text-base font-bold text-slate-900 truncate">
                  DW.SP_RUN_DAILY_ETL
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenDeliverable('dba-04')}
                className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
              >
                阅读完整运行操作手册
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <div className="border-r-0 sm:border-r border-slate-200 pr-0 sm:pr-5">
              <div className="text-xs font-medium text-slate-500">已生成工程文件</div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                6 CPT + 1 XML
              </div>
              <div className="mt-1 text-xs text-slate-500">
                覆盖 M1–M6 全部业务页签与主数据填报
              </div>
            </div>

            <div className="border-r-0 lg:border-r border-slate-200 pr-0 lg:pr-5">
              <div className="text-xs font-medium text-slate-500">对接 SAP HANA 贴源表</div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-blue-700 tabular-nums whitespace-nowrap">
                {MANWAHCRM_READY_TABLES.length} 张源表
              </div>
              <div className="mt-1 text-xs text-slate-500">
                MANWAHCRM 已建 · ODS.V_SRC_* 零拷贝适配
              </div>
            </div>

            <div className="border-r-0 sm:border-r border-slate-200 pr-0 sm:pr-5">
              <div className="text-xs font-medium text-slate-500">HANA 连接凭据状态</div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-700">
                空白留空模板
              </div>
              <div className="mt-1 text-xs text-slate-500">
                url / user / password 均为 &quot;&quot;，部署时填入
              </div>
            </div>

            <div className="flex flex-col justify-between">
              <div>
                <div className="text-xs font-medium text-slate-500">查询与权限防护</div>
                <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900">
                  100% 强制校验
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenDeliverable('dev-03')}
                className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
              >
                阅读 5 分钟部署填入指南
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      {activeTab === 'sql' && (
        <section className="rounded-lg border border-amber-200 bg-amber-50/70 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-amber-950 leading-relaxed">
            <span className="font-semibold">生产 SQL 基线保护中：</span>
            现行 <code className="font-mono text-amber-900">00~05*.sql</code> 保持 14 表可执行基线未作改动。针对最新补齐的 3 份 P0 Excel（已检出{' '}
            <code className="font-mono text-amber-900">FFI-510/SMI-238</code> 重复主键、FY2026 财年切换与{' '}
            <code className="font-mono text-amber-900">Q1/FQ1</code> 格式冲突），已形成 14→17 表双轨兼容改造草案待评审。
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => onOpenDeliverable('readme-p0-strategy')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900 hover:text-amber-700 whitespace-nowrap"
            >
              查看双轨改造评估
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenDeliverable('code-view-audit')}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-950 whitespace-nowrap"
            >
              查看审核差异
            </button>
          </div>
        </section>
      )}

      {/* Main Split Inspector: Left File Selector + Right Source Viewer & Metadata */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left File List (4 cols) */}
        <div className="lg:col-span-4 rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">
              {activeTab === 'sql'
                ? `SAP HANA 按序执行脚本 (${SQL_RUNBOOK_ARTIFACTS.length})`
                : `帆软工程包文件清单 (${CPT_ARTIFACTS.length})`}
            </span>
            <span className="text-[11px] text-slate-500 font-mono">
              {activeTab === 'sql' ? 'HANA_SQL/' : 'SM_FFI/'}
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {activeTab === 'sql'
              ? SQL_RUNBOOK_ARTIFACTS.map((item) => {
                  const isSelected = item.id === activeSql.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedSqlId(item.id)}
                      className={`w-full px-4 py-3.5 text-left transition-colors ${
                        isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] font-mono font-semibold ${
                            isSelected ? 'text-blue-700' : 'text-slate-500'
                          }`}
                        >
                          {item.stepCode} · {item.phase}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          {item.estimatedTime}
                        </span>
                      </div>
                      <div
                        className={`mt-1 text-xs font-mono truncate ${
                          isSelected ? 'font-semibold text-slate-900' : 'text-slate-800'
                        }`}
                      >
                        {item.fileName}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 line-clamp-1">
                        {item.title}
                      </div>
                    </button>
                  );
                })
              : CPT_ARTIFACTS.map((item) => {
                  const isSelected = item.id === activeCpt.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedCptId(item.id)}
                      className={`w-full px-4 py-3.5 text-left transition-colors ${
                        isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] font-mono font-semibold ${
                            isSelected ? 'text-blue-700' : 'text-slate-500'
                          }`}
                        >
                          {item.moduleCode}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400 uppercase">
                          .{item.fileKind}
                        </span>
                      </div>
                      <div
                        className={`mt-1 text-xs font-mono truncate ${
                          isSelected ? 'font-semibold text-slate-900' : 'text-slate-800'
                        }`}
                      >
                        {item.fileName}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 line-clamp-1">
                        {item.title}
                      </div>
                    </button>
                  );
                })}
          </div>
        </div>

        {/* Right File Detail & Source Inspector (8 cols) */}
        <div className="lg:col-span-8 space-y-5 min-w-0">
          {/* Artifact Metadata Card */}
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-slate-200 pb-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                  <FileCode2 className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                  <span className="truncate">
                    {activeTab === 'sql' ? activeSql.repoPath : activeCpt.repoPath}
                  </span>
                </div>
                <h2 className="mt-1.5 text-base font-bold text-slate-900">
                  {activeTab === 'sql' ? activeSql.title : activeCpt.title}
                </h2>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(activeId, activeContent)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  {copiedId === activeId ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedId === activeId
                    ? activeTab === 'sql'
                      ? '已复制 SQL'
                      : '已复制 XML'
                    : activeTab === 'sql'
                      ? '复制 SQL'
                      : '复制 XML'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleDownload(activeId, activeFileName, activeContent, activeTab === 'sql')
                  }
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  {downloadedId === activeId ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  {downloadedId === activeId
                    ? '已触发下载'
                    : activeTab === 'sql'
                      ? '下载 .sql'
                      : `下载 .${activeCpt.fileKind}`}
                </button>
              </div>
            </div>

            {activeTab === 'sql' ? (
              <>
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                      <Database className="h-3.5 w-3.5 text-blue-700" />
                      本步创建 / 操作的数据库对象
                    </div>
                    <div className="text-slate-700 font-mono leading-relaxed">
                      {activeSql.objectsCreated.join(' · ')}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-700">幂等性与预计耗时</div>
                    <div className="text-slate-700">
                      {activeSql.idempotency}（预计耗时：{activeSql.estimatedTime}）
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
                  <div>
                    <div className="font-semibold text-slate-700 mb-1.5">核心设计要点</div>
                    <ul className="space-y-1 text-slate-600 list-disc pl-4">
                      {activeSql.keyHighlights.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 font-semibold text-slate-700 mb-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                      执行完毕核验标准
                    </div>
                    <ul className="space-y-1 text-slate-600 list-disc pl-4">
                      {activeSql.verificationChecks.map((check) => (
                        <li key={check}>{check}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                      <Database className="h-3.5 w-3.5 text-blue-700" />
                      绑定数据源与 HANA 对象
                    </div>
                    <div className="font-mono text-slate-900">{activeCpt.datasource}</div>
                    <div className="text-slate-600 font-mono leading-relaxed">
                      {activeCpt.hanaObjects.join(' · ')}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-700">内置参数与控件</div>
                    <div className="font-mono text-slate-600 leading-relaxed">
                      {activeCpt.parameters.join(' · ')}
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
                  <div>
                    <div className="font-semibold text-slate-700 mb-1.5">核心公式与模板设计</div>
                    <ul className="space-y-1 text-slate-600 list-disc pl-4">
                      {activeCpt.keyFormulas.map((formula) => (
                        <li key={formula}>{formula}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 font-semibold text-slate-700 mb-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                      数据准确与安全防护要点
                    </div>
                    <ul className="space-y-1 text-slate-600 list-disc pl-4">
                      {activeCpt.safeguards.map((note) => (
                        <li key={note}>{note}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Complete Source Viewer (Safe React Text Node) */}
          <div className="rounded-lg border border-slate-200 bg-slate-950 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-2.5 text-xs">
              <span className="font-mono font-medium text-slate-200 truncate">
                {activeFileName}
              </span>
              <span className="font-mono text-slate-400 tabular-nums shrink-0">
                {lineCount} 行 · {byteSizeKb} KB
              </span>
            </div>
            <pre className="max-h-[540px] overflow-auto p-4 text-xs leading-relaxed text-slate-100 font-mono">
              <code>{activeContent}</code>
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
