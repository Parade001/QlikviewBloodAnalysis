import { useState } from 'react';
import { Maximize2, X, Image as ImageIcon } from 'lucide-react';
import { QLIKVIEW_SCHEMA_MAPS, type SchemaMapItem } from '../utils/migrationData';
import fullMapImg from '../../0831_Origin_Qlikview_Qvw(面向开发)/SMI_Qlikview_Map/Full_map.png';
import factsInvoicesImg from '../../0831_Origin_Qlikview_Qvw(面向开发)/SMI_Qlikview_Map/factsinvoices.png';
import factsOpenOrdersImg from '../../0831_Origin_Qlikview_Qvw(面向开发)/SMI_Qlikview_Map/factsopenorders.png';
import dimCustomerImg from '../../0831_Origin_Qlikview_Qvw(面向开发)/SMI_Qlikview_Map/dimcustomer.png';
import dimSalesRepsImg from '../../0831_Origin_Qlikview_Qvw(面向开发)/SMI_Qlikview_Map/dimsalesreps.png';
import dimCalendarImg from '../../0831_Origin_Qlikview_Qvw(面向开发)/SMI_Qlikview_Map/dimcalendar.png';
import invoiceQvdMakerImg from '../../0831_Origin_Qlikview_Qvw(面向开发)/SMI_Qlikview_Map/invoiceQVD_maker.png';

const RESOLVED_MAP_URLS: Record<string, string> = {
  'full-map': fullMapImg,
  'facts-invoices': factsInvoicesImg,
  'facts-openorders': factsOpenOrdersImg,
  'dim-customer': dimCustomerImg,
  'dim-salesreps': dimSalesRepsImg,
  'dim-calendar': dimCalendarImg,
  'invoice-qvd-maker': invoiceQvdMakerImg,
};

export function SchemaMapGallery() {
  const [selected, setSelected] = useState<SchemaMapItem>(QLIKVIEW_SCHEMA_MAPS[0]);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});
  const activeSrc = RESOLVED_MAP_URLS[selected.id] || selected.src;

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-200 pb-4 mb-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">原 QlikView 物理血缘图谱原件（SMI_Qlikview_Map）</h1>
            <p className="mt-1 text-sm text-slate-600">
              直接读取仓库原始架构截图作为逆向工程取证依据，左侧切换原表关系图，右侧支持高清原图放大检视。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            全屏放大当前图谱
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Map Selector List */}
          <div className="lg:col-span-4 space-y-1.5">
            {QLIKVIEW_SCHEMA_MAPS.map((map) => {
              const active = map.id === selected.id;
              return (
                <button
                  key={map.id}
                  type="button"
                  onClick={() => setSelected(map)}
                  className={`w-full rounded-lg border px-3.5 py-3 text-left transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50/70 text-slate-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className={`text-xs font-semibold ${active ? 'text-blue-800' : 'text-slate-900'}`}>
                    {map.title}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 leading-relaxed">
                    {map.subtitle}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Map Preview */}
          <div className="lg:col-span-8 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2.5 text-xs">
              <span className="font-semibold text-slate-900 truncate">{selected.title}</span>
              <span className="text-slate-500 whitespace-nowrap ml-3">点击图片可全屏放大</span>
            </div>
            <div className="p-4 flex items-center justify-center min-h-[420px]">
              {brokenIds[selected.id] ? (
                <div className="flex flex-col items-center justify-center py-16 text-center text-slate-500">
                  <ImageIcon className="h-10 w-10 text-slate-400 mb-2" />
                  <p className="text-sm font-medium text-slate-700">{selected.title}</p>
                  <p className="text-xs mt-1">原图加载受限，请直接查阅根目录 SMI_Qlikview_Map 文件夹</p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="block w-full cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                  aria-label={`放大查看 ${selected.title}`}
                >
                  <img
                    src={activeSrc}
                    alt={selected.title}
                    referrerPolicy="no-referrer"
                    onError={() => setBrokenIds((prev) => ({ ...prev, [selected.id]: true }))}
                    className="w-full h-auto max-h-[600px] object-contain rounded bg-white border border-slate-200"
                  />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Lightbox */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selected.title}
          className="fixed inset-0 z-50 flex flex-col bg-slate-950/90 p-4 lg:p-8"
        >
          <div className="flex items-center justify-between pb-3 text-white">
            <div className="text-sm font-semibold truncate pr-4">{selected.title}</div>
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <X className="h-4 w-4" />
              关闭预览
            </button>
          </div>
          <div className="flex-1 overflow-auto rounded-lg bg-white p-4 flex items-center justify-center">
            <img
              src={activeSrc}
              alt={selected.title}
              referrerPolicy="no-referrer"
              className="max-w-none h-auto"
            />
          </div>
        </div>
      )}
    </div>
  );
}
