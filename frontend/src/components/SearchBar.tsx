'use client';

import { marketCap, marketName, marketMoney } from '@/lib/market';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { stockApi, Stock } from '@/lib/api';
import { Search, X, TrendingUp, TrendingDown, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import StockTagButtons from './StockTagButtons';
import NaverChartBadge from './NaverChartBadge';
import { getNaverChartUrl } from '@/lib/naverStock';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface SearchBarProps {
  market?: 'US' | 'KR';
  onStockSelect?: (stock: Stock) => void;
}

// Helper functions moved outside component (never recreated)
const formatChange = (changePercent?: number) => {
  if (!changePercent) return '';
  const sign = changePercent > 0 ? '+' : '';
  return `${sign}${changePercent.toFixed(2)}%`;
};

const getChangeColor = (changePercent?: number) => {
  if (!changePercent) return 'text-muted-foreground';
  if (changePercent > 0) return 'text-gain';
  if (changePercent < 0) return 'text-loss';
  return 'text-muted-foreground';
};


const escapeRegex = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SearchBar = React.memo<SearchBarProps>(({ onStockSelect, market }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Stock[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const searchRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastSearchQueryRef = useRef<string>(''); // 마지막 검색어 추적
  const MIN_SEARCH_LENGTH = 1; // 최소 검색 글자 수
  const DEBOUNCE_DELAY = 500; // 디바운싱 시간 (ms)

  // 외부 클릭 감지
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setShowResults(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // 검색 실행
  const performSearch = async (query: string) => {
    const trimmedQuery = query.trim();

    // 검색어가 비어있거나 최소 길이보다 짧으면 취소
    if (!trimmedQuery || trimmedQuery.length < MIN_SEARCH_LENGTH) {
      setSearchResults([]);
      setShowResults(false);
      lastSearchQueryRef.current = '';
      return;
    }

    // 이전 검색어와 동일하면 API 호출 생략
    if (trimmedQuery === lastSearchQueryRef.current) {
      return;
    }

    setIsSearching(true);
    try {
      const response = await stockApi.searchStocks({
        q: trimmedQuery, market, ranked_only: !!market,
        limit: 10,
      });
      setSearchResults(response.stocks);
      setShowResults(true);
      setSelectedIndex(-1);
      lastSearchQueryRef.current = trimmedQuery;
    } catch (error) {
      console.error('Search error:', error);
      toast.error('검색 중 오류가 발생했습니다.');
      setSearchResults([]);
      lastSearchQueryRef.current = '';
    } finally {
      setIsSearching(false);
    }
  };

  // 디바운싱 처리
  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    const trimmedQuery = searchQuery.trim();

    // 검색어가 비어있으면 결과 초기화
    if (trimmedQuery.length === 0) {
      setSearchResults([]);
      setShowResults(false);
      lastSearchQueryRef.current = '';
      return;
    }

    // 최소 길이 미만이면 검색 안 함
    if (trimmedQuery.length < MIN_SEARCH_LENGTH) {
      setSearchResults([]);
      setShowResults(false);
      return;
    }

    debounceTimerRef.current = setTimeout(() => {
      performSearch(searchQuery);
    }, DEBOUNCE_DELAY);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [searchQuery, market]);

  // 키보드 네비게이션
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!showResults || searchResults.length === 0) return;

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setSelectedIndex((prev) =>
          prev < searchResults.length - 1 ? prev + 1 : prev
        );
        break;
      case 'ArrowUp':
        e.preventDefault();
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : -1));
        break;
      case 'Enter':
        e.preventDefault();
        if (selectedIndex >= 0 && selectedIndex < searchResults.length) {
          const stock = searchResults[selectedIndex];
          handleOpenChart(e as any, stock);
          setSearchQuery('');
          setShowResults(false);
          setSearchResults([]);
          setSelectedIndex(-1);
        }
        break;
      case 'Escape':
        setShowResults(false);
        setSelectedIndex(-1);
        break;
    }
  };

  // 종목 선택
  const handleStockSelect = (stock: Stock) => {
    setSearchQuery('');
    setShowResults(false);
    setSearchResults([]);
    setSelectedIndex(-1);
    onStockSelect?.(stock);
  };

  // 검색 초기화
  const handleClear = useCallback(() => {
    setSearchQuery('');
    setSearchResults([]);
    setShowResults(false);
    setSelectedIndex(-1);
    lastSearchQueryRef.current = '';
    inputRef.current?.focus();
  }, []);

  // 네이버 차트 열기
  const handleOpenChart = useCallback((e: React.MouseEvent, stock: Stock) => {
    e.stopPropagation();
    window.open(getNaverChartUrl(stock), '_blank');
  }, []);

  // 검색어 하이라이트 처리 (useMemo로 캐싱)
  const highlightMatch = useMemo(() => {
    const query = searchQuery.trim();
    if (!query) return (text: string) => text;

    const regex = new RegExp(`(${escapeRegex(query)})`, 'gi');
    return (text: string) => {
      const parts = text.split(regex);
      return parts.map((part, index) =>
        regex.test(part) ? (
          <mark key={index} className="bg-yellow-300/80 dark:bg-yellow-500/50 text-foreground px-0.5 rounded-sm">
            {part}
          </mark>
        ) : (
          part
        )
      );
    };
  }, [searchQuery, market]);

  return (
    <div ref={searchRef} className="relative w-full max-w-2xl">
      {/* 검색 입력창 */}
      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground pointer-events-none" />
        <Input
          ref={inputRef}
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (searchResults.length > 0) {
              setShowResults(true);
            }
          }}
          placeholder="종목명 또는 심볼 검색..."
          className="pl-12 pr-12 h-12"
        />
        {searchQuery && (
          <Button
            variant="ghost"
            size="icon"
            onClick={handleClear}
            className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8"
          >
            <X className="h-4 w-4" />
          </Button>
        )}
        {isSearching && (
          <div className="absolute right-12 top-1/2 -translate-y-1/2">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
          </div>
        )}
      </div>

      {/* 검색 결과 드롭다운 */}
      {showResults && searchResults.length > 0 && (
        <Card className="absolute z-50 w-full mt-2 shadow-lg max-h-[600px] overflow-y-auto">
          {searchResults.map((stock, index) => {
            return (
              <div
                key={stock.id}
                className={cn(
                  "px-4 py-3 border-b border-border/50 last:border-b-0 transition-colors",
                  index === selectedIndex ? "bg-accent" : "hover:bg-muted/50"
                )}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    {/* 종목명 & 심볼 & 차트 버튼 */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
                      <button
                        onClick={(e) => handleOpenChart(e, stock)}
                        className="max-w-full font-semibold text-foreground hover:text-primary hover:underline cursor-pointer transition-colors text-left truncate"
                      >
                        {highlightMatch(stock.name)}
                      </button>
                      <span className="text-sm text-muted-foreground font-mono flex-shrink-0">
                        {highlightMatch(stock.symbol)}
                      </span>
                      <NaverChartBadge stock={stock} />
                    </div>

                    {/* 거래소 & 시가총액 */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground mb-2">
                      <Badge variant="secondary" className="font-medium">
                        {marketName(stock.market)} · {stock.exchange || stock.market}
                      </Badge>
                      {stock.market_cap && (
                        <span className="font-mono">
                          시총 {marketCap(stock.market_cap, stock.market)}
                        </span>
                      )}
                      {stock.sector && (
                        <span className="truncate max-w-[200px]">
                          {stock.sector}
                        </span>
                      )}
                    </div>

                    <StockTagButtons stockId={stock.id} name={stock.name} className="mt-2" />
                  </div>

                  {/* 가격 정보 */}
                  <div className="flex flex-col items-end flex-shrink-0">
                    {stock.current_price && (
                      <span className="font-mono font-semibold text-foreground">
                        {marketMoney(stock.current_price, stock.market)}
                      </span>
                    )}
                    {stock.change_percent !== undefined && (
                      <div className={`flex items-center gap-1 text-sm font-semibold ${getChangeColor(stock.change_percent)}`}>
                        {stock.change_percent > 0 ? (
                          <TrendingUp className="h-3 w-3" />
                        ) : stock.change_percent < 0 ? (
                          <TrendingDown className="h-3 w-3" />
                        ) : null}
                        <span className="font-mono">
                          {formatChange(stock.change_percent)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </Card>
      )}

      {/* 검색 결과 없음 */}
      {showResults && !isSearching && searchQuery && searchResults.length === 0 && (
        <Card className="absolute z-50 w-full mt-2 shadow-lg px-4 py-8 text-center">
          <p className="text-muted-foreground">
            '<span className="font-semibold">{searchQuery}</span>' 검색 결과가 없습니다.
          </p>
        </Card>
      )}
    </div>
  );
});

SearchBar.displayName = 'SearchBar';

export default SearchBar;
