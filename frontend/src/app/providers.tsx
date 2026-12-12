'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { useState } from 'react';
import { usePathname } from 'next/navigation';
import ProtectedRoute from '@/components/ProtectedRoute';
import { TagProvider } from '@/contexts/TagContext';
import { AuthProvider } from '@/contexts/AuthContext';

export default function Providers({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 1000 * 60,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  const isHome = pathname === '/';
  const publicTheme = isHome || pathname === '/login';

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ThemeProvider key={publicTheme ? 'public' : 'app'} attribute="class" defaultTheme={publicTheme ? 'light' : 'dark'} enableSystem>
          {isHome ? children : (
            <TagProvider>
              <ProtectedRoute>{children}</ProtectedRoute>
            </TagProvider>
          )}
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}