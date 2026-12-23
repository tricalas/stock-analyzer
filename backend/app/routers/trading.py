"""Authenticated fill journal, never submits orders to a broker."""
from datetime import date, datetime, timedelta, timezone
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.market_clock import calendar, latest_session
from app.models import Stock, TradePosition, User
from app.trading import (FEE, FX, LIMIT, buy_limit, cash_balance, dashboard, holding, ledger)

router = APIRouter(prefix='/api/trading')
Market = Literal['US', 'KR']


class Fill(BaseModel):
    market: Market
    day: date
    price: float = Field(gt=0, le=1e9, allow_inf_nan=False)
    quantity: int = Field(gt=0, le=1_000_000_000, strict=True)


class Exit(Fill):
    expected_remaining: int = Field(gt=0, strict=True)


class Entry(Fill):
    symbol: str = Field(min_length=1, max_length=20)
    breakout: date | None = None


def clock(market):
    now = datetime.now(timezone.utc)
    return latest_session(now, market)[0], now


def lock_user(db, user):
    db.query(User.id).filter_by(id=user.id).with_for_update().one()


def validate_day(fill, end, now):
    cal = calendar(fill.market)
    if (not end - timedelta(days=3650) <= fill.day <= now.date()
            or not cal.is_session(str(fill.day)) or cal.session_open(str(fill.day)).to_pydatetime() > now):
        raise HTTPException(422, '최근 10년 내 이미 개장한 현지 거래일을 선택해 주세요.')


@router.get('')
def read(response: Response, market: Market = 'US', db: Session = Depends(get_db),
         user: User = Depends(get_current_user)):
    response.headers['Cache-Control'] = 'private, no-store'
    return dashboard(db, user, market, *clock(market))


@router.post('/buys')
def buy(fill: Entry, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    end, now = clock(fill.market)
    validate_day(fill, end, now)
    lock_user(db, user)
    stock = db.query(Stock).filter_by(market=fill.market, symbol=fill.symbol.strip().upper()).first()
    if not stock:
        raise HTTPException(404, '해당 시장에서 종목 코드를 찾을 수 없습니다.')
    trades = ledger(db, user, fill.market)
    if any(t.stock_id == stock.id and not t.closed for t in trades):
        raise HTTPException(409, '이미 보유 중입니다.')
    if any((t.closed or t.partial or t.bought) > fill.day for t in trades):
        raise HTTPException(409, '가장 오래된 체결부터 날짜순으로 등록해 주세요.')
    reason = buy_limit(trades, fill.day, fill.market)
    if reason:
        raise HTTPException(409, reason)
    if fill.quantity * fill.price * FX[fill.market] * (1 + FEE) > min(LIMIT, cash_balance(trades, fill.market)):
        raise HTTPException(409, '수수료 포함 매수 한도를 초과합니다. 수량을 확인해 주세요.')
    # Manual imports have no signal. A signal confirmation must still match the server's pick.
    if fill.breakout:
        view = dashboard(db, user, fill.market, end, now)
        pick = view['buy']
        if not pick or view['target'] != fill.day or pick['id'] != stock.id or pick['breakout'] != str(fill.breakout):
            raise HTTPException(409, '매수 신호가 변경되었습니다. 새로고침해 주세요.')
    db.add(TradePosition(user_id=user.id, stock_id=stock.id, market=fill.market, bought=fill.day,
                         price=fill.price, quantity=fill.quantity, breakout=fill.breakout))
    db.commit()
    return {'saved': True}


def owned(db, user, position_id):
    lock_user(db, user)
    trade = db.query(TradePosition).filter_by(id=position_id, user_id=user.id).first()
    if not trade:
        raise HTTPException(404, '체결 기록을 찾을 수 없습니다.')
    return trade


@router.post('/{position_id}/sells')
def sell(position_id: int, fill: Exit, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    trade = owned(db, user, position_id)
    end, now = clock(fill.market)
    validate_day(fill, end, now)
    if trade.remaining != fill.expected_remaining:
        raise HTTPException(409, '보유 수량이 변경되었습니다. 새로고침해 주세요.')
    if trade.market != fill.market or trade.closed or fill.day < (trade.partial or trade.bought):
        raise HTTPException(409, '보유 기록과 체결일을 확인해 주세요.')
    if fill.quantity == trade.remaining:
        trade.closed, trade.close_price = fill.day, fill.price
    else:
        signal = holding(db, trade, end)['sell']
        if (trade.partial or not signal or signal['date'] >= fill.day
                or fill.quantity != signal['quantity'] or fill.quantity != trade.quantity // 2):
            raise HTTPException(409, '현재 절반 익절 대상이 아닙니다. 보유 수량을 확인해 주세요.')
        trade.partial, trade.partial_price = fill.day, fill.price
    db.commit()
    return {'saved': True}


@router.delete('/{position_id}/last')
def undo(position_id: int, step: Literal['buy', 'partial', 'close'], db: Session = Depends(get_db),
         user: User = Depends(get_current_user)):
    trade = owned(db, user, position_id)
    trades = ledger(db, user, trade.market)
    if any((t.closed or t.partial or t.bought) > (trade.closed or trade.partial or trade.bought)
           or t.bought > trade.bought and t.bought == trade.closed for t in trades):
        raise HTTPException(409, '가장 최근 체결부터 취소해 주세요.')
    if step != ('close' if trade.closed else 'partial' if trade.partial else 'buy'):
        raise HTTPException(409, '체결 기록이 변경되었습니다.')
    if trade.closed:
        trade.closed = trade.close_price = None
    elif trade.partial:
        trade.partial = trade.partial_price = None
    else:
        db.delete(trade)
    db.commit()
    return {'saved': True}


@router.get('/paper')
def paper(response: Response, market: Market = 'US', db: Session = Depends(get_db),
          user: User = Depends(get_current_user)):
    from app.paper_trading import paper_dashboard
    response.headers['Cache-Control'] = 'private, no-store'
    return paper_dashboard(db, user, market, *clock(market))
