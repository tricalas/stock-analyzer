from datetime import date, timedelta
from types import SimpleNamespace
import unittest

import test_regressions  # Set up the isolated database before app imports.
from app.freshness import session_close
from app.ma90_reclaim import reclaim_evidence
from app.trading import choose
from app.weekly_recommendations import screening_sessions, candidate_evidence


class Reclaim(unittest.TestCase):
    day = date(2026, 12, 11)

    def history(self, tail, market='US'):
        days = screening_sessions(self.day, market)
        closes = [100.] * len(days)
        closes[-162:-157] = [120, 140, 150, 130, 110]
        closes[-len(tail):] = tail
        return {d: SimpleNamespace(date=d, close_price=p, open_price=p, low_price=p-1,
                                   high_price=p+1, volume=1000, updated_at=session_close(d, market))
                for d, p in zip(days, closes)}

    def test_first_cross_only_belongs_to_weekly(self):
        bars = self.history([82, 102])
        self.assertIsNotNone(candidate_evidence(bars, self.day)[1])
        self.assertIsNone(reclaim_evidence(bars, self.day)[1])

    def test_no_duration_or_range_minimum(self):
        for market in ('US', 'KR'):
            for base in ([83], [83, 97, 98], [97]*60):
                with self.subTest(market=market, length=len(base)):
                    data = self.history([82, 102, *base, 103], market)
                    status, item = reclaim_evidence(data, self.day, market)
                    self.assertEqual(status, 'matched')
                    self.assertEqual(item['pattern']['base_sessions'], len(base))
                    self.assertEqual(item['pattern']['low_price'], 82)
                    self.assertEqual(item['pattern']['base_low'], min(base))

    def test_repeat_cross_retains_the_original_floor(self):
        data = self.history([82, 102, 93, 104, 96, 90, 103])
        item = reclaim_evidence(data, self.day)[1]
        self.assertEqual(item['pattern']['first_breakout_date'], str(list(data)[-6]))
        self.assertEqual(item['pattern']['lost_date'], str(list(data)[-5]))
        self.assertEqual(item['pattern']['base_low'], 90)
        self.assertEqual(item['latest_signal_date'], self.day)
        self.assertEqual(candidate_evidence(data, self.day)[1]['latest_signal_date'], list(data)[-6])

    def test_lower_close_invalidates_even_if_the_price_recovers(self):
        for low in (81.99, 82):
            data = self.history([82, 102, low, 98, 103])
            self.assertEqual(reclaim_evidence(data, self.day)[0], 'broken_floor')

    def test_old_signal_is_watch_only_after_falling_back_into_price_band(self):
        data = self.history([82, 102, 96, 110, 101])
        item = reclaim_evidence(data, self.day)[1]
        self.assertGreater(item['pattern']['breakout_distance'], 5)
        self.assertLess(item['ma90_distance'], 5)
        self.assertIsNone(choose([item], {'NASDAQ': {'blocked': False}}, 'US', 30_000_000)[0])

    def test_multi_year_sequence_does_not_expire(self):
        from app.market_clock import calendar
        days = [s.date() for s in calendar().sessions_in_range('2023-12-01', str(self.day))]
        closes = [100.] * len(days)
        closes[110:115] = [120, 140, 150, 130, 110]
        closes[120:123] = [82, 102, 97]
        closes[123:] = [97.] * (len(days)-123)
        closes[-2:] = [96, 98]
        data = {d: SimpleNamespace(date=d, close_price=p, open_price=p, low_price=p-1,
                                   high_price=p+1, volume=1000, updated_at=session_close(d))
                for d, p in zip(days, closes)}
        item = reclaim_evidence(data, self.day)[1]
        self.assertEqual(item['pattern']['first_breakout_date'], str(days[121]))
        self.assertGreater(item['pattern']['base_sessions'], 359)

    def test_five_day_window_and_late_or_missing_candles(self):
        self.assertIsNotNone(reclaim_evidence(self.history([82,102,98] + [102]*5), self.day)[1])
        self.assertIsNone(reclaim_evidence(self.history([82,102,98] + [102]*6), self.day)[1])
        data = self.history([82,102,98,102])
        data[self.day].updated_at -= timedelta(seconds=1)
        self.assertIsNone(reclaim_evidence(data, self.day)[1])
        del data[self.day]
        self.assertIsNone(reclaim_evidence(data, self.day)[1])

    def test_five_percent_limit_is_inclusive(self):
        for gap, eligible in [(0, False), (3.893, True), (5, True), (5.001, False)]:
            pick, _ = choose([dict(close_price=100, ma90_distance=gap, pattern=dict(sessions_since_breakout=0))],
                             {'NASDAQ': {'blocked': False}}, 'US', 30_000_000)
            self.assertEqual(pick is not None, eligible)
