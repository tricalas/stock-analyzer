# Stock Analyzer - 오스카투자 📈

미국 주식 시장의 종목 정보를 실시간으로 추적하고 분석하는 웹 애플리케이션입니다.

## 주요 기능 ✨

- 🇺🇸 **미국 주식 정보**: 네이버 금융 API를 통해 NASDAQ, NYSE 주식 정보를 실시간 수집
- ⭐ **즐겨찾기**: 관심 종목을 즐겨찾기에 추가하여 쉽게 관리
- 👎 **싫어요**: 관심 없는 종목을 필터링
- 📊 **다양한 지표**: 시가총액, 거래량, 등락률 등 핵심 정보 제공
- 📈 **90일 이동평균선**: 기술적 분석을 위한 90일 이동평균 대비 현재가 비율 표시
- 🔄 **수동 업데이트**: 필요할 때 언제든지 최신 데이터로 업데이트
- 📱 **반응형 디자인**: 모바일, 태블릿, 데스크톱 모든 기기에서 사용 가능

## 주간 종목추천 (`/recommendations`)

- 방법 `decline-recovery-consolidation-v2`: 기준일까지 최근 252거래일 안에서 **30% 이상 하락하고 저점이 당시 MA200 아래 → 저점 이후 종가가 당시 MA200 위 20거래일 연속 유지 → 안착 이후 고점에서 조정 → 최근 10거래일 MA90 근처 횡보** 순서를 모두 확인합니다. 현재 종가는 같은 하락 구간의 최저 종가보다 20% 이상 높아야 합니다.
- 횡보: 현재 종가와 MA90의 이격 ±3% 이내, 최근 10일 중 8일 이상 각 날짜 MA90 ±3%, 10일 최고/최저 종가 비율 1.08 이하, 시작 종가 대비 현재 등락 ±3% 이내. 모든 경계는 포함하고, MA200 안착은 매일 종가가 이동평균보다 엄격히 높아야 합니다. 고점·저점·안착·조정 고점은 횡보 시작 전에 위치합니다.
- 과거 시점의 MA200을 위해 **451거래일**(패턴 252+준비 199)의 연속 확정 일봉을 검증합니다. 현재 MA200 ±2%는 후보 필터가 아닙니다. 먼저 99거래일로 MA90 횡보 후보를 찾고, 부족한 종목에만 730일 과거 수집을 내구성 작업 `weekly-pattern-history:YYYY-MM-DD`로 한 번 요청합니다. 확장 수집·후속 분석 중에는 발행하지 않습니다. 신규 상장처럼 2년 요청 후에도 짧은 이력은 제외하고 같은 요청을 반복하지 않습니다.
- 패턴 통과 후 최근 5거래일 **20/60일 골든크로스·90일선 상향 돌파·하락 추세선 돌파** 중 하나 이상을 요구합니다. 기존과 같은 205거래일 신호 준비 구간을 사용하고 현재 저장된 시그널·기준일 이후 일봉은 계산에 섞지 않습니다.
- 순위는 신호 종류 수 → 최근 신호일 → 20일 평균 종가×거래량 → 티커 순입니다. 최대 10개이며 조건 미달로 자리를 채우지 않습니다. 예상 수익률·승률 점수가 아닙니다.
- `weekly_pattern_reports/items`에 고점·저점·하락률·반등률·안착 시작/종료·조정 고점·횡보 범위/근접 일수 및 매수 신호를 동결합니다. 이전 방법의 `weekly_recommendations/items` 기록은 별도 보존하며 새 API 결과와 섞거나 신규/유지 비교에 사용하지 않습니다. 이미 발행한 같은 버전의 기록은 후속 수집으로 변경하지 않습니다.
- 매주 마지막 미국 거래일의 수집·분석 완료 후 스케줄러가 발행합니다. 개인 제외·에러·삭제 태그는 조회 시 숨기되 순위는 유지합니다. 종목명은 자체 상세 분석, 차트 배지는 네이버 현재 차트를 엽니다.
- API: 인증된 `GET /api/recommendations/weeks`, `GET /api/recommendations?week_end=YYYY-MM-DD&search=...`; 관리자 `POST /api/recommendations/generate`. GET은 수집이나 추천 생성을 실행하지 않습니다. 마이그레이션 `0009_weekly_patterns`는 새 테이블만 추가합니다.

## 기술 스택 🛠

### Backend
- **FastAPI 0.162.0**: 고성능 Python 웹 프레임워크
- **SQLAlchemy**: ORM 및 데이터베이스 관리
- **APScheduler**: 크롤링 스케줄러
- **BeautifulSoup4 & Requests**: 웹 크롤링
- **PostgreSQL / SQLite**: 운영 / 로컬 데이터베이스
- **Python 3.11+**

