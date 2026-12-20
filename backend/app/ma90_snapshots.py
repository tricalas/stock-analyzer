"""Closed-session moving-average snapshots (90 and 200 sessions). Weekly means the session on/before D minus 7 days."""
from collections import defaultdict
from datetime import datetime, timedelta
from functools import lru_cache
import math
from sqlalchemy import text
from app.models import (
    Stock, StockPriceHistory, RecoveryIssue, PipelineRun, Ma90Snapshot, Ma90SnapshotItem,
    KoreanMa90Snapshot, KoreanMa90SnapshotItem, Ma20090Snapshot, Ma20090SnapshotItem,
)
from app.market_clock import calendar, latest_session
from app.freshness import session_close


class SnapshotBusy(RuntimeError):
    pass


def snapshot_models(period=90, market='US'):
    if market == 'KR' and period == 90:
        return KoreanMa90Snapshot, KoreanMa90SnapshotItem
    if market == 'US' and period == 90:
        return Ma90Snapshot, Ma90SnapshotItem
    if market == 'US' and period == 200:
        return Ma20090Snapshot, Ma20090SnapshotItem
    raise ValueError(f'Unsupported screen: {market} MA{period}')


@lru_cache(maxsize=512)
def comparison_session(day, market='US'):
    return calendar(market).date_to_session(str(day-timedelta(days=7)), direction='previous').date()


@lru_cache(maxsize=1024)
def required_sessions(day, period=90, market='US'):
    snapshot_models(period, market)
    sessions = calendar(market).sessions_in_range(str(day-timedelta(days=period*2+70)), str(day))
    return tuple(s.date() for s in sessions[-period:])


def evaluate(prices, day, period=90, market='US'):
    required = required_sessions(day, period, market)
    if not prices or min(prices) > required[0]:
        return 'insufficient', None
    rows = [prices.get(d) for d in required]
    if any(r is None or r.updated_at is None or r.updated_at < session_close(d, market) for d, r in zip(required, rows)):
        return 'missing', None
    values = [r.close_price for r in rows]
    if not all(v is not None and math.isfinite(v) and v > 0 for v in values):
        return 'missing', None
    average = math.fsum(values)/period
    distance = (values[-1]-average)/average*100
    return 'valid', {'close': values[-1], 'previous': values[-2], 'ma': average, f'ma{period}': average,
                     'distance': distance, 'matched': -2-1e-9 <= distance <= 2+1e-9,
                     'volume': rows[-1].volume}


def evaluate_screen(prices, day, period=90, market='US'):
    """The /ma200 screen requires both MA200 and MA90 on the same closed session."""
    status, primary = evaluate(prices, day, period, market)
    if status != 'valid' or period == 90:
        return status, primary
    secondary_status, secondary = evaluate(prices, day, 90, market)
    if secondary_status != 'valid':
        return secondary_status, None
    return 'valid', {**primary, 'matched': primary['matched'] and secondary['matched'],
                     'ma90': secondary['ma'], 'distance90': secondary['distance']}


