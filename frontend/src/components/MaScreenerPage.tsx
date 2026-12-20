'use client';

import { useState, useEffect, useRef } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { stockApi, Stock, Ma90Mode } from '@/lib/api';
import { marketName, type Market } from '@/lib/market';
import StockTable from '@/components/StockTable';
import AppLayout from '@/components/AppLayout';
import { Target, CalendarDays } from 'lucide-react';
import ScrollToTopButton from '@/components/atoms/ScrollToTopButton';
import { openNaverChartNewTab } from '@/lib/naverStock';
import { Toaster } from '@/components/ui/sonner';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

const modes: { value: Ma90Mode; label: string }[] = [
  { value: 'new', label: '주간 신규' }, { value: 'all', label: '전체 충족' },
  { value: 'continuing', label: '지난주에도 충족' }, { value: 'unknown', label: '비교자료 부족' },
];

export default function MaScreenerPage({ period, market = 'US' }: { period: 90 | 200; market?: Market }) {
  const queryClient = useQueryClient();
  const [selectedDate, setSelectedDate] = useState('');
  const [mode, setMode] = useState<Ma90Mode>('new');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const dates = useQuery({ queryKey: ['ma-dates', market, period, 'joint-v1'], queryFn: () => stockApi.getMaDates(period, market), refetchInterval: 60000 });
  const sessionDate = selectedDate || dates.data?.dates[0]?.session_date || '';
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);
  const { data, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage, refetch } = useInfiniteQuery({
    queryKey: ['stocks', 'MA_SNAPSHOT', market, period, 'joint-v1', sessionDate, mode, search],
    queryFn: ({ pageParam = 0 }) => stockApi.getMaSnapshot(period, { session_date: sessionDate, mode, search, skip: pageParam, limit: 20 }, market),
    enabled: !!sessionDate,
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((sum, page) => sum + page.stocks.length, 0);
      return loaded < lastPage.total ? loaded : undefined;
    },
    initialPageParam: 0,
    refetchInterval: 60000,
  });
  useEffect(() => {
    if (!loadMoreRef.current || !hasNextPage || isFetchingNextPage) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) fetchNextPage();
    }, { threshold: 0.1 });
    observer.observe(loadMoreRef.current);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  const stocks = data?.pages.flatMap(page => page.stocks) ?? [];
  const first = data?.pages[0];
  const snapshot = first?.snapshot;
  const loading = dates.isLoading || (!!sessionDate && isLoading);
  const failed = dates.error || error;
  const handleChanged = () => { queryClient.invalidateQueries({ queryKey: ['stocks'] }); };
  return (
    <AppLayout market={market} fullWidth>
      <div className="space-y-6">
        <div className="space-y-1">
          <h1 className="space-page-title">{marketName(market)} {period === 200 ? '200/90' : '90'}일선 스크리너</h1>
          <p className="text-sm text-muted-foreground">{marketName(market)} 주식 · {period === 200 ? '기준일 종가가 200일선과 90일선 각각 ±2% 이내인 종목 (두 조건 동시 충족)' : '기준일 종가가 90거래일 이동평균선 ±2% 이내인 종목'}</p>
          <p className="text-sm text-muted-foreground">매 거래일 장 마감 후 수집이 끝나면 기록합니다. {period === 200 ? '주간 신규는 일주일 전에는 두 조건을 함께 충족하지 않았지만 기준일에는 둘 다 충족하는 종목입니다.' : '주간 신규는 일주일 전에는 조건 밖이었지만 기준일에는 충족하는 종목입니다.'}</p>
        </div>
        <div className="space-panel p-4 space-y-4">
          <div className="flex flex-wrap gap-3 items-center">
            <label className="flex items-center gap-2 text-sm font-medium">
              <CalendarDays className="size-4" /> 기준일
              <select aria-label="기준일" value={sessionDate} onChange={e => setSelectedDate(e.target.value)} disabled={!dates.data?.dates.length}
                className="bg-background border rounded-md px-3 py-2 text-sm">
                {!sessionDate && <option value="">기록 대기 중</option>}
                {dates.data?.dates.map((d, index) => <option key={d.session_date} value={d.session_date}>{d.session_date}{index === 0 ? ' (최신)' : ''}</option>)}
              </select>
            </label>
            {selectedDate && <Button variant="ghost" size="sm" onClick={() => setSelectedDate('')}>최신 기록</Button>}
            <Input aria-label="종목 검색" placeholder="종목명 또는 티커 검색" value={searchInput} onChange={e => setSearchInput(e.target.value)}
              className="w-full sm:w-60" />
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="목록 구분">
            {modes.map(m => <Button key={m.value} size="sm" variant={mode === m.value ? 'default' : 'outline'} aria-pressed={mode === m.value} onClick={() => setMode(m.value)}>
              {m.label}{first?.stats[m.value] != null ? ` ${first.stats[m.value]}` : ''}
            </Button>)}
          </div>
          {snapshot && <div className="text-xs text-muted-foreground space-y-1 leading-relaxed">
            <p>기준일 {snapshot.session_date} ↔ 비교일 {snapshot.comparison_date} · 일주일 전이 휴장일이면 직전 거래일과 비교합니다.</p>
            <p>등록 종목 {snapshot.target_count.toLocaleString()}개 중 {snapshot.evaluated_count.toLocaleString()}개 검증 · {period}일 미만 {snapshot.insufficient_count}개 · 일봉 누락/미확정 {snapshot.missing_count}개 · 가격 검증 대기 {snapshot.unverified_count}개</p>
            <p>비교자료가 부족하면 신규로 분류하지 않습니다. 제외·에러·삭제 태그는 내 목록에서 숨깁니다. 종목은 기록 당시 시총이 큰 순서입니다.</p>
            {snapshot.origin === 'reconstructed' && <p>과거 기록: 보유한 확정 일봉으로 재구성했습니다. 종목 구성과 시총은 재구성 당시 등록 정보를 사용합니다.</p>}
            <p>미리보기는 기준일까지의 일봉을, 네이버 링크는 현재 차트를 보여줍니다. 태그는 현재 내 설정입니다.</p>
          </div>}
          {dates.data && dates.data.dates[0]?.session_date !== dates.data.expected_session && <p className="text-sm text-amber-600 dark:text-amber-400">{dates.data.expected_session} 기록을 준비 중입니다. 수집 완료 후 자동으로 반영됩니다.</p>}
        </div>
        <div className="min-w-0">
          {loading ? <div className="text-center py-20 text-sm text-muted-foreground">날짜별 기록을 불러오는 중...</div> : failed ? (
            <div className="text-center py-16 space-y-3"><p className="text-destructive">기록을 불러오지 못했습니다.</p><Button variant="outline" onClick={() => { dates.refetch(); refetch(); }}>다시 시도</Button></div>
          ) : stocks.length ? <>
            <StockTable stocks={stocks} onStockClick={(stock: Stock) => openNaverChartNewTab(stock)} onStockDeleted={handleChanged} onFavoriteChanged={handleChanged} onDislikeChanged={handleChanged} />
            <div ref={loadMoreRef} className="py-4 text-center border-t text-sm text-muted-foreground">
              {isFetchingNextPage ? '더 불러오는 중...' : hasNextPage ? <Button variant="ghost" onClick={() => fetchNextPage()}>더 보기</Button> : `총 ${first?.total ?? stocks.length}개 종목`}
            </div>
          </> : <div className="text-center py-16 space-y-2">
            <Target className="size-7 mx-auto text-muted-foreground" />
            <p className="font-medium">{!sessionDate ? '아직 저장된 날짜별 기록이 없습니다' : search ? '검색 결과가 없습니다' : mode === 'new' ? '이번 주 새로 조건에 들어온 종목이 없습니다' : '해당하는 종목이 없습니다'}</p>
            <p className="text-sm text-muted-foreground">{!sessionDate ? '장 마감 후 수집이 완료되면 자동으로 생성됩니다.' : mode === 'new' ? '전체 충족 목록에서 해당 날짜의 모든 종목을 확인할 수 있습니다.' : '다른 날짜나 목록 구분을 선택해보세요.'}</p>
          </div>}
        </div>
      </div>
      <ScrollToTopButton />
      <Toaster position="top-center" />
    </AppLayout>
  );
}
