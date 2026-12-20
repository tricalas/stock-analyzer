from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
import logging

from app.database import get_db
from app.models import User
from app import schemas
from app.auth import get_current_user

logger = logging.getLogger(__name__)

router = APIRouter()
SUPPORTED_TIMEZONES = [
    {"value": "Asia/Seoul", "label": "서울 (KST)"},
    {"value": "Asia/Tokyo", "label": "도쿄 (JST)"},
    {"value": "America/New_York", "label": "뉴욕 (EST/EDT)"},
    {"value": "America/Los_Angeles", "label": "LA (PST/PDT)"},
    {"value": "America/Chicago", "label": "시카고 (CST/CDT)"},
    {"value": "Europe/London", "label": "런던 (GMT/BST)"},
    {"value": "Europe/Paris", "label": "파리 (CET/CEST)"},
    {"value": "UTC", "label": "UTC"},
]


@router.put("/api/auth/me/timezone")
def update_timezone(
    data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """사용자 시간대 변경"""
    timezone = data.get("timezone")

    # 유효한 시간대인지 확인
    valid_timezones = [tz["value"] for tz in SUPPORTED_TIMEZONES]
    if timezone not in valid_timezones:
        raise HTTPException(status_code=400, detail=f"Invalid timezone. Supported: {', '.join(valid_timezones)}")

    current_user.timezone = timezone
    db.commit()
    db.refresh(current_user)

    logger.info(f"User {current_user.nickname} changed timezone to {timezone}")

    return {"message": "Timezone updated successfully", "timezone": timezone}


@router.get("/api/auth/me", response_model=schemas.UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    """현재 로그인된 사용자 정보"""
    return current_user


@router.get("/api/auth/users")
def get_all_users(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """모든 사용자 목록 - 관리자 전용"""
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Only admin can view users")

    users = db.query(User).all()
    return {
        "users": [
            {
                "id": u.id,
                "nickname": u.nickname,
                "is_admin": u.is_admin,
                "google_linked": u.google_linked,
                "google_email": u.google_email,
                "created_at": u.created_at.isoformat() if u.created_at else None,
                "last_login": u.last_login.isoformat() if u.last_login else None
            }
            for u in users
        ]
    }


@router.get("/api/timezones")
def get_timezones():
    """지원하는 시간대 목록"""
    return {"timezones": SUPPORTED_TIMEZONES}


@router.delete("/api/auth/users/{user_id}")
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """사용자 삭제 - 관리자 전용"""
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Only admin can delete users")

    # 자기 자신은 삭제 불가
    if current_user.id == user_id:
        raise HTTPException(status_code=400, detail="Cannot delete yourself")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    db.delete(user)
    db.commit()

    logger.info(f"User deleted by admin: {user.nickname}")
    return {"message": "User deleted successfully"}
