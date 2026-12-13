"""Causal decline/recovery/consolidation evidence, frozen once for each closed market week."""
from collections import defaultdict
from datetime import timedelta, datetime
from functools import lru_cache
import json
import math
import statistics
from sqlalchemy import text
from app.models import Stock, StockPriceHistory, PipelineRun, WeeklyPatternReport, WeeklyPatternItem, KoreanWeeklyPatternReport, KoreanWeeklyPatternItem
from app.market_clock import latest_session, calendar
from app.freshness import session_close
from app.ma90_snapshots import SnapshotBusy
from app.backtesting import entry_signals, validate_bars

METHODOLOGY = 'decline-recovery-consolidation-v2'
PATTERN_SESSIONS = 252
HISTORY_SESSIONS = PATTERN_SESSIONS+199
HISTORY_DAYS = 730
EPS = 1e-9
PARAMETERS = dict(pattern_sessions=252, history_sessions=451, decline_percent=30, rebound_percent=20,
    above_ma200_sessions=20, consolidation_sessions=10, near_ma90_percent=3, near_ma90_sessions=8,
    range_percent=8, drift_percent=3, signal_sessions=5, signal_required=True)
STRATEGIES = {'golden_cross':'20/60일 골든크로스','ma_breakout_up':'90일선 상향 돌파',
              'descending_trendline_breakout':'하락 추세선 돌파'}


def report_models(market):
    return {'US': (WeeklyPatternReport, WeeklyPatternItem),
            'KR': (KoreanWeeklyPatternReport, KoreanWeeklyPatternItem)}[market]


def completed_week_session(now=None, market='US'):
    day = latest_session(now, market=market)[0]
    friday = day+timedelta(days=4-day.weekday())
    end = calendar(market).date_to_session(str(friday),direction='previous').date()
    if day < end:
        end = calendar(market).date_to_session(str(friday-timedelta(days=7)),direction='previous').date()
    return end


@lru_cache(maxsize=64)
def screening_sessions(day, market='US'):
    return tuple(s.date() for s in calendar(market).sessions_in_range(str(day-timedelta(days=900)),str(day))[-HISTORY_SESSIONS:])


def confirmed_rows(prices,days, market='US'):
    rows = [prices.get(d) for d in days]
    if any(r is None or r.updated_at is None or r.updated_at < session_close(d, market) for d,r in zip(days,rows)):
        return 'missing',None
    if any(r.close_price is None or not math.isfinite(r.close_price) or r.close_price <= 0 for r in rows):
        return 'invalid',None
    return 'valid',rows


def consolidation(closes):
    """99 consecutive closes supply each of the final ten contemporaneous MA90 values."""
    if len(closes)<99:return None
    values=closes[-99:]
    means=[math.fsum(values[i-89:i+1])/90 for i in range(89,99)]
    distances=[(c/m-1)*100 for c,m in zip(values[-10:],means)]
    width=(max(values[-10:])/min(values[-10:])-1)*100
    drift=(values[-1]/values[-10]-1)*100
    near=sum(abs(d)<=3+EPS for d in distances)
    if abs(distances[-1])>3+EPS or near<8 or width>8+EPS or abs(drift)>3+EPS:return None
    return dict(near_sessions=near,ma90_distance=distances[-1],range_percent=width,drift_percent=drift)


def pattern_evidence(prices,day, market='US'):
    days=screening_sessions(day, market)
    if len(days)!=HISTORY_SESSIONS or not prices or min(prices)>days[0]:return 'insufficient',None
    status,rows=confirmed_rows(prices,days,market)
    if status!='valid':return status,None
    closes=[r.close_price for r in rows]
    sideways=consolidation(closes)
    if sideways is None:return 'not_sideways',None
    means={i:math.fsum(closes[i-199:i+1])/200 for i in range(199,len(closes))}
    start=len(closes)-10
    # Prefer the latest eligible bottom; all anchors and moving averages are causal.
    for low in range(start-21,199,-1):
        peak=max(range(199,low),key=lambda i:closes[i])
        decline=(closes[low]/closes[peak]-1)*100
        rebound=(closes[-1]/closes[low]-1)*100
        if decline>-30+EPS or rebound<20-EPS or closes[low]>=means[low]:continue
        if closes[low]>min(closes[peak:])+EPS:continue
        streak=0
        for i in range(low+1,start):
            streak=streak+1 if closes[i]>means[i] else 0
            if streak<20:continue
            pullback_peak=max(range(i,start),key=lambda j:closes[j])
            if closes[pullback_peak]<=closes[-1]+EPS:continue
            return 'matched',dict(peak_date=str(days[peak]),peak_price=closes[peak],
                low_date=str(days[low]),low_price=closes[low],low_ma200=means[low],
                decline_percent=decline,rebound_percent=rebound,
                recovery_start=str(days[i-19]),recovery_end=str(days[i]),above_ma200_sessions=20,
                pullback_peak_date=str(days[pullback_peak]),pullback_peak_price=closes[pullback_peak],
                pullback_percent=(closes[-1]/closes[pullback_peak]-1)*100,
                consolidation_start=str(days[start]),consolidation_end=str(days[-1]),
                ma200_distance=(closes[-1]/means[len(closes)-1]-1)*100,**sideways)
    return 'no_pattern',None


