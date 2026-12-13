"""Market-local sessions, holidays, DST and early closes."""
from datetime import datetime, timedelta, timezone
from functools import lru_cache
import exchange_calendars as calendars
from exchange_calendars.exchange_calendar_xkrx import XKRXExchangeCalendar
import pandas as pd


class KoreanExchangeCalendar(XKRXExchangeCalendar):
    @property
    def adhoc_holidays(self):
        # KRX closure notice of 2026-05-20. These are absent from the pinned calendar.
        closures = pd.to_datetime(['2026-06-03', '2026-07-17'])
        return list(pd.DatetimeIndex(super().adhoc_holidays).union(closures))


@lru_cache(maxsize=2)
def calendar(market='US'):
    return KoreanExchangeCalendar() if market == 'KR' else calendars.get_calendar("XNYS")


def latest_session(now=None, market='US'):
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    cal = calendar(market)
    session = cal.date_to_session(pd.Timestamp(now.date()), direction="previous")
    close = cal.session_close(session).to_pydatetime()
    if now < close + timedelta(minutes=20):
        session = cal.previous_session(session)
        close = cal.session_close(session).to_pydatetime()
    return session.date(), close.replace(tzinfo=None)
