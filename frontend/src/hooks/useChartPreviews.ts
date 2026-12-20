import { useQueries } from '@tanstack/react-query';
import { stockApi, type ChartCandle } from '@/lib/api';

type Instrument = { id: number; symbol: string; market: string };
export type Preview = { bars: ChartCandle[]; loading: boolean; failed: boolean };

export function useChartPreviews(stocks: Instrument[], asOf?: string, size = 20) {
  // Keep page boundaries stable as more results arrive via infinite scroll.
  const ids = [...new Set(stocks.map(stock => stock.id))];
  const pages: number[][] = [];
  for (let i = 0; i < ids.length; i += size) pages.push(ids.slice(i, i + size));
  const results = useQueries({
    queries: pages.map(batch => ({
      queryKey: ['stock-charts', asOf, batch],
      queryFn: ({ signal }: { signal: AbortSignal }) => stockApi.getChartPreviews(batch, asOf, signal),
      staleTime: asOf ? 300000 : 60000,
      retry: 1,
    })),
  });
  const lookup = new Map<number, Preview>();
  const pageIndex = new Map(ids.map((id, i) => [id, Math.floor(i / size)]));
  for (const stock of stocks) {
    const result = results[pageIndex.get(stock.id)!];
    const row = result.data?.[stock.id];
    const matches = row && row.market === stock.market && row.symbol === stock.symbol;
    lookup.set(stock.id, { bars: matches ? row.chart : [], loading: result.isLoading, failed: result.isError });
  }
  return lookup;
}
