import axios from 'axios';
import type { Market } from './market';
import type { Freshness } from './freshness';

import { API_BASE_URL, loginPath } from './http';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Add auth token to all requests
api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('auth_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

// Handle 401 errors (unauthorized)
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Token expired or invalid
      if (typeof window !== 'undefined') {
        localStorage.removeItem('auth_token');
        window.location.href = loginPath(window.location.pathname);
      }
    }
    return Promise.reject(error);
  }
);

export interface Stock {
  naver_symbol?: string | null;
  freshness?: Freshness;
  id: number;
  symbol: string;
  name: string;
  market: string;
  exchange?: string;
  sector?: string;
  industry?: string;

  // 기본 가격 정보
  current_price?: number;
  previous_close?: number;
  change_amount?: number;
  change_percent?: number;

  // 기업 정보
  face_value?: number;
  market_cap?: number;
  shares_outstanding?: number;
  foreign_ratio?: number;
  trading_volume?: number;

  // 재무 지표
  per?: number;
  roe?: number;

  // 순위 정보
  market_cap_rank?: number;

  is_active: boolean;
  created_at: string;
  updated_at: string;

  // 히스토리 데이터 상태
  history_records_count?: number;
  history_precision_version?: number;
  history_latest_date?: string;
  history_oldest_date?: string;
  has_history_data?: boolean;
  ma90_price?: number | null;
  ma90_percentage?: number | null;

  // 이전 버전 호환성을 위한 필드들
  latest_price?: number;
  latest_change?: number;
  latest_change_percent?: number;
  latest_volume?: number;

  // 즐겨찾기 상태
  is_favorite?: boolean;

  // 싫어요 상태
  is_dislike?: boolean;

  // 태그 목록
  tags?: Tag[];

  // 최신 태그 활동 날짜
  latest_tag_date?: string;

  ma_period?: 90 | 200;
  ma_periods?: (90 | 200)[];
  ma_comparison_ma90_percentage?: number | null;
  ma_price?: number;
  ma_percentage?: number;
  ma_snapshot_date?: string;
  ma_comparison_date?: string;
  ma_weekly_status?: 'new' | 'continuing' | 'unknown';
  ma_comparison_percentage?: number | null;
  ma90_snapshot_date?: string;
  ma90_comparison_date?: string;
  ma90_weekly_status?: 'new' | 'continuing' | 'unknown';
  ma90_comparison_percentage?: number | null;
  is_archived?: boolean;

  // MA90 스크리너 전용 필드
  max_high_price?: number;
  from_high_percent?: number;
}

export interface MaSnapshot {
  market: Market;
  period: 90 | 200;
  periods: (90 | 200)[];
  session_date: string;
  comparison_date: string;
  origin: 'scheduled' | 'reconstructed';
  recorded_at: string;
  target_count: number;
  evaluated_count: number;
  insufficient_count: number;
  missing_count: number;
  unverified_count: number;
  matched_count: number;
  new_count: number;
  unknown_count: number;
}
export type Ma90Mode = 'new' | 'all' | 'continuing' | 'unknown';
export type Ma90Snapshot = MaSnapshot;
export interface Ma90SnapshotResponse extends StockListResponse {
  snapshot: MaSnapshot | null;
  stats: Record<Ma90Mode, number>;
}

export interface WeeklyReport {
  parameters?: { reconstructed?: boolean; universe?: 'archived' | 'current'; reconstruction_anchor?: string };
  week_end: string;
  week_start: string;
  published_at: string;
  methodology: string;
  previous_week_end: string | null;
  target_count: number;
  evaluated_count: number;
  near_count: number;
  breakout_count: number;
  invalid_count: number;
  candidate_count: number;
  selected_count: number;
  unverified_count: number;
  insufficient_count: number;
  missing_count: number;
}

export interface ChartCandle {
  ma200: number | null;
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  ma90: number | null;
}

export interface WeeklyPerformance {
  returns: {
    weeks: 1 | 4 | 12;
    date: string;
    percent: number | null;
    status: 'pending' | 'ready' | 'missing';
  }[];
  through: string;
  max_drawdown: number | null;
  drawdown_status: 'pending' | 'tracking' | 'ready' | 'missing';
}

export interface WeeklyAverage {
  week_end: string;
  count: number;
  returns: (WeeklyPerformance['returns'][number] & { count: number })[];
}

export interface WeeklyPick {
  chart?: ChartCandle[];
  performance?: WeeklyPerformance;
  stock_id: number;
  rank: number | null;
  symbol: string;
  name: string;
  market: string;
  exchange: string | null;
  naver_symbol: string | null;
  close_price: number;
  ma90_distance: number;
  signal_count: number;
  latest_signal_date: string;
  signals: { strategy: string; label: string; date: string; price: number }[];
  average_turnover: number;
  daily_volatility: number;
  weekly_status: 'new' | 'continuing' | 'uncompared';
  is_archived: boolean;
  pattern: {
    peak_date: string;
    peak_price: number;
    peak_sessions: number;
    low_date: string;
    low_price: number;
    sessions_since_low: number;
    sessions_since_breakout: number;
    breakout_distance: number;
    change_since_breakout: number;
    decline_percent: number;
    breakout_date: string;
    breakout_price: number;
    breakout_ma90: number;
    ma90: number;
  };
}

