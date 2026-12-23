"""First MA90 breakouts after a drawdown, frozen separately for each market after the week closes."""
from collections import Counter, defaultdict
from datetime import timedelta, datetime
from functools import lru_cache
import json
import math
import statistics

from sqlalchemy import text
from app.models import Stock, StockPriceHistory, PipelineRun, WeeklyBreakoutReport as Report, WeeklyBreakoutItem as Item
from app.market_clock import latest_session, calendar
from app.freshness import session_close
from app.ma90_snapshots import SnapshotBusy
from app.backtesting import validate_bars

METHODOLOGY = 'ma90-first-breakout-v3'
PEAK_SESSIONS = 252
WEEKLY_SESSIONS = 5
SIGNAL_SESSIONS = 20
MA_PERIOD = 90
MIN_SESSIONS = MA_PERIOD + WEEKLY_SESSIONS  # Preserve weekly coverage for stocks with short histories.
PREFILTER_SESSIONS = MA_PERIOD + SIGNAL_SESSIONS
# The earliest low can be one session after the peak. Warm up its own MA90.
HISTORY_SESSIONS = PEAK_SESSIONS + SIGNAL_SESSIONS - 1 + MA_PERIOD - 2
HISTORY_DAYS = 730
EPS = 1e-9
PARAMETERS = dict(peak_sessions=PEAK_SESSIONS, history_sessions=HISTORY_SESSIONS,
                  min_sessions=MIN_SESSIONS, signal_sessions=SIGNAL_SESSIONS, weekly_sessions=WEEKLY_SESSIONS,
                  ma_period=MA_PERIOD, decline_percent=30, near_ma90_percent=3, first_after_low=True)


def completed_week_session(now=None, market='US'):
    day = latest_session(now, market=market)[0]
    friday = day + timedelta(days=4-day.weekday())
    end = calendar(market).date_to_session(str(friday), direction='previous').date()
    if day < end:
        end = calendar(market).date_to_session(str(friday-timedelta(days=7)), direction='previous').date()
    return end


@lru_cache(maxsize=64)
def screening_sessions(day, market='US'):
    return tuple(s.date() for s in calendar(market).sessions_in_range(
        str(day-timedelta(days=900)), str(day))[-HISTORY_SESSIONS:])


def confirmed(row, day, market):
    return row is not None and row.updated_at is not None and row.updated_at >= session_close(day, market)


def recent_setup(prices, days, market):
    """Keep earlier first crosses visible even when the stock has since moved away."""
    if not prices:
        return 'insufficient', None
    first = min(prices)
    recent = [d for d in days[-PREFILTER_SESSIONS:] if d >= first]
    if len(recent) < MIN_SESSIONS:
        return 'insufficient', None
    if any(not confirmed(prices.get(d), d, market) for d in recent):
        return 'missing', None
    closes = [prices[d].close_price for d in recent]
    if any(c is None or not math.isfinite(c) or c <= 0 for c in closes):
        return 'invalid', None
    span = len(closes) - MA_PERIOD
    means = [math.fsum(closes[i:i+MA_PERIOD])/MA_PERIOD for i in range(span+1)]
    distance = (closes[-1]/means[-1]-1)*100
    crosses = [(i, means[i]) for i in range(-1, -span-1, -1)
               if closes[i-1] < means[i-1] and closes[i] > means[i]]
    if not crosses:
        return 'no_breakout', None
    return 'breakout', (distance, means[-1], crosses)


def breakout_inputs(prices, day, market='US', *, full_history=False):
    """Validated price history and cross candidates for a single as-of session."""
    days = screening_sessions(day, market)
    status, setup = recent_setup(prices, days, market)
    if not setup:
        return status, None
    distance, current_ma, crosses = setup
    # Only the leading history may be short. Never bridge a gap inside the available series.
    first = min(prices)
    if full_history and first < days[0]:
        days = tuple(d.date() for d in calendar(market).sessions_in_range(str(first), str(day)))
    available = [d for d in days if d >= first]
    if any(not confirmed(prices.get(d), d, market) for d in available):
        return 'missing', None
    bars = [{k: getattr(prices[d], k) for k in ('date','open_price','high_price','low_price','close_price','volume')}
            for d in available]
    try:
        validate_bars(bars)
        if any(b['volume'] is None or not math.isfinite(b['volume']) or b['volume'] <= 0 for b in bars[-20:]):
            return 'invalid', None
    except (ValueError, TypeError, OverflowError):
        return 'invalid', None

    return 'breakout', (bars, distance, current_ma, crosses)


