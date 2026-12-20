'use client';

import React from 'react';
import { Stock } from '@/lib/api';
import StockItem from './StockItem';
import { useChartPreviews } from '@/hooks/useChartPreviews';
import { LayoutGrid, List } from 'lucide-react';
import { Table, TableHeader, TableHead, TableRow, TableBody } from '@/components/ui/table';

interface StockTableProps {
  stocks: Stock[];
  onStockClick?: (stock: Stock) => void;
  onShowChart?: (stock: Stock) => void;
  onStockDeleted?: (stockId: number) => void;
  onFavoriteChanged?: (stockId: number, isFavorite: boolean) => void;
  onDislikeChanged?: (stockId: number, isDislike: boolean) => void;
}

const StockRows = React.memo<StockTableProps>(({
  stocks,
  onStockClick,
  onShowChart,
  onStockDeleted,
  onFavoriteChanged,
  onDislikeChanged
}) => {
  return (
    <>
      {/* Desktop Table View */}
      <div className="hidden lg:block">
        <Table>
          <TableHeader className="bg-muted/50 sticky top-0">
            <TableRow>
              <TableHead className="px-4 text-left">
                종목명
              </TableHead>
              <TableHead className="px-4 text-right">
                {(stocks[0]?.ma_snapshot_date || stocks[0]?.ma90_snapshot_date) ? '기준일 종가' : '전일비'}
              </TableHead>
              <TableHead className="px-4 text-right">
                등락률
              </TableHead>
              <TableHead className="px-4 text-right">
                {stocks[0]?.ma_period ?? 90}일선
              </TableHead>
              {stocks[0]?.ma_periods?.length === 2 && <TableHead className="px-4 text-right">90일선</TableHead>}
              <TableHead className="px-4 text-right">
                시총
              </TableHead>
              <TableHead className="px-4 text-center">
                거래소
              </TableHead>
              <TableHead className="px-4 text-center">
                태그
              </TableHead>
              <TableHead className="h-10 w-10 px-2"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y">
            {stocks.map((stock) => (
              <StockItem
                key={stock.id}
                stock={stock}
                onStockClick={onStockClick}
                onShowChart={onShowChart}
                onStockDeleted={onStockDeleted}
                onFavoriteChanged={onFavoriteChanged}
                onDislikeChanged={onDislikeChanged}
                viewMode="table"
              />
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile List View */}
      <div className="lg:hidden divide-y">
        {stocks.map((stock) => (
          <StockItem
            key={stock.id}
            stock={stock}
            onStockClick={onStockClick}
            onShowChart={onShowChart}
            onStockDeleted={onStockDeleted}
            onFavoriteChanged={onFavoriteChanged}
            onDislikeChanged={onDislikeChanged}
            viewMode="card"
          />
        ))}
      </div>
    </>
  );
});

StockRows.displayName = 'StockRows';

function StockGallery({ stocks, ...actions }: StockTableProps) {
  const asOf = stocks[0]?.ma_snapshot_date ?? stocks[0]?.ma90_snapshot_date;
  const previews = useChartPreviews(stocks, asOf);
  return (
    <div className="weekly-gallery">
      {stocks.map(stock => (
        <StockItem key={stock.id} stock={stock} {...actions} viewMode="gallery" preview={previews.get(stock.id)} />
      ))}
    </div>
  );
}

export default function StockTable(props: StockTableProps) {
  const [gallery, setGallery] = React.useState(true);
  return (
    <div className="@container space-y-4 mb-4">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div className="inline-flex gap-1 rounded-lg bg-muted p-1 text-sm font-medium" role="group" aria-label="종목 보기 방식">
          <button onClick={() => setGallery(true)} aria-pressed={gallery} className="flex items-center gap-1.5 px-3 py-1.5 rounded-md aria-pressed:bg-background aria-pressed:shadow-sm">
            <LayoutGrid className="size-4" />차트 갤러리
          </button>
          <button onClick={() => setGallery(false)} aria-pressed={!gallery} className="flex items-center gap-1.5 px-3 py-1.5 rounded-md aria-pressed:bg-background aria-pressed:shadow-sm">
            <List className="size-4" />목록
          </button>
        </div>
        {gallery && <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span>확정 일봉</span>
          <span className="text-violet-600 dark:text-violet-400">━ 90일선</span>
          <span className="text-orange-600 dark:text-orange-400">━ 200일선</span>
        </div>}
      </div>
      {gallery ? <StockGallery {...props} /> : <div className="space-panel overflow-hidden"><StockRows {...props} /></div>}
    </div>
  );
}
