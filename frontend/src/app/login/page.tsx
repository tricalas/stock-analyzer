'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, LoaderCircle } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import GoogleSignIn from '@/components/GoogleSignIn';
import { useQuery } from '@tanstack/react-query';
import { API_BASE_URL, loginDestination } from '@/lib/http';

export default function LoginPage() {
  const { login, isAuthenticated, loading } = useAuth();
  const router = useRouter();
  const [nickname, setNickname] = useState('');
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const providers = useQuery({
    queryKey: ['auth-providers'],
    enabled: !loading && !isAuthenticated,
    retry: 1,
    queryFn: async (): Promise<{ google_client_id: string | null; pin: boolean }> => {
      const response = await fetch(API_BASE_URL + '/api/auth/providers', { cache: 'no-store' });
      if (!response.ok) throw new Error();
      return response.json();
    },
  });
  const canSubmit = nickname.trim().length >= 2 && pin.length === 6 && !submitting;

  useEffect(() => {
    if (!loading && isAuthenticated) {
      const next = new URLSearchParams(window.location.search).get('next');
      router.replace(loginDestination(next));
    }
  }, [isAuthenticated, loading, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError('');
    try {
      await login(nickname.trim(), pin);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '';
      setError(message === 'Invalid nickname or PIN' ? '아이디와 PIN을 확인해 주세요. Google에 연결한 계정은 Google로 로그인해 주세요.' : message || '로그인하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppLayout publicView>
      <section className="grid flex-1 place-items-center px-5 py-10 sm:px-8">
        <div className="grid w-full max-w-sm gap-5">
          {loading || isAuthenticated || providers.isPending ? (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />로그인 상태 확인 중
            </p>
          ) : providers.isError ? (
            <>
              <p role="alert">로그인 방법을 불러오지 못했습니다.</p>
              <Button variant="outline" onClick={() => providers.refetch()}>다시 시도</Button>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-semibold">로그인</h1>
              {providers.data.google_client_id && <>
                <p className="text-sm text-muted-foreground">관리자가 등록한 Google 계정으로 로그인하세요.</p>
                <GoogleSignIn clientId={providers.data.google_client_id} />
                {providers.data.pin && <p className="border-t pt-5 text-sm text-muted-foreground">아직 Google 계정을 연결하지 않았다면 기존 PIN을 사용할 수 있습니다.</p>}
              </>}
              {providers.data.pin && <form aria-label="로그인" onSubmit={handleSubmit} className="grid gap-5" aria-busy={submitting}>
                <div className="grid gap-2">
                  <Label htmlFor="nickname">아이디</Label>
                  <Input id="nickname" name="nickname" autoComplete="username" autoCapitalize="none"
                    minLength={2} maxLength={50} required value={nickname} disabled={submitting}
                    onChange={event => { setNickname(event.target.value); setError(''); }} className="h-11" />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="pin">PIN (숫자 6자리)</Label>
                  <Input id="pin" name="pin" type="password" inputMode="numeric" autoComplete="current-password"
                    pattern="[0-9]{6}" maxLength={6} required value={pin} disabled={submitting}
                    onChange={event => { setPin(event.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }}
                    className="h-11 tracking-widest" />
                </div>
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <Button type="submit" disabled={!canSubmit} className="h-11 w-full">
                  {submitting ? <>로그인 중<LoaderCircle aria-hidden="true" className="animate-spin" /></> :
                    <>로그인<ArrowRight aria-hidden="true" /></>}
                </Button>
              </form>}
            </>
          )}
        </div>
      </section>
    </AppLayout>
  );
}
