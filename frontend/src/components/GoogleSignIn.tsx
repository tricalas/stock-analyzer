'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { API_BASE_URL } from '@/lib/http';
import { Button } from '@/components/ui/button';

type GoogleIdentity = {
  initialize(options: { client_id: string; nonce: string; callback: (result: { credential: string }) => void }): void;
  renderButton(container: HTMLElement, options: { theme: string; shape: string; size: string; width: number; locale: string }): void;
};

export default function GoogleSignIn({ clientId }: { clientId: string }) {
  const { loginGoogle } = useAuth();
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'submitting' | 'failed'>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!ready || !container.current) return;
    const target = container.current;
    const controller = new AbortController();
    const { signal } = controller;
    let observer: ResizeObserver | undefined;

    async function render() {
      const identity = (window as Window & { google?: { accounts: { id: GoogleIdentity } } }).google?.accounts.id;
      if (!identity) throw new Error();
      const response = await fetch(API_BASE_URL + '/api/auth/google/nonce', { method: 'POST', signal });
      if (!response.ok) throw new Error();
      const { nonce } = await response.json();
      if (signal.aborted) return;
      identity.initialize({
        client_id: clientId, nonce,
        callback: async ({ credential }) => {
          if (signal.aborted) return;
          setState('submitting');
          setError('');
          try {
            await loginGoogle(credential, nonce);
          } catch (cause) {
            if (signal.aborted) return;
            setState('failed');
            setError(cause instanceof Error ? cause.message : 'Google 로그인에 실패했습니다.');
          }
        },
      });
      let width = 0;
      function renderButton() {
        if (!identity || !target.clientWidth || target.clientWidth === width) return;
        width = target.clientWidth;
        target.replaceChildren();
        identity.renderButton(target, { theme: 'outline', shape: 'pill', size: 'large', width, locale: 'ko' });
      }
      renderButton();
      observer = new ResizeObserver(renderButton);
      observer.observe(target);
      setState('ready');
    }

    render().catch(() => { if (!signal.aborted) setState('failed'); });
    return () => {
      controller.abort();
      observer?.disconnect();
      target.replaceChildren();
    };
  }, [clientId, loginGoogle, ready]);

  return (
    <div className="grid grid-cols-1 gap-3">
      <Script src="https://accounts.google.com/gsi/client" onReady={() => setReady(true)}
        onError={() => setState('failed')} />
      <div ref={container} className={state === 'ready' ? 'min-w-0' : 'invisible h-0 overflow-hidden'} />
      {state === 'loading' && <p role="status">Google 로그인 준비 중…</p>}
      {state === 'submitting' && <p role="status">Google 계정 확인 중…</p>}
      {state === 'failed' && <>
        <p role="alert" className="text-sm text-destructive">{error || 'Google 로그인을 불러오지 못했습니다.'}</p>
        <Button variant="outline" onClick={() => window.location.reload()}>다시 시도</Button>
      </>}
    </div>
  );
}
