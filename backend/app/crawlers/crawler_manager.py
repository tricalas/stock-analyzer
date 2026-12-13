from typing import List, Dict, Optional
from datetime import datetime, date, timedelta
from sqlalchemy.orm import Session
import logging
from app.crawlers.naver_crawler import NaverStockCrawler
from app.crawlers.naver_us_crawler import NaverUSStockCrawler
from app.models import Stock, StockPrice, StockDailyData, CrawlingLog
from app.database import SessionLocal
import time

logger = logging.getLogger(__name__)

class CrawlerManager:
    def __init__(self):
        self.naver_crawler = NaverStockCrawler()
        self.naver_us_crawler = NaverUSStockCrawler()

    def update_stock_list(self, market: str = "ALL") -> Dict:
        from app.crawlers.ranked_listings import ranked_quotes
        from sqlalchemy import text
        results = {"success": 0, "failed": 0, "total": 0, "skipped_etf": 0}
        for region in (("US", "KR") if market == "ALL" else (market,)):
            with SessionLocal() as db:
                if db.bind.dialect.name == "postgresql":
                    db.execute(text("SELECT pg_advisory_xact_lock(:key)"),
                               {"key": 813452911 if region == "US" else 813452912})
                existing = {s.symbol: s for s in db.query(Stock).all()}
                excluded = {symbol for symbol, s in existing.items()
                            if s.market != region or not s.is_active or s.collection_paused}
                groups = ranked_quotes(region, excluded, self.naver_us_crawler._parse_stock_data)
                # Commit a complete fresh ranking and its quotes together. Archived holdings keep their history.
                db.query(Stock).filter(Stock.market == region, Stock.collection_rank != None).update(
                    {Stock.collection_rank: None}, synchronize_session='fetch')
                for group in groups:
                    for rank, fields in enumerate(group, 1):
                        stock = existing.get(fields['symbol'])
                        if stock is None:
                            stock = Stock(**fields)
                            db.add(stock)
                        elif not (stock.provider_symbol or stock.provider_exchange):
                            for key, value in fields.items():
                                setattr(stock, key, value)
                        stock.collection_rank = rank
                        if not (stock.provider_symbol or stock.provider_exchange):
                            stock.quote_updated_at = datetime.utcnow()
                        results["total"] += 1
                db.commit()
                results["success"] = results["total"]
        return results

    def calculate_technical_indicators(self, stock_id: int) -> None:
        db = SessionLocal()
        try:
            prices = db.query(StockPrice).filter_by(stock_id=stock_id).order_by(StockPrice.date.desc()).limit(120).all()

            if len(prices) < 5:
                return

            prices = list(reversed(prices))
            closes = [p.close for p in prices]

            for i in range(len(prices)):
                daily_data = db.query(StockDailyData).filter_by(
                    stock_id=stock_id,
                    date=prices[i].date
                ).first()

                if not daily_data:
                    daily_data = StockDailyData(
                        stock_id=stock_id,
                        date=prices[i].date
                    )
                    db.add(daily_data)

                if i >= 4:
                    daily_data.ma5 = sum(closes[i-4:i+1]) / 5
                if i >= 19:
                    daily_data.ma20 = sum(closes[i-19:i+1]) / 20
                if i >= 59:
                    daily_data.ma60 = sum(closes[i-59:i+1]) / 60
                if i >= 119:
                    daily_data.ma120 = sum(closes[i-119:i+1]) / 120

                if i >= 14:
                    gains = []
                    losses = []
                    for j in range(i-13, i+1):
                        change = closes[j] - closes[j-1]
                        if change > 0:
                            gains.append(change)
                            losses.append(0)
                        else:
                            gains.append(0)
                            losses.append(abs(change))

                    avg_gain = sum(gains) / 14
                    avg_loss = sum(losses) / 14

                    if avg_loss != 0:
                        rs = avg_gain / avg_loss
                        daily_data.rsi = 100 - (100 / (1 + rs))
                    else:
                        daily_data.rsi = 100

            db.commit()
            logger.info(f"Calculated technical indicators for stock_id: {stock_id}")

        except Exception as e:
            db.rollback()
            logger.error(f"Error calculating indicators for stock_id {stock_id}: {str(e)}")
        finally:
            db.close()
