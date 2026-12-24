"""MA90 reclaims that preserve the closing low preceding the original breakout."""
from datetime import date
import math

from app.chart_previews import visible_chart_points
from app.weekly_recommendations import (
    MA_PERIOD, WEEKLY_SESSIONS, breakout_inputs, candidate_evidence,
)

ENTRY_RULE = 'ma90-reclaim-5-ma200-v2'
MAX_ENTRY_DISTANCE = 5


def reclaim_evidence(prices, day, market='US'):
    status, inputs = breakout_inputs(prices, day, market, full_history=True)
    if not inputs:
        return status, None
    bars, distance, current_ma, crosses = inputs
    offset, hit_ma = crosses[0]
    if -offset > WEEKLY_SESSIONS or distance <= 0:
        return 'outside_window', None

    closes = [b['close_price'] for b in bars]
    hit = len(bars) + offset
    start = MA_PERIOD - 1
    sides = [None] * start + [
        closes[i] - math.fsum(closes[i-MA_PERIOD+1:i+1]) / MA_PERIOD
        for i in range(start, len(bars))
    ]
    if any(side < 0 for side in sides[hit+1:]):
        return 'lost_again', None

    # An intervening bounce does not invalidate a later reclaim. Evaluate each
    # possible first cross using only the history available on that date.
    for i in range(hit-2, start, -1):
        if not sides[i-1] < 0 < sides[i]:
            continue
        first_day = bars[i]['date']
        _, first = candidate_evidence(prices, first_day, market)
        if not first or first['latest_signal_date'] != first_day:
            continue
        previous = first['pattern']
        if min(closes[i+1:]) <= previous['low_price']:
            return 'broken_floor', None
        break
    else:
        return 'no_first_cross', None

    # Only displayed closes count. Earlier bars may warm up MA200 but cannot qualify a stock.
    points = visible_chart_points(bars, date.fromisoformat(previous['low_date']))
    last_above = next((p['date'] for p in reversed(points)
                       if p['ma200'] is not None and p['close'] > p['ma200']), None)
    if last_above is None:
        return 'never_above_ma200', None

    # The prior session closed below MA90 by construction. No limit on the
    # time spent below the line or on volatility while the original low holds.
    lost = next(j for j in range(i+1, hit) if sides[j] < 0)
    base = closes[lost:hit]
    breakout = bars[hit]['date']
    pattern = dict(first_breakout_date=str(first_day), lost_date=str(bars[lost]['date']),
                   low_date=previous['low_date'], low_price=previous['low_price'],
                   decline_percent=previous['decline_percent'], base_sessions=len(base),
                   last_above_ma200_date=str(last_above),
                   base_low=min(base), base_low_date=str(bars[lost+base.index(min(base))]['date']),
                   breakout_distance=(closes[hit]/hit_ma-1)*100, breakout_date=str(breakout), breakout_ma90=hit_ma,
                   ma90=current_ma, sessions_since_breakout=-offset-1)
    turnover = [b['close_price'] * b['volume'] for b in bars[-20:]]
    if not all(math.isfinite(v) for v in turnover):
        return 'invalid', None
    return 'matched', dict(close_price=closes[-1], ma90_distance=distance, pattern=pattern,
                           latest_signal_date=breakout, average_turnover=math.fsum(turnover)/20)