def candidate_evidence(prices,day, market='US'):
    status,pattern=pattern_evidence(prices,day,market)
    if status!='matched':return status,None
    days=screening_sessions(day, market)
    bars=[{k:getattr(prices[d],k) for k in ('date','open_price','high_price','low_price','close_price','volume')} for d in days]
    try:
        validate_bars(bars)
        if any(b['volume'] is None or not math.isfinite(b['volume']) or b['volume']<=0 for b in bars[-20:]):return 'invalid',None
    except (ValueError,TypeError,OverflowError):return 'invalid',None
    signals=[]
    signal_bars=bars[-205:]
    for strategy,label in STRATEGIES.items():
        mask=entry_signals(signal_bars,strategy,ma_period=90)
        hits=[i for i in range(200,205) if mask[i]]
        if hits:
            i=hits[-1]
            signals.append(dict(strategy=strategy,label=label,date=str(signal_bars[i]['date']),price=signal_bars[i]['close_price']))
    returns=[(b['close_price']/a['close_price']-1)*100 for a,b in zip(bars[-21:-1],bars[-20:])]
    turnover=[b['close_price']*b['volume'] for b in bars[-20:]]
    if not all(math.isfinite(v) for v in returns+turnover):return 'invalid',None
    return 'matched',dict(close_price=bars[-1]['close_price'],ma200_distance=pattern['ma200_distance'],
        ma90_distance=pattern['ma90_distance'],pattern=pattern,signals=signals,signal_count=len(signals),
        latest_signal_date=max((s['date'] for s in signals),default=None),
        average_turnover=math.fsum(turnover)/20,daily_volatility=statistics.stdev(returns))


def ranking_key(item):
    return (-item['signal_count'],-item['latest_signal_date'].toordinal(),-item['average_turnover'],item['symbol'])


def eligible_stocks(db, market='US'):
    return db.query(Stock).filter(Stock.market==market,Stock.is_active==True,Stock.collection_rank!=None,
        ~Stock.recovery_issue.has(status='reviewed')).order_by(Stock.id).all()


def recent_candidates(db,end,stocks, market='US'):
    """Cheap 99-session prefilter; current proximity to MA200 is not a requirement."""
    days=screening_sessions(end, market)[-99:]
    prices=defaultdict(dict)
    for row in db.query(StockPriceHistory.stock_id,StockPriceHistory.date,StockPriceHistory.close_price,
            StockPriceHistory.updated_at).filter(StockPriceHistory.stock_id.in_([s.id for s in stocks]),
            StockPriceHistory.date>=days[0],StockPriceHistory.date<=end).yield_per(5000):
        prices[row.stock_id][row.date]=row
    result=[]
    for stock in stocks:
        if (stock.history_precision_version or 0)<1:continue
        status,rows=confirmed_rows(prices[stock.id],days,market)
        if status=='valid' and consolidation([r.close_price for r in rows]) is not None:result.append(stock)
    return result


def history_key(end, market='US'):
    prefix = 'weekly-pattern-history:' if market == 'US' else 'weekly-pattern-history:KR:'
    return prefix + str(end)


def completed_source(db, market, end):
    return db.query(PipelineRun).filter(
        PipelineRun.market == market, PipelineRun.scope == 'all', PipelineRun.session_date == end,
        PipelineRun.status.in_(['completed', 'partial']), PipelineRun.completed_at.isnot(None),
    ).order_by(PipelineRun.completed_at.desc()).first()


