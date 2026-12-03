import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { EChartsOption } from 'echarts';

interface EChartPanelProps {
  option: EChartsOption;
  height?: number | string;
  className?: string;
  onItemClick?: (params: { name?: string; seriesName?: string; value?: unknown }) => void;
}

export function EChartPanel({
  option,
  height = 340,
  className = '',
  onItemClick,
}: EChartPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const clickHandlerRef = useRef(onItemClick);
  clickHandlerRef.current = onItemClick;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    chartRef.current = chart;

    chart.on('click', (params) => {
      clickHandlerRef.current?.({
        name: typeof params.name === 'string' ? params.name : undefined,
        seriesName: typeof params.seriesName === 'string' ? params.seriesName : undefined,
        value: params.value,
      });
    });

    const observer = new ResizeObserver(() => {
      chart.resize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!chartRef.current) return;
    chartRef.current.setOption(option, true);
  }, [option]);

  return (
    <div
      ref={containerRef}
      style={{ height: typeof height === 'number' ? `${height}px` : height }}
      className={`w-full ${className}`}
      data-testid="echart-canvas-container"
    />
  );
}
