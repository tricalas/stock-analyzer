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

    @staticmethod
    def set_price(bar, price):
        bar.open_price = bar.close_price = price
        bar.high_price, bar.low_price = price + 1, price - 1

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

    def test_only_visible_closes_above_daily_ma200_qualify(self):
        for market in ('US', 'KR'):
            data = self.history([82, 102, 97, 103], market)
            days = list(data)
            # Declining from a high enough plateau to keep the recent MA90 crosses below MA200.
            for d in days[:-162]:
                self.set_price(data[d], 130)
            self.set_price(data[days[-121]], 132)
            data[days[-120]].high_price = 132  # Wick only. Day -121 is outside the preview.
            self.assertEqual(reclaim_evidence(data, self.day, market), ('never_above_ma200', None))
            self.set_price(data[days[-120]], 132)
            status, item = reclaim_evidence(data, self.day, market)
            self.assertEqual(status, 'matched')
            self.assertEqual(item['pattern']['last_above_ma200_date'], str(days[-120]))

    def test_pre_low_lead_in_counts_when_chart_extends_beyond_120_sessions(self):
        data = self.history([82, 102] + [97] * 148 + [96, 98])
        # Keep the original MA90 breakout below MA200, leaving only the preceding peak above it.
        for bar in list(data.values())[:95]:
            self.set_price(bar, 110)
        status, item = reclaim_evidence(data, self.day)
        self.assertEqual(status, 'matched')
        self.assertEqual(item['pattern']['last_above_ma200_date'], str(list(data)[-158]))

    def test_ma200_requires_history_and_a_strictly_higher_close(self):
        data = self.history([82, 102, 97, 103])
        days = list(data)
        short = {d: data[d] for d in days[-199:]}
        self.assertEqual(reclaim_evidence(short, self.day), ('never_above_ma200', None))
        # Exactly 200 observations, only today's MA200 is available.
        data = {d: data[d] for d in days[-200:]}
        for d in days[-200:-170]:
            self.set_price(data[d], 116)
        self.set_price(data[days[-200]], 102)
        self.assertEqual(sum(b.close_price for b in data.values()), 200 * 103)
        self.assertEqual(reclaim_evidence(data, self.day), ('never_above_ma200', None))
        data[self.day].close_price = 103.01
        self.assertEqual(reclaim_evidence(data, self.day)[1]['pattern']['last_above_ma200_date'], str(self.day))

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
