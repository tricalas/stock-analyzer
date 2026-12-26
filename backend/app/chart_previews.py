"""Shared chart data for the stock galleries and frozen weekly reports."""
from bisect import bisect_left
from collections import defaultdict
from datetime import timedelta
import math

from app.backtesting import validate_bars
from app.market_clock import calendar, latest_session
from app.models import Stock, StockPriceHistory as Price
from app.weekly_recommendations import MA_PERIOD, confirmed, screening_sessions

CHART_SESSIONS = 120
LONG_MA = 200
LEAD_IN = 12  # Show the approach to the original closing low.


def chart_days(end, market, start=None):
    if start is not None:
        sessions = calendar(market).sessions
        stop = sessions.searchsorted(str(end), side='right')
        first = min(stop - CHART_SESSIONS, sessions.searchsorted(str(max(sessions[0].date(), min(start, end)))) - LEAD_IN)
        return tuple(d.date() for d in sessions[max(0, first - LONG_MA + 1):stop])
    return screening_sessions(end, market)[-(CHART_SESSIONS + LONG_MA - 1):]


def contiguous_bars(prices, days):
    """Keep the contiguous run of valid exchange sessions ending at the cutoff."""
    bars = []
    for day in reversed(days):
        if day not in prices:
            break
        bar = prices[day]
        try:
            # Stop at a malformed candle or possible split, retaining the
            # usable sessions on the more recent side of the discontinuity.
            validate_bars([bar, bars[-1]] if bars else [bar])
        except (ValueError, TypeError, OverflowError):
            break
        bars.append(bar)
    bars.reverse()
    return bars


def chart_points(prices, days, start=None):
    return visible_chart_points(contiguous_bars(prices, days), start)


def visible_chart_points(bars, start=None):
    """Use the same visible dates and MA warm-up for validated bars in charts and entry scans."""
    if not bars:
        return []
    closes = [bar['close_price'] for bar in bars]
    points = []
    first = len(bars) - CHART_SESSIONS
    if start is not None:
        first = min(first, bisect_left(bars, start, key=lambda b: b['date']) - LEAD_IN)
    for i in range(max(0, first), len(bars)):
        bar = bars[i]
        ma = math.fsum(closes[i+1-MA_PERIOD:i+1]) / MA_PERIOD if i+1 >= MA_PERIOD else None
        long_ma = math.fsum(closes[i+1-LONG_MA:i+1]) / LONG_MA if i+1 >= LONG_MA else None
        points.append(dict(date=bar['date'], open=bar['open_price'], high=bar['high_price'],
                           low=bar['low_price'], close=bar['close_price'], ma90=ma, ma200=long_ma))
    return points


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


def stock_previews(db, ids, as_of, starts=None):
    starts = starts or {}
    stocks = db.query(Stock.id, Stock.symbol, Stock.market, Stock.history_precision_version).filter(
        Stock.id.in_(ids), Stock.market.in_(('US', 'KR'))).all()
    previews = {}
    for market in {s.market for s in stocks}:
        cutoff = latest_session(market=market)[0]
        if as_of:
            if as_of > cutoff or as_of < calendar(market).first_session.date() + timedelta(days=900):
                continue
            cutoff = as_of
        members = [s for s in stocks if s.market == market and
                   (market != 'US' or (s.history_precision_version or 0) >= 1)]
        earliest = min((starts[s.id] for s in members if s.id in starts), default=None)
        days = chart_days(cutoff, market, earliest)
        histories = confirmed_histories(db, [s.id for s in members], market, days[0], cutoff, set(days))
        for stock in members:
            history = histories[stock.id]
            # Historical screeners require that exact session. Live lists may
            # include paused listings, so show the actual last confirmed date.
            end = as_of or max(history, default=cutoff)
            bars = chart_points(history, [d for d in days if d <= end], starts.get(stock.id)) if end in history else []
            previews[stock.id] = dict(symbol=stock.symbol, market=market, chart=bars)
    return previews
