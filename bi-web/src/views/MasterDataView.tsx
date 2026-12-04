import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Database, Plus, RefreshCw } from 'lucide-react';
import type { BiSkin } from '../bi-core/types';
import { biApi } from '../bi-core/apiClient';
import { useBiI18n } from '../bi-core/I18nContext';
import { formatDateTimeForLocale } from '../bi-core/i18n';
import { getSkinPalette } from '../components/skinStyles';

interface MasterDataViewProps {
  skin: BiSkin;
  onMasterDataUpdated?: () => void;
}

type MasterType = 'fiscal-calendar' | 'sales-managers' | 'rep-mappings';

interface FiscalRow {
  calDate: string;
  fiscalYear: string;
  fiscalQuarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  fiscalPeriod: string;
  sourceTrack: 'MANWAHCRM_SYNC' | 'WEB_OVERRIDE';
  updatedBy: string;
  updatedAt: string;
}

interface ManagerRow {
  salesManagerId: string;
  salesManagerName: string;
  region: string;
  isActive: number;
  sourceTrack: 'MANWAHCRM_SYNC' | 'WEB_OVERRIDE';
  updatedBy: string;
  updatedAt: string;
}

interface RepMappingRow {
  companyCode: 'SMI' | 'FFI';
  salesRepCode: string;
  salesRepName: string;
  salesManagerId: string;
  salesManagerName: string;
  sourceTrack: 'MANWAHCRM_SYNC' | 'WEB_OVERRIDE';
  updatedBy: string;
  updatedAt: string;
}

const INITIAL_MASTER_ROWS = 100;
const MASTER_ROWS_STEP = 200;

