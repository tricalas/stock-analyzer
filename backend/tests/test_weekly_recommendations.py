"""MA90 breakouts, close boundaries, source gating and immutable personal views."""
import test_regressions as fixtures
from collections import Counter
import json
from app.backfill_weekly import plan, prior_weeks
from app.weekly_recommendations import publish_report
from datetime import date,datetime,timedelta
from unittest.mock import patch
from app.models import (Stock,StockPriceHistory,StockSignal,PipelineRun,PipelineItem,
    WeeklyBreakoutReport,WeeklyPatternReport,StockTag,StockTagAssignment)
from app.freshness import session_close
from app.market_clock import calendar
from app.recommendation_insights import target_sessions
from app.weekly_recommendations import (completed_week_session,screening_sessions,
    candidate_evidence,ensure_weekly_report,schedule_pattern_history,ranking_key,weekly_eligible,METHODOLOGY,HISTORY_SESSIONS)


class WeeklyRecommendations(fixtures.Regressions):
    day=date(2026,12,11)
    now=datetime(2026,12,12,1)

    def ready(self):
        days=screening_sessions(self.day)
        closes=[100.]*len(days)
        closes[-162:-157]=[120,140,150,130,110]
        closes[-2:]=[99,101]
        rows=[StockPriceHistory(stock_id=self.stock.id,date=d,open_price=c,high_price=c+1,low_price=c-1,
            close_price=c,volume=1000,updated_at=session_close(d)+timedelta(minutes=1)) for d,c in zip(days,closes)]
        self.db.add_all(rows)
        self.stock.history_records_count=HISTORY_SESSIONS;self.stock.history_lookback_days=730
        run=PipelineRun(id='pattern-source',session_date=self.day,status='partial',stage='completed',days=730,
            completed_at=self.now-timedelta(hours=1));self.db.add(run);self.db.commit()
        return {r.date:r for r in rows},run

    def publish(self):
        self.assertTrue(ensure_weekly_report(self.db,now=self.now));self.db.commit()
        return self.db.get(WeeklyBreakoutReport,('US',self.day))

    def get(self,user=None,**params):
        r=self.client.get('/api/recommendations',params=params,headers=self.headers(user))
        self.assertEqual(r.status_code,200,r.text);return r.json()

    def test_korean_week_uses_its_own_calendar_source_and_archive(self):
        history, _ = self.ready()
        us = self.publish()
        self.assertFalse(ensure_weekly_report(self.db, now=self.now, market='KR'))
        self.assertIsNone(self.get(market='KR')['report'])
        kr = Stock(symbol='005930', name='삼성전자', market='KR', exchange='KOSPI',
                   collection_rank=1, history_precision_version=1, is_active=True, history_records_count=HISTORY_SESSIONS)
        self.db.add_all([kr, PipelineRun(id='kr-source', market='KR', session_date=self.day,
            status='completed', stage='completed', completed_at=self.now)])
        self.db.flush()
        for day, source_day in zip(screening_sessions(self.day, 'KR'), sorted(history)):
            source = history[source_day]
            self.db.add(StockPriceHistory(stock_id=kr.id, date=day, open_price=source.open_price,
                close_price=source.close_price, high_price=source.high_price, low_price=source.low_price,
                volume=source.volume, updated_at=session_close(day,'KR')+timedelta(minutes=1)))
        self.db.commit()
        self.assertTrue(ensure_weekly_report(self.db, now=self.now, market='KR'))
        self.db.commit()
        self.assertEqual(self.get(market='KR')['report']['source_run_id'], 'kr-source')
        self.assertEqual(self.get()['report']['source_run_id'], us.source_run_id)
        picks = self.get(market='KR', include_insights=True)['items']
        self.assertEqual(picks[0]['chart'][-1]['ma90'], 100)
        self.assertEqual(target_sessions(date(2026,7,10), 'KR')[1], date(2026,7,16))
        self.assertEqual(target_sessions(date(2026,7,10), 'US')[1], date(2026,7,17))
        self.assertEqual([(p['symbol'], p['market']) for p in picks], [('005930', 'KR')])
        sessions = screening_sessions(self.day, market='KR')
        self.assertEqual(len(sessions),HISTORY_SESSIONS)
        self.assertNotIn(date(2026,6,3),sessions)
        self.assertNotIn(date(2026,7,17),sessions)
        kr_close = datetime(2026,12,11,7)
        self.assertEqual(completed_week_session(kr_close, market='KR'), self.day)
        self.assertLess(completed_week_session(kr_close), self.day)

    def change_close(self,row,value):
        row.close_price=row.open_price=value;row.high_price=value+1;row.low_price=value-1

    def insights(self, as_of):
        with patch('app.recommendation_insights.latest_session', return_value=(as_of, None)):
            return self.get(include_history=True, include_insights=True)['items'][0]

    def add_follow_up(self):
        days = [d.date() for d in calendar().sessions_in_range('2026-12-14', '2027-03-08')]
        closes = {days[0]: 120, days[1]: 90, date(2026,12,18): 111.1,
                  date(2027,1,8): 101, date(2027,3,5): 121.2, days[-1]: 85}
        rows = {}
        for d in days:
            c = closes.get(d, 105)
            rows[d] = StockPriceHistory(stock_id=self.stock.id, date=d, open_price=c,
                close_price=c, high_price=c+1, low_price=c-1, updated_at=session_close(d))
        self.db.add_all(rows.values())
        self.db.commit()
        return rows

    def test_preview_and_performance_use_separate_time_windows(self):
        self.ready()
        self.publish()
        self.add_follow_up()
        self.assertNotIn('chart', self.get()['items'][0])
        first = self.insights(self.day)
        self.assertEqual(len(first['chart']), 120)
        self.assertEqual(first['chart'][0]['ma90'], (100*90+150)/90)
        self.assertEqual(first['chart'][-1]['date'], first['pattern']['breakout_date'])
        self.assertEqual(first['chart'][-1]['ma90'], 100)
        self.assertAlmostEqual(first['chart'][0]['ma200'],100.75)
        self.assertAlmostEqual(first['chart'][-1]['ma200'],100.75)
        self.assertIsNone(first['performance']['max_drawdown'])
        partial = self.insights(date(2026,12,18))['performance']
        self.assertEqual([r['status'] for r in partial['returns']], ['ready','pending','pending'])
        self.assertEqual(partial['drawdown_status'], 'tracking')
        self.assertAlmostEqual(partial['max_drawdown'], -25)
        last = self.insights(date(2027,3,8))
        self.assertEqual(last['chart'], first['chart'])
        perf = last['performance']
        self.assertEqual(perf['through'], '2027-03-05')
        self.assertEqual(perf['drawdown_status'], 'ready')
        self.assertAlmostEqual(perf['max_drawdown'], -25)
        for r, weeks, expected in zip(perf['returns'], [1,4,12], [10,0,20], strict=True):
            self.assertEqual(r['weeks'], weeks)
            self.assertAlmostEqual(r['percent'], expected)
        self.assertEqual(target_sessions(date(2026,12,18), 'US')[1], date(2026,12,24))
        self.assertEqual(target_sessions(date(2026,12,24), 'US')[1], date(2026,12,31))

    def test_partial_data_cannot_impersonate_completed_performance(self):
        prices, _ = self.ready()
        self.publish()
        rows = self.add_follow_up()
        target = date(2026,12,18)
        rows[target].updated_at = session_close(target) - timedelta(seconds=1)
        self.db.commit()
        perf = self.insights(date(2027,1,8))['performance']
        self.assertEqual([r['status'] for r in perf['returns']], ['missing','ready','pending'])
        self.assertIsNone(perf['returns'][0]['percent'])
        self.assertIsNone(perf['max_drawdown'])
        self.change_close(prices[self.day], 110)
        self.db.commit()
        revised = self.insights(date(2027,1,8))
        self.assertEqual(revised['chart'], [])
        self.assertEqual(revised['close_price'], 101)
        self.assertIsNone(revised['performance']['returns'][1]['percent'])

    def test_unranked_history_has_chart_only(self):
        prices, _ = self.ready()
        self.change_close(prices[self.day], 105)
        self.db.commit()
        self.publish()
        item = self.insights(self.day)
        self.assertIsNone(item['rank'])
        self.assertEqual(item['chart'][-1]['close'], 105)
        self.assertNotIn('performance', item)

    def test_backfill_prior_weeks_only_and_personal_performance(self):
        _, source = self.ready()
        self.db.add(PipelineItem(run_id=source.id, stock_id=self.stock.id))
        anchor = date(2026,12,18)
        publish_report(self.db, 'US', anchor, 'existing', 1, Counter(), [])
        self.db.commit()
        original = self.get()
        self.add_follow_up()
        plans = plan(self.db, 'US', anchor)
        self.assertEqual(len(plans), 12)
        self.assertEqual(plans[0]['end'], date(2026,9,25))
        self.assertEqual(prior_weeks(anchor,'KR')[0], date(2026,9,23))
        self.assertEqual(plans[0]['universe'], 'current')
        self.assertEqual(plans[-1]['universe'], 'archived')
        self.assertEqual(plans[-1]['source_id'], source.id)
        self.assertEqual(plans[-1]['picks'][0]['close_price'], 101)
        for week in plans:
            report = publish_report(self.db, **week)
            self.assertTrue(json.loads(report.parameters_json)['reconstructed'])
        self.db.commit()
        self.assertEqual(self.get(), original)
        self.assertEqual(plan(self.db, 'US', anchor), [])
        endpoint = '/api/recommendations/performance'
        self.assertEqual(self.client.get(endpoint).status_code, 401)
        def summary(**params):
            with patch('app.recommendation_insights.latest_session',return_value=(anchor,None)):
                resp = self.client.get(endpoint, params=params, headers=self.headers())
                self.assertEqual(resp.status_code,200,resp.text)
                return resp.json()['weeks']
        weeks = summary()
        self.assertEqual(len(weeks),12)
        self.assertEqual(weeks[0]['week_end'],str(self.day))
        self.assertAlmostEqual(weeks[0]['returns'][0]['percent'],10)
        self.assertEqual(weeks[0]['returns'][1]['status'],'pending')
        self.assertEqual(summary(market='KR'),[])
        self.assertEqual(summary(search='no-match')[0]['count'],0)
        tag = self.db.query(StockTag).filter_by(name='dislike').one()
        self.db.add(StockTagAssignment(stock_id=self.stock.id,tag_id=tag.id,user_token=self.admin.user_token))
        self.db.commit()
        self.assertEqual(summary()[0]['count'],0)
        self.assertIsNone(summary()[0]['returns'][0]['percent'])

    def test_short_history_still_shows_ma90_without_an_invented_ma200(self):
        self.ready()
        self.publish()
        days = screening_sessions(self.day)
        self.db.query(StockPriceHistory).filter(StockPriceHistory.date < days[-199]).delete(synchronize_session=False)
        self.db.commit()
        bars = self.insights(self.day)['chart']
        self.assertEqual(bars[-1]['ma90'],100)
        self.assertTrue(all(bar['ma200'] is None for bar in bars))

    def test_stock_charts_batch_both_markets_and_respect_historical_cutoff(self):
        prices, _ = self.ready()
        other = Stock(market='KR', name='한국', symbol='005930')
        self.db.add(other)
        self.db.flush()
        self.db.add(StockPriceHistory(stock_id=other.id,date=self.day,open_price=10,high_price=11,
            low_price=9,close_price=10,volume=100,updated_at=session_close(self.day,'KR')))
        self.db.commit()
        url = '/api/stocks/chart-previews'
        params = {'ids': [self.stock.id, other.id], 'as_of': str(self.day)}
        self.assertEqual(self.client.get(url,params=params).status_code,401)
        self.assertEqual(self.client.get(url,params={'ids':list(range(31))},headers=self.headers()).status_code,422)
        with patch('app.chart_previews.latest_session',return_value=(self.day,None)):
            def charts(day):
                r=self.client.get(url,params={**params,'as_of':str(day)},headers=self.headers())
                self.assertEqual(r.status_code,200,r.text)
                return r.json()
            result=charts(self.day)
            bars=result[str(self.stock.id)]['chart']
            self.assertEqual(len(bars),120)
            self.assertAlmostEqual(bars[-1]['ma200'],100.75)
            self.assertEqual(bars[-1]['ma90'],100)
            self.assertEqual(result[str(other.id)]['chart'][-1]['close'],10)
            prior=charts(self.day-timedelta(days=1))
            self.assertEqual(prior[str(self.stock.id)]['chart'][-1]['close'],99)
            self.assertEqual(prior[str(other.id)]['chart'],[])
            prices[self.day].updated_at=session_close(self.day)-timedelta(minutes=1)
            self.db.commit()
            self.assertEqual(charts(self.day)[str(self.stock.id)]['chart'],[])
            live=self.client.get(url,params={'ids':[self.stock.id]},headers=self.headers()).json()
            self.assertEqual(live[str(self.stock.id)]['chart'][-1]['close'],99)
            self.stock.history_precision_version=0
            self.db.commit()
            self.assertNotIn(str(self.stock.id),charts(self.day))

    def test_chart_start_extends_past_120_sessions_with_warmup_and_respects_gaps(self):
        prices, _ = self.ready()
        days = screening_sessions(self.day)
        url = '/api/stocks/chart-previews'
        params = dict(ids=[self.stock.id], as_of=str(self.day), starts=[str(days[-145])])
        with patch('app.chart_previews.latest_session', return_value=(self.day, None)):
            def chart():
                response = self.client.get(url, params=params, headers=self.headers())
                self.assertEqual(response.status_code, 200, response.text)
                return response.json()[str(self.stock.id)]['chart']
            bars = chart()
            self.assertEqual(len(bars), 157)
            self.assertEqual(bars[0]['date'], str(days[-157]))
            self.assertEqual(bars[-1]['date'], str(self.day))
            self.assertIsNotNone(bars[0]['ma200'])
            self.assertEqual(bars[-1]['ma90'], 100)
            prices[days[-135]].updated_at = session_close(days[-135])-timedelta(minutes=1)
            self.db.commit()
            self.assertEqual(len(chart()), 134)
            params['starts'] = [str(days[-20])]
            self.assertEqual(len(chart()), 120)
            params['starts'].append(str(days[-10]))
            self.assertEqual(self.client.get(url, params=params, headers=self.headers()).status_code, 422)

    def test_older_price_break_keeps_newer_chart_without_crossing_the_break(self):
        from app.chart_previews import stock_previews
        prices, _ = self.ready()
        days = screening_sessions(self.day)
        self.change_close(prices[days[-151]], 210)
        self.db.commit()
        with patch('app.chart_previews.latest_session',return_value=(self.day,None)):
            bars = stock_previews(self.db, [self.stock.id], self.day)[self.stock.id]['chart']
        self.assertEqual(len(bars),120)
        self.assertEqual(bars[-1]['ma90'],100)
        self.assertIsNone(bars[-1]['ma200'])

    def test_week_close_and_holiday_boundaries(self):
        for now,expected in [(datetime(2026,12,11,21,19),date(2026,12,4)),(datetime(2026,12,11,21,21),self.day),
                            (datetime(2026,12,14,23),self.day),(datetime(2026,12,24,20),date(2026,12,24))]:
            self.assertEqual(completed_week_session(now),expected)

    def test_only_ma90_cross_and_decline_are_needed(self):
        prices,_=self.ready()
        status,item=candidate_evidence(prices,self.day)
        self.assertEqual(status,'matched')
        self.assertEqual(item['pattern']['peak_sessions'],252)
        self.assertEqual(item['pattern']['peak_price'],150)
        self.assertAlmostEqual(item['pattern']['decline_percent'],(99/150-1)*100)
        self.assertEqual(item['pattern']['breakout_ma90'],100)
        self.assertAlmostEqual(item['ma90_distance'],1)
        self.assertEqual([s['strategy'] for s in item['signals']],['ma_breakout_up'])

    def test_future_bars_and_mutable_signal_table_do_not_change_evidence(self):
        prices,_=self.ready();before=candidate_evidence(prices,self.day)
        prices[date(2026,12,14)]=StockPriceHistory(date=date(2026,12,14),close_price=999)
        self.db.add(StockSignal(stock_id=self.stock.id,signal_type='buy',signal_date=date(2026,12,14),signal_price=999,strategy_name='golden_cross'))
        self.db.commit();self.assertEqual(candidate_evidence(prices,self.day),before)

    def test_strict_upward_cross_required(self):
        prices,_=self.ready()
        days=screening_sessions(self.day)
        for previous,current in [(101,99),(100,101),(99,99),(99,8899/89)]:
            self.change_close(prices[days[-2]],previous)
            self.change_close(prices[days[-1]],current)
            self.assertEqual(candidate_evidence(prices,self.day)[0],'no_breakout')

    def test_weekly_and_history_windows_count_trading_sessions_inclusively(self):
        prices,_=self.ready()
        days=screening_sessions(self.day)
        for offset in (-5,-6,-20,-21):
            for d in days[-22:]:self.change_close(prices[d],99)
            self.change_close(prices[days[offset]],101)
            status,item=candidate_evidence(prices,self.day)
            if offset==-21:
                self.assertEqual(status,'no_breakout')
                continue
            self.assertEqual(status,'matched')
            self.assertEqual(item['latest_signal_date'],days[offset])
            self.assertEqual(item['pattern']['sessions_since_breakout'],-offset-1)
            self.assertLess(item['ma90_distance'],0)
            self.assertEqual(weekly_eligible(item),offset==-5)

    def test_older_signal_stays_in_history_after_price_moves_away(self):
        prices,_=self.ready()
        days=screening_sessions(self.day)
        self.change_close(prices[days[-13]],97)
        self.change_close(prices[days[-12]],104)
        for d in days[-11:]:self.change_close(prices[d],111)
        self.db.commit()
        report=self.publish()
        self.assertEqual((report.candidate_count,report.near_count,report.selected_count),(1,0,0))
        self.assertEqual(self.get()['items'],[])
        item=self.get(include_history=True)['items'][0]
        self.assertIsNone(item['rank'])
        self.assertEqual(item['pattern']['sessions_since_breakout'],11)
        self.assertAlmostEqual(item['pattern']['change_since_breakout'],(111/104-1)*100)
        self.assertGreater(item['ma90_distance'],3)
        self.assertEqual(self.get(include_history=True,search='other')['total'],0)
        self.change_close(prices[self.day],120)
        self.db.commit()
        self.assertEqual(self.get(include_history=True)['items'][0],item)

    def test_recent_breakout_above_three_percent_is_recorded_but_not_ranked(self):
        prices,_=self.ready()
        self.change_close(prices[self.day],105)
        self.db.commit()
        self.publish()
        self.assertEqual(self.get()['total'],0)
        item=self.get(include_history=True)['items'][0]
        self.assertIsNone(item['rank'])
        self.assertEqual(item['pattern']['sessions_since_breakout'],0)
        self.assertEqual(item['pattern']['change_since_breakout'],0)
        self.assertGreater(item['pattern']['breakout_distance'],3)

    def test_peak_to_low_decline_inclusive_even_if_breakout_has_recovered(self):
        prices,_=self.ready()
        days=screening_sessions(self.day)
        for d in days:self.change_close(prices[d],110)
        for idx,value in [(-257,125),(-256,150),(-255,120),(-6,105),(-5,111)]:
            self.change_close(prices[days[idx]],value)
        status,item=candidate_evidence(prices,self.day)
        self.assertEqual(status,'matched')
        self.assertAlmostEqual(item['pattern']['decline_percent'],-30)
        self.assertEqual(item['pattern']['peak_date'],str(days[-256]))
        self.assertEqual(item['pattern']['low_date'],str(days[-6]))
        self.assertEqual(item['pattern']['sessions_since_low'],1)
        self.change_close(prices[days[-6]],105.001)
        self.assertEqual(candidate_evidence(prices,self.day)[0],'no_decline')
        # The earlier high rolls out of the next day's 252-session window.
        self.change_close(prices[days[-5]],105)
        self.change_close(prices[days[-4]],111)
        self.assertEqual(candidate_evidence(prices,self.day)[0],'no_decline')

    def test_first_cross_wins_even_when_there_is_another_one_this_week(self):
        prices,_=self.ready()
        days=screening_sessions(self.day)
        self.change_close(prices[days[-4]],99)
        self.change_close(prices[days[-3]],101)
        item=candidate_evidence(prices,self.day)[1]
        self.assertEqual(item['latest_signal_date'],days[-3])
        self.assertEqual(item['pattern']['low_date'],str(days[-4]))

    def test_retest_after_older_breakout_is_excluded_until_a_new_low(self):
        prices,_=self.ready()
        days=screening_sessions(self.day)
        self.change_close(prices[days[-32]],92)
        self.change_close(prices[days[-31]],103)
        self.assertEqual(candidate_evidence(prices,self.day)[0],'already_above')
        self.change_close(prices[days[-2]],91)
        self.assertEqual(candidate_evidence(prices,self.day)[0],'matched')

    def test_declining_ma90_and_multi_week_base_can_match(self):
        prices,_=self.ready()
        days=screening_sessions(self.day)
        for i,d in enumerate(days[-150:-42]):
            self.change_close(prices[d],130-i*.2)
        for i,d in enumerate(days[-42:-1]):
            self.change_close(prices[d],85+i*.4)
        self.change_close(prices[self.day],106)
        item=candidate_evidence(prices,self.day)[1]
        self.assertEqual(item['pattern']['sessions_since_low'],41)
        self.assertEqual(item['pattern']['low_price'],85)
        self.assertGreater(item['pattern']['breakout_price'],item['pattern']['breakout_ma90'])
        prior_ma=sum(prices[d].close_price for d in days[-100:-10])/90
        self.assertLess(item['pattern']['breakout_ma90'],prior_ma)

    def test_cannot_claim_first_cross_without_ma_at_the_low(self):
        prices,_=self.ready()
        days=screening_sessions(self.day)
        self.change_close(prices[days[-152]],90)
        short={d:prices[d] for d in days[-200:]}
        self.assertEqual(candidate_evidence(short,self.day)[0],'insufficient')

    def test_current_distance_includes_both_three_percent_edges(self):
        prices,_=self.ready()
        days=screening_sessions(self.day)
        self.change_close(prices[days[-4]],99)
        self.change_close(prices[days[-3]],101)
        for ratio,step in [(1.03,0.001),(.97,-0.001)]:
            boundary=ratio*sum(prices[d].close_price for d in days[-90:-1])/(90-ratio)
            self.change_close(prices[self.day],boundary)
            self.assertEqual(candidate_evidence(prices,self.day)[0],'matched')
            self.assertTrue(weekly_eligible(candidate_evidence(prices,self.day)[1]))
            self.change_close(prices[self.day],boundary+step)
            self.assertFalse(weekly_eligible(candidate_evidence(prices,self.day)[1]))

    def test_invalid_unconfirmed_and_insufficient_history_are_never_matches(self):
        prices,_=self.ready();last=prices[self.day]
        for field,value in [('volume',0),('close_price',float('nan')),('high_price',50),('updated_at',session_close(self.day)-timedelta(seconds=1))]:
            old=getattr(last,field);setattr(last,field,value)
            self.assertNotEqual(candidate_evidence(prices,self.day)[0],'matched');setattr(last,field,old)
        days=screening_sessions(self.day)
        prices.pop(days[-60])
        self.assertEqual(candidate_evidence(prices,self.day)[0],'missing')
        self.assertEqual(candidate_evidence({d:prices[d] for d in days[-94:] if d in prices},self.day)[0],'insufficient')

    def test_publication_caps_candidates_and_preserves_pattern_evidence(self):
        self.ready();report=self.publish();item=self.get()['items'][0]
        self.assertEqual((report.selected_count,report.candidate_count,report.breakout_count),(1,1,1))
        self.assertEqual(report.week_start,date(2026,12,14));self.assertEqual(item['weekly_status'],'uncompared')
        self.assertAlmostEqual(item['pattern']['decline_percent'],(99/150-1)*100)
        self.assertEqual(report.near_count,1)
        self.assertEqual(self.get()['report']['parameters']['min_sessions'],95)
        self.assertTrue(all(s['date']<=str(self.day) for s in item['signals']))

    def test_long_history_backfill_is_durable_bounded_and_blocks_premature_publication(self):
        prices,_=self.ready();days=screening_sessions(self.day)
        self.db.query(StockPriceHistory).filter(StockPriceHistory.date<days[-200]).delete(synchronize_session=False)
        self.stock.history_records_count=200;self.stock.history_lookback_days=365;self.db.commit()
        self.assertFalse(ensure_weekly_report(self.db,now=self.now))
        with patch('app.workflow.latest_session',return_value=(self.day,session_close(self.day))):
            run=schedule_pattern_history(self.db,now=self.now)
            self.assertIsNotNone(run);self.assertEqual((run.days,run.scope),(730,'retry'))
            self.assertEqual(self.db.query(PipelineItem).filter_by(run_id=run.id).count(),1)
            self.assertIsNone(schedule_pattern_history(self.db,now=self.now))
        self.assertFalse(ensure_weekly_report(self.db,now=self.now))

    def test_short_history_proves_decline_without_repeated_expansion(self):
        prices,_=self.ready();days=screening_sessions(self.day)
        self.db.query(StockPriceHistory).filter(StockPriceHistory.date<days[-200]).delete(synchronize_session=False)
        self.stock.history_records_count=200;self.stock.history_lookback_days=730;self.db.commit()
        self.assertIsNone(schedule_pattern_history(self.db,now=self.now));report=self.publish()
        self.assertEqual((report.selected_count,report.insufficient_count),(1,0))
        self.assertEqual(self.get()['items'][0]['pattern']['peak_sessions'],200)

    def test_published_results_are_immutable_and_personal_filters_do_not_rerank(self):
        prices,_=self.ready();self.publish();before=self.get()
        self.change_close(prices[self.day],999);self.db.commit()
        self.assertFalse(ensure_weekly_report(self.db,now=self.now));self.db.commit();self.assertEqual(self.get(),before)
        tag=self.db.query(StockTag).filter_by(name='dislike').one()
        self.db.add(StockTagAssignment(stock_id=self.stock.id,tag_id=tag.id,user_token=self.user.user_token));self.db.commit()
        self.assertEqual((self.get(self.user)['total'],self.get(self.user)['hidden_count']),(0,1))
        self.assertEqual(self.get(self.other)['items'][0]['rank'],1)
        self.assertEqual(self.client.post('/api/recommendations/generate',headers=self.headers(self.user)).status_code,403)
        self.assertEqual(self.client.get('/api/recommendations').status_code,401)
        self.assertEqual(self.get(search='%')['total'],0)

    def test_previous_reports_remain_archived_and_do_not_block_same_week(self):
        self.ready()
        old=WeeklyPatternReport(week_end=self.day,week_start=date(2026,12,14),methodology='v2',source_run_id='old',
            target_count=0,evaluated_count=0,sideways_count=0,pattern_count=0,invalid_count=0,candidate_count=0,
            selected_count=0,unverified_count=0,insufficient_count=0,missing_count=0,parameters_json='{}')
        self.db.add(old);self.db.commit()
        self.assertIsNone(self.get()['report'])
        self.publish()
        self.assertEqual(self.db.query(WeeklyPatternReport).count(),1)
        self.assertEqual(self.get()['report']['methodology'],METHODOLOGY)

    def test_ranking_prefers_recent_then_turnover_then_symbol(self):
        def key(day, turnover, symbol):
            return ranking_key(dict(latest_signal_date=day,average_turnover=turnover,symbol=symbol))
        self.assertLess(key(self.day,10,'Z'),key(self.day-timedelta(days=1),100,'A'))
        self.assertLess(key(self.day,100,'Z'),key(self.day,10,'A'))
        self.assertLess(key(self.day,100,'A'),key(self.day,100,'Z'))

    def test_market_cap_of_ten_and_global_liquidity_order(self):
        prices,_=self.ready()
        for index in range(2,13):
            stock=Stock(symbol=f'L{index:02}',name=f'Liquid {index}',market='US',collection_rank=index+2,history_precision_version=1,history_records_count=HISTORY_SESSIONS,history_lookback_days=730,is_active=True)
            self.db.add(stock);self.db.flush()
            self.db.add_all([StockPriceHistory(stock_id=stock.id,date=r.date,open_price=r.open_price,high_price=r.high_price,low_price=r.low_price,close_price=r.close_price,volume=1000*index,updated_at=r.updated_at) for r in prices.values()])
        self.db.commit();report=self.publish();items=self.get()['items']
        self.assertEqual((report.candidate_count,report.selected_count),(12,10))
        self.assertEqual([i['symbol'] for i in items],[f'L{i:02}' for i in range(12,2,-1)])
        self.assertEqual([i['rank'] for i in items],list(range(1,11)))
        history=self.get(include_history=True)['items']
        self.assertEqual(len(history),12)
        self.assertEqual(history[:10],items)
        self.assertTrue(all(i['rank'] is None for i in history[10:]))

    def test_minimum_history_only_qualifies_with_proven_decline(self):
        prices,_=self.ready()
        days=screening_sessions(self.day)[-95:]
        short={d:prices[d] for d in days}
        self.assertEqual(candidate_evidence(short,self.day)[0],'insufficient')
        self.change_close(short[days[0]],150)
        self.change_close(short[days[1]],125)
        self.assertEqual(candidate_evidence(short,self.day)[0],'matched')

    def test_expansion_collects_two_years_once_then_uses_incremental_mode(self):
        from app.workflow import _collect
        prices,run=self.ready();self.stock.history_records_count=200;self.stock.history_lookback_days=365
        with patch('app.crawlers.kis_history_crawler.kis_history_crawler._should_collect_history',return_value=(False,'skip',self.day)), \
             patch('app.crawlers.kis_history_crawler.kis_history_crawler.collect_history_for_stock',return_value={'success':True}) as collect:
            _collect(self.db,run,None,self.stock)
            self.assertEqual(collect.call_args.kwargs['days'],730)
            self.assertIsNone(collect.call_args.kwargs['start_date'])
            self.assertEqual(self.stock.history_lookback_days,730)
            collect.reset_mock();_collect(self.db,run,None,self.stock);collect.assert_not_called()

    def test_no_cross_no_padding(self):
        prices,_=self.ready()
        self.change_close(prices[self.day],99)
        self.db.commit()
        report=self.publish()
        self.assertEqual((report.near_count,report.breakout_count,report.selected_count),(0,0,0))


for _name in fixtures.Regressions.__dict__:
    if _name.startswith('test_'):setattr(WeeklyRecommendations,_name,None)