def schedule_pattern_history(db,now=None, market='US'):
    from app.workflow import create_run
    Report, _ = report_models(market)
    end=completed_week_session(now, market)
    if db.get(Report,end) is not None or db.query(PipelineRun).filter_by(active_key=market).first():return None
    if db.query(PipelineRun).filter_by(daily_key=history_key(end, market)).first():return None
    if completed_source(db, market, end) is None:return None
    candidates=recent_candidates(db,end,eligible_stocks(db, market), market)
    pending=[s.id for s in candidates if (s.history_records_count or 0)<HISTORY_SESSIONS and (s.history_lookback_days or 0)<HISTORY_DAYS]
    if not pending:return None
    return create_run(db,scope='retry',days=HISTORY_DAYS,daily_key=history_key(end, market),stock_ids=pending, market=market)


def ensure_weekly_report(db,now=None, market='US'):
    Report, Item = report_models(market)
    end=completed_week_session(now, market)
    if db.get(Report,end) is not None:return False
    if db.bind.dialect.name=='postgresql' and not db.execute(text('SELECT pg_try_advisory_xact_lock(:lock)'), {'lock': 813452906 if market == 'US' else 813452913}).scalar():
        raise SnapshotBusy('Weekly report generation is already running')
    if db.get(Report,end) is not None:return False
    source=completed_source(db, market, end)
    if source is None or db.query(PipelineRun).filter_by(active_key=market).first():return False
    stocks=eligible_stocks(db, market)
    candidates=recent_candidates(db,end,stocks,market)
    expansion=db.query(PipelineRun).filter_by(daily_key=history_key(end, market)).first()
    if any((s.history_records_count or 0)<HISTORY_SESSIONS and (s.history_lookback_days or 0)<HISTORY_DAYS for s in candidates):
        if expansion is None or expansion.status not in ('completed','partial'):return False
    prices=defaultdict(dict)
    for row in db.query(StockPriceHistory).filter(StockPriceHistory.stock_id.in_([s.id for s in candidates]),
            StockPriceHistory.date>=screening_sessions(end, market)[0],StockPriceHistory.date<=end).all():
        prices[row.stock_id][row.date]=row
    counts=dict(insufficient=0,missing=0,invalid=0,matched=0,no_pattern=0,not_sideways=0)
    picks=[]
    for stock in candidates:
        status,evidence=candidate_evidence(prices[stock.id],end,market)
        counts[status]+=1
        if evidence is None or not evidence['signals']:continue
        evidence['latest_signal_date']=datetime.fromisoformat(evidence['latest_signal_date']).date()
        picks.append(dict(stock_id=stock.id,symbol=stock.symbol,name=stock.name,exchange=stock.exchange,
                          naver_symbol=stock.naver_symbol,**evidence))
    picks.sort(key=ranking_key)
    previous_end=calendar(market).date_to_session(str(end-timedelta(days=end.weekday()+3)),direction='previous').date()
    previous=db.get(Report,previous_end)
    old={(r.stock_id,r.symbol) for r in db.query(Item).filter_by(week_end=previous_end)} if previous else set()
    selected=picks[:10]
    report=Report(week_end=end,week_start=end+timedelta(days=7-end.weekday()),
        published_at=datetime.utcnow(),methodology=METHODOLOGY,source_run_id=source.id,
        previous_week_end=previous_end if previous else None,target_count=len(stocks),
        evaluated_count=len(candidates)-counts['insufficient']-counts['missing']-counts['invalid'],
        sideways_count=len(candidates),pattern_count=counts['matched'],invalid_count=counts['invalid'],
        candidate_count=len(picks),selected_count=len(selected),
        unverified_count=sum((s.history_precision_version or 0)<1 for s in stocks),
        insufficient_count=counts['insufficient'],missing_count=counts['missing'],parameters_json=json.dumps(PARAMETERS))
    db.add(report);db.flush()
    for rank,item in enumerate(selected,1):
        signals=item.pop('signals');pattern=item.pop('pattern')
        weekly='uncompared' if previous is None else ('continuing' if (item['stock_id'],item['symbol']) in old else 'new')
        db.add(Item(week_end=end,rank=rank,signals_json=json.dumps(signals,ensure_ascii=False),
            pattern_json=json.dumps(pattern,ensure_ascii=False),weekly_status=weekly,**item))
    db.flush()
    return True
