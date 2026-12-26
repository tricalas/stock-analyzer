import type { Market } from './market';

export type Instrument = {
  id: number; market: Market; name: string; symbol: string;
  exchange: string | null; naver_symbol: string | null;
};
export type Reclaim = Instrument & {
  breakout: string; ma90_distance: number; close_price: number;
  pattern: {
    decline_percent: number; ma90: number; low_date: string; low_price: number;
    last_above_ma200_date?: string;
    first_breakout_date: string; lost_date: string; base_low: number; base_sessions: number;
    base_low_date: string; breakout_distance: number; sessions_since_breakout: number;
  };
};
export type Pick = Reclaim & { quantity: number };
export type Holding = Instrument & {
  position_id: number; bought: string; price: number; quantity: number; partial: string | null;
  age: number; close: number | null; missing: number;
  sell: { reason: string; date: string; quantity: number } | null;
};
export type RecordRow = {
  stock_id?: number;
  reason?: string | null; profit?: number | null; return_pct?: number | null;
  position_id: number; symbol: string; bought: string; price: number; quantity: number;
  partial: string | null; partial_price: number | null; closed: string | null; close_price: number | null;
};
export type PaperFill = {
  stock_id?: number | null;
  symbol: string; side: '매수' | '매도'; price: number; quantity: number; reason: string;
};
export type PaperStats = {
  start: string | null; signal_day: string | null; capital: number; equity: number | null;
  profit: number | null; return_pct: number | null; wins: number; closed: number;
  win_pct: number | null; outcome: { fills: PaperFill[]; skipped: string[] } | null;
};
export type Account = {
  paper?: PaperStats;
  market: Market; day: string; target: string; last_open: string; cash: number; month_count: number;
  budget: number; fx: number; fee: number; buy: Pick | null; watch?: Reclaim[]; reason: string | null; missing: number;
  trends: Record<string, { close: number; ma20: number; prior_ma20: number; blocked: boolean } | null>;
  holdings: Holding[]; history: RecordRow[];
};
export type Action = { type: 'buy'; item?: Pick } | { type: 'sell'; item: Holding } | { type: 'undo'; item: RecordRow };
