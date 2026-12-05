import { memo, startTransition, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Info, Loader2, X } from 'lucide-react';
import type {
  BiSkin,
  BiTabId,
  BookmarkDto,
  BootstrapPayload,
  CanvasContextBridge,
  DimensionKey,
  FilterSnapshot,
  ObjectNoteDto,
  OpenOrderSliceRow,
  PersonaOption,
  SalesLineSliceRow,
  SalesSubView,
  SelectValueOptions,
  SelectionState,
} from './bi-core/types';
import type { CanvasLayoutMap } from './bi-core/canvasLayoutEngine';
import {
  applyBookmarkSnapshot,
  clearAllIncludingLocked,
  clearAllUnlocked,
  clearDimension,
  createInitialSelectionState,
  cyclePeriodDimension,
  extractSnapshot,
  getActiveSelectionEntries,
  goBackSelection,
  goForwardSelection,
  hydrateClearState,
  lockAllActiveSelections,
  resetClearState,
  setActiveSheet,
  setActiveSubView,
  setClearState,
  setCompanySelection,
  setDimensionExclusion,
  toggleDimensionValue,
  toggleLockDimension,
  unlockAllSelections,
  type HierarchyReconciler,
} from './bi-core/selectionStore';
import {
  computeLocalAssociativeMap,
  detectConflictingDimensions,
  filterOpenOrdersSlice,
  filterSalesSlice,
  reconcileSelectionHierarchy,
} from './bi-core/associativeEngine';
import { biApi } from './bi-core/apiClient';
import { BiI18nProvider, useBiI18n } from './bi-core/I18nContext';
import { getSheetTabLabel } from './bi-core/i18n';
import { TopToolbar } from './components/TopToolbar';
import { SheetTabBar } from './components/SheetTabBar';
import { useLeftFilterPanels } from './components/LeftFilterRail';
import {
  SelectionsQuickViewModal,
  SheetPropertiesModal,
  SupportInfoModal,
} from './components/SupportInfoModal';
import { BookmarkActionModal, RepositoryDrawer } from './components/RepositoryDrawer';
import { ObjectNotesPopover } from './components/ObjectNotesPopover';
import { HowToView } from './views/HowToView';
import { SelectionsView } from './views/SelectionsView';
import { SalesAnalysisView } from './views/SalesAnalysisView';
import { OpenOrdersView } from './views/OpenOrdersView';
import { InvoiceSearchView } from './views/InvoiceSearchView';
import { MyReportsView } from './views/MyReportsView';
import { MasterDataView } from './views/MasterDataView';

export interface BiAppProps {
  onOpenDocsPortal?: () => void;
}

const CLEAR_STATE_STORAGE_KEY = 'sm_ffi_clear_state_v1';

const SHEET_TITLES: Record<BiTabId, string> = {
  'how-to': 'How To',
  selections: 'Selections',
  sales: 'Sales',
  'fiscal-sales': 'Fiscal Sales',
  'open-orders': 'Open Orders',
  'invoice-search': 'Invoice Search',
  'my-reports': 'My Reports',
  'master-data': 'Master Data',
};

const ALL_ASSOCIATIVE_DIMS: DimensionKey[] = [
  'company',
  'year',
  'quarter',
  'month',
  'yearMonth',
  'fiscalYear',
  'fiscalQuarter',
  'fiscalPeriod',
  'customer',
  'customerGroup',
  'salesRep',
  'rsm',
  'productType',
  'productSubType',
  'styleGroup',
  'collection',
  'style',
  'coverType',
  'coverSubType',
  'covers',
  'shipCity',
  'shipState',
  'shipZip',
  'orderCode',
  'power',
  'powerPlus',
  'powerHeadrest',
  'memoryPower',
  'power220v',
  'swivel',
  'duckCommander',
  'iRecliner',
  'socozi',
  'lumbar',
  'wirelessPower',
  'nextLevel',
  'wirelessCharge',
];

/**
 * Memoization barrier for visited report sheets:
 * When `isActive === false` (leaving a tab or staying hidden in background),
 * React skips reconciling the entire hidden subtree (0ms leave/background cost).
 * When returning (`isActive === true`), inner memoized views bail out if filters did not change.
 */
const KeepAlivePane = memo(
  function KeepAlivePane({ children }: { isActive: boolean; children: ReactNode }) {
    return <>{children}</>;
  },
  (_prev, next) => !next.isActive,
);

