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

  if (pathname === '/') {
    return <ThemeProvider attribute="class" defaultTheme="light" enableSystem>{children}</ThemeProvider>;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ThemeProvider key={pathname === '/login' ? 'login' : 'app'} attribute="class" defaultTheme={pathname === '/login' ? 'light' : 'dark'} enableSystem>
          <TagProvider>
            <ProtectedRoute>{children}</ProtectedRoute>
          </TagProvider>
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}