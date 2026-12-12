"""Weekly close boundaries, frozen evidence, source gating and personal exclusions."""
import test_regressions as fixtures
from datetime import date,datetime,timedelta
from unittest.mock import patch
from app.models import (Stock, StockPriceHistory, StockSignal, PipelineRun, Ma20090Snapshot,
                        WeeklyRecommendation, WeeklyRecommendationItem, StockTag, StockTagAssignment)
from app.market_clock import calendar
from app.freshness import session_close
from app.ma90_snapshots import generate_snapshots
from app.weekly_recommendations import (completed_week_session, screening_sessions, candidate_evidence,
                                       ensure_weekly_report, ranking_key)


class WeeklyRecommendations(fixtures.Regressions):
    day=date(2026,12,11)
    now=datetime(2026,12,12,1)

    def ready(self):
        days=screening_sessions(self.day)
        rows=[]
        for i,day in enumerate(days):
            close=99 if i==203 else (100.5 if i==204 else 100)
            rows.append(StockPriceHistory(stock_id=self.stock.id,date=day,open_price=close,
                high_price=close+1,low_price=close-1,close_price=close,volume=1000,
                updated_at=session_close(day)+timedelta(minutes=1)))
        self.db.add_all(rows)
        run=PipelineRun(id='weekly-source',session_date=self.day,status='partial',stage='completed',
                        days=365,completed_at=self.now-timedelta(hours=1))
        self.db.add(run);self.db.commit()
        generate_snapshots(self.db,[self.day],period=200,source_run_id=run.id,now=self.now)
        self.db.commit()
        return {r.date:r for r in rows},run

    def publish(self):
        self.assertTrue(ensure_weekly_report(self.db,now=self.now));self.db.commit()
        return self.db.get(WeeklyRecommendation,self.day)

    def get(self,user=None,**params):
        r=self.client.get('/api/recommendations',params=params,headers=self.headers(user))
        self.assertEqual(r.status_code,200,r.text)
        return r.json()

    def test_week_only_closes_after_last_session_including_holidays(self):
        for now,expected in [(datetime(2026,12,11,21,19),date(2026,12,4)),
                             (datetime(2026,12,11,21,21),date(2026,12,11)),
                             (datetime(2026,12,14,23),date(2026,12,11)),
                             (datetime(2026,12,24,20),date(2026,12,24))]:
            self.assertEqual(completed_week_session(now),expected)

    def test_asof_indicators_ignore_future_candles_and_live_signal_rows(self):
        prices,_=self.ready();a=candidate_evidence(prices,self.day)
        self.assertIsNotNone(a)
        self.assertIn('ma_breakout_up',[s['strategy'] for s in a['signals']])
        self.assertEqual(a['average_turnover'],1000*sum(prices[d].close_price for d in screening_sessions(self.day)[-20:])/20)
        future=date(2026,12,14)
        prices[future]=StockPriceHistory(date=future,close_price=999)
        self.db.add(StockSignal(stock_id=self.stock.id,signal_type='buy',signal_date=future,
            signal_price=999,strategy_name='golden_cross',is_active=True))
        self.db.commit()
        self.assertEqual(candidate_evidence(prices,self.day),a)

    def test_partial_run_can_publish_only_verified_matches_and_does_not_pad(self):
        self.ready();report=self.publish()
        self.assertEqual((report.selected_count,report.candidate_count,report.week_start),(1,1,date(2026,12,14)))
        item=self.get()['items'][0]
        self.assertEqual((item['rank'],item['weekly_status']),(1,'uncompared'))
        self.assertLess(abs(item['ma200_distance']),2)
        self.assertLess(abs(item['ma90_distance']),2)
        self.assertTrue(all(s['date']<=str(self.day) for s in item['signals']))
        self.assertIsNone(report.previous_week_end)

    def test_missing_invalid_unconfirmed_and_zero_volume_candles_are_excluded(self):
        prices,_=self.ready();last=prices[self.day]
        for field,value in [('volume',0),('close_price',float('nan')),('high_price',50),
                            ('updated_at',session_close(self.day)-timedelta(seconds=1))]:
            old=getattr(last,field);setattr(last,field,value)
            self.assertIsNone(candidate_evidence(prices,self.day),(field,value));setattr(last,field,old)
        prices.pop(screening_sessions(self.day)[0])
        self.assertIsNone(candidate_evidence(prices,self.day))

    def test_publish_waits_for_matching_completed_source_and_no_active_run(self):
        _,run=self.ready();snapshot=self.db.get(Ma20090Snapshot,self.day)
        snapshot.source_run_id='stale-source';self.db.commit()
        self.assertFalse(ensure_weekly_report(self.db,now=self.now))
        snapshot.source_run_id=run.id;run.active_key='US';self.db.commit()
        self.assertFalse(ensure_weekly_report(self.db,now=self.now))
        run.active_key=None;run.status='running';self.db.commit()
        self.assertFalse(ensure_weekly_report(self.db,now=self.now))
        self.assertEqual(self.db.query(WeeklyRecommendation).count(),0)

    def test_published_rank_prices_and_reasons_are_immutable_and_get_is_read_only(self):
        prices,_=self.ready();self.publish();before=self.get()
        prices[self.day].close_price=999;self.stock.current_price=999;self.db.commit()
        self.assertFalse(ensure_weekly_report(self.db,now=self.now));self.db.commit()
        self.assertEqual(self.get(),before)
        self.assertEqual(self.db.query(WeeklyRecommendationItem).count(),1)
        self.assertEqual(self.client.post('/api/recommendations/generate',headers=self.headers(self.user)).status_code,403)
        self.assertEqual(self.client.get('/api/recommendations').status_code,401)

    def test_personal_exclusions_do_not_change_other_users_or_published_ranks(self):
        self.ready();self.publish()
        tag=self.db.query(StockTag).filter_by(name='dislike').one()
        self.db.add(StockTagAssignment(stock_id=self.stock.id,tag_id=tag.id,user_token=self.user.user_token));self.db.commit()
        self.assertEqual((self.get(self.user)['total'],self.get(self.user)['hidden_count']),(0,1))
        self.assertEqual(self.get(self.other)['items'][0]['rank'],1)
        self.assertEqual(self.db.query(WeeklyRecommendationItem).count(),1)
        self.assertEqual(self.get(search='TEST')['total'],1)
        self.assertEqual(self.get(search='%')['total'],0)

    def test_prior_report_required_for_new_and_reused_ids_are_archived(self):
        self.ready();previous=date(2026,12,4)
        old=WeeklyRecommendation(week_end=previous,week_start=date(2026,12,7),methodology='v1',source_run_id='old',
            target_count=0,evaluated_count=0,proximity_count=0,invalid_count=0,candidate_count=0,selected_count=0,
            unverified_count=0,insufficient_count=0,missing_count=0)
        self.db.add(old);self.db.commit();report=self.publish()
        self.assertEqual(report.previous_week_end,previous)
        self.assertEqual(self.get()['items'][0]['weekly_status'],'new')
        self.stock.symbol='DIFFERENT';self.db.commit()
        item=self.get()['items'][0]
        self.assertTrue(item['is_archived']);self.assertEqual(item['symbol'],'TEST')

    def test_ranking_uses_rule_count_then_recency_then_liquidity_then_ticker(self):
        items=[dict(symbol=s,signal_count=n,latest_signal_date=d,average_turnover=v) for s,n,d,v in
               [('A',1,self.day,500),('B',2,self.day-timedelta(days=1),1),('D',1,self.day,500),('C',1,self.day,1000)]]
        self.assertEqual([i['symbol'] for i in sorted(items,key=ranking_key)],['B','C','A','D'])

    def test_joint_proximity_without_a_recent_buy_signal_is_not_recommended(self):
        prices,_=self.ready()
        for row in prices.values():
            row.open_price=row.close_price=100;row.high_price=101;row.low_price=99
        self.db.commit()
        report=self.publish()
        self.assertEqual((report.proximity_count,report.candidate_count,report.selected_count),(1,0,0))
        self.assertEqual(self.get()['items'],[])

    def test_selection_is_capped_at_ten_with_stable_global_liquidity_ranks(self):
        prices,run=self.ready()
        for index in range(2,13):
            stock=Stock(symbol=f'L{index:02}',name=f'Liquid {index}',market='US',history_precision_version=1,is_active=True)
            self.db.add(stock);self.db.flush()
            self.db.add_all([StockPriceHistory(stock_id=stock.id,date=r.date,open_price=r.open_price,
                high_price=r.high_price,low_price=r.low_price,close_price=r.close_price,volume=1000*index,
                updated_at=r.updated_at) for r in prices.values()])
        self.db.commit()
        generate_snapshots(self.db,[self.day],period=200,source_run_id=run.id,now=self.now,replace=True);self.db.commit()
        report=self.publish();items=self.get()['items']
        self.assertEqual((report.candidate_count,report.selected_count),(12,10))
        self.assertEqual([i['symbol'] for i in items],[f'L{i:02}' for i in range(12,2,-1)])
        self.assertEqual([i['rank'] for i in items],list(range(1,11)))


for _name in fixtures.Regressions.__dict__:
    if _name.startswith('test_'):
        setattr(WeeklyRecommendations,_name,None)
