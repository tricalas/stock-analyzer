from datetime import date, datetime, timezone
from unittest.mock import patch
import unittest

import test_regressions as fixtures
from app.models import TradePosition, StockPriceHistory, PipelineRun
from app.trading import buy_limit, exit_signal, sessions, choose, visible_reclaims, cash_balance
from app.trade_indices import trend
from app.weekly_recommendations import screening_sessions
from app.freshness import session_close


class Rules(unittest.TestCase):
    def setUp(self):
        self.days = sessions(date(2026, 1, 2), date(2026, 5, 1), 'US')
        self.trade = TradePosition(bought=self.days[0], price=100, quantity=5)
        self.closes = dict.fromkeys(self.days, 100)

    def signal(self, n):
        return exit_signal(self.trade, self.days[:n], self.closes)

    def test_decision_only_on_day_20_and_hard_exit_at_60(self):
        self.closes[self.days[10]] = 140
        self.assertIsNone(self.signal(19))
        self.closes[self.days[19]] = 119.99
        self.assertEqual(self.signal(20)['quantity'], 5)
        self.closes[self.days[22]] = 130
        self.assertEqual(self.signal(23)['date'], self.days[19])
        self.closes[self.days[19]] = 120
        self.assertEqual(self.signal(20)['quantity'], 2)
        self.assertEqual(self.signal(40)['date'], self.days[19])
        self.trade.partial = self.days[20]
        self.assertIsNone(self.signal(59))
        self.assertEqual(self.signal(60)['quantity'], 3)
        self.closes[self.days[24]] = 95
        self.assertEqual(self.signal(30)['date'], self.days[24])
        self.assertEqual(self.signal(30)['quantity'], 3)

    def test_stop_precedes_partial_and_single_share_extends(self):
        self.trade.quantity = 1
        self.closes[self.days[19]] = 120
        self.assertIsNone(self.signal(20))
        self.assertEqual(self.signal(60)['quantity'], 1)
        self.closes[self.days[0]] = 95
        self.assertEqual(self.signal(20)['date'], self.days[0])

    def test_limits(self):
        self.assertTrue(buy_limit([self.trade], self.days[9], 'US'))
        self.assertFalse(buy_limit([self.trade], self.days[10], 'US'))
        second = TradePosition(bought=self.days[10])
        self.assertTrue(buy_limit([self.trade, second], date(2026, 1, 31), 'US'))
        self.assertFalse(buy_limit([self.trade, second], self.days[22], 'US'))
        self.assertTrue(buy_limit([self.trade, second, TradePosition(bought=self.days[22])], self.days[42], 'US'))
        self.assertAlmostEqual(cash_balance([self.trade], 'US'), 100_000_000 - 700700)

    def test_index_requires_both_conditions_and_exact_dates(self):
        prices = dict(zip(self.days, range(200, 100, -1)))
        self.assertTrue(trend(prices, self.days)['blocked'])
        prices[self.days[-1]] = 250
        self.assertFalse(trend(prices, self.days)['blocked'])
        del prices[self.days[-2]]
        with self.assertRaises(KeyError):
            trend(prices, self.days)


