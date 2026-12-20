import unittest
import test_regressions as fixtures
from datetime import date, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import patch
from sqlalchemy import create_engine, inspect, text
from app.models import Stock, StockPriceHistory, StockTag, StockTagAssignment, Ma90Snapshot, Ma90SnapshotItem, PipelineRun, OperationalAlert
from app.ma90_snapshots import comparison_session, required_sessions, evaluate, generate_snapshots, ensure_daily_snapshot
from app.market_clock import calendar
from app.freshness import session_close
from app.migrate import upgrade_database


class DatedMa90(fixtures.Regressions):
    day = date(2026, 12, 3)
    now = datetime(2026, 12, 4, 1)

    def bars(self, stock=None, count=110, baseline_price=100):
        stock = stock or self.stock
        sessions = calendar(stock.market).sessions_in_range('2026-04-01', str(self.day))[-count:]
        baseline = comparison_session(self.day, stock.market)
        rows = [StockPriceHistory(stock_id=stock.id, date=s.date(), close_price=baseline_price if s.date()==baseline else 100,
                    volume=123, updated_at=session_close(s.date(), stock.market)+timedelta(minutes=1)) for s in sessions]
        self.db.add_all(rows); self.db.commit()
        return {r.date:r for r in rows}

    def generate(self, **kwargs):
        result = generate_snapshots(self.db, [self.day], now=self.now, **kwargs)
        self.db.commit()
        return result

    def get_list(self, suffix='', user=None):
        response = self.client.get('/api/ma90/snapshots?session_date='+str(self.day)+suffix, headers=self.headers(user))
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_korean_screen_uses_krx_close_and_keeps_same_day_us_results_separate(self):
        self.bars(baseline_price=110)
        self.generate()
        stock = Stock(symbol='005930', name='삼성전자', market='KR', collection_rank=1, history_precision_version=1)
        self.db.add(stock)
        self.db.commit()
        prices = self.bars(stock, baseline_price=110)
        close = session_close(self.day, 'KR')
        prices[self.day].updated_at = close - timedelta(seconds=1)
        self.assertEqual(evaluate(prices, self.day, market='KR')[0], 'missing')
        prices[self.day].updated_at = close + timedelta(minutes=1)
        now = close + timedelta(minutes=30)
        self.db.add(PipelineRun(id='us', market='US', session_date=self.day, status='completed', completed_at=self.now))
        self.db.commit()
        self.assertFalse(ensure_daily_snapshot(self.db, self.now, market='KR'))
        self.db.add(PipelineRun(id='kr', market='KR', session_date=self.day, status='completed', completed_at=now))
        self.db.commit()
        self.assertTrue(ensure_daily_snapshot(self.db, now, market='KR'))
        self.db.commit()
        self.assertFalse(ensure_daily_snapshot(self.db, now, market='KR'))
        dates = self.client.get('/api/ma90/kr/dates', headers=self.headers()).json()['dates']
        self.assertEqual((dates[0]['market'], dates[0]['target_count'], dates[0]['comparison_date']),
                         ('KR', 1, '2026-11-26'))
        path = '/api/ma90/kr/snapshots?search=삼성'
        result = self.client.get(path, headers=self.headers()).json()
        self.assertEqual(result['stats']['new'], 1)
        item = result['stocks'][0]
        self.assertEqual((item['symbol'], item['market'], item['ma_period']), ('005930', 'KR', 90))
        self.assertEqual(self.get_list()['stocks'][0]['symbol'], 'TEST')
        dislike = self.db.query(StockTag).filter_by(name='dislike').one()
        self.db.add(StockTagAssignment(stock_id=stock.id, tag_id=dislike.id, user_token=self.user.user_token))
        self.db.commit()
        self.assertEqual(self.client.get(path, headers=self.headers(self.user)).json()['total'], 0)
        self.assertEqual(self.client.get(path, headers=self.headers(self.other)).json()['total'], 1)

    def test_korean_screen_rejects_closed_market_and_protects_rebuild(self):
        with self.assertRaises(ValueError):
            generate_snapshots(self.db, [date(2026, 7, 17)], now=self.now, market='KR')
        self.assertEqual(self.client.get('/api/ma90/kr/dates').status_code, 401)
        response = self.client.post('/api/ma90/kr/snapshots/rebuild', json={}, headers=self.headers(self.user))
        self.assertEqual(response.status_code, 403)

    def test_weekly_compares_to_one_week_ago_not_previous_day_and_freezes_values(self):
        self.bars(baseline_price=110)
        self.stock.current_price=500;self.stock.ma90_price=600;self.stock.sector='TEST.O';self.db.commit()
        self.assertEqual(self.generate(), [self.day])
        result=self.get_list();item=result['stocks'][0]
        self.assertEqual((result['total'],item['ma90_weekly_status'],item['current_price'],item['naver_symbol']), (1,'new',100,'TEST.O'))
        self.assertGreater(item['ma90_comparison_percentage'],2)
        self.assertEqual(item['ma90_comparison_date'],'2026-11-25')  # Thu holiday, previous US session
        self.stock.current_price=900;self.stock.name='New name';self.db.commit()
        self.assertEqual(self.generate(), [])
        frozen=self.get_list()['stocks'][0]
        self.assertEqual((frozen['name'],frozen['current_price']),('Test stock',100))

    def test_round_trip_continuing_and_unknown_not_new(self):
        self.bars(count=90)
        self.generate()
        self.assertEqual(self.get_list()['total'],0)
        result=self.get_list('&mode=unknown');self.assertEqual(result['total'],1)
        self.assertIsNone(result['stocks'][0]['ma90_comparison_percentage'])
        self.assertEqual(result['stats'],dict(new=0,continuing=0,unknown=1,all=1))
        self.db.query(StockPriceHistory).delete();self.db.commit();self.bars()
        self.generate(replace=True)
        self.assertEqual(self.get_list()['total'],0)
        self.assertEqual(self.get_list('&mode=continuing')['total'],1)

    def test_exact_trading_window_and_closed_session_validation(self):
        prices=self.bars()
        # Future data must never enter the average.
        prices[self.day+timedelta(days=1)] = SimpleNamespace(close_price=100000, updated_at=self.now, volume=1)
        self.assertEqual(evaluate(prices,self.day)[1]['ma90'],100)
        row=prices[self.day];row.updated_at=session_close(self.day)-timedelta(seconds=1)
        self.assertEqual(evaluate(prices,self.day)[0],'missing')
        row.updated_at=self.now;row.close_price=float('nan')
        self.assertEqual(evaluate(prices,self.day)[0],'missing')
        prices.pop(required_sessions(self.day)[40])
        self.assertEqual(evaluate(prices,self.day)[0],'missing')
        with self.assertRaises(ValueError):
            generate_snapshots(self.db, [self.day+timedelta(days=1)],now=self.now)
        self.assertEqual(comparison_session(date(2026,12,3)),date(2026,11,25))

    def test_boundaries_are_inclusive_and_outside_excluded(self):
        prices=self.bars()
        for distance in (-2,2,-2.01,2.01):
            # Solve x / ((89*100+x)/90) - 1 = desired percentage.
            prices[self.day].close_price=(1+distance/100)*8900/(90-(1+distance/100))
            value=evaluate(prices,self.day)[1]
            self.assertAlmostEqual(value['distance'],distance)
            self.assertEqual(value['matched'],abs(distance)<=2)

    def test_missing_current_and_unverified_prices_never_qualify(self):
        prices=self.bars();prices[self.day].updated_at=session_close(self.day)-timedelta(seconds=1);self.db.commit()
        self.generate();snapshot=self.db.get(Ma90Snapshot,self.day)
        self.assertEqual((snapshot.missing_count,snapshot.matched_count),(1,0))
        self.stock.history_precision_version=0;self.db.commit();self.generate(replace=True)
        self.assertEqual((snapshot.unverified_count,snapshot.evaluated_count),(1,0))

    def test_personal_tags_filter_after_membership_and_pagination_stats_agree(self):
        self.bars(baseline_price=110)
        second=Stock(symbol='SECOND',name='Second',market='US',collection_rank=2,history_precision_version=1,market_cap=200)
        self.db.add(second);self.db.commit();self.bars(second,baseline_price=110)
        self.generate()
        dislike=self.db.query(StockTag).filter_by(name='dislike').one()
        self.db.add(StockTagAssignment(stock_id=self.stock.id,tag_id=dislike.id,user_token=self.user.user_token));self.db.commit()
        own=self.get_list('&limit=1',self.user);other=self.get_list('&limit=1',self.other)
        self.assertEqual((own['total'],other['total'],own['stats']['new']),(1,2,1))
        self.assertEqual(own['stocks'][0]['symbol'],'SECOND')
        page2=self.get_list('&limit=1&skip=1',self.other)
        self.assertEqual(page2['stocks'][0]['symbol'],'TEST')
        self.assertEqual(page2['stocks'][0]['tags'],[])
        self.assertEqual(self.get_list('&search=sec',self.other)['total'],1)
        self.assertEqual(self.get_list('&search=%',self.other)['total'],0)
        self.assertEqual(self.db.get(Ma90Snapshot,self.day).new_count,2)

    def test_archived_history_survives_stock_removal_and_reused_identity(self):
        self.bars(baseline_price=110);self.generate()
        original_id=self.stock.id
        self.db.delete(self.stock);self.db.commit()
        self.assertTrue(self.get_list()['stocks'][0]['is_archived'])
        self.db.add(Stock(id=original_id,symbol='OTHER',name='Other issuer',market='US'));self.db.commit()
        self.assertTrue(self.get_list()['stocks'][0]['is_archived'])
        self.assertEqual(self.get_list()['stocks'][0]['symbol'],'TEST')

    def test_daily_generation_waits_for_completed_pipeline_and_retries_new_runs_only(self):
        self.bars(baseline_price=110)
        self.assertFalse(ensure_daily_snapshot(self.db, self.now))
        run=PipelineRun(id='run-1',session_date=self.day,status='running',active_key='US')
        self.db.add(run);self.db.commit()
        self.assertFalse(ensure_daily_snapshot(self.db,self.now))
        run.status='partial';run.active_key=None;run.completed_at=self.now;self.db.commit()
        self.assertTrue(ensure_daily_snapshot(self.db,self.now));self.db.commit()
        with patch('app.ma90_snapshots.generate_snapshots') as generate:
            self.assertFalse(ensure_daily_snapshot(self.db,self.now));generate.assert_not_called()
        later=PipelineRun(id='run-2',session_date=self.day,status='completed',completed_at=self.now+timedelta(minutes=1))
        self.db.add(later);self.db.commit()
        with patch('app.ma90_snapshots.generate_snapshots',side_effect=RuntimeError('interrupted')):
            with self.assertRaises(RuntimeError):ensure_daily_snapshot(self.db,self.now)
        self.db.rollback()
        self.assertEqual(self.db.get(Ma90Snapshot,self.day).source_run_id,'run-1')
        self.assertTrue(ensure_daily_snapshot(self.db,self.now));self.db.commit()
        self.assertEqual(self.db.get(Ma90Snapshot,self.day).source_run_id,'run-2')
        self.assertEqual(self.db.query(Ma90SnapshotItem).count(),1)

    def test_scheduler_fills_missed_days_without_changing_recorded_past_days(self):
        self.bars()
        past=calendar().previous_session(str(self.day)).date()
        self.db.add_all([PipelineRun(id='old',session_date=past,status='completed',completed_at=self.now),
                         PipelineRun(id='latest',session_date=self.day,status='completed',completed_at=self.now)])
        self.db.commit()
        self.assertTrue(ensure_daily_snapshot(self.db,self.now));self.db.commit()
        self.assertTrue(ensure_daily_snapshot(self.db,self.now));self.db.commit()
        snapshot=self.db.get(Ma90Snapshot,past)
        self.assertEqual(snapshot.origin,'reconstructed')
        self.db.add(PipelineRun(id='old-retry',session_date=past,status='completed',completed_at=self.now+timedelta(minutes=5)))
        self.db.commit()
        self.assertFalse(ensure_daily_snapshot(self.db,self.now))
        self.assertEqual(snapshot.source_run_id,'old')

    def test_auth_dates_admin_rebuild_and_bounds(self):
        self.assertEqual(self.client.get('/api/ma90/dates').status_code,401)
        self.assertEqual(self.client.post('/api/ma90/snapshots/rebuild',json={},headers=self.headers(self.user)).status_code,403)
        self.assertEqual(self.client.post('/api/ma90/snapshots/rebuild',json={'sessions':31},headers=self.headers()).status_code,422)
        self.bars();self.generate()
        result=self.client.get('/api/ma90/dates',headers=self.headers())
        self.assertEqual(result.json()['dates'][0]['session_date'],str(self.day))
        for suffix in ('&mode=invalid','&limit=101','&skip=-1'):
            self.assertEqual(self.client.get('/api/ma90/snapshots?session_date='+str(self.day)+suffix,headers=self.headers()).status_code,422)
        self.assertEqual(self.client.get('/api/ma90/snapshots?session_date=2026-01-01',headers=self.headers()).status_code,404)

    def test_scheduler_reports_failure_and_recovers_without_breaking_work_dispatch(self):
        from app.monitoring import operational_tick
        with patch('app.monitoring.probes',return_value=[]),patch('app.ma90_snapshots.ensure_daily_snapshot',side_effect=RuntimeError('private SQL')):
            operational_tick()
        self.db.expire_all();row=self.db.get(OperationalAlert,'ma90:snapshot')
        self.assertEqual(row.status,'open');self.assertNotIn('private',row.detail)
        with patch('app.monitoring.probes',return_value=[]),patch('app.ma90_snapshots.ensure_daily_snapshot',return_value=False):
            operational_tick()
        self.db.expire_all();self.assertEqual(row.status,'resolved')

    def test_migration_is_repeatable_on_populated_database(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            target=create_engine('sqlite:///'+tmp+'/migration.db')
            upgrade_database(target);upgrade_database(target)
            for table in ('ma90_snapshot_items', 'kr_ma90_snapshots', 'kr_ma90_snapshot_items'):
                self.assertIn(table, inspect(target).get_table_names())
            with target.connect() as connection:
                self.assertEqual(connection.execute(text('select version_num from alembic_version')).scalar(),'0013_kr_ma90_snapshots')
            target.dispose()

# Reuse the isolated database fixture, without rediscovering its original tests.
for _name in fixtures.Regressions.__dict__:
    if _name.startswith("test_"):
        setattr(DatedMa90, _name, None)