export interface WeeklyRecommendationResponse {
  market: string;
  report: WeeklyReport | null;
  items: WeeklyPick[];
  hidden_count: number;
  total: number;
}

export type StockTags = { tags: Tag[]; assignments: Record<number, number[]> };

export interface Tag {
  id: number;
  name: string;
  display_name: string;
  color?: string;
  icon?: string;
  order?: number;
  is_active?: boolean;
  created_at: string;
  updated_at: string;
}

export interface StockListResponse {
  total: number;
  total_in_db?: number;  // DB 전체 종목 수
  market_counts?: Record<string, number>;  // 마켓별 종목 수 (US, KR)
  stocks: Stock[];
  page: number;
  page_size: number;
}

export interface StockPrice {
  id: number;
  stock_id: number;
  date: string;
  open?: number;
  high?: number;
  low?: number;
  close: number;
  volume?: number;
  change?: number;
  change_percent?: number;
  created_at: string;
}

export interface CrawlingStatus {
  success: number;
  failed: number;
  total: number;
  message?: string;
}

function maPath(period: 90 | 200, market: Market) {
  return `/api/ma${period}${market === 'KR' ? '/kr' : ''}`;
}

export const stockApi = {
  getChartPreviews: async (ids: number[], asOf: string | undefined, signal: AbortSignal, starts?: string[]) => {
    const params = new URLSearchParams();
    ids.forEach(id => params.append('ids', String(id)));
    starts?.forEach(date => params.append('starts', date));
    if (asOf) params.set('as_of', asOf);
    return (await api.get<Record<number, { symbol: string; market: string; chart: ChartCandle[] }>>(
      '/api/stocks/chart-previews', { params, signal }
    )).data;
  },

  getStocks: async (params?: {
    market?: string;
    ranked_only?: boolean;
    exchange?: string;
    sector?: string;
    skip?: number;
    limit?: number;
    order_by?: string;
    order_dir?: string;
  }): Promise<StockListResponse> => {
    const response = await api.get('/api/stocks', { params });
    return response.data;
  },

  searchStocks: async (params: {
    q: string;
    market?: string;
    ranked_only?: boolean;
    limit?: number;
  }, signal?: AbortSignal): Promise<StockListResponse> => {
    const response = await api.get('/api/stocks/search', { params, signal });
    return response.data;
  },

  getStock: async (id: number): Promise<Stock> => {
    const response = await api.get(`/api/stocks/${id}`);
    return response.data;
  },

  getStockPrices: async (
    id: number,
    params?: { start_date?: string; end_date?: string }
  ): Promise<StockPrice[]> => {
    const response = await api.get(`/api/stocks/${id}/prices`, { params });
    return response.data;
  },

  crawlStocks: async (market: string = 'ALL'): Promise<{ task_id: string; success: boolean; message: string }> => {
    const response = await api.post('/api/crawl/stocks', null, {
      params: { market },
    });
    return response.data;
  },

  getSchedulerStatus: async () => {
    const response = await api.get('/api/scheduler/status');
    return response.data;
  },

  getStockPriceHistory: async (stockId: number, days: number = 30) => {
    const response = await api.get(`/api/stocks/${stockId}/price-history`, {
      params: { days }
    });
    return response.data;
  },

  crawlStockHistory: async (stockId: number, days: number = 100): Promise<CrawlingStatus> => {
    const response = await api.post(`/api/stocks/${stockId}/crawl-history`, null, {
      params: { days }
    });
    return response.data;
  },

  getStockHistoryStatus: async (stockId: number) => {
    const response = await api.get(`/api/stocks/${stockId}/history-status`);
    return response.data;
  },

  // 단일 종목 히스토리 동기화 (하이브리드 전략)
  syncStockHistory: async (stockId: number, days: number = 180): Promise<{
    success: boolean;
    mode: 'skip' | 'incremental' | 'full';
    message: string;
    stock_id: number;
    symbol: string;
    name: string;
    records_count: number;
    last_date: string | null;
    records_added: number;
  }> => {
    const response = await api.post(`/api/stocks/${stockId}/sync-history`, null, {
      params: { days }
    });
    return response.data;
  },

  deleteStock: async (stockId: number) => {
    const response = await api.delete(`/api/stocks/${stockId}`);
    return response.data;
  },

  // 즐겨찾기 관련 API
  addToFavorites: async (stockId: number) => {
    const response = await api.post(`/api/stocks/${stockId}/favorite`);
    return response.data;
  },

  removeFromFavorites: async (stockId: number) => {
    const response = await api.delete(`/api/stocks/${stockId}/favorite`);
    return response.data;
  },

  getFavorites: async (): Promise<StockListResponse> => {
    const response = await api.get('/api/favorites');
    return response.data;
  },

  // 싫어요 관련 API
  addToDislikes: async (stockId: number) => {
    const response = await api.post(`/api/stocks/${stockId}/dislike`);
    return response.data;
  },

  removeFromDislikes: async (stockId: number) => {
    const response = await api.delete(`/api/stocks/${stockId}/dislike`);
    return response.data;
  },

  getDislikes: async (): Promise<StockListResponse> => {
    const response = await api.get('/api/dislikes');
    return response.data;
  },

  // 단일 종목 분석
  analyzeStock: async (stockId: number) => {
    const response = await api.post(`/api/stocks/${stockId}/analyze`);
    return response.data;
  },

  // 태그 관련 API
  getTags: async (): Promise<StockTags> => {
    const response = await api.get('/api/tags');
    return response.data;
  },

  createTag: async (tag: Partial<Tag>): Promise<Tag> => {
    const response = await api.post('/api/tags', tag);
    return response.data;
  },

  updateTag: async (tagId: number, tag: Partial<Tag>): Promise<Tag> => {
    const response = await api.put(`/api/tags/${tagId}`, tag);
    return response.data;
  },

  deleteTag: async (tagId: number) => {
    const response = await api.delete(`/api/tags/${tagId}`);
    return response.data;
  },

  addTagToStock: async (stockId: number, tagId: number) => {
    const response = await api.post(`/api/stocks/${stockId}/tags/${tagId}`);
    return response.data;
  },

  removeTagFromStock: async (stockId: number, tagId: number) => {
    const response = await api.delete(`/api/stocks/${stockId}/tags/${tagId}`);
    return response.data;
  },

  getMaDates: async (period: 90 | 200, market: Market = 'US') => (await api.get<{ dates: MaSnapshot[]; expected_session: string }>(`${maPath(period, market)}/dates`)).data,
  getMaSnapshot: async (period: 90 | 200, params: { session_date: string; mode: Ma90Mode; search: string; skip: number; limit: number }, market: Market = 'US') =>
    (await api.get<Ma90SnapshotResponse>(`${maPath(period, market)}/snapshots`, { params })).data,

  getWeeklyAverages: async (market: Market, search: string) =>
    (await api.get<{ market: Market; weeks: WeeklyAverage[] }>('/api/recommendations/performance', { params: { market, search } })).data,
  getRecommendationWeeks: async (market: string) => (await api.get<{ market: string; weeks: WeeklyReport[]; expected_week_end: string; history_preparation: { status: string; stage: string } | null }>('/api/recommendations/weeks', { params: { market } })).data,
  getRecommendations: async (params: { market: string; week_end?: string; search?: string; include_history?: boolean; include_insights?: boolean }) =>
    (await api.get<WeeklyRecommendationResponse>('/api/recommendations', { params })).data,

  getMa90Dates: async () => (await api.get<{ dates: MaSnapshot[]; expected_session: string }>('/api/ma90/dates')).data,
  getMa90Snapshot: async (params: { session_date: string; mode: Ma90Mode; search: string; skip: number; limit: number }) =>
    (await api.get<Ma90SnapshotResponse>('/api/ma90/snapshots', { params })).data,

  getMa90Stocks: async (params?: {
    skip?: number;
    limit?: number;
  }): Promise<StockListResponse> => {
    const response = await api.get('/api/stocks/ma90-screener', { params });
    return response.data;
  },

  getStocksByTag: async (tagName: string, params?: {
    market?: Market;
    skip?: number;
    limit?: number;
  }): Promise<StockListResponse> => {
    const response = await api.get(`/api/stocks/by-tag/${tagName}`, { params });
    return response.data;
  },

  // 시그널 관련 API
  getStockSignals: async (stockId: number, days: number = 120) => {
    const response = await api.get(`/api/stocks/${stockId}/signals`, { params: { days } });
    return response.data;
  },

  scanAllSignals: async (params?: {
    days?: number;
    mode?: 'tagged' | 'all' | 'top';
    limit?: number;
  }) => {
    const response = await api.get('/api/signals/scan', { params });
    return response.data;
  },

};

// 유저 관리 API
export const userApi = {
  getAllUsers: async () => {
    const response = await api.get('/api/auth/users');
    return response.data;
  },

  inviteGoogle: async (data: { email: string; user_id: number } | { email: string; nickname: string }) =>
    (await api.post('/api/auth/users/google', data)).data,

  deleteUser: async (userId: number) => {
    const response = await api.delete(`/api/auth/users/${userId}`);
    return response.data;
  },
};

export default api;
