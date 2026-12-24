import { queryOptions } from '@tanstack/react-query';
import api from './api';
import type { Market } from './market';
import type { Account } from './trading';

export function tradingQuery(userId: number | undefined, market: Market, automatic: boolean) {
  return queryOptions({
    queryKey: ['auto-trading', userId, market, automatic],
    enabled: userId != null,
    queryFn: async ({ signal }) => (await api.get<Account>(automatic ? '/api/trading/paper' : '/api/trading', {
      params: { market }, signal,
    })).data,
    refetchInterval: 60000, refetchOnWindowFocus: true, staleTime: 0, retry: 1,
  });
}
