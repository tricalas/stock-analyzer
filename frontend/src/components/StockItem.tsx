'use client';

import { marketCap, marketName, marketMoney } from '@/lib/market';
import CandleChart from './CandleChart';
import type { Preview } from '@/hooks/useChartPreviews';
import FreshnessDetails from './FreshnessDetails';
import Link from 'next/link';
import React, { useState, useEffect } from 'react';
import { Stock, stockApi, Tag } from '@/lib/api';
import { ArrowUpIcon, ArrowDownIcon, BarChart3, TrendingUp, TrendingDown, Trash2, Star, ThumbsDown, ShoppingCart, ThumbsUp, Eye, AlertCircle, RefreshCw, ChevronRight } from 'lucide-react';
import { getNaverChartUrl, getNaverInfoUrl } from '@/lib/naverStock';
import { toast } from 'sonner';
import { useTags } from '@/contexts/TagContext';
import { useAuth } from '@/contexts/AuthContext';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { useTimezone } from '@/hooks/useTimezone';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from '@/lib/utils';

// Helper functions moved outside component to prevent recreation on each render
const formatPercent = (num?: number) => num != null ? `${num > 0 ? '+' : ''}${num.toFixed(2)}%` : '-';

const getTextColor = (percent: number) => {
  if (percent > 0) return 'text-green-600 dark:text-green-400';
  if (percent < 0) return 'text-red-600 dark:text-red-400';
  return 'text-muted-foreground';
};

const TAG_ICON_PROPS = { className: "h-3 w-3" };
const getTagIcon = (iconName?: string) => {
  switch (iconName) {
    case 'Star': return <Star {...TAG_ICON_PROPS} />;
    case 'ThumbsDown': return <ThumbsDown {...TAG_ICON_PROPS} />;
    case 'ShoppingCart': return <ShoppingCart {...TAG_ICON_PROPS} />;
    case 'ThumbsUp': return <ThumbsUp {...TAG_ICON_PROPS} />;
    case 'Eye': return <Eye {...TAG_ICON_PROPS} />;
    case 'TrendingUp': return <TrendingUp {...TAG_ICON_PROPS} />;
    case 'AlertCircle': return <AlertCircle {...TAG_ICON_PROPS} />;
    case 'Trash2': return <Trash2 {...TAG_ICON_PROPS} />;
    default: return null;
  }
};

interface StockItemProps {
  stock: Stock;
  rank?: number;
  onStockClick?: (stock: Stock) => void;
  onShowChart?: (stock: Stock) => void;
  onStockDeleted?: (stockId: number) => void;
  onFavoriteChanged?: (stockId: number, isFavorite: boolean) => void;
  onDislikeChanged?: (stockId: number, isDislike: boolean) => void;
  ma90Price?: number | null;
  viewMode?: 'table' | 'card' | 'gallery';
  preview?: Preview;
}

