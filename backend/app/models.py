from sqlalchemy import JSON, Column, Integer, String, Float, DateTime, Boolean, Text, ForeignKey, Date, BigInteger, UniqueConstraint, Index, ForeignKeyConstraint
from sqlalchemy.orm import relationship, declared_attr
from datetime import datetime
from app.database import Base
import uuid

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    user_token = Column(String(255), unique=True, index=True, nullable=False, default=lambda: str(uuid.uuid4()))
    nickname = Column(String(50), nullable=False)
    pin_hash = Column(String(255), nullable=False)
    google_email = Column(String(254), unique=True, index=True)
    google_sub = Column(String(255), unique=True, index=True)

    @property
    def google_linked(self):
        return self.google_sub is not None

    is_admin = Column(Boolean, default=False, nullable=False)
    timezone = Column(String(50), default='Asia/Seoul', nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    last_login = Column(DateTime)

    __table_args__ = (
        {'extend_existing': True}
    )

class Stock(Base):
    __tablename__ = "stocks"

    id = Column(Integer, primary_key=True, index=True)
    symbol = Column(String(20), unique=True, index=True, nullable=False)
    name = Column(String(255), nullable=False)
    market = Column(String(10), nullable=False)  # KR, US
    exchange = Column(String(50))  # KOSPI, KOSDAQ, NASDAQ, NYSE
    provider_symbol = Column(String(20))
    provider_exchange = Column(String(3))
    sector = Column(String(100))
    industry = Column(String(100))

    # 기본 가격 정보
    current_price = Column(Float)
    previous_close = Column(Float)
    change_amount = Column(Float)
    change_percent = Column(Float)

    # 기업 정보
    face_value = Column(Float)  # 액면가
    market_cap = Column(Float)  # 시가총액
    shares_outstanding = Column(Float)  # 상장주식수
    foreign_ratio = Column(Float)  # 외국인비율
    trading_volume = Column(Float)  # 거래량

    # 재무 지표
    per = Column(Float)  # PER
    roe = Column(Float)  # ROE

    # 순위 정보
    collection_rank = Column(Integer)  # Latest automatic collection universe, per US market or Korean board
    market_cap_rank = Column(Integer)  # 시가총액 순위

    # 기술적 지표
    ma90_price = Column(Float)  # 90일 이동평균가

    # 히스토리 데이터 캐시 (조인 없이 빠른 조회용)
    history_lookback_days = Column(Integer, nullable=False, default=0, server_default="0")
    history_records_count = Column(Integer, default=0)  # 수집된 히스토리 레코드 수

    # 델타 추적용 (최적화)
    history_updated_at = Column(DateTime)    # 히스토리 마지막 업데이트 시간
    signal_analyzed_at = Column(DateTime)    # 시그널 마지막 분석 시간
    ma_signal_analyzed_at = Column(DateTime)
    history_precision_version = Column(Integer, nullable=False, default=0, server_default="0")
    quote_updated_at = Column(DateTime)
    history_completed_date = Column(Date)
    signal_as_of_date = Column(Date)
    ma_signal_as_of_date = Column(Date)

    @property
    def freshness(self):
        from app.freshness import stock_freshness
        return stock_freshness(self)

    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    price_data = relationship("StockPrice", back_populates="stock", cascade="all, delete-orphan")
    daily_data = relationship("StockDailyData", back_populates="stock", cascade="all, delete-orphan")
    price_history = relationship("StockPriceHistory", back_populates="stock", cascade="all, delete-orphan")
    recovery_issue = relationship("RecoveryIssue", uselist=False, lazy="selectin", viewonly=True)

    @property
    def collection_paused(self):
        return self.recovery_issue is not None and self.recovery_issue.status == 'reviewed'

    @property
    def naver_symbol(self):
        """The Naver US crawler stores its Reuters identifier in sector."""
        import re
        if self.market == 'KR':
            return self.symbol
        candidate = (self.sector or '').strip()
        if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,39}', candidate):
            return None
        symbols = [s for s in (self.symbol, self.provider_symbol) if s]
        normalized = {re.sub(r'[\s/]', '', s).upper() for s in symbols}
        roots = {re.split(r'[\s/.]', s)[0].upper() for s in symbols}
        base = candidate.split('.')[0]
        if base.upper() in normalized or base.split('_')[0].upper() in roots:
            return candidate
        return None

