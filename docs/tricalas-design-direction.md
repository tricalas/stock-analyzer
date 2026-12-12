# Tricalas Space · Gyre 디자인 방향

2026년 12월 13일

Tricalas Space는 운영자가 관심을 두는 것을 자유롭게 담고 시간이 지나며 넓혀 가는 개인 공간이다. 기존 주식 분석은 그중 한 관심사다. 새로운 주제는 실제로 담을 것이 생길 때 자연스럽게 더한다.

## 첫 화면

Gyre의 이미지 나선을 여러 관심사로 통하는 입구로 쓴다. 중앙에는 밝은 글자로 Tricalas Space와 ‘둘러보기’를 고정한다. 주변 이미지는 운영자가 지금 보여주고 싶은 글이나 작업, 도구에 연결할 수 있다. 이미지에 대응하는 제목은 목록에서도 읽고 선택할 수 있게 한다. [홈 데모](https://gyre.framer.website/) · [목록 데모](https://gyre.framer.website/work)

## 둘러보기와 상세 화면

‘둘러보기’에서는 여러 관심사의 항목을 한 목록에서 만난다. 대표 이미지가 없는 항목도 제목으로 실을 수 있다. 글은 본문을 편하게 읽는 지면으로, 사진은 크게 보는 화면으로, 직접 만든 도구는 사용할 수 있는 화면으로 연결한다. 주식 분석에 들어가면 기존 종목 목록과 차트를 이용한다.

사이트 전반에서 한글 메뉴와 주요 본문은 일반 고딕 17px부터 검토하고 글자 뒤는 단색으로 둔다. 주식 표에서는 숫자 폭과 오른쪽 정렬을 맞춘다. 모바일에서는 첫 화면 이미지 수를 줄이고, 움직임 줄이기 설정에서도 같은 링크를 제공한다.

Gyre는 현재 Next.js 사이트의 시각 레퍼런스로 삼는다. 글·사진·도구는 가능한 표현 형식의 예시다. 구체적인 관심사, 메뉴 이름, 첫 화면에 실을 항목은 다음 콘텐츠 기획에서 결정한다.

## 첫 구현

홈(`/`)과 컬렉션(`/#collection`)은 로그인 없이 볼 수 있다. 컬렉션의 첫 항목인 주식 분석(`/stocks`)에 들어갈 때 기존 PIN 인증을 사용한다. 앞으로 추가할 항목은 홈의 `collection` 목록에 제목, 설명, 연결할 주소를 등록한다.

홈의 사진 여섯 장은 공간의 분위기를 위한 이미지다. 드래그, 스크롤, 좌우 회전 버튼으로 배치를 바꿀 수 있다. 움직임 줄이기 설정에서는 정지된 구도로 표시한다. 이미지는 내장 ImageGen으로 제작하고 `frontend/public/space/`에 WebP로 저장했다.

<details>
<summary>이미지 제작 프롬프트</summary>

A full bleed fine-art photographic contact sheet in a perfect 3 columns by 2 rows grid of SIX different editorial photographs, no gaps, no borders, no text, no letters, no typography. Wide 3:2 sheet. Each square cell is deliberately filled edge to edge, cut at exactly thirds and halves. Top left: graphic closeup of scarlet orange corrugated curved metal facade, deep crimson shadows. Top middle: moonlit electric cobalt blue alpine mountain ridgelines. Top right: liquid chrome disc sculpture reflecting pale lavender studio lighting. Bottom left: close-up of a lime green fern against forest green, hard flash and organic grain. Bottom middle: minimalist honey amber translucent glass discs, rich amber backdrop with light caustics. Bottom right: monochrome silver brutalist spiral staircase, deep black shadows. Premium, intensely graphic, bold, modern artist portfolio photography, intentional composition and fine analog grain.

</details>
