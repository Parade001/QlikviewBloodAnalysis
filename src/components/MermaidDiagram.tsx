import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import mermaid from 'mermaid';
import {
  Check,
  Code2,
  Copy,
  Download,
  Maximize2,
  RotateCcw,
  ScanSearch,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

let mermaidInitialized = false;

function ensureMermaidInit() {
  if (mermaidInitialized) return;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'loose',
    theme: 'base',
    fontFamily: "'DM Sans', 'PingFang SC', 'Microsoft YaHei', sans-serif",
    themeVariables: {
      primaryColor: '#eff6ff',
      primaryTextColor: '#0f172a',
      primaryBorderColor: '#93c5fd',
      lineColor: '#64748b',
      secondaryColor: '#f8fafc',
      tertiaryColor: '#ffffff',
      clusterBkg: '#f8fafc',
      clusterBorder: '#cbd5e1',
      edgeLabelBackground: '#ffffff',
      fontSize: '13px',
    },
    flowchart: {
      htmlLabels: true,
      useMaxWidth: false,
      curve: 'basis',
      padding: 20,
      nodeSpacing: 36,
      rankSpacing: 64,
      diagramPadding: 20,
    },
    er: {
      useMaxWidth: false,
      entityPadding: 18,
      minEntityWidth: 120,
      fontSize: 13,
      diagramPadding: 20,
    },
    gantt: {
      useMaxWidth: false,
      fontSize: 12,
      barHeight: 22,
      barGap: 6,
      leftPadding: 160,
    },
  });
  mermaidInitialized = true;
}

interface ParsedSvg {
  markup: string;
  width: number;
  height: number;
}

/**
 * Extracts intrinsic viewBox dimensions cleanly without XML-re-serializing HTML foreignObjects,
 * adds safe outer padding to viewBox, and sets explicit pixel width/height for razor-sharp zoom.
 */
function normalizeMermaidSvg(rawSvg: string): ParsedSvg {
  let width = 960;
  let height = 540;
  let markup = rawSvg;

  const vbMatch = rawSvg.match(/viewBox="([^"]+)"/i);
  if (vbMatch) {
    const parts = vbMatch[1]
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3])) {
      const pad = 16;
      const vx = parts[0] - pad;
      const vy = parts[1] - pad;
      const vw = Math.max(Math.ceil(parts[2] + pad * 2), 160);
      const vh = Math.max(Math.ceil(parts[3] + pad * 2), 100);
      width = vw;
      height = vh;
      markup = markup.replace(
        /viewBox="[^"]+"/i,
        `viewBox="${vx} ${vy} ${vw} ${vh}"`,
      );
    }
  } else {
    const wMatch = rawSvg.match(/\bwidth="([\d.]+)"/i);
    const hMatch = rawSvg.match(/\bheight="([\d.]+)"/i);
    if (wMatch) width = Math.ceil(parseFloat(wMatch[1]));
    if (hMatch) height = Math.ceil(parseFloat(hMatch[1]));
  }

  // Strip Mermaid's inline max-width restriction on the root <svg> tag and set explicit natural pixel dimensions
  markup = markup.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    const cleaned = attrs
      .replace(/\bwidth="[^"]*"/gi, '')
      .replace(/\bheight="[^"]*"/gi, '')
      .replace(/\bstyle="[^"]*"/gi, '');
    return `<svg${cleaned} width="${width}" height="${height}" style="width:${width}px;height:${height}px;max-width:none;">`;
  });

  return { markup, width, height };
}

function detectDiagramLabel(chart: string): string {
  const trimmed = chart.trim();
  if (/^erDiagram\b/i.test(trimmed)) return 'ER 实体关系矢量图 (Mermaid)';
  if (/^gantt\b/i.test(trimmed)) return '项目里程碑甘特图 (Mermaid)';
  if (/^(flowchart|graph)\b/i.test(trimmed)) return '架构 / 血缘流程矢量图 (Mermaid)';
  return '架构 / 关系矢量图 (Mermaid)';
}

interface MermaidDiagramProps {
  chart: string;
}

