'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Search, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { stockApi, type Stock } from '@/lib/api';
import { marketCap, marketName, marketMoney } from '@/lib/market';
import { getNaverChartUrl } from '@/lib/naverStock';
import { Input } from '@/components/ui/input';
import StockTagButtons from './StockTagButtons';
import NaverChartBadge from './NaverChartBadge';

function highlight(text: string, query: string) {
  const start = text.toLowerCase().indexOf(query.toLowerCase());
  if (start < 0) return text;
  const end = start + query.length;
  return <>{text.slice(0, start)}<mark className="rounded-sm bg-amber-300/40 text-inherit">{text.slice(start, end)}</mark>{text.slice(end)}</>;
}

function SearchResult({ stock, query, onSelect }: { stock: Stock; query: string; onSelect: () => void }) {
  const change = stock.change_percent;
  const freshness = stock.freshness;
  return (
    <li className="space-y-2 px-3 py-3 focus-within:bg-muted/60 hover:bg-muted/40 sm:px-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="rounded-md bg-secondary px-1.5 py-0.5 text-xs font-medium text-secondary-foreground">{marketName(stock.market)}</span>
            <a href={getNaverChartUrl(stock)} target="_blank" rel="noopener noreferrer" onClick={onSelect}
              data-stock-link className="max-w-full truncate font-semibold hover:underline focus-visible:underline">
              {highlight(stock.name, query)}
            </a>
            <span className="font-mono text-sm text-muted-foreground">{highlight(stock.symbol, query)}</span>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
            <span>{stock.exchange}</span>
            {stock.market_cap != null && <span>시총 {marketCap(stock.market_cap, stock.market)}</span>}
            {freshness && (!freshness.automatic_collection || freshness.history_status !== 'current') && (
              <span className="text-amber-600 dark:text-amber-400">
                {!freshness.automatic_collection && '자동 수집 제외 · '}
                {freshness.history_session ? '일봉 ' + freshness.history_session : '일봉 미확인'}
              </span>
            )}
          </div>
        </div>
        <div className="shrink-0 text-right text-sm font-semibold tabular-nums">
          {stock.current_price != null && <div>{marketMoney(stock.current_price, stock.market)}</div>}
          {change != null && <div className={change > 0 ? 'text-gain' : change < 0 ? 'text-loss' : 'text-muted-foreground'}>
            {change > 0 && '+'}{change.toFixed(2)}%
          </div>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StockTagButtons className="contents" stockId={stock.id} name={stock.name} />
        <NaverChartBadge stock={stock} />
      </div>
    </li>
  );
}

export default function SearchBar() {
  const { user } = useAuth();
  const [value, setValue] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const resultsId = useId();
  const query = value.trim();
  const visible = open && !!query;
  const ready = visible && query === debounced;

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!visible) return;
    const closeOutside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [visible]);

  const search = useQuery({
    queryKey: ['stocks', 'search', user?.id, debounced],
    queryFn: ({ signal }) => stockApi.searchStocks({ q: debounced, limit: 10 }, signal),
    enabled: !!user && ready,
    retry: false,
  });
  const loading = !ready || search.isPending;
  const stocks = search.data?.stocks ?? [];

  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      input.current?.focus();
      setOpen(false);
      return;
    }
    if (!visible || loading) return;
    const links = Array.from(event.currentTarget.querySelectorAll<HTMLAnchorElement>('[data-stock-link]'));
    const index = links.indexOf(event.target as HTMLAnchorElement);
    if (event.target !== input.current && index === -1) return;
    if (event.key === 'Enter' && index === -1) {
      event.preventDefault();
      links[0]?.click();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = index + (event.key === 'ArrowDown' ? 1 : -1);
      (links[next] ?? input.current)?.focus();
    }
  }

  return (
    <div role="search" aria-label="종목 통합 검색" ref={root} onKeyDown={handleKeys} className="relative w-full max-w-2xl text-foreground">
      <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input ref={input} value={value} autoComplete="off" aria-label="미국·한국 종목 검색"
        placeholder="미국·한국 종목명 또는 코드 검색" aria-controls={visible ? resultsId : undefined}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
        onChange={event => { setValue(event.target.value); setOpen(true); }}
        className="h-10 rounded-xl bg-muted/40 pl-10 pr-10 placeholder:text-sm" />
      {value && <button type="button" aria-label="검색어 지우기" className="absolute right-1 top-1 grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent"
        onClick={() => { setValue(''); input.current?.focus(); }}>
        <X className="size-4" />
      </button>}
      {visible && (
        <div id={resultsId} key={query} className="absolute inset-x-0 top-full z-40 mt-2 max-h-[min(36rem,65dvh)] overflow-y-auto overscroll-contain rounded-xl border bg-card text-sm text-card-foreground shadow-xl">
          {loading ? <p role="status" className="flex items-center justify-center gap-2 p-5 text-muted-foreground"><Loader2 className="size-4 animate-spin" />검색 중…</p>
            : search.isError ? <p role="alert" className="p-5 text-center">검색에 실패했습니다. <button className="underline" onClick={() => search.refetch()}>다시 시도</button></p>
            : stocks.length ? (
              <ul className="divide-y">
                {stocks.map(stock => <SearchResult key={stock.id} stock={stock} query={query} onSelect={() => setOpen(false)} />)}
              </ul>
            ) : <p role="status" className="p-5 text-center text-muted-foreground">일치하는 미국·한국 종목이 없습니다.</p>}
        </div>
      )}
    </div>
  );
}
