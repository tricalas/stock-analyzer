'use client';

import { useState, type PointerEvent } from 'react';
import { Expand } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { marketMoney } from '@/lib/market';
import type { ChartCandle } from '@/lib/api';

function plot(bars: ChartCandle[], width: number, height: number) {
  const step = (width - 18) / bars.length;
  const min = Math.min(...bars.map(b => Math.min(b.low, b.ma90 ?? b.low, b.ma200 ?? b.low)));
  const max = Math.max(...bars.map(b => Math.max(b.high, b.ma90 ?? b.high, b.ma200 ?? b.high)));
  const x = (i: number) => +(9 + step * (i + 0.5)).toFixed(2);
  const y = (price: number) => +(27 + (max - price) / (max - min || 1) * (height - 39)).toFixed(2);
  // Batch by color so a gallery needs only four SVG paths for the daily candles per stock.
  const candles = [{ wick: '', body: '' }, { wick: '', body: '' }];
  const lines = { ma90: '', ma200: '' };
  bars.forEach((b, i) => {
    const candle = candles[b.close >= b.open ? 0 : 1];
    const top = y(Math.max(b.open, b.close));
    candle.wick += 'M' + x(i) + ',' + y(b.high) + 'V' + y(b.low);
    candle.body += 'M' + x(i) + ',' + top + 'V' + Math.max(top + 0.7, y(Math.min(b.open, b.close)));
    for (const key of ['ma90', 'ma200'] as const) {
      if (b[key] != null) lines[key] += (bars[i - 1]?.[key] == null ? 'M' : 'L') + x(i) + ',' + y(b[key]);
    }
  });
  return { x, y, step, candles, lines };
}

type ChartMarker = { date: string; label: string; valueKey?: 'close' | 'ma90' | 'ma200' };
type Milestone = { date: string; label: string; color: string };
type ChartEvent = Milestone & { index: number };

function EventLabels({ events, select, active }: {
  events: ChartEvent[]; select?: (i: number) => void; active?: number;
}) {
  return <span className="flex gap-1">
    {events.map(({ label, date, color, index }) => {
      const content = <>
        <span className="block text-xs font-semibold">{label}</span>
        <span className="block text-[11px] tabular-nums">{date.slice(2).replaceAll('-', '.')}</span>
        {index < 0 && <span className="block text-[10px]">일봉 없음</span>}
      </>;
      const style = 'min-w-0 flex-1 rounded-md bg-current/5 py-1 text-center ' + color;
      return select
        ? <button key={label} type="button" disabled={index < 0} aria-pressed={active === index}
            className={style + ' hover:bg-current/10 aria-pressed:ring-1 disabled:opacity-60'}
            onClick={() => select(index)}>{content}</button>
        : <span key={label} className={style}>{content}</span>;
    })}
  </span>;
}

function Candles({ bars, hit, marker, events, compact, active, onMove }: {
  bars: ChartCandle[]; hit: number; marker?: ChartMarker; events?: ChartEvent[]; compact?: boolean;
  active?: number; onMove?: (index: number) => void;
}) {
  const width = onMove ? 660 : 320;
  const height = onMove ? 280 : 184;
  const { x, y, step, candles, lines } = plot(bars, width, height);
  const hitX = x(hit);
  const labelX = Math.min(width - 27, hitX);
  function selectBar(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const position = (event.clientX - rect.left) / rect.width * width;
    onMove?.(Math.max(0, Math.min(bars.length - 1, Math.floor((position - 9) / step))));
  }
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={onMove ? 'w-full cursor-crosshair touch-pan-y' : 'w-full'}
      aria-hidden="true" onPointerMove={onMove && selectBar} onPointerDown={onMove && selectBar}>
      {[0, 1, 2, 3].map(i => <path key={i} d={`M0 ${25 + (height - 36) * i / 3}H${width}`} stroke="currentColor" className="text-border" strokeDasharray="3 3" />)}
      {candles.map(({ wick, body }, index) => (
        <g key={index} stroke="currentColor" className={index === 0 ? 'text-rose-500' : 'text-blue-500'}>
          <path d={wick} strokeWidth={onMove ? 1 : 0.8} />
          <path d={body} strokeWidth={step * 0.74} />
        </g>
      ))}
      {lines.ma200 && <path d={lines.ma200} stroke="currentColor" className="text-orange-500 dark:text-orange-400" strokeWidth={onMove ? 2.5 : 1.8} fill="none" />}
      <path d={lines.ma90} stroke="currentColor" className="text-violet-600 dark:text-violet-400" strokeWidth={onMove ? 2.5 : 1.8} fill="none" />
      {marker && hit >= 0 && <g className="text-emerald-600 dark:text-emerald-400">
        <path d={`M${hitX} 18V${height - 4}`} stroke="currentColor" strokeDasharray="3 2" />
        <circle cx={hitX} cy={y(bars[hit][marker.valueKey ?? 'close'] ?? bars[hit].close)} r={onMove ? 5 : 3.6} fill="currentColor" stroke="var(--card)" strokeWidth="1.5" />
        <rect x={labelX - 24} y="1" width="48" height="18" rx="5" fill="currentColor" fillOpacity=".13" />
        <text x={labelX} y="14" fontWeight="600" fontSize="11" fill="currentColor" textAnchor="middle">{marker.label}</text>
      </g>}
      {/* Fixed label slots keep consecutive sessions legible. Points stay on the exact close. */}
      {events?.map(({ index, label, color, date }, slot) => {
        if (index < 0) return null;
        const cx = x(index), cy = y(bars[index].close);
        const from = width * (slot + 0.5) / events.length;
        return <g key={label} className={color}>
          <title>{label} · {date}</title>
          {!compact && <>
            <path d={`M${from} 0 L${cx} 22`} stroke="currentColor" strokeWidth="1.2" opacity=".8" />
            <path d={`M${cx} 22 V${cy}`} stroke="currentColor" opacity=".8" strokeDasharray="3 2" />
          </>}
          <circle cx={cx} cy={cy} r={onMove ? 5 : compact ? 7 : 3.8} fill="currentColor" stroke="var(--card)" strokeWidth="1.4" />
        </g>;
      })}
      {active != null && <g stroke="currentColor" opacity=".75">
        <path d={`M${x(active)} 20V${height}M0 ${y(bars[active].close)}H${width}`} strokeDasharray="3 3" />
        <circle cx={x(active)} cy={y(bars[active].close)} r="3" fill="var(--card)" />
      </g>}
    </svg>
  );
}