class _Ma90SnapshotFields:
    session_date = Column(Date, primary_key=True)
    comparison_date = Column(Date, nullable=False)
    origin = Column(String(20), nullable=False)
    source_run_id = Column(String(100))
    recorded_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    target_count = Column(Integer, nullable=False)
    evaluated_count = Column(Integer, nullable=False)
    insufficient_count = Column(Integer, nullable=False)
    missing_count = Column(Integer, nullable=False)
    unverified_count = Column(Integer, nullable=False)
    matched_count = Column(Integer, nullable=False)
    new_count = Column(Integer, nullable=False)
    unknown_count = Column(Integer, nullable=False)


class Ma90Snapshot(_Ma90SnapshotFields, Base):
    __tablename__ = 'ma90_snapshots'


class KoreanMa90Snapshot(_Ma90SnapshotFields, Base):
    __tablename__ = 'kr_ma90_snapshots'


class _Ma90SnapshotItemFields:
    id = Column(Integer, primary_key=True)
    # Logical reference: historical records survive removal of a tracked stock.
    stock_id = Column(Integer, nullable=False, index=True)
    symbol = Column(String(20), nullable=False)
    name = Column(String(255), nullable=False)
    exchange = Column(String(50))
    naver_symbol = Column(String(40))
    market_cap = Column(Float)
    close_price = Column(Float, nullable=False)
    previous_close = Column(Float, nullable=False)
    ma90_price = Column(Float, nullable=False)
    distance_percent = Column(Float, nullable=False)
    volume = Column(BigInteger)
    comparison_close = Column(Float)
    comparison_ma90 = Column(Float)
    comparison_distance = Column(Float)
    weekly_status = Column(String(20), nullable=False)


class Ma90SnapshotItem(_Ma90SnapshotItemFields, Base):
    __tablename__ = 'ma90_snapshot_items'
    session_date = Column(Date, ForeignKey('ma90_snapshots.session_date', ondelete='CASCADE'), nullable=False, index=True)
    __table_args__ = (UniqueConstraint('session_date', 'stock_id', name='uq_ma90_snapshot_stock'),)


class KoreanMa90SnapshotItem(_Ma90SnapshotItemFields, Base):
    __tablename__ = 'kr_ma90_snapshot_items'
    session_date = Column(Date, ForeignKey('kr_ma90_snapshots.session_date', ondelete='CASCADE'), nullable=False, index=True)
    __table_args__ = (UniqueConstraint('session_date', 'stock_id', name='uq_kr_ma90_snapshot_stock'),)


class Ma200Snapshot(Base):
    __tablename__ = 'ma200_snapshots'
    session_date = Column(Date, primary_key=True)
    comparison_date = Column(Date, nullable=False)
    origin = Column(String(20), nullable=False)
    source_run_id = Column(String(100))
    recorded_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    target_count = Column(Integer, nullable=False)
    evaluated_count = Column(Integer, nullable=False)
    insufficient_count = Column(Integer, nullable=False)
    missing_count = Column(Integer, nullable=False)
    unverified_count = Column(Integer, nullable=False)
    matched_count = Column(Integer, nullable=False)
    new_count = Column(Integer, nullable=False)
    unknown_count = Column(Integer, nullable=False)


class Ma200SnapshotItem(Base):
    __tablename__ = 'ma200_snapshot_items'
    id = Column(Integer, primary_key=True)
    session_date = Column(Date, ForeignKey('ma200_snapshots.session_date', ondelete='CASCADE'), nullable=False, index=True)
    # Logical reference: historical records survive removal of a tracked stock.
    stock_id = Column(Integer, nullable=False, index=True)
    symbol = Column(String(20), nullable=False)
    name = Column(String(255), nullable=False)
    exchange = Column(String(50))
    naver_symbol = Column(String(40))
    market_cap = Column(Float)
    close_price = Column(Float, nullable=False)
    previous_close = Column(Float, nullable=False)
    ma200_price = Column(Float, nullable=False)
    distance_percent = Column(Float, nullable=False)
    volume = Column(BigInteger)
    comparison_close = Column(Float)
    comparison_ma200 = Column(Float)
    comparison_distance = Column(Float)
    weekly_status = Column(String(20), nullable=False)
    __table_args__ = (UniqueConstraint('session_date', 'stock_id', name='uq_ma200_snapshot_stock'),)


