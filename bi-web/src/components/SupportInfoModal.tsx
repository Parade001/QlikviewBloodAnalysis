import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Filter,
  Grid,
  Info,
  Layers,
  Lock,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Unlock,
  X,
} from 'lucide-react';
import type { BiSkin, BootstrapPayload, DimensionKey } from '../bi-core/types';
import type { ActiveSelectionEntry } from '../bi-core/selectionStore';

interface SupportInfoModalProps {
  open: boolean;
  bootstrap: BootstrapPayload | null;
  salesRowCount: number;
  openOrdersRowCount: number;
  detachedCount: number;
  notesCount: number;
  activeSheet: string;
  onClose: () => void;
}

export const SupportInfoModal: React.FC<SupportInfoModalProps> = ({
  open,
  bootstrap,
  salesRowCount,
  openOrdersRowCount,
  detachedCount,
  notesCount,
  activeSheet,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !bootstrap) return null;

  const diagPayload = {
    application: 'SMI & FFI Dual-Company Sales Analytics BI v3.0',
    activeSheet,
    user: bootstrap.user.username,
    role: bootstrap.user.roleTitle,
    scope: `${bootstrap.user.scopeType} (${bootstrap.user.scopeValue})`,
    permissions: {
      canViewCost: bootstrap.user.canViewCost,
      canExportRaw: bootstrap.user.canExportRaw,
      canEditMasterData: bootstrap.user.canEditMasterData,
    },
    engineMode: bootstrap.hanaStatus.mode,
    hanaVerified: bootstrap.hanaStatus.verified ?? false,
    hanaLatencyMs: bootstrap.hanaStatus.latencyMs ?? null,
    snapshotOrigin: bootstrap.snapshotStatus?.dataOrigin ?? bootstrap.hanaStatus.mode,
    batchId: bootstrap.batchId,
    etlDate: bootstrap.etlDate,
    sliceWindowYears: bootstrap.sliceWindowYears,
    loadedSliceRows: {
      salesLines3Y: salesRowCount,
      openOrders: openOrdersRowCount,
    },
    workspace: {
      bookmarks: bootstrap.bookmarks.length,
      notes: notesCount,
      detachedPanels: detachedCount,
    },
    generatedAt: new Date().toISOString(),
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(diagPayload, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Document Support Information"
      data-testid="support-info-modal"
      className="fixed inset-0 z-[10010] flex items-center justify-center bg-slate-900/45 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-lg border border-slate-300 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 text-blue-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              Document Support Information · 系统与文档诊断信息
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
            aria-label="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-4 overflow-y-auto p-5 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3">
              <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-700">
                <Database className="h-3.5 w-3.5 text-blue-600" />
                数据引擎与水印 (HANA / Snapshot)
              </div>
              <dl className="space-y-1 text-slate-600 tabular-nums">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">运行模式</dt>
                  <dd className="font-mono font-medium text-slate-900">
                    {bootstrap.hanaStatus.mode === 'hana' ? 'SAP HANA Live' : 'Preview Mirror'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">ETL 批次号</dt>
                  <dd className="font-mono text-slate-900">{bootstrap.batchId}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">数据同步时间</dt>
                  <dd className="font-mono text-slate-900">{bootstrap.etlDate}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">本地切片窗口</dt>
                  <dd className="font-mono text-slate-900">
                    {bootstrap.sliceWindowYears.join(' / ')}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3">
              <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-700">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                当前用户与行/列权限 (RBAC)
              </div>
              <dl className="space-y-1 text-slate-600">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">登录账号</dt>
                  <dd className="font-mono font-medium text-slate-900">{bootstrap.user.username}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">角色身份</dt>
                  <dd className="truncate text-slate-900">{bootstrap.user.displayName}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">可见公司范围</dt>
                  <dd className="font-mono text-slate-900">
                    {bootstrap.user.allowedCompanies.join(', ')}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">成本与毛利权限</dt>
                  <dd
                    className={`font-medium ${
                      bootstrap.user.canViewCost ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {bootstrap.user.canViewCost ? '已授权可见' : '后端物理裁剪'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="rounded-md border border-slate-200 p-3">
            <div className="mb-2 font-semibold text-slate-700">当前会话内存与工作区指标</div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 tabular-nums">
              <div>
                <div className="text-[11px] text-slate-500">近 3 年销售切片</div>
                <div className="font-mono text-base font-bold text-slate-900">
                  {salesRowCount.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">在手订单快照</div>
                <div className="font-mono text-base font-bold text-slate-900">
                  {openOrdersRowCount.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">协作批注数</div>
                <div className="font-mono text-base font-bold text-slate-900">{notesCount}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">已冻结卡片</div>
                <div className="font-mono text-base font-bold text-slate-900">{detachedCount}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
          <span className="text-[11px] text-slate-500">
            如遇指标差异或连接问题，可复制诊断 JSON 发给 IT / DBA 支持团队
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  已复制诊断信息
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  复制诊断 JSON
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              关闭
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface SheetPropertiesModalProps {
  open: boolean;
  sheetMeta: {
    sheetId: string;
    sheetTitle: string;
    locked: boolean;
    gridSnap: boolean;
    onToggleLock: () => void;
    onToggleGridSnap: () => void;
    onResetLayout: () => void;
    onCascadeLayout: () => void;
  } | null;
  skin: BiSkin;
  onChangeSkin: (skin: BiSkin) => void;
  onClose: () => void;
}

export const SheetPropertiesModal: React.FC<SheetPropertiesModalProps> = ({
  open,
  sheetMeta,
  skin,
  onChangeSkin,
  onClose,
}) => {
  const [localLocked, setLocalLocked] = useState(sheetMeta?.locked ?? false);
  const [localGridSnap, setLocalGridSnap] = useState(sheetMeta?.gridSnap ?? true);

  useEffect(() => {
    if (sheetMeta) {
      setLocalLocked(sheetMeta.locked);
      setLocalGridSnap(sheetMeta.gridSnap);
    }
  }, [sheetMeta]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !sheetMeta) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sheet Properties"
      data-testid="sheet-properties-modal"
      className="fixed inset-0 z-[10010] flex items-center justify-center bg-slate-900/45 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-lg border border-slate-300 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-slate-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              Sheet Properties · {sheetMeta.sheetTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          <div>
            <div className="mb-1.5 font-semibold text-slate-700">视觉主题皮肤</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeSkin('classic-red')}
                className={`rounded-md border px-3 py-2 text-left transition-colors ${
                  skin === 'classic-red'
                    ? 'border-[#b91c1c] bg-red-50 text-[#991b1b]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="font-semibold">Classic Qlik Red</div>
                <div className="text-[11px] opacity-80">高密度红头经典风格</div>
              </button>
              <button
                type="button"
                onClick={() => onChangeSkin('modern-slate')}
                className={`rounded-md border px-3 py-2 text-left transition-colors ${
                  skin === 'modern-slate'
                    ? 'border-slate-800 bg-slate-100 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="font-semibold">Modern Slate</div>
                <div className="text-[11px] opacity-80">现代灰蓝极简风格</div>
              </button>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="font-semibold text-slate-700">自由画布交互设置</div>
            <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2">
              <div>
                <div className="font-medium text-slate-800">锁定卡片布局</div>
                <div className="text-[11px] text-slate-500">防止误拖拽与误拉伸报表卡片</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLocalLocked((prev) => !prev);
                  sheetMeta.onToggleLock();
                }}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                  localLocked
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {localLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                {localLocked ? '已锁定' : '自由中'}
              </button>
            </div>

            <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2">
              <div>
                <div className="font-medium text-slate-800">8px 网格对齐吸附</div>
                <div className="text-[11px] text-slate-500">拖拽与缩放时自动贴齐 8px 基准网格</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLocalGridSnap((prev) => !prev);
                  sheetMeta.onToggleGridSnap();
                }}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                  localGridSnap
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Grid className="h-3 w-3" />
                {localGridSnap ? '已开启' : '已关闭'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => {
                sheetMeta.onCascadeLayout();
                onClose();
              }}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Layers className="h-3.5 w-3.5" />
              一键层叠视图
            </button>
            <button
              type="button"
              onClick={() => {
                sheetMeta.onResetLayout();
                onClose();
              }}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              恢复默认排版
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface SelectionsQuickViewModalProps {
  open: boolean;
  entries: ActiveSelectionEntry[];
  hasClearState: boolean;
  onToggleLock: (dim: DimensionKey) => void;
  onClearDim: (dim: DimensionKey) => void;
  onClearUnlocked: () => void;
  onClearAll: () => void;
  onJumpToSelectionsTab: () => void;
  onClose: () => void;
}

export const SelectionsQuickViewModal: React.FC<SelectionsQuickViewModalProps> = ({
  open,
  entries,
  hasClearState,
  onToggleLock,
  onClearDim,
  onClearUnlocked,
  onClearAll,
  onJumpToSelectionsTab,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Current Selections"
      data-testid="selections-quick-modal"
      className="fixed inset-0 z-[10010] flex items-center justify-center bg-slate-900/45 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-lg border border-slate-300 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-emerald-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              Current Selections ({entries.length})
            </h3>
            {hasClearState && (
              <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                已设 Clear State 基准
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-4">
          {entries.length === 0 ? (
            <div className="rounded-md border border-dashed border-slate-200 bg-slate-50 py-8 text-center text-xs text-slate-500">
              当前未激活任何筛选条件（全量视野）
            </div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
              {entries.map((entry) => (
                <div
                  key={entry.dim}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800">{entry.label}</div>
                    <div
                      className={`truncate ${
                        entry.isExcluded ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {entry.displayValue}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onToggleLock(entry.dim)}
                      className={`rounded border px-2 py-1 text-[11px] ${
                        entry.isLocked
                          ? 'border-amber-300 bg-amber-50 text-amber-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                      title={entry.isLocked ? '点击解锁' : '点击锁定'}
                    >
                      {entry.isLocked ? '已锁' : '锁定'}
                    </button>
                    <button
                      type="button"
                      disabled={entry.isLocked}
                      onClick={() => onClearDim(entry.dim)}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"
                    >
                      清除
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
          <button
            type="button"
            onClick={() => {
              onJumpToSelectionsTab();
              onClose();
            }}
            className="text-xs font-medium text-blue-700 hover:underline"
          >
            前往 Selections 全量筛选页 →
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClearUnlocked}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={onClearAll}
              className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
            >
              Clear All
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
