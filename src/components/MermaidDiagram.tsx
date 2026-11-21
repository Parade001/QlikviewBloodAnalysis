import { useEffect, useId, useState } from 'react';
import mermaid from 'mermaid';
import { Check, Code2, Copy, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';

let mermaidInitialized = false;

function ensureMermaidInit() {
  if (mermaidInitialized) return;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'loose',
    theme: 'base',
    fontFamily: 'Plus Jakarta Sans, DM Sans, PingFang SC, Microsoft YaHei, sans-serif',
    themeVariables: {
      primaryColor: '#eff6ff',
      primaryTextColor: '#0f172a',
      primaryBorderColor: '#93c5fd',
      lineColor: '#64748b',
      secondaryColor: '#f8fafc',
      tertiaryColor: '#ffffff',
      fontSize: '13px',
    },
    flowchart: {
      htmlLabels: true,
      curve: 'basis',
    },
    er: {
      useMaxWidth: true,
    },
  });
  mermaidInitialized = true;
}

interface MermaidDiagramProps {
  chart: string;
}

export function MermaidDiagram({ chart }: MermaidDiagramProps) {
  const reactId = useId().replace(/:/g, '');
  const [svg, setSvg] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [scale, setScale] = useState<number>(1);
  const [showSource, setShowSource] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    ensureMermaidInit();

    async function renderChart() {
      try {
        const renderId = `mmd-${reactId}-${Date.now()}`;
        const { svg: renderedSvg } = await mermaid.render(renderId, chart.trim());
        if (!cancelled) {
          setSvg(renderedSvg);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '图表渲染失败');
          setSvg('');
        }
      }
    }

    renderChart();
    return () => {
      cancelled = true;
    };
  }, [chart, reactId]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(chart);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback unavailable
    }
  };

  return (
    <div className="my-5 rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
        <span className="font-medium text-slate-700 whitespace-nowrap">架构 / 关系矢量图 (Mermaid)</span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.6, Number((s - 0.15).toFixed(2))))}
            aria-label="缩小图表"
            className="inline-flex items-center justify-center rounded px-2 py-1 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition-colors"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-11 text-center font-mono tabular-nums text-slate-600">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(1.6, Number((s + 0.15).toFixed(2))))}
            aria-label="放大图表"
            className="inline-flex items-center justify-center rounded px-2 py-1 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition-colors"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setScale(1)}
            aria-label="重置缩放"
            className="inline-flex items-center justify-center rounded px-2 py-1 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <span className="mx-1 h-3.5 w-px bg-slate-300" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setShowSource((v) => !v)}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            <Code2 className="h-3.5 w-3.5" />
            {showSource ? '查看图形' : '查看源码'}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? '已复制' : '复制源码'}
          </button>
        </div>
      </div>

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
      ) : !svg ? (
        <div className="flex h-40 items-center justify-center text-xs text-slate-500">
          正在渲染矢量架构图...
        </div>
      ) : (
        <div className="overflow-x-auto p-5 bg-white">
          <div
            style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}
            className="inline-block min-w-full transition-transform duration-150"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
      )}
    </div>
  );
}
