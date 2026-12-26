from typing import Literal

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.golden_cross import scan
from app.market_clock import latest_session
from app.models import StockTag, StockTagAssignment, User

router = APIRouter()


@router.get('/api/golden-cross')
def golden_cross(market: Literal['US', 'KR'], db: Session = Depends(get_db),
                 user: User = Depends(get_current_user)):
    result = scan(db, market, latest_session(market=market)[0])
    hidden = {stock_id for stock_id, in db.query(StockTagAssignment.stock_id).join(StockTag).filter(
        StockTagAssignment.user_token == user.user_token,
        StockTag.name.in_(['dislike', 'error', 'delete']))}
    visible = [item for item in result['items'] if item['id'] not in hidden]
    return {**result, 'items': visible, 'hidden_count': len(result['items']) - len(visible)}
