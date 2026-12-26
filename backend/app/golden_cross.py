"""MA90/MA200 crossings on confirmed daily bars and a flat-close scenario."""
from math import fsum, isclose

from app.cache import get_cache, set_cache
from app.chart_previews import LONG_MA, MA_PERIOD, confirmed_histories, contiguous_bars
from app.market_clock import calendar
from app.models import Stock, RecoveryIssue

WINDOW = 5


def crossing(closes):
    """Return the most recent actual cross, otherwise the first projected one.

    Offsets count trading sessions from the last close. Do not use rounded
    display values for comparisons or append hypothetical bars to the chart.
    """
    if len(closes) < LONG_MA:
        return None
    prices = closes[-(LONG_MA + WINDOW):]

    def averages(end):
        return (fsum(prices[end-MA_PERIOD:end]) / MA_PERIOD,
                fsum(prices[end-LONG_MA:end]) / LONG_MA)

    def above(pair):
        short, long = pair
        return short > long and not isclose(short, long, rel_tol=1e-12)

    today = len(prices)
    ma90, ma200 = averages(today)
    current = dict(ma90=ma90, ma200=ma200, gap_pct=(ma90 / ma200 - 1) * 100)
    for end in range(today, LONG_MA, -1):
        if above(averages(end)) and not above(averages(end - 1)):
            return dict(**current, kind='confirmed', offset=end - today)
    if not above((ma90, ma200)):
        for offset in range(1, WINDOW + 1):
            prices.append(prices[-1])
            if above(averages(today + offset)):
                return dict(**current, kind='projected', offset=offset)
    return None


def scan(db, market, day):
    # Only the market scan is shared. Personal exclusions are applied on read.
    key = f'golden-cross:90-200:v1:{market}:{day}'
    cached = get_cache(key)
    if cached is not None:
        return cached
    sessions = calendar(market).sessions
    today = sessions.get_loc(str(day))
    days = [s.date() for s in sessions[today-LONG_MA-WINDOW+1:today+1]]
    valid_days = set(days)
    stocks = db.query(Stock).filter(
        Stock.market == market, Stock.is_active == True, Stock.collection_rank.isnot(None),
        ~Stock.recovery_issue.has(RecoveryIssue.status == 'reviewed')
    ).order_by(Stock.market_cap.desc().nullslast(), Stock.id).all()
    items = []
    evaluated = 0
    for start in range(0, len(stocks), 100):
        batch = stocks[start:start+100]
        histories = confirmed_histories(db, [s.id for s in batch], market, days[0], day, valid_days)
        for stock in batch:
            if market == 'US' and (stock.history_precision_version or 0) < 1:
                continue
            bars = contiguous_bars(histories[stock.id], days)
            if len(bars) < LONG_MA:
                continue
            evaluated += 1
            signal = crossing([bar['close_price'] for bar in bars])
            if signal:
                event_day = sessions[today + signal['offset']].date()
                items.append(dict(id=stock.id, symbol=stock.symbol, name=stock.name, market=market,
                                  exchange=stock.exchange, naver_symbol=stock.naver_symbol,
                                  event_date=event_day.isoformat(), **signal))
    items.sort(key=lambda item: (item['kind'] == 'projected', abs(item['offset'])))
    result = dict(market=market, session_date=day.isoformat(), target_count=len(stocks),
                  evaluated_count=evaluated, items=items)
    set_cache(key, result, ttl=300)
    return result
