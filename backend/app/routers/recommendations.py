"""Authenticated, frozen weekly recommendations with current personal exclusions."""
import json
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session
from app.auth import get_current_user, get_admin_user
from app.database import get_db
from app.models import WeeklyRecommendation, WeeklyRecommendationItem, Stock, StockTag, StockTagAssignment, User
from app.weekly_recommendations import ensure_weekly_report, completed_week_session
from app.ma90_snapshots import SnapshotBusy

router = APIRouter(prefix='/api/recommendations',dependencies=[Depends(get_current_user)])


def metadata(report):
    return {c.name:getattr(report,c.name) for c in report.__table__.columns}


@router.get('/weeks')
def weeks(db:Session=Depends(get_db)):
    return {'weeks':[metadata(r) for r in db.query(WeeklyRecommendation).order_by(WeeklyRecommendation.week_end.desc()).limit(104)],
            'expected_week_end':completed_week_session()}


@router.get('')
def recommendations(week_end:date|None=None,search:str=Query('',max_length=100),
                    db:Session=Depends(get_db),user:User=Depends(get_current_user)):
    report = db.get(WeeklyRecommendation,week_end) if week_end else db.query(WeeklyRecommendation).order_by(WeeklyRecommendation.week_end.desc()).first()
    if report is None:
        if week_end:raise HTTPException(404,'선택한 주의 추천 기록이 없습니다.')
        return {'report':None,'items':[],'hidden_count':0,'total':0}
    Item = WeeklyRecommendationItem
    identity = and_(Stock.id==Item.stock_id,Stock.symbol==Item.symbol)
    excluded = db.query(StockTagAssignment.id).join(StockTag,StockTag.id==StockTagAssignment.tag_id).filter(
        StockTagAssignment.stock_id==Stock.id,StockTagAssignment.user_token==user.user_token,
        StockTag.name.in_(['dislike','error','delete'])).exists()
    query = db.query(Item,Stock).outerjoin(Stock,identity).filter(Item.week_end==report.week_end)
    hidden = query.filter(Stock.id!=None,excluded).count()
    query = query.filter(or_(Stock.id==None,~excluded))
    if search.strip():
        term = search.strip().replace('\\','\\\\').replace('%','\\%').replace('_','\\_')
        query = query.filter(or_(Item.symbol.ilike('%'+term+'%',escape='\\'),Item.name.ilike('%'+term+'%',escape='\\')))
    items = []
    for row,stock in query.order_by(Item.rank).all():
        data = {c.name:getattr(row,c.name) for c in row.__table__.columns if c.name not in ('id','signals_json')}
        data.update(signals=json.loads(row.signals_json),market='US',
                    is_archived=stock is None or not stock.is_active or stock.collection_paused)
        items.append(data)
    return {'report':metadata(report),'items':items,'hidden_count':hidden,'total':len(items)}


@router.post('/generate',dependencies=[Depends(get_admin_user)])
def generate(db:Session=Depends(get_db)):
    try:
        generated = ensure_weekly_report(db)
        db.commit()
    except SnapshotBusy:
        db.rollback()
        raise HTTPException(409,'추천 목록을 생성 중입니다. 잠시 후 다시 시도해주세요.')
    return {'generated':generated,'week_end':completed_week_session()}
