import { memo, useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { EChartsOption } from 'echarts';

interface EChartPanelProps {
  option: EChartsOption;
  height?: number | string;
  className?: string;
  onItemClick?: (params: { name?: string; seriesName?: string; value?: unknown }) => void;
}

export const EChartPanel = memo(function EChartPanel({
  option,
  height = 340,
  className = '',
  onItemClick,
}: EChartPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const lastOptionRef = useRef<EChartsOption | null>(null);
  const clickHandlerRef = useRef(onItemClick);
  clickHandlerRef.current = onItemClick;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    chartRef.current = chart;
    lastOptionRef.current = null;

    let lastW = Math.round(el.clientWidth);
    let lastH = Math.round(el.clientHeight);

    chart.on('click', (params) => {
      clickHandlerRef.current?.({
        name: typeof params.name === 'string' ? params.name : undefined,
        seriesName: typeof params.seriesName === 'string' ? params.seriesName : undefined,
        value: params.value,
      });
    });

    let rafId: number | null = null;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      const nextW = Math.round(entry ? entry.contentRect.width : el.clientWidth);
      const nextH = Math.round(entry ? entry.contentRect.height : el.clientHeight);
      // Skip when hidden (display: none -> 0x0) or unchanged within 1px
      if (nextW <= 0 || nextH <= 0) return;
      if (Math.abs(nextW - lastW) <= 1 && Math.abs(nextH - lastH) <= 1) return;
      lastW = nextW;
      lastH = nextH;

      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        if (el.clientWidth > 0 && el.clientHeight > 0) {
          chartRef.current?.resize();
        }
      });
    });
    observer.observe(el);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
      lastOptionRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || lastOptionRef.current === option) return;
    lastOptionRef.current = option;
    chart.setOption(option, { notMerge: true, lazyUpdate: true });
  }, [option]);

  return (
    <div
      ref={containerRef}
      style={{ height: typeof height === 'number' ? `${height}px` : height }}
      className={`w-full ${className}`}
      data-testid="echart-canvas-container"
    />
  );
});