### Frontend
- **Next.js 16.4.5**: React 기반 풀스택 프레임워크
- **React 19.2.3**: UI 라이브러리
- **TypeScript**: 타입 안정성
- **TailwindCSS**: 스타일링
- **React Query**: 서버 상태 관리
- **shadcn/ui**: UI 컴포넌트 라이브러리
- **Lucide React**: 아이콘
- **Axios**: HTTP 클라이언트

## 설치 및 실행 🚀

### Prerequisites
- Python 3.11+
- Node.js 24
- npm or yarn

### 1. 저장소 클론

```bash
git clone https://github.com/YOUR_USERNAME/stock-analyzer.git
cd stock-analyzer
```

### 2. Backend 설치 및 실행

```bash
cd backend
python3 -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate
pip install -r requirements.txt

# 환경 변수 설정
cp .env.example .env
# .env 파일을 편집하여 필요한 설정을 입력하세요

# DB 스키마 준비
python -m app.migrate

# 서버 실행
python3 -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 3. Frontend 설치 및 실행

새 터미널을 열고:

```bash
cd frontend
npm install
# or
yarn install

# 환경 변수 설정
cp .env.example .env.local
# .env.local 파일에서 API URL을 설정하세요

# 개발 서버 실행
npm run dev
# or
yarn dev
```

브라우저에서 `http://localhost:3000` 접속

## Vercel 배포 🚀

### 프론트엔드 배포

