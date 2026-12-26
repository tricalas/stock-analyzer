from datetime import date, timedelta
import unittest
from unittest.mock import patch

import test_regressions as fixtures
from app.freshness import session_close
from app.golden_cross import crossing
from app.market_clock import calendar
from app.models import Stock, StockPriceHistory, StockTag, StockTagAssignment


class Crossings(unittest.TestCase):
    def test_last_five_sessions_include_today_and_exclude_sixth(self):
        for age in range(5):
            result = crossing([100.] * (204-age) + [101.] * (age+1))
            self.assertEqual((result['kind'], result['offset']), ('confirmed', -age))
        self.assertIsNone(crossing([100.] * 199 + [101.] * 6))

    def test_latest_cross_wins_and_touch_alone_does_not_count(self):
        self.assertIsNone(crossing([100.] * 205))
        self.assertIsNone(crossing([100.] * 204 + [99.]))
        self.assertIsNone(crossing([100.] * 198 + [101.]))
        self.assertEqual(crossing([100.] * 202 + [101., 99., 101.])['offset'], 0)

    def test_flat_close_projection_rolls_both_windows_and_stops_at_five(self):
        for last, offset in [(100.51, 1), (100.17, 5)]:
            prices = [100.] * 198 + [99., last]
            result = crossing(prices)
            self.assertEqual((result['kind'], result['offset']), ('projected', offset))
            self.assertAlmostEqual(result['ma90'], sum(prices[-90:]) / 90)
            self.assertAlmostEqual(result['ma200'], sum(prices) / 200)
            self.assertEqual(len(prices), 200)
        self.assertIsNone(crossing([100.] * 198 + [99., 100.15]))
        # A high price leaving just the long window can cause a cross.
        self.assertEqual(crossing([102.] + [100.] * 198 + [100.1])['offset'], 1)


class GoldenCrossApi(unittest.TestCase):
    setUpClass = classmethod(fixtures.Regressions.setUpClass.__func__)
    setUp = fixtures.Regressions.setUp
    tearDown = fixtures.Regressions.tearDown
    headers = fixtures.Regressions.headers
    end = date(2026, 12, 24)

    def history_for(self, stock, closes):
        sessions = calendar(stock.market).sessions
        end = sessions.get_loc(str(self.end))
        for day, close in zip(sessions[end+1-len(closes):end+1], closes):
            d = day.date()
            self.db.add(StockPriceHistory(stock_id=stock.id, date=d, open_price=close,
                high_price=close, low_price=close, close_price=close, volume=1,
                updated_at=session_close(d, stock.market) + timedelta(minutes=5)))
        self.db.commit()

    def read(self, market, user=None):
        with patch('app.routers.golden_cross.latest_session', return_value=(self.end, None)):
            response = self.client.get('/api/golden-cross?market=' + market, headers=self.headers(user))
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_markets_holidays_and_personal_exclusions(self):
        kr = Stock(symbol='KRTEST', name='국내', market='KR', collection_rank=1)
        self.db.add(kr)
        self.db.commit()
        self.history_for(self.stock, [100.] * 203 + [101., 102.])
        self.history_for(kr, [100.] * 203 + [99., 100.51])
        us, = self.read('US')['items']
        self.assertEqual((us['symbol'], us['kind'], us['event_date']), ('TEST', 'confirmed', '2026-12-23'))
        korean, = self.read('KR')['items']
        self.assertEqual((korean['symbol'], korean['kind'], korean['event_date']), ('KRTEST', 'projected', '2026-12-28'))
        tag = self.db.query(StockTag).filter_by(name='dislike').one()
        self.db.add(StockTagAssignment(stock_id=self.stock.id, user_token=self.user.user_token, tag_id=tag.id))
        self.db.commit()
        self.assertEqual(self.read('US', self.user)['items'], [])
        self.assertEqual(self.read('US')['items'], [us])

    def test_unconfirmed_session_prevents_signal_and_future_bar_is_ignored(self):
        self.history_for(self.stock, [100.] * 204 + [101.])
        last = self.db.query(StockPriceHistory).filter_by(stock_id=self.stock.id, date=self.end).one()
        last.updated_at = session_close(self.end) - timedelta(minutes=1)
        self.db.add(StockPriceHistory(stock_id=self.stock.id, date=date(2026,12,28), close_price=150.))
        self.db.commit()
        self.assertEqual(self.read('US')['evaluated_count'], 0)
        self.assertEqual(self.client.get('/api/golden-cross?market=US').status_code, 401)
