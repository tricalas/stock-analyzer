'use client';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { apiFetch, API_BASE_URL } from '@/lib/http';
import Link from 'next/link';
interface Status { market: string; expected_session: string; total: number; collection_total?: number; reviewed_count?: number; current_history: number; current_trend: number; current_ma: number; automatic_collection: boolean; }
export default function DataStatusBanner({ market }: { market?: 'US' | 'KR' }) {
  const { user } = useAuth();
  const query = useQuery({queryKey:['data-status',user?.id],enabled:!!user,
    queryFn:async()=>{const r=await apiFetch(`${API_BASE_URL}/api/data-status`);if(!r.ok)throw new Error('상태 조회 실패');return r.json() as Promise<{markets:Status[]}>;},refetchInterval:60000});
  if (!user) return null;
  const markets = query.data?.markets.filter(row => !market || row.market === market);
  return <div className="mb-5 space-y-1 text-xs leading-relaxed text-muted-foreground" aria-live="polite">
    {query.error ? <p className="text-amber-600">최신 데이터 상태를 확인하지 못했습니다.</p> :
      !markets ? <p>최신 데이터 상태 확인 중…</p> : markets.map(row => {
        const target = row.collection_total ?? row.total;
        return <p key={row.market}><strong className="text-foreground">{row.market === 'KR' ? '한국' : '미국'} 기준 {row.expected_session}</strong>
          {' · '}확정 일봉 {row.current_history}/{target} · 추세 분석 {row.current_trend}/{target} · MA 분석 {row.current_ma}/{target}
          {row.current_history < target && <span className="text-amber-600"> · {target-row.current_history}종목 지연·복구 필요</span>}
          {!!row.reviewed_count && <span> · 거래·코드 검토로 수집 중단 {row.reviewed_count}종목</span>}
        </p>;
      })}
    {user.is_admin && <Link className="underline" href="/settings/operations">상태·복구</Link>}
  </div>;
}