class Ma20090Snapshot(Base):
    __tablename__ = 'ma20090_snapshots'
    session_date = Column(Date, primary_key=True)
    comparison_date = Column(Date, nullable=False)
    origin = Column(String(20), nullable=False)
    source_run_id = Column(String(100))
    recorded_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    target_count = Column(Integer, nullable=False)
    evaluated_count = Column(Integer, nullable=False)
    insufficient_count = Column(Integer, nullable=False)
    missing_count = Column(Integer, nullable=False)
    unverified_count = Column(Integer, nullable=False)
    matched_count = Column(Integer, nullable=False)
    new_count = Column(Integer, nullable=False)
    unknown_count = Column(Integer, nullable=False)


class Ma20090SnapshotItem(Base):
    __tablename__ = 'ma20090_snapshot_items'
    id = Column(Integer, primary_key=True)
    session_date = Column(Date, ForeignKey('ma20090_snapshots.session_date', ondelete='CASCADE'), nullable=False, index=True)
    # Logical reference: historical records survive removal of a tracked stock.
    stock_id = Column(Integer, nullable=False, index=True)
    symbol = Column(String(20), nullable=False)
    name = Column(String(255), nullable=False)
    exchange = Column(String(50))
    naver_symbol = Column(String(40))
    market_cap = Column(Float)
    close_price = Column(Float, nullable=False)
    previous_close = Column(Float, nullable=False)
    ma200_price = Column(Float, nullable=False)
    ma90_price = Column(Float, nullable=False)
    ma90_distance_percent = Column(Float, nullable=False)
    distance_percent = Column(Float, nullable=False)
    volume = Column(BigInteger)
    comparison_close = Column(Float)
    comparison_ma200 = Column(Float)
    comparison_ma90 = Column(Float)
    comparison_ma90_distance = Column(Float)
    comparison_distance = Column(Float)
    weekly_status = Column(String(20), nullable=False)
    __table_args__ = (UniqueConstraint('session_date', 'stock_id', name='uq_ma20090_snapshot_stock'),)


class WeeklyRecommendation(Base):
    __tablename__ = 'weekly_recommendations'
    week_end = Column(Date, primary_key=True)
    week_start = Column(Date, nullable=False)
    published_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    methodology = Column(String(80), nullable=False)
    source_run_id = Column(String(100), nullable=False)
    previous_week_end = Column(Date)
    target_count = Column(Integer, nullable=False)
    evaluated_count = Column(Integer, nullable=False)
    proximity_count = Column(Integer, nullable=False)
    invalid_count = Column(Integer, nullable=False)
    candidate_count = Column(Integer, nullable=False)
    selected_count = Column(Integer, nullable=False)
    unverified_count = Column(Integer, nullable=False)
    insufficient_count = Column(Integer, nullable=False)
    missing_count = Column(Integer, nullable=False)


class WeeklyRecommendationItem(Base):
    __tablename__ = 'weekly_recommendation_items'
    id = Column(Integer, primary_key=True)
    week_end = Column(Date, ForeignKey('weekly_recommendations.week_end'), nullable=False, index=True)
    # Keep the published identity and ranking if the current stock is removed or renamed.
    stock_id = Column(Integer, nullable=False)
    rank = Column(Integer, nullable=False)
    symbol = Column(String(20), nullable=False)
    name = Column(String(255), nullable=False)
    exchange = Column(String(50))
    naver_symbol = Column(String(50))
    close_price = Column(Float, nullable=False)
    ma200_distance = Column(Float, nullable=False)
    ma90_distance = Column(Float, nullable=False)
    signal_count = Column(Integer, nullable=False)
    latest_signal_date = Column(Date, nullable=False)
    signals_json = Column(Text, nullable=False)
    average_turnover = Column(Float, nullable=False)
    daily_volatility = Column(Float, nullable=False)
    weekly_status = Column(String(20), nullable=False)
    __table_args__ = (
        UniqueConstraint('week_end', 'stock_id', name='uq_weekly_recommendation_stock'),
        UniqueConstraint('week_end', 'rank', name='uq_weekly_recommendation_rank'),
    )


