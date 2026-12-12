# Tricalas Space · 홈과 주식 분석

공개 첫 페이지(`/`)에서 사이트 이름과 관심사 카드를 한눈에 볼 수 있다. 왼쪽 아이콘을 선택하면 옆 열에 해당 관심사의 메뉴가 나타난다. 메뉴를 누르면 해당 화면으로 이동한다. 새 관심사는 [관심사 목록](../frontend/src/components/space-dashboard/interests.ts)에 제목, 설명, 주소, 아이콘, 메뉴를 등록한다.

주식 분석 카드는 별도 대시보드(`/stocks/dashboard`)로 연결된다. 로그인이 필요하면 기존 PIN 인증 후 해당 대시보드에 도착한다. 이 화면은 공식 shadcn/ui New York v4 dashboard-01의 카드와 표, sidebar-09의 2단 사이드바를 사용한다. 미국 시가총액 상위 종목은 기존 주식 API에서 가져온다. 종목 목록(`/stocks`), 주간 추천, 시그널, 백테스트를 열거나 ‘공간 홈’으로 돌아갈 수 있다.

[2단 사이드바](https://ui.shadcn.com/view/new-york-v4/sidebar-09) · [대시보드](https://ui.shadcn.com/view/new-york-v4/dashboard-01) · [라이선스](../frontend/src/components/space-dashboard/LICENSE)
