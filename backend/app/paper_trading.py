"""Strategy A paper ledger. The scheduler is the sole writer. No broker integration."""
from datetime import date, datetime, timezone
import logging
import math
from urllib.parse import quote

from fastapi.encoders import jsonable_encoder
import requests

from app.cache import get_cache, set_cache
from app.market_clock import calendar, latest_session
from app.ma90_reclaim import ENTRY_RULE
from app.models import PaperPosition, PaperSession, StockPriceHistory, User
from app.trading import (CAPITAL, FX, FEE, LIMIT, buy_limit, cash_balance, dashboard, holding,
                         trade_cash)
from app.weekly_recommendations import completed_source, confirmed

log = logging.getLogger(__name__)


def valid_price(price):
    return price is not None and math.isfinite(price) and price > 0


def opening_price(db, item, target):
    """Use precisely the requested regular session's open, never another session or last trade."""
    market = item['market']
    bar = db.query(StockPriceHistory).filter_by(stock_id=item['id'], date=target).first()
    if bar and confirmed(bar, target, market) and valid_price(bar.open_price) and (bar.volume or 0) > 0:
        return bar.open_price
    symbol = item['symbol']
    if market == 'US':
        symbol = item['naver_symbol'] or (symbol + '.O' if item['exchange'] in ('NASDAQ', 'NAS') else symbol)
    key = f'paper-open:{market}:{symbol}:{target}'
    cached = get_cache(key)
    if cached is not None:
        return cached or None
    host = 'https://api.stock.naver.com' if market == 'US' else 'https://m.stock.naver.com/api'
    price = None
    try:
        result = requests.get(f"{host}/stock/{quote(symbol, safe='')}/price",
                              params={'pageSize': 5, 'page': 1},
                              headers={'User-Agent': 'Mozilla/5.0'}, timeout=4)
        result.raise_for_status()
        for row in result.json():
            if row['localTradedAt'][:10] != str(target):
                continue
            value = float(str(row['openPrice']).replace(',', ''))
            # Naver's US daily feed omits volume. Reject explicit zero volume.
            volume = row.get('accumulatedTradingVolume')
            traded = market == 'US' if volume is None else valid_price(float(str(volume).replace(',', '')))
            if valid_price(value) and traded:
                price = value
            break
    except (requests.RequestException, TypeError, ValueError, KeyError):
        log.warning('Waiting for %s %s opening price on %s', market, symbol, target)
    set_cache(key, price or 0, ttl=3600 if price else 45)
    return price


def positions(db, user_id, market):
    return db.query(PaperPosition).filter_by(user_id=user_id, market=market).order_by(PaperPosition.bought).all()


def latest_plan(db, user_id, market):
    return db.query(PaperSession).filter_by(user_id=user_id, market=market).order_by(PaperSession.day.desc()).first()


def freeze(db, user, market, day, now, *, pending=None):
    # A scheduler outage can leave a hole in daily collection. Wait for the current
    # batch, but never strand a portfolio behind a skipped batch on a previous day.
    source = completed_source(db, market, day)
    if not source and day >= latest_session(now, market)[0]:
        return None
    view = dashboard(db, user, market, day, now, trades=positions(db, user.id, market))
    # Retry lagging sources until the execution session starts. Never block an exit on an index.
    if view['last_open'] != view['target'] and (None in view['trends'].values()
            or any(h['close'] is None for h in view['holdings'])):
        return None
    plan = {key: view[key] for key in ('buy', 'watch', 'reason', 'trends', 'missing')}
    plan['entry_rule'] = ENTRY_RULE
    if not source:
        plan.update(buy=None, reason='해당 거래일의 수집 기록이 없어 신규 매수를 건너뛰었습니다.')
    plan['sells'] = [h for h in view['holdings'] if h['sell']]
    if pending is None:
        row = PaperSession(user_id=user.id, market=market, day=day, target=view['target'],
                           plan=jsonable_encoder(plan))
        db.add(row)
    else:
        # Upgrade only unexecuted entry plans. Keep all scheduled sales intact.
        row = pending
        plan['sells'] = row.plan['sells']
        if 'reset_on' in row.plan:
            plan['reset_on'] = row.plan['reset_on']
        row.plan = jsonable_encoder(plan)
    db.flush()
    return row


def execute(db, row, now):
    market, target = row.market, row.target
    if row.outcome is not None or now < calendar(market).session_open(str(target)).to_pydatetime():
        return
    buy, sells = row.plan['buy'], row.plan['sells']
    orders = sells + ([buy] if buy else [])
    prices = {item['id']: opening_price(db, item, target) for item in orders}
    if (None in prices.values() and target >= latest_session(now, market)[0]
            and not completed_source(db, market, target)):
        return  # The next tick retries. Never use the close as a fill price.
    trades = positions(db, row.user_id, market)
    owned = {t.id: t for t in trades if not t.closed}
    fills, skipped = [], []
    for item in sells:
        t = owned[item['position_id']]
        price = prices[item['id']]
        if price is None:
            skipped.append(item['symbol'] + ' 매도 시가 미확인')
            continue
        signal = item['sell']
        qty = signal['quantity']
        if qty == t.remaining:
            t.closed, t.close_price, t.close_reason = target, price, signal['reason']
        elif not t.partial and qty == t.quantity // 2 and qty > 0:
            t.partial, t.partial_price = target, price
        else:
            raise ValueError('Invalid paper exit quantity')
        fills.append(dict(symbol=item['symbol'], side='매도', price=price, quantity=qty, reason=signal['reason']))
    # Recompute sizing from actual simulated proceeds and the OPEN, never from the signal close.
    if buy:
        price = prices[buy['id']]
        available = min(LIMIT, cash_balance(trades, market))
        qty = int(available / (price * FX[market] * (1 + FEE))) if price else 0
        if not price:
            skipped.append(buy['symbol'] + ' 매수 시가 미확인')
        elif qty <= 0 or buy_limit(trades, target, market):
            skipped.append(buy['symbol'] + ' 매수 한도 부족')
        else:
            db.add(PaperPosition(user_id=row.user_id, market=market, stock_id=buy['id'],
                                 breakout=date.fromisoformat(buy['breakout']), bought=target,
                                 price=price, quantity=qty))
            fills.append(dict(symbol=buy['symbol'], side='매수', price=price, quantity=qty, reason='이전 저점 유지 후 90일선 재돌파'))
    row.outcome = dict(fills=fills, skipped=skipped)
    db.flush()


