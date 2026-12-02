import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Eraser,
  Lock,
  Palette,
  Plus,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import type {
  BiSkin,
  BiUserProfile,
  BookmarkDto,
  PersonaOption,
} from '../bi-core/types';

interface TopToolbarProps {
  canBack: boolean;
  canForward: boolean;
  hasLocked: boolean;
  skin: BiSkin;
  user: BiUserProfile | null;
  personas: PersonaOption[];
  bookmarks: BookmarkDto[];
  onClear: () => void;
  onBack: () => void;
  onForward: () => void;
  onLockAll: () => void;
  onUnlockAll: () => void;
  onToggleSkin: () => void;
  onSwitchPersona: (username: string) => void;
  onApplyBookmark: (bm: BookmarkDto) => void;
  onCreateBookmark: (name: string, isShared: boolean) => Promise<void>;
  onDeleteBookmark: (bookmarkId: string) => Promise<void>;
  onOpenDocsPortal?: () => void;
}

export function TopToolbar({
  canBack,
  canForward,
  hasLocked,
  skin,
  user,
  personas,
  bookmarks,
  onClear,
  onBack,
  onForward,
  onLockAll,
  onUnlockAll,
  onToggleSkin,
  onSwitchPersona,
  onApplyBookmark,
  onCreateBookmark,
  onDeleteBookmark,
  onOpenDocsPortal,
}: TopToolbarProps) {
  const [bookmarkOpen, setBookmarkOpen] = useState(false);
  const [newBmName, setNewBmName] = useState('');
  const [newBmShared, setNewBmShared] = useState(false);
  const [savingBm, setSavingBm] = useState(false);

  const handleSaveBookmark = async () => {
    const trimmed = newBmName.trim();
    if (!trimmed) return;
    setSavingBm(true);
    try {
      await onCreateBookmark(trimmed, newBmShared);
      setNewBmName('');
      setNewBmShared(false);
      setBookmarkOpen(false);
    } finally {
      setSavingBm(false);
    }
  };

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 border-b border-slate-300 px-3 py-1.5 text-xs text-slate-800">
      {/* Left: QlikView core navigation actions */}
      <div className="flex items-center gap-1 flex-wrap">
        <button
          type="button"
          onClick={onClear}
          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-800 hover:bg-white hover:shadow-xs border border-transparent hover:border-slate-300 transition-colors whitespace-nowrap shrink-0"
          title="清除全部未锁定筛选 (Clear)"
        >
          <Eraser className="h-3.5 w-3.5 text-slate-600" />
          Clear
        </button>

        <button
          type="button"
          onClick={onBack}
          disabled={!canBack}
          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-800 hover:bg-white border border-transparent hover:border-slate-300 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0"
          title="后退上一步筛选 (Back)"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        <button
          type="button"
          onClick={onForward}
          disabled={!canForward}
          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-800 hover:bg-white border border-transparent hover:border-slate-300 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0"
          title="前进下一步筛选 (Forward)"
        >
          <ArrowRight className="h-3.5 w-3.5" />
          Forward
        </button>

        <span className="mx-1 h-4 w-px bg-slate-300" aria-hidden="true" />

        <button
          type="button"
          onClick={onLockAll}
          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-800 hover:bg-white border border-transparent hover:border-slate-300 transition-colors whitespace-nowrap shrink-0"
          title="锁定当前全部筛选 (Lock)"
        >
          <Lock className="h-3.5 w-3.5 text-amber-700" />
          Lock
        </button>

        <button
          type="button"
          onClick={onUnlockAll}
          disabled={!hasLocked}
          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-800 hover:bg-white border border-transparent hover:border-slate-300 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0"
          title="解除全部锁定 (Unlock)"
        >
          <Unlock className="h-3.5 w-3.5 text-slate-600" />
          Unlock
        </button>

        <span className="mx-1 h-4 w-px bg-slate-300" aria-hidden="true" />

        {/* Bookmark popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setBookmarkOpen((prev) => !prev)}
            aria-expanded={bookmarkOpen}
            className="inline-flex items-center gap-1.5 rounded bg-white border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Bookmark className="h-3.5 w-3.5 text-blue-700" />
            Bookmarks ({bookmarks.length})
          </button>

          {bookmarkOpen && (
            <div className="absolute left-0 top-full z-40 mt-1 w-80 rounded border border-slate-300 bg-white p-3 shadow-lg">
              <div className="text-xs font-semibold text-slate-900 mb-2">
                已保存筛选书签 (WEB_BI.USER_BOOKMARK)
              </div>
              <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded mb-2.5">
                {bookmarks.length === 0 ? (
                  <div className="p-2.5 text-slate-500">暂无书签</div>
                ) : (
                  bookmarks.map((bm) => (
                    <div
                      key={bm.bookmarkId}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 hover:bg-slate-50"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onApplyBookmark(bm);
                          setBookmarkOpen(false);
                        }}
                        className="flex-1 text-left text-xs font-medium text-slate-800 hover:text-blue-700 truncate"
                      >
                        {bm.name}
                        {bm.isShared && (
                          <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                            · Shared
                          </span>
                        )}
                      </button>
                      {(bm.username === user?.username || user?.canEditMasterData) && (
                        <button
                          type="button"
                          onClick={() => void onDeleteBookmark(bm.bookmarkId)}
                          aria-label={`Delete bookmark ${bm.name}`}
                          className="p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-2">
                <label className="block text-[11px] font-medium text-slate-600" htmlFor="new-bm-name">
                  保存当前筛选为新书签
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="new-bm-name"
                    type="text"
                    value={newBmName}
                    onChange={(e) => setNewBmName(e.target.value)}
                    placeholder="输入书签名称..."
                    className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingBm || !newBmName.trim()}
                    onClick={() => void handleSaveBookmark()}
                    className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3 w-3" />
                    Save
                  </button>
                </div>
                {user?.canEditMasterData && (
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-600">
                    <input
                      type="checkbox"
                      checked={newBmShared}
                      onChange={(e) => setNewBmShared(e.target.checked)}
                    />
                    设为全员共享书签 (IS_SHARED = 1)
                  </label>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Skin switcher, RBAC Role selector, Docs Portal link */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={onToggleSkin}
          className="inline-flex items-center gap-1.5 rounded bg-white border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          title="切换界面皮肤（经典红白 vs 现代商务浅色）"
        >
          <Palette className="h-3.5 w-3.5 text-slate-600" />
          {skin === 'classic-red' ? '经典红白' : '现代商务'}
        </button>

        {personas.length > 0 && user && (
          <div className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-slate-600 shrink-0" />
            <label htmlFor="rbac-persona-select" className="sr-only">
              切换行级权限与成本脱敏视角
            </label>
            <select
              id="rbac-persona-select"
              value={user.username}
              onChange={(e) => onSwitchPersona(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              {personas.map((p) => (
                <option key={p.username} value={p.username}>
                  {p.roleTitle} · {p.canViewCost ? '含Cost' : '零Cost脱敏'}
                </option>
              ))}
            </select>
          </div>
        )}

        {onOpenDocsPortal && (
          <button
            type="button"
            onClick={onOpenDocsPortal}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <BookOpen className="h-3.5 w-3.5 text-slate-600" />
            交付架构文档
          </button>
        )}
      </div>
    </header>
  );
}
