'use client';

import { useState, useEffect, useRef } from 'react';
import { useParams } from 'next/navigation';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { stockApi, Stock } from '@/lib/api';
import { marketName, type Market } from '@/lib/market';
import StockTable from '@/components/StockTable';
import StockChartModal from '@/components/StockChartModal';
import AppLayout from '@/components/AppLayout';
import { TrendingUp } from 'lucide-react';
import ScrollToTopButton from '@/components/atoms/ScrollToTopButton';
import { openNaverChartPopup } from '@/lib/naverStock';
import { Toaster } from '@/components/ui/sonner';
import { useTags } from '@/contexts/TagContext';

const marketTags = ['favorite', 'owned', 'recommended', 'watching'];
const markets = ['all', 'US', 'KR'] as const;

export default function TagPage() {
  const params = useParams();
  const tagName = params.tagName as string;
  const showMarkets = marketTags.includes(tagName);
  const [selection, setSelection] = useState<Market | 'all'>('all');
  const market = showMarkets && selection !== 'all' ? selection : undefined;
  const queryClient = useQueryClient();
  const [selectedStock, setSelectedStock] = useState<Stock | null>(null);
  const [isChartModalOpen, setIsChartModalOpen] = useState(false);
  const { tags } = useTags();
  const tagInfo = tags.find(t => t.name === tagName) || null;
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const {
    data,
    isLoading,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ['stocks', 'TAG', tagName, market],
    queryFn: ({ pageParam = 0 }) =>
      stockApi.getStocksByTag(tagName, {
        market,
        skip: pageParam,
        limit: 20,
      }),
    getNextPageParam: (lastPage, allPages) => {
      const totalLoaded = allPages.reduce((sum, page) => sum + page.stocks.length, 0);
      return totalLoaded < lastPage.total ? totalLoaded : undefined;
    },
    initialPageParam: 0,
  });

  // Infinite scroll observer
  useEffect(() => {
    if (!loadMoreRef.current || !hasNextPage || isFetchingNextPage) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          fetchNextPage();
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(loadMoreRef.current);

    return () => observer.disconnect();
  }, [tagName, market, hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Flatten all pages into a single stocks array
  const allStocks = data?.pages.flatMap((page) => page.stocks) ?? [];
  const counts = data?.pages[0]?.market_counts;

  const handleStockClick = (stock: Stock) => {
    openNaverChartPopup(stock);
  };

  const handleShowChart = (stock: Stock) => {
    setSelectedStock(stock);
    setIsChartModalOpen(true);
  };

  const handleCloseChart = () => {
    setIsChartModalOpen(false);
    setSelectedStock(null);
  };

  const handleStockDeleted = async (stockId: number) => {
    await refetch();
  };

  const handleFavoriteChanged = async (stockId: number, isFavorite: boolean) => {
    await refetch();
    queryClient.invalidateQueries({ queryKey: ['stocks'] });
  };

  const handleDislikeChanged = async (stockId: number, isDislike: boolean) => {
    await refetch();
    queryClient.invalidateQueries({ queryKey: ['stocks', 'DISLIKES'] });
  };

  return (
    <AppLayout fullWidth market={market}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="space-page-title">
            {tagInfo ? tagInfo.display_name : tagName}
          </h1>
          {showMarkets && (
            <div role="group" aria-label="시장 선택" className="inline-flex gap-1 rounded-lg bg-muted p-1 text-sm font-medium">
              {markets.map(value => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={selection === value}
                  onClick={() => setSelection(value)}
                  className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
                >
                  {value === 'all' ? '전체' : marketName(value)}
                  <span className="text-xs tabular-nums">
                    {counts ? (value === 'all' ? counts.US + counts.KR : counts[value]) : '–'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Content */}
        <div className="min-w-0">
          {/* Keep the gallery/list selection while a different market loads. */}
          <div hidden={allStocks.length === 0 || !!error}>
            <StockTable
              stocks={allStocks}
              onStockClick={handleStockClick}
              onShowChart={handleShowChart}
              onStockDeleted={handleStockDeleted}
              onFavoriteChanged={handleFavoriteChanged}
              onDislikeChanged={handleDislikeChanged}
            />
          </div>
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20">
              <div className="animate-spin rounded-full h-10 w-10 border-2 border-primary border-t-transparent"></div>
              <p className="mt-4 text-sm text-muted-foreground">로딩 중...</p>
            </div>
          ) : error ? (
            <div className="text-center py-20">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-destructive/10 mb-4">
                <TrendingUp className="w-6 h-6 text-destructive" />
              </div>
              <p className="text-destructive font-medium">로드 실패</p>
              <p className="text-sm text-muted-foreground mt-1">잠시 후 다시 시도해주세요</p>
            </div>
          ) : allStocks.length > 0 ? (
            <div ref={loadMoreRef} className="py-4 text-center border-t">
              {isFetchingNextPage ? (
                <div className="inline-flex items-center gap-2 text-muted-foreground">
                  <div className="animate-spin rounded-full h-4 w-4 border-2 border-primary border-t-transparent"></div>
                  <span className="text-sm">더 불러오는 중...</span>
                </div>
              ) : !hasNextPage && (
                <span className="text-sm text-muted-foreground">
                  총 {allStocks.length}개 종목
                </span>
              )}
            </div>
          ) : (
            <div className="text-center py-20">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-muted mb-4">
                <TrendingUp className="w-6 h-6 text-muted-foreground" />
              </div>
              <p className="font-medium">{market && marketName(market) + ' '}종목이 없습니다</p>
              <p className="text-sm text-muted-foreground mt-1">종목에 태그를 추가하면 여기에 표시됩니다</p>
            </div>
          )}
        </div>
      </div>

      <ScrollToTopButton />

      <StockChartModal
        stock={selectedStock}
        isOpen={isChartModalOpen}
        onClose={handleCloseChart}
      />

      <Toaster position="top-center" />
    </AppLayout>
  );
}