def advance(db, user, market, now):
    """Catch up chronologically after a restart. The caller holds the scheduler advisory lock."""
    end = latest_session(now, market)[0]
    row = latest_plan(db, user.id, market)
    for _ in range(5):
        if not row or row.outcome is not None:
            if row and row.day >= end:
                break
            row = freeze(db, user, market, row.target if row else end, now)
            if not row:
                break
        elif row.plan.get('entry_rule') != ENTRY_RULE:
            if not freeze(db, user, market, row.day, now, pending=row):
                break
        execute(db, row, now)
        if row.outcome is None:
            break


def paper_tick(db, market):
    now = datetime.now(timezone.utc)
    failed = False
    ids = db.query(User.id).filter(User.google_sub.isnot(None)).all()
    for uid, in ids:
        try:
            user = db.get(User, uid)
            if user:
                advance(db, user, market, now)
                db.commit()
        except Exception:
            db.rollback()
            failed = True
            log.exception('Paper trading will retry for %s', market)
    return not failed


def performance(trades, market, holdings):
    """Count each fully closed round trip once, including both exit legs and all costs."""
    cash = cash_balance(trades, market)
    equity = cash
    for h in holdings:
        mark = h['price'] if h['age'] == 0 else h['close']
        if mark is None:
            equity = None
            break
        equity += mark * h['quantity'] * FX[market]
    closed = [trade_cash(t, market) for t in trades if t.closed]
    wins = sum(p > 0 for p in closed)
    return dict(capital=CAPITAL, equity=round(equity) if equity is not None else None,
                profit=round(equity - CAPITAL) if equity is not None else None,
                return_pct=(equity / CAPITAL - 1) * 100 if equity is not None else None,
                wins=wins, closed=len(closed), win_pct=wins / len(closed) * 100 if closed else None)


def paper_dashboard(db, user, market, day, now):
    row = latest_plan(db, user.id, market)
    trades = positions(db, user.id, market)
    cash = cash_balance(trades, market)
    holdings = [holding(db, t, day) for t in trades if not t.closed]
    current = row and (row.day == day or row.outcome is None)
    target = row.target if current else calendar(market).next_session(str(day)).date()
    opened = now >= calendar(market).session_open(str(target)).to_pydatetime()
    plan = row.plan if current else {}
    outstanding = current and row.outcome is None
    sells = {h['position_id']: h['sell'] for h in plan.get('sells', [])} if outstanding else {}
    for h in holdings:
        h['sell'] = sells.get(h['position_id'])
    history = []
    for t in reversed(trades):
        profit = trade_cash(t, market) if t.closed else None
        cost = t.quantity * t.price * FX[market] * (1 + FEE)
        history.append(dict(position_id=t.id, stock_id=t.stock_id, symbol=t.stock.symbol, bought=t.bought, price=t.price,
                            quantity=t.quantity, partial=t.partial, partial_price=t.partial_price,
                            closed=t.closed, close_price=t.close_price, reason=t.close_reason,
                            profit=round(profit) if profit is not None else None,
                            return_pct=profit / cost * 100 if profit is not None else None))
    # Recover stock IDs from the frozen orders, including fills recorded before tags were shown.
    outcome = row.outcome if current else None
    if outcome:
        orders = plan.get('sells', []) + ([plan['buy']] if plan.get('buy') else [])
        ids = {order['symbol']: order['id'] for order in orders}
        outcome = dict(outcome, fills=[dict(fill, stock_id=ids.get(fill['symbol'])) for fill in outcome['fills']])
    # A reset can use the previous market close for a still-upcoming opening auction.
    first = (db.query(PaperSession.day, PaperSession.plan['reset_on'].as_string().label('reset_on'))
             .filter_by(user_id=user.id, market=market).order_by(PaperSession.day).first())
    start = date.fromisoformat(first.reset_on) if first and first.reset_on else first.day if first else None
    return dict(market=market, day=day, target=target, last_open=target if opened else day,
                cash=round(cash), budget=max(0, min(LIMIT, cash)), fx=FX[market], fee=FEE,
                holdings=holdings, history=history, month_count=sum(t.bought.replace(day=1) == target.replace(day=1)
                                                                  for t in trades),
                trends=plan.get('trends', {}), missing=plan.get('missing', 0),
                buy=plan.get('buy') if outstanding else None, watch=plan.get('watch', []),
                reason=plan.get('reason') if current else '확정 일봉과 자동 분석을 기다리고 있습니다.',
                paper=dict(**performance(trades, market, holdings), start=start,
                           signal_day=row.day if current else None,
                           outcome=outcome))
