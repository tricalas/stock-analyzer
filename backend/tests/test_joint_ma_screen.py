import test_regressions as fixtures
from datetime import date,datetime,timedelta
from app.models import StockPriceHistory,Ma200Snapshot,Ma200SnapshotItem,Ma20090Snapshot,Ma20090SnapshotItem
from app.ma90_snapshots import required_sessions,comparison_session,evaluate,evaluate_screen,generate_snapshots
from app.freshness import session_close
from app.market_clock import calendar


class JointMaScreen(fixtures.Regressions):
    day=date(2026,12,3)
    now=datetime(2026,12,4,1)

    def bars(self,count=230):
        days=calendar().sessions_in_range('2025-01-01',str(self.day))[-count:]
        rows=[StockPriceHistory(stock_id=self.stock.id,date=s.date(),close_price=100,volume=10,
            updated_at=session_close(s.date())+timedelta(minutes=1)) for s in days]
        self.db.add_all(rows);self.db.commit()
        return {r.date:r for r in rows}

    def generate(self,**kwargs):
        self.db.commit()
        generate_snapshots(self.db,[self.day],period=200,now=self.now,**kwargs);self.db.commit()

    def get(self,mode='all',period=200):
        r=self.client.get(f'/api/ma{period}/snapshots?session_date={self.day}&mode={mode}',headers=self.headers())
        self.assertEqual(r.status_code,200,r.text)
        return r.json()

    def test_single_condition_matches_are_excluded_from_joint_screen(self):
        prices=self.bars();days=required_sessions(self.day,200)
        for day in days[:110]:prices[day].close_price=95.2
        for day in days[110:-1]:prices[day].close_price=106
        self.assertTrue(evaluate(prices,self.day,200)[1]['matched'])
        self.assertFalse(evaluate(prices,self.day,90)[1]['matched'])
        self.generate();self.assertEqual(self.get()['total'],0)
        for day in days[:110]:prices[day].close_price=90
        for day in days[110:]:prices[day].close_price=100
        self.assertFalse(evaluate(prices,self.day,200)[1]['matched'])
        self.assertTrue(evaluate(prices,self.day,90)[1]['matched'])
        self.generate(replace=True);self.assertEqual(self.get()['total'],0)
        generate_snapshots(self.db,[self.day],period=90,now=self.now);self.db.commit()
        self.assertEqual(self.get(period=90)['total'],1)
        for day in days:prices[day].close_price=100
        self.generate(replace=True);self.assertEqual(self.get()['total'],1)

    def test_weekly_new_when_only_200_day_condition_was_met_last_week(self):
        prices=self.bars();baseline=comparison_session(self.day)
        for day in required_sessions(baseline,200)[:110]:prices[day].close_price=103.6
        prices[baseline].close_price=103
        self.assertTrue(evaluate(prices,baseline,200)[1]['matched'])
        self.assertFalse(evaluate(prices,baseline,90)[1]['matched'])
        self.assertTrue(evaluate_screen(prices,self.day,200)[1]['matched'])
        self.generate();data=self.get(mode='new');self.assertEqual(data['total'],1)
        stock=data['stocks'][0]
        self.assertLess(abs(stock['ma_comparison_percentage']),2)
        self.assertGreater(abs(stock['ma_comparison_ma90_percentage']),2)
        self.assertEqual(stock['ma_weekly_status'],'new')

    def test_both_periods_have_inclusive_two_percent_boundaries(self):
        prices=self.bars();days=required_sessions(self.day,200)
        for period in [90,200]:
            for distance in [-2,2,-2.001,2.001]:
                for day in days:prices[day].close_price=100
                if period==90:
                    for day in days[:110]:prices[day].close_price=100.1 if distance>0 else 99.9
                ratio=1+distance/100
                prices[self.day].close_price=ratio*(period-1)*100/(period-ratio)
                value=evaluate_screen(prices,self.day,200)[1]
                self.assertEqual(value['matched'],abs(distance)<=2,(period,distance,value))

    def test_joint_values_and_comparisons_are_frozen_for_the_selected_date(self):
        prices=self.bars();self.generate();data=self.get();stock=data['stocks'][0]
        self.assertEqual(data['snapshot']['periods'],[200,90])
        self.assertEqual(stock['ma_periods'],[200,90])
        self.assertEqual((stock['ma_price'],stock['ma90_price'],stock['ma_percentage'],stock['ma90_percentage']),(100,100,0,0))
        self.assertEqual(stock['ma_comparison_ma90_percentage'],0)
        prices[self.day].close_price=999;self.stock.current_price=999;self.stock.ma90_price=1;self.db.commit()
        self.assertEqual(self.get()['stocks'][0],stock)

    def test_incomplete_baseline_is_not_classified_as_new(self):
        self.bars(count=200);self.generate()
        self.assertEqual(self.get(mode='new')['total'],0)
        stock=self.get(mode='unknown')['stocks'][0]
        self.assertIsNone(stock['ma_comparison_ma90_percentage'])
        self.assertEqual(stock['ma_weekly_status'],'unknown')

    def test_old_single_200_records_are_retained_and_never_used_for_joint_results(self):
        prices=self.bars();baseline=comparison_session(self.day)
        for day in required_sessions(self.day,200)[:110]:prices[day].close_price=95.2
        for day in required_sessions(self.day,200)[110:-1]:prices[day].close_price=106
        archive=Ma200Snapshot(session_date=self.day,comparison_date=baseline,origin='reconstructed',target_count=1,
            evaluated_count=1,insufficient_count=0,missing_count=0,unverified_count=0,matched_count=1,new_count=0,unknown_count=0)
        self.db.add(archive);self.db.flush()
        self.db.add(Ma200SnapshotItem(session_date=self.day,stock_id=self.stock.id,symbol='TEST',name='Test stock',
            close_price=100,previous_close=100,ma200_price=100,distance_percent=0,weekly_status='continuing'))
        self.db.commit();self.generate()
        self.assertEqual(self.db.query(Ma200SnapshotItem).count(),1)
        self.assertEqual(self.db.get(Ma200Snapshot,self.day).matched_count,1)
        self.assertEqual(self.db.query(Ma20090SnapshotItem).count(),0)
        self.assertEqual(self.get()['total'],0)


for _name in fixtures.Regressions.__dict__:
    if _name.startswith('test_'):
        setattr(JointMaScreen,_name,None)
