export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');

function isMenuPath(path: string | null) {
  return !!path && (/^\/[a-z0-9-]+$/.test(path) || /^\/(stocks|signals|recommendations|ma90)\/kr$/.test(path) || /^\/signals\/(kr\/)?\d+$/.test(path)) && path !== '/login' && path !== '/stocks';
}

export function loginDestination(next: string | null) {
  if (next === 'stock-dashboard') return '/stocks';
  return next && isMenuPath(next) ? next : '/stocks';
}

export function loginPath(pathname: string) {
  return isMenuPath(pathname) ? '/login?next=' + encodeURIComponent(pathname) : '/login';
}

/** One transport for authenticated fetch calls, including admin pages. */
export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const token = typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null;
  if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(input, { ...init, headers });
  if (response.status === 401 && token && typeof window !== 'undefined' && !String(input).endsWith('/api/auth/login')) {
    localStorage.removeItem('auth_token');
    window.location.assign(loginPath(window.location.pathname));
  }
  return response;
}
