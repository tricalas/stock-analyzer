from datetime import date, datetime, timezone
import unittest
from unittest.mock import patch

import test_regressions as fixtures
from app.models import PaperSession, PaperPosition, TradePosition, StockPriceHistory, PipelineRun
from app.paper_trading import advance, paper_dashboard, performance
from app.trading import CAPITAL, trade_cash
from app.freshness import session_close
from app.weekly_recommendations import screening_sessions


class PaperTrading(unittest.TestCase):
    headers = fixtures.Regressions.headers
    tearDown = fixtures.Regressions.tearDown
    friday = date(2026, 12, 11)
    monday = date(2026, 12, 14)
    before = datetime(2026, 12, 14, 14, 29, tzinfo=timezone.utc)
    after = datetime(2026, 12, 14, 14, 30, tzinfo=timezone.utc)

    def setUp(self):
        fixtures.Regressions.setUp(self)
        for key, value in [
            ('app.trading.market_trends', {'NASDAQ': {'blocked': False}}),
            ('app.trading.screen', {'missing': 0, 'picks': [
                dict(id=self.stock.id, symbol=self.stock.symbol, name=self.stock.name, market='US',
                     exchange='NASDAQ', naver_symbol='TEST.O', breakout=str(self.friday), close_price=100, ma90_distance=1.0, pattern=dict(sessions_since_breakout=0))]}),
        ]:
            mock = patch(key, return_value=value)
            mock.start()
            self.addCleanup(mock.stop)
        self.ready(self.friday)

    def ready(self, day):
        self.db.add(PipelineRun(id=str(day), session_date=day, stage='completed', status='completed',
                               completed_at=session_close(day, 'US')))
        self.db.commit()

    def bar(self, day, op, close):
        self.db.add(StockPriceHistory(stock_id=self.stock.id, date=day, volume=500, open_price=op,
                                     close_price=close, updated_at=session_close(day, 'US')))
        self.db.commit()

    def tick(self, now):
        advance(self.db, self.admin, 'US', now)
        self.db.commit()

    def view(self, day=None):
        return paper_dashboard(self.db, self.admin, 'US', day or self.friday, self.after)

    def test_frozen_friday_signal_monday_open_retries_and_no_manual_writes(self):
        self.db.add(TradePosition(user_id=self.admin.id, market='US', stock_id=self.stock.id,
                                  quantity=1, bought=self.friday, price=19))
        self.db.commit()
        with patch('app.paper_trading.opening_price', side_effect=[None, 110]) as mock:
            self.tick(self.before)
            mock.assert_not_called()
            self.assertEqual(self.view()['buy']['quantity'], 214)
            self.tick(self.after)
            self.assertEqual(self.view()['holdings'], [])
            self.tick(self.after)
            self.tick(self.after)
            self.assertEqual(mock.call_count, 2)
        v = self.view()
        self.assertEqual(len(v['holdings']), 1)
        self.assertEqual(v['paper']['outcome']['fills'][0]['stock_id'], self.stock.id)
        self.assertEqual(v['history'][0]['stock_id'], self.stock.id)
        self.assertEqual((v['holdings'][0]['quantity'], v['holdings'][0]['price']), (194, 110))
        self.assertEqual(v['paper']['profit'], round(-194 * 110 * 1400 * .001))
        self.assertIsNone(v['paper']['win_pct'])
        self.assertEqual(self.db.query(TradePosition).one().price, 19)
        self.assertEqual(self.client.get('/api/trading/paper').status_code, 401)
        for user, market, count in [(self.admin, 'US', 1), (self.user, 'US', 0), (self.admin, 'KR', 0)]:
            result = self.client.get('/api/trading/paper', params={'market': market}, headers=self.headers(user))
            self.assertEqual(result.status_code, 200, result.text)
            self.assertEqual(len(result.json()['history']), count)

    def test_replay_stops_next_open_instead_of_close(self):
        self.tick(self.before)
        self.bar(self.monday, 100, 95)
        self.ready(self.monday)
        tuesday = date(2026, 12, 15)
        self.bar(tuesday, 90, 130)
        self.tick(datetime(2026, 12, 15, 16, tzinfo=timezone.utc))
        t = self.db.query(PaperPosition).one()
        self.assertEqual((t.bought, t.price, t.closed, t.close_price), (self.monday, 100, tuesday, 90))
        stats = self.view(self.monday)['paper']
        self.assertEqual(stats['win_pct'], 0)
        self.assertEqual(stats['profit'], round(214 * 1400 * (90*.999 - 100*1.001)))
        self.assertAlmostEqual(stats['return_pct'], stats['profit'] / 1e6, places=5)

    def test_missing_session_does_not_stall_following_decisions(self):
        self.tick(self.before)
        self.bar(self.monday, 100, 95)
        tuesday = date(2026, 12, 15)
        self.ready(tuesday)
        self.bar(tuesday, 92, 100)
        self.tick(datetime(2026, 12, 15, 22, tzinfo=timezone.utc))
        self.assertEqual(self.db.query(PaperPosition).one().closed, tuesday)
        self.assertEqual(self.db.query(PaperSession).count(), 3)
        self.assertIsNone(self.db.query(PaperSession).filter_by(day=self.monday).one().plan['buy'])

    def test_half_exit_counts_once_after_final_sale(self):
        days = screening_sessions(self.friday)[-20:]
        t = PaperPosition(user_id=self.admin.id, market='US', stock_id=self.stock.id, bought=days[0],
                          price=100, quantity=5)
        self.db.add(t)
        self.bar(self.friday, 110, 120)
        self.bar(self.monday, 125, 95)
        self.tick(self.after)
        self.assertEqual((t.partial_price, t.remaining), (125, 3))
        self.assertEqual(self.view()['paper']['closed'], 0)
        self.ready(self.monday)
        self.bar(date(2026,12,15), 90, 91)
        self.tick(datetime(2026, 12, 15, 16, tzinfo=timezone.utc))
        stats = self.view(self.monday)['paper']
        self.assertEqual((stats['closed'], stats['wins'], stats['win_pct']), (1, 1, 100))
        self.assertAlmostEqual(trade_cash(t, 'US'), (520*.999 - 500*1.001)*1400)

    def test_korean_fee_tax_and_missing_mark(self):
        t = PaperPosition(market='KR', price=10000, quantity=10, closed=self.monday, close_price=10030)
        stats = performance([t], 'KR', [])
        self.assertEqual(stats['wins'], 0)
        self.assertEqual(stats['equity'], round(CAPITAL + 100300*.997 - 100000*1.001))
        self.assertIsNone(performance([], 'US', [dict(age=3, close=None)])['return_pct'])

    def test_no_substitution_for_missing_open(self):
        self.tick(self.before)
        self.ready(self.monday)
        with patch('app.paper_trading.requests.get') as get:
            get.return_value.json.return_value = [
                dict(localTradedAt=str(self.friday), openPrice='123'),
                dict(localTradedAt=str(self.monday), openPrice='0')]
            self.tick(self.after)
        self.assertIsNone(self.db.query(PaperPosition).first())
        self.assertTrue(self.db.query(PaperSession).one().outcome['skipped'])

    def test_reset_date_is_independent_of_signal_day_and_survives_plan_refresh(self):
        self.assertIsNone(self.view()['paper']['start'])
        self.tick(self.before)
        self.assertEqual(self.view()['paper']['start'], self.friday)
        row = self.db.query(PaperSession).one()
        row.plan = dict(row.plan, entry_rule='old', reset_on=str(self.monday))
        self.db.commit()
        self.tick(self.before)
        view = self.view()
        self.assertEqual(view['paper']['start'], self.monday)
        self.assertEqual(view['paper']['signal_day'], self.friday)
        self.assertEqual(view['target'], self.monday)
        self.assertEqual(view['cash'], CAPITAL)
        self.bar(self.monday, 100, 101)
        self.ready(self.monday)
        self.tick(datetime(2026, 12, 14, 22, tzinfo=timezone.utc))
        self.assertEqual(self.view(self.monday)['paper']['start'], self.monday)
        self.assertEqual(self.db.query(PaperPosition).one().bought, self.monday)

    def test_legacy_pending_buy_rechecked_once_without_changing_filled_orders(self):
        self.tick(self.before)
        row = self.db.query(PaperSession).one()
        original = row.plan
        row.plan = dict(original, entry_rule='old', buy=dict(original['buy'], symbol='OLD'))
        self.db.commit()
        self.tick(self.before)
        self.assertEqual(row.plan['buy']['symbol'], 'TEST')
        self.bar(self.monday, 99, 102)
        self.tick(self.after)
        self.assertIn('재돌파', row.outcome['fills'][0]['reason'])
        row.plan = dict(row.plan, entry_rule='old')
        self.db.commit()
        self.tick(self.after)
        self.assertEqual(row.plan['entry_rule'], 'old')
        self.assertEqual(self.db.query(PaperPosition).count(), 1)