class _WeeklyPatternReportFields:
    week_end = Column(Date, primary_key=True)
    week_start = Column(Date, nullable=False)
    published_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    methodology = Column(String(80), nullable=False)
    source_run_id = Column(String(100), nullable=False)
    previous_week_end = Column(Date)
    target_count = Column(Integer, nullable=False)
    evaluated_count = Column(Integer, nullable=False)
    sideways_count = Column(Integer, nullable=False)
    pattern_count = Column(Integer, nullable=False)
    invalid_count = Column(Integer, nullable=False)
    candidate_count = Column(Integer, nullable=False)
    selected_count = Column(Integer, nullable=False)
    unverified_count = Column(Integer, nullable=False)
    insufficient_count = Column(Integer, nullable=False)
    missing_count = Column(Integer, nullable=False)
    parameters_json = Column(Text, nullable=False)


class WeeklyPatternReport(_WeeklyPatternReportFields, Base):
    __tablename__ = 'weekly_pattern_reports'


class KoreanWeeklyPatternReport(_WeeklyPatternReportFields, Base):
    __tablename__ = 'kr_weekly_pattern_reports'


class _WeeklyPatternItemFields:
    id = Column(Integer, primary_key=True)
    stock_id = Column(Integer, nullable=False)
    rank = Column(Integer, nullable=False)
    symbol = Column(String(20), nullable=False)
    name = Column(String(255), nullable=False)
    exchange = Column(String(50))
    naver_symbol = Column(String(50))
    close_price = Column(Float, nullable=False)
    ma200_distance = Column(Float, nullable=False)
    ma90_distance = Column(Float, nullable=False)
    signal_count = Column(Integer, nullable=False)
    latest_signal_date = Column(Date, nullable=False)
    signals_json = Column(Text, nullable=False)
    pattern_json = Column(Text, nullable=False)
    average_turnover = Column(Float, nullable=False)
    daily_volatility = Column(Float, nullable=False)
    weekly_status = Column(String(20), nullable=False)


class WeeklyPatternItem(_WeeklyPatternItemFields, Base):
    __tablename__ = 'weekly_pattern_items'
    week_end = Column(Date, ForeignKey('weekly_pattern_reports.week_end'), nullable=False, index=True)
    __table_args__ = (
        UniqueConstraint('week_end', 'stock_id', name='uq_weekly_pattern_stock'),
        UniqueConstraint('week_end', 'rank', name='uq_weekly_pattern_rank'),
    )


class KoreanWeeklyPatternItem(_WeeklyPatternItemFields, Base):
    __tablename__ = 'kr_weekly_pattern_items'
    week_end = Column(Date, ForeignKey('kr_weekly_pattern_reports.week_end'), nullable=False, index=True)
    __table_args__ = (
        UniqueConstraint('week_end', 'stock_id', name='uq_kr_weekly_pattern_stock'),
        UniqueConstraint('week_end', 'rank', name='uq_kr_weekly_pattern_rank'),
    )


class WeeklyBreakoutReport(Base):
    __tablename__ = 'weekly_breakout_reports'
    market = Column(String(2), primary_key=True)
    week_end = Column(Date, primary_key=True)
    week_start = Column(Date, nullable=False)
    published_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    methodology = Column(String(80), nullable=False)
    source_run_id = Column(String(100), nullable=False)
    previous_week_end = Column(Date)
    target_count = Column(Integer, nullable=False)
    evaluated_count = Column(Integer, nullable=False)
    near_count = Column(Integer, nullable=False)
    breakout_count = Column(Integer, nullable=False)
    invalid_count = Column(Integer, nullable=False)
    candidate_count = Column(Integer, nullable=False)
    selected_count = Column(Integer, nullable=False)
    unverified_count = Column(Integer, nullable=False)
    insufficient_count = Column(Integer, nullable=False)
    missing_count = Column(Integer, nullable=False)
    parameters_json = Column(Text, nullable=False)