def candidate_evidence(prices, day, market='US'):
    status, inputs = breakout_inputs(prices, day, market)
    if not inputs:
        return status, None
    bars, distance, current_ma, crosses = inputs
    # Check newer lows first, but never replace the first cross from the same low
    # with a retest. A later close cannot affect an earlier breakout's peak or low.
    closes = [bar['close_price'] for bar in bars]
    failure = 'no_decline'
    for offset, breakout_ma in crosses:
        hit_index = len(bars) + offset
        start = max(0, hit_index + 1 - PEAK_SESSIONS)
        peak_index = max(range(start, hit_index + 1), key=closes.__getitem__)
        low_index = min(range(peak_index, hit_index + 1), key=closes.__getitem__)
        decline = (closes[low_index]/closes[peak_index]-1)*100
        if decline > -PARAMETERS['decline_percent'] + EPS:
            if hit_index + 1 < PEAK_SESSIONS:
                failure = 'insufficient'
            continue
        if low_index < MA_PERIOD - 1:
            failure = 'insufficient'
            continue
        # A close above MA90 since the low (even before the signal window)
        # means the current signal is a retest. Touching the line alone is fine.
        if any(closes[i] > math.fsum(closes[i-MA_PERIOD+1:i+1])/MA_PERIOD
               for i in range(low_index, hit_index)):
            failure = 'already_above'
            continue
        break
    else:
        return failure, None

    peak, low, hit = bars[peak_index], bars[low_index], bars[hit_index]
    pattern = dict(peak_date=str(peak['date']), peak_price=peak['close_price'], peak_sessions=hit_index-start+1,
                   low_date=str(low['date']), low_price=low['close_price'], sessions_since_low=hit_index-low_index,
                   decline_percent=decline, breakout_date=str(hit['date']), breakout_price=hit['close_price'],
                   breakout_ma90=breakout_ma, ma90=current_ma, sessions_since_breakout=-offset-1,
                   breakout_distance=(hit['close_price']/breakout_ma-1)*100,
                   change_since_breakout=(closes[-1]/hit['close_price']-1)*100)
    signal = dict(strategy='ma_breakout_up', label='저점 이후 첫 90일선 상향 돌파', date=str(hit['date']), price=hit['close_price'])
    returns = [(b['close_price']/a['close_price']-1)*100 for a,b in zip(bars[-21:-1],bars[-20:])]
    turnover = [b['close_price']*b['volume'] for b in bars[-20:]]
    if not all(math.isfinite(v) for v in returns+turnover):
        return 'invalid', None
    return 'matched', dict(close_price=bars[-1]['close_price'], ma90_distance=distance,
                           pattern=pattern, signals=[signal], signal_count=1, latest_signal_date=hit['date'],
                           average_turnover=math.fsum(turnover)/20, daily_volatility=statistics.stdev(returns))


def weekly_eligible(item):
    return (item['pattern']['sessions_since_breakout'] < WEEKLY_SESSIONS
            and abs(item['ma90_distance']) <= PARAMETERS['near_ma90_percent'] + EPS)


def ranking_key(item):
    return (-item['latest_signal_date'].toordinal(), -item['average_turnover'], item['symbol'])


def eligible_stocks(db, market='US'):
    return db.query(Stock).filter(Stock.market==market, Stock.is_active==True, Stock.collection_rank!=None,
        ~Stock.recovery_issue.has(status='reviewed')).order_by(Stock.id).all()


def recent_candidates(db, end, stocks, market):
    days = screening_sessions(end, market)[-PREFILTER_SESSIONS:]
    prices = defaultdict(dict)
    for row in db.query(StockPriceHistory.stock_id, StockPriceHistory.date, StockPriceHistory.close_price,
            StockPriceHistory.updated_at).filter(StockPriceHistory.stock_id.in_([s.id for s in stocks]),
            StockPriceHistory.date>=days[0], StockPriceHistory.date<=end).yield_per(5000):
        prices[row.stock_id][row.date] = row
    candidates, counts = [], Counter()
    for stock in stocks:
        if (stock.history_precision_version or 0) < 1:
            counts['unverified'] += 1
            continue
        status, _ = recent_setup(prices[stock.id], days, market)
        counts[status] += 1
        if status == 'breakout':
            candidates.append(stock)
    return candidates, counts


def history_key(end, market='US'):
    return f'weekly-breakout-history:{market}:{end}'


def completed_source(db, market, end):
    return db.query(PipelineRun).filter(
        PipelineRun.market == market, PipelineRun.scope == 'all', PipelineRun.session_date == end,
        PipelineRun.status.in_(['completed', 'partial']), PipelineRun.completed_at.isnot(None),
    ).order_by(PipelineRun.completed_at.desc()).first()


