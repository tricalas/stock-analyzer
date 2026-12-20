from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import create_access_token, get_admin_user
from app.config import settings
from app.database import get_db
from app.google_login import approve_email, google_user, issue_nonce, verify_google
from app.models import User
from app.schemas import TokenResponse

router = APIRouter(prefix="/api/auth")


class GoogleCredential(BaseModel):
    credential: str = Field(min_length=1, max_length=8192)
    nonce: str = Field(pattern=r"^[a-zA-Z0-9_-]{43}$")


class GoogleInvitation(BaseModel):
    email: str = Field(max_length=254)
    user_id: int | None = Field(default=None, gt=0)
    nickname: str | None = Field(default=None, min_length=2, max_length=50)


@router.get("/providers")
def providers(response: Response):
    response.headers["Cache-Control"] = "no-store"
    return {"google_client_id": settings.GOOGLE_CLIENT_ID or None, "pin": not settings.GOOGLE_LOGIN_ONLY}


def check_origin(request: Request):
    if request.headers.get("origin") not in settings.CORS_ORIGINS:
        raise HTTPException(403, "허용되지 않은 요청입니다.")
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(404, "Google 로그인이 설정되지 않았습니다.")


@router.post("/google/nonce", dependencies=[Depends(check_origin)])
def challenge(response: Response):
    response.headers["Cache-Control"] = "no-store"
    return {"nonce": issue_nonce()}


@router.post("/google", response_model=TokenResponse, dependencies=[Depends(check_origin)])
def login(data: GoogleCredential, response: Response, db: Session = Depends(get_db)):
    claims = verify_google(data.credential, data.nonce)
    user = google_user(db, claims)
    response.headers["Cache-Control"] = "no-store"
    token = create_access_token({"sub": user.user_token, "google_sub": user.google_sub})
    return {"access_token": token, "user": user}


@router.post("/users/google")
def invite(data: GoogleInvitation, admin: User = Depends(get_admin_user), db: Session = Depends(get_db)):
    if not settings.GOOGLE_CLIENT_ID or not admin.google_linked:
        raise HTTPException(403, "Google로 로그인한 관리자만 등록할 수 있습니다.")
    if data.user_id is not None:
        user = db.query(User).filter_by(id=data.user_id).with_for_update().first()
        if user is None or user.is_admin:
            raise HTTPException(403, "일반 사용자만 등록할 수 있습니다.")
    else:
        nickname = (data.nickname or "").strip()
        if len(nickname) < 2 or db.query(User).filter_by(nickname=nickname).first():
            raise HTTPException(400, "새 닉네임을 확인해 주세요.")
        user = User(nickname=nickname, pin_hash="", is_admin=False)
    try:
        approve_email(db, user, data.email)
    except ValueError as exc:
        raise HTTPException(409, str(exc))
    return {"user_id": user.id}
