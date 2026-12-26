"""Close-based strategy A. Only confirmed fills change a personal account."""
from collections import defaultdict
import math

from app.cache import get_cache, set_cache
from app.market_clock import calendar
from app.models import StockPriceHistory as Bar, StockTag, StockTagAssignment, TradePosition
from app.trade_indices import market_trends
from app.ma90_reclaim import ENTRY_RULE, MAX_ENTRY_DISTANCE, reclaim_evidence
from app.weekly_recommendations import (
    completed_source, confirmed, eligible_stocks, ranking_key,
    recent_candidates,
)

CAPITAL = 100_000_000
LIMIT = 30_000_000
FX = {'US': 1400, 'KR': 1}
FEE = .001


def instrument(stock):
    return dict(id=stock.id, symbol=stock.symbol, name=stock.name, market=stock.market,
                exchange=stock.exchange, naver_symbol=stock.naver_symbol)


def screen(db, market, day):
    # Only share the market scan. Personal exclusions, positions and budgets are never cached.
    source = completed_source(db, market, day)
    if not source:
        return None
    key = f'trade-a:{ENTRY_RULE}:{market}:{day}:{source.id}'
    cached = get_cache(key)
    if cached is not None:
        return cached
    stocks, counts = recent_candidates(db, day, eligible_stocks(db, market), market)
    prices = defaultdict(dict)
    if stocks:
        for row in db.query(Bar).filter(Bar.stock_id.in_([s.id for s in stocks]),
                Bar.date <= day):
            prices[row.stock_id][row.date] = row
    items = []
    for stock in stocks:
        _, item = reclaim_evidence(prices[stock.id], day, market)
        if item:
            items.append({**instrument(stock), **item})
    items.sort(key=ranking_key)
    picks = [dict(**{k: v for k, v in item.items() if k != 'latest_signal_date'},
                  breakout=item['pattern']['breakout_date']) for item in items]
    result = dict(picks=picks, missing=counts['missing'] + counts['unverified'] + counts['invalid'])
    set_cache(key, result, ttl=300)
    return result


def ledger(db, user, market):
    return db.query(TradePosition).filter_by(user_id=user.id, market=market).order_by(TradePosition.bought).all()


def trade_cash(t, market):
    net = 1 - FEE - (.002 if market == 'KR' else 0)
    partial = t.quantity // 2 if t.partial else 0
    proceeds = partial * (t.partial_price or 0) + (t.quantity-partial) * (t.close_price or 0)
    return (proceeds * net - t.price * t.quantity * (1 + FEE)) * FX[market]


def cash_balance(trades, market):
    return CAPITAL + math.fsum(trade_cash(t, market) for t in trades)


def sessions(first, last, market):
    if last < first:
        return []
    return [d.date() for d in calendar(market).sessions_in_range(str(first), str(last))]


def buy_limit(trades, day, market, planned_exits=0):
    if len([t for t in trades if t.bought.replace(day=1) == day.replace(day=1)]) >= 2:
        return '이번 달 매수 한도 2회를 모두 사용했습니다.'
    if trades and len(sessions(trades[-1].bought, day, market)) <= 10:
        return '직전 매수일부터 10거래일 간격을 둡니다.'
    if sum(not t.closed for t in trades) - planned_exits >= 3:
        return '최대 3종목을 보유 중입니다. 전량 매도를 기록하면 다시 확인합니다.'
    return None


