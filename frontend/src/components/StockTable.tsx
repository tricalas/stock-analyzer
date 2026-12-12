'use client';

import React from 'react';
import { Stock } from '@/lib/api';
import StockItem from './StockItem';
import { Table, TableHeader, TableHead, TableRow, TableBody } from '@/components/ui/table';

interface StockTableProps {
  stocks: Stock[];
  onStockClick?: (stock: Stock) => void;
  onShowChart?: (stock: Stock) => void;
  onStockDeleted?: (stockId: number) => void;
  onFavoriteChanged?: (stockId: number, isFavorite: boolean) => void;
  onDislikeChanged?: (stockId: number, isDislike: boolean) => void;
}

const StockTable = React.memo<StockTableProps>(({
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

StockTable.displayName = 'StockTable';

export default StockTable;
