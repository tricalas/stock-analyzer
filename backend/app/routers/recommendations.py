"""Authenticated, frozen weekly recommendations with current personal exclusions."""
import json
from typing import Literal
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session
from app.auth import get_current_user, get_admin_user
from app.database import get_db
from app.models import Stock, StockTag, StockTagAssignment, User, PipelineRun
from app.models import WeeklyBreakoutReport as Report, WeeklyBreakoutItem as Item
from app.weekly_recommendations import ensure_weekly_report, completed_week_session, history_key, schedule_pattern_history
from app.recommendation_insights import attach_insights, weekly_averages
from app.ma90_snapshots import SnapshotBusy

router = APIRouter(prefix='/api/recommendations',dependencies=[Depends(get_current_user)])


def metadata(report):
    return {**{c.name:getattr(report,c.name) for c in report.__table__.columns if c.name!='parameters_json'},
            'parameters':json.loads(report.parameters_json)}


@router.get('/weeks')
def weeks(market:Literal['US','KR']='US',db:Session=Depends(get_db)):
    end = completed_week_session(market=market)
    run=db.query(PipelineRun).filter_by(daily_key=history_key(end,market)).first()
    return {'market':market,'weeks':[metadata(r) for r in db.query(Report).filter_by(market=market).order_by(Report.week_end.desc()).limit(104)],
            'expected_week_end':end,
            'history_preparation':{'status':run.status,'stage':run.stage} if run else None}


def item_query(db, market, ends, user):
    identity = and_(Stock.id==Item.stock_id,Stock.symbol==Item.symbol,Stock.market==Item.market)
    excluded = db.query(StockTagAssignment.id).join(StockTag,StockTag.id==StockTagAssignment.tag_id).filter(
        StockTagAssignment.stock_id==Stock.id,StockTagAssignment.user_token==user.user_token,
        StockTag.name.in_(['dislike','error','delete'])).exists()
    query = db.query(Item,Stock).outerjoin(Stock,identity).filter(Item.market==market, Item.week_end.in_(ends))
    return query, excluded


def apply_filters(query, excluded, search):
    query = query.filter(or_(Stock.id==None,~excluded))
    if search.strip():
        term = search.strip().replace('\\','\\\\').replace('%','\\%').replace('_','\\_')
        query = query.filter(or_(Item.symbol.ilike('%'+term+'%',escape='\\'),Item.name.ilike('%'+term+'%',escape='\\')))
    return query


@router.get('/performance')
def performance_history(search:str=Query('',max_length=100), market:Literal['US','KR']='US',
                        db:Session=Depends(get_db), user:User=Depends(get_current_user)):
    reports = db.query(Report).filter_by(market=market).order_by(Report.week_end.desc()).offset(1).limit(12).all()
    query, excluded = item_query(db, market, [r.week_end for r in reports], user)
    query = query.join(Report, and_(Report.market==Item.market, Report.week_end==Item.week_end))
    rows = apply_filters(query.filter(Item.rank<=Report.selected_count), excluded, search).all()
    return {'market': market, 'weeks': weekly_averages(db, market, reports, rows)}


@router.get('')
def recommendations(week_end:date|None=None,search:str=Query('',max_length=100),
                    include_history:bool=False, include_insights:bool=False,
                    market:Literal['US','KR']='US',db:Session=Depends(get_db),user:User=Depends(get_current_user)):
    report = db.get(Report,(market,week_end)) if week_end else db.query(Report).filter_by(market=market).order_by(Report.week_end.desc()).first()
    if report is None:
        if week_end:raise HTTPException(404,'선택한 주의 추천 기록이 없습니다.')
        return {'market':market,'report':None,'items':[],'hidden_count':0,'total':0}
    query, excluded = item_query(db, market, [report.week_end], user)
    if not include_history:
        query = query.filter(Item.rank <= report.selected_count)
    hidden = query.filter(Stock.id!=None,excluded).count()
    query = apply_filters(query, excluded, search)
    items = []
    stock_ids = []
    for row,stock in query.order_by(Item.rank).all():
        data = {c.name:getattr(row,c.name) for c in row.__table__.columns if c.name not in ('id','signals_json','pattern_json')}
        if row.rank > report.selected_count:
            data['rank'] = None
        data.update(signals=json.loads(row.signals_json),pattern=json.loads(row.pattern_json),market=market,
                    is_archived=stock is None or not stock.is_active or stock.collection_paused)
        items.append(data)
        if stock is not None:
            stock_ids.append(stock.id)
    if include_insights:
        attach_insights(db, market, report.week_end, items, stock_ids)
    return {'market':market,'report':metadata(report),'items':items,'hidden_count':hidden,'total':len(items)}


@router.post('/generate',dependencies=[Depends(get_admin_user)])
def generate(market:Literal['US','KR']='US',db:Session=Depends(get_db)):
    try:
        schedule_pattern_history(db, market=market)
        generated = ensure_weekly_report(db, market=market)
        db.commit()
    except SnapshotBusy:
        db.rollback()
        raise HTTPException(409,'추천 목록을 생성 중입니다. 잠시 후 다시 시도해주세요.')
    return {'generated':generated,'week_end':completed_week_session(market=market)}
