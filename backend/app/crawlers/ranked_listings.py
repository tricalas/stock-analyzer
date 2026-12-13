"""Rank investable listings before issuing per-symbol history requests."""
from itertools import chain, count

import requests


LIMITS = {'US': 500, 'KOSPI': 200, 'KOSDAQ': 100}
US_EXCHANGES = ('NASDAQ', 'NYSE', 'AMEX')


def number(value):
    if value in (None, '', 'N/A', '-'):
        return 0.0
    return float(str(value).replace(',', ''))


def exchange_rows(session, exchange, parse_us):
    domestic = exchange in ('KOSPI', 'KOSDAQ')
    url = (f'https://m.stock.naver.com/api/stocks/marketValue/{exchange}' if domestic else
           f'https://api.stock.naver.com/stock/exchange/{exchange}/marketValue')
    for page in count(1):
        response = session.get(url, params={'page': page, 'pageSize': 100}, timeout=15)
        response.raise_for_status()
        data = response.json()
        rows = data['stocks']
        if len(rows) < min(100, data['totalCount'] - (page - 1) * 100):
            raise ValueError(f'Incomplete market-cap page for {exchange}')
        for row in rows:
            if row.get('stockEndType') != 'stock' or number(row['marketValue']) <= 0:
                continue
            if domestic:
                price = number(row['closePrice'])
                change = number(row['compareToPreviousClosePrice'])
                yield dict(symbol=row['itemCode'], name=row['stockName'], market='KR', exchange=exchange,
                           market_cap=number(row['marketValue']) * 100_000_000, current_price=price,
                           previous_close=price-change, change_amount=change, change_percent=number(row['fluctuationsRatio']),
                           trading_volume=number(row['accumulatedTradingVolume']))
            else:
                stock = parse_us(row, exchange)
                if not stock:
                    raise ValueError(f'Invalid stock record for {exchange}')
                yield stock
        if page * 100 >= data['totalCount']:
            break


def select_listings(rows, limit, excluded):
    selected = []
    seen = set(excluded)
    for stock in sorted(rows, key=lambda s: (-s['market_cap'], s['symbol'])):
        if stock['symbol'] in seen:
            continue
        seen.add(stock['symbol'])
        selected.append(stock)
        if len(selected) == limit:
            return selected
    raise ValueError(f'Incomplete market-cap ranking: {len(selected)} of {limit} listings')


def ranked_quotes(market, excluded, parse_us):
    with requests.Session() as session:
        if market == 'US':
            feeds = [exchange_rows(session, exchange, parse_us) for exchange in US_EXCHANGES]
            # Exchange pages may overlap or arrive slightly out of cap order.
            merged = chain.from_iterable(feeds)
            return [select_listings(merged, LIMITS['US'], excluded)]
        if market == 'KR':
            return [select_listings(exchange_rows(session, exchange, parse_us), LIMITS[exchange], excluded)
                    for exchange in ('KOSPI', 'KOSDAQ')]
        raise ValueError(f'Unknown market: {market}')