export function MermaidDiagram({ chart }: MermaidDiagramProps) {
  const reactId = useId().replace(/:/g, '');
  const [parsed, setParsed] = useState<ParsedSvg | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inlineScale, setInlineScale] = useState<number>(1);
  const [inlineContainerWidth, setInlineContainerWidth] = useState<number>(680);
  const [showSource, setShowSource] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const inlineBoxRef = useRef<HTMLDivElement | null>(null);

  // Fullscreen Interactive Lightbox state
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);
  const [modalScale, setModalScale] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const dragOriginRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const diagramLabel = useMemo(() => detectDiagramLabel(chart), [chart]);

  useEffect(() => {
    const el = inlineBoxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 120) setInlineContainerWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [parsed, showSource]);

  useEffect(() => {
    let cancelled = false;
    ensureMermaidInit();

    async function renderChart() {
      try {
        if (typeof document !== 'undefined' && 'fonts' in document) {
          await document.fonts.ready;
        }
        const renderId = `mmd-${reactId}-${Date.now()}`;
        const { svg: renderedSvg } = await mermaid.render(renderId, chart.trim());
        if (!cancelled) {
          setParsed(normalizeMermaidSvg(renderedSvg));
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '图表渲染失败');
          setParsed(null);
        }
      }
    }

    renderChart();
    return () => {
      cancelled = true;
    };
  }, [chart, reactId]);

  const computeFitModalScale = useCallback(() => {
    if (!parsed) return 1;
    const availW = Math.max(window.innerWidth - 112, 360);
    const availH = Math.max(window.innerHeight - 156, 260);
    const fitW = availW / parsed.width;
    const fitH = availH / parsed.height;
    const fit = Math.min(fitW, fitH, 1.35);
    return Math.max(0.25, Number(fit.toFixed(2)));
  }, [parsed]);

  const openLightbox = useCallback(() => {
    if (!parsed) return;
    setModalScale(computeFitModalScale());
    setPan({ x: 0, y: 0 });
    setLightboxOpen(true);
  }, [parsed, computeFitModalScale]);

  const resetToFit = useCallback(() => {
    setModalScale(computeFitModalScale());
    setPan({ x: 0, y: 0 });
  }, [computeFitModalScale]);

  const resetToActualSize = useCallback(() => {
    setModalScale(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Lock background scroll & support ESC / +/- / 0 shortcuts while Lightbox is open
  useEffect(() => {
    if (!lightboxOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
      } else if (e.key === '+' || e.key === '=') {
        setModalScale((s) => Math.min(4, Number((s + 0.2).toFixed(2))));
      } else if (e.key === '-') {
        setModalScale((s) => Math.max(0.25, Number((s - 0.2).toFixed(2))));
      } else if (e.key === '0') {
        resetToFit();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [lightboxOpen, resetToFit]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(chart);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback unavailable
    }
  };

  const handleDownloadSvg = () => {
    if (!parsed) return;
    const blob = new Blob([parsed.markup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `diagram-${reactId}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleLightboxWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setModalScale((s) => Math.min(4, Math.max(0.25, Number((s * factor).toFixed(2)))));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragOriginRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragOriginRef.current) return;
    const dx = e.clientX - dragOriginRef.current.x;
    const dy = e.clientY - dragOriginRef.current.y;
    setPan({ x: dragOriginRef.current.panX + dx, y: dragOriginRef.current.panY + dy });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragOriginRef.current = null;
  };

  // Compute inline auto-fit display dimensions using the real measured container width so nothing clips at 100%
  const inlineDisplayDims = useMemo(() => {
    if (!parsed) return null;
    const availW = Math.max(inlineContainerWidth - 40, 260);
    const baseFit = parsed.width > availW ? availW / parsed.width : 1;
    const effective = baseFit * inlineScale;
    return {
      width: Math.round(parsed.width * effective),
      height: Math.round(parsed.height * effective),
      effectiveScale: effective,
    };
  }, [parsed, inlineScale, inlineContainerWidth]);

  return (
    <>
      <div className="my-5 rounded-lg border border-slate-200 bg-white overflow-hidden">
        {/* Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-medium text-slate-800 whitespace-nowrap">{diagramLabel}</span>
            {parsed && !showSource && (
              <span className="hidden sm:inline text-[11px] text-slate-400 whitespace-nowrap">
                · 点击图形可全屏放大拖拽预览
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!showSource && parsed && (
              <>
                <button
                  type="button"
                  onClick={() => setInlineScale((s) => Math.max(0.6, Number((s - 0.2).toFixed(2))))}
                  aria-label="缩小图表"
                  className="inline-flex items-center justify-center rounded px-2 py-1 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition-colors"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="w-11 text-center font-mono tabular-nums text-slate-600">
                  {Math.round(inlineScale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setInlineScale((s) => Math.min(2.2, Number((s + 0.2).toFixed(2))))}
                  aria-label="放大图表"
                  className="inline-flex items-center justify-center rounded px-2 py-1 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition-colors"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setInlineScale(1)}
                  aria-label="重置缩放"
                  className="inline-flex items-center justify-center rounded px-2 py-1 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <span className="mx-1 h-3.5 w-px bg-slate-300" aria-hidden="true" />
                <button
                  type="button"
                  onClick={openLightbox}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-blue-700 hover:bg-blue-50 hover:text-blue-900 transition-colors whitespace-nowrap"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  全屏预览
                </button>
                <span className="mx-1 h-3.5 w-px bg-slate-300" aria-hidden="true" />
              </>
            )}

            <button
              type="button"
              onClick={() => setShowSource((v) => !v)}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              <Code2 className="h-3.5 w-3.5" />
              {showSource ? '查看图形' : '源码'}
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? '已复制' : '复制'}
            </button>
          </div>
        </div>

        {/* Diagram Body */}
        {showSource ? (
          <pre className="overflow-x-auto bg-slate-950 p-4 text-xs leading-relaxed text-slate-100">
            <code>{chart}</code>
          </pre>
        ) : error ? (
          <div className="p-4 text-xs text-red-700 bg-red-50">
            <p className="font-medium mb-2">图表解析提示：{error}</p>
            <pre className="overflow-x-auto rounded border border-red-200 bg-white p-3 text-slate-700">
              <code>{chart}</code>
            </pre>
          </div>
        ) : !parsed || !inlineDisplayDims ? (
          <div className="flex h-40 items-center justify-center text-xs text-slate-500">
            正在渲染矢量架构图...
          </div>
        ) : (
          <div
            ref={inlineBoxRef}
            onClick={openLightbox}
            role="button"
            tabIndex={0}
            aria-label={`点击全屏放大预览${diagramLabel}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openLightbox();
              }
            }}
            className="mermaid-canvas group relative overflow-auto max-h-[680px] bg-white p-5 cursor-zoom-in transition-colors hover:bg-slate-50/40 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500"
          >
            <div
              className="mx-auto relative"
              style={{
                width: `${inlineDisplayDims.width}px`,
                height: `${inlineDisplayDims.height}px`,
              }}
            >
              <div
                style={{
                  width: `${parsed.width}px`,
                  height: `${parsed.height}px`,
                  transform: `scale(${inlineDisplayDims.effectiveScale})`,
                  transformOrigin: 'top left',
                }}
                dangerouslySetInnerHTML={{ __html: parsed.markup }}
              />
            </div>

            <div className="pointer-events-none sticky bottom-2 float-right mt-2 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white/95 px-2.5 py-1 text-[11px] font-medium text-slate-600 shadow-xs opacity-85 group-hover:opacity-100 group-hover:text-blue-700 group-hover:border-blue-200 transition-all">
              <ScanSearch className="h-3.5 w-3.5" />
              点击放大预览
            </div>
          </div>
        )}
      </div>

      {/* Fullscreen Interactive Lightbox Preview Modal */}
      {lightboxOpen && parsed && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-slate-950/85 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`全屏预览：${diagramLabel}`}
        >
          {/* Modal Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 bg-slate-900/95 px-5 py-3 text-xs text-slate-200">
            <div className="flex items-center gap-3 min-w-0">
              <span className="font-semibold text-white whitespace-nowrap">{diagramLabel}</span>
              <span className="hidden md:inline text-slate-400 whitespace-nowrap">
                滚轮缩放 · 按住画布拖拽平移 · ESC 退出
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setModalScale((s) => Math.max(0.25, Number((s - 0.2).toFixed(2))))
                }
                aria-label="全屏缩小"
                className="inline-flex items-center justify-center rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-slate-200 hover:bg-slate-700 hover:text-white transition-colors"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="w-12 text-center font-mono tabular-nums text-slate-100">
                {Math.round(modalScale * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  setModalScale((s) => Math.min(4, Number((s + 0.2).toFixed(2))))
                }
                aria-label="全屏放大"
                className="inline-flex items-center justify-center rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-slate-200 hover:bg-slate-700 hover:text-white transition-colors"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={resetToFit}
                className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-slate-200 hover:bg-slate-700 hover:text-white transition-colors whitespace-nowrap"
              >
                适应窗口
              </button>
              <button
                type="button"
                onClick={resetToActualSize}
                className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-slate-200 hover:bg-slate-700 hover:text-white transition-colors whitespace-nowrap"
              >
                1:1 原比例
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-slate-200 hover:bg-slate-700 hover:text-white transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                导出 SVG
              </button>

              <span className="mx-1 h-4 w-px bg-slate-700" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="关闭全屏预览"
                className="inline-flex items-center gap-1 rounded-md bg-white px-3 py-1.5 font-medium text-slate-900 hover:bg-slate-200 transition-colors whitespace-nowrap"
              >
                <X className="h-3.5 w-3.5" />
                关闭
              </button>
            </div>
          </div>

          {/* Interactive Pannable / Zoomable Viewport */}
          <div
            onWheel={handleLightboxWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`mermaid-canvas flex-1 overflow-hidden flex items-center justify-center select-none ${
              isDragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            <div
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${modalScale})`,
                transformOrigin: 'center center',
              }}
              className="rounded-xl bg-white p-8 shadow-2xl border border-slate-200/80"
            >
              <div
                style={{ width: `${parsed.width}px`, height: `${parsed.height}px` }}
                dangerouslySetInnerHTML={{ __html: parsed.markup }}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
