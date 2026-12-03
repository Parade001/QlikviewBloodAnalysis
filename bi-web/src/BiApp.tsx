import { useCallback, useEffect, useMemo, useState } from 'react';
import { Info, Loader2, X } from 'lucide-react';
import type {
  BiSkin,
  BiTabId,
  BookmarkDto,
  BootstrapPayload,
  DimensionKey,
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
  clearAllUnlocked,
  clearDimension,
  createInitialSelectionState,
  cyclePeriodDimension,
  extractSnapshot,
  getActiveSelectionEntries,
  goBackSelection,
  goForwardSelection,
  lockAllActiveSelections,
  setActiveSheet,
  setActiveSubView,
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
import { TopToolbar } from './components/TopToolbar';
import { SheetTabBar } from './components/SheetTabBar';
import { LeftFilterRail } from './components/LeftFilterRail';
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

export function BiApp({ onOpenDocsPortal }: BiAppProps) {
  const [skin, setSkin] = useState<BiSkin>('classic-red');
  const [state, setState] = useState<SelectionState>(() => createInitialSelectionState());
  const [globalSearch, setGlobalSearch] = useState('');

  const [personas, setPersonas] = useState<PersonaOption[]>([]);
  const [bootstrap, setBootstrap] = useState<BootstrapPayload | null>(null);
  const [bookmarks, setBookmarks] = useState<BookmarkDto[]>([]);
  const [salesSlice, setSalesSlice] = useState<SalesLineSliceRow[]>([]);
  const [openOrdersSlice, setOpenOrdersSlice] = useState<OpenOrderSliceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [switchingPersona, setSwitchingPersona] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  const loadWorkspaceForPersona = useCallback(async (username: string) => {
    setInitError(null);
    await biApi.createSession(username);
    const [boot, salesRes, openRes] = await Promise.all([
      biApi.bootstrap(),
      biApi.fetchSalesLineSlice(),
      biApi.fetchOpenOrdersSlice(),
    ]);
    setBootstrap(boot);
    setBookmarks(boot.bookmarks);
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
          setInitError(err instanceof Error ? err.message : '无法连接到 BI Fastify 后台网关');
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

  const handleSwitchPersona = useCallback(
    async (username: string) => {
      setSwitchingPersona(true);
      try {
        await loadWorkspaceForPersona(username);
      } catch (err) {
        setInitError(err instanceof Error ? err.message : '切换角色失败');
      } finally {
        setSwitchingPersona(false);
      }
    },
    [loadWorkspaceForPersona],
  );

  const snapshot = useMemo(() => extractSnapshot(state), [state]);

  const dictionaryFallback = useMemo<Partial<Record<DimensionKey, string[]>>>(() => {
    if (!bootstrap) return {};
    return {
      company: bootstrap.dictionaries.companies,
      year: bootstrap.dictionaries.years,
      quarter: bootstrap.dictionaries.quarters,
      month: bootstrap.dictionaries.months,
      fiscalYear: bootstrap.dictionaries.fiscalYears,
      fiscalQuarter: bootstrap.dictionaries.fiscalQuarters,
      fiscalPeriod: bootstrap.dictionaries.fiscalPeriods,
      customer: bootstrap.dictionaries.customers,
      salesRep: bootstrap.dictionaries.salesReps,
      rsm: bootstrap.dictionaries.rsms,
      productType: bootstrap.dictionaries.productTypes,
      coverType: bootstrap.dictionaries.coverTypes,
      styleGroup: bootstrap.dictionaries.styleGroups,
      shipState: bootstrap.dictionaries.states,
    };
  }, [bootstrap]);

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

  const activeEntries = useMemo(() => getActiveSelectionEntries(state), [state]);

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
        });
      });
    },
    [salesSlice, reconcileHierarchy],
  );

  const handleSelectCompany = useCallback(
    (company: 'ALL' | 'SMI' | 'FFI') => {
      setState((prev) => setCompanySelection(prev, company, reconcileHierarchy));
    },
    [reconcileHierarchy],
  );

  const handleCreateBookmark = useCallback(
    async (name: string, isShared: boolean) => {
      const res = await biApi.createBookmark({
        name,
        isShared,
        stateJson: extractSnapshot(state),
      });
      setBookmarks((prev) => [res.bookmark, ...prev]);
      setState((prev) => ({ ...prev, notice: `已保存书签：${res.bookmark.name}` }));
    },
    [state],
  );

  const handleDeleteBookmark = useCallback(async (bookmarkId: string) => {
    await biApi.deleteBookmark(bookmarkId);
    setBookmarks((prev) => prev.filter((b) => b.bookmarkId !== bookmarkId));
  }, []);

  const handleApplyBookmark = useCallback((bm: BookmarkDto) => {
    setState((prev) => applyBookmarkSnapshot(prev, bm.stateJson, bm.name));
  }, []);

  const handleMasterDataUpdated = useCallback(() => {
    if (!bootstrap) return;
    void biApi.bootstrap().then((boot) => setBootstrap(boot));
  }, [bootstrap]);

  const handlePersistLayout = useCallback((sheetId: string, nextLayout: CanvasLayoutMap) => {
    setBootstrap((prev) =>
      prev
        ? {
            ...prev,
            layouts: {
              ...prev.layouts,
              [sheetId]: nextLayout,
            },
          }
        : prev,
    );
    void biApi.saveLayout(sheetId, nextLayout as unknown as Record<string, unknown>).catch(() => {
      // Ignore transient network save errors in background
    });
  }, []);

  const showLeftFilterRail =
    state.activeSheet === 'sales' ||
    state.activeSheet === 'fiscal-sales' ||
    state.activeSheet === 'open-orders' ||
    state.activeSheet === 'my-reports';

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex items-center gap-3 rounded border border-slate-200 bg-white px-5 py-4 text-sm text-slate-700 shadow-xs">
          <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
          <span>正在初始化 SMI &amp; FFI Web BI 工作台与近 3 年切片数据...</span>
        </div>
      </div>
    );
  }

  if (initError || !bootstrap) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md rounded border border-red-200 bg-white p-5 text-sm text-slate-800 space-y-3">
          <div className="font-semibold text-red-700">BI Gateway 初始化失败</div>
          <p className="text-xs text-slate-600">{initError ?? '未能获取 Bootstrap 数据'}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            重新连接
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
        onClear={() => setState((prev) => clearAllUnlocked(prev))}
        onBack={() => setState((prev) => goBackSelection(prev))}
        onForward={() => setState((prev) => goForwardSelection(prev))}
        onLockAll={() => setState((prev) => lockAllActiveSelections(prev))}
        onUnlockAll={() => setState((prev) => unlockAllSelections(prev))}
        onToggleSkin={() =>
          setSkin((prev) => (prev === 'classic-red' ? 'modern-slate' : 'classic-red'))
        }
        onSwitchPersona={(username) => void handleSwitchPersona(username)}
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
        onSelectSheet={(tab: BiTabId) => setState((prev) => setActiveSheet(prev, tab))}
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
            aria-label="关闭提示"
            className="p-0.5 text-amber-700 hover:text-amber-950"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row gap-3 p-3 max-w-[1680px] w-full mx-auto">
        {showLeftFilterRail && (
          <LeftFilterRail
            state={state}
            skin={skin}
            associativeMap={associativeMap}
            onSelectValue={handleSelectValue}
            onClearDim={(dim) => setState((prev) => clearDimension(prev, dim))}
            onToggleLockDim={(dim) => setState((prev) => toggleLockDimension(prev, dim))}
          />
        )}

        <main className="flex-1 min-w-0 relative">
          {switchingPersona && (
            <div className="mb-2 flex items-center gap-2 rounded border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs text-blue-800">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              正在按新角色权限重新拉取脱敏数据切片...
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

          {state.activeSheet === 'selections' && (
            <SelectionsView
              state={state}
              skin={skin}
              associativeMap={associativeMap}
              persistedLayout={bootstrap.layouts.selections}
              onPersistLayout={handlePersistLayout}
              onSelectValue={handleSelectValue}
              onSelectCompany={handleSelectCompany}
            />
          )}

          {(state.activeSheet === 'sales' || state.activeSheet === 'fiscal-sales') && (
            <SalesAnalysisView
              calendarMode={state.activeSheet === 'fiscal-sales' ? 'fiscal' : 'calendar'}
              state={state}
              skin={skin}
              canViewCost={user.canViewCost}
              canExportRaw={user.canExportRaw}
              sliceWindowYears={bootstrap.sliceWindowYears}
              allYearsDict={bootstrap.dictionaries.years}
              allFiscalYearsDict={bootstrap.dictionaries.fiscalYears}
              associativeMap={associativeMap}
              filteredSales={filteredSales}
              filteredOpen={filteredOpen}
              allScopedSales={salesSlice}
              globalSearch={globalSearch}
              persistedLayout={
                bootstrap.layouts[state.activeSheet === 'fiscal-sales' ? 'fiscal-sales' : 'sales']
              }
              onPersistLayout={handlePersistLayout}
              onGlobalSearchChange={setGlobalSearch}
              onSelectCompany={handleSelectCompany}
              onSelectValue={handleSelectValue}
              onExcludeFiscalPeriods9to12={() =>
                setState((prev) => {
                  const alreadyActive = (prev.exclude.fiscalPeriod?.length ?? 0) > 0;
                  return setDimensionExclusion(
                    prev,
                    'fiscalPeriod',
                    alreadyActive ? [] : ['09', '10', '11', '12'],
                    reconcileHierarchy,
                  );
                })
              }
              onSelectSubView={(subView: SalesSubView) =>
                setState((prev) => setActiveSubView(prev, subView))
              }
              onCycleDim={(total: number) =>
                setState((prev) => cyclePeriodDimension(prev, total))
              }
            />
          )}

          {state.activeSheet === 'open-orders' && (
            <OpenOrdersView
              skin={skin}
              state={state}
              rows={filteredOpen}
              allScopedOpen={openOrdersSlice}
              canExportRaw={user.canExportRaw}
              company={state.company}
              persistedLayout={bootstrap.layouts['open-orders']}
              onPersistLayout={handlePersistLayout}
              onSelectCompany={handleSelectCompany}
              onSelectValue={handleSelectValue}
              onClearDim={(dim) => setState((prev) => clearDimension(prev, dim))}
            />
          )}

          {state.activeSheet === 'invoice-search' && (
            <InvoiceSearchView
              skin={skin}
              state={state}
              canViewCost={user.canViewCost}
              canExportRaw={user.canExportRaw}
              persistedLayout={bootstrap.layouts['invoice-search']}
              onPersistLayout={handlePersistLayout}
              onSelectCompany={handleSelectCompany}
            />
          )}

          {state.activeSheet === 'my-reports' && (
            <MyReportsView
              skin={skin}
              state={state}
              canViewCost={user.canViewCost}
              canExportRaw={user.canExportRaw}
              persistedLayout={bootstrap.layouts['my-reports']}
              onPersistLayout={handlePersistLayout}
            />
          )}

          {state.activeSheet === 'master-data' && user.canEditMasterData && (
            <MasterDataView
              skin={skin}
              onMasterDataUpdated={handleMasterDataUpdated}
            />
          )}
        </main>
      </div>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>
          SMI &amp; FFI Sales Analytics BI · {user.displayName} ({user.scopeType}) ·{' '}
          {bootstrap.hanaStatus.mode === 'hana'
            ? 'SAP HANA Live'
            : 'HANA Mirror (请在 bi-gateway-fastify/.env 填入 HANA 连接信息)'}
        </span>
        <span className="font-mono tabular-nums">
          Batch {bootstrap.batchId} · Window {bootstrap.sliceWindowYears.join('/')}
        </span>
      </footer>
    </div>
  );
}

export default BiApp;
