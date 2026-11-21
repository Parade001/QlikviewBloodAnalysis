import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Database,
  Download,
  FileCode2,
  ShieldCheck,
} from 'lucide-react';
import { CPT_ARTIFACTS, type CptArtifact } from '../utils/cptCatalog';
import { MANWAHCRM_READY_TABLES } from '../utils/migrationData';

interface CptPackageCenterProps {
  onOpenDeliverable: (docId: string) => void;
}

function triggerFileDownload(fileName: string, content: string) {
  const blob = new Blob([content], { type: 'application/xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function CptPackageCenter({ onOpenDeliverable }: CptPackageCenterProps) {
  const [selectedId, setSelectedId] = useState<string>(CPT_ARTIFACTS[1].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadedId, setDownloadedId] = useState<string | null>(null);

  const activeFile: CptArtifact = useMemo(
    () => CPT_ARTIFACTS.find((a) => a.id === selectedId) ?? CPT_ARTIFACTS[0],
    [selectedId],
  );

  const lineCount = useMemo(() => activeFile.content.split('\n').length, [activeFile.content]);
  const byteSizeKb = useMemo(
    () => (new TextEncoder().encode(activeFile.content).length / 1024).toFixed(1),
    [activeFile.content],
  );

  const handleCopy = async (artifact: CptArtifact) => {
    try {
      await navigator.clipboard.writeText(artifact.content);
      setCopiedId(artifact.id);
      setTimeout(() => setCopiedId((curr) => (curr === artifact.id ? null : curr)), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownload = (artifact: CptArtifact) => {
    triggerFileDownload(artifact.fileName, artifact.content);
    setDownloadedId(artifact.id);
    setTimeout(() => setDownloadedId((curr) => (curr === artifact.id ? null : curr)), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Top Overview Strip */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-200 pb-4 mb-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              帆软（FineReport）CPT 报表工程包与空白 HANA 连接模板
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              完整生成 6 套可直接导入帆软设计器的 <code className="font-mono text-slate-800">.cpt</code> 模板与 1 份空白 SAP HANA 连接配置，底层已全面对接 Java 后端在 <code className="font-mono text-slate-800">MANWAHCRM</code> 建好的 14 张源表。
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <button
              type="button"
              onClick={() => onOpenDeliverable('dev-03')}
              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
            >
              阅读 5 分钟部署填入指南
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenDeliverable('dba-03')}
              className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
            >
              查看 MANWAHCRM 适配 DDL
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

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

          <div>
            <div className="text-xs font-medium text-slate-500">查询与权限防护</div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900">
              100% 强制校验
            </div>
            <div className="mt-1 text-xs text-slate-500">
              单引号转义 · 白名单 CASE · $fine_username
            </div>
          </div>
        </div>
      </section>

      {/* Main Split Inspector: Left File Selector + Right XML Viewer & Metadata */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left File List (4 cols) */}
        <div className="lg:col-span-4 rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">
              帆软工程包文件清单 ({CPT_ARTIFACTS.length})
            </span>
            <span className="text-[11px] text-slate-500 font-mono">SM_FFI/</span>
          </div>
          <div className="divide-y divide-slate-100">
            {CPT_ARTIFACTS.map((item) => {
              const isSelected = item.id === activeFile.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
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

        {/* Right File Detail & XML Inspector (8 cols) */}
        <div className="lg:col-span-8 space-y-5 min-w-0">
          {/* Artifact Metadata Card */}
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-slate-200 pb-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                  <FileCode2 className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                  <span className="truncate">{activeFile.repoPath}</span>
                </div>
                <h2 className="mt-1.5 text-base font-bold text-slate-900">
                  {activeFile.title}
                </h2>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(activeFile)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  {copiedId === activeFile.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedId === activeFile.id ? '已复制 XML' : '复制 XML'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload(activeFile)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  {downloadedId === activeFile.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  {downloadedId === activeFile.id ? '已触发下载' : `下载 .${activeFile.fileKind}`}
                </button>
              </div>
            </div>

            {/* Structured Specs Grid */}
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                  <Database className="h-3.5 w-3.5 text-blue-700" />
                  绑定数据源与 HANA 对象
                </div>
                <div className="font-mono text-slate-900">{activeFile.datasource}</div>
                <div className="text-slate-600 font-mono leading-relaxed">
                  {activeFile.hanaObjects.join(' · ')}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="font-semibold text-slate-700">内置参数与控件</div>
                <div className="font-mono text-slate-600 leading-relaxed">
                  {activeFile.parameters.join(' · ')}
                </div>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
              <div>
                <div className="font-semibold text-slate-700 mb-1.5">核心公式与模板设计</div>
                <ul className="space-y-1 text-slate-600 list-disc pl-4">
                  {activeFile.keyFormulas.map((formula) => (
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
                  {activeFile.safeguards.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Complete XML Source Viewer (Safe React Text Node) */}
          <div className="rounded-lg border border-slate-200 bg-slate-950 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-2.5 text-xs">
              <span className="font-mono font-medium text-slate-200 truncate">
                {activeFile.fileName}
              </span>
              <span className="font-mono text-slate-400 tabular-nums shrink-0">
                {lineCount} 行 · {byteSizeKb} KB
              </span>
            </div>
            <pre className="max-h-[540px] overflow-auto p-4 text-xs leading-relaxed text-slate-100 font-mono">
              <code>{activeFile.content}</code>
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