def generate_snapshots(db, days, origin='reconstructed', source_run_id=None, replace=False, now=None, period=90, market='US'):
    """Caller commits atomically. No source prices, user data or tags are modified."""
    Snapshot, Item = snapshot_models(period, market)
    days = sorted(set(days))
    if not days or len(days) > 30:
        raise ValueError('Select 1–30 completed trading sessions')
    expected = latest_session(now, market)[0]
    if any(d > expected or not calendar(market).is_session(str(d)) for d in days):
        raise ValueError(f'Only completed {market} trading sessions can be recorded')
    lock_key = 813452914 if market == 'KR' else (813452904 if period == 90 else 813452905)
    if db.bind.dialect.name == 'postgresql' and not db.execute(text('SELECT pg_try_advisory_xact_lock(:key)'), {'key': lock_key}).scalar():
        raise SnapshotBusy('Snapshot generation is already running')
    existing = {s.session_date: s for s in db.query(Snapshot).filter(Snapshot.session_date.in_(days)).all()}
    days = [d for d in days if replace or d not in existing]
    if not days:
        return []
    stocks = db.query(Stock).filter(Stock.market == market, Stock.is_active == True, Stock.collection_rank != None,
        ~Stock.recovery_issue.has(RecoveryIssue.status == 'reviewed')).order_by(Stock.id).all()
    earliest = min(required_sessions(comparison_session(d, market), period, market)[0] for d in days)
    prices = defaultdict(dict)
    for row in db.query(StockPriceHistory.stock_id, StockPriceHistory.date, StockPriceHistory.close_price,
                        StockPriceHistory.volume, StockPriceHistory.updated_at).filter(
            StockPriceHistory.stock_id.in_([s.id for s in stocks]),
            StockPriceHistory.date >= earliest, StockPriceHistory.date <= max(days)).yield_per(5000):
        prices[row.stock_id][row.date] = row
    generated = []
    for day in days:
        baseline = comparison_session(day, market)
        snapshot = existing.get(day) or Snapshot(session_date=day)
        snapshot.comparison_date = baseline
        snapshot.origin = origin
        snapshot.source_run_id = source_run_id
        snapshot.recorded_at = datetime.utcnow()
        snapshot.target_count = len(stocks)
        snapshot.evaluated_count = snapshot.insufficient_count = snapshot.missing_count = snapshot.unverified_count = 0
        snapshot.matched_count = snapshot.new_count = snapshot.unknown_count = 0
        db.add(snapshot)
        items = []
        for stock in stocks:
            if (stock.history_precision_version or 0) < 1:
                snapshot.unverified_count += 1
                continue
            status, current = evaluate_screen(prices[stock.id], day, period, market)
            if status != 'valid':
                setattr(snapshot, status+'_count', getattr(snapshot, status+'_count')+1)
                continue
            snapshot.evaluated_count += 1
            if not current['matched']:
                continue
            previous_status, previous = evaluate_screen(prices[stock.id], baseline, period, market)
            weekly = 'unknown' if previous_status != 'valid' else ('continuing' if previous['matched'] else 'new')
            snapshot.matched_count += 1
            snapshot.new_count += int(weekly == 'new')
            snapshot.unknown_count += int(weekly == 'unknown')
            secondary_fields = {} if period == 90 else dict(
                ma90_price=current['ma90'], ma90_distance_percent=current['distance90'],
                comparison_ma90=previous['ma90'] if previous else None,
                comparison_ma90_distance=previous['distance90'] if previous else None)
            items.append(Item(session_date=day, stock_id=stock.id, symbol=stock.symbol,
                name=stock.name, exchange=stock.exchange, naver_symbol=stock.naver_symbol,
                market_cap=stock.market_cap, close_price=current['close'], previous_close=current['previous'],
                **{f'ma{period}_price': current['ma']}, distance_percent=current['distance'], volume=current['volume'],
                comparison_close=previous['close'] if previous else None,
                **{f'comparison_ma{period}': previous['ma'] if previous else None},
                comparison_distance=previous['distance'] if previous else None, weekly_status=weekly, **secondary_fields))
        db.flush()
        if day in existing:
            db.query(Item).filter_by(session_date=day).delete(synchronize_session=False)
        db.add_all(items)
        db.flush()
        generated.append(day)
    return generated


def ensure_daily_snapshot(db, now=None, period=90, market='US'):
    Snapshot, _ = snapshot_models(period, market)
    expected = latest_session(now, market)[0]
    active_dates = {r.session_date for r in db.query(PipelineRun).filter(PipelineRun.active_key == market)}
    runs = db.query(PipelineRun).filter(PipelineRun.market == market, PipelineRun.session_date <= expected,
        PipelineRun.session_date >= expected-timedelta(days=45),
        PipelineRun.status.in_(['completed', 'partial']), PipelineRun.completed_at != None).order_by(
        PipelineRun.session_date.desc(), PipelineRun.completed_at.desc()).all()
    initialized = period != 200 or db.query(Snapshot.session_date).first() is not None
    seen = set()
    for run in runs:
        # Bootstrap MA200 after expanded collection, then include normal recovery runs too.
        if not initialized and run.days < 365:
            continue
        day = run.session_date
        if day in seen or day in active_dates:
            continue
        seen.add(day)
        snapshot = db.get(Snapshot, day)
        if snapshot is not None and (day != expected or snapshot.source_run_id == run.id):
            continue
        # One day per tick bounds recovery work after scheduler downtime.
        generate_snapshots(db, [day], origin='scheduled' if day == expected else 'reconstructed',
                           source_run_id=run.id, replace=day == expected, now=now, period=period, market=market)
        return True
    return False
