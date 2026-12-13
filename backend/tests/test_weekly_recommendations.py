"""Ordered recovery patterns, close boundaries, source gating and immutable personal views."""
import test_regressions as fixtures
from datetime import date,datetime,timedelta
from unittest.mock import patch
from app.models import (Stock,StockPriceHistory,StockSignal,PipelineRun,PipelineItem,TaskProgress,
    WeeklyPatternReport,WeeklyPatternItem,WeeklyRecommendation,StockTag,StockTagAssignment)
from app.freshness import session_close
from app.weekly_recommendations import (completed_week_session,screening_sessions,pattern_evidence,
    candidate_evidence,ensure_weekly_report,schedule_pattern_history,consolidation,ranking_key,PARAMETERS)


class WeeklyRecommendations(fixtures.Regressions):
    day=date(2026,12,11)
    now=datetime(2026,12,12,1)

    def ready(self):
        days=screening_sessions(self.day);closes=[100.]*451
        for i in range(199,230):closes[i]=110+(i-199)*40/30
        for i in range(230,261):closes[i]=148-(i-230)*58/30
        for i in range(261,282):closes[i]=92+(i-261)*33/20
        for i in range(282,400):closes[i]=125
        for i in range(400,441):closes[i]=115
        for i in range(441,451):closes[i]=119
        closes[-1]=121
        rows=[StockPriceHistory(stock_id=self.stock.id,date=d,open_price=c,high_price=c+1,low_price=c-1,
            close_price=c,volume=1000,updated_at=session_close(d)+timedelta(minutes=1)) for d,c in zip(days,closes)]
        self.db.add_all(rows)
        self.stock.history_records_count=451;self.stock.history_lookback_days=730
        run=PipelineRun(id='pattern-source',session_date=self.day,status='partial',stage='completed',days=730,
            completed_at=self.now-timedelta(hours=1));self.db.add(run);self.db.commit()
        return {r.date:r for r in rows},run

    def publish(self):
        self.assertTrue(ensure_weekly_report(self.db,now=self.now));self.db.commit()
        return self.db.get(WeeklyPatternReport,self.day)

    def get(self,user=None,**params):
        r=self.client.get('/api/recommendations',params=params,headers=self.headers(user))
        self.assertEqual(r.status_code,200,r.text);return r.json()

    def test_korean_week_uses_its_own_calendar_source_and_archive(self):
        history, _ = self.ready()
        us = self.publish()
        self.assertFalse(ensure_weekly_report(self.db, now=self.now, market='KR'))
        self.assertIsNone(self.get(market='KR')['report'])
        kr = Stock(symbol='005930', name='삼성전자', market='KR', exchange='KOSPI',
                   collection_rank=1, history_precision_version=1, is_active=True, history_records_count=451)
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
        picks = self.get(market='KR')['items']
        self.assertEqual([(p['symbol'], p['market']) for p in picks], [('005930', 'KR')])
        sessions = screening_sessions(self.day, market='KR')
        self.assertEqual(len(sessions),451)
        self.assertNotIn(date(2026,6,3),sessions)
        self.assertNotIn(date(2026,7,17),sessions)
        kr_close = datetime(2026,12,11,7)
        self.assertEqual(completed_week_session(kr_close, market='KR'), self.day)
        self.assertLess(completed_week_session(kr_close), self.day)

    def change_close(self,row,value):
        row.close_price=row.open_price=value;row.high_price=value+1;row.low_price=value-1

    def test_week_close_and_holiday_boundaries(self):
        for now,expected in [(datetime(2026,12,11,21,19),date(2026,12,4)),(datetime(2026,12,11,21,21),self.day),
                            (datetime(2026,12,14,23),self.day),(datetime(2026,12,24,20),date(2026,12,24))]:
            self.assertEqual(completed_week_session(now),expected)

    def test_ordered_pattern_has_actual_historical_means_and_same_bottom(self):
        prices,_=self.ready();status,p=pattern_evidence(prices,self.day);self.assertEqual(status,'matched')
        self.assertEqual(p['decline_percent'],-40);self.assertAlmostEqual(p['rebound_percent'],(121/90-1)*100)
        self.assertLess(p['peak_date'],p['low_date']);self.assertLess(p['low_date'],p['recovery_start'])
        self.assertLess(p['recovery_end'],p['consolidation_start']);self.assertLessEqual(p['recovery_end'],p['pullback_peak_date'])
        days=screening_sessions(self.day)
        start=days.index(date.fromisoformat(p['recovery_start']));end=days.index(date.fromisoformat(p['recovery_end']))
        self.assertEqual(end-start+1,20)
        for i in range(start,end+1):self.assertGreater(prices[days[i]].close_price,sum(prices[d].close_price for d in days[i-199:i+1])/200)
        self.assertEqual(p['near_sessions'],10)

    def test_future_bars_and_mutable_signal_table_do_not_change_evidence(self):
        prices,_=self.ready();before=candidate_evidence(prices,self.day)
        prices[date(2026,12,14)]=StockPriceHistory(date=date(2026,12,14),close_price=999)
        self.db.add(StockSignal(stock_id=self.stock.id,signal_type='buy',signal_date=date(2026,12,14),signal_price=999,strategy_name='golden_cross'))
        self.db.commit();self.assertEqual(candidate_evidence(prices,self.day),before)

    def test_nineteen_day_recovery_streaks_never_count_as_twenty(self):
        prices,_=self.ready();days=screening_sessions(self.day)
        for i in range(280,441,20):self.change_close(prices[days[i]],100)
        self.assertIsNotNone(consolidation([prices[d].close_price for d in days]))
        self.assertEqual(pattern_evidence(prices,self.day)[0],'no_pattern')

    def test_30_percent_decline_and_20_percent_rebound_are_required(self):
        prices,_=self.ready();days=screening_sessions(self.day)
        # No 30% decline anywhere in the search window.
        for d in days:self.change_close(prices[d],max(110,prices[d].close_price))
        self.assertNotEqual(pattern_evidence(prices,self.day)[0],'matched')
        # Preserve the large decline but keep current price less than 20% off the bottom.
        prices,_=self.reset_fixture()
        for d in days[-99:]:self.change_close(prices[d],100)
        self.assertIsNotNone(consolidation([prices[d].close_price for d in days]))
        self.assertNotEqual(pattern_evidence(prices,self.day)[0],'matched')

    def reset_fixture(self):
        self.db.query(StockPriceHistory).delete();self.db.query(PipelineRun).delete();self.db.commit()
        return self.ready()

    def test_bottom_below_200_and_post_recovery_pullback_are_required(self):
        prices,_=self.ready();days=screening_sessions(self.day)
        # A later lower low cannot be confused with the earlier rebound's trough.
        self.change_close(prices[days[435]],80)
        self.assertNotEqual(pattern_evidence(prices,self.day)[0],'matched')
        prices,_=self.reset_fixture()
        # Removing the whole crash keeps today's MA90 setup but cannot qualify.
        for d in days[199:282]:self.change_close(prices[d],125)
        self.assertNotEqual(pattern_evidence(prices,self.day)[0],'matched')

    def test_consolidation_rejects_directional_move_and_too_few_near_days(self):
        self.assertIsNotNone(consolidation([100]*99))
        self.assertIsNone(consolidation([100]*89+[100+i*.5 for i in range(10)]))
        self.assertIsNone(consolidation([100]*89+[104]*3+[100]*7))
        self.assertIsNone(consolidation([100]*89+[100]*9+[104]))
        self.assertIsNone(consolidation([100]*89+[96,104]+[100]*8))

    def test_invalid_unconfirmed_and_insufficient_history_are_never_matches(self):
        prices,_=self.ready();last=prices[self.day]
        for field,value in [('volume',0),('close_price',float('nan')),('high_price',50),('updated_at',session_close(self.day)-timedelta(seconds=1))]:
            old=getattr(last,field);setattr(last,field,value)
            self.assertNotEqual(candidate_evidence(prices,self.day)[0],'matched');setattr(last,field,old)
        prices.pop(screening_sessions(self.day)[0]);self.assertEqual(pattern_evidence(prices,self.day)[0],'insufficient')

    def test_publication_caps_candidates_and_preserves_pattern_evidence(self):
        self.ready();report=self.publish();item=self.get()['items'][0]
        self.assertEqual((report.selected_count,report.candidate_count,report.pattern_count),(1,1,1))
        self.assertEqual(report.week_start,date(2026,12,14));self.assertEqual(item['weekly_status'],'uncompared')
        self.assertEqual(item['pattern']['decline_percent'],-40)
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

    def test_attempted_short_listing_is_excluded_without_repeated_expansion(self):
        prices,_=self.ready();days=screening_sessions(self.day)
        self.db.query(StockPriceHistory).filter(StockPriceHistory.date<days[-200]).delete(synchronize_session=False)
        self.stock.history_records_count=200;self.stock.history_lookback_days=730;self.db.commit()
        self.assertIsNone(schedule_pattern_history(self.db,now=self.now));report=self.publish()
        self.assertEqual((report.selected_count,report.insufficient_count),(0,1))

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

    def test_current_joint_ma_proximity_is_not_used_as_universe_filter(self):
        prices,_=self.ready();days=screening_sessions(self.day)
        # Lower early averages without changing the recent MA90/consolidation or recovery.
        for d in days[251:330]:self.change_close(prices[d],prices[d].close_price*.85)
        self.assertEqual(pattern_evidence(prices,self.day)[0],'matched')
        self.assertGreater(abs(pattern_evidence(prices,self.day)[1]['ma200_distance']),2)
        report=self.publish();self.assertEqual(report.selected_count,1)

    def test_previous_v1_report_is_archived_and_does_not_count_as_v2_history(self):
        self.ready()
        old=WeeklyRecommendation(week_end=self.day,week_start=date(2026,12,14),methodology='v1',source_run_id='old',
            target_count=0,evaluated_count=0,proximity_count=0,invalid_count=0,candidate_count=0,selected_count=0,unverified_count=0,insufficient_count=0,missing_count=0)
        self.db.add(old);self.db.commit();self.publish()
        self.assertEqual(self.db.query(WeeklyRecommendation).count(),1)
        self.assertEqual(self.get()['report']['methodology'],'decline-recovery-consolidation-v2')

    def test_no_signals_no_padding_and_global_liquidity_order(self):
        prices,_=self.ready()
        for index in range(2,13):
            stock=Stock(symbol=f'L{index:02}',name=f'Liquid {index}',market='US',collection_rank=index+2,history_precision_version=1,history_records_count=451,history_lookback_days=730,is_active=True)
            self.db.add(stock);self.db.flush()
            self.db.add_all([StockPriceHistory(stock_id=stock.id,date=r.date,open_price=r.open_price,high_price=r.high_price,low_price=r.low_price,close_price=r.close_price,volume=1000*index,updated_at=r.updated_at) for r in prices.values()])
        self.db.commit();report=self.publish();items=self.get()['items']
        self.assertEqual((report.candidate_count,report.selected_count),(12,10))
        self.assertEqual([i['symbol'] for i in items],[f'L{i:02}' for i in range(12,2,-1)])
        self.assertEqual([i['rank'] for i in items],list(range(1,11)))

    def test_inclusive_consolidation_boundaries(self):
        self.assertIsNotNone(consolidation([100]*98+[103]))
        self.assertIsNone(consolidation([100]*98+[103.001]))
        boundary=1.03*8900.1/(90-1.03)
        self.assertIsNotNone(consolidation([100]*89+[100.1]+[100]*8+[boundary]))
        self.assertIsNone(consolidation([100]*89+[100.1]+[100]*8+[boundary+.001]))
        self.assertIsNotNone(consolidation([100]*89+[96,103.68]+[100]*7+[98]))
        self.assertIsNone(consolidation([100]*89+[96,103.681]+[100]*7+[98]))

    def test_inclusive_decline_and_rebound_boundaries(self):
        prices,_=self.ready();days=screening_sessions(self.day)
        for d in days[-99:]:self.change_close(prices[d],107)
        self.change_close(prices[self.day],108)
        self.assertEqual(pattern_evidence(prices,self.day)[0],'matched')
        self.change_close(prices[self.day],107.999)
        self.assertEqual(pattern_evidence(prices,self.day)[0],'no_pattern')
        prices,_=self.reset_fixture()
        for i in range(230,261):self.change_close(prices[days[i]],148-(i-230)*43/30)
        for i in range(261,282):self.change_close(prices[days[i]],107+(i-261)*18/20)
        for d in days[282:352]:self.change_close(prices[d],130)
        for d in days[-99:]:self.change_close(prices[d],125)
        self.change_close(prices[self.day],126)
        self.assertEqual(pattern_evidence(prices,self.day)[0],'matched')
        self.change_close(prices[days[260]],105.001)
        self.assertEqual(pattern_evidence(prices,self.day)[0],'no_pattern')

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

    def test_pattern_without_recent_buy_signal_does_not_fill_a_slot(self):
        prices,_=self.ready();self.change_close(prices[self.day],119)
        self.db.commit();status,evidence=candidate_evidence(prices,self.day)
        self.assertEqual(status,'matched');self.assertEqual(evidence['signals'],[])
        report=self.publish();self.assertEqual((report.pattern_count,report.selected_count),(1,0))


for _name in fixtures.Regressions.__dict__:
    if _name.startswith('test_'):setattr(WeeklyRecommendations,_name,None)
