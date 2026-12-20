"""Authenticated dated moving-average screening; user preferences never change membership."""
from datetime import date, timedelta
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session
from app.auth import get_current_user, get_admin_user
from app.database import get_db
from app.models import Stock, StockTag, StockTagAssignment, User
from app.market_clock import latest_session, calendar
from app.ma90_snapshots import generate_snapshots, SnapshotBusy, snapshot_models


def metadata(row, period, market):
    return {'market': market, 'period': period, 'periods': [200, 90] if period == 200 else [90], **{key: getattr(row, key) for key in ('session_date', 'comparison_date', 'origin', 'recorded_at',
        'target_count', 'evaluated_count', 'insufficient_count', 'missing_count', 'unverified_count',
        'matched_count', 'new_count', 'unknown_count')}}


class RebuildRequest(BaseModel):
    sessions: int = Field(default=20, ge=1, le=30)


def create_router(period, market='US'):
    Snapshot, Item = snapshot_models(period, market)
    prefix = f'/api/ma{period}' + ('/kr' if market == 'KR' else '')
    router = APIRouter(prefix=prefix, dependencies=[Depends(get_current_user)])

    @router.get('/dates')
    def dates(limit: int = Query(60, ge=1, le=365), db: Session = Depends(get_db)):
        rows = db.query(Snapshot).order_by(Snapshot.session_date.desc()).limit(limit).all()
        return {'dates': [metadata(row, period, market) for row in rows], 'expected_session': latest_session(market=market)[0]}


    @router.get('/snapshots')
    def snapshots(session_date: date | None = None, mode: Literal['new', 'all', 'continuing', 'unknown'] = 'new',
                  search: str = Query('', max_length=100), skip: int = Query(0, ge=0),
                  limit: int = Query(20, ge=1, le=100), db: Session = Depends(get_db),
                  user: User = Depends(get_current_user)):
        snapshot = db.get(Snapshot, session_date) if session_date else db.query(Snapshot).order_by(Snapshot.session_date.desc()).first()
        if snapshot is None:
            if session_date:
                raise HTTPException(404, '선택한 날짜의 기록이 없습니다.')
            return {'snapshot': None, 'stats': {}, 'total': 0, 'stocks': [], 'page': 1, 'page_size': limit}
        item = Item
        identity = and_(Stock.id == item.stock_id, Stock.symbol == item.symbol, Stock.market == market)
        # Tags are current, personal preferences, applied after the immutable weekly classification.
        excluded = db.query(StockTagAssignment.id).join(StockTag, StockTag.id == StockTagAssignment.tag_id).filter(
            StockTagAssignment.stock_id == Stock.id, StockTagAssignment.user_token == user.user_token,
            StockTag.name.in_(['dislike', 'error', 'delete'])).exists()
        query = db.query(item).outerjoin(Stock, identity).filter(item.session_date == snapshot.session_date,
            or_(Stock.id == None, ~excluded))
        if search.strip():
            pattern = '%' + search.strip().replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_') + '%'
            query = query.filter(or_(item.symbol.ilike(pattern, escape='\\'), item.name.ilike(pattern, escape='\\')))
        stats = dict(query.with_entities(item.weekly_status, func.count(item.id)).group_by(item.weekly_status).all())
        stats = {key: stats.get(key, 0) for key in ('new', 'continuing', 'unknown')}
        stats['all'] = sum(stats.values())
        if mode != 'all':
            query = query.filter(item.weekly_status == mode)
        total = query.count()
        rows = query.order_by(item.market_cap.desc().nullslast(), item.stock_id.asc()).offset(skip).limit(limit).all()
        identities = {s.id: s for s in db.query(Stock).filter(Stock.market == market, Stock.id.in_([r.stock_id for r in rows])).all()}
        tags = {}
        for assignment, tag in db.query(StockTagAssignment, StockTag).join(StockTag).filter(
                StockTagAssignment.stock_id.in_(list(identities)), StockTagAssignment.user_token == user.user_token).all():
            tags.setdefault(assignment.stock_id, []).append(tag)
        stocks = []
        for row in rows:
            current = identities.get(row.stock_id)
            archived = current is None or current.symbol != row.symbol or not current.is_active or current.collection_paused
            change = row.close_price - row.previous_close
            stock = dict(id=row.stock_id, symbol=row.symbol, name=row.name, market=market, exchange=row.exchange,
                naver_symbol=row.naver_symbol, current_price=row.close_price, previous_close=row.previous_close,
                change_amount=change, change_percent=change / row.previous_close * 100, market_cap=row.market_cap,
                trading_volume=row.volume, ma_price=getattr(row, f'ma{period}_price'), ma_percentage=row.distance_percent, ma_period=period,
                is_active=not archived, is_archived=archived, created_at=snapshot.recorded_at, updated_at=snapshot.recorded_at,
                history_records_count=period, history_precision_version=1, has_history_data=True,
                tags=[] if archived else [dict(id=t.id, name=t.name, display_name=t.display_name, color=t.color,
                    icon=t.icon, order=t.order, is_active=t.is_active) for t in tags.get(row.stock_id, [])],
                ma_snapshot_date=snapshot.session_date, ma_comparison_date=snapshot.comparison_date,
                ma_weekly_status=row.weekly_status, ma_comparison_percentage=row.comparison_distance)
            stock['ma_periods'] = [200, 90] if period == 200 else [90]
            if period == 200:
                stock.update(ma90_price=row.ma90_price, ma90_percentage=row.ma90_distance_percent,
                             ma_comparison_ma90_percentage=row.comparison_ma90_distance)
            if period == 90:
                stock.update(ma90_price=stock['ma_price'], ma90_percentage=stock['ma_percentage'],
                    ma90_snapshot_date=stock['ma_snapshot_date'], ma90_comparison_date=stock['ma_comparison_date'],
                    ma90_weekly_status=stock['ma_weekly_status'], ma90_comparison_percentage=stock['ma_comparison_percentage'])
            stocks.append(stock)
        return {'snapshot': metadata(snapshot, period, market), 'stats': stats, 'total': total, 'stocks': stocks,
                'page': skip // limit + 1, 'page_size': limit}


    @router.post('/snapshots/rebuild', dependencies=[Depends(get_admin_user)])
    def rebuild(request: RebuildRequest, db: Session = Depends(get_db)):
        end = latest_session(market=market)[0]
        days = [s.date() for s in calendar(market).sessions_in_range(str(end-timedelta(days=90)), str(end))[-request.sessions:]]
        try:
            generated = generate_snapshots(db, days, period=period, market=market)
            db.commit()
        except SnapshotBusy:
            db.rollback()
            raise HTTPException(409, '기록을 생성 중입니다. 잠시 후 다시 시도해주세요.')
        return {'generated_dates': generated}

    return router


router = create_router(90)
korean_router = create_router(90, 'KR')