def needs_history(stock):
    return (stock.history_records_count or 0) < HISTORY_SESSIONS and (stock.history_lookback_days or 0) < HISTORY_DAYS


def schedule_pattern_history(db, now=None, market='US'):
    from app.workflow import create_run
    end = completed_week_session(now, market)
    if db.get(Report, (market,end)) is not None or db.query(PipelineRun).filter_by(active_key=market).first():
        return None
    if db.query(PipelineRun).filter_by(daily_key=history_key(end, market)).first() or completed_source(db, market, end) is None:
        return None
    candidates, _ = recent_candidates(db, end, eligible_stocks(db, market), market)
    pending = [s.id for s in candidates if needs_history(s)]
    if not pending:
        return None
    return create_run(db, scope='retry', days=HISTORY_DAYS, daily_key=history_key(end, market), stock_ids=pending, market=market)


def ensure_weekly_report(db, now=None, market='US'):
    end = completed_week_session(now, market)
    if db.get(Report, (market,end)) is not None:
        return False
    lock_weekly_reports(db, market)
    if db.get(Report, (market,end)) is not None:
        return False
    source = completed_source(db, market, end)
    if source is None or db.query(PipelineRun).filter_by(active_key=market).first():
        return False
    stocks = eligible_stocks(db, market)
    candidates, counts = recent_candidates(db, end, stocks, market)
    if any(needs_history(s) for s in candidates):
        expansion = db.query(PipelineRun).filter_by(daily_key=history_key(end, market)).first()
        if expansion is None or expansion.status not in ('completed','partial'):
            return False
    prices = defaultdict(dict)
    for row in db.query(StockPriceHistory).filter(StockPriceHistory.stock_id.in_([s.id for s in candidates]),
            StockPriceHistory.date>=screening_sessions(end,market)[0], StockPriceHistory.date<=end).all():
        prices[row.stock_id][row.date] = row
    picks = []
    for stock in candidates:
        status, evidence = candidate_evidence(prices[stock.id], end, market)
        counts[status] += 1
        if evidence is not None:
            picks.append(dict(stock_id=stock.id, symbol=stock.symbol, name=stock.name, exchange=stock.exchange,
                              naver_symbol=stock.naver_symbol, **evidence))
    publish_report(db, market, end, source.id, len(stocks), counts, picks)
    return True


def lock_weekly_reports(db, market):
    if db.bind.dialect.name=='postgresql' and not db.execute(text('SELECT pg_try_advisory_xact_lock(:lock)'),
            {'lock': 813452906 if market == 'US' else 813452913}).scalar():
        raise SnapshotBusy('Weekly report generation is already running')


def publish_report(db, market, end, source_id, target_count, counts, picks, **metadata):
    # Preserve the top-ten weekly ranking. Other signals are a separate, unranked history.
    picks.sort(key=lambda item: (not weekly_eligible(item), ranking_key(item)))
    eligible_count = sum(weekly_eligible(item) for item in picks)
    selected_count = min(eligible_count, 10)
    previous_end = calendar(market).date_to_session(str(end-timedelta(days=end.weekday()+3)),direction='previous').date()
    previous = db.get(Report, (market,previous_end))
    old = {(r.stock_id,r.symbol) for r in db.query(Item).filter_by(market=market, week_end=previous_end)
           .filter(Item.rank <= previous.selected_count)} if previous else set()
    report = Report(market=market, week_end=end, week_start=end+timedelta(days=7-end.weekday()),
        published_at=datetime.utcnow(), methodology=METHODOLOGY, source_run_id=source_id,
        previous_week_end=previous_end if previous else None, target_count=target_count,
        evaluated_count=counts['no_breakout']+counts['matched']+counts['no_decline']+counts['already_above'],
        near_count=eligible_count, breakout_count=counts['breakout'], invalid_count=counts['invalid'],
        candidate_count=len(picks), selected_count=selected_count, unverified_count=counts['unverified'],
        insufficient_count=counts['insufficient'], missing_count=counts['missing'], parameters_json=json.dumps({**PARAMETERS, **metadata}))
    db.add(report)
    db.flush()
    for rank, item in enumerate(picks, 1):
        signals = item.pop('signals')
        pattern = item.pop('pattern')
        weekly = 'uncompared' if previous is None or rank > selected_count else ('continuing' if (item['stock_id'],item['symbol']) in old else 'new')
        db.add(Item(market=market, week_end=end, rank=rank, signals_json=json.dumps(signals, ensure_ascii=False),
                    pattern_json=json.dumps(pattern), weekly_status=weekly, **item))
    db.flush()
    return report