1. GitHub에 코드 푸시
2. [Vercel](https://vercel.com)에 로그인
3. "New Project" 클릭
4. GitHub 저장소 선택
5. Framework Preset: **Next.js** 선택
6. Root Directory: **`frontend`** 로 설정
7. 환경 변수 추가:
   - `NEXT_PUBLIC_API_URL`: 백엔드 API URL (예: `https://your-backend.railway.app`)
8. "Deploy" 클릭

### 백엔드 배포 옵션

백엔드는 다음 플랫폼 중 하나에 배포할 수 있습니다:

#### Railway (추천)
1. [Railway](https://railway.app) 가입
2. "New Project" > "Deploy from GitHub repo"
3. 저장소 선택
4. Root Directory: `backend`
5. 환경 변수 설정
6. Deploy

#### Render
1. [Render](https://render.com) 가입
2. "New Web Service"
3. GitHub 저장소 연결
4. Root Directory: `backend`
5. Build Command: `pip install -r requirements.txt`
6. Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`

#### 기타 옵션
- Heroku
- AWS EC2
- Google Cloud Platform
- DigitalOcean

배포 완료 후 Vercel 프로젝트의 환경 변수에서 `NEXT_PUBLIC_API_URL`을 백엔드 URL로 업데이트하세요.

## 환경 변수 ⚙️

### Frontend (.env.local)
```env
NEXT_PUBLIC_API_URL=http://localhost:8000  # 로컬 개발
# NEXT_PUBLIC_API_URL=https://your-backend-url.com  # 프로덕션
```

로컬 미리보기에서 실서비스 계정으로 로그인하려면 `frontend/.env.local`에 다음 두 값을 설정하고 개발 서버를 다시 시작합니다. 프로덕션 빌드로 미리 볼 때는 다시 빌드합니다. 로그인과 주식 데이터 요청은 로컬 서버를 거쳐 지정한 백엔드로 전달됩니다.

```env
NEXT_PUBLIC_API_URL=/backend
LOCAL_API_PROXY_URL=https://your-backend-url.com
```

### Backend (.env)
```env
DATABASE_URL=postgresql://user:password@localhost/stock_analyzer
REDIS_URL=redis://localhost:6379
SECRET_KEY=your-secret-key-here
CORS_ORIGINS=http://localhost:3000,https://your-frontend.vercel.app
```

## 프로젝트 구조 📁

```
stock-analyzer/
├── frontend/              # Next.js 프론트엔드
│   ├── src/
│   │   ├── app/          # Next.js App Router
│   │   ├── components/   # React 컴포넌트
│   │   └── lib/          # 유틸리티 및 API
│   ├── public/           # 정적 파일
│   └── package.json
├── backend/               # FastAPI 백엔드
│   ├── app/
│   │   ├── crawlers/     # 웹 크롤러
│   │   ├── models.py     # DB 모델
│   │   ├── schemas.py    # Pydantic 스키마
│   │   └── main.py       # FastAPI 앱
│   └── requirements.txt
├── vercel.json           # Vercel 설정
└── README.md
```

## 기여 🤝

Pull Request는 언제나 환영합니다!

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 라이선스 📄

MIT License

## 문의 📧

질문이나 제안사항이 있으시면 GitHub Issues를 이용해주세요.


### 날짜별 90일선 스크리너

`/ma90`은 확정된 미국 일봉 90거래일의 단순평균 대비 종가가 ±2% 이내인 종목을 날짜별로 저장합니다. 기본 목록인 **주간 신규**는 선택일 D의 조건은 충족하지만 D−7일(휴장 시 직전 미국 거래일)에는 조건을 충족하지 않았던 종목입니다. 비교일의 90거래일 자료가 불완전하면 `unknown`으로 분리하며 신규에 포함하지 않습니다. 장중 일봉, 누락 일봉, 검증되지 않은 미국 가격은 판정하지 않습니다.

독립 scheduler의 1분 상태 점검에서 최신 완료 거래일의 수집 파이프라인이 `completed` 또는 `partial`로 끝난 뒤 기록합니다. 같은 실행은 다시 계산하지 않으며, 최신일의 복구 실행이 끝나면 그날 기록을 갱신합니다. 저장 실패는 운영 알림에 표시하고 다음 점검에서 재시도합니다. 최근 45일 내 완료된 수집의 누락 기록도 점검당 하루씩 재구성합니다. 과거 날짜의 저장된 가격과 주간 판정은 현재 시세나 개인 태그 변경으로 바뀌지 않습니다. 삭제된 종목 기록은 보관하되 현재 정보에 연결하지 않습니다.

인증된 읽기 API: `GET /api/ma90/dates`, `GET /api/ma90/snapshots?session_date=2026-12-04&mode=new` (`mode`: `new`, `all`, `continuing`, `unknown`; `search`, `skip`, `limit` 지원). 개인의 제외·에러·삭제 태그는 저장된 판정 이후에 표시에서만 적용합니다. 시총 내림차순이며 시총도 기록 당시 값입니다.

최초 이력 생성은 관리자 전용 `POST /api/ma90/snapshots/rebuild`에 `{"sessions":20}`을 전달합니다(최대 30거래일). 없는 날짜만 보유 일봉으로 재구성하며 기존 기록을 덮어쓰지 않습니다. 재구성된 기록은 당시의 원래 종목 구성과 시총을 복원한 것이 아니므로 화면에 이 한계를 표시합니다. Alembic `0005_ma90_snapshots`는 이력 테이블 두 개만 추가합니다.

### 200/90일선 스크리너

`/ma200`의 **200/90일** 화면은 기준일 종가가 200거래일 이동평균선과 90거래일 이동평균선 각각의 ±2% 범위에 **동시에** 들어오는 종목을 저장합니다. 두 조건의 교집합이며, 기준일과 일주일 전 비교일 모두 같은 교집합 조건으로 판정합니다. 비교일에는 200일 조건만 충족하고 기준일에는 둘 다 충족하면 주간 신규입니다. 비교일의 필수 일봉이 부족하면 신규로 분류하지 않습니다.

`GET /api/ma200/dates`, `GET /api/ma200/snapshots`, 관리자 전용 `POST /api/ma200/snapshots/rebuild`의 날짜·필터·페이지 규약은 유지합니다. `periods`와 종목의 `ma_periods`는 `[200, 90]`입니다. `ma_price`, `ma_percentage`는 200일 기준이고, `ma90_price`, `ma90_percentage`는 같은 날짜의 90일 기준입니다. `ma_comparison_ma90_percentage`는 비교일의 90일 이격률입니다. 두 평균·이격률과 주간 판정은 기록 시점 값으로 보존하며 화면에서 함께 표시합니다. 독립 `/ma90`과 그 기존 응답 필드는 유지합니다.

200일 비교에 충분한 가격을 확보하도록 정기 수집의 최소 조회 기간은 달력 기준 365일입니다. 225거래일 미만의 종목은 `history_lookback_days`가 365일 미만일 때 한 번 전체 기간을 확장 수집하고, 이후에는 기존 증분 수집을 이어갑니다. 상장 기간이 짧은 종목의 상장 이전 가격을 매일 재요청하지 않습니다. 최초 자동 기록은 확장 수집 실행이 완료된 후 시작하고, 이후 일반 복구 실행도 반영합니다.

`0007_ma20090_snapshots`는 동시 충족 기록을 위한 별도 테이블만 추가합니다. 이전 200일 단독 조건 기록은 원본 테이블에 보존하고, 새 화면의 과거 날짜는 보유한 확정 일봉으로 새 조건에 맞춰 재구성합니다. 기존 90일 기록, 원본 가격, 사용자·개인 태그는 변경하지 않습니다.
