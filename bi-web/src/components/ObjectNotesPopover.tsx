import React, { useEffect, useState } from 'react';
import { MessageSquarePlus, Play, StickyNote, Trash2, X } from 'lucide-react';
import type { FilterSnapshot, ObjectNoteDto } from '../bi-core/types';
import { useBiI18n } from '../bi-core/I18nContext';
import { formatDateTimeForLocale } from '../bi-core/i18n';

interface ObjectNotesPopoverProps {
  target: {
    sheetId: string;
    panelId: string;
    panelTitle: string;
    initialMode: 'view' | 'add';
  } | null;
  notes: ObjectNoteDto[];
  currentUsername: string;
  canEditMasterData: boolean;
  onCreateNote: (payload: {
    sheetId: string;
    panelId: string;
    content: string;
    attachCurrentFilter: boolean;
    isShared: boolean;
  }) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onReplaySnapshot: (snapshot: FilterSnapshot, label: string) => void;
  onClose: () => void;
}

export const ObjectNotesPopover: React.FC<ObjectNotesPopoverProps> = ({
  target,
  notes,
  currentUsername,
  canEditMasterData,
  onCreateNote,
  onDeleteNote,
  onReplaySnapshot,
  onClose,
}) => {
  const { locale, tx } = useBiI18n();
  const [content, setContent] = useState('');
  const [attachCurrentFilter, setAttachCurrentFilter] = useState(true);
  const [isShared, setIsShared] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  if (!target) return null;

  const panelNotes = notes.filter(
    (n) => n.sheetId === target.sheetId && n.panelId === target.panelId,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setSubmitting(true);
    try {
      await onCreateNote({
        sheetId: target.sheetId,
        panelId: target.panelId,
        content: content.trim(),
        attachCurrentFilter,
        isShared,
      });
      setContent('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Object Notes"
      data-testid="object-notes-modal"
      className="fixed inset-0 z-[10010] flex items-center justify-center bg-slate-900/45 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-amber-50/70 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <StickyNote className="h-4 w-4 text-amber-700" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Notes · {target.panelTitle}
              </h3>
              <p className="text-[11px] text-slate-500">
                {tx(
                  `对象标识：${target.sheetId} / ${target.panelId} · 共 ${panelNotes.length} 条批注`,
                  `Object: ${target.sheetId} / ${target.panelId} · ${panelNotes.length} note(s)`,
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx('关闭', 'Close')}
            className="rounded p-1 text-slate-500 hover:bg-amber-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Existing Notes List */}
        <div className="flex-1 space-y-2.5 overflow-y-auto p-4 text-xs">
          {panelNotes.length === 0 ? (
            <div className="rounded-md border border-dashed border-slate-200 bg-slate-50 py-6 text-center text-slate-500">
              {tx(
                '当前图表暂无协同批注，可在下方添加第一条分析备注。',
                'No collaborative notes yet for this object. Add the first analytical note below.',
              )}
            </div>
          ) : (
            panelNotes.map((note) => {
              const canDelete = note.author === currentUsername || canEditMasterData;
              return (
                <div
                  key={note.noteId}
                  className="rounded-md border border-amber-200/80 bg-amber-50/35 p-3"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-800">
                      {note.authorDisplayName ?? note.author}
                    </span>
                    <div className="flex items-center gap-2">
                      <span>{note.isShared ? tx('共享', 'Shared') : tx('私密', 'Private')}</span>
                      <span className="font-mono">
                        {formatDateTimeForLocale(note.createdAt, locale)}
                      </span>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void onDeleteNote(note.noteId)}
                          className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                          title={tx('删除批注', 'Delete note')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-slate-800">
                    {note.content}
                  </p>
                  {note.stateJson && (
                    <div className="mt-2 flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          onReplaySnapshot(
                            note.stateJson!,
                            tx(`批注视角 (${target.panelTitle})`, `Note View (${target.panelTitle})`),
                          );
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                      >
                        <Play className="h-3 w-3" />
                        {tx('回放批注时的筛选视角', 'Replay attached filter snapshot')}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Add Note Form */}
        <form onSubmit={handleSubmit} className="border-t border-slate-200 bg-slate-50 p-4 text-xs">
          <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-700">
            <MessageSquarePlus className="h-3.5 w-3.5 text-blue-700" />
            {tx('添加新批注', 'Add New Note')}
          </div>
          <textarea
            rows={3}
            autoFocus={target.initialMode === 'add'}
            required
            maxLength={2000}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={tx(
              '输入业务洞察、异常核查结论或待跟进事项...',
              'Enter business insights, anomaly findings, or follow-up items...',
            )}
            className="w-full rounded border border-slate-300 bg-white p-2 text-xs focus:border-blue-500 focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 text-[11px] text-slate-600">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={attachCurrentFilter}
                  onChange={(e) => setAttachCurrentFilter(e.target.checked)}
                />
                {tx('附带当前筛选快照', 'Attach current filter snapshot')}
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={isShared}
                  onChange={(e) => setIsShared(e.target.checked)}
                />
                {tx('团队共享', 'Share with team')}
              </label>
            </div>
            <button
              type="submit"
              disabled={submitting || !content.trim()}
              className="rounded bg-blue-700 px-3.5 py-1.5 font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? tx('提交中...', 'Saving...') : tx('保存批注', 'Save Note')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