function BiAppContent({ onOpenDocsPortal }: BiAppProps) {
  const { locale, tx } = useBiI18n();
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const txRef = useRef(tx);
  txRef.current = tx;

  const [skin, setSkin] = useState<BiSkin>('classic-red');
  const [state, setState] = useState<SelectionState>(() => {
    const initial = createInitialSelectionState();
    try {
      const saved = window.localStorage.getItem(CLEAR_STATE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as FilterSnapshot;
        if (parsed && typeof parsed === 'object' && parsed.company) {
          return hydrateClearState(initial, parsed);
        }
      }
    } catch {
      // Ignore malformed storage
    }
    return initial;
  });
  const stateRef = useRef(state);
  stateRef.current = state;
  const isSalesSheetActive =
    state.activeSheet === 'sales' || state.activeSheet === 'fiscal-sales';
  const lastSalesCalendarModeRef = useRef<'calendar' | 'fiscal'>(
    state.activeSheet === 'fiscal-sales' ? 'fiscal' : 'calendar',
  );
  if (isSalesSheetActive) {
    lastSalesCalendarModeRef.current = state.activeSheet === 'fiscal-sales' ? 'fiscal' : 'calendar';
  }
  const [globalSearch, setGlobalSearch] = useState('');

  const [personas, setPersonas] = useState<PersonaOption[]>([]);
  const [bootstrap, setBootstrap] = useState<BootstrapPayload | null>(null);
  const [savedLayouts, setSavedLayouts] = useState<Record<string, unknown>>({});
  const [bookmarks, setBookmarks] = useState<BookmarkDto[]>([]);
  const [notes, setNotes] = useState<ObjectNoteDto[]>([]);
  const [showNotes, setShowNotes] = useState(true);
  const [salesSlice, setSalesSlice] = useState<SalesLineSliceRow[]>([]);
  const [openOrdersSlice, setOpenOrdersSlice] = useState<OpenOrderSliceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [switchingPersona, setSwitchingPersona] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  // QlikView Context Menu Modals & Drawers State
  const [supportInfoOpen, setSupportInfoOpen] = useState(false);
  const [selectionsQuickOpen, setSelectionsQuickOpen] = useState(false);
  const [repositoryOpen, setRepositoryOpen] = useState(false);
  const [bookmarkModalMode, setBookmarkModalMode] = useState<'add' | 'remove' | 'mail-link' | null>(
    null,
  );
  const [mailLinkInfo, setMailLinkInfo] = useState<{ bookmarkName: string; url: string } | null>(
    null,
  );
  const [propertiesTarget, setPropertiesTarget] = useState<{
    sheetId: string;
    sheetTitle: string;
    locked: boolean;
    gridSnap: boolean;
    onToggleLock: () => void;
    onToggleGridSnap: () => void;
    onResetLayout: () => void;
    onCascadeLayout: () => void;
  } | null>(null);
  const [notesTarget, setNotesTarget] = useState<{
    sheetId: string;
    panelId: string;
    panelTitle: string;
    initialMode: 'view' | 'add';
  } | null>(null);
  const [detachedRegistry, setDetachedRegistry] = useState<string[]>([]);
  const [attachAllVersion, setAttachAllVersion] = useState(0);

  const loadWorkspaceForPersona = useCallback(async (username: string) => {
    setInitError(null);
    await biApi.createSession(username);
    const [boot, salesRes, openRes, notesRes] = await Promise.all([
      biApi.bootstrap(),
      biApi.fetchSalesLineSlice(),
      biApi.fetchOpenOrdersSlice(),
      biApi.getNotes().catch(() => ({ notes: [] as ObjectNoteDto[] })),
    ]);
    setBootstrap(boot);
    setSavedLayouts(boot.layouts ?? {});
    setBookmarks(boot.bookmarks);
    setNotes(notesRes.notes);
    setSalesSlice(salesRes.rows);
    setOpenOrdersSlice(openRes.rows);

    // Ensure activeSheet is allowed for the newly switched persona (e.g. non-admin cannot stay on master-data)
    setState((prev) => {
      const allowedTabs = boot.user.tabs;
      const nextSheet = allowedTabs.includes(prev.activeSheet) ? prev.activeSheet : 'sales';
      return {
        ...prev,
        activeSheet: nextSheet,
        notice: null,
        flashingLockedDims: [],
      };
    });

    // Hydrate deep-link bookmark if ?bookmark=<id> is present in URL
    const bmParam = new URLSearchParams(window.location.search).get('bookmark');
    if (bmParam) {
      try {
        const res = await biApi.getBookmarkById(bmParam);
        setState((prev) =>
          applyBookmarkSnapshot(prev, res.bookmark.stateJson, res.bookmark.name, localeRef.current),
        );
      } catch {
        // Ignore invalid or unauthorized deep-link bookmark id
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      setLoading(true);
      try {
        const personaRes = await biApi.getPersonas();
        if (cancelled) return;
        setPersonas(personaRes.personas);
        const defaultUser = personaRes.personas[0]?.username ?? 'exec.finance';
        await loadWorkspaceForPersona(defaultUser);
      } catch (err) {
        if (!cancelled) {
          setInitError(
            err instanceof Error
              ? err.message
              : localeRef.current === 'en'
                ? 'Unable to connect to the BI Fastify gateway.'
                : '无法连接到 BI Fastify 后台网关',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [loadWorkspaceForPersona]);

  // Global QlikView Keyboard Shortcuts: Ctrl+Shift+C (Clear), Shift+ArrowLeft (Back)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setState((prev) => clearAllUnlocked(prev, localeRef.current));
      } else if (e.shiftKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        setState((prev) => goBackSelection(prev));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSwitchPersona = useCallback(
    async (username: string) => {
      setSwitchingPersona(true);
      try {
        await loadWorkspaceForPersona(username);
      } catch (err) {
        setInitError(
          err instanceof Error
            ? err.message
            : localeRef.current === 'en'
              ? 'Failed to switch role'
              : '切换角色失败',
        );
      } finally {
        setSwitchingPersona(false);
      }
    },
    [loadWorkspaceForPersona],
  );

  const snapshot = useMemo(
    () =>
      extractSnapshot({
        company: state.company,
        include: state.include,
        exclude: state.exclude,
      } as SelectionState),
    [state.company, state.include, state.exclude],
  );

  const bootstrapDictionaries = bootstrap?.dictionaries;
  const dictionaryFallback = useMemo<Partial<Record<DimensionKey, string[]>>>(() => {
    if (!bootstrapDictionaries) return {};
    return {
      company: bootstrapDictionaries.companies,
      year: bootstrapDictionaries.years,
      quarter: bootstrapDictionaries.quarters,
      month: bootstrapDictionaries.months,
      fiscalYear: bootstrapDictionaries.fiscalYears,
      fiscalQuarter: bootstrapDictionaries.fiscalQuarters,
      fiscalPeriod: bootstrapDictionaries.fiscalPeriods,
      customer: bootstrapDictionaries.customers,
      salesRep: bootstrapDictionaries.salesReps,
      rsm: bootstrapDictionaries.rsms,
      productType: bootstrapDictionaries.productTypes,
      coverType: bootstrapDictionaries.coverTypes,
      styleGroup: bootstrapDictionaries.styleGroups,
      shipState: bootstrapDictionaries.states,
    };
  }, [bootstrapDictionaries]);

  const associativeMap = useMemo(
    () =>
      computeLocalAssociativeMap(
        salesSlice,
        snapshot,
        ALL_ASSOCIATIVE_DIMS,
        dictionaryFallback,
        bootstrap?.sliceWindowYears,
      ),
    [salesSlice, snapshot, dictionaryFallback, bootstrap?.sliceWindowYears],
  );

  const filteredSales = useMemo(
    () => filterSalesSlice(salesSlice, snapshot, undefined, globalSearch),
    [salesSlice, snapshot, globalSearch],
  );

  const filteredOpen = useMemo(
    () => filterOpenOrdersSlice(openOrdersSlice, snapshot, globalSearch),
    [openOrdersSlice, snapshot, globalSearch],
  );

  const activeEntries = useMemo(
    () =>
      getActiveSelectionEntries({
        company: state.company,
        include: state.include,
        exclude: state.exclude,
        locked: state.locked,
      } as SelectionState),
    [state.company, state.include, state.exclude, state.locked],
  );

  const reconcileHierarchy = useCallback<HierarchyReconciler>(
    (candidate, changedDim, lockedDims) =>
      reconcileSelectionHierarchy(
        salesSlice,
        candidate,
        changedDim,
        lockedDims,
        bootstrap?.sliceWindowYears,
      ),
    [salesSlice, bootstrap?.sliceWindowYears],
  );

  const handleSelectValue = useCallback(
    (
      dim: DimensionKey,
      value: string,
      isExcludedGray: boolean,
      options?: SelectValueOptions,
    ) => {
      setState((prev) => {
        const snap = extractSnapshot(prev);
        const conflicts = isExcludedGray
          ? detectConflictingDimensions(salesSlice, snap, dim, value)
          : [];
        return toggleDimensionValue(prev, dim, value, {
          singleSelect: options?.singleSelect,
          multi: options?.multi,
          isExcludedGray,
          conflictingDims: conflicts,
          reconcile: reconcileHierarchy,
          locale: localeRef.current,
        });
      });
    },
    [salesSlice, reconcileHierarchy],
  );

  const handleSelectCompany = useCallback(
    (company: 'ALL' | 'SMI' | 'FFI') => {
      setState((prev) => setCompanySelection(prev, company, reconcileHierarchy, localeRef.current));
    },
    [reconcileHierarchy],
  );

  const handleClearDim = useCallback((dim: DimensionKey) => {
    setState((prev) => clearDimension(prev, dim, localeRef.current));
  }, []);

  const handleToggleLockDim = useCallback((dim: DimensionKey) => {
    setState((prev) => toggleLockDimension(prev, dim));
  }, []);

  const handleClearUnlocked = useCallback(() => {
    setState((prev) => clearAllUnlocked(prev, localeRef.current));
  }, []);

  const handleGoBack = useCallback(() => {
    setState((prev) => goBackSelection(prev));
  }, []);

  const handleGoForward = useCallback(() => {
    setState((prev) => goForwardSelection(prev));
  }, []);

  const handleLockAll = useCallback(() => {
    setState((prev) => lockAllActiveSelections(prev, localeRef.current));
  }, []);

  const handleUnlockAll = useCallback(() => {
    setState((prev) => unlockAllSelections(prev, localeRef.current));
  }, []);

  const handleToggleSkin = useCallback(() => {
    setSkin((prev) => (prev === 'classic-red' ? 'modern-slate' : 'classic-red'));
  }, []);

  const handleSelectSheet = useCallback((tab: BiTabId) => {
    startTransition(() => {
      setState((prev) => setActiveSheet(prev, tab));
    });
  }, []);

  const handleSelectSubView = useCallback((subView: SalesSubView) => {
    setState((prev) => setActiveSubView(prev, subView));
  }, []);

  const handleCycleDim = useCallback((total: number) => {
    setState((prev) => cyclePeriodDimension(prev, total));
  }, []);

  const handleExcludeFiscalPeriods9to12 = useCallback(() => {
    setState((prev) => {
      const alreadyActive = (prev.exclude.fiscalPeriod?.length ?? 0) > 0;
      return setDimensionExclusion(
        prev,
        'fiscalPeriod',
        alreadyActive ? [] : ['09', '10', '11', '12'],
        reconcileHierarchy,
        localeRef.current,
      );
    });
  }, [reconcileHierarchy]);

  const handleCreateBookmark = useCallback(async (name: string, isShared: boolean) => {
    const res = await biApi.createBookmark({
      name,
      isShared,
      stateJson: extractSnapshot(stateRef.current),
    });
    setBookmarks((prev) => [res.bookmark, ...prev]);
    setState((prev) => ({
      ...prev,
      notice: txRef.current(
        `已保存书签：${res.bookmark.name}`,
        `Saved bookmark: ${res.bookmark.name}`,
      ),
    }));
  }, []);

  const handleDeleteBookmark = useCallback(async (bookmarkId: string) => {
    await biApi.deleteBookmark(bookmarkId);
    setBookmarks((prev) => prev.filter((b) => b.bookmarkId !== bookmarkId));
  }, []);

  const handleApplyBookmark = useCallback((bm: BookmarkDto) => {
    setState((prev) => applyBookmarkSnapshot(prev, bm.stateJson, bm.name, localeRef.current));
  }, []);

  const handleMasterDataUpdated = useCallback(() => {
    void biApi.bootstrap().then((boot) => {
      setBootstrap(boot);
      setSavedLayouts(boot.layouts ?? {});
    });
  }, []);

  const handlePersistLayout = useCallback((sheetId: string, nextLayout: CanvasLayoutMap) => {
    setSavedLayouts((prev) => ({
      ...prev,
      [sheetId]: nextLayout,
    }));
    void biApi.saveLayout(sheetId, nextLayout as unknown as Record<string, unknown>).catch(() => {
      // Ignore transient network save errors in background
    });
  }, []);

  const handleSetClearState = useCallback(() => {
    setState((prev) => {
      const next = setClearState(prev, localeRef.current);
      try {
        window.localStorage.setItem(CLEAR_STATE_STORAGE_KEY, JSON.stringify(next.clearState));
      } catch {
        // Ignore quota errors
      }
      return next;
    });
  }, []);

  const handleResetClearState = useCallback(() => {
    setState((prev) => resetClearState(prev, localeRef.current));
    try {
      window.localStorage.removeItem(CLEAR_STATE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleMailBookmarkLink = useCallback(async () => {
    const curState = stateRef.current;
    const label = `${SHEET_TITLES[curState.activeSheet]} Snapshot ${new Date()
      .toISOString()
      .slice(5, 16)
      .replace('T', ' ')}`;
    try {
      const res = await biApi.createBookmark({
        name: label,
        isShared: true,
        stateJson: extractSnapshot(curState),
      });
      setBookmarks((prev) => [res.bookmark, ...prev]);
      const url = new URL(window.location.href);
      url.searchParams.set('bookmark', res.bookmark.bookmarkId);
      setMailLinkInfo({ bookmarkName: res.bookmark.name, url: url.toString() });
      setBookmarkModalMode('mail-link');
    } catch (err) {
      setState((prev) => ({
        ...prev,
        notice:
          err instanceof Error
            ? err.message
            : txRef.current('生成书签链接失败', 'Failed to generate bookmark link'),
      }));
    }
  }, []);

  const handleCopyBookmarkLink = useCallback((bm: BookmarkDto) => {
    const url = new URL(window.location.href);
    url.searchParams.set('bookmark', bm.bookmarkId);
    void navigator.clipboard?.writeText(url.toString()).catch(() => {});
    setState((prev) => ({
      ...prev,
      notice: txRef.current(
        `已复制书签「${bm.name}」直达链接`,
        `Copied direct link for bookmark "${bm.name}"`,
      ),
    }));
  }, []);

  const handleCreateNote = useCallback(
    async (payload: {
      sheetId: string;
      panelId: string;
      content: string;
      attachCurrentFilter: boolean;
      isShared: boolean;
    }) => {
      const res = await biApi.createNote({
        sheetId: payload.sheetId,
        panelId: payload.panelId,
        content: payload.content,
        stateJson: payload.attachCurrentFilter ? extractSnapshot(stateRef.current) : null,
        isShared: payload.isShared,
      });
      setNotes((prev) => [res.note, ...prev]);
      setState((prev) => ({
        ...prev,
        notice: txRef.current('已保存对象批注', 'Saved object note'),
      }));
    },
    [],
  );

  const handleDeleteNote = useCallback(async (noteId: string) => {
    await biApi.deleteNote(noteId);
    setNotes((prev) => prev.filter((n) => n.noteId !== noteId));
    setState((prev) => ({
      ...prev,
      notice: txRef.current('已删除批注', 'Deleted note'),
    }));
  }, []);

  const handleReportDetachedChange = useCallback((key: string, detached: boolean) => {
    setDetachedRegistry((prev) => {
      if (detached) {
        return prev.includes(key) ? prev : [...prev, key];
      }
      return prev.filter((k) => k !== key);
    });
  }, []);

  const activeSheetTitle = getSheetTabLabel(state.activeSheet, locale);

  // Keep canvasContextBridge referentially stable across tab switches:
  // FreeformCanvas resolves each sheet's title from its own sheetId prop + locale.
  const canvasContextBridge = useMemo<CanvasContextBridge>(
    () => ({
      sheetId: 'sales',
      sheetTitle: 'Sales',
      skin,
      canGoBack: state.pointer > 0,
      hasClearState: Boolean(state.clearState),
      hasLockedSelections: state.locked.length > 0,
      hasActiveSelections: activeEntries.length > 0,
      showNotes,
      notes,
      onOpenProperties: (sheetMeta) => setPropertiesTarget(sheetMeta),
      onClearUnlocked: handleClearUnlocked,
      onClearAllIncludingLocked: () =>
        setState((prev) => clearAllIncludingLocked(prev, localeRef.current)),
      onSetClearState: handleSetClearState,
      onResetClearState: handleResetClearState,
      onGoBack: handleGoBack,
      onLockAll: handleLockAll,
      onUnlockAll: handleUnlockAll,
      onOpenSelectionsQuickView: () => setSelectionsQuickOpen(true),
      onToggleShowNotes: () => {
        setShowNotes((prevShow) => {
          const next = !prevShow;
          setState((s) => ({
            ...s,
            notice: next
              ? txRef.current('已显示所有对象批注徽标 (Show Notes)', 'Showing all object note badges')
              : txRef.current('已隐藏所有对象批注徽标 (Hide Notes)', 'Hiding all object note badges'),
          }));
          return next;
        });
      },
      onOpenRepository: () => setRepositoryOpen(true),
      onOpenAddBookmark: () => setBookmarkModalMode('add'),
      onOpenRemoveBookmark: () => setBookmarkModalMode('remove'),
      onMailBookmarkLink: () => void handleMailBookmarkLink(),
      onOpenSupportInfo: () => setSupportInfoOpen(true),
      onOpenNotesForPanel: (panelId, panelTitle, mode) =>
        setNotesTarget({
          sheetId: stateRef.current.activeSheet,
          panelId,
          panelTitle,
          initialMode: mode,
        }),
      onNotify: (message) => setState((prev) => ({ ...prev, notice: message })),
    }),
    [
      state.pointer,
      state.clearState,
      state.locked.length,
      skin,
      activeEntries.length,
      showNotes,
      notes,
      handleClearUnlocked,
      handleSetClearState,
      handleResetClearState,
      handleGoBack,
      handleLockAll,
      handleUnlockAll,
      handleMailBookmarkLink,
    ],
  );

  // Track visited sheets per persona so heavy sheets mount lazily and stay alive without remount/refetch thrash
  const currentUsername = bootstrap?.user.username ?? '';
  const lastPersonaRef = useRef<string>(currentUsername);
  const visitedSheetsRef = useRef<Set<BiTabId>>(new Set([state.activeSheet]));
  if (lastPersonaRef.current !== currentUsername) {
    lastPersonaRef.current = currentUsername;
    visitedSheetsRef.current = new Set([state.activeSheet]);
  }
  visitedSheetsRef.current.add(state.activeSheet);
  const hasVisitedSales =
    visitedSheetsRef.current.has('sales') || visitedSheetsRef.current.has('fiscal-sales');
  const hasVisitedSelections = visitedSheetsRef.current.has('selections');
  const hasVisitedOpenOrders = visitedSheetsRef.current.has('open-orders');
  const hasVisitedInvoiceSearch = visitedSheetsRef.current.has('invoice-search');
  const hasVisitedMyReports = visitedSheetsRef.current.has('my-reports');

  const leftFilterPanels = useLeftFilterPanels({
    state,
    skin,
    associativeMap,
    onSelectValue: handleSelectValue,
    onClearDim: handleClearDim,
    onToggleLockDim: handleToggleLockDim,
  });

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex items-center gap-3 rounded border border-slate-200 bg-white px-5 py-4 text-sm text-slate-700 shadow-xs">
          <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
          <span>
            {tx(
              '正在初始化 SMI & FFI Web BI 工作台与近 3 年切片数据...',
              'Initializing SMI & FFI Web BI workbench and 3-year slice data...',
            )}
          </span>
        </div>
      </div>
    );
  }

  if (initError || !bootstrap) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md rounded border border-red-200 bg-white p-5 text-sm text-slate-800 space-y-3">
          <div className="font-semibold text-red-700">
            {tx('BI Gateway 初始化失败', 'BI Gateway Initialization Failed')}
          </div>
          <p className="text-xs text-slate-600">
            {initError ?? tx('未能获取 Bootstrap 数据', 'Failed to load bootstrap payload')}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            {tx('重新连接', 'Reconnect')}
          </button>
        </div>
      </div>
    );
  }

  const user = bootstrap.user;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Row 1: QlikView Classic Command Toolbar */}
      <TopToolbar
        canBack={state.pointer > 0}
        canForward={state.pointer < state.history.length - 1}
        hasLocked={state.locked.length > 0}
        skin={skin}
        user={user}
        personas={personas}
        bookmarks={bookmarks}
        onClear={handleClearUnlocked}
        onBack={handleGoBack}
        onForward={handleGoForward}
        onLockAll={handleLockAll}
        onUnlockAll={handleUnlockAll}
        onToggleSkin={handleToggleSkin}
        onSwitchPersona={handleSwitchPersona}
        onApplyBookmark={handleApplyBookmark}
        onCreateBookmark={handleCreateBookmark}
        onDeleteBookmark={handleDeleteBookmark}
        onOpenDocsPortal={onOpenDocsPortal}
      />

      {/* Row 2: 7-Sheet + Admin Tab Strip */}
      <SheetTabBar
        activeSheet={state.activeSheet}
        allowedTabs={user.tabs}
        skin={skin}
        hasActiveFilters={activeEntries.length > 0}
        onSelectSheet={handleSelectSheet}
      />

      {/* Conflict / Lock Notification Banner */}
      {state.notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900"
        >
          <div className="flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5 text-amber-700 shrink-0" />
            <span>{state.notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setState((prev) => ({ ...prev, notice: null, flashingLockedDims: [] }))}
            aria-label={tx('关闭提示', 'Dismiss notice')}
            className="p-0.5 text-amber-700 hover:text-amber-950"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col p-3 max-w-[1680px] w-full mx-auto">
        <main className="flex-1 min-w-0 relative">
          {switchingPersona && (
            <div className="mb-2 flex items-center gap-2 rounded border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs text-blue-800">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {tx(
                '正在按新角色权限重新拉取脱敏数据切片...',
                'Reloading scoped data slices for the selected role...',
              )}
            </div>
          )}

          {state.activeSheet === 'how-to' && (
            <HowToView
              skin={skin}
              user={user}
              hanaStatus={bootstrap.hanaStatus}
              batchId={bootstrap.batchId}
              etlDate={bootstrap.etlDate}
              sliceWindowYears={bootstrap.sliceWindowYears}
            />
          )}

          {hasVisitedSelections && (
            <div
              key={`${user.username}:selections`}
              className={state.activeSheet === 'selections' ? undefined : 'hidden'}
            >
              <KeepAlivePane isActive={state.activeSheet === 'selections'}>
                <SelectionsView
                  state={state}
                  skin={skin}
                  associativeMap={associativeMap}
                  persistedLayout={savedLayouts.selections}
                  onPersistLayout={handlePersistLayout}
                  onSelectValue={handleSelectValue}
                  onSelectCompany={handleSelectCompany}
                  contextBridge={canvasContextBridge}
                />
              </KeepAlivePane>
            </div>
          )}

          {hasVisitedSales && (
            <div
              key={`${user.username}:sales`}
              className={isSalesSheetActive ? undefined : 'hidden'}
            >
              <KeepAlivePane isActive={isSalesSheetActive}>
                <SalesAnalysisView
                  isActive={isSalesSheetActive}
                  calendarMode={lastSalesCalendarModeRef.current}
                  state={state}
                  snapshot={snapshot}
                  skin={skin}
                  canViewCost={user.canViewCost}
                  canExportRaw={user.canExportRaw}
                  sliceWindowYears={bootstrap.sliceWindowYears}
                  allYearsDict={bootstrap.dictionaries.years}
                  allFiscalYearsDict={bootstrap.dictionaries.fiscalYears}
                  historyCube={bootstrap.historyCube ?? null}
                  associativeMap={associativeMap}
                  filteredSales={filteredSales}
                  filteredOpen={filteredOpen}
                  allScopedSales={salesSlice}
                  globalSearch={globalSearch}
                  leftFilterPanels={leftFilterPanels}
                  persistedLayout={
                    savedLayouts[
                      lastSalesCalendarModeRef.current === 'fiscal' ? 'fiscal-sales' : 'sales'
                    ]
                  }
                  onPersistLayout={handlePersistLayout}
                  onGlobalSearchChange={setGlobalSearch}
                  onSelectCompany={handleSelectCompany}
                  onSelectValue={handleSelectValue}
                  onExcludeFiscalPeriods9to12={handleExcludeFiscalPeriods9to12}
                  onSelectSubView={handleSelectSubView}
                  onCycleDim={handleCycleDim}
                  contextBridge={canvasContextBridge}
                  attachAllVersion={attachAllVersion}
                  onReportDetachedChange={handleReportDetachedChange}
                />
              </KeepAlivePane>
            </div>
          )}

          {hasVisitedOpenOrders && (
            <div
              key={`${user.username}:open-orders`}
              className={state.activeSheet === 'open-orders' ? undefined : 'hidden'}
            >
              <KeepAlivePane isActive={state.activeSheet === 'open-orders'}>
                <OpenOrdersView
                  skin={skin}
                  state={state}
                  snapshot={snapshot}
                  rows={filteredOpen}
                  allScopedOpen={openOrdersSlice}
                  canExportRaw={user.canExportRaw}
                  company={state.company}
                  leftFilterPanels={leftFilterPanels}
                  persistedLayout={savedLayouts['open-orders']}
                  onPersistLayout={handlePersistLayout}
                  onSelectCompany={handleSelectCompany}
                  onSelectValue={handleSelectValue}
                  onClearDim={handleClearDim}
                  contextBridge={canvasContextBridge}
                  attachAllVersion={attachAllVersion}
                  onReportDetachedChange={handleReportDetachedChange}
                />
              </KeepAlivePane>
            </div>
          )}

          {hasVisitedInvoiceSearch && (
            <div
              key={`${user.username}:invoice-search`}
              className={state.activeSheet === 'invoice-search' ? undefined : 'hidden'}
            >
              <KeepAlivePane isActive={state.activeSheet === 'invoice-search'}>
                <InvoiceSearchView
                  skin={skin}
                  state={state}
                  canViewCost={user.canViewCost}
                  canExportRaw={user.canExportRaw}
                  persistedLayout={savedLayouts['invoice-search']}
                  onPersistLayout={handlePersistLayout}
                  onSelectCompany={handleSelectCompany}
                  contextBridge={canvasContextBridge}
                />
              </KeepAlivePane>
            </div>
          )}

          {hasVisitedMyReports && (
            <div
              key={`${user.username}:my-reports`}
              className={state.activeSheet === 'my-reports' ? undefined : 'hidden'}
            >
              <KeepAlivePane isActive={state.activeSheet === 'my-reports'}>
                <MyReportsView
                  skin={skin}
                  state={state}
                  snapshot={snapshot}
                  canViewCost={user.canViewCost}
                  canExportRaw={user.canExportRaw}
                  leftFilterPanels={leftFilterPanels}
                  persistedLayout={savedLayouts['my-reports']}
                  onPersistLayout={handlePersistLayout}
                  contextBridge={canvasContextBridge}
                  attachAllVersion={attachAllVersion}
                  onReportDetachedChange={handleReportDetachedChange}
                />
              </KeepAlivePane>
            </div>
          )}

          {state.activeSheet === 'master-data' && user.canEditMasterData && (
            <MasterDataView
              skin={skin}
              onMasterDataUpdated={handleMasterDataUpdated}
            />
          )}
        </main>
      </div>

      {/* QlikView Right-Click Dialogs & Drawers (mounted on demand to avoid wasted renders) */}
      {supportInfoOpen && (
        <SupportInfoModal
          open={supportInfoOpen}
          bootstrap={bootstrap}
          salesRowCount={salesSlice.length}
          openOrdersRowCount={openOrdersSlice.length}
          detachedCount={detachedRegistry.length}
          notesCount={notes.length}
          activeSheet={activeSheetTitle}
          onClose={() => setSupportInfoOpen(false)}
        />
      )}

      {Boolean(propertiesTarget) && (
        <SheetPropertiesModal
          open={Boolean(propertiesTarget)}
          sheetMeta={propertiesTarget}
          skin={skin}
          onChangeSkin={setSkin}
          onClose={() => setPropertiesTarget(null)}
        />
      )}

      {selectionsQuickOpen && (
        <SelectionsQuickViewModal
          open={selectionsQuickOpen}
          entries={activeEntries}
          hasClearState={Boolean(state.clearState)}
          onToggleLock={handleToggleLockDim}
          onClearDim={handleClearDim}
          onClearUnlocked={handleClearUnlocked}
          onClearAll={() =>
            setState((prev) => clearAllIncludingLocked(prev, localeRef.current))
          }
          onJumpToSelectionsTab={() => handleSelectSheet('selections')}
          onClose={() => setSelectionsQuickOpen(false)}
        />
      )}

      {repositoryOpen && (
        <RepositoryDrawer
          open={repositoryOpen}
          bookmarks={bookmarks}
          savedLayoutSheetIds={Object.keys(savedLayouts)}
          notes={notes}
          detachedPanelKeys={detachedRegistry}
          currentUsername={user.username}
          canEditMasterData={user.canEditMasterData}
          onApplyBookmark={handleApplyBookmark}
          onDeleteBookmark={(id) => void handleDeleteBookmark(id)}
          onCopyBookmarkLink={handleCopyBookmarkLink}
          onAttachAllPanels={() => {
            setAttachAllVersion((v) => v + 1);
            setDetachedRegistry([]);
            setState((prev) => ({
              ...prev,
              notice: txRef.current(
                '已恢复全部已冻结卡片的筛选联动 (Attach All)',
                'Re-attached all frozen cards to live filters (Attach All)',
              ),
            }));
          }}
          onOpenAddBookmark={() => {
            setRepositoryOpen(false);
            setBookmarkModalMode('add');
          }}
          onClose={() => setRepositoryOpen(false)}
        />
      )}

      {bookmarkModalMode !== null && (
        <BookmarkActionModal
          mode={bookmarkModalMode}
          bookmarks={bookmarks}
          currentUsername={user.username}
          canEditMasterData={user.canEditMasterData}
          mailLinkInfo={mailLinkInfo}
          onCreateBookmark={handleCreateBookmark}
          onDeleteBookmark={handleDeleteBookmark}
          onClose={() => setBookmarkModalMode(null)}
        />
      )}

      {notesTarget !== null && (
        <ObjectNotesPopover
          target={notesTarget}
          notes={notes}
          currentUsername={user.username}
          canEditMasterData={user.canEditMasterData}
          onCreateNote={handleCreateNote}
          onDeleteNote={handleDeleteNote}
          onReplaySnapshot={(snap, label) =>
            setState((prev) => applyBookmarkSnapshot(prev, snap, label, localeRef.current))
          }
          onClose={() => setNotesTarget(null)}
        />
      )}

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>
          SMI &amp; FFI Sales Analytics BI · {user.displayName} ({user.scopeType}) ·{' '}
          {bootstrap.hanaStatus.mode === 'hana'
            ? 'SAP HANA Live'
            : tx(
                'HANA Mirror (请在 bi-gateway-fastify/.env 填入 HANA 连接信息)',
                'HANA Mirror (configure HANA credentials in bi-gateway-fastify/.env)',
              )}
        </span>
        <span className="font-mono tabular-nums">
          Batch {bootstrap.batchId} · Window {bootstrap.sliceWindowYears.join('/')}
        </span>
      </footer>
    </div>
  );
}

export function BiApp(props: BiAppProps) {
  return (
    <BiI18nProvider>
      <BiAppContent {...props} />
    </BiI18nProvider>
  );
}

export default BiApp;