class WeeklyBreakoutItem(Base):
    __tablename__ = 'weekly_breakout_items'
    __table_args__ = (
        ForeignKeyConstraint(['market', 'week_end'], ['weekly_breakout_reports.market', 'weekly_breakout_reports.week_end']),
        UniqueConstraint('market', 'week_end', 'stock_id', name='uq_weekly_breakout_stock'),
        UniqueConstraint('market', 'week_end', 'rank', name='uq_weekly_breakout_rank'),
    )
    market = Column(String(2), nullable=False)
    week_end = Column(Date, nullable=False)
    id = Column(Integer, primary_key=True)
    stock_id = Column(Integer, nullable=False)
    rank = Column(Integer, nullable=False)
    symbol = Column(String(20), nullable=False)
    name = Column(String(255), nullable=False)
    exchange = Column(String(50))
    naver_symbol = Column(String(50))
    close_price = Column(Float, nullable=False)
    ma90_distance = Column(Float, nullable=False)
    signal_count = Column(Integer, nullable=False)
    latest_signal_date = Column(Date, nullable=False)
    signals_json = Column(Text, nullable=False)
    pattern_json = Column(Text, nullable=False)
    average_turnover = Column(Float, nullable=False)
    daily_volatility = Column(Float, nullable=False)
    weekly_status = Column(String(20), nullable=False)


class StockPrice(Base):
    __tablename__ = "stock_prices"

    id = Column(Integer, primary_key=True, index=True)
    stock_id = Column(Integer, ForeignKey("stocks.id"), nullable=False)
    date = Column(Date, nullable=False, index=True)
    open = Column(Float)
    high = Column(Float)
    low = Column(Float)
    close = Column(Float, nullable=False)
    volume = Column(Float)
    change = Column(Float)
    change_percent = Column(Float)
    created_at = Column(DateTime, default=datetime.utcnow)

    stock = relationship("Stock", back_populates="price_data")

    __table_args__ = (
        {'extend_existing': True}
    )

class StockDailyData(Base):
    __tablename__ = "stock_daily_data"

    id = Column(Integer, primary_key=True, index=True)
    stock_id = Column(Integer, ForeignKey("stocks.id"), nullable=False)
    date = Column(Date, nullable=False, index=True)

    # 재무 지표
    per = Column(Float)  # Price to Earnings Ratio
    pbr = Column(Float)  # Price to Book Ratio
    roe = Column(Float)  # Return on Equity
    eps = Column(Float)  # Earnings Per Share
    dividend_yield = Column(Float)

    # 기술적 지표
    ma5 = Column(Float)   # 5일 이동평균
    ma20 = Column(Float)  # 20일 이동평균
    ma60 = Column(Float)  # 60일 이동평균
    ma120 = Column(Float) # 120일 이동평균
    rsi = Column(Float)   # Relative Strength Index

    # 추가 정보
    foreign_ownership = Column(Float)  # 외국인 보유율 (한국 주식)
    institution_ownership = Column(Float)  # 기관 보유율

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    stock = relationship("Stock", back_populates="daily_data")

    __table_args__ = (
        {'extend_existing': True}
    )

class StockPriceHistory(Base):
    __tablename__ = "stock_price_history"

    id = Column(Integer, primary_key=True, index=True)
    stock_id = Column(Integer, ForeignKey("stocks.id"), nullable=False, index=True)
    date = Column(Date, nullable=False, index=True)

    # 가격 정보
    open_price = Column(Float)  # 시가 (미국 주식 소수점 보존)
    high_price = Column(Float)
    low_price = Column(Float)
    close_price = Column(Float)
    volume = Column(BigInteger)   # 거래량

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # 관계 설정
    stock = relationship("Stock", back_populates="price_history")

    __table_args__ = (
        UniqueConstraint('stock_id', 'date', name='unique_stock_date'),
        Index('idx_stock_date', 'stock_id', 'date'),
        {'extend_existing': True}
    )

