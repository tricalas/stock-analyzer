import { Bot, ChartNoAxesCombined, List, ListChecks, Network, Star, Target, TrendingUp } from "lucide-react"

export const interests = [
  {
    title: "투자",
    href: "/stocks",
    description: "미국과 한국 주식의 종목 목록, 주간 추천, 90일 이동평균과 골든크로스를 살펴보세요.",
    icon: ChartNoAxesCombined,
    groups: [
      { label: "매매 관리", links: [
        { title: "자동매매", href: "/auto-trading", icon: Bot },
        { title: "매수 대기", href: "/buy-watchlist", icon: ListChecks },
      ] },
      { label: "미국 주식", links: [
        { title: "미국 주식", href: "/stocks", icon: List },
        { title: "미국 주간 추천", href: "/recommendations", icon: Star },
        { title: "미국 90일 이동평균", href: "/ma90", icon: Target },
        { title: "골든크로스", href: "/golden-cross", icon: TrendingUp },
      ] },
      { label: "한국 주식", links: [
        { title: "한국 주식", href: "/stocks/kr", icon: List },
        { title: "한국 주간 추천", href: "/recommendations/kr", icon: Star },
        { title: "한국 90일 이동평균", href: "/ma90/kr", icon: Target },
        { title: "골든크로스", href: "/golden-cross/kr", icon: TrendingUp },
      ] },
    ],
  },
  {
    title: "지식그래프",
    href: "/knowledge",
    description: "개인 보관함의 노트와 연결된 주제를 살펴보세요.",
    icon: Network,
    groups: [{ label: "지식저장소", links: [{ title: "지식그래프", href: "/knowledge", icon: Network }] }],
  },
]
