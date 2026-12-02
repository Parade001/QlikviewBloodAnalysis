import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileCode2,
  FileText,
  Layers,
  Map as MapIcon,
  Menu,
  Scale,
  Search,
  X,
} from 'lucide-react';
import { DELIVERABLE_CATALOG, ROLES, type RoleId } from './utils/migrationData';
import { DELIVERABLE_CONTENT } from './utils/docLoader';
import { filterDeliverables } from './utils/docSearch';
import { MarkdownViewer } from './components/MarkdownViewer';
import { AuditWorkbench } from './components/AuditWorkbench';
import { SchemaMapGallery } from './components/SchemaMapGallery';
import { CptPackageCenter, type PackageTab } from './components/CptPackageCenter';
import { BiApp } from '../bi-web/src/BiApp';

type WorkspaceMode = 'docs' | 'cpt' | 'audit' | 'maps';

export function App() {
  const [surface, setSurface] = useState<'bi' | 'portal'>('bi');
  const [mode, setMode] = useState<WorkspaceMode>('docs');
  const [packageTab, setPackageTab] = useState<PackageTab>('sql');
  const [activeDocId, setActiveDocId] = useState<string>('readme-overview');
  const [roleFilter, setRoleFilter] = useState<RoleId | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [copiedFullDoc, setCopiedFullDoc] = useState<boolean>(false);

  const filteredDocs = useMemo(
    () => filterDeliverables(DELIVERABLE_CATALOG, DELIVERABLE_CONTENT, searchQuery, roleFilter),
    [searchQuery, roleFilter],
  );

  const activeMeta =
    DELIVERABLE_CATALOG.find((d) => d.id === activeDocId) ?? DELIVERABLE_CATALOG[0];
  const activeContent = DELIVERABLE_CONTENT[activeMeta.id] ?? '';

  const groupedByRole = useMemo(() => {
    return ROLES.map((role) => ({
      ...role,
      docs: filteredDocs.filter((d) => d.roleId === role.id),
    })).filter((g) => g.docs.length > 0);
  }, [filteredDocs]);

  const handleSelectDoc = (docId: string) => {
    setActiveDocId(docId);
    setMode('docs');
    setMobileNavOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCopyFullDoc = async () => {
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopiedFullDoc(true);
      setTimeout(() => setCopiedFullDoc(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      {/* Sidebar Header */}
      <div className="px-4 pt-4 pb-3 border-b border-slate-200">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-bold text-slate-900 tracking-tight">
            SMI &amp; FFI 迁移交付门户
          </div>
          <button
            type="button"
            onClick={() => setSurface('bi')}
            className="rounded bg-slate-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            返回 Web BI
          </button>
        </div>
        <div className="mt-1 text-xs text-slate-500">
          QlikView 平替至 SAP HANA + 帆软
        </div>

        {/* Workspace Switcher (2x2 clean grid) */}
        <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('docs');
              setMobileNavOpen(false);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
              mode === 'docs'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="h-3.5 w-3.5 shrink-0" />
            四角色文档
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('cpt');
              setMobileNavOpen(false);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
              mode === 'cpt'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileCode2 className="h-3.5 w-3.5 shrink-0" />
            SQL / CPT包
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('audit');
              setMobileNavOpen(false);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
              mode === 'audit'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Scale className="h-3.5 w-3.5 shrink-0" />
            黄金对账
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('maps');
              setMobileNavOpen(false);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
              mode === 'maps'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5 shrink-0" />
            原始图谱
          </button>
        </div>

        {/* Search Input */}
        <div className="mt-3 relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (mode !== 'docs') setMode('docs');
            }}
            placeholder="全文检索 SQL / 表名 / 字段..."
            aria-label="全文检索交付文档"
            className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
        </div>

        {/* Role Quick Filter */}
        <div className="mt-2.5 grid grid-cols-5 gap-1">
          <button
            type="button"
            onClick={() => setRoleFilter('all')}
            className={`rounded px-1 py-1 text-[11px] font-medium whitespace-nowrap text-center transition-colors ${
              roleFilter === 'all'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            全部
          </button>
          {(
            [
              { id: 'pm', short: 'PM' },
              { id: 'dba', short: 'DBA' },
              { id: 'dev', short: '开发' },
              { id: 'analyst', short: '分析' },
            ] as const
          ).map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setRoleFilter(r.id);
                setMode('docs');
              }}
              className={`rounded px-1 py-1 text-[11px] font-medium whitespace-nowrap text-center transition-colors ${
                roleFilter === r.id
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {r.short}
            </button>
          ))}
        </div>
      </div>

      {/* Role Document Tree */}
      <nav aria-label="四角色交付文档导航" className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        {groupedByRole.length === 0 ? (
          <div className="px-2 py-8 text-center">
            <p className="text-xs font-medium text-slate-700">未匹配到包含 "{searchQuery}" 的文档</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setRoleFilter('all');
              }}
              className="mt-2 text-xs font-medium text-blue-700 hover:text-blue-900"
            >
              重置筛选条件
            </button>
          </div>
        ) : (
          groupedByRole.map((group) => (
            <div key={group.id}>
              <div className="px-2 mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-500">
                <span>{group.label}</span>
                <span className="font-normal text-slate-400">{group.docs.length}</span>
              </div>
              <div className="space-y-0.5">
                {group.docs.map((doc) => {
                  const isActive = mode === 'docs' && activeDocId === doc.id;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => handleSelectDoc(doc.id)}
                      className={`w-full rounded-md px-2.5 py-2 text-left transition-colors ${
                        isActive
                          ? 'bg-blue-50 text-blue-800 font-semibold'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <div className="text-xs leading-snug truncate">{doc.shortTitle}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-normal text-slate-500">
                        <span>{doc.highlightTag}</span>
                        {doc.diagramCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{doc.diagramCount} 图</span>
                          </>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </nav>

      {/* Quiet Footer */}
      <div className="border-t border-slate-200 px-4 py-2.5 text-[11px] text-slate-500">
        14表实表 · 6份SQL · 6套CPT · 15文档
      </div>
    </div>
  );

  if (surface === 'bi') {
    return <BiApp onOpenDocsPortal={() => setSurface('portal')} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Fixed Sidebar (280px) */}
      <aside className="hidden lg:block w-[280px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-50 w-72 max-w-[85vw] h-full">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="关闭侧边导航"
              className="absolute right-3 top-3 z-10 rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Strict Top Bar: Breadcrumbs Left + Concise Quick Links Center + Single Primary Action Right */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-slate-200 bg-white/95 backdrop-blur px-5 lg:px-8 h-14">
          {/* Zone 1: Breadcrumb */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="打开导航菜单"
              className="lg:hidden rounded-md p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
              <Layers className="h-4 w-4 text-blue-700 shrink-0" />
              <span className="font-semibold text-slate-900 whitespace-nowrap">
                {mode === 'docs'
                  ? activeMeta.roleLabel
                  : mode === 'cpt'
                    ? packageTab === 'sql'
                      ? '02 DBA 架构师 · SAP HANA 运行脚本包'
                      : '03 高级程序员 · 帆软 CPT 工程包'
                    : mode === 'audit'
                      ? '数据分析师 · 黄金对账基准'
                      : '原始 QlikView 物理血缘图谱'}
              </span>
              {mode === 'docs' && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="truncate text-slate-600">{activeMeta.shortTitle}</span>
                </>
              )}
            </div>
          </div>

          {/* Zone 2: Clean Single-Line Quick Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-600">
            <button
              type="button"
              onClick={() => handleSelectDoc('readme-p0-strategy')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                mode === 'docs' && activeDocId === 'readme-p0-strategy'
                  ? 'text-blue-700 font-semibold'
                  : ''
              }`}
            >
              加载策略评估
            </button>
            <button
              type="button"
              onClick={() => {
                setPackageTab('sql');
                setMode('cpt');
              }}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                mode === 'cpt' && packageTab === 'sql' ? 'text-blue-700 font-semibold' : ''
              }`}
            >
              HANA运行脚本
            </button>
            <button
              type="button"
              onClick={() => {
                setPackageTab('cpt');
                setMode('cpt');
              }}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                mode === 'cpt' && packageTab === 'cpt' ? 'text-blue-700 font-semibold' : ''
              }`}
            >
              CPT报表包
            </button>
            <button
              type="button"
              onClick={() => setMode('audit')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                mode === 'audit' ? 'text-blue-700 font-semibold' : ''
              }`}
            >
              黄金对账台
            </button>
            <button
              type="button"
              onClick={() => handleSelectDoc('code-view-audit')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                mode === 'docs' && activeDocId === 'code-view-audit'
                  ? 'text-blue-700 font-semibold'
                  : ''
              }`}
            >
              审核差异
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            {mode === 'docs' ? (
              <button
                type="button"
                onClick={handleCopyFullDoc}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                {copiedFullDoc ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedFullDoc ? '已复制全文' : '复制当前文档'}
              </button>
            ) : mode === 'cpt' ? (
              <button
                type="button"
                onClick={() => handleSelectDoc(packageTab === 'sql' ? 'dba-04' : 'dev-03')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                {packageTab === 'sql' ? '打开运行操作手册' : '打开部署指南'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPackageTab('sql');
                  setMode('cpt');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                查看 HANA 运行脚本
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-5 py-6 lg:px-8 lg:py-8">
          {mode === 'docs' && (
            <MarkdownViewer
              meta={activeMeta}
              content={activeContent}
              onNavigateDoc={handleSelectDoc}
            />
          )}
          {mode === 'cpt' && (
            <CptPackageCenter
              initialTab={packageTab}
              onTabChange={setPackageTab}
              onOpenDeliverable={handleSelectDoc}
            />
          )}
          {mode === 'audit' && <AuditWorkbench onOpenDeliverable={handleSelectDoc} />}
          {mode === 'maps' && <SchemaMapGallery />}
        </main>
      </div>
    </div>
  );
}

export default App;