class CrawlingLog(Base):
    __tablename__ = "crawling_logs"

    id = Column(Integer, primary_key=True, index=True)
    stock_symbol = Column(String(20))
    market = Column(String(10))
    status = Column(String(20))  # SUCCESS, FAILED, PARTIAL
    message = Column(Text)
    crawled_at = Column(DateTime, default=datetime.utcnow)
    duration_seconds = Column(Float)


class StockTag(Base):
    __tablename__ = "stock_tags"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(50), nullable=False, index=True)  # owned, recommended, watching, near_ma90
    display_name = Column(String(100), nullable=False)  # 보유중, 추천종목, 관찰종목, 90일선 근처
    color = Column(String(20))  # primary, gain, loss, muted
    icon = Column(String(50))  # lucide icon 이름
    order = Column(Integer, default=0)  # 표시 순서
    is_active = Column(Boolean, default=True)
    user_token = Column(String(255), nullable=True, index=True)  # 사용자 토큰 (NULL이면 시스템 태그)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # 관계 설정
    assignments = relationship("StockTagAssignment", back_populates="tag", cascade="all, delete-orphan")

    __table_args__ = (
        UniqueConstraint('name', 'user_token', name='unique_tag_per_user'),
        {'extend_existing': True}
    )

class StockTagAssignment(Base):
    __tablename__ = "stock_tag_assignments"

    id = Column(Integer, primary_key=True, index=True)
    stock_id = Column(Integer, ForeignKey("stocks.id"), nullable=False, index=True)
    tag_id = Column(Integer, ForeignKey("stock_tags.id"), nullable=False, index=True)
    user_token = Column(String(255), nullable=True, index=True)  # 사용자 토큰
    created_at = Column(DateTime, default=datetime.utcnow)

    # 관계 설정
    stock = relationship("Stock")
    tag = relationship("StockTag", back_populates="assignments")

    __table_args__ = (
        UniqueConstraint('stock_id', 'tag_id', 'user_token', name='unique_stock_tag_user'),
        {'extend_existing': True}
    )

class StockSignal(Base):
    """매매 시그널 분석 결과 저장"""
    __tablename__ = "stock_signals"

    id = Column(Integer, primary_key=True, index=True)
    stock_id = Column(Integer, ForeignKey("stocks.id"), nullable=False, index=True)

    # 시그널 정보
    signal_type = Column(String(20), nullable=False)  # "buy", "sell", "hold"
    signal_date = Column(Date, nullable=False, index=True)  # 시그널 발생 날짜
    signal_price = Column(Float, nullable=False)  # 시그널 발생 시 가격

    # 전략 정보
    strategy_name = Column(String(50), nullable=False)  # "breakout_pullback"
    ma_period = Column(Integer, nullable=False, default=0, server_default="0")

    # 성과 정보
    current_price = Column(Float)  # 현재 가격
    return_percent = Column(Float)  # 수익률 (%)

    # 시그널 세부 정보 (JSON)
    details = Column(Text)  # JSON 형태로 저장 (breakout_date, pullback_date 등)

    # 메타 정보
    is_active = Column(Boolean, default=True, nullable=False)  # 활성 시그널 여부
    analyzed_at = Column(DateTime, default=datetime.utcnow, index=True)  # 분석 시간
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # 관계 설정
    stock = relationship("Stock")

    __table_args__ = (
        # 같은 종목, 같은 날짜, 같은 전략에 대해서는 하나의 시그널만 저장
        UniqueConstraint('stock_id', 'signal_date', 'strategy_name', 'ma_period', name='unique_stock_signal'),
        # 분석 시간과 활성 상태로 검색을 위한 복합 인덱스
        Index('idx_signal_analyzed_active', 'analyzed_at', 'is_active'),
        # 시그널 타입과 날짜로 검색을 위한 복합 인덱스
        Index('idx_signal_type_date', 'signal_type', 'signal_date'),
        {'extend_existing': True}
    )

