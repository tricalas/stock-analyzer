import test_regressions as fixtures
from datetime import date,datetime,timedelta
from unittest.mock import patch
from app.models import StockPriceHistory,Ma90Snapshot,Ma90SnapshotItem,Ma20090Snapshot as Ma200Snapshot,Ma20090SnapshotItem as Ma200SnapshotItem,PipelineRun,StockTag,StockTagAssignment,OperationalAlert
from app.ma90_snapshots import evaluate,generate_snapshots,ensure_daily_snapshot,required_sessions,comparison_session
from app.market_clock import calendar
from app.freshness import session_close


class Ma200Snapshots(fixtures.Regressions):
    day=date(2026,12,3)
    now=datetime(2026,12,4,1)

    def bars(self,count=230,baseline_price=110):
        sessions=calendar().sessions_in_range('2025-01-01',str(self.day))[-count:]
        baseline=comparison_session(self.day)
        rows=[StockPriceHistory(stock_id=self.stock.id,date=s.date(),close_price=baseline_price if s.date()==baseline else 100,
            updated_at=session_close(s.date())+timedelta(minutes=1),volume=10) for s in sessions]
        self.db.add_all(rows);self.stock.history_records_count=count;self.db.commit()
        return {r.date:r for r in rows}

    def get_list(self,period=200,extra='',user=None):
        r=self.client.get(f'/api/ma{period}/snapshots?session_date={self.day}'+extra,headers=self.headers(user))
        self.assertEqual(r.status_code,200,r.text)
        return r.json()

    def generate(self,period=200):
        result=generate_snapshots(self.db,[self.day],period=period,now=self.now)
        self.db.commit();return result

    def test_exact_200_session_average_and_weekly_new(self):
        prices=self.bars()
        status,value=evaluate(prices,self.day,200)
        self.assertEqual(status,'valid');self.assertAlmostEqual(value['ma'],100.05)
        self.assertEqual(len(required_sessions(self.day,200)),200)
        self.generate()
        response=self.get_list();stock=response['stocks'][0]
        self.assertEqual((response['snapshot']['period'],response['total'],stock['ma_period'],stock['history_records_count']),(200,1,200,200))
        self.assertEqual(stock['ma_weekly_status'],'new');self.assertGreater(stock['ma_comparison_percentage'],2)
        self.assertEqual(stock['ma_periods'],[200,90])
        self.assertAlmostEqual(stock['ma90_price'],evaluate(prices,self.day,90)[1]['ma'])
        self.assertEqual(response['snapshot']['comparison_date'],'2026-11-25')

    def test_periods_are_independent_and_legacy_90_contract_survives(self):
        self.bars();self.generate(90);before=self.get_list(90)
        self.generate(200)
        self.assertEqual(self.get_list(90),before)
        self.assertAlmostEqual(before['stocks'][0]['ma90_price'],before['stocks'][0]['ma_price'])
        self.assertNotEqual(before['stocks'][0]['ma_price'],self.get_list()['stocks'][0]['ma_price'])
        self.assertEqual((self.db.query(Ma90Snapshot).count(),self.db.query(Ma200Snapshot).count()),(1,1))
        self.assertEqual(self.generate(),[])

    def test_200_bars_without_baseline_are_unknown_and_199_never_qualify(self):
        self.bars(count=200,baseline_price=100);self.generate()
        self.assertEqual(self.get_list()['total'],0)
        self.assertEqual(self.get_list(extra='&mode=unknown')['total'],1)
        self.db.query(Ma200SnapshotItem).delete();self.db.query(Ma200Snapshot).delete()
        oldest=self.db.query(StockPriceHistory).order_by(StockPriceHistory.date).first();self.db.delete(oldest);self.db.commit()
        self.generate();self.assertEqual(self.get_list(extra='&mode=all')['total'],0)
        self.assertEqual(self.db.get(Ma200Snapshot,self.day).insufficient_count,1)

    def test_gaps_intraday_invalid_and_future_bars_never_enter_ma200(self):
        prices=self.bars();row=prices[self.day]
        row.updated_at=session_close(self.day)-timedelta(seconds=1)
        self.assertEqual(evaluate(prices,self.day,200)[0],'missing')
        row.updated_at=self.now;prices.pop(required_sessions(self.day,200)[50])
        self.assertEqual(evaluate(prices,self.day,200)[0],'missing')
        with self.assertRaises(ValueError):required_sessions(self.day,100)

    def test_ma200_inclusive_boundaries(self):
        prices=self.bars(baseline_price=100)
        for distance in (-2,2,-2.01,2.01):
            ratio=1+distance/100
            prices[self.day].close_price=ratio*19900/(200-ratio)
            value=evaluate(prices,self.day,200)[1]
            self.assertAlmostEqual(value['distance'],distance)
            self.assertEqual(value['matched'],abs(distance)<=2)

    def test_auth_admin_controls_personal_filter_and_archiving(self):
        self.bars();self.generate()
        self.assertEqual(self.client.get('/api/ma200/dates').status_code,401)
        self.assertEqual(self.client.post('/api/ma200/snapshots/rebuild',json={},headers=self.headers(self.user)).status_code,403)
        self.assertEqual(self.client.post('/api/ma200/snapshots/rebuild',json={'sessions':31},headers=self.headers()).status_code,422)
        tag=self.db.query(StockTag).filter_by(name='dislike').one()
        self.db.add(StockTagAssignment(stock_id=self.stock.id,tag_id=tag.id,user_token=self.user.user_token));self.db.commit()
        self.assertEqual(self.get_list(user=self.user)['total'],0)
        self.assertEqual(self.get_list(user=self.other)['total'],1)
        self.db.delete(self.stock);self.db.commit()
        self.assertTrue(self.get_list()['stocks'][0]['is_archived'])
        self.assertEqual(self.get_list()['stocks'][0]['current_price'],100)

    def test_daily_scheduler_requires_expanded_collection_and_keeps_periods_separate(self):
        self.bars()
        run=PipelineRun(id='old',session_date=self.day,days=180,status='completed',completed_at=self.now)
        self.db.add(run);self.db.commit()
        self.assertFalse(ensure_daily_snapshot(self.db,self.now,period=200))
        self.assertTrue(ensure_daily_snapshot(self.db,self.now));self.db.commit()
        run=PipelineRun(id='expanded',session_date=self.day,days=365,status='partial',completed_at=self.now+timedelta(minutes=1))
        self.db.add(run);self.db.commit()
        self.assertTrue(ensure_daily_snapshot(self.db,self.now,period=200));self.db.commit()
        self.assertFalse(ensure_daily_snapshot(self.db,self.now,period=200))
        self.assertEqual(self.db.get(Ma90Snapshot,self.day).source_run_id,'old')
        self.db.add(PipelineRun(id='repaired',session_date=self.day,days=180,status='completed',completed_at=self.now+timedelta(minutes=2)))
        self.db.commit()
        self.assertTrue(ensure_daily_snapshot(self.db,self.now,period=200));self.db.commit()
        self.assertEqual(self.db.get(Ma200Snapshot,self.day).source_run_id,'repaired')

    def test_one_period_failure_does_not_block_the_other(self):
        from app.monitoring import operational_tick
        def generate(db, period, market):
            if period == 90 and market == "US":raise RuntimeError('isolated MA90 failure')
            return True
        with patch('app.monitoring.probes',return_value=[]),patch('app.ma90_snapshots.ensure_daily_snapshot',side_effect=generate) as ensure:
            operational_tick()
        self.assertEqual([(c.kwargs['market'], c.kwargs['period']) for c in ensure.call_args_list],
                         [('US', 90), ('US', 200), ('KR', 90)])
        self.assertIsNone(self.db.get(OperationalAlert, 'ma90:snapshot:KR'))
        self.db.expire_all();self.assertEqual(self.db.get(OperationalAlert,'ma90:snapshot').status,'open')
        self.assertIsNone(self.db.get(OperationalAlert,'ma200:snapshot'))

    def test_recent_listing_with_expanded_lookback_uses_incremental_collection(self):
        from app.crawlers.kis_history_crawler import kis_history_crawler as crawler
        from app.market_clock import latest_session
        session,close=latest_session()
        sessions=required_sessions(session)[-11:]
        self.db.add_all([StockPriceHistory(stock_id=self.stock.id,date=day,close_price=100,
            updated_at=session_close(day)+timedelta(minutes=1)) for day in sessions])
        self.stock.history_records_count=11;self.stock.history_lookback_days=365;self.db.commit()
        self.assertEqual(crawler._should_collect_history(self.stock,self.db),(False,'skip',session))
        next_day=calendar().next_session(str(session)).date()
        next_close=session_close(next_day)
        with patch('app.market_clock.latest_session',return_value=(next_day,next_close)):
            self.assertEqual(crawler._should_collect_history(self.stock,self.db),(True,'incremental',next_day-timedelta(days=1)))
        self.stock.history_precision_version=0
        self.assertEqual(crawler._should_collect_history(self.stock,self.db),(True,'full',None))

    def test_short_history_expands_once_without_repeated_pre_listing_requests(self):
        from app.workflow import _collect
        from app.crawlers.kis_history_crawler import kis_history_crawler as crawler
        from app.market_clock import latest_session
        session,close=latest_session()
        row=StockPriceHistory(stock_id=self.stock.id,date=session,close_price=100,updated_at=close+timedelta(minutes=1))
        self.db.add(row);self.stock.history_records_count=100;self.db.commit()
        run=PipelineRun(id='expand',session_date=session,days=365)
        with patch.object(crawler,'_should_collect_history',return_value=(False,'skip',session)),patch.object(crawler,'collect_history_for_stock',return_value={'success':True}) as collect:
            self.assertEqual(_collect(self.db,run,None,self.stock),'success')
            self.db.commit()
            collect.assert_called_once();self.assertIsNone(collect.call_args.kwargs['start_date'])
            self.assertEqual(self.stock.history_lookback_days,365)
            self.assertEqual(_collect(self.db,run,None,self.stock),'skipped')
            collect.assert_called_once()


for _name in fixtures.Regressions.__dict__:
    if _name.startswith('test_'):
        setattr(Ma200Snapshots,_name,None)
