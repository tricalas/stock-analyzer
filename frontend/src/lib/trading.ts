import type { Market } from './market';

export type Instrument = {
  id: number; market: Market; name: string; symbol: string;
  exchange: string | null; naver_symbol: string | null;
};
export type Pick = Instrument & {
  breakout: string; ma90_distance: number; close_price: number; quantity: number;
  pattern: { decline_percent: number; ma90: number };
};
export type Holding = Instrument & {
  position_id: number; bought: string; price: number; quantity: number; partial: string | null;
  age: number; close: number | null; missing: number;
  sell: { reason: string; date: string; quantity: number } | null;
};
export type RecordRow = {
  position_id: number; symbol: string; bought: string; price: number; quantity: number;
  partial: string | null; partial_price: number | null; closed: string | null; close_price: number | null;
};
export type Account = {
  market: Market; day: string; target: string; last_open: string; cash: number; month_count: number;
  budget: number; fx: number; fee: number; buy: Pick | null; reason: string | null; missing: number;
  trends: Record<string, { close: number; ma20: number; prior_ma20: number; blocked: boolean } | null>;
  holdings: Holding[]; history: RecordRow[];
};
export type Action = { type: 'buy'; item?: Pick } | { type: 'sell'; item: Holding } | { type: 'undo'; item: RecordRow };
