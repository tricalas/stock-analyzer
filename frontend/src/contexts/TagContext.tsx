'use client';

import React, { createContext, useContext, ReactNode, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Tag, stockApi, type StockTags } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

interface TagContextType {
  tags: Tag[];
  assignments: StockTags['assignments'];
  toggleTag: (stockId: number, tag: Tag) => Promise<boolean>;
  loading: boolean;
  error: string | null;
  refetchTags: () => Promise<void>;
}

const TagContext = createContext<TagContextType | undefined>(undefined);

export function TagProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const queryKey = ['tags', user?.user_token];
  const { data, isLoading, error } = useQuery({
    queryKey,
    enabled: !!user,
    queryFn: stockApi.getTags,
    refetchOnWindowFocus: true,
    staleTime: 5 * 60 * 1000,  // 5 minutes
    gcTime: 30 * 60 * 1000,    // 30 minutes (garbage collection time)
  });

  async function toggleTag(stockId: number, tag: Tag) {
    const selected = data?.assignments?.[stockId]?.includes(tag.id);
    try {
      if (selected) await stockApi.removeTagFromStock(stockId, tag.id);
      else await stockApi.addTagToStock(stockId, tag.id);
    } catch (err) {
      // Reconcile the active buttons if another tab changed the assignment first.
      void queryClient.invalidateQueries({ queryKey });
      throw err;
    }
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<StockTags>(queryKey, current => {
      if (!current) return;
      const ids = current.assignments?.[stockId] ?? [];
      const next = selected ? ids.filter(id => id !== tag.id) : [...new Set([...ids, tag.id])];
      return { ...current, assignments: { ...current.assignments, [stockId]: next } };
    });
    void queryClient.invalidateQueries({ queryKey: ['stocks'] });
    if (['dislike', 'error', 'delete'].includes(tag.name)) {
      void queryClient.invalidateQueries({ queryKey: ['weekly-recommendations'] });
      void queryClient.invalidateQueries({ queryKey: ['auto-trading'] });
    }
    return !selected;
  }

  const refetchTags = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['tags'] });
  }, [queryClient]);

  return (
    <TagContext.Provider
      value={{
        tags: data?.tags ?? [],
        assignments: data?.assignments ?? {},
        toggleTag,
        loading: isLoading,
        error: error ? 'Failed to fetch tags' : null,
        refetchTags,
      }}
    >
      {children}
    </TagContext.Provider>
  );
}

export function useTags() {
  const context = useContext(TagContext);
  if (context === undefined) {
    throw new Error('useTags must be used within a TagProvider');
  }
  return context;
}
