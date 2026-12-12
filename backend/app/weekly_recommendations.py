"""Publish once after the final session of a US trading week. GET never generates reports."""
from collections import defaultdict
from datetime import timedelta, datetime
import json
import math
import statistics
from sqlalchemy import text
from app.models import (Stock, StockPriceHistory, PipelineRun, Ma20090Snapshot, Ma20090SnapshotItem,
                        WeeklyRecommendation, WeeklyRecommendationItem)
from app.market_clock import latest_session, calendar
from app.freshness import session_close
from app.ma90_snapshots import evaluate_screen, SnapshotBusy
from app.backtesting import entry_signals, validate_bars

METHODOLOGY = 'joint-ma-confirmed-buy-v1'
STRATEGIES = {
    'golden_cross': '20/60일 골든크로스',
    'ma_breakout_up': '90일선 상향 돌파',
    'descending_trendline_breakout': '하락 추세선 돌파',
}


def completed_week_session(now=None):
    day = latest_session(now)[0]
    friday = day + timedelta(days=4-day.weekday())
    end = calendar().date_to_session(str(friday), direction='previous').date()
    if day < end:
        end = calendar().date_to_session(str(friday-timedelta(days=7)), direction='previous').date()
    return end


def screening_sessions(day):
    # Exactly 205 observations, including five prior sessions for crossover warm-up.
    return tuple(s.date() for s in calendar().sessions_in_range(str(day-timedelta(days=500)), str(day))[-205:])


def candidate_evidence(prices, day):
    """Only bars dated on/before the cut-off enter indicators; no mutable saved signals."""
    days = screening_sessions(day)
    rows = [prices.get(d) for d in days]
    if len(days) != 205 or any(r is None or r.updated_at is None or r.updated_at < session_close(d)
                               for d,r in zip(days,rows)):
        return None
    bars = [{k:getattr(row,k) for k in ('date','open_price','high_price','low_price','close_price','volume')} for row in rows]
    try:
        validate_bars(bars)
        if any(b['volume'] is None or not math.isfinite(b['volume']) or b['volume'] <= 0 for b in bars[-20:]):
            return None
    except (ValueError,TypeError,OverflowError):
        return None
    status, proximity = evaluate_screen(prices,day,200)
    if status != 'valid' or not proximity['matched']:
        return None
    signals = []
    for strategy,label in STRATEGIES.items():
        mask = entry_signals(bars,strategy,ma_period=90)
        hits = [i for i in range(len(bars)-5,len(bars)) if mask[i]]
        if hits:
            i = hits[-1]  # Repeated observations of the same rule count once.
            signals.append(dict(strategy=strategy,label=label,date=bars[i]['date'].isoformat(),price=bars[i]['close_price']))
    returns = [(b['close_price']/a['close_price']-1)*100 for a,b in zip(bars[-21:-1],bars[-20:])]
    turnover = [b['close_price']*b['volume'] for b in bars[-20:]]
    if not all(math.isfinite(v) for v in returns+turnover):
        return None
    return dict(close_price=proximity['close'],ma200_distance=proximity['distance'],ma90_distance=proximity['distance90'],
                signals=signals,signal_count=len(signals),latest_signal_date=max((s['date'] for s in signals),default=None),
                average_turnover=math.fsum(turnover)/20,
                daily_volatility=statistics.stdev(returns))


def ranking_key(item):
    return (-item['signal_count'], -item['latest_signal_date'].toordinal(), -item['average_turnover'], item['symbol'])


def ensure_weekly_report(db, now=None):
    """Caller commits. A published report is immutable, including after later price repairs."""
    end = completed_week_session(now)
    if db.get(WeeklyRecommendation,end) is not None:
        return False
    if db.bind.dialect.name == 'postgresql' and not db.execute(text('SELECT pg_try_advisory_xact_lock(813452906)')).scalar():
        raise SnapshotBusy('Weekly report generation is already running')
    if db.get(WeeklyRecommendation,end) is not None:
        return False
    source = db.query(PipelineRun).filter(PipelineRun.session_date==end,PipelineRun.status.in_(['completed','partial']),
        PipelineRun.completed_at!=None).order_by(PipelineRun.completed_at.desc()).first()
    snapshot = db.get(Ma20090Snapshot,end)
    if source is None or snapshot is None or snapshot.source_run_id != source.id:
        return False
    if db.query(PipelineRun).filter(PipelineRun.active_key=='US',PipelineRun.session_date==end).first():
        return False
    items = db.query(Ma20090SnapshotItem,Stock).join(Stock,Stock.id==Ma20090SnapshotItem.stock_id).filter(
        Ma20090SnapshotItem.session_date==end,Stock.symbol==Ma20090SnapshotItem.symbol,Stock.market=='US',
        Stock.is_active==True,Stock.history_precision_version>=1,~Stock.recovery_issue.has(status='reviewed')).all()
    prices = defaultdict(dict)
    for row in db.query(StockPriceHistory).filter(StockPriceHistory.stock_id.in_([s.id for _,s in items]),
        StockPriceHistory.date>=screening_sessions(end)[0],StockPriceHistory.date<=end).all():
        prices[row.stock_id][row.date] = row
    candidates = []
    invalid = snapshot.matched_count-len(items)
    for frozen,stock in items:
        evidence = candidate_evidence(prices[stock.id],end)
        if evidence is None:
            invalid += 1
            continue
        if not evidence['signals']:
            continue
        evidence['latest_signal_date'] = datetime.fromisoformat(evidence['latest_signal_date']).date()
        candidates.append(dict(stock_id=stock.id,symbol=frozen.symbol,name=frozen.name,exchange=frozen.exchange,
            naver_symbol=frozen.naver_symbol,**evidence))
    candidates.sort(key=ranking_key)
    previous_end = calendar().date_to_session(str(end-timedelta(days=end.weekday()+3)),direction='previous').date()
    previous = db.get(WeeklyRecommendation,previous_end)
    old = {(r.stock_id,r.symbol) for r in db.query(WeeklyRecommendationItem).filter_by(week_end=previous_end)} if previous else set()
    selected = candidates[:10]
    report = WeeklyRecommendation(week_end=end,week_start=end+timedelta(days=7-end.weekday()),
        published_at=datetime.utcnow(),methodology=METHODOLOGY,source_run_id=source.id,
        previous_week_end=previous_end if previous else None,target_count=snapshot.target_count,
        evaluated_count=snapshot.evaluated_count,proximity_count=snapshot.matched_count,invalid_count=invalid,
        candidate_count=len(candidates),selected_count=len(selected),unverified_count=snapshot.unverified_count,
        insufficient_count=snapshot.insufficient_count,missing_count=snapshot.missing_count)
    db.add(report);db.flush()
    for rank,item in enumerate(selected,1):
        signals = item.pop('signals')
        weekly = 'uncompared' if previous is None else ('continuing' if (item['stock_id'],item['symbol']) in old else 'new')
        db.add(WeeklyRecommendationItem(week_end=end,rank=rank,signals_json=json.dumps(signals,ensure_ascii=False),weekly_status=weekly,**item))
    db.flush()
    return True
