"""Market trend gate. Never substitute an earlier close for a missing index."""
from datetime import date, datetime
import logging
import math
import re

import requests
from app.cache import get_cache, set_cache
from app.weekly_recommendations import screening_sessions


def index_history(code):
    headers = {'User-Agent': 'Mozilla/5.0'}
    if code == 'NASDAQ':
        response = requests.get('https://api.stock.naver.com/index/.IXIC/price',
                                params={'pageSize': 40, 'page': 1}, headers=headers, timeout=4)
        response.raise_for_status()
        return {date.fromisoformat(row['localTradedAt'][:10]): float(row['closePrice'].replace(',', ''))
                for row in response.json() if row['worldIndexSymbol'] == '.IXIC'}
    response = requests.get('https://fchart.stock.naver.com/sise.nhn',
                            params={'symbol': code, 'timeframe': 'day', 'count': 40, 'requestType': 0},
                            headers=headers, timeout=4)
    response.raise_for_status()
    return {datetime.strptime(parts[0].decode(), '%Y%m%d').date(): float(parts[4])
            for record in re.findall(rb'<item data="([^"]+)"', response.content)
            if len(parts := record.split(b'|')) >= 5}


def trend(history, days):
    closes = [history[d] for d in days[-25:]]
    if len(closes) != 25 or not all(math.isfinite(c) and c > 0 for c in closes):
        raise ValueError('Incomplete index')
    ma = math.fsum(closes[-20:]) / 20
    old = math.fsum(closes[:20]) / 20
    return dict(close=closes[-1], ma20=ma, prior_ma20=old, blocked=closes[-1] < ma < old)


def market_trends(market, day):
    result = {}
    for code in (['NASDAQ'] if market == 'US' else ['KOSPI', 'KOSDAQ']):
        key = f'trend:{code}:{day}'
        item = get_cache(key)
        if item is None:
            try:
                item = trend(index_history(code), screening_sessions(day, market))
            except (requests.RequestException, KeyError, TypeError, ValueError, AttributeError):
                logging.warning('Index unavailable for %s on %s', code, day)
                item = {}
            set_cache(key, item, ttl=1800 if item else 60)
        result[code] = item or None
    return result