const StockItem = React.memo<StockItemProps>(({
  stock,
  rank,
  onStockClick,
  onShowChart,
  onStockDeleted,
  onFavoriteChanged,
  onDislikeChanged,
  preview,
  viewMode = 'table'
}) => {
  const maPeriod = stock.ma_period ?? 90;
  const combined = stock.ma_periods?.length === 2;
  const maDistance = stock.ma_percentage ?? stock.ma90_percentage;
  const weeklyStatus = stock.ma_weekly_status ?? stock.ma90_weekly_status;
  const comparisonDate = stock.ma_comparison_date ?? stock.ma90_comparison_date;
  const comparisonDistance = stock.ma_comparison_percentage ?? stock.ma90_comparison_percentage;
  const isSnapshot = !!(stock.ma_snapshot_date || stock.ma90_snapshot_date);
  const archived = !!stock.is_archived;
  const snapshotDetails = isSnapshot ? <div className="text-xs text-muted-foreground mt-1 space-y-1">
    <span className={cn('inline-block rounded px-1.5 py-0.5', weeklyStatus === 'new' ? 'bg-green-500/15 text-green-600 dark:text-green-400' : 'bg-muted')}>
      {weeklyStatus === 'new' ? '주간 신규' : weeklyStatus === 'continuing' ? '지난주에도 충족' : '비교자료 부족'}
    </span>
    <div>{comparisonDate} {maPeriod}일선 이격: {comparisonDistance != null
      ? `${comparisonDistance > 0 ? '+' : ''}${comparisonDistance.toFixed(Math.abs(Math.abs(comparisonDistance) - 2) < 0.01 ? 4 : 2)}%`
      : '확정 일봉 부족'}</div>
    {combined && <div>{comparisonDate} 90일선 이격: {stock.ma_comparison_ma90_percentage != null
      ? `${stock.ma_comparison_ma90_percentage > 0 ? '+' : ''}${stock.ma_comparison_ma90_percentage.toFixed(Math.abs(Math.abs(stock.ma_comparison_ma90_percentage) - 2) < 0.01 ? 4 : 2)}%`
      : '확정 일봉 부족'}</div>}
    {archived && <div>보관된 기록 · 현재 거래 정보 연결 중단</div>}
  </div> : null;
  const { formatShortDateTime, formatShortDate } = useTimezone();
  const { user } = useAuth();
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'none' | 'partial' | 'synced'>(() => {
    const count = stock.history_records_count || 0;
    if (count === 0) return 'none';
    if (count < 90 || (stock.market === 'US' && stock.history_precision_version !== 1)) return 'partial';
    return 'synced';
  });
  const needsPriceRecovery = stock.market === 'US' && stock.history_precision_version === 0;
  const [recordsCount, setRecordsCount] = useState(stock.history_records_count || 0);
  const { tags: availableTags } = useTags();
  const [stockTags, setStockTags] = useState<Tag[]>(stock.tags || []);
  const [togglingTags, setTogglingTags] = useState<Set<number>>(new Set());
  const [showTags, setShowTags] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    const count = stock.history_records_count || 0;
    setRecordsCount(count);
    setSyncStatus(count === 0 ? 'none' : count < 90 || (stock.market === 'US' && stock.history_precision_version !== 1) ? 'partial' : 'synced');
  }, [stock.history_records_count, stock.history_precision_version, stock.market]);

  const { data: signalData } = useQuery({
    queryKey: ['stock-signals', stock.id],
    queryFn: () => stockApi.getStockSignals(stock.id, 120),
    enabled: viewMode === 'table' && !isSnapshot && !archived && !!stock.history_records_count && stock.history_records_count >= 60,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  useEffect(() => {
    setStockTags(stock.tags || []);
  }, [stock.tags]);

  const handleDeleteStock = async () => {
    setIsDeleting(true);
    try {
      const result = await stockApi.deleteStock(stock.id);
      toast.success(`${stock.name} 삭제 완료`);
      onStockDeleted?.(stock.id);
    } catch (error) {
      toast.error(`삭제 실패`);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleToggleTag = async (e: React.MouseEvent, tag: Tag) => {
    e.stopPropagation();
    if (togglingTags.has(tag.id)) return;

    const hasTag = stockTags.some(t => t.id === tag.id);
    setTogglingTags(prev => new Set(prev).add(tag.id));

    try {
      if (hasTag) {
        await stockApi.removeTagFromStock(stock.id, tag.id);
        setStockTags(prev => prev.filter(t => t.id !== tag.id));
        queryClient.invalidateQueries({ queryKey: ['stocks'] });
        toast.success(`${tag.display_name} 제거`);
      } else {
        await stockApi.addTagToStock(stock.id, tag.id);
        setStockTags(prev => [...prev, tag]);
        queryClient.invalidateQueries({ queryKey: ['stocks'] });
        toast.success(`${tag.display_name} 추가`);
      }
    } catch (error) {
      toast.error(`태그 변경 실패`);
    } finally {
      setTogglingTags(prev => {
        const next = new Set(prev);
        next.delete(tag.id);
        return next;
      });
    }
  };

  const handleSyncHistory = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsSyncing(true);
    try {
      const result = await stockApi.syncStockHistory(stock.id, 180);
      setRecordsCount(result.records_count);
      if (result.records_count >= 90) setSyncStatus('synced');
      else if (result.records_count > 0) setSyncStatus('partial');

      if (result.mode === 'skip') {
        toast.info(`이미 최신 상태`);
      } else {
        toast.success(`${result.records_added}건 동기화 완료`);
      }
      queryClient.invalidateQueries({ queryKey: ['stock-signals', stock.id] });
      queryClient.invalidateQueries({ queryKey: ['stock-charts'] });
      queryClient.invalidateQueries({ queryKey: ['stocks'] });
    } catch (error: any) {
      toast.error(`동기화 실패`);
    } finally {
      setIsSyncing(false);
    }
  };

  const changePercent = stock.change_percent ?? stock.latest_change_percent ?? 0;
  const changeAmount = stock.change_amount || stock.latest_change || 0;

  const quickActions = (
    <>
      {/* Sync Button */}
      {!isSnapshot && <button
        onClick={handleSyncHistory}
        disabled={isSyncing || !user?.is_admin}
        title={needsPriceRecovery ? '과거 가격을 다시 받아야 분석할 수 있습니다.' : '과거 가격 동기화'}
        className={cn(
          "shrink-0 flex items-center gap-1 text-xs px-2 py-1 rounded-full border transition-colors",
          syncStatus === 'synced' && "border-green-500/30 text-green-600 dark:text-green-400",
          syncStatus === 'partial' && "border-yellow-500/30 text-yellow-600 dark:text-yellow-400",
          syncStatus === 'none' && "border-red-500/30 text-red-600 dark:text-red-400"
        )}
      >
        {isSyncing ? (
          <RefreshCw className="h-3 w-3 animate-spin" />
        ) : (
          <span>{needsPriceRecovery ? '⚠ 가격 재수집 필요' : `${syncStatus === 'synced' ? '✓' : syncStatus === 'partial' ? '⚠' : '○'} ${recordsCount}일`}</span>
        )}
      </button>}

      {/* Chart Link */}
      <a
        href={archived ? undefined : getNaverChartUrl(stock)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="shrink-0 flex items-center gap-1 text-xs px-2 py-1 rounded-full border border-border text-muted-foreground hover:text-foreground transition-colors"
      >
        <BarChart3 className="h-3 w-3" />
        네이버
      </a>

      {/* Tag Buttons */}
      {availableTags.map((tag) => {
        const hasTag = stockTags.some(t => t.id === tag.id);
        const isToggling = togglingTags.has(tag.id);
        return (
          <button
            key={tag.id}
            onClick={(e) => handleToggleTag(e, tag)}
            disabled={isToggling || archived}
            className={cn(
              "shrink-0 flex items-center gap-1 text-xs px-2 py-1 rounded-full border transition-colors",
              hasTag
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-muted-foreground hover:text-foreground"
            )}
          >
            {isToggling ? (
              <RefreshCw className="h-3 w-3 animate-spin" />
            ) : (
              getTagIcon(tag.icon)
            )}
            {tag.display_name}
          </button>
        );
      })}
    </>
  );

  if (viewMode === 'gallery' && preview) {
    const last = preview.bars.at(-1);
    const matches = !isSnapshot || (last?.date === (stock.ma_snapshot_date ?? stock.ma90_snapshot_date)
      && last?.close === stock.current_price);
    const price = stock.current_price ?? stock.latest_price;
    const percent = stock.change_percent ?? stock.latest_change_percent;
    const summary = (
      <div className="space-y-3">
        <div className="flex flex-wrap gap-3 justify-between text-sm tabular-nums">
          <div><p className="text-xs text-muted-foreground">등락률</p>
            <span className={cn('font-medium', getTextColor(percent ?? 0))}>{formatPercent(percent)}</span></div>
          <div><p className="text-xs text-muted-foreground">{maPeriod}일선 이격</p>{formatPercent(maDistance ?? undefined)}</div>
          {combined && <div><p className="text-xs text-muted-foreground">90일선 이격</p>{formatPercent(stock.ma90_percentage ?? undefined)}</div>}
          <div><p className="text-xs text-muted-foreground">시총</p>{marketCap(stock.market_cap, stock.market)}</div>
        </div>
        {isSnapshot ? snapshotDetails : <FreshnessDetails value={stock.freshness} />}
        <div className="flex flex-wrap gap-1.5 border-t pt-3">{quickActions}</div>
        {!archived && <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
          {onShowChart && <button className="hover:underline" onClick={() => onShowChart(stock)}>시세 상세</button>}
          {!isSnapshot && stock.market === 'US' && <Link className="hover:underline" href={`/backtest?stock_id=${stock.id}`}>백테스트</Link>}
          <Link className="hover:underline" href={`/signals/${stock.market === 'KR' ? 'kr/' : ''}${stock.id}`}>상세 분석 ↗</Link>
        </div>}
      </div>
    );
    return (
      <article className="space-panel @container/pick min-w-0 self-start p-1.5 @min-[520px]:p-2 @min-[820px]:p-4 space-y-2" aria-label={stock.name}>
        <div className="text-center @min-[225px]/pick:text-left @min-[225px]/pick:flex items-center justify-between gap-2">
          <div className="min-w-0">
            <button disabled={archived} className="block max-w-full mx-auto @min-[225px]/pick:mx-0 text-xs @min-[225px]/pick:text-base font-semibold truncate hover:underline"
              title={stock.name} onClick={() => (onStockClick ?? onShowChart)?.(stock)}>
              <span className="@min-[225px]/pick:hidden">{stock.market === 'US' ? stock.symbol : stock.name}</span>
              <span className="hidden @min-[225px]/pick:inline">{stock.name}</span>
            </button>
            <p className="hidden @min-[225px]/pick:block truncate text-xs text-muted-foreground">{stock.symbol} · {stock.exchange ?? marketName(stock.market)}</p>
          </div>
          <div className="shrink-0 @min-[225px]/pick:text-right">
            <p className="text-[11px] @min-[225px]/pick:text-base font-semibold tabular-nums truncate">{price != null ? marketMoney(price, stock.market) : '—'}</p>
            <p className="hidden @min-[225px]/pick:block text-xs text-muted-foreground">{isSnapshot ? '기준일 종가' : '현재가'}</p>
          </div>
        </div>
        <CandleChart item={stock} {...preview} bars={matches ? preview.bars : []}>{summary}</CandleChart>
        <div className="@min-[225px]/pick:hidden text-center text-[11px] tabular-nums">
          <p className={getTextColor(percent ?? 0)}>{formatPercent(percent)}</p>
          {isSnapshot && <p>{maPeriod}일 {formatPercent(maDistance ?? undefined)}</p>}
        </div>
        <div className="hidden @min-[225px]/pick:block">{summary}</div>
      </article>
    );
  }

  // Mobile List View - Clean & Flat
  if (viewMode === 'card') {
    const activeTags = stockTags.filter(t => availableTags.some(at => at.id === t.id));

    return (
      <div className="active:bg-muted/50 transition-colors">
        {/* Main Row */}
        <div
          className="flex items-center gap-3 py-3 px-4"
          onClick={() => !archived && onStockClick?.(stock)}
        >
          {/* Left: Stock Info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-0.5">
              <span className="font-semibold text-[15px] truncate">{stock.name}</span>
              {activeTags.length > 0 && (
                <div className="flex gap-1">
                  {activeTags.slice(0, 2).map(tag => (
                    <span
                      key={tag.id}
                      className="w-1.5 h-1.5 rounded-full bg-purple-500"
                    />
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>{stock.symbol}</span>
              <span className="text-muted-foreground/50">·</span>
              <span>{marketName(stock.market)} · {stock.exchange || stock.market}</span>
              <span className="text-muted-foreground/50">·</span>
              <span>{marketCap(stock.market_cap, stock.market)}</span>
            </div>
          </div>

          {/* Right: Price Info */}
          <div className="text-right shrink-0">
            {isSnapshot && <div className="text-sm tabular-nums">{stock.current_price != null ? marketMoney(stock.current_price, stock.market) : '—'}</div>}
            <div className={cn("text-[15px] font-semibold tabular-nums", getTextColor(changePercent))}>
              {formatPercent(changePercent)}
            </div>
            <div className="text-xs text-muted-foreground tabular-nums">
              {maPeriod}일 {maDistance != null ? (
                <span className={getTextColor(maDistance)}>
                  {formatPercent(maDistance)}
                </span>
              ) : '-'}
            </div>
            {combined && <div className="text-xs text-muted-foreground tabular-nums">90일 <span className={getTextColor(stock.ma90_percentage ?? 0)}>{formatPercent(stock.ma90_percentage ?? undefined)}</span></div>}
          </div>

          {/* Signal Badge */}
          {!isSnapshot && signalData?.signals?.length > 0 && (
            <div className={cn(
              "shrink-0 text-xs font-medium px-2 py-1 rounded",
              signalData.latest_return_pct >= 0
                ? "bg-green-500/10 text-green-600 dark:text-green-400"
                : "bg-red-500/10 text-red-600 dark:text-red-400"
            )}>
              {signalData.latest_return_pct >= 0 ? '+' : ''}{signalData.latest_return_pct.toFixed(1)}%
            </div>
          )}

          <ChevronRight className="w-4 h-4 text-muted-foreground/50 shrink-0" />
        </div>

        <div className="px-4 pb-2">{isSnapshot ? snapshotDetails : <FreshnessDetails value={stock.freshness}/>}{!isSnapshot && stock.market==='US' && <Link href={`/backtest?stock_id=${stock.id}`} className="text-xs underline text-muted-foreground">이 종목 백테스트</Link>}</div>
        <div className="flex items-center gap-1 px-4 pb-3 overflow-x-auto scrollbar-none">{quickActions}</div>
      </div>
    );
  }

  // Desktop Table View
  return (
    <tr
      className="hover:bg-muted/50 cursor-pointer transition-colors group"
      onClick={() => !archived && onStockClick?.(stock)}
    >
      <td className="px-4 py-3 whitespace-nowrap">
        <div>
          <div className="flex items-center gap-2">
            <a
              href={archived ? undefined : getNaverInfoUrl(stock)}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold hover:text-primary hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              {stock.name}
            </a>
            <a
              href={archived ? undefined : getNaverChartUrl(stock)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full border border-border text-muted-foreground hover:text-foreground transition-colors"
            >
              <BarChart3 className="h-3 w-3" />
              차트
            </a>
            {!isSnapshot && signalData?.signals?.length > 0 && (
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px]",
                  signalData.latest_return_pct >= 0
                    ? "border-green-500/50 text-green-600"
                    : "border-red-500/50 text-red-600"
                )}
              >
                {signalData.latest_return_pct >= 0 ? <TrendingUp className="h-3 w-3 mr-1" /> : <TrendingDown className="h-3 w-3 mr-1" />}
                {signalData.latest_return_pct >= 0 ? '+' : ''}{signalData.latest_return_pct.toFixed(1)}%
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground mt-1">
            <span>{stock.symbol}</span>
            {!isSnapshot && <Button
              variant="ghost"
              size="sm"
              onClick={handleSyncHistory}
              disabled={isSyncing || !user?.is_admin}
              title={needsPriceRecovery ? '과거 가격을 다시 받아야 분석할 수 있습니다.' : '과거 가격 동기화'}
              className={cn(
                "h-5 px-1.5 text-[10px]",
                syncStatus === 'synced' && "text-green-600",
                syncStatus === 'partial' && "text-yellow-600",
                syncStatus === 'none' && "text-red-600"
              )}
            >
              {isSyncing ? (
                <RefreshCw className="h-3 w-3 animate-spin" />
              ) : (
                <span>{needsPriceRecovery ? '⚠ 가격 재수집 필요' : `${syncStatus === 'synced' ? '✓' : syncStatus === 'partial' ? '⚠' : '○'} ${recordsCount}일`}</span>
              )}
            </Button>}
          </div>
        </div>
        {isSnapshot ? snapshotDetails : <FreshnessDetails value={stock.freshness}/>}
        {!isSnapshot && stock.market==='US' && <Link href={`/backtest?stock_id=${stock.id}`} onClick={e=>e.stopPropagation()} className="text-[11px] underline text-muted-foreground">백테스트</Link>}
      </td>

      <td className="px-4 py-3 whitespace-nowrap text-right">
        {isSnapshot ? <span className="text-sm tabular-nums">{stock.current_price != null ? marketMoney(stock.current_price, stock.market) : '—'}</span> : <span className={cn("inline-flex items-center text-sm", getTextColor(changePercent))}>
          {changeAmount >= 0 ? <ArrowUpIcon className="w-3 h-3 mr-1" /> : <ArrowDownIcon className="w-3 h-3 mr-1" />}
          {marketMoney(Math.abs(changeAmount), stock.market)}
        </span>}
      </td>

      <td className="px-4 py-3 whitespace-nowrap text-right">
        <span className={cn("text-sm font-medium", getTextColor(changePercent))}>
          {formatPercent(changePercent)}
        </span>
      </td>

      <td className="px-4 py-3 whitespace-nowrap text-right">
        <span className={cn("text-sm", getTextColor(maDistance || 0))}>
          {maDistance != null ? formatPercent(maDistance) : '-'}
        </span>
      </td>

      {combined && <td className="px-4 py-3 whitespace-nowrap text-right">
        <span className={cn('text-sm', getTextColor(stock.ma90_percentage ?? 0))}>{formatPercent(stock.ma90_percentage ?? undefined)}</span>
      </td>}

      <td className="px-4 py-3 whitespace-nowrap text-right text-sm tabular-nums">
        {marketCap(stock.market_cap, stock.market)}
      </td>

      <td className="px-4 py-3 whitespace-nowrap text-center">
        <span className="text-xs text-muted-foreground">{marketName(stock.market)} · {stock.exchange || stock.market}</span>
      </td>

      <td className="px-4 py-3">
        <div className="flex flex-wrap gap-1 justify-center">
          {availableTags.map((tag) => {
            const hasTag = stockTags.some(t => t.id === tag.id);
            const isToggling = togglingTags.has(tag.id);
            return (
              <button
                key={tag.id}
                onClick={(e) => handleToggleTag(e, tag)}
                disabled={isToggling || archived}
                className={cn(
                  "inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full border transition-colors",
                  hasTag
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-muted-foreground hover:text-foreground hover:border-foreground/50"
                )}
              >
                {isToggling ? <RefreshCw className="h-3 w-3 animate-spin" /> : getTagIcon(tag.icon)}
                {tag.display_name}
              </button>
            );
          })}
        </div>
      </td>

      <td className="px-2 py-3 text-center">
        {user?.is_admin && !archived && <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={(e) => e.stopPropagation()}
              disabled={isDeleting || !user?.is_admin}
              className="opacity-0 group-hover:opacity-100 h-8 w-8 text-muted-foreground hover:text-destructive"
            >
              {isDeleting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent onClick={(e) => e.stopPropagation()}>
            <AlertDialogHeader>
              <AlertDialogTitle>종목 삭제</AlertDialogTitle>
              <AlertDialogDescription>
                <span className="font-semibold">{stock.name} ({stock.symbol})</span>을(를) 삭제하시겠습니까?
                <br /><br />
                이 작업은 되돌릴 수 없습니다.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>취소</AlertDialogCancel>
              <AlertDialogAction onClick={handleDeleteStock} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                삭제
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>}
      </td>
    </tr>
  );
});

StockItem.displayName = 'StockItem';

export default StockItem;