class TradingAPI(unittest.TestCase):
    headers = fixtures.Regressions.headers
    tearDown = fixtures.Regressions.tearDown
    day = date(2026, 12, 11)
    target = '2026-12-14'

    def setUp(self):
        fixtures.Regressions.setUp(self)
        self.clock = patch('app.routers.trading.clock',
            return_value=(self.day, datetime(2026, 12, 14, 16, tzinfo=timezone.utc)))
        self.clock.start()
        self.addCleanup(self.clock.stop)
        self.indices = patch('app.trading.market_trends', return_value={'NASDAQ': {'blocked': False}})
        self.indices.start()
        self.addCleanup(self.indices.stop)
        self.fill = dict(market='US', symbol='TEST', price=100, quantity=5, day=self.target)

    def get(self, user=None):
        response = self.client.get('/api/trading', headers=self.headers(user))
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def buy(self, **fields):
        return self.client.post('/api/trading/buys', json={**self.fill, **fields}, headers=self.headers())

    def test_signal_entry_visibility_and_undo(self):
        self.assertEqual(self.client.get('/api/trading').status_code, 401)
        self.assertIsNone(self.get()['buy'])
        days = screening_sessions(self.day)
        prices = [100.] * len(days)
        prices[-162:-157] = [120, 140, 150, 130, 110]
        prices[-6:] = [92, 102, 97, 98, 99, 101]
        self.db.add_all(StockPriceHistory(stock_id=self.stock.id, date=d, close_price=p, open_price=p,
                        high_price=p+1, low_price=p-1, volume=1000, updated_at=session_close(d, 'US'))
                        for d, p in zip(days, prices))
        self.db.add(PipelineRun(id='ready', session_date=self.day, stage='completed', status='completed',
                                completed_at=datetime(2026, 12, 12)))
        self.db.commit()
        pick = self.get()['buy']
        self.assertEqual(pick['symbol'], 'TEST')
        self.assertEqual(pick['pattern']['first_breakout_date'], str(days[-5]))
        self.assertEqual(pick['breakout'], str(self.day))
        self.assertEqual(self.buy(breakout='2026-12-10').status_code, 409)
        self.assertEqual(self.buy(breakout=pick['breakout'], price=97).status_code, 200)
        self.assertEqual(self.buy().status_code, 409)
        account = self.get()
        self.assertIsNone(account['buy'])
        self.assertEqual(account['holdings'][0]['age'], 0)
        self.assertEqual(self.get(self.user)['holdings'], [])
        path = '/api/trading/%s/last?step=buy' % account['holdings'][0]['position_id']
        self.assertEqual(self.client.delete(path, headers=self.headers(self.user)).status_code, 404)
        self.assertEqual(self.client.delete(path, headers=self.headers()).status_code, 200)
        self.assertEqual(self.get()['cash'], 100_000_000)

    def test_manual_entry_partial_and_closed(self):
        self.assertEqual(self.buy(day='2026-12-12').status_code, 422)
        self.assertEqual(self.buy(day='2026-12-15').status_code, 422)
        self.assertEqual(self.buy(quantity=0).status_code, 422)
        self.assertEqual(self.buy(quantity=215).status_code, 409)
        days = screening_sessions(self.day)[-20:]
        self.assertEqual(self.buy(day=str(days[0])).status_code, 200)
        self.db.add(StockPriceHistory(stock_id=self.stock.id, date=self.day, close_price=120,
                                     updated_at=session_close(self.day, 'US')))
        self.db.commit()
        row = self.get()['holdings'][0]
        self.assertEqual(row['sell']['quantity'], 2)
        path = '/api/trading/%s/sells' % row['position_id']
        body = {**self.fill, 'price': 121, 'quantity': 2, 'expected_remaining': 5}
        self.assertEqual(self.client.post(path, json=body, headers=self.headers(self.user)).status_code, 404)
        self.assertEqual(self.client.post(path, json=body, headers=self.headers()).status_code, 200)
        self.assertEqual(self.client.post(path, json=body, headers=self.headers()).status_code, 409)
        remaining = self.get()['holdings'][0]
        self.assertEqual(remaining['quantity'], 3)
        self.assertIsNone(remaining['sell'])
        self.assertEqual(self.client.post(path, json={**body, 'quantity': 3, 'expected_remaining': 3}, headers=self.headers()).status_code, 200)
        self.assertEqual(self.get()['holdings'], [])

    def test_korean_board_and_repeated_breakout(self):
        items = [dict(id=i, breakout='2026-12-10', exchange=board, close_price=10_000, ma90_distance=1.5, pattern=dict(sessions_since_breakout=0))
                 for i, board in enumerate(['KOSPI', 'KOSDAQ', 'KOSDAQ'], 1)]
        trades = [TradePosition(stock_id=2, breakout=date(2026, 12, 10), closed=self.day)]
        trends = {'KOSPI': None, 'KOSDAQ': {'blocked': False}}
        visible = visible_reclaims(self.db, self.admin, {'picks': items}, trades)
        pick, _ = choose(visible, trends, 'KR', 30_000_000)
        self.assertEqual(pick['id'], 3)
