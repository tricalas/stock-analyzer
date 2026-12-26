from datetime import date, timedelta
import unittest
from unittest.mock import Mock, patch
import test_regressions as fixtures
from app.models import PipelineItem, Stock
from app.crawlers.crawler_manager import CrawlerManager
from app.crawlers.ranked_listings import exchange_rows, ranked_quotes, select_listings, LIMITS
from app.workflow import create_run, _add_items, daily_run_key


class RankedCollection(unittest.TestCase):
    setUpClass = classmethod(fixtures.Regressions.setUpClass.__func__)
    setUp = fixtures.Regressions.setUp
    tearDown = fixtures.Regressions.tearDown

    def test_quotas_global_sort_tie_break_and_exclusions(self):
        self.assertEqual(LIMITS, {'US': 500, 'NASDAQ': 250, 'KOSPI': 200, 'KOSDAQ': 100})
        quotes = [dict(symbol=s, market_cap=v) for s, v in [('X', 99), ('B', 5), ('A', 5), ('A', 5), ('C', 8)]]
        self.assertEqual([s['symbol'] for s in select_listings(quotes, 3, {'X'})], ['C', 'A', 'B'])
        with self.assertRaises(ValueError):
            select_listings(quotes, 4, {'X'})

    def test_us_adds_only_missing_nasdaq_listings_to_one_ranking(self):
        nasdaq = [dict(symbol=f'N{i}', market_cap=1000-i) for i in range(1, 252)]
        feeds = {
            'NASDAQ': [dict(symbol='PAUSED', market_cap=2000), nasdaq[0], *reversed(nasdaq)],
            'NYSE': [dict(symbol=f'Y{i}', market_cap=1100) for i in range(346)],
            'AMEX': [dict(symbol='A', market_cap=1200)],
        }
        with patch('app.crawlers.ranked_listings.exchange_rows',
                   side_effect=lambda session, exchange, *args: iter(feeds[exchange])):
            group, = ranked_quotes('US', {'PAUSED'}, None)
            self.assertEqual(group, feeds['AMEX'] + sorted(feeds['NYSE'], key=lambda s: s['symbol']) + nasdaq[:250])
            self.assertEqual(len(group), 597)

            # The Nasdaq minimum must never cap the number in the US top 500.
            feeds['NYSE'] = feeds['NYSE'][:248]
            group, = ranked_quotes('US', {'PAUSED'}, None)
            self.assertEqual(len(group), 500)
            self.assertEqual(group[-251:], nasdaq)

    @patch.dict(LIMITS, US=2, NASDAQ=2)
    def test_nasdaq_extras_reach_daily_collection_and_survive_incomplete_refresh(self):
        def quote(symbol, exchange, cap):
            return dict(symbol=symbol, name=symbol, exchange=exchange, market='US', market_cap=cap, current_price=10)

        feeds = {'NASDAQ': [quote('N', 'NASDAQ', 2), quote('TEM', 'NASDAQ', 1)],
                 'NYSE': [quote('Y', 'NYSE', 3)], 'AMEX': []}
        manager = CrawlerManager()
        with patch('app.crawlers.ranked_listings.exchange_rows',
                   side_effect=lambda session, exchange, *args: iter(feeds[exchange])):
            manager.update_stock_list('US')
            feeds['NASDAQ'].pop()
            with self.assertRaisesRegex(ValueError, '1 of 2'):
                manager.update_stock_list('US')

        run = create_run(self.db, market='US')
        _add_items(self.db, run)
        self.db.flush()
        items = self.db.query(Stock.symbol, Stock.collection_rank).join(
            PipelineItem, PipelineItem.stock_id == Stock.id
        ).filter(PipelineItem.run_id == run.id).order_by(Stock.collection_rank).all()
        self.assertEqual(items, [('Y', 1), ('N', 2), ('TEM', 3)])

    def test_exchange_pages_stop_after_enough_tradable_candidates(self):
        session = Mock()
        def get_page(url, params, timeout):
            first = (params['page'] - 1) * 100
            rows = [dict(symbolCode=str(i), stockEndType='stock', marketValue=1000-i)
                    for i in range(first, first+100)]
            if first == 0:
                rows[0]['tradableStatus'] = 'halt'
                rows[1]['tradeStopType'] = {'name': 'HALTED'}
                rows[2]['stockEndType'] = 'etf'
            return Mock(json=lambda: {'stocks': rows, 'totalCount': 500})

        session.get.side_effect = get_page
        quotes = list(exchange_rows(session, 'NYSE', lambda row, _: row, 100, {'3'}))
        self.assertEqual([call.kwargs['params']['page'] for call in session.get.call_args_list], [1, 2, 3])
        self.assertEqual(quotes[0]['symbolCode'], '4')
        self.assertEqual(quotes[-1]['symbolCode'], '299')

    def test_replace_only_completed_market_rankings_preserving_old_rows(self):
        def quote(symbol, exchange):
            return dict(symbol=symbol, name=symbol, exchange=exchange, market='KR', market_cap=100, current_price=10)
        manager = CrawlerManager()
        with patch('app.crawlers.ranked_listings.ranked_quotes', return_value=[[quote('A','KOSPI')],[quote('B','KOSDAQ')]]):
            manager.update_stock_list('KR')
        with patch('app.crawlers.ranked_listings.ranked_quotes', side_effect=ValueError('missing board')):
            with self.assertRaises(ValueError):
                manager.update_stock_list('KR')
        a = self.db.query(Stock).filter_by(symbol='A').one()
        self.assertEqual(a.collection_rank, 1)
        with patch('app.crawlers.ranked_listings.ranked_quotes', return_value=[[quote('C','KOSPI')],[quote('B','KOSDAQ')]]):
            manager.update_stock_list('KR')
        self.db.expire_all()
        self.assertIsNone(a.collection_rank)
        self.assertTrue(a.is_active)
        self.assertEqual(self.stock.collection_rank, 1)
        sessions = {'KR':date(2026,11,26), 'US':date(2026,11,25)}
        with patch('app.workflow.latest_session',side_effect=lambda market:(sessions[market],None)):
            for market in sessions:
                run=create_run(self.db,market=market,daily_key=daily_run_key(market,sessions[market]))
                _add_items(self.db,run)
                self.db.flush()
                ids={p.stock_id for p in self.db.query(PipelineItem).filter_by(run_id=run.id)}
                self.assertEqual(run.session_date,sessions[market])
                expected = self.db.query(Stock.id).filter(Stock.market==market,Stock.collection_rank==1)
                self.assertEqual(ids,{row.id for row in expected})
                self.assertEqual(create_run(self.db,market=market).id,run.id)

    def test_kr_history_fetches_nonoverlapping_pages_within_provider_limit(self):
        from app.crawlers.kis_history_crawler import KISHistoryCrawler
        with patch('app.crawlers.kis_history_crawler.get_kis_client') as client, patch('time.sleep'):
            crawler=KISHistoryCrawler()
            def page(symbol, start, through, period):
                return [dict(stck_bsop_date=through,stck_oprc='101',stck_clpr='105',stck_hgpr='110',stck_lwpr='98',acml_vol='10')]
            client.return_value.get_kr_stock_ohlcv.side_effect=page
            rows=crawler._collect_kr_stock_history('005930','20260101','20261211')
            self.assertEqual(rows[-1]['date'],date(2026,12,11))
            start=date(2026,1,1)
            for call in client.return_value.get_kr_stock_ohlcv.call_args_list:
                _, first, last, _=call.args
                self.assertEqual(date.fromisoformat(first),start)
                end=date.fromisoformat(last)
                self.assertLess((end-start).days,100)
                start=end+timedelta(days=1)
