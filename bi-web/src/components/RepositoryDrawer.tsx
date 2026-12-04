import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  BookmarkMinus,
  BookmarkPlus,
  Check,
  Copy,
  FolderArchive,
  LayoutGrid,
  Link2,
  Mail,
  Pin,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import type { BookmarkDto, ObjectNoteDto } from '../bi-core/types';
import { useBiI18n } from '../bi-core/I18nContext';

interface RepositoryDrawerProps {
  open: boolean;
  bookmarks: BookmarkDto[];
  savedLayoutSheetIds: string[];
  notes: ObjectNoteDto[];
  detachedPanelKeys: string[];
  currentUsername: string;
  canEditMasterData: boolean;
  onApplyBookmark: (bm: BookmarkDto) => void;
  onDeleteBookmark: (bookmarkId: string) => void;
  onCopyBookmarkLink: (bm: BookmarkDto) => void;
  onAttachAllPanels: () => void;
  onOpenAddBookmark: () => void;
  onClose: () => void;
}

export const RepositoryDrawer: React.FC<RepositoryDrawerProps> = ({
  open,
  bookmarks,
  savedLayoutSheetIds,
  notes,
  detachedPanelKeys,
  currentUsername,
  canEditMasterData,
  onApplyBookmark,
  onDeleteBookmark,
  onCopyBookmarkLink,
  onAttachAllPanels,
  onOpenAddBookmark,
  onClose,
}) => {
  const { tx } = useBiI18n();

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
      aria-label="Workspace Repository"
      data-testid="repository-drawer"
      className="fixed inset-0 z-[10010] flex justify-end bg-slate-900/35"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-slate-300 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <FolderArchive className="h-4 w-4 text-blue-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              {tx('Repository · 个人/团队工作区资源库', 'Repository · Workspace Assets')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx('关闭', 'Close')}
            className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          {/* Bookmarks Section */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <Bookmark className="h-3.5 w-3.5 text-amber-600" />
                {tx(`已保存书签 (${bookmarks.length})`, `Saved Bookmarks (${bookmarks.length})`)}
              </div>
              <button
                type="button"
                onClick={onOpenAddBookmark}
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <BookmarkPlus className="h-3 w-3" />
                {tx('新建书签', 'New Bookmark')}
              </button>
            </div>
            {bookmarks.length === 0 ? (
              <div className="rounded border border-dashed border-slate-200 py-5 text-center text-slate-400">
                {tx('暂无书签', 'No bookmarks yet')}
              </div>
            ) : (
              <div className="space-y-2">
                {bookmarks.map((bm) => {
                  const canDelete = bm.username === currentUsername || canEditMasterData;
                  return (
                    <div
                      key={bm.bookmarkId}
                      className="rounded-md border border-slate-200 bg-slate-50/50 p-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-900">{bm.name}</div>
                          <div className="mt-0.5 text-[10.5px] text-slate-500">
                            {bm.isShared
                              ? tx('团队共享', 'Team Shared')
                              : tx('个人书签', 'Personal')}{' '}
                            · {bm.username}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onApplyBookmark(bm);
                              onClose();
                            }}
                            className="rounded bg-blue-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-blue-700"
                          >
                            {tx('应用', 'Apply')}
                          </button>
                          <button
                            type="button"
                            onClick={() => onCopyBookmarkLink(bm)}
                            className="rounded border border-slate-300 bg-white p-1 text-slate-600 hover:bg-slate-100"
                            title={tx('复制直达链接', 'Copy direct link')}
                          >
                            <Link2 className="h-3 w-3" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => onDeleteBookmark(bm.bookmarkId)}
                              className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                              title={tx('删除书签', 'Delete bookmark')}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Detached Panels */}
          <section className="border-t border-slate-100 pt-4">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <Pin className="h-3.5 w-3.5 text-amber-600" />
                {tx(
                  `当前已冻结对比卡片 (${detachedPanelKeys.length})`,
                  `Detached Comparison Cards (${detachedPanelKeys.length})`,
                )}
              </div>
              {detachedPanelKeys.length > 0 && (
                <button
                  type="button"
                  onClick={onAttachAllPanels}
                  className="text-[11px] font-medium text-blue-700 hover:underline"
                >
                  {tx('全部恢复联动 (Attach All)', 'Attach All')}
                </button>
              )}
            </div>
            {detachedPanelKeys.length === 0 ? (
              <div className="text-[11px] text-slate-500">
                {tx(
                  '暂无冻结卡片。在任意报表卡片内右键选择「Detach」可冻结当前快照并排对比。',
                  'No detached cards. Right-click any report card and choose "Detach" to freeze its snapshot for comparison.',
                )}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {detachedPanelKeys.map((key) => (
                  <span
                    key={key}
                    className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] text-amber-800"
                  >
                    {key}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Saved Layouts & Notes Summary */}
          <section className="border-t border-slate-100 pt-4">
            <div className="mb-2 flex items-center gap-1.5 font-semibold text-slate-800">
              <LayoutGrid className="h-3.5 w-3.5 text-slate-600" />
              {tx(
                `已保存画布布局 (${savedLayoutSheetIds.length})`,
                `Saved Canvas Layouts (${savedLayoutSheetIds.length})`,
              )}
            </div>
            {savedLayoutSheetIds.length === 0 ? (
              <div className="text-[11px] text-slate-500">
                {tx(
                  '所有工作表当前均使用默认网格排版。',
                  'All sheets are currently using default layouts.',
                )}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {savedLayoutSheetIds.map((sid) => (
                  <span
                    key={sid}
                    className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700"
                  >
                    {sid}
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="border-t border-slate-100 pt-4">
            <div className="mb-2 flex items-center gap-1.5 font-semibold text-slate-800">
              <StickyNote className="h-3.5 w-3.5 text-emerald-600" />
              {tx(`工作区协同批注 (${notes.length})`, `Workspace Notes (${notes.length})`)}
            </div>
            <div className="space-y-1.5">
              {notes.slice(0, 6).map((note) => (
                <div
                  key={note.noteId}
                  className="rounded border border-slate-200 bg-slate-50/70 px-2.5 py-2"
                >
                  <div className="flex items-center justify-between text-[10.5px] text-slate-500">
                    <span className="font-mono">
                      {note.sheetId} / {note.panelId}
                    </span>
                    <span>{note.authorDisplayName ?? note.author}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-slate-700">{note.content}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

interface BookmarkActionModalProps {
  mode: 'add' | 'remove' | 'mail-link' | null;
  bookmarks: BookmarkDto[];
  currentUsername: string;
  canEditMasterData: boolean;
  mailLinkInfo: { bookmarkName: string; url: string } | null;
  onCreateBookmark: (name: string, isShared: boolean) => Promise<void>;
  onDeleteBookmark: (bookmarkId: string) => Promise<void>;
  onClose: () => void;
}

export const BookmarkActionModal: React.FC<BookmarkActionModalProps> = ({
  mode,
  bookmarks,
  currentUsername,
  canEditMasterData,
  mailLinkInfo,
  onCreateBookmark,
  onDeleteBookmark,
  onClose,
}) => {
  const { tx } = useBiI18n();
  const [name, setName] = useState('');
  const [isShared, setIsShared] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!mode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, onClose]);

  if (!mode) return null;

  const deletableBookmarks = bookmarks.filter(
    (b) => b.username === currentUsername || canEditMasterData,
  );

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onCreateBookmark(name.trim(), isShared);
      setName('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!mailLinkInfo) return;
    try {
      await navigator.clipboard.writeText(mailLinkInfo.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const mailtoHref = mailLinkInfo
    ? `mailto:?subject=${encodeURIComponent(
        `SMI & FFI BI Bookmark: ${mailLinkInfo.bookmarkName}`,
      )}&body=${encodeURIComponent(
        tx(
          `请点击以下直达链接查看当前筛选视角：\n\n${mailLinkInfo.url}`,
          `Open this direct link to restore the shared BI filter snapshot:\n\n${mailLinkInfo.url}`,
        ),
      )}`
    : undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid={`bookmark-modal-${mode}`}
      className="fixed inset-0 z-[10010] flex items-center justify-center bg-slate-900/45 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-lg border border-slate-300 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            {mode === 'add' && <BookmarkPlus className="h-4 w-4 text-blue-700" />}
            {mode === 'remove' && <BookmarkMinus className="h-4 w-4 text-rose-700" />}
            {mode === 'mail-link' && <Mail className="h-4 w-4 text-emerald-700" />}
            <h3 className="text-sm font-semibold text-slate-900">
              {mode === 'add'
                ? tx('Add Bookmark · 保存当前筛选为书签', 'Add Bookmark')
                : mode === 'remove'
                  ? tx('Remove Bookmark · 删除书签', 'Remove Bookmark')
                  : tx('Mail with Bookmark as a Link · 书签直达链接', 'Share Bookmark Link')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx('关闭', 'Close')}
            className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {mode === 'add' && (
          <form onSubmit={handleAddSubmit} className="space-y-4 p-5 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-700">
                {tx('书签名称', 'Bookmark Name')}
              </label>
              <input
                type="text"
                autoFocus
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tx(
                  '例如：2026 Q4 FFI Leather 重点客户',
                  'e.g. 2026 Q4 FFI Leather Key Accounts',
                )}
                className="w-full rounded border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
              />
            </div>
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={isShared}
                onChange={(e) => setIsShared(e.target.checked)}
                className="rounded border-slate-300"
              />
              {tx(
                '设为团队共享书签（同事也可通过链接打开）',
                'Share with team (colleagues can open via link)',
              )}
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-50"
              >
                {tx('取消', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={saving || !name.trim()}
                className="rounded bg-blue-700 px-3.5 py-1.5 font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {saving ? tx('保存中...', 'Saving...') : tx('保存书签', 'Save Bookmark')}
              </button>
            </div>
          </form>
        )}

        {mode === 'remove' && (
          <div className="max-h-[60vh] overflow-y-auto p-5 text-xs">
            {deletableBookmarks.length === 0 ? (
              <div className="py-6 text-center text-slate-500">
                {tx('当前没有可删除的书签', 'No deletable bookmarks available')}
              </div>
            ) : (
              <div className="space-y-2">
                {deletableBookmarks.map((bm) => (
                  <div
                    key={bm.bookmarkId}
                    className="flex items-center justify-between gap-2 rounded border border-slate-200 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-slate-800">{bm.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {bm.isShared ? tx('共享', 'Shared') : tx('个人', 'Personal')} · {bm.username}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteBookmark(bm.bookmarkId)}
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3 w-3" />
                      {tx('删除', 'Delete')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {mode === 'mail-link' && mailLinkInfo && (
          <div className="space-y-4 p-5 text-xs">
            <p className="text-slate-600">
              {tx(
                '已为当前筛选视角生成持久化书签 ',
                'Created persistent bookmark ',
              )}
              <strong>{mailLinkInfo.bookmarkName}</strong>
              {tx(
                '，同事点击以下链接后将自动还原全部筛选条件：',
                '. Anyone with the link below will automatically restore all active filters:',
              )}
            </p>
            <div className="rounded border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] break-all text-slate-800">
              {mailLinkInfo.url}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    {tx('已复制链接', 'Link Copied')}
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    {tx('复制直达链接', 'Copy Direct Link')}
                  </>
                )}
              </button>
              {mailtoHref && (
                <a
                  href={mailtoHref}
                  className="inline-flex items-center gap-1.5 rounded bg-emerald-700 px-3.5 py-1.5 font-medium text-white hover:bg-emerald-800"
                >
                  <Mail className="h-3.5 w-3.5" />
                  {tx('唤起邮件客户端发送', 'Open in Email Client')}
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
