"""Read-only views of frozen weekly picks and confirmed exchange sessions."""
from collections import defaultdict
from datetime import timedelta
import math

from app.backtesting import validate_bars
from app.market_clock import calendar, latest_session
from app.models import StockPriceHistory as Price
from app.weekly_recommendations import MA_PERIOD, confirmed, screening_sessions

CHART_SESSIONS = 120
LONG_MA = 200
HORIZONS = (1, 4, 12)


def target_sessions(week_end, market):
    """Anchor to the report's Friday, even when the report itself closed early."""
    friday = week_end + timedelta(days=4 - week_end.weekday())
    cal = calendar(market)
    return {weeks: cal.date_to_session(str(friday + timedelta(weeks=weeks)), direction='previous').date()
            for weeks in HORIZONS}


def preview(prices, days, item):
    # Preserve the original signal. Don't draw it onto revised or incomplete history.
    bars = []
    for day in reversed(days):
        if day not in prices:
            break
        bars.append(prices[day])
    bars.reverse()
    try:
        validate_bars(bars)
    except (ValueError, TypeError, OverflowError):
        return []
    if not bars or not math.isclose(bars[-1]['close_price'], item['close_price']):
        return []
    closes = [bar['close_price'] for bar in bars]
    points = []
    for i in range(max(0, len(bars) - CHART_SESSIONS), len(bars)):
        bar = bars[i]
        ma = math.fsum(closes[i+1-MA_PERIOD:i+1]) / MA_PERIOD if i+1 >= MA_PERIOD else None
        long_ma = math.fsum(closes[i+1-LONG_MA:i+1]) / LONG_MA if i+1 >= LONG_MA else None
        points.append(dict(date=bar['date'], open=bar['open_price'], high=bar['high_price'],
                           low=bar['low_price'], close=bar['close_price'], ma90=ma, ma200=long_ma))
    pattern = item['pattern']
    hit = next((p for p in points if p['date'].isoformat() == pattern['breakout_date']), None)
    if (not hit or hit['ma90'] is None or not math.isclose(hit['ma90'], pattern['breakout_ma90'])
            or not math.isclose(hit['close'], pattern['breakout_price'])
            or not math.isclose(points[-1]['ma90'], pattern['ma90'])):
        return []
    return points


def performance(prices, week_end, base, days, targets):
    """Measure point returns independently. Drawdown needs the entire daily path."""
    end = days[-1] if days else week_end
    peak = base
    drawdown = 0.0
    complete_path = True
    previous = prices.get(week_end)
    comparable = previous is None or math.isclose(previous['close_price'], base)
    returns = {}
    for day in days:
        bar = prices.get(day)
        if bar is None:
            complete_path = False
            previous = None
            continue
        try:
            # Consistent with the screener's OHLC and possible price split checks.
            validate_bars([previous, bar] if previous else [bar])
        except (ValueError, TypeError, OverflowError):
            comparable = False
        if comparable:
            close = bar['close_price']
            peak = max(peak, close)
            drawdown = min(drawdown, (close / peak - 1) * 100)
            if day in targets.values():
                returns[day] = (close / base - 1) * 100
        previous = bar
    return {
        'returns': [
            dict(weeks=weeks, date=day, percent=returns.get(day),
                 status='pending' if day > end else 'ready' if day in returns else 'missing')
            for weeks, day in targets.items()
        ],
        'through': end,
        'max_drawdown': drawdown if days and comparable and complete_path else None,
        'drawdown_status': ('pending' if not days else 'missing' if not comparable or not complete_path
                            else 'ready' if end == targets[12] else 'tracking'),
    }


def attach_insights(db, market, week_end, items, stock_ids):
    """One bounded history read for the visible stocks with matching identities."""
    if not items:
        return
    cal = calendar(market)
    days = screening_sessions(week_end, market)[-(CHART_SESSIONS + LONG_MA - 1):]
    targets = target_sessions(week_end, market)
    cutoff = max(week_end, min(latest_session(market=market)[0], targets[12]))
    after = [s.date() for s in cal.sessions_in_range(str(week_end), str(cutoff))[1:]]
    valid_days = set(days).union(after)
    histories = confirmed_histories(db, stock_ids, market, days[0], cutoff, valid_days)
    for item in items:
        prices = histories[item['stock_id']]
        item['chart'] = preview(prices, days, item)
        if item['rank'] is not None:
            item['performance'] = performance(prices, week_end, item['close_price'], after, targets)


def confirmed_histories(db, stock_ids, market, start, cutoff, valid_days):
    histories = defaultdict(dict)
    if stock_ids:
        rows = db.query(Price.stock_id, Price.date, Price.open_price, Price.high_price, Price.low_price,
                        Price.close_price, Price.updated_at).filter(
            Price.stock_id.in_(stock_ids), Price.date.between(start, cutoff))
        for row in rows:
            if (row.date in valid_days and confirmed(row, row.date, market)
                    and row.close_price and row.close_price > 0 and math.isfinite(row.close_price)):
                histories[row.stock_id][row.date] = row._mapping
    return histories


def weekly_averages(db, market, reports, rows):
    """Compare ranked picks across weeks using the same close validation as each detail view."""
    if not reports:
        return []
    sessions = calendar(market)
    latest = latest_session(market=market)[0]
    start = min(r.week_end for r in reports)
    cutoff = max(start, min(latest, target_sessions(max(r.week_end for r in reports), market)[12]))
    days = [s.date() for s in sessions.sessions_in_range(str(start), str(cutoff))]
    histories = confirmed_histories(db, {stock.id for _, stock in rows if stock}, market, start, cutoff, set(days))
    grouped = defaultdict(list)
    for item, stock in rows:
        grouped[item.week_end].append((item, stock))
    result = []
    for report in reports:
        end = report.week_end
        targets = target_sessions(end, market)
        after = [day for day in days if end < day <= targets[12]]
        samples = defaultdict(list)
        for item, stock in grouped[end]:
            if stock is None:
                continue
            metrics = performance(histories[stock.id], end, item.close_price, after, targets)
            for r in metrics['returns']:
                if r['status'] == 'ready':
                    samples[r['weeks']].append(r['percent'])
        averages = []
        for weeks, day in targets.items():
            values = samples[weeks]
            averages.append(dict(weeks=weeks, date=day, count=len(values),
                                 percent=math.fsum(values)/len(values) if values else None,
                                 status='ready' if values else 'pending' if day > latest else 'missing'))
        result.append(dict(week_end=end, count=len(grouped[end]), returns=averages))
    return result