def exit_signal(t, days, closes):
    # Replay missed closes so a rebound cannot erase an unconfirmed stop or day-20 exit.
    pending = None
    for n, day in enumerate(days, 1):
        price = closes.get(day)
        if price is not None and price <= t.price * .95 + 1e-9:
            return dict(reason='−5% 손절', date=day, quantity=t.remaining)
        if n == 20 and not t.partial and price is not None:
            if price + 1e-9 < t.price * 1.2:
                return dict(reason='20거래일 만기 · +20% 미만', date=day, quantity=t.remaining)
            if t.quantity >= 2:
                pending = dict(reason='20거래일째 +20% 달성 · 절반 익절', date=day, quantity=t.quantity // 2)
        if n == 60:
            return dict(reason='60거래일 만기', date=day, quantity=t.remaining)
    return pending


def holding(db, trade, day):
    days = sessions(trade.bought, day, trade.market)
    bars = db.query(Bar).filter(Bar.stock_id == trade.stock_id, Bar.date.between(trade.bought, day))
    closes = {b.date: b.close_price for b in bars if b.close_price and math.isfinite(b.close_price)
              and b.close_price > 0 and confirmed(b, b.date, trade.market)}
    return dict(**instrument(trade.stock), position_id=trade.id, bought=trade.bought, price=trade.price,
                quantity=trade.remaining, partial=trade.partial, age=len(days), close=closes.get(day),
                missing=sum(d not in closes for d in days), sell=exit_signal(trade, days, closes))


def visible_reclaims(db, user, scan, trades):
    if not scan:
        return []
    excluded = {sid for sid, in db.query(StockTagAssignment.stock_id).join(StockTag, StockTag.id == StockTagAssignment.tag_id)
                .filter(StockTagAssignment.user_token == user.user_token, StockTag.name.in_(['dislike', 'error', 'delete']))}
    held = {t.stock_id for t in trades if not t.closed}
    seen = {(t.stock_id, str(t.breakout)) for t in trades}
    excluded.update(held)
    return [item for item in scan['picks'] if item['id'] not in excluded
            and (item['id'], item['breakout']) not in seen]


def choose(items, trends, market, budget):
    allowed = {code for code, trend in trends.items() if trend and not trend['blocked']}
    if not allowed:
        return None, ('지수 종가를 확인하지 못해 매수를 보류합니다.' if None in trends.values()
                      else '지수 하락 추세로 신규 매수를 쉽니다.')
    for item in items:
        if item['pattern']['sessions_since_breakout'] != 0:
            continue
        if not 0 < item['ma90_distance'] <= MAX_ENTRY_DISTANCE + 1e-9:
            continue
        if market == 'KR' and item['exchange'] not in allowed:
            continue
        quantity = int(budget / (item['close_price'] * FX[market] * (1 + FEE)))
        if quantity > 0:
            return dict(**item, quantity=quantity), None
    return None, '오늘 90일선을 재돌파한 종목 중 매수 조건에 맞는 종목이 없습니다.'


def dashboard(db, user, market, day, now, *, trades=None):
    cal = calendar(market)
    target = cal.next_session(str(day)).date()
    opened = now >= cal.session_open(str(target)).to_pydatetime()
    if trades is None:
        trades = ledger(db, user, market)
    holdings = [holding(db, t, day) for t in trades if not t.closed]
    cash = cash_balance(trades, market)
    budget = max(0, min(LIMIT, cash))
    trends = market_trends(market, day)
    # Show a replacement alongside a scheduled full exit, but a fill may only
    # be recorded after the sale frees the slot and actual proceeds are known.
    full_exits = sum(1 for h in holdings if h['sell'] and h['sell']['quantity'] == h['quantity'])
    reason = buy_limit(trades, target, market, full_exits)
    scan = screen(db, market, day)
    items = visible_reclaims(db, user, scan, trades)
    buy = None
    if not reason and scan is None:
        reason = '장 마감 시세 수집을 기다리고 있습니다.'
    if not reason:
        buy, reason = choose(items, trends, market, budget)
    watch = [item for item in items if not buy or item['id'] != buy['id']]
    return dict(market=market, day=day, target=target, last_open=target if opened else day,
                cash=round(cash), budget=budget, fx=FX[market], fee=FEE, trends=trends,
                buy=buy, watch=watch, reason=reason, missing=scan['missing'] if scan else 0, holdings=holdings,
                month_count=sum(t.bought.replace(day=1) == target.replace(day=1) for t in trades),
                history=[dict(position_id=t.id, stock_id=t.stock_id, symbol=t.stock.symbol, bought=t.bought, quantity=t.quantity,
                              price=t.price, partial=t.partial, partial_price=t.partial_price, closed=t.closed,
                              close_price=t.close_price) for t in reversed(trades)])