class TaskProgress(Base):
    """백그라운드 작업 진행 상황 추적"""
    __tablename__ = "task_progress"

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(String(100), unique=True, nullable=False, index=True)  # UUID
    task_type = Column(String(50), nullable=False)  # "history_collection", "signal_analysis"

    # 진행 상황
    status = Column(String(20), nullable=False)  # "running", "completed", "failed"
    total_items = Column(Integer, default=0)
    current_item = Column(Integer, default=0)
    current_stock_name = Column(String(255))  # 현재 처리 중인 종목

    # 결과
    success_count = Column(Integer, default=0)
    failed_count = Column(Integer, default=0)
    message = Column(Text)  # 상태 메시지
    error_message = Column(Text)  # 에러 메시지

    # 시간
    started_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    completed_at = Column(DateTime)

    __table_args__ = (
        # 최신 작업 조회를 위한 인덱스
        Index('idx_task_started', 'started_at'),
        Index('idx_task_status', 'status'),
        {'extend_existing': True}
    )


class HistoryCollectionLog(Base):
    """히스토리 수집 개별 종목 로그"""
    __tablename__ = "history_collection_logs"

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(String(100), nullable=False, index=True)  # TaskProgress의 task_id

    # 종목 정보
    stock_id = Column(Integer, ForeignKey("stocks.id"), nullable=False)
    stock_symbol = Column(String(50), nullable=False)
    stock_name = Column(String(255), nullable=False)

    # 수집 결과
    status = Column(String(20), nullable=False)  # "success", "failed"
    records_saved = Column(Integer, default=0)
    error_message = Column(Text)

    # 시간
    started_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    completed_at = Column(DateTime)

    # 관계
    stock = relationship("Stock", backref="collection_logs")

    __table_args__ = (
        Index('idx_log_task_id', 'task_id'),
        Index('idx_log_status', 'status'),
        Index('idx_log_task_status', 'task_id', 'status'),  # 실패 조회용
        {'extend_existing': True}
    )


class StockCrawlLog(Base):
    """주식 목록 크롤링 로그 (간단한 히스토리)"""
    __tablename__ = "stock_crawl_logs"

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(String(100), nullable=False, index=True)

    # 크롤링 결과
    status = Column(String(20), nullable=False)  # "running", "completed", "failed"
    market = Column(String(10), nullable=False)  # "US", "KR", "ALL"
    total_count = Column(Integer, default=0)
    success_count = Column(Integer, default=0)
    failed_count = Column(Integer, default=0)
    new_count = Column(Integer, default=0)      # 신규 종목 수
    updated_count = Column(Integer, default=0)  # 업데이트 종목 수

    # 시간
    started_at = Column(DateTime, default=datetime.utcnow)
    completed_at = Column(DateTime)

    __table_args__ = (
        Index('idx_crawl_log_started', 'started_at'),
        {'extend_existing': True}
    )


class ApiTokenCache(Base):
    """API 토큰 캐시 (KIS 등 외부 API용)"""
    __tablename__ = "api_token_cache"

    id = Column(Integer, primary_key=True, index=True)
    provider = Column(String(50), nullable=False)  # 'kis', 'naver' 등
    cache_key = Column(String(100), nullable=False)  # 앱키 기반 해시
    access_token = Column(Text, nullable=False)
    expired_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint('provider', 'cache_key', name='uq_provider_cache_key'),
        {'extend_existing': True}
    )


class TokenRefreshState(Base):
    """Durable provider cooldown survives worker restarts and failed requests."""
    __tablename__ = "token_refresh_states"
    key = Column(String(64), primary_key=True)
    next_attempt_at = Column(DateTime)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class PipelineRun(Base):
    __tablename__ = "pipeline_runs"
    market = Column(String(2), nullable=False, default="US", server_default="US")
    quote_attempts = Column(Integer, nullable=False, default=0, server_default="0")
    id = Column(String(100), primary_key=True, default=lambda: str(uuid.uuid4()))
    daily_key = Column(String(40), unique=True)
    active_key = Column(String(10), unique=True)
    scope = Column(String(10), nullable=False, default="all")
    session_date = Column(Date, nullable=False)
    days = Column(Integer, nullable=False, default=180)
    refresh_days = Column(Integer, nullable=False, default=0, server_default='0')
    stage = Column(String(20), nullable=False, default="quotes")
    status = Column(String(20), nullable=False, default="queued")
    lease_token = Column(String(100))
    lease_until = Column(DateTime)
    next_attempt_at = Column(DateTime)
    last_dispatched_at = Column(DateTime)
    error_message = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    completed_at = Column(DateTime)
    cancel_requested = Column(Boolean, nullable=False, default=False)


