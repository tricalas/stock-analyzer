'use client';

import { apiFetch, API_BASE_URL } from '@/lib/http';

import React, { createContext, useCallback, useContext, useState, useEffect, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';

interface User {
  id: number;
  user_token: string;
  nickname: string;
  is_admin: boolean;
  google_linked: boolean;
  timezone: string;
  created_at: string;
  last_login: string | null;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (nickname: string, pin: string) => Promise<void>;
  loginGoogle: (credential: string, nonce: string) => Promise<void>;
  register: (nickname: string, pin: string) => Promise<void>;
  logout: () => void;
  updateTimezone: (timezone: string) => Promise<void>;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const queryClient = useQueryClient();

  // Check for existing token on mount
  useEffect(() => {
    const storedToken = localStorage.getItem('auth_token');
    if (storedToken) {
      verifyToken(storedToken);
    } else {
      setLoading(false);
    }
  }, []);

  const verifyToken = async (token: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (response.ok) {
        const userData = await response.json();
        setUser(userData);
        setToken(token);
      } else {
        // Token invalid, clear it
        localStorage.removeItem('auth_token');
        setToken(null);
        setUser(null);
      }
    } catch (error) {
      console.error('Token verification failed:', error);
      localStorage.removeItem('auth_token');
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const signIn = useCallback(async (method: 'login' | 'google', body: Record<string, string>) => {
    const response = await fetch(API_BASE_URL + '/api/auth/' + method, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(typeof error.detail === 'string' ? error.detail : '로그인에 실패했습니다.');
    }
    const data = await response.json();
    await queryClient.cancelQueries();
    queryClient.clear();
    setUser(data.user);
    setToken(data.access_token);
    localStorage.setItem('auth_token', data.access_token);
  }, [queryClient]);

  const login = (nickname: string, pin: string) => signIn('login', { nickname, pin });
  const loginGoogle = useCallback((credential: string, nonce: string) =>
    signIn('google', { credential, nonce }), [signIn]);

  const register = async (nickname: string, pin: string) => {
    try {
      const response = await apiFetch(`${API_BASE_URL}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ nickname, pin }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || 'Registration failed');
      }

      const data = await response.json();
      await queryClient.cancelQueries();
      queryClient.clear();
      setUser(data.user);
      setToken(data.access_token);
      localStorage.setItem('auth_token', data.access_token);
      router.replace('/stocks');
    } catch (error: any) {
      throw error;
    }
  };

  const logout = () => {
    void queryClient.cancelQueries();
    queryClient.clear();
    setUser(null);
    setToken(null);
    localStorage.removeItem('auth_token');
    router.push('/login');
  };

  const updateTimezone = async (timezone: string) => {
    if (!token) {
      throw new Error('Not authenticated');
    }

    try {
      const response = await apiFetch(`${API_BASE_URL}/api/auth/me/timezone`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ timezone }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || 'Failed to update timezone');
      }

      // Update local user state
      if (user) {
        setUser({ ...user, timezone });
      }
    } catch (error: any) {
      throw error;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        loginGoogle,
        register,
        logout,
        updateTimezone,
        isAuthenticated: !!user && !!token,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
