'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, LoaderCircle } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { loginDestination } from '@/lib/http';

export default function LoginPage() {
  const { login, isAuthenticated, loading } = useAuth();
  const router = useRouter();
  const [nickname, setNickname] = useState('');
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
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
      setError(message === 'Invalid nickname or PIN' ? '닉네임 또는 PIN을 확인해 주세요.' : message || '로그인하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppLayout publicView>
      <section className="grid flex-1 place-items-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-sm">
          <Card>
            <CardHeader className="relative isolate overflow-hidden border-b">
              <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 -z-10 w-1/2 opacity-25 [background-image:radial-gradient(var(--muted-foreground)_1px,transparent_1px)] [background-size:12px_12px] [mask-image:linear-gradient(to_right,transparent,black)]" />
              <h1 className="text-3xl font-semibold tracking-tight">로그인</h1>
            </CardHeader>
            <CardContent>
              {loading || isAuthenticated ? (
                <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                  <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />로그인 상태 확인 중
                </p>
              ) : (
                <form onSubmit={handleSubmit} className="grid gap-5" aria-busy={submitting}>
                  <div className="grid gap-2">
                    <Label htmlFor="nickname">닉네임</Label>
                    <Input id="nickname" name="nickname" autoComplete="username" autoCapitalize="none"
                      minLength={2} maxLength={50} required value={nickname} disabled={submitting}
                      onChange={event => { setNickname(event.target.value); setError(''); }} className="h-11" />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="pin">PIN 코드 (6자리)</Label>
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
                </form>
              )}
            </CardContent>
          </Card>
          <div className="mt-4 text-center">
            <Button asChild variant="link" className="text-muted-foreground">
              <Link href="/"><ArrowLeft aria-hidden="true" />공간 홈으로</Link>
            </Button>
          </div>
        </div>
      </section>
    </AppLayout>
  );
}
