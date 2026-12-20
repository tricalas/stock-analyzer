"""Provision a Google account from a trusted server shell."""
import argparse
from app.database import SessionLocal
from app.google_login import approve_email
from app.models import User


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('nickname')
    parser.add_argument('--admin', action='store_true')
    args = parser.parse_args()
    nickname = args.nickname.strip()
    if '/' in nickname or not 2 <= len(nickname) <= 50:
        parser.error('닉네임만 입력해 주세요. 로그인은 Google 계정으로만 가능합니다.')
    with SessionLocal() as db:
        if db.query(User).filter_by(nickname=nickname).first():
            parser.error('이미 존재하는 사용자입니다. 기존 계정은 app.google_login으로 연결해 주세요.')
        user = User(nickname=nickname, pin_hash='', is_admin=args.admin)
        try:
            approve_email(db, user, input('Google 이메일: '))
        except ValueError as exc:
            parser.error(str(exc))
        print('Google 계정을 등록했습니다.')


if __name__ == '__main__':
    main()
