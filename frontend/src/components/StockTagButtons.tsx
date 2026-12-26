'use client';

import { useMutation, useIsMutating } from '@tanstack/react-query';
import { AlertCircle, Eye, RefreshCw, ShoppingCart, Star, ThumbsDown, ThumbsUp, Trash2, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { useTags } from '@/contexts/TagContext';
import { useAuth } from '@/contexts/AuthContext';
import { navigationTags } from '@/lib/tag-navigation';
import type { Tag } from '@/lib/api';
import { cn } from '@/lib/utils';

const icons: Record<string, typeof Star> = { Star, ThumbsDown, ShoppingCart, ThumbsUp, Eye, TrendingUp, AlertCircle, Trash2 };

export default function StockTagButtons({ stockId, name, archived, className, showErrorTag = false }: {
  stockId: number; name: string; archived?: boolean; className?: string; showErrorTag?: boolean;
}) {
  const { tags, assignments, toggleTag, loading, error, refetchTags } = useTags();
  const { user } = useAuth();
  const selected = assignments[stockId] ?? [];
  const mutationKey = ['stock-tag', user?.id, stockId];
  const busy = useIsMutating({ mutationKey }) > 0;
  const update = useMutation({
    mutationKey,
    mutationFn: (tag: Tag) => toggleTag(stockId, tag),
    onSuccess: (added, tag) => { toast.success(tag.display_name + (added ? ' 추가' : ' 제거')); },
  });
  if (loading) return <span className="text-xs text-muted-foreground">태그 로딩 중…</span>;
  if (error) return <button type="button" className="text-xs underline" onClick={e => {
    e.stopPropagation();
    void refetchTags();
  }}>태그 다시 불러오기</button>;
  const visibleTags = navigationTags(showErrorTag ? tags : tags.filter(tag => tag.name !== 'error'));
  if (!visibleTags.length) return null;
  return <div role="group" aria-label={name + ' 태그'} className={cn('flex flex-wrap items-center gap-1.5', className)}>
    {visibleTags.map(tag => {
      const active = !archived && selected.includes(tag.id);
      const Icon = icons[tag.icon ?? ''];
      return <button key={tag.id} type="button" disabled={archived || busy || update.isPending}
        aria-pressed={active} title={archived ? '보관된 종목' : tag.display_name + (active ? ' 제거' : ' 추가')}
        className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
        onClick={event => {
          event.stopPropagation();
          update.mutate(tag);
        }}>
        {update.isPending && update.variables.id === tag.id
          ? <RefreshCw className="size-3.5 animate-spin" />
          : Icon && <Icon className="size-3.5" />}
        {tag.display_name}
      </button>;
    })}
    {update.isError && <span role="alert" className="text-xs text-destructive">태그 변경에 실패했습니다. 다시 시도해 주세요.</span>}
  </div>;
}
