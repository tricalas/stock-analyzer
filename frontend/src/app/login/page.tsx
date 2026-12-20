'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ChevronDown, LoaderCircle, LockKeyhole, Orbit } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import GoogleSignIn from '@/components/GoogleSignIn';
import { useAuth } from '@/contexts/AuthContext';
import { API_BASE_URL, loginDestination } from '@/lib/http';
import styles from './login.module.css';

export default function LoginPage() {
  const { isAuthenticated, loading } = useAuth();
  const router = useRouter();
  const providers = useQuery({
    queryKey: ['auth-providers'],
    enabled: !loading && !isAuthenticated,
    retry: 1,
    queryFn: async (): Promise<{ google_client_id: string | null }> => {
      const response = await fetch(API_BASE_URL + '/api/auth/providers', { cache: 'no-store' });
      if (!response.ok) throw new Error();
      return response.json();
    },
  });

  useEffect(() => {
    if (!loading && isAuthenticated) {
      const next = new URLSearchParams(window.location.search).get('next');
      router.replace(loginDestination(next));
    }
  }, [isAuthenticated, loading, router]);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label="Tricalas공간 홈">
          <span><Orbit size={26} strokeWidth={1.65} /></span>Tricalas공간
        </Link>
        <Link href="/" className={styles.home}><ArrowLeft size={16} />홈으로</Link>
      </header>
      <div className={styles.scene}>
        <div className={styles.planet} aria-hidden="true">
          <svg className={styles.orbits} viewBox="0 0 800 800" fill="none">
            <g stroke="currentColor" strokeWidth=".8">
              <circle cx="400" cy="400" r="322" opacity=".4" />
              <circle cx="400" cy="400" r="402" strokeDasharray="2 7" opacity=".65" />
              <circle cx="400" cy="400" r="488" opacity=".2" />
              <path d="M58 306h14m-7-7v14M692 652h12m-6-6v12" />
            </g>
            <g fill="currentColor">
              <circle cx="608" cy="154" r="3" />
              <circle cx="167" cy="622" r="4" />
              <circle cx="47" cy="592" r="2.5" />
              <circle cx="520" cy="16" r="3" />
            </g>
          </svg>
          <div className={styles.saturn} />
          <span className={styles.caption}>Saturn</span>
        </div>
        <section className={styles.panel} aria-labelledby="login-title">
          <div className={styles.seal} aria-hidden="true"><LockKeyhole size={25} strokeWidth={1.6} /></div>
          <h1 id="login-title">로그인</h1>
          <p className={styles.description}>등록된 Google 계정으로 로그인해 주세요.</p>
          <div className={styles.action}>
            {loading || isAuthenticated || providers.isPending ? (
              <p role="status"><LoaderCircle size={18} className="animate-spin" />로그인 상태 확인 중</p>
            ) : providers.isError || !providers.data.google_client_id ? (
              <div role="alert">
                <p>Google 로그인을 불러오지 못했습니다.</p>
                <button onClick={() => providers.refetch()}>다시 시도</button>
              </div>
            ) : <GoogleSignIn clientId={providers.data.google_client_id} />}
          </div>
          <details className={styles.help}>
            <summary>로그인이 안 되시나요?<ChevronDown size={15} /></summary>
            <p>관리자에게 등록한 Gmail 또는 Google Workspace 계정인지 확인해 주세요. 로그인 창이 열리지 않으면 이 사이트의 팝업을 허용해 주세요.</p>
          </details>
        </section>
      </div>
    </main>
  );
}