function ExpandedChart({ bars, hit, marker, events, market }: {
  bars: ChartCandle[]; hit: number; marker?: ChartMarker; events?: ChartEvent[]; market: string;
}) {
  const initial = hit >= 0 ? hit : bars.length - 1;
  const [active, setActive] = useState(initial);
  const bar = bars[active] ?? bars[initial];
  return (
    <>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums" aria-live="polite">
        <strong>{bar.date}</strong>
        <span>시가 {marketMoney(bar.open, market)}</span><span>고가 {marketMoney(bar.high, market)}</span>
        <span>저가 {marketMoney(bar.low, market)}</span><strong>종가 {marketMoney(bar.close, market)}</strong>
        <span className="text-violet-600 dark:text-violet-400">90일선 {bar.ma90 == null ? '—' : marketMoney(bar.ma90, market)}</span>
        <span className="text-orange-600 dark:text-orange-400">200일선 {bar.ma200 == null ? '이력 부족' : marketMoney(bar.ma200, market)}</span>
      </div>
      <div>
        {events && <EventLabels events={events} select={setActive} active={active} />}
        <Candles bars={bars} hit={hit} marker={marker} events={events} active={active} onMove={setActive} />
      </div>
      <input type="range" className="w-full accent-violet-600" aria-label="거래일 선택" aria-valuetext={bar.date}
        min="0" max={bars.length - 1} value={active} onChange={e => setActive(+e.target.value)} />
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{bars[0].date}</span>
        <button className="rounded-md bg-emerald-500/10 px-2 py-1.5 font-medium text-emerald-700 dark:text-emerald-400" onClick={() => setActive(events ? bars.length - 1 : initial)}>{marker && hit >= 0 ? marker.label + '일로' : '마지막 거래일로'}</button>
        <span>{bars[bars.length - 1].date}</span>
      </div>
    </>
  );
}

export default function CandleChart({ item, bars, marker, milestones, compact, children, loading, failed }: {
  item: { name: string; symbol: string; market: string };
  bars: ChartCandle[];
  marker?: ChartMarker;
  milestones?: Milestone[];
  compact?: boolean;
  children?: React.ReactNode;
  loading?: boolean;
  failed?: boolean;
}) {
  const events = milestones?.map(m => ({ ...m, index: bars.findIndex(b => b.date === m.date) }));
  const hit = marker ? bars.findIndex(b => b.date === marker.date) : events?.at(-1)?.index ?? -1;
  const note = marker && hit >= 0 ? ` · ${marker.date} ${marker.label}` : '';
  const eventNote = events?.map(e => ' · ' + e.label + ' ' + e.date).join('') ?? '';
  const last = bars[bars.length - 1];
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="group block w-full rounded-lg bg-muted/25 py-1 @min-[225px]/pick:px-1 @min-[225px]/pick:py-2 ring-inset hover:ring-1 hover:ring-border"
          aria-label={`${item.name} 차트 확대${note}${eventNote}`}>
          {!last ? <span className="grid aspect-[2/1] place-items-center text-xs text-muted-foreground">{loading ? '로딩 중…' : failed ? '조회 실패' : '일봉 부족'}</span> : <>
          {events && !compact && <EventLabels events={events} />}
          <Candles bars={bars} hit={hit} marker={marker} events={events} compact={compact} />
          <span className="hidden @min-[225px]/pick:flex items-center justify-between px-1 text-[11px] tabular-nums text-muted-foreground">
            <span>{bars[0].date.slice(5).replace('-', '/')}</span>
            <span className="inline-flex items-center gap-1"><span className="h-0.5 w-4 bg-violet-600 dark:bg-violet-400" />90일선{last.ma90 == null && ' —'}</span>
            <span className="inline-flex items-center gap-1"><span className="h-0.5 w-4 bg-orange-500 dark:bg-orange-400" />200일선{last.ma200 == null && ' —'}</span>
            <span className="inline-flex items-center gap-1">{last.date.slice(5).replace('-', '/')}<Expand className="size-3.5 group-hover:text-foreground" /></span>
          </span>
          </>}
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
        <DialogTitle className="pr-6">{item.name} · {item.symbol}</DialogTitle>
        <DialogDescription>{last ? `${last.date}까지 ${bars.length}거래일 일봉${note}` : '확정 일봉을 표시할 수 없습니다.'}</DialogDescription>
        {last && <ExpandedChart key={bars[0].date + last.date} bars={bars} events={events} hit={hit} marker={marker} market={item.market} />}
        {children}
      </DialogContent>
    </Dialog>
  );
}
