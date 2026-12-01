'use client';

import { BarChart3 } from 'lucide-react';
import { getNaverChartUrl } from '@/lib/naverStock';

export default function NaverChartBadge({ stock }: {
  stock: Parameters<typeof getNaverChartUrl>[0] & { name: string };
}) {
  return <a
    href={getNaverChartUrl(stock)}
    target="_blank"
    rel="noopener noreferrer"
    aria-label={`${stock.name} 네이버 차트 (새 탭)`}
    onClick={event => event.stopPropagation()}
    className="inline-flex shrink-0 items-center gap-1 text-xs px-2 py-1 rounded-full border border-border text-muted-foreground hover:text-foreground transition-colors"
  >
    <BarChart3 className="h-3 w-3" />
    차트
  </a>;
}