class PipelineItem(Base):
    __tablename__ = "pipeline_items"
    id = Column(Integer, primary_key=True)
    run_id = Column(String(100), ForeignKey("pipeline_runs.id"), nullable=False, index=True)
    stock_id = Column(Integer, ForeignKey("stocks.id"), nullable=False)
    history_status = Column(String(10), nullable=False, default="pending")
    signals_status = Column(String(10), nullable=False, default="pending")
    ma_status = Column(String(10), nullable=False, default="pending")
    history_attempts = Column(Integer, nullable=False, default=0)
    signals_attempts = Column(Integer, nullable=False, default=0)
    ma_attempts = Column(Integer, nullable=False, default=0)
    error_message = Column(Text)
    __table_args__ = (UniqueConstraint("run_id", "stock_id", name="uq_pipeline_stock"),)


class RecoveryIssue(Base):
    __tablename__ = "recovery_issues"
    stock_id = Column(Integer, ForeignKey("stocks.id"), primary_key=True)
    reason = Column(String(40), nullable=False)
    status = Column(String(20), nullable=False, default="open")
    message = Column(Text)
    notes = Column(Text)
    attempts = Column(Integer, nullable=False, default=0)
    first_seen_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    last_seen_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    resolved_at = Column(DateTime)


class OperationalAlert(Base):
    __tablename__ = "operational_alerts"
    key = Column(String(100), primary_key=True)
    severity = Column(String(10), nullable=False, default="warning")
    title = Column(String(255), nullable=False)
    detail = Column(Text)
    status = Column(String(20), nullable=False, default="open")
    acknowledged_at = Column(DateTime)
    first_seen_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    last_seen_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    resolved_at = Column(DateTime)


class ServiceCheck(Base):
    __tablename__ = "service_checks"
    name = Column(String(30), primary_key=True)
    healthy = Column(Boolean, nullable=False, default=True)
    failures = Column(Integer, nullable=False, default=0)
    detail = Column(String(255))
    checked_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    last_success_at = Column(DateTime)


class PositionFields:
    """One confirmed entry, at most one partial exit, then a final exit."""
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    market = Column(String(10), nullable=False)
    stock_id = Column(Integer, ForeignKey('stocks.id'), nullable=False)
    breakout = Column(Date)
    bought = Column(Date, nullable=False)
    price = Column(Float, nullable=False)
    quantity = Column(Integer, nullable=False)
    partial = Column(Date)
    partial_price = Column(Float)
    closed = Column(Date)
    close_price = Column(Float)

    @declared_attr
    def stock(cls):
        return relationship('Stock')

    @property
    def remaining(self):
        return 0 if self.closed else self.quantity - (self.quantity // 2 if self.partial else 0)


class TradePosition(PositionFields, Base):
    __tablename__ = 'trade_positions'
    __table_args__ = (
        UniqueConstraint('user_id', 'market', 'bought', name='uq_trade_day'),
        UniqueConstraint('user_id', 'stock_id', 'breakout', name='uq_trade_breakout'),
    )


class PaperPosition(PositionFields, Base):
    __tablename__ = 'paper_positions'
    close_reason = Column(String(100))
    __table_args__ = (
        UniqueConstraint('user_id', 'market', 'bought', name='uq_paper_day'),
        UniqueConstraint('user_id', 'stock_id', 'breakout', name='uq_paper_breakout'),
    )


class PaperSession(Base):
    """A frozen decision and its next-open outcome. NULL outcome means outstanding."""
    __tablename__ = 'paper_sessions'
    user_id = Column(Integer, ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    market = Column(String(10), primary_key=True)
    day = Column(Date, primary_key=True)
    target = Column(Date, nullable=False)
    plan = Column(JSON, nullable=False)
    outcome = Column(JSON(none_as_null=True))