export const MasterDataView = memo(function MasterDataView({
  skin,
  onMasterDataUpdated,
}: MasterDataViewProps) {
  const palette = getSkinPalette(skin);
  const { locale, tx } = useBiI18n();
  const [activeType, setActiveType] = useState<MasterType>('fiscal-calendar');
  const [fiscalRows, setFiscalRows] = useState<FiscalRow[]>([]);
  const [managerRows, setManagerRows] = useState<ManagerRow[]>([]);
  const [mappingRows, setMappingRows] = useState<RepMappingRow[]>([]);
  const [visibleRowLimit, setVisibleRowLimit] = useState(INITIAL_MASTER_ROWS);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedBatchId, setSavedBatchId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const activeControllerRef = useRef<AbortController | null>(null);

  // Forms
  const [fiscalForm, setFiscalForm] = useState({
    calDate: '2026-06-01',
    fiscalYear: '2027',
    fiscalQuarter: 'Q1' as 'Q1' | 'Q2' | 'Q3' | 'Q4',
    fiscalPeriod: '03',
  });
  const [managerForm, setManagerForm] = useState({
    salesManagerId: 'MGR05',
    salesManagerName: 'Sarah Jenkins',
    region: 'Southwest',
    isActive: 1,
  });
  const [mappingForm, setMappingForm] = useState({
    companyCode: 'FFI' as 'SMI' | 'FFI',
    salesRepCode: 'FFI-042',
    salesRepName: 'Jordan Vance',
    salesManagerId: 'MGR01',
    salesManagerName: 'Al Henderson',
  });

  const loadData = useCallback(
    async (type: MasterType) => {
      activeControllerRef.current?.abort();
      const controller = new AbortController();
      activeControllerRef.current = controller;
      setLoading(true);
      setErrorMsg(null);
      try {
        if (type === 'fiscal-calendar') {
          const res = await biApi.getMasterData<FiscalRow>(type, controller.signal);
          if (!controller.signal.aborted) {
            setFiscalRows(res.rows);
            setVisibleRowLimit(INITIAL_MASTER_ROWS);
          }
        } else if (type === 'sales-managers') {
          const res = await biApi.getMasterData<ManagerRow>(type, controller.signal);
          if (!controller.signal.aborted) {
            setManagerRows(res.rows);
            setVisibleRowLimit(INITIAL_MASTER_ROWS);
          }
        } else {
          const res = await biApi.getMasterData<RepMappingRow>(type, controller.signal);
          if (!controller.signal.aborted) {
            setMappingRows(res.rows);
            setVisibleRowLimit(INITIAL_MASTER_ROWS);
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setErrorMsg(
            err instanceof Error ? err.message : tx('加载主数据失败', 'Failed to load master data'),
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [tx],
  );

  useEffect(() => {
    void loadData(activeType);
    return () => {
      activeControllerRef.current?.abort();
    };
  }, [activeType, loadData]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedBatchId(null);
    setErrorMsg(null);
    try {
      const payload =
        activeType === 'fiscal-calendar'
          ? fiscalForm
          : activeType === 'sales-managers'
            ? managerForm
            : mappingForm;
      const res = await biApi.saveMasterData(activeType, payload);
      setSavedBatchId(res.refresh.batchId);
      await loadData(activeType);
      onMasterDataUpdated?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tx('保存失败', 'Save failed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className={`text-xl font-bold tracking-tight ${palette.headingText}`}>
            {tx(
              'Master Data — 3 张手工配置表双轨在线维护 (Admin Only)',
              'Master Data — Dual-Track Online Maintenance (Admin Only)',
            )}
          </h1>
          <div className="text-[11px] text-slate-500">
            {tx(
              '专用写连接池（HANA_WRITE_USER）执行 UPSERT → 立即调用 DW.SP_BUILD_DIM_CALENDAR / SP_LOAD_DIM_SALES_REP 刷新维表与缓存',
              'Dedicated write pool (HANA_WRITE_USER) runs UPSERT and triggers DW.SP_BUILD_DIM_CALENDAR / SP_LOAD_DIM_SALES_REP immediately.',
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadData(activeType)}
          className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {tx('刷新列表', 'Refresh')}
        </button>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {(
          [
            { id: 'fiscal-calendar', label: '1. Fiscal Calendar (ODS.EXCEL_FISCAL_CALENDAR)' },
            { id: 'sales-managers', label: '2. Sales Managers (ODS.EXCEL_SALES_MANAGERS)' },
            { id: 'rep-mappings', label: '3. Manager-Rep Mappings (ODS.EXCEL_SALES_MANAGERS_REPS)' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveType(tab.id);
              setSavedBatchId(null);
              setErrorMsg(null);
            }}
            className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              activeType === tab.id
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Feedback Banner */}
      {savedBatchId && (
        <div className="flex items-center gap-2 rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>
            {tx(
              `已落库并触发增量存储过程刷新（批次 ${savedBatchId}）`,
              `Saved and triggered incremental stored procedure refresh (Batch ${savedBatchId})`,
            )}
          </span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Editor Form */}
      <form onSubmit={handleSave} className={`${palette.panelBorder} p-3`}>
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 mb-2.5">
          <Database className="h-3.5 w-3.5 text-blue-700" />
          <span>
            {tx(
              '新增 / 覆盖 WEB_OVERRIDE 记录（优先于 MANWAHCRM_SYNC 轨道）',
              'Insert / Override WEB_OVERRIDE Record (Takes Precedence Over MANWAHCRM_SYNC)',
            )}
          </span>
        </div>

        {activeType === 'fiscal-calendar' && (
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end">
            <div>
              <label htmlFor="fc-date" className="block text-[11px] font-medium text-slate-600 mb-1">
                Calendar Date
              </label>
              <input
                id="fc-date"
                type="date"
                required
                value={fiscalForm.calDate}
                onChange={(e) => setFiscalForm((f) => ({ ...f, calDate: e.target.value }))}
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-mono"
              />
            </div>
            <div>
              <label htmlFor="fc-fy" className="block text-[11px] font-medium text-slate-600 mb-1">
                Fiscal Year (YYYY)
              </label>
              <input
                id="fc-fy"
                type="text"
                required
                pattern="\d{4}"
                value={fiscalForm.fiscalYear}
                onChange={(e) => setFiscalForm((f) => ({ ...f, fiscalYear: e.target.value }))}
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-mono"
              />
            </div>
            <div>
              <label htmlFor="fc-fq" className="block text-[11px] font-medium text-slate-600 mb-1">
                Fiscal Quarter
              </label>
              <select
                id="fc-fq"
                value={fiscalForm.fiscalQuarter}
                onChange={(e) =>
                  setFiscalForm((f) => ({
                    ...f,
                    fiscalQuarter: e.target.value as 'Q1' | 'Q2' | 'Q3' | 'Q4',
                  }))
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
              >
                <option value="Q1">Q1</option>
                <option value="Q2">Q2</option>
                <option value="Q3">Q3</option>
                <option value="Q4">Q4</option>
              </select>
            </div>
            <div>
              <label htmlFor="fc-fp" className="block text-[11px] font-medium text-slate-600 mb-1">
                Fiscal Period (01–12)
              </label>
              <input
                id="fc-fp"
                type="text"
                required
                pattern="(0[1-9]|1[0-2])"
                value={fiscalForm.fiscalPeriod}
                onChange={(e) => setFiscalForm((f) => ({ ...f, fiscalPeriod: e.target.value }))}
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1 rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              {saving ? tx('保存中...', 'Saving...') : tx('UPSERT 并刷新', 'UPSERT & Refresh')}
            </button>
          </div>
        )}

        {activeType === 'sales-managers' && (
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end">
            <div>
              <label htmlFor="sm-id" className="block text-[11px] font-medium text-slate-600 mb-1">
                Manager ID
              </label>
              <input
                id="sm-id"
                type="text"
                required
                value={managerForm.salesManagerId}
                onChange={(e) => setManagerForm((f) => ({ ...f, salesManagerId: e.target.value }))}
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-mono"
              />
            </div>
            <div>
              <label htmlFor="sm-name" className="block text-[11px] font-medium text-slate-600 mb-1">
                Manager Name
              </label>
              <input
                id="sm-name"
                type="text"
                required
                value={managerForm.salesManagerName}
                onChange={(e) =>
                  setManagerForm((f) => ({ ...f, salesManagerName: e.target.value }))
                }
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
              />
            </div>
            <div>
              <label htmlFor="sm-region" className="block text-[11px] font-medium text-slate-600 mb-1">
                Region
              </label>
              <input
                id="sm-region"
                type="text"
                required
                value={managerForm.region}
                onChange={(e) => setManagerForm((f) => ({ ...f, region: e.target.value }))}
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
              />
            </div>
            <div>
              <label htmlFor="sm-active" className="block text-[11px] font-medium text-slate-600 mb-1">
                Status
              </label>
              <select
                id="sm-active"
                value={managerForm.isActive}
                onChange={(e) =>
                  setManagerForm((f) => ({ ...f, isActive: Number(e.target.value) }))
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                <option value={1}>Active (1)</option>
                <option value={0}>Inactive (0)</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1 rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              {saving ? tx('保存中...', 'Saving...') : tx('UPSERT 并刷新', 'UPSERT & Refresh')}
            </button>
          </div>
        )}

        {activeType === 'rep-mappings' && (
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end">
            <div>
              <label htmlFor="rm-co" className="block text-[11px] font-medium text-slate-600 mb-1">
                Company
              </label>
              <select
                id="rm-co"
                value={mappingForm.companyCode}
                onChange={(e) =>
                  setMappingForm((f) => ({
                    ...f,
                    companyCode: e.target.value as 'SMI' | 'FFI',
                  }))
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
              >
                <option value="SMI">SMI</option>
                <option value="FFI">FFI</option>
              </select>
            </div>
            <div>
              <label htmlFor="rm-code" className="block text-[11px] font-medium text-slate-600 mb-1">
                Rep Code
              </label>
              <input
                id="rm-code"
                type="text"
                required
                value={mappingForm.salesRepCode}
                onChange={(e) => setMappingForm((f) => ({ ...f, salesRepCode: e.target.value }))}
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-mono"
              />
            </div>
            <div>
              <label htmlFor="rm-rep" className="block text-[11px] font-medium text-slate-600 mb-1">
                Rep Name
              </label>
              <input
                id="rm-rep"
                type="text"
                required
                value={mappingForm.salesRepName}
                onChange={(e) => setMappingForm((f) => ({ ...f, salesRepName: e.target.value }))}
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
              />
            </div>
            <div>
              <label htmlFor="rm-mgrid" className="block text-[11px] font-medium text-slate-600 mb-1">
                Manager ID
              </label>
              <input
                id="rm-mgrid"
                type="text"
                required
                value={mappingForm.salesManagerId}
                onChange={(e) => setMappingForm((f) => ({ ...f, salesManagerId: e.target.value }))}
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-mono"
              />
            </div>
            <div>
              <label htmlFor="rm-mgrname" className="block text-[11px] font-medium text-slate-600 mb-1">
                Manager Name
              </label>
              <input
                id="rm-mgrname"
                type="text"
                required
                value={mappingForm.salesManagerName}
                onChange={(e) =>
                  setMappingForm((f) => ({ ...f, salesManagerName: e.target.value }))
                }
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1 rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              {saving ? tx('保存中...', 'Saving...') : 'UPSERT'}
            </button>
          </div>
        )}
      </form>

      {/* Master Data Table */}
      <section className={palette.panelBorder}>
        <div className={`px-3 py-1.5 text-xs flex items-center justify-between ${palette.panelHeader}`}>
          <span>{tx('当前双轨主数据记录', 'Current Dual-Track Master Data Records')}</span>
          <span className="text-[11px] opacity-90 tabular-nums">
            {activeType === 'fiscal-calendar'
              ? `${fiscalRows.length} rows`
              : activeType === 'sales-managers'
                ? `${managerRows.length} rows`
                : `${mappingRows.length} rows`}
          </span>
        </div>

        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          {activeType === 'fiscal-calendar' && (
            <table className="w-full text-xs border-collapse tabular-nums">
              <thead className="sticky top-0 z-10">
                <tr className={palette.tableHeaderBg}>
                  <th className="px-3 py-1.5 text-left">Calendar Date</th>
                  <th className="px-3 py-1.5 text-left">Fiscal Year</th>
                  <th className="px-3 py-1.5 text-left">Fiscal Quarter</th>
                  <th className="px-3 py-1.5 text-left">Fiscal Period</th>
                  <th className="px-3 py-1.5 text-left">Source Track</th>
                  <th className="px-3 py-1.5 text-left">Updated By</th>
                  <th className="px-3 py-1.5 text-left">Updated At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fiscalRows.slice(0, visibleRowLimit).map((r) => (
                  <tr key={r.calDate} className="hover:bg-slate-50">
                    <td className="px-3 py-1.5 font-mono font-medium">{r.calDate}</td>
                    <td className="px-3 py-1.5 font-mono">{r.fiscalYear}</td>
                    <td className="px-3 py-1.5 font-mono">{r.fiscalQuarter}</td>
                    <td className="px-3 py-1.5 font-mono">{r.fiscalPeriod}</td>
                    <td
                      className={`px-3 py-1.5 font-mono text-[11px] font-semibold ${
                        r.sourceTrack === 'WEB_OVERRIDE' ? 'text-blue-700' : 'text-slate-600'
                      }`}
                    >
                      {r.sourceTrack}
                    </td>
                    <td className="px-3 py-1.5">{r.updatedBy}</td>
                    <td className="px-3 py-1.5 font-mono text-slate-500">
                      {formatDateTimeForLocale(r.updatedAt, locale)}
                    </td>
                  </tr>
                ))}
                {fiscalRows.length > visibleRowLimit && (
                  <tr>
                    <td colSpan={7} className="bg-slate-50 px-3 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => setVisibleRowLimit((n) => n + MASTER_ROWS_STEP)}
                        className="rounded border border-blue-200 bg-white px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                      >
                        {tx(
                          `加载更多记录 (+${Math.min(MASTER_ROWS_STEP, fiscalRows.length - visibleRowLimit)}，剩余 ${fiscalRows.length - visibleRowLimit} 行)`,
                          `Show more rows (+${Math.min(MASTER_ROWS_STEP, fiscalRows.length - visibleRowLimit)}, ${fiscalRows.length - visibleRowLimit} left)`,
                        )}
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {activeType === 'sales-managers' && (
            <table className="w-full text-xs border-collapse tabular-nums">
              <thead className="sticky top-0 z-10">
                <tr className={palette.tableHeaderBg}>
                  <th className="px-3 py-1.5 text-left">Manager ID</th>
                  <th className="px-3 py-1.5 text-left">Manager Name</th>
                  <th className="px-3 py-1.5 text-left">Region</th>
                  <th className="px-3 py-1.5 text-left">Active</th>
                  <th className="px-3 py-1.5 text-left">Source Track</th>
                  <th className="px-3 py-1.5 text-left">Updated By</th>
                  <th className="px-3 py-1.5 text-left">Updated At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {managerRows.slice(0, visibleRowLimit).map((r) => (
                  <tr key={r.salesManagerId} className="hover:bg-slate-50">
                    <td className="px-3 py-1.5 font-mono font-medium">{r.salesManagerId}</td>
                    <td className="px-3 py-1.5 font-medium">{r.salesManagerName}</td>
                    <td className="px-3 py-1.5">{r.region}</td>
                    <td className="px-3 py-1.5 font-mono">{r.isActive === 1 ? 'Active' : 'Inactive'}</td>
                    <td
                      className={`px-3 py-1.5 font-mono text-[11px] font-semibold ${
                        r.sourceTrack === 'WEB_OVERRIDE' ? 'text-blue-700' : 'text-slate-600'
                      }`}
                    >
                      {r.sourceTrack}
                    </td>
                    <td className="px-3 py-1.5">{r.updatedBy}</td>
                    <td className="px-3 py-1.5 font-mono text-slate-500">
                      {formatDateTimeForLocale(r.updatedAt, locale)}
                    </td>
                  </tr>
                ))}
                {managerRows.length > visibleRowLimit && (
                  <tr>
                    <td colSpan={7} className="bg-slate-50 px-3 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => setVisibleRowLimit((n) => n + MASTER_ROWS_STEP)}
                        className="rounded border border-blue-200 bg-white px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                      >
                        {tx(
                          `加载更多记录 (+${Math.min(MASTER_ROWS_STEP, managerRows.length - visibleRowLimit)}，剩余 ${managerRows.length - visibleRowLimit} 行)`,
                          `Show more rows (+${Math.min(MASTER_ROWS_STEP, managerRows.length - visibleRowLimit)}, ${managerRows.length - visibleRowLimit} left)`,
                        )}
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {activeType === 'rep-mappings' && (
            <table className="w-full text-xs border-collapse tabular-nums">
              <thead className="sticky top-0 z-10">
                <tr className={palette.tableHeaderBg}>
                  <th className="px-3 py-1.5 text-left">Company</th>
                  <th className="px-3 py-1.5 text-left">Rep Code</th>
                  <th className="px-3 py-1.5 text-left">Sales Rep Name</th>
                  <th className="px-3 py-1.5 text-left">Manager ID</th>
                  <th className="px-3 py-1.5 text-left">Manager Name</th>
                  <th className="px-3 py-1.5 text-left">Source Track</th>
                  <th className="px-3 py-1.5 text-left">Updated By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {mappingRows.slice(0, visibleRowLimit).map((r) => (
                  <tr key={`${r.companyCode}-${r.salesRepCode}`} className="hover:bg-slate-50">
                    <td className="px-3 py-1.5 font-mono font-semibold">{r.companyCode}</td>
                    <td className="px-3 py-1.5 font-mono">{r.salesRepCode}</td>
                    <td className="px-3 py-1.5 font-medium">{r.salesRepName}</td>
                    <td className="px-3 py-1.5 font-mono">{r.salesManagerId}</td>
                    <td className="px-3 py-1.5">{r.salesManagerName}</td>
                    <td
                      className={`px-3 py-1.5 font-mono text-[11px] font-semibold ${
                        r.sourceTrack === 'WEB_OVERRIDE' ? 'text-blue-700' : 'text-slate-600'
                      }`}
                    >
                      {r.sourceTrack}
                    </td>
                    <td className="px-3 py-1.5">{r.updatedBy}</td>
                  </tr>
                ))}
                {mappingRows.length > visibleRowLimit && (
                  <tr>
                    <td colSpan={7} className="bg-slate-50 px-3 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => setVisibleRowLimit((n) => n + MASTER_ROWS_STEP)}
                        className="rounded border border-blue-200 bg-white px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                      >
                        {tx(
                          `加载更多记录 (+${Math.min(MASTER_ROWS_STEP, mappingRows.length - visibleRowLimit)}，剩余 ${mappingRows.length - visibleRowLimit} 行)`,
                          `Show more rows (+${Math.min(MASTER_ROWS_STEP, mappingRows.length - visibleRowLimit)}, ${mappingRows.length - visibleRowLimit} left)`,
                        )}
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
});
