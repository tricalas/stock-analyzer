"""Verify Google Identity Services credentials and bind approved accounts once."""
from datetime import datetime
import re
import secrets

import jwt
import redis
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError

from app import cache
from app.config import settings
from app.models import User

_keys = jwt.PyJWKClient("https://www.googleapis.com/oauth2/v3/certs", timeout=5)
_issuers = ("https://accounts.google.com", "accounts.google.com")
_UNAVAILABLE = "Google 로그인에 일시적으로 연결할 수 없습니다."
_INVALID = "Google 인증이 만료되었거나 유효하지 않습니다. 다시 시도해 주세요."
_DENIED = "등록되지 않은 Google 계정입니다. 관리자에게 문의해 주세요."


def normalize_email(email: str) -> str:
    email = email.strip().lower()
    if len(email) > 254 or not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', email):
        raise ValueError("Google 계정 이메일을 확인해 주세요.")
    return email


def issue_nonce():
    nonce = secrets.token_urlsafe(32)
    try:
        cache._redis.setex("auth:google:" + nonce, 300, "1")
    except redis.RedisError:
        raise HTTPException(503, _UNAVAILABLE)
    return nonce


def verify_google(credential, nonce):
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(404, "Google 로그인이 설정되지 않았습니다.")
    try:
        if not cache._redis.getdel("auth:google:" + nonce):
            raise HTTPException(401, _INVALID)
        key = _keys.get_signing_key_from_jwt(credential)
        claims = jwt.decode(
            credential, key.key, algorithms=["RS256"], issuer=_issuers,
            audience=settings.GOOGLE_CLIENT_ID,
            options={"require": ["exp", "iat", "sub", "nonce", "aud", "iss"], "strict_aud": True},
        )
    except (redis.RedisError, jwt.PyJWKClientConnectionError):
        raise HTTPException(503, _UNAVAILABLE)
    except (jwt.PyJWTError, ValueError, TypeError, OverflowError):
        raise HTTPException(401, _INVALID)
    if (claims["nonce"] != nonce or not isinstance(claims["sub"], str)
            or not 1 <= len(claims["sub"]) <= 255 or claims.get("email_verified") is not True
            or claims.get("azp", settings.GOOGLE_CLIENT_ID) != settings.GOOGLE_CLIENT_ID):
        raise HTTPException(401, _INVALID)
    return claims


def google_user(db, claims):
    # Email authorizes first use only. Subsequent logins must match Google's immutable subject.
    subject = claims["sub"]
    user = db.query(User).filter_by(google_sub=subject).first()
    if user is None:
        try:
            email = normalize_email(claims.get("email") or "")
        except ValueError:
            raise HTTPException(403, _DENIED)
        if not email.endswith("@gmail.com") and not claims.get("hd"):
            raise HTTPException(403, _DENIED)
        user = db.query(User).filter_by(google_email=email, google_sub=None).with_for_update().first()
        if user is None:
            raise HTTPException(403, _DENIED)
        user.google_sub = subject
        user.pin_hash = ""
    user.last_login = datetime.utcnow()
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(403, _DENIED)
    return user


def approve_email(db, user, email):
    if user.google_linked:
        raise ValueError("이미 연결된 Google 계정은 변경할 수 없습니다.")
    user.google_email = normalize_email(email)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ValueError("이미 등록된 계정입니다.")


if __name__ == "__main__":
    # Bootstrap the first administrator from a trusted server shell, never with a PIN session.
    import argparse
    from app.database import SessionLocal

    parser = argparse.ArgumentParser()
    parser.add_argument("--user-id", type=int, required=True)
    parser.add_argument("--nickname", required=True)
    args = parser.parse_args()
    email = input("Google 이메일: ")
    with SessionLocal() as session:
        target = session.query(User).filter_by(id=args.user_id, nickname=args.nickname).with_for_update().first()
        if target is None:
            parser.error("사용자 ID와 닉네임을 확인해 주세요.")
        try:
            approve_email(session, target, email)
        except ValueError as exc:
            parser.error(str(exc))
        print("Google 로그인 주소를 등록했습니다.")
