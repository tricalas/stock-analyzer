'use client';

import { BarChart3 } from 'lucide-react';
import { getNaverChartUrl } from '@/lib/naverStock';

export default function NaverChartBadge({ stock, inHeader = false }: {
  stock: Parameters<typeof getNaverChartUrl>[0] & { name: string };
  inHeader?: boolean;
}) {
  return <a
    href={getNaverChartUrl(stock)}
    target="_blank"
    rel="noopener noreferrer"
    aria-label={`${stock.name} 네이버 차트 (새 탭)`}
    title="네이버 차트"
    onClick={event => event.stopPropagation()}
    className={`inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs hover:bg-accent transition-colors ${inHeader
      ? '@max-[225px]/pick:size-8 @max-[225px]/pick:p-0'
      : '@max-[225px]/pick:w-full @max-[225px]/pick:px-0 @max-[225px]/pick:text-[11px]'}`}
  >
    <BarChart3 className={inHeader ? 'size-3.5' : 'size-3.5 @max-[120px]/pick:hidden'} aria-hidden="true" />
    <span className={inHeader ? '@max-[225px]/pick:hidden' : undefined}>네이버 차트</span>
  </a>;
}
