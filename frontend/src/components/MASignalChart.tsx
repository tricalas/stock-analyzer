'use client';

import { marketMoney } from '@/lib/market';
import { useMemo } from 'react';
import {
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceDot,
  Legend,
} from 'recharts';
import { cn } from '@/lib/utils';

export interface ChartDataPoint {
  date: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  volume: number;
  ma_20: number | null;
  ma_90: number | null;
  ma_200: number | null;
}

export interface MASignal {
  id: number;
  signal_type: string;
  signal_date: string;
  signal_price: number;
  strategy_name: string;
  return_percent: number | null;
  details: Record<string, unknown>;
}

interface MASignalChartProps {
  market?: string;
  chartData: ChartDataPoint[];
  signals?: MASignal[];
  height?: number;
}

const averages = [
  { key: 'ma_20', label: '20일선', color: '#10b981' },
  { key: 'ma_90', label: '90일선', color: '#a78bfa' },
  { key: 'ma_200', label: '200일선', color: '#f97316' },
] as const;

const COLORS = {
  price: '#3b82f6',      // blue
  buySignal: '#22c55e',  // green
  sellSignal: '#ef4444', // red
};

export default function MASignalChart({
  chartData,
  market = 'US',
  signals = [],
  height = 400,
}: MASignalChartProps) {
  // 시그널을 날짜별로 매핑
  const signalsByDate = useMemo(() => {
    const map: Record<string, MASignal[]> = {};
    signals.forEach((sig) => {
      const dateKey = sig.signal_date.split('T')[0];
      if (!map[dateKey]) map[dateKey] = [];
      map[dateKey].push(sig);
    });
    return map;
  }, [signals]);

  const visibleAverages = useMemo(
    () => averages.filter(({ key }) => chartData.some(point => point[key] != null)),
    [chartData],
  );

  const yDomain = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const point of chartData) {
      for (const value of [point.close, ...averages.map(({ key }) => point[key])]) {
        if (value == null) continue;
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    }
    if (!Number.isFinite(min)) return [0, 1];
    const padding = (max - min || max || 1) * 0.05;
    return [Math.floor(min - padding), Math.ceil(max + padding)];
  }, [chartData]);

  // 시그널 마커용 데이터 포인트
  const signalMarkers = useMemo(() => {
    return signals.map((sig) => {
      const dateKey = sig.signal_date.split('T')[0];
      const dataPoint = chartData.find((d) => d.date === dateKey);
      return {
        ...sig,
        x: dateKey,
        y: dataPoint?.close ?? sig.signal_price,
      };
    });
  }, [signals, chartData]);

  const formatPrice = (value: number) => marketMoney(value, market);

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  };

  const CustomTooltip = ({ active, payload, label }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string }>; label?: string }) => {
    if (!active || !payload || !label) return null;

    const dateSignals = signalsByDate[label] || [];

    return (
      <div className="bg-popover border border-border rounded-lg shadow-lg p-3 text-sm">
        <div className="font-medium mb-2">{label}</div>
        <div className="space-y-1">
          {payload.map((entry, idx) => (
            <div key={idx} className="flex items-center justify-between gap-4">
              <span style={{ color: entry.color }}>{entry.name}</span>
              <span className="font-mono">{formatPrice(entry.value)}</span>
            </div>
          ))}
        </div>
        {dateSignals.length > 0 && (
          <div className="mt-2 pt-2 border-t border-border">
            {dateSignals.map((sig, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span
                  className={cn(
                    'w-2 h-2 rounded-full',
                    sig.signal_type === 'buy' ? 'bg-green-500' : 'bg-red-500'
                  )}
                />
                <span className="text-xs">
                  {sig.strategy_name.replace(/_/g, ' ')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={chartData}
          margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
        >
          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
          <XAxis
            dataKey="date"
            tickFormatter={formatDate}
            tick={{ fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={yDomain}
            tickFormatter={formatPrice}
            tick={{ fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            width={60}
          />
          <Tooltip content={<CustomTooltip />} />
          <Legend
            verticalAlign="top"
            itemSorter={null}
            height={36}
            formatter={(value) => (
              <span className="text-xs text-muted-foreground">{value}</span>
            )}
          />

          {/* 종가 라인 */}
          <Line
            type="monotone"
            dataKey="close"
            name="종가"
            stroke={COLORS.price}
            strokeWidth={2}
            isAnimationActive={false}
            dot={false}
            connectNulls
          />

          {visibleAverages.map(({ key, label, color }) => (
            <Line
              key={key}
              type="monotone"
              dataKey={key}
              name={label}
              stroke={color}
              strokeWidth={1.5}
              isAnimationActive={false}
              dot={false}
              strokeDasharray="5 5"
            />
          ))}

          {/* 시그널 마커 */}
          {signalMarkers.map((marker, idx) => (
            <ReferenceDot
              key={idx}
              x={marker.x}
              y={marker.y}
              r={6}
              fill={marker.signal_type === 'buy' ? COLORS.buySignal : COLORS.sellSignal}
              stroke="white"
              strokeWidth={2}
            />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
