"""Reconstruct the prior 12 weeks without replacing published picks.

Run python -m app.backfill_weekly to preview or add --apply to persist both
markets in one transaction. Requires a published anchor for the latest week.
"""
import argparse
from collections import Counter, defaultdict
from datetime import timedelta

from app.database import SessionLocal
from app.market_clock import calendar
from app.models import PipelineItem, PipelineRun, Stock, StockPriceHistory as Price, WeeklyBreakoutReport as Report
from app.weekly_recommendations import (
    candidate_evidence, completed_source, completed_week_session, eligible_stocks,
    lock_weekly_reports, publish_report, screening_sessions, weekly_eligible, recent_setup,
)


def prior_weeks(anchor, market):
    friday = anchor + timedelta(days=4 - anchor.weekday())
    cal = calendar(market)
    return [cal.date_to_session(str(friday - timedelta(weeks=n)), direction='previous').date()
            for n in range(12, 0, -1)]


def plan(db, market, anchor):
    if not db.get(Report, (market, anchor)):
        raise ValueError(f'{market}: no published anchor for {anchor}')
    current = eligible_stocks(db, market)
    weeks = {}
    windows = {}
    stocks = {}
    for end in prior_weeks(anchor, market):
        if db.get(Report, (market, end)):
            continue
        run = completed_source(db, market, end)
        members = db.query(Stock).join(PipelineItem, PipelineItem.stock_id == Stock.id).filter(
            PipelineItem.run_id == run.id, Stock.market == market).all() if run else []
        universe = members or current
        ids = {s.id for s in universe}
        stocks.update((s.id, s) for s in universe)
        windows[end] = (screening_sessions(end, market)[0], ids)
        weeks[end] = dict(market=market, end=end, target_count=len(ids), counts=Counter(), picks=[],
                          source_id=run.id if members else f'backfill:{market}:{anchor}',
                          reconstructed=True, universe='archived' if members else 'current',
                          reconstruction_anchor=anchor.isoformat())
    if not weeks:
        return []
    # Read each instrument once in bounded batches. Each screen sees only its own
    # trailing window, including the warm-up sessions needed at the low.
    ids = sorted(stocks)
    for start in range(0, len(ids), 100):
        batch = ids[start:start + 100]
        histories = defaultdict(dict)
        rows = db.query(Price.stock_id, Price.date, Price.open_price, Price.high_price, Price.low_price,
                        Price.close_price, Price.volume, Price.updated_at).filter(
            Price.stock_id.in_(batch), Price.date.between(windows[min(weeks)][0], max(weeks)))
        for row in rows:
            histories[row.stock_id][row.date] = row
        for end, (first, members) in windows.items():
            stats = weeks[end]['counts']
            for stock_id in members.intersection(batch):
                stock = stocks[stock_id]
                if (stock.history_precision_version or 0) < 1:
                    stats['unverified'] += 1
                    continue
                prices = {d: r for d, r in histories[stock_id].items() if first <= d <= end}
                status, _ = recent_setup(prices, screening_sessions(end, market), market)
                if status != 'breakout':
                    stats[status] += 1
                    continue
                stats['breakout'] += 1
                status, evidence = candidate_evidence(prices, end, market)
                stats[status] += 1
                if evidence:
                    weeks[end]['picks'].append(dict(stock_id=stock.id, symbol=stock.symbol, name=stock.name,
                        exchange=stock.exchange, naver_symbol=stock.naver_symbol, **evidence))
    for week in weeks.values():
        counts = week['counts']
        if not (counts['matched'] or counts['no_breakout'] or counts['already_above'] or counts['no_decline']):
            raise ValueError(f"{market}: no usable prices for {week['end']}")
    return list(weeks.values())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    with SessionLocal() as db:
        plans = []
        for market in ('US', 'KR'):
            if db.query(PipelineRun).filter_by(active_key=market).first():
                raise RuntimeError(f'{market} collection is running')
            plans.extend(plan(db, market, completed_week_session(market=market)))
        for week in plans:
            print(week['market'], week['end'], week['universe'], week['target_count'], dict(week['counts']),
                  'selected', min(10, sum(weekly_eligible(item) for item in week['picks'])), flush=True)
        if args.apply:
            for market in ('US', 'KR'):
                lock_weekly_reports(db, market)
            for week in plans:
                publish_report(db, **week)
            db.commit()
        print('Inserted' if args.apply else 'Planned', len(plans), 'reports')


if __name__ == '__main__':
    main()
