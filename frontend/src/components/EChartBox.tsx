'use client';

import React, { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { EChartsOption } from 'echarts';
import { useTheme } from './ui/ThemeContext';

interface EChartBoxProps {
  option: EChartsOption;
  height?: number;
}

export default function EChartBox({ option, height = 270 }: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const { isDark } = useTheme();

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = echarts.init(containerRef.current, isDark ? 'dark' : undefined);
    chartRef.current = chart;

    const observer = new ResizeObserver(() => {
      chart.resize();
    });
    observer.observe(containerRef.current);

    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, [isDark]);

  useEffect(() => {
    if (chartRef.current) {
      chartRef.current.setOption(
        {
          backgroundColor: 'transparent',
          tooltip: {
            backgroundColor: isDark ? '#0f172a' : '#ffffff',
            borderColor: isDark ? '#334155' : '#e2e8f0',
            textStyle: { color: isDark ? '#f8fafc' : '#0f172a', fontSize: 12 },
            ...(typeof option.tooltip === 'object' && !Array.isArray(option.tooltip)
              ? option.tooltip
              : {}),
          },
          ...option,
        },
        { notMerge: true }
      );
    }
  }, [option, isDark]);

  return <div ref={containerRef} style={{ width: '100%', height: `${height}px` }} />;
}
